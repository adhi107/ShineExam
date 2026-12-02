from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase

from flask import jsonify
from pymongo.errors import ServerSelectionTimeoutError

from utils.error_diagnostics import DiagnosticsFlask, ErrorJournal, MongoErrorListener, record_api_failure


class ErrorDiagnosticTests(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.journal = ErrorJournal(directory.name)
        self.app = DiagnosticsFlask(__name__)
        self.app.config["PROPAGATE_EXCEPTIONS"] = False
        self.app.extensions["backend_error_journal"] = self.journal
        self.app.after_request(record_api_failure)

    def events(self):
        return self.journal.recent(self.journal.retained_days()[0])

    def test_report_caught_database_error_at_throwing_file_and_line(self):
        @self.app.get("/api/documents/<document>")
        def failure(document):
            try:
                raise ServerSelectionTimeoutError(f"Private Mongo URI for {document}")
            except ServerSelectionTimeoutError as error:
                return jsonify(error=str(error), trace="private stack trace"), 503

        response = self.app.test_client().get("/api/documents/private-document?token=private-token")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json(), {"error": "Private Mongo URI for private-document", "trace": "private stack trace"})
        self.assertNotIn("X-Request-ID", response.headers)
        event, = self.events()
        self.assertTrue(event["requestId"])
        self.assertEqual(event["kind"], "database")
        self.assertEqual(event["exception"], "ServerSelectionTimeoutError")
        self.assertEqual(event["file"], "tests/test_error_diagnostics.py")
        self.assertEqual(event["line"], failure.__code__.co_firstlineno + 3)
        self.assertEqual(event["route"], "/api/documents/<document>")
        self.assertNotIn("private", str(event))

    def test_unhandled_error_is_recorded_once(self):
        @self.app.get("/fail")
        def failure():
            raise ValueError("secret payload")

        response = self.app.test_client().get("/fail")
        self.assertEqual(response.status_code, 500)
        event, = self.events()
        self.assertEqual(event["status"], 500)
        self.assertEqual(event["exception"], "ValueError")
        self.assertNotIn("secret payload", str(event))

    def test_explicit_api_error_preserves_the_response(self):
        @self.app.get("/expected")
        def failure():
            return jsonify({"error": "Inactive test series"}), 409

        response = self.app.test_client().get("/expected")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json, {"error": "Inactive test series"})
        event, = self.events()
        self.assertEqual(event["error"], "Inactive test series")
        self.assertEqual(event["line"], failure.__code__.co_firstlineno + 2)

    def test_database_listener_ignores_driver_payloads(self):
        listener = MongoErrorListener()
        with self.app.test_request_context("/database"):
            listener.failed(SimpleNamespace(command_name="find", failure={"code": 18, "errmsg": "private password"}))
            listener.succeeded(SimpleNamespace(command_name="insert", reply={"writeErrors": [{"code": 11000, "errmsg": "private student"}]}))
        self.assertEqual({(event["operation"], event["databaseCode"]) for event in self.events()}, {("find", 18), ("insert", 11000)})
        self.assertNotIn("private", str(self.events()))

    def test_daily_retention_preserves_other_files(self):
        oldest = date.fromisoformat(self.journal.retained_days()[-1])
        expired = (oldest - timedelta(days=1)).isoformat()
        expired_folder = Path(self.journal.root) / expired[:7] / expired
        expired_folder.mkdir(parents=True)
        expired_log = expired_folder / "answerer.log"
        expired_log.write_text("{}\n", encoding="utf-8")
        unrelated = expired_folder / "backup.txt"
        unrelated.write_text("preserve", encoding="utf-8")
        self.journal.record("api", "Forbidden", location=("routes/answerer.py", 48), status=403)
        today = self.journal.retained_days()[0]
        self.assertTrue((self.journal.root / today[:7] / today / "answerer.log").is_file())
        self.assertFalse(expired_log.exists())
        self.assertTrue(unrelated.is_file())

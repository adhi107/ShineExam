from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from flask import g, jsonify
from pymongo.errors import ServerSelectionTimeoutError

from routes.super_admin import super_admin_bp
from utils.error_diagnostics import DiagnosticsFlask, ErrorJournal, MongoErrorListener, record_api_failure, record_security_event


class ErrorDiagnosticTests(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.journal = ErrorJournal(directory.name)
        self.app = DiagnosticsFlask(__name__)
        self.app.config["PROPAGATE_EXCEPTIONS"] = False
        self.app.extensions["backend_error_journal"] = self.journal
        self.app.after_request(record_api_failure)
        self.app.register_blueprint(super_admin_bp, url_prefix="/api/super-admin")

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
        self.assertEqual(response.get_json(), {"error": "Internal server error"})
        event, = self.events()
        self.assertEqual(event["requestId"], response.headers["X-Request-ID"])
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

    def test_opt_out_keeps_error_redaction_and_disables_the_feed(self):
        del self.app.extensions["backend_error_journal"]

        @self.app.before_request
        def trusted_user():
            g.current_user = {"role": "super_admin"}

        @self.app.get("/failure")
        def failure():
            record_security_event("Synthetic security event")
            try:
                raise ValueError("private response data")
            except ValueError as error:
                return jsonify(error=str(error), trace="private stack trace"), 500

        with patch("utils.error_diagnostics.settings.ERROR_LOG_ENABLED", False), patch(
            "utils.error_diagnostics.DEFAULT_JOURNAL", self.journal,
        ):
            client = self.app.test_client()
            response = client.get("/failure")
            self.assertEqual(response.status_code, 500)
            self.assertEqual(response.get_json(), {"error": "Internal server error"})
            feed = client.get("/api/super-admin/system/error-logs")
            self.assertEqual(feed.status_code, 200)
            self.assertFalse(feed.json["enabled"])
            self.assertEqual(feed.json["logs"], [])
        self.assertEqual(self.events(), [])

    def test_journal_failure_does_not_break_the_error_response(self):
        @self.app.get("/failure")
        def failure():
            try:
                raise ValueError("private response data")
            except ValueError as error:
                return jsonify(error=str(error)), 500

        with patch.object(self.journal, "record", side_effect=OSError("unavailable journal")):
            response = self.app.test_client().get("/failure")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.get_json(), {"error": "Internal server error"})

    def test_explicit_api_error_and_admin_role_boundary(self):
        role = {"value": "admin"}

        @self.app.before_request
        def trusted_user():
            g.current_user = {"role": role["value"]}

        @self.app.get("/expected")
        def failure():
            return jsonify({"error": "Inactive test series"}), 409

        client = self.app.test_client()
        response = client.get("/expected")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json, {"error": "Inactive test series"})
        path = "/api/super-admin/system/error-logs"
        self.assertEqual(client.get(path, headers={"X-User-Role": "super_admin"}).status_code, 403)
        role["value"] = "super_admin"
        result = client.get(path)
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.json["enabled"])
        self.assertEqual(result.headers["Cache-Control"], "private, no-store")
        event = next(event for event in result.json["logs"] if event["route"] == "/expected")
        self.assertEqual(event["error"], "Inactive test series")
        self.assertEqual(event["line"], failure.__code__.co_firstlineno + 2)
        self.assertEqual(client.get(path, query_string={"date": "../../"}).status_code, 400)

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

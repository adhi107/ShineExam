"""Real Mongo routes and concurrent worker recovery using synthetic data only."""
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import time

import pytest
from bson import ObjectId
from pymongo import MongoClient


def submit_worker(params):
    uri, name, directory, secret, headers, attempt_id, question_id, answer, release_at = params
    client = MongoClient(uri, serverSelectionTimeoutMS=3000)
    assert Path(client.admin.command("getCmdLineOpts")["parsed"]["storage"]["dbPath"]).resolve() == Path(directory).resolve()
    os.environ["SHINE_SESSION_SECRET"] = secret
    os.environ["SHINE_AUTO_SEED"] = "false"
    os.environ.pop("SHINE_BOOTSTRAP_ADMIN_PASSWORD", None)
    import config.db
    config.db._db = client[name]
    from app import create_app
    app = create_app(); app.config["TESTING"] = True
    while time.time() < release_at: time.sleep(.01)
    response = app.test_client().post(f"/api/answerer/attempts/{attempt_id}/submit", headers=headers,
                                     json={"userId": "student-a", "answers": [{"questionId": question_id, "answer": answer}], "timeSpentSec": 11})
    result = (response.status_code, response.json)
    client.close()
    return result


def seed_attempt(system, series=False):
    db = system.db
    exam, attempt, question, series_id = ObjectId(), ObjectId(), ObjectId(), ObjectId()
    q = {"_id": question, "qid": str(question), "question": "Synthetic: choose A", "type": "single",
         "options": ["A", "B"], "correctAnswer": "A", "marks": 2, "section": "Synthetic", "tenantId": "A"}
    if series:
        db.test_series.insert_one({"_id": series_id, "tenantId": "A", "name": "Synthetic series"})
        db.series_papers.insert_one({"_id": exam, "tenantId": "A", "seriesId": series_id, "paperType": "mcq",
                                     "paperName": "Synthetic paper", "questions": [q], "passingMarks": 40, "totalMarks": 2})
        db.series_attempts.insert_one({"_id": attempt, "paperId": exam, "seriesId": series_id, "tenantId": "A",
                                       "userId": "student-a", "status": "in_progress"})
    else:
        db.exams.insert_one({"_id": exam, "tenantId": "A", "name": "Synthetic exam", "passingPercentage": 40})
        db.questions.insert_one({**q, "examId": str(exam)})
        db.attempts.insert_one({"_id": attempt, "examId": str(exam), "tenantId": "A", "userId": "student-a", "status": "in_progress"})
    return attempt, question


def test_real_login_and_tenant_scope(real_system):
    s = real_system
    a, b = s.login("admin-a"), s.login("admin-b", "B")
    exam = ObjectId(); s.db.exams.insert_one({"_id": exam, "tenantId": "B", "name": "Private B", "questions": []})
    with s.app.test_request_context("/api/admin/exams", headers=a):
        assert s.app.preprocess_request() is None
        from config.db import get_db
        assert get_db().exams.find_one({"_id": exam}) is None
    with s.app.test_request_context("/api/admin/exams", headers=b):
        assert s.app.preprocess_request() is None
        from config.db import get_db
        assert get_db().exams.find_one({"_id": exam})["tenantId"] == "B"
    assert s.app.test_client().get("/api/admin/exams", headers=s.login()).status_code == 403


def test_session_refresh_uses_signed_identity_instead_of_stale_browser_state(real_system):
    from utils.cache import set_cached_user_status, invalidate_user_cache

    system = real_system
    client = system.app.test_client()
    for username, tenant, role in (("admin-a", "A", "admin"), ("test-root", "global", "super_admin"),
                                   ("student-a", "A", "answerer")):
        headers = system.login(username, tenant)
        set_cached_user_status(username, {"isActive": False, "statusReason": "security_violation_screenshot"})
        try:
            response = client.get("/api/auth/session", headers={
                **headers, "X-User-Id": "different-user", "X-User-Role": "answerer", "X-Tenant-Id": "B",
            })
            assert response.status_code == 200
            assert response.json["user"]["role"] == role
            assert response.json["user"]["tenantId"] == tenant
            if role == "answerer":
                assert client.get("/api/answerer/tests", headers=headers, query_string={"userId": username}).status_code == 200
        finally:
            invalidate_user_cache(username)


def test_persisted_signing_key_allows_legacy_login(real_system, monkeypatch, tmp_path):
    from config.session_secret import configure_session_secret

    system = real_system
    legacy_user = {
        "userId": "legacy-student",
        "role": "answerer",
        "password": "legacy-fixture-password",
        "isActive": True,
    }
    user_id = system.db.users.insert_one(legacy_user.copy()).inserted_id
    monkeypatch.setenv("SHINE_SESSION_SECRET_PATH", str(tmp_path / "signing-key"))
    monkeypatch.setenv("SHINE_MIGRATE_LEGACY_PASSWORDS", "false")
    monkeypatch.delenv("SHINE_SESSION_SECRET")

    client = system.app.test_client()
    assert client.post("/api/auth/login", json={}).status_code == 503

    configure_session_secret()
    response = client.post("/api/auth/login", json={
        "userId": legacy_user["userId"], "password": legacy_user["password"], "tenantId": "default",
    })
    assert response.status_code == 200

    monkeypatch.delenv("SHINE_SESSION_SECRET")
    configure_session_secret()
    session = client.get("/api/auth/session")
    assert session.status_code == 200
    assert session.json["user"]["userId"] == legacy_user["userId"]
    saved_user = system.db.users.find_one({"_id": user_id}, {"_id": 0})
    assert saved_user.pop("lastLoginAt")
    assert saved_user == legacy_user


@pytest.mark.parametrize("series", [False, True])
def test_multiprocess_submissions_are_immutable(real_system, series):
    s = real_system; attempt, question = seed_attempt(s, series)
    headers = s.login()
    params = [(s.uri, s.name, s.directory, s.secret, headers, str(attempt), str(question), answer, time.time() + 12) for answer in ["A", "B"] * 3]
    with ProcessPoolExecutor(max_workers=3) as workers:
        responses = list(workers.map(submit_worker, params))
    assert [status for status, _ in responses] == [200] * 6, responses
    assert len({response["result"]["scoredMarks"] for _, response in responses}) == 1
    assert s.db.results.count_documents({"attemptId": str(attempt)}) == 1
    assert s.db.audit_logs.count_documents({"action": "EXAM_SUBMITTED", "details.attemptId": str(attempt)}) == 1
    if series:
        assert s.db.series_evaluations.count_documents({"attemptId": attempt}) == 1
        record = s.db.series_attempts.find_one({"_id": attempt})
        assert record["score"] == responses[0][1]["result"]["scoredMarks"]
        assert record["maxMarks"] == 2
        canonical = s.app.test_client().post(f'/api/answerer/test-series/{record["seriesId"]}/papers/{record["paperId"]}/submit',
                                             headers=headers, json={"userId": "student-a", "answers": {str(question): "B"}})
        assert canonical.status_code == 200, canonical.json
        assert canonical.json["result"]["scoredMarks"] == record["score"]
        s.db.series_evaluations.update_one({"attemptId": attempt}, {"$set": {"feedback": "Reviewed", "published": True}})
        submit_worker(params[-1])
        assert s.db.series_evaluations.find_one({"attemptId": attempt})["feedback"] == "Reviewed"


def test_retry_recovers_frozen_answers_and_rejects_late_save(real_system, monkeypatch):
    s = real_system; attempt, question = seed_attempt(s)
    headers = s.login(); client = s.app.test_client()
    import services.submission
    original = services.submission.store_result
    def interrupted(*args): raise RuntimeError("Synthetic worker interruption")
    monkeypatch.setattr(services.submission, "store_result", interrupted)
    path = f"/api/answerer/attempts/{attempt}/submit"
    assert client.post(path, headers=headers, json={"answers": [{"questionId": str(question), "answer": "A"}]}).status_code == 500
    assert s.db.attempts.find_one({"_id": attempt})["status"] == "submitted"
    monkeypatch.setattr(services.submission, "store_result", original)
    response = client.post(path, headers=headers, json={"answers": [{"questionId": str(question), "answer": "B"}]})
    assert response.status_code == 200, response.json
    assert response.json["result"]["scoredMarks"] == 2
    response = client.post(f"/api/answerer/attempts/{attempt}/save", headers=headers, json={"answers": []})
    assert response.status_code == 409

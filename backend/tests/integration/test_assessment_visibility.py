"""Regression cases for assessments stored before the current schema."""
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from bson.json_util import dumps

from config.settings import settings
from scripts.inspect_assessment_storage import inspect


def test_legacy_exams_list_open_and_resume_without_rewriting_data(real_system):
    db = real_system.db
    db.users.update_many({"userId": {"$in": ["admin-a", "student-a"]}}, {"$unset": {"tenantId": ""}})
    db.users.update_one({"userId": "student-a"}, {"$set": {"naxUnid": "legacy-student-id"}})
    db.organizations.insert_one({"tenantId": "default", "status": "active"})
    now = datetime.now(timezone.utc).replace(microsecond=0)
    legacy_exam = {
        "_id": ObjectId(), "testName": "Existing mock test", "status": "Ongoing",
        "duration": "45", "questionCount": None, "passingPercentage": None, "sections": None,
        "createdAt": (now - timedelta(days=2)).isoformat(),
        "availableFrom": (now - timedelta(days=1)).isoformat(),
        "validUntil": (now + timedelta(days=1)).isoformat(),
    }
    legacy_id = legacy_exam["_id"]
    other = ObjectId()
    submitted = ObjectId()
    disabled = ObjectId()
    db.exams.insert_many([
        legacy_exam,
        {"_id": submitted, "name": "Earlier result", "status": "archived"},
        {"_id": disabled, "name": "Draft", "status": "draft", "assignedStudentIds": ["student-a"]},
        {"_id": other, "tenantId": "B", "name": "Private mock", "status": "active"},
    ])
    db.exam_assignments.insert_many([
        {"examId": str(legacy_id), "userId": "legacy-student-id"},
        {"examId": other, "userId": "student-a"},
    ])
    db.questions.insert_many([
        {"examId": str(legacy_id), "qid": "q1", "type": "mcq", "question": "Question 1", "marks": 2,
         "correctAnswer": "A"},
        {"examId": legacy_id, "qid": "q2", "type": "text", "question": "Question 2", "marks": 0},
        {"tenantId": "B", "examId": legacy_id, "qid": "private", "question": "Private question"},
    ])
    db.results.insert_one({"examId": str(submitted), "userId": "student-a"})
    db.attempts.insert_one({"examId": legacy_id, "userId": "student-a", "status": "in_progress"})
    latest_id = db.attempts.insert_one({
        "examId": str(legacy_id), "userId": "legacy-student-id", "status": "in_progress",
        "updatedAt": now.isoformat(), "answers": {"q1": "A"},
    }).inserted_id

    client = real_system.app.test_client()
    admin = real_system.login("admin-a", "default")
    student = real_system.login("student-a", "default")
    admin_list = client.get("/api/admin/exams", headers=admin)
    assert admin_list.status_code == 200
    assert {row["id"] for row in admin_list.json["tests"]} == {str(legacy_id), str(submitted), str(disabled)}
    legacy_summary = next(row for row in admin_list.json["tests"] if row["id"] == str(legacy_id))
    assert legacy_summary["assignmentCount"] == 1
    assert legacy_summary["status"] == "active"

    tests = client.get("/api/answerer/tests?userId=student-a", headers=student)
    assert tests.status_code == 200
    records = {row["id"]: row for row in tests.json["tests"]}
    assert set(records) == {str(legacy_id), str(submitted)}
    assert records[str(submitted)]["attemptStatus"] == "submitted"
    assert records[str(legacy_id)]["attemptId"] == str(latest_id)
    assert records[str(legacy_id)]["answeredCount"] == 1
    assert records[str(legacy_id)]["totalMarks"] == 2
    assert records[str(legacy_id)]["name"] == "Existing mock test"
    assert records[str(legacy_id)]["totalQuestions"] == 2

    detail = client.get(f"/api/answerer/tests/{legacy_id}?userId=student-a", headers=student)
    assert detail.status_code == 200
    assert {question["id"] for question in detail.json["test"]["questions"]} == {"q1", "q2"}
    assert all(not question["correctAnswer"] for question in detail.json["test"]["questions"])
    resumed = client.post("/api/answerer/attempts/start", headers=student,
                          json={"userId": "student-a", "examId": str(legacy_id)})
    assert resumed.status_code == 200
    assert resumed.json["isResume"] is True and resumed.json["attemptId"] == str(latest_id)
    assert resumed.json["answers"][0]["answer"] == "A"
    assert db.attempts.count_documents({}) == 2
    assert db.exams.find_one({"_id": legacy_id}) == legacy_exam


def test_student_with_only_a_paper_assignment_sees_only_that_paper(real_system):
    db = real_system.db
    series_id = ObjectId()
    db.test_series.insert_one({"_id": series_id, "tenantId": "A", "name": "Previous series", "status": "Active"})
    paper_id, sibling_id, other_tenant_paper = (ObjectId() for _ in range(3))
    db.series_papers.insert_many([
        {"_id": paper_id, "tenantId": "A", "seriesId": str(series_id), "paperName": "Assigned paper",
         "paperType": "mcq", "totalMarks": None, "assignedUserIds": ["student-a"]},
        {"_id": sibling_id, "tenantId": "A", "seriesId": series_id, "paperName": "Another paper",
         "paperType": "mcq"},
        {"_id": other_tenant_paper, "tenantId": "B", "seriesId": str(series_id), "paperName": "Other tenant",
         "paperType": "mcq", "assignedUserIds": ["student-a"]},
    ])
    client = real_system.app.test_client()
    student = real_system.login()
    admin = real_system.login("admin-a")
    admin_list = client.get("/api/admin/test-series", headers=admin)
    assert admin_list.status_code == 200
    assert admin_list.json["series"][0]["paperCount"] == 2

    response = client.get("/api/answerer/test-series?userId=student-a", headers=student)
    assert response.status_code == 200
    series = response.json["series"][0]
    assert series["id"] == str(series_id)
    assert [paper["id"] for paper in series["papers"]] == [str(paper_id)]
    detail_path = f"/api/answerer/test-series/{series_id}"
    detail = client.get(detail_path + "?userId=student-a", headers=student)
    assert detail.status_code == 200 and detail.json["series"]["papers"] == series["papers"]
    assert client.post(detail_path + "/select-optional", headers=student,
                       json={"userId": "student-a", "optionalSubject": "Example"}).status_code == 403
    assert db.series_assignments.count_documents({"userId": "student-a"}) == 0
    assert client.get(detail_path + f"/papers/{sibling_id}/start?userId=student-a", headers=student).status_code == 403
    assert client.get(detail_path + f"/papers/{paper_id}/start?userId=student-a", headers=student).status_code == 200
    assert client.get("/api/answerer/test-series?userId=student-b",
                      headers=real_system.login("student-b", "B")).json["series"] == []


def test_existing_question_and_answer_details_survive_legacy_fields_and_invalid_edits(real_system):
    db = real_system.db
    exam = {"_id": ObjectId(), "tenantId": "A", "testName": "Existing test", "duration": "45",
            "questionCount": None, "negativeMarks": None, "status": "active"}
    db.exams.insert_one(exam)
    exam_id = str(exam["_id"])
    question = {"tenantId": "A", "examId": exam_id, "qid": "q1", "question": "Existing question",
                "correctAnswer": "B", "marks": None, "negativeMarks": ""}
    db.questions.insert_one(question)
    db.questions.insert_one({**question, "_id": ObjectId(), "tenantId": "B", "qid": "other"})
    attempt_id = ObjectId()
    result_id = db.results.insert_one({
        "tenantId": "A", "examId": exam_id, "attemptId": str(attempt_id), "userId": "student-a",
        "percentage": None, "totalMarks": None, "timeSpentSec": "", "questionReview": [
            {"questionId": "q1", "userAnswer": "A", "correctAnswer": "B", "timeSpentSec": ""},
        ],
    }).inserted_id
    db.results.insert_one({"tenantId": "A", "examId": exam["_id"], "userId": "student-a",
                           "percentage": "bad", "questionReview": None})

    client = real_system.app.test_client()
    admin = real_system.login("admin-a")
    student = real_system.login()
    exam_url = f"/api/admin/exams/{exam_id}"
    detail = client.get(exam_url, headers=admin)
    assert detail.status_code == 200
    assert [(q["id"], q["correctAnswer"]) for q in detail.json["test"]["questions"]] == [("q1", "B")]

    report = client.get("/api/admin/results/tests", headers=admin)
    assert report.status_code == 200 and report.json["tests"][0]["totalAttempts"] == 2
    detail = client.get(f"/api/admin/results/{result_id}", headers=admin)
    assert detail.status_code == 200 and detail.json["result"]["questionReview"][0]["userAnswer"] == "A"
    detail = client.get(f"/api/answerer/results/{attempt_id}", headers=student)
    assert detail.status_code == 200
    assert detail.json["result"]["questionReview"][0]["question"] == "Existing question"

    for invalid in ([], [{"id": "q1", "marks": "bad"}]):
        response = client.put(exam_url, headers=admin,
                              json={"testName": "Replacement", "duration": 45, "sections": [], "questions": invalid})
        assert response.status_code == 400
        assert db.exams.find_one({"_id": exam["_id"]}) == exam
        assert db.questions.find_one({"_id": question["_id"]}) == question


def test_storage_report_finds_link_and_snapshot_mismatches(real_system, monkeypatch, tmp_path):
    db = real_system.db
    backup = db.client[f"{db.name}_backup"]
    exam_id = db.exams.insert_one({"tenantId": "A", "name": "Private title"}).inserted_id
    question_id = db.questions.insert_one({"examId": str(exam_id), "correctAnswer": "Private answer"}).inserted_id
    backup.exams.insert_one({"_id": exam_id, "tenantId": "A"})
    snapshot = tmp_path / "snapshot.json"
    snapshot.write_text(dumps({"exams": [{"_id": exam_id}],
                               "questions": [{"_id": question_id}, {"_id": ObjectId()}]}), encoding="utf-8")
    monkeypatch.setattr(settings, "DB_NAME", db.name)

    report = inspect(db.client, snapshot)
    assert report["backend_database"] == db.name
    assert report["assessment_links"]["questions"] == {"parent in different tenant": 1}
    assert report["other_databases_with_assessments"][backup.name]["exams"] == 1
    comparison = report["snapshot_overlap_in_backend_database"]
    assert comparison["questions"] == {"snapshot_records": 2, "same_id_present": 1, "same_id_absent": 1}
    assert "Private" not in str(report)
    assert db.questions.find_one({"_id": question_id})["correctAnswer"] == "Private answer"

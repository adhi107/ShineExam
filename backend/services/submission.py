"""Standalone-Mongo compatible, crash-recoverable submission primitives.

An atomic transition freezes the existing attempt's answers. Grading retries use
that snapshot. The result's deterministic Mongo _id makes concurrent inserts
idempotent without a destructive index migration or a replica-set requirement.
"""
from datetime import datetime
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


class SubmissionClosed(Exception):
    pass


def answer_records(answers):
    if isinstance(answers, dict):
        return [{"questionId": str(key), "answer": value.get("answer") if isinstance(value, dict) else value,
                 "marked": bool(value.get("marked")) if isinstance(value, dict) else False}
                for key, value in answers.items()]
    if not isinstance(answers, list) or any(not isinstance(value, dict) or "questionId" not in value for value in answers):
        raise ValueError("answers must be a list of question responses or an answer map")
    return answers


def freeze_submission(collection, attempt, payload):
    if attempt.get("status") == "submitted":
        return attempt
    if attempt.get("status") != "in_progress":
        raise SubmissionClosed("Attempt is no longer in progress")
    times = payload.get("questionTimes") or attempt.get("questionTimes") or {}
    if not isinstance(times, dict):
        raise ValueError("questionTimes must be an object")
    snapshot = {
        "status": "submitted", "answers": answer_records(payload.get("answers", [])),
        "questionTimes": {str(key): max(0, int(value or 0)) for key, value in times.items()},
        "timeSpentSec": max(0, int(payload.get("timeSpentSec", 0))),
        "submittedAt": datetime.utcnow(), "updatedAt": datetime.utcnow(),
    }
    frozen = collection.find_one_and_update(
        {"_id": attempt["_id"], "status": "in_progress"}, {"$set": snapshot},
        return_document=ReturnDocument.AFTER,
    )
    if frozen is None:
        frozen = collection.find_one({"_id": attempt["_id"]})
    if not frozen or frozen.get("status") != "submitted":
        raise SubmissionClosed("Attempt is no longer in progress")
    return frozen


def store_result(db, attempt, result):
    existing = db.results.find_one({"attemptId": str(attempt["_id"])})
    if existing:
        return existing
    result = {**result, "_id": attempt["_id"]}
    try:
        db.results.insert_one(result)
        return result
    except DuplicateKeyError:
        existing = db.results.find_one({"_id": attempt["_id"], "attemptId": str(attempt["_id"])})
        if existing is None:
            raise RuntimeError("Result identity conflict; no score was overwritten")
        return existing


def _insert_once(collection, identifier, fields):
    try:
        collection.update_one({"_id": identifier}, {"$setOnInsert": fields}, upsert=True)
    except DuplicateKeyError:
        # Another worker inserted this same deterministic record.
        pass


def repair_submission(db, attempt, result, is_series):
    """Idempotently complete derived state, including after a worker interruption."""
    fields = {key: result[key] for key in (
        "questionTimes", "timeSpentSec", "submittedAt", "scoredMarks", "totalMarks",
        "percentage", "passed", "questionReview", "sectionWise") if key in result}
    fields["status"] = "submitted"
    if is_series:
        # Existing series cards/evaluation APIs also consume these aliases.
        fields.update(score=result.get("scoredMarks", 0), maxMarks=result.get("totalMarks", 0))
    if is_series:
        # Existing series cards/evaluation APIs also consume these aliases.
        fields.update(score=result.get("scoredMarks", 0), maxMarks=result.get("totalMarks", 0))
    collection = db.series_attempts if is_series else db.attempts
    collection.update_one({"_id": attempt["_id"], "status": {"$in": ["in_progress", "submitted"]}}, {"$set": fields})
    if is_series:
        evaluation = {
            "attemptId": attempt["_id"], "seriesId": attempt.get("seriesId"), "paperId": attempt.get("paperId"),
            "userId": attempt["userId"], "tenantId": result.get("tenantId", attempt.get("tenantId", "default")),
            "score": result.get("scoredMarks", 0), "maxMarks": result.get("totalMarks", 0),
            "percentage": result.get("percentage", 0), "feedback": "", "evaluatedBy": "auto_scoring",
            "evaluatedAt": result.get("submittedAt", datetime.utcnow()), "published": False,
        }
        legacy = db.series_evaluations.find_one({"attemptId": attempt["_id"]})
        _insert_once(db.series_evaluations, legacy["_id"] if legacy else attempt["_id"], evaluation)
    legacy_log = db.audit_logs.find_one({"action": "EXAM_SUBMITTED", "details.attemptId": str(attempt["_id"])})
    if not legacy_log:
        _insert_once(db.audit_logs, "exam-submission:" + str(attempt["_id"]), {
            "tenantId": result.get("tenantId", attempt.get("tenantId", "default")), "userId": attempt["userId"],
            "action": "EXAM_SUBMITTED", "severity": "info", "timestamp": result.get("submittedAt", datetime.utcnow()),
            "details": {"attemptId": str(attempt["_id"]), "examId": str(result.get("examId", "")),
                        "percentage": result.get("percentage", 0), "passed": result.get("passed", False), "isSeries": is_series},
        })

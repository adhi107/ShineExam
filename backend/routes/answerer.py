from flask import Blueprint, jsonify, request
from datetime import datetime, timedelta
from bson import ObjectId
import base64
import hashlib
import hmac
import json
import os
import secrets
import smtplib
from urllib import error as urllib_error
from urllib import request as urllib_request
from email.message import EmailMessage

from config.db import get_db
from utils.json import to_jsonable
from routes.admin_courses import _ensure_default_course_materials
from utils.validators import require_fields
from services.scoring import compute_result
from utils.security import audit_log
answerer_bp = Blueprint("answerer", __name__)


@answerer_bp.before_request
def enforce_candidate_active_status():
    """
    Strict security gate: Block suspended/inactive candidates from accessing any answerer API.
    NOTE: Submit endpoints and CORS preflights are deliberately exempted.
    """
    # Always allow CORS preflight OPTIONS requests
    if request.method == "OPTIONS":
        return None

    # Always allow submit endpoints regardless of account status
    from flask import request as _req
    if "/submit" in _req.path or _req.path.endswith("/submit"):
        return None

    user_id = (
        request.args.get("userId")
        or request.headers.get("X-User-Id")
        or ""
    )
    if not user_id and request.is_json:
        body = request.get_json(silent=True) or {}
        user_id = body.get("userId", "")

    if not user_id:
        return None

    user_key = str(user_id).strip()
    from utils.cache import get_cached_user_status, set_cached_user_status
    cached = get_cached_user_status(user_key)
    if cached is not None:
        if not cached.get("isActive", True):
            status_reason = cached.get("statusReason", "")
            if status_reason == "security_violation_screenshot":
                msg = "Your account is suspended due to unauthorized screenshot activity. Contact the administrator to unblock your account."
            elif status_reason == "security_violation_recording":
                msg = "Your account is suspended due to screen recording/sharing violations. Contact the administrator to unblock your account."
            elif status_reason == "validity_expired":
                msg = "Your account validity has expired. Contact the administrator for renewal."
            else:
                msg = "Your account is suspended. Contact the administrator to unblock your account."
            return jsonify({"error": msg, "blocked": True, "statusReason": status_reason}), 403
        return None

    db = get_db()
    user = db.users.find_one({
        "$or": [{"userId": user_key}, {"naxUnid": user_key}],
        "role": "answerer"
    }, {"isActive": 1, "statusReason": 1})
    if user:
        is_active = bool(user.get("isActive", True))
        status_reason = str(user.get("statusReason", ""))
        set_cached_user_status(user_key, {"isActive": is_active, "statusReason": status_reason}, ttl_seconds=15)
        if not is_active:
            if status_reason == "security_violation_screenshot":
                msg = "Your account is suspended due to unauthorized screenshot activity. Contact the administrator to unblock your account."
            elif status_reason == "security_violation_recording":
                msg = "Your account is suspended due to screen recording/sharing violations. Contact the administrator to unblock your account."
            elif status_reason == "validity_expired":
                msg = "Your account validity has expired. Contact the administrator for renewal."
            else:
                msg = "Your account is suspended. Contact the administrator to unblock your account."
            return jsonify({"error": msg, "blocked": True, "statusReason": status_reason}), 403
    else:
        set_cached_user_status(user_key, {"isActive": True, "statusReason": ""}, ttl_seconds=15)



def _parse_dt(val):
    if not val:
        return None
    if isinstance(val, datetime):
        return val
    if isinstance(val, str):
        val = val.strip().replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(val).replace(tzinfo=None)
        except Exception:
            try:
                return datetime.strptime(val[:19], "%Y-%m-%dT%H:%M:%S")
            except Exception:
                try:
                    return datetime.strptime(val[:10], "%Y-%m-%d")
                except Exception:
                    return None
    return None


def _exam_availability(exam, now=None):
    now = now or datetime.utcnow()
    start = _parse_dt(exam.get("availableFrom")) or _parse_dt(exam.get("createdAt"))
    end = _parse_dt(exam.get("validUntil"))

    status = str(exam.get("status", "published")).lower()
    if status in ("draft", "archived", "inactive"):
        return "draft"

    if end and end < now:
        return "expired"
    if start and start > now:
        return "upcoming"

    return "active"


def _is_exam_assigned_to_user(db, exam_oid, exam, user_id):
    if not user_id:
        return False
    user_doc = db.users.find_one({"$or": [{"userId": user_id}, {"naxUnid": user_id}]})
    user_ids = [user_id]
    user_batches = []
    if user_doc:
        if user_doc.get("userId"):
            user_ids.append(str(user_doc.get("userId")).strip())
        if user_doc.get("naxUnid"):
            user_ids.append(str(user_doc.get("naxUnid")).strip())
        b = str(user_doc.get("batch") or "").strip()
        if b:
            user_batches.append(b)
        for b_item in user_doc.get("batches") or []:
            b_str = str(b_item).strip()
            if b_str and b_str not in user_batches:
                user_batches.append(b_str)

    # 1. Direct assignment row in exam_assignments
    if db.exam_assignments.find_one({"examId": exam_oid, "userId": {"$in": user_ids}}):
        return True

    # 2. Direct student list or batch list in exam document
    assigned_students = exam.get("assignedStudentIds") or exam.get("assignedUsers") or []
    if isinstance(assigned_students, list) and any(uid in assigned_students for uid in user_ids):
        return True

    assigned_batches = exam.get("assignedBatches") or []
    if isinstance(assigned_batches, list) and any(b in assigned_batches for b in user_batches):
        return True

    # 3. Retain access if student has already started or submitted an attempt for this test
    if db.attempts.find_one({"examId": exam_oid, "userId": {"$in": user_ids}}):
        return True
    if db.results.find_one({"examId": {"$in": [exam_oid, str(exam_oid)]}, "userId": {"$in": user_ids}}):
        return True

    return False


def _candidate_access_error(db, user_id):
    user = db.users.find_one({"userId": user_id, "role": "answerer"})
    if not user:
        return "Candidate account not found"
    now = datetime.utcnow()
    if user.get("validUntil") and user["validUntil"] < now:
        db.users.update_one({"_id": user["_id"]}, {"$set": {"isActive": False, "statusReason": "validity_expired", "statusUpdatedAt": now}})
        return "Your account validity has expired"
    if not user.get("isActive", True):
        return "Your account is blocked"
    return None

DEFAULT_SMTP_HOST = "smtp.gmail.com"
DEFAULT_SMTP_PORT = 587
DEFAULT_SMTP_USERNAME = "noreply@shineexam.com"
DEFAULT_SMTP_PASSWORD = ""
DEFAULT_SMTP_FROM_EMAIL = "noreply@shineexam.com"
DEFAULT_SMTP_USE_TLS = True
OTP_EXPIRY_MINUTES = 5
OTP_RESEND_COOLDOWN_SECONDS = 60


@answerer_bp.get("/notifications")
def get_notifications():
    """Return notifications derived from the candidate's real portal activity."""
    user_id = (request.args.get("userId") or "").strip()
    if not user_id:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    assignments = list(db.exam_assignments.find({"userId": user_id}))
    exam_ids = [item.get("examId") for item in assignments if item.get("examId")]
    exams = list(db.exams.find({"_id": {"$in": exam_ids}, "status": "active"})) if exam_ids else []
    submitted_exam_ids = set(db.attempts.distinct("examId", {"userId": user_id, "status": "submitted"}))
    available = [exam for exam in exams if exam.get("_id") not in submitted_exam_ids and _exam_availability(exam) == "active"]

    items = []
    if available:
        newest = max((exam.get("updatedAt") or exam.get("createdAt") or datetime.utcnow() for exam in available))
        items.append({
            "id": "available-tests", "type": "test", "title": f"{len(available)} tests available",
            "message": "Your assigned Banking and SSC mock exams are ready to attempt.",
            "target": "tests", "createdAt": newest,
        })

    latest_result = db.results.find_one({"userId": user_id}, sort=[("submittedAt", -1)])
    if latest_result:
        attempt_key = str(latest_result.get("attemptId") or latest_result.get("_id"))
        items.append({
            "id": f"result-{attempt_key}", "type": "result", "title": "Your latest report is ready",
            "message": "Open Reports to view your score and section performance.",
            "target": "report", "createdAt": latest_result.get("submittedAt") or datetime.utcnow(),
        })

    latest_document_assignment = db.document_assignments.find_one({"userId": user_id}, sort=[("createdAt", -1)])
    if latest_document_assignment:
        document = db.documents.find_one({"_id": latest_document_assignment.get("documentId")}) or {}
        items.append({
            "id": f"document-{latest_document_assignment.get('documentId')}", "type": "document",
            "title": "New document assigned", "message": document.get("title", "A new learning resource is available."),
            "target": "documents", "createdAt": latest_document_assignment.get("createdAt") or datetime.utcnow(),
        })

    latest_announcement_assignment = db.announcement_assignments.find_one({"userId": user_id}, sort=[("createdAt", -1)])
    if latest_announcement_assignment:
        announcement = db.announcements.find_one({"_id": latest_announcement_assignment.get("announcementId")}) or {}
        items.append({
            "id": f"announcement-{latest_announcement_assignment.get('announcementId')}", "type": "announcement",
            "title": announcement.get("title", "New announcement"), "message": announcement.get("message", "Open Announcements to view this update."),
            "target": "announcements", "createdAt": latest_announcement_assignment.get("createdAt") or datetime.utcnow(),
        })

    cleared_ids = set(db.notification_clears.distinct("notificationId", {"userId": user_id}))
    if "all" in cleared_ids:
        all_cleared = db.notification_clears.find_one({"userId": user_id, "notificationId": "all"})
        all_cleared_at = all_cleared.get("clearedAt") if all_cleared else None
        if all_cleared_at:
            items = [item for item in items if item.get("createdAt") and item["createdAt"] > all_cleared_at]
    items = [item for item in items if item["id"] not in cleared_ids]

    read_ids = set(db.notification_reads.distinct("notificationId", {"userId": user_id}))
    for item in items:
        item["read"] = item["id"] in read_ids
    items.sort(key=lambda item: item["createdAt"], reverse=True)
    return jsonify({"notifications": to_jsonable(items), "unreadCount": sum(not item["read"] for item in items)})


@answerer_bp.post("/notifications/read")
def read_notification():
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId") or "").strip()
    notification_id = str(payload.get("notificationId") or "").strip()
    if not user_id or not notification_id:
        return jsonify({"error": "userId and notificationId are required"}), 400

    db = get_db()
    if notification_id == "all":
        assignments = list(db.exam_assignments.find({"userId": user_id}))
        if assignments:
            db.notification_reads.update_one({"userId": user_id, "notificationId": "available-tests"}, {"$set": {"readAt": datetime.utcnow()}}, upsert=True)
        latest_result = db.results.find_one({"userId": user_id}, sort=[("submittedAt", -1)])
        if latest_result:
            result_id = f"result-{str(latest_result.get('attemptId') or latest_result.get('_id'))}"
            db.notification_reads.update_one({"userId": user_id, "notificationId": result_id}, {"$set": {"readAt": datetime.utcnow()}}, upsert=True)
        latest_document = db.document_assignments.find_one({"userId": user_id}, sort=[("createdAt", -1)])
        if latest_document:
            db.notification_reads.update_one({"userId": user_id, "notificationId": f"document-{latest_document.get('documentId')}"}, {"$set": {"readAt": datetime.utcnow()}}, upsert=True)
        latest_announcement = db.announcement_assignments.find_one({"userId": user_id}, sort=[("createdAt", -1)])
        if latest_announcement:
            db.notification_reads.update_one({"userId": user_id, "notificationId": f"announcement-{latest_announcement.get('announcementId')}"}, {"$set": {"readAt": datetime.utcnow()}}, upsert=True)
    else:
        db.notification_reads.update_one(
            {"userId": user_id, "notificationId": notification_id},
            {"$set": {"readAt": datetime.utcnow()}}, upsert=True,
        )
    return jsonify({"message": "Notification status updated"})


@answerer_bp.post("/notifications/clear")
def clear_notification():
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId") or "").strip()
    notification_id = str(payload.get("notificationId") or "all").strip()
    if not user_id:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    db.notification_clears.update_one(
        {"userId": user_id, "notificationId": notification_id},
        {"$set": {"clearedAt": datetime.utcnow()}}, upsert=True,
    )
    return jsonify({"message": "Notifications cleared successfully"})

def _normalize_user_id(value: str) -> str:
    return str(value or "").strip()


def _mask_email(email: str) -> str:
    email = (email or "").strip()
    if "@" not in email:
        return email
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*"
    else:
        masked_local = local[0] + "*" * max(2, len(local) - 2) + local[-1]
    return f"{masked_local}@{domain}"

    userId = _normalize_user_id(request.args.get("userId"))
    if not userId:
        return jsonify({"error": "userId is required"}), 400


def _normalize_user_id(value: str) -> str:
    return str(value or "").strip()


def _mask_email(email: str) -> str:
    email = (email or "").strip()
    if "@" not in email:
        return email
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*"
    else:
        masked_local = local[0] + "*" * max(2, len(local) - 2) + local[-1]
    return f"{masked_local}@{domain}"

def _otp_hash(user_id: str, otp: str, salt: str) -> str:
    return hashlib.sha256(f"{user_id}:{otp}:{salt}".encode("utf-8")).hexdigest()


def _send_otp_email(to_email: str, otp: str, user_name: str) -> None:
    host = os.getenv("SMTP_HOST", DEFAULT_SMTP_HOST).strip() or DEFAULT_SMTP_HOST
    port = int(os.getenv("SMTP_PORT", str(DEFAULT_SMTP_PORT)))
    username = os.getenv("SMTP_USERNAME", DEFAULT_SMTP_USERNAME).strip() or DEFAULT_SMTP_USERNAME
    password = os.getenv("SMTP_PASSWORD", DEFAULT_SMTP_PASSWORD).strip() or DEFAULT_SMTP_PASSWORD
    sender = os.getenv("SMTP_FROM_EMAIL", DEFAULT_SMTP_FROM_EMAIL).strip() or DEFAULT_SMTP_FROM_EMAIL
    use_tls = os.getenv("SMTP_USE_TLS", str(DEFAULT_SMTP_USE_TLS).lower()).lower() not in ("0", "false", "no")
    if not host or not sender:
        raise RuntimeError("SMTP is not configured")

    message = EmailMessage()
    message["Subject"] = "Your Examination Account Verification Code"
    message["From"] = sender
    message["To"] = to_email
    message.set_content(
        f"Hello {user_name or 'Candidate'},\n\n"
        f"Your one-time verification code to unlock your examination account is: {otp}\n\n"
        f"This code expires in {OTP_EXPIRY_MINUTES} minutes. If you did not request this, you can ignore this email."
    )

    with smtplib.SMTP(host, port, timeout=15) as smtp:
        if use_tls:
            smtp.starttls()
        if username and password:
            smtp.login(username, password)
        smtp.send_message(message)


@answerer_bp.get("/account-security")
def get_account_security():
    userId = _normalize_user_id(request.args.get("userId"))
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    user = db.users.find_one({
        "$or": [{"userId": userId}, {"naxUnid": userId}],
        "role": "answerer",
    })
    if not user:
        return jsonify({"error": "User not found"}), 404

    return jsonify({
        "account": to_jsonable({
            "userId": user.get("userId"),
            "name": user.get("name"),
            "email": user.get("email"),
            "collegeEmail": user.get("collegeEmail"),
            "isActive": user.get("isActive", True),
            "lastLoginAt": user.get("lastLoginAt"),
            "validUntil": user.get("validUntil"),
            "unlockMethod": "college_email_otp",
            "collegeEmailMasked": _mask_email(user.get("collegeEmail", "")),
        })
    })


@answerer_bp.get("/dashboard")
def dashboard():
    """Return answerer insights.

    Query param: userId
    """
    userId = (request.args.get("userId") or "").strip()
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    # Build candidate performance insights from submitted Shine Exam results.
    results = list(db.results.find({"userId": userId}))
    testsTaken = len(results)
    testsPassed = sum(1 for r in results if r.get("passed") is True)
    bestScore = max([float(r.get("percentage", 0.0)) for r in results], default=0.0)
    avgScore = round(sum([float(r.get("percentage", 0.0)) for r in results]) / testsTaken, 2) if testsTaken else 0.0

    # Count the candidate's latest consecutive passed tests.
    results_sorted = sorted(results, key=lambda r: r.get("submittedAt") or datetime.min, reverse=True)
    streak = 0
    for r in results_sorted:
        if r.get("passed") is True:
            streak += 1
        else:
            break

    return jsonify({
        "insights": {
            "testsTaken": testsTaken,
            "testsPassed": testsPassed,
            "avgScore": avgScore,
            "bestScore": bestScore,
            "streak": streak,
        }
    })


@answerer_bp.get("/history")
def get_history():
    """Return test history for a user.

    Query param: userId
    """
    userId = (request.args.get("userId") or "").strip()
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    import re
    identities = {userId, userId.lower(), userId.upper(), userId.capitalize()}
    try:
        user_docs = list(db.users.find({
            "$or": [
                {"userId": userId},
                {"userId": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
                {"name": userId},
                {"name": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
                {"email": userId},
                {"email": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}}
            ]
        }))
        names = set()
        for u in user_docs:
            if u.get("userId"): identities.add(str(u["userId"]))
            if u.get("name"):
                identities.add(str(u["name"]))
                names.add(str(u["name"]))
            if u.get("email"): identities.add(str(u["email"]))
        if names:
            for u in db.users.find({"name": {"$in": list(names)}}):
                if u.get("userId"): identities.add(str(u["userId"]))
                if u.get("name"): identities.add(str(u["name"]))
    except Exception:
        pass

    clean_ids = [c for c in identities if c]
    clauses = []
    for cid in clean_ids:
        clauses.append({"userId": cid})
        clauses.append({"userId": {"$regex": f"^{re.escape(cid)}$", "$options": "i"}})
        clauses.append({"userName": cid})
        clauses.append({"userName": {"$regex": f"^{re.escape(cid)}$", "$options": "i"}})

    # Show the candidate's submitted test history from newest to oldest.
    results = list(db.results.find({"$or": clauses}).sort("submittedAt", -1))
    
    history = []
    for r in results:
        exam_id = r.get("examId")
        exam_name = r.get("testName") or r.get("examName") or r.get("paperTitle") or ""

        if not exam_name and exam_id:
            try:
                from bson import ObjectId
                obj_id = ObjectId(exam_id) if isinstance(exam_id, str) and ObjectId.is_valid(exam_id) else exam_id
                exam = db.exams.find_one({"$or": [{"_id": obj_id}, {"_id": str(exam_id)}, {"id": str(exam_id)}]})
                if exam:
                    exam_name = exam.get("name") or exam.get("title") or exam.get("testName") or ""
            except Exception:
                pass

        if not exam_name and exam_id:
            try:
                from bson import ObjectId
                obj_id = ObjectId(exam_id) if isinstance(exam_id, str) and ObjectId.is_valid(exam_id) else exam_id
                ts_paper = db.test_series_papers.find_one({"$or": [{"_id": obj_id}, {"_id": str(exam_id)}, {"paperId": str(exam_id)}]})
                if ts_paper:
                    exam_name = ts_paper.get("title") or ts_paper.get("name") or ts_paper.get("paperTitle") or ""
            except Exception:
                pass

        if not exam_name:
            exam_name = "Examination Assessment"
        
        history.append({
            "attemptId": str(r.get("attemptId") or r.get("_id")),
            "examId": str(r.get("examId")),
            "testName": exam_name,
            "submittedAt": r.get("submittedAt").isoformat() if r.get("submittedAt") else None,
            "scoredMarks": r.get("scoredMarks", 0),
            "totalMarks": r.get("totalMarks", 0),
            "percentage": round(float(r.get("percentage", 0.0)), 2),
            "passed": r.get("passed", False),
            "timeSpentSec": r.get("timeSpentSec", 0),
        })
    
    return jsonify({"history": to_jsonable(history)})


@answerer_bp.get("/tests")
def list_assigned_tests():
    """List tests assigned to a user.

    Query param: userId
    """
    userId = (request.args.get("userId") or "").strip()
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    from utils.tenant import get_request_tenant_id, build_tenant_filter

    user_doc = db.users.find_one({"$or": [{"userId": userId}, {"naxUnid": userId}]})
    user_ids = [userId]
    if user_doc:
        if user_doc.get("userId"):
            user_ids.append(str(user_doc.get("userId")).strip())
        if user_doc.get("naxUnid"):
            user_ids.append(str(user_doc.get("naxUnid")).strip())

    user_batch = user_doc.get("batch") if user_doc else None

    # 1. Direct assignments in exam_assignments
    assignments = list(db.exam_assignments.find({"userId": {"$in": user_ids}}))
    assigned_exam_ids = [a.get("examId") for a in assignments if a.get("examId")]

    # 2. Query exams: STRICTLY ASSIGNED ONLY to this user or user's batch
    tenant_id = get_request_tenant_id(user_doc)
    tenant_filter = build_tenant_filter(tenant_id)

    user_batches = []
    if user_doc:
        b = str(user_doc.get("batch") or "").strip()
        if b:
            user_batches.append(b)
        for b_item in user_doc.get("batches") or []:
            b_str = str(b_item).strip()
            if b_str and b_str not in user_batches:
                user_batches.append(b_str)

    # Strictly require assignment (by examId in exam_assignments, assignedStudentIds, assignedUsers, or assignedBatches)
    assignment_clauses = [
        {"_id": {"$in": assigned_exam_ids}},
        {"assignedStudentIds": {"$in": user_ids}},
        {"assignedUsers": {"$in": user_ids}},
    ]
    if user_batches:
        assignment_clauses.append({"assignedBatches": {"$in": user_batches}})

    # Batch-load all submitted/in-progress attempts and results for this user
    # so we don't do N+1 DB hits inside the exam loop.
    submitted_exam_ids = set()
    in_progress_map = {}  # examId(str) -> attempt doc

    for attempt in db.attempts.find({"userId": {"$in": user_ids}}):
        eid = str(attempt.get("examId") or "")
        status = attempt.get("status", "")
        if status == "submitted":
            submitted_exam_ids.add(eid)
        elif status == "in_progress":
            # keep the most recent in-progress
            existing = in_progress_map.get(eid)
            if not existing or (attempt.get("updatedAt") or attempt.get("createdAt")) > (existing.get("updatedAt") or existing.get("createdAt")):
                in_progress_map[eid] = attempt

    # Also check results collection for attempts not in db.attempts (re-seeded DBs)
    for result in db.results.find({"userId": {"$in": user_ids}}, {"examId": 1}):
        eid = str(result.get("examId") or "")
        if eid:
            submitted_exam_ids.add(eid)

    # Convert submitted examIds to ObjectIds for query
    from bson import ObjectId as BsonObjectId
    submitted_oid_list = []
    for eid in submitted_exam_ids:
        try:
            submitted_oid_list.append(BsonObjectId(eid))
        except Exception:
            pass

    # Include completed exams (attempted ones) in addition to active ones
    attempted_clause = [{"_id": {"$in": submitted_oid_list}}] if submitted_oid_list else []
    exam_query = {
        **tenant_filter,
        "$or": [
            {"$and": [{"status": {"$in": ["published", "active", "Ongoing", "Published", "Active"]}}, {"$or": assignment_clauses}]},
            *attempted_clause,
        ]
    }
    exams = list(db.exams.find(exam_query).sort("createdAt", -1))

    out = []
    for e in exams:
        passing_percentage = int(e.get("passingPercentage", 40))

        # Load the assigned test questions for marks and question-type metadata.
        qs = list(db.questions.find({"examId": e["_id"]}))
        
        # Calculate the test total from stored question marks.
        total_marks = sum(float(q.get("marks", 1)) for q in qs) if qs else int(e.get("questionCount", 0))
        
        # Build the candidate-facing question type summary.
        question_types = set()
        for q in qs:
            qtype = q.get("type", "")
            if qtype == "mcq":
                question_types.add("MCQ")
            elif qtype == "multiple":
                question_types.add("Multiple Choice")
        question_types = set()
        for q in qs:
            qtype = q.get("type", "")
            if qtype == "mcq":
                question_types.add("MCQ")
            elif qtype == "multiple":
                question_types.add("Multiple Choice")
            elif qtype == "text":
                question_types.add("Text")
        
        question_types_str = ", ".join(sorted(question_types)) if question_types else "Mixed"

        # Use the batch-loaded attempt data (no N+1 queries)
        exam_id_str = str(e["_id"])
        has_attempted = exam_id_str in submitted_exam_ids
        in_progress_attempt = in_progress_map.get(exam_id_str)

        attempt_status = "submitted" if has_attempted else ("in_progress" if in_progress_attempt else "not_started")

        answered_count = 0
        in_progress_id = None
        time_spent_sec = 0
        current_question_index = 0
        current_section = ""
        last_saved_at = None

        if in_progress_attempt:
            in_progress_id = str(in_progress_attempt["_id"])
            answers = in_progress_attempt.get("answers") or []
            answered_count = sum(1 for a in answers if a.get("answer") is not None and a.get("answer") != "" and a.get("answer") != [])
            time_spent_sec = int(in_progress_attempt.get("timeSpentSec") or 0)
            current_question_index = int(in_progress_attempt.get("currentQuestionIndex") or 0)
            current_section = str(in_progress_attempt.get("currentSection") or "")
            if in_progress_attempt.get("updatedAt"):
                last_saved_at = in_progress_attempt.get("updatedAt").isoformat()
        
        available_from = e.get("availableFrom") or e.get("createdAt")
        valid_until = e.get("validUntil")
        out.append({
            "id": str(e["_id"]),
            "name": e.get("name"),
            "duration": int(e.get("duration", 0)),
            "questions": int(e.get("questionCount", 0)),
            "sections": e.get("sections", []),
            "status": _exam_availability(e),
            "availableFrom": available_from,
            "validUntil": valid_until,
            "categoryId": e.get("categoryId"),
            "categoryName": e.get("categoryName"),
            "subcategoryId": e.get("subcategoryId"),
            "subcategoryName": e.get("subcategoryName"),
            "stage": e.get("stage"),
            "totalMarks": total_marks,
            "passingPercentage": passing_percentage,
            "questionTypes": question_types_str,
            "attempted": has_attempted,
            "attemptStatus": attempt_status,
            "attemptId": in_progress_id,
            "answeredCount": answered_count,
            "totalQuestions": len(qs) or int(e.get("questionCount", 0)),
            "timeSpentSec": time_spent_sec,
            "currentQuestionIndex": current_question_index,
            "currentSection": current_section,
            "lastSavedAt": last_saved_at,
        })

    return jsonify({"tests": to_jsonable(out)})


@answerer_bp.get("/courses")
def list_assigned_courses():

    userId = (request.args.get("userId") or "").strip()
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    assignments = list(db.course_assignments.find({"userId": userId}))
    course_ids = [a.get("courseId") for a in assignments if a.get("courseId")]
    courses = list(db.courses.find({"_id": {"$in": course_ids}})) if course_ids else []

    for course_id in course_ids:
        _ensure_default_course_materials(db, course_id)

    materials_by_course = {}
    if course_ids:
        materials = list(db.course_materials.find({"courseId": {"$in": course_ids}}))
        for material in materials:
            course_key = str(material["courseId"])
            materials_by_course.setdefault(course_key, []).append(material)

    out = []
    for course in courses:
        material_items = materials_by_course.get(str(course["_id"]), [])
        out.append({
            "id": str(course["_id"]),
            "name": course.get("name", ""),
            "description": course.get("description", ""),
            "status": course.get("status", "active"),
            "materialCount": len(material_items),
            "daysCovered": len({int(m.get("dayNumber", 1)) for m in material_items}),
            "createdAt": course.get("createdAt"),
        })

    out.sort(key=lambda item: item.get("name", "").lower())
    return jsonify({"courses": to_jsonable(out)})


@answerer_bp.get("/courses/<course_id>/materials")
def get_course_materials(course_id: str):
    userId = (request.args.get("userId") or "").strip()
    if not userId:
        return jsonify({"error": "userId is required"}), 400

    db = get_db()
    try:
        oid = ObjectId(course_id)
    except Exception:
        return jsonify({"error": "Invalid course id"}), 400

    assigned = db.course_assignments.find_one({"courseId": oid, "userId": userId})
    if not assigned:
        return jsonify({"error": "Course not assigned to this user"}), 403

    course = db.courses.find_one({"_id": oid})
    if not course:
        return jsonify({"error": "Course not found"}), 404

    _ensure_default_course_materials(db, oid)
    materials = list(db.course_materials.find({"courseId": oid}).sort([("dayNumber", 1), ("createdAt", 1)]))
    out = []
    for material in materials:
        out.append({
            "id": str(material["_id"]),
            "dayNumber": int(material.get("dayNumber", 1)),
            "title": material.get("title", ""),
            "content": material.get("content", ""),
            "contentType": material.get("contentType", "plain_text"),
            "contentJson": material.get("contentJson"),
            "estimatedMinutes": int(material.get("estimatedMinutes", 0) or 0),
            "summary": material.get("summary", ""),
            "createdAt": material.get("createdAt"),
        })

    return jsonify({
        "course": to_jsonable({
            "id": str(course["_id"]),
            "name": course.get("name", ""),
            "description": course.get("description", ""),
        }),
        "materials": to_jsonable(out),
    })


@answerer_bp.get("/tests/<exam_id>")
def get_test_for_taker(exam_id: str):
    """Return exam + questions for taking the test.

    Query param: userId (optional - if you want to validate assignment)
    
    IMPORTANT: we do NOT send correctAnswer to the test taker.
    """
    userId = (request.args.get("userId") or "").strip()

    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    exam = db.exams.find_one({"_id": oid})
    if not exam:
        return jsonify({"error": "Exam not found"}), 404
    if userId:
        access_error = _candidate_access_error(db, userId)
        if access_error:
            return jsonify({"error": access_error}), 403
    availability = _exam_availability(exam)
    if availability == "expired":
        return jsonify({"error": "This test has expired"}), 410
    if availability == "upcoming":
        return jsonify({"error": "This test is not available yet"}), 403
    if availability != "active":
        return jsonify({"error": "This test is not active"}), 403

    passing_percentage = int(exam.get("passingPercentage", 40))

    if userId:
        if not _is_exam_assigned_to_user(db, oid, exam, userId):
            return jsonify({"error": "Exam not assigned to this user"}), 403

    qs = list(db.questions.find({"examId": oid}))
    
    # Calculate the total marks and question-type summary for the test screen.
    total_marks = sum(float(q.get("marks", 1)) for q in qs) if qs else int(exam.get("questionCount", 0))
    
    question_types = set()
    for q in qs:
        qtype = q.get("type", "")
        if isinstance(q.get("correctAnswer"), list) or qtype in ("multiple", "msq"):
            question_types.add("Multiple Choice")
        elif qtype == "mcq":
            question_types.add("MCQ")
        elif qtype == "text":
            question_types.add("Text")
    
    question_types_str = ", ".join(sorted(question_types)) if question_types else "Mixed"
    
    out_questions = []
    for q in qs:
        out_questions.append({
            "id": str(q.get("qid") or q.get("_id")),
            "type": q.get("type"),
            "question": q.get("question"),
            "context": q.get("context", ""),
            "contextType": q.get("contextType", ""),
            "groupId": q.get("groupId") or q.get("sharedContentId"),
            "sharedContentId": q.get("sharedContentId") or q.get("groupId"),
            "questionRange": q.get("questionRange"),
            "sharedContent": q.get("sharedContent"),
            "options": q.get("options", []),
            # Preserve only answer shape so multi-select rendering works without exposing answers.
            "correctAnswer": [] if isinstance(q.get("correctAnswer"), list) else "",
            "section": q.get("section"),
            "marks": float(q.get("marks", 0)),
            "negativeMarks": float(q.get("negativeMarks", 0) or 0),
            "chartData": q.get("chartData"),
            "tableData": q.get("tableData"),
            "visual_asset": q.get("visual_asset") or q.get("imageReference") or "",
            "visual_data": q.get("visual_data") or q.get("chartData") or q.get("tableData"),
            "visualId": q.get("visualId"),
            "visualIds": q.get("visualIds") or ([q.get("visualId")] if q.get("visualId") else []),
            "visualReferences": q.get("visualReferences") or [],
            "imageReference": q.get("imageReference") or "",
            "sourceReference": q.get("sourceReference"),
            "pageNumber": q.get("pageNumber"),
            "region": q.get("region"),
            "mappingConfidence": q.get("mappingConfidence", "HIGH"),
        })

    return jsonify({
        "test": to_jsonable({
            "id": str(exam["_id"]),
            "testName": exam.get("name"),
            "duration": int(exam.get("duration", 0)),
            "sections": exam.get("sections", []),
            "sectionConfig": exam.get("sectionConfig", []),
            "timerMode": exam.get("timerMode", "overall"),
            "questions": out_questions,
            "totalMarks": total_marks,
            "passingPercentage": passing_percentage,
            "questionTypes": question_types_str,
        })
    })


@answerer_bp.post("/attempts/start")
def start_attempt():
    """Create an attempt document.

    Payload: {"userId", "examId"}
    Returns: {"attemptId"}
    """
    payload = request.get_json(silent=True) or {}
    ok, msg = require_fields(payload, ["userId", "examId"])
    if not ok:
        return jsonify({"error": msg}), 400

    db = get_db()
    userId = str(payload["userId"]).strip()
    access_error = _candidate_access_error(db, userId)
    if access_error:
        return jsonify({"error": access_error}), 403
    try:
        exam_oid = ObjectId(payload["examId"])
    except Exception:
        return jsonify({"error": "Invalid examId"}), 400

    exam = db.exams.find_one({"_id": exam_oid})
    if not exam:
        series_paper = db.series_papers.find_one({"_id": exam_oid})
        if series_paper:
            series = db.test_series.find_one({"_id": series_paper.get("seriesId")})
            # Resume existing attempt if any
            existing_series_att = db.series_attempts.find_one({
                "paperId": exam_oid,
                "userId": userId,
                "status": "in_progress"
            })
            if existing_series_att:
                return jsonify({
                    "attemptId": str(existing_series_att["_id"]),
                    "isResume": True,
                    "answers": existing_series_att.get("answers", []),
                    "timeSpentSec": int(existing_series_att.get("timeSpentSec", 0)),
                })

            now = datetime.utcnow()
            new_series_att = {
                "seriesId": series_paper.get("seriesId"),
                "paperId": exam_oid,
                "seriesName": series.get("name", "") if series else "",
                "paperName": series_paper.get("paperName", ""),
                "paperType": series_paper.get("paperType", "mcq"),
                "userId": userId,
                "tenantId": series_paper.get("tenantId", DEFAULT_TENANT_ID),
                "status": "in_progress",
                "startedAt": now,
                "answers": [],
            }
            res = db.series_attempts.insert_one(new_series_att)
            return jsonify({"attemptId": str(res.inserted_id)})

        return jsonify({"error": "Exam not found"}), 404

    availability = _exam_availability(exam)
    if availability == "expired":
        return jsonify({"error": "This test has expired"}), 410
    if availability == "upcoming":
        return jsonify({"error": "This test is not available yet"}), 403
    if availability != "active":
        return jsonify({"error": "This test is not active"}), 403


    # Confirm the candidate is assigned to this test before starting.
    if not _is_exam_assigned_to_user(db, exam_oid, exam, userId):
        return jsonify({"error": "Exam not assigned"}), 403

    # Prevent a candidate from starting a test they have already submitted.
    submitted = db.attempts.find_one({
        "examId": exam_oid,
        "userId": userId,
        "status": "submitted"
    })
    if submitted:
        return jsonify({"error": "Test already attempted"}), 409

    # Resume the candidate's existing in-progress attempt when available.
    existing = db.attempts.find_one({
        "examId": exam_oid,
        "userId": userId,
        "status": "in_progress"
    })
    if existing:
        return jsonify({
            "attemptId": str(existing["_id"]),
            "isResume": True,
            "answers": existing.get("answers", []),
            "timeSpentSec": int(existing.get("timeSpentSec", 0)),
            "currentQuestionIndex": int(existing.get("currentQuestionIndex", 0)),
            "currentSection": str(existing.get("currentSection", "")),
            "questionTimes": existing.get("questionTimes", {})
        })

    now = datetime.utcnow()
    exam_for_tenant = db.exams.find_one({"_id": exam_oid}, {"tenantId": 1})
    user_for_tenant = db.users.find_one({"userId": userId}, {"tenantId": 1})
    resolved_tenant_id = (exam_for_tenant.get("tenantId") if exam_for_tenant else None) or (user_for_tenant.get("tenantId") if user_for_tenant else None) or DEFAULT_TENANT_ID

    attempt_doc = {
        "examId": exam_oid,
        "userId": userId,
        "tenantId": resolved_tenant_id,
        "status": "in_progress",
        "answers": [],
        "startedAt": now,
        "updatedAt": now,
        "submittedAt": None,
        "timeSpentSec": 0,
        "currentQuestionIndex": 0,
        "currentSection": "",
        "questionTimes": {},
    }
    res = db.attempts.insert_one(attempt_doc)
    return jsonify({"attemptId": str(res.inserted_id), "isResume": False})



@answerer_bp.get("/attempts/<attempt_id>")
def get_attempt_by_id(attempt_id: str):
    db = get_db()
    try:
        oid = ObjectId(attempt_id)
    except Exception:
        return jsonify({"error": "Invalid attempt id"}), 400
    attempt = db.attempts.find_one({"_id": oid})
    if not attempt:
        return jsonify({"error": "Attempt not found"}), 404
    return jsonify({"attempt": to_jsonable(attempt)})


@answerer_bp.route("/attempts/<attempt_id>/save", methods=["PUT", "POST"])
@answerer_bp.route("/attempts/save", methods=["PUT", "POST"])
def save_attempt(attempt_id: str = None):
    """Save answers and progress while test is in progress (supports regular and series papers)."""
    payload = request.get_json(silent=True) or {}
    db = get_db()
    
    attempt = None
    is_series = False
    if attempt_id and attempt_id != "current":
        try:
            attempt = db.attempts.find_one({"_id": ObjectId(attempt_id)})
            if not attempt:
                attempt = db.series_attempts.find_one({"_id": ObjectId(attempt_id)})
                if attempt:
                    is_series = True
        except Exception:
            pass

    if not attempt:
        exam_id_val = payload.get("examId") or payload.get("paperId")
        user_id_val = payload.get("userId")
        if exam_id_val and user_id_val:
            try:
                e_oid = ObjectId(exam_id_val)
            except Exception:
                e_oid = exam_id_val
            attempt = db.attempts.find_one({"examId": e_oid, "userId": user_id_val, "status": "in_progress"})
            if not attempt:
                attempt = db.series_attempts.find_one({
                    "$or": [{"paperId": e_oid}, {"paperId": str(e_oid)}],
                    "userId": user_id_val,
                    "status": "in_progress"
                })
                if attempt:
                    is_series = True

    if not attempt:
        return jsonify({"error": "Active in-progress attempt not found"}), 404

    oid = attempt["_id"]
    update = {
        "answers": payload.get("answers") or [],
        "updatedAt": datetime.utcnow(),
    }
    if payload.get("timeSpentSec") is not None:
        update["timeSpentSec"] = int(payload.get("timeSpentSec") or 0)
    if payload.get("currentQuestionIndex") is not None:
        update["currentQuestionIndex"] = max(0, int(payload.get("currentQuestionIndex") or 0))
    if payload.get("currentSection") is not None:
        update["currentSection"] = str(payload.get("currentSection") or "").strip()
    if isinstance(payload.get("questionTimes"), dict):
        update["questionTimes"] = {str(key): max(0, int(value or 0)) for key, value in payload.get("questionTimes", {}).items()}

    if is_series:
        db.series_attempts.update_one({"_id": oid}, {"$set": update})
    else:
        res = db.attempts.update_one({"_id": oid}, {"$set": update})
        if res.matched_count == 0:
            db.series_attempts.update_one({"_id": oid}, {"$set": update})
    return jsonify({"message": "Saved", "attemptId": str(oid)})


ALLOWED_ANSWER_EXTENSIONS = {"pdf", "jpg", "jpeg", "png", "webp", "docx", "doc", "heic"}


@answerer_bp.route("/attempts/upload-attachment", methods=["POST"])
@answerer_bp.route("/upload-answer-document", methods=["POST"])
def upload_attempt_attachment():
    """
    Upload candidate handwritten essay document/images for an active question.
    Supports single or multi-page batch uploads (.pdf, .jpg, .png, .webp, .docx, .doc, .heic).
    """
    raw_files = request.files.getlist("files") or request.files.getlist("file")
    if not raw_files and "file" in request.files:
        raw_files = [request.files["file"]]

    if not raw_files:
        return jsonify({"error": "No file uploaded"}), 400

    upload_dir = os.path.join(os.getcwd(), "uploads", "answer_sheets")
    os.makedirs(upload_dir, exist_ok=True)

    question_id = request.form.get("questionId", "q")
    attempt_id = request.form.get("attemptId", "attempt")
    uploaded_items = []

    for f in raw_files:
        if not f or not f.filename:
            continue
        orig_name = f.filename
        ext = orig_name.rsplit(".", 1)[-1].lower() if "." in orig_name else ""
        if ext not in ALLOWED_ANSWER_EXTENSIONS:
            return jsonify({
                "error": f"File format '.{ext}' is not supported. Allowed formats: {', '.join(sorted(ALLOWED_ANSWER_EXTENSIONS)).upper()}"
            }), 400

        # Unique secure filename
        unique_token = secrets.token_hex(6)
        safe_name = f"ans_{attempt_id}_{question_id}_{unique_token}.{ext}"
        target_path = os.path.join(upload_dir, safe_name)
        f.save(target_path)
        file_size = os.path.getsize(target_path)

        mime_type = f.content_type or ("application/pdf" if ext == "pdf" else f"image/{ext}" if ext in ("jpg", "jpeg", "png", "webp") else "application/octet-stream")
        file_url = f"/uploads/answer_sheets/{safe_name}"

        uploaded_items.append({
            "id": unique_token,
            "name": orig_name,
            "filename": safe_name,
            "url": file_url,
            "size": file_size,
            "type": mime_type,
            "extension": ext,
            "uploadedAt": datetime.utcnow().isoformat()
        })

    if not uploaded_items:
        return jsonify({"error": "Failed to upload files"}), 400

    return jsonify({
        "success": True,
        "message": f"Successfully uploaded {len(uploaded_items)} document(s)",
        "file": uploaded_items[0],
        "files": uploaded_items
    }), 201


@answerer_bp.route("/attempts/<attempt_id>/pause", methods=["POST"])
@answerer_bp.route("/attempts/pause", methods=["POST"])
def pause_attempt(attempt_id: str = None):
    """Explicitly checkpoint and pause candidate exam attempt."""
    save_attempt(attempt_id)
    return jsonify({
        "message": "Exam progress paused and saved securely.",
        "success": True,
        "isPaused": True
    })



@answerer_bp.route("/attempts/<attempt_id>/submit", methods=["POST"])
def submit_attempt(attempt_id):
    payload = request.get_json(silent=True) or {}
    answers = payload.get("answers", [])
    time_spent = int(payload.get("timeSpentSec", 0))
    user_id = str(payload.get("userId", "")).strip()

    db = get_db()

    attempt = None
    is_series = False
    if ObjectId.is_valid(str(attempt_id)):
        attempt = db.attempts.find_one({"_id": ObjectId(str(attempt_id))})
        if not attempt:
            attempt = db.series_attempts.find_one({"_id": ObjectId(str(attempt_id))})
            if attempt:
                is_series = True
    if not attempt:
        attempt = db.attempts.find_one({"_id": attempt_id})
        if not attempt:
            attempt = db.series_attempts.find_one({"_id": attempt_id})
            if attempt:
                is_series = True
    if not attempt:
        attempt = db.attempts.find_one({"_id": str(attempt_id)})
        if not attempt:
            attempt = db.series_attempts.find_one({"_id": str(attempt_id)})
            if attempt:
                is_series = True
    if not attempt:
        return jsonify({"error": "Attempt not found"}), 404

    question_times = payload.get("questionTimes") if isinstance(payload.get("questionTimes"), dict) else (attempt.get("questionTimes") or {})

    # If attempt is already submitted, return the stored result doc if available
    if attempt.get("status") == "submitted":
        existing_result = db.results.find_one({"$or": [{"attemptId": str(attempt["_id"])}, {"attemptId": str(attempt_id)}]})
        if existing_result:
            json_res = to_jsonable(existing_result)
            return jsonify({"result": json_res, **json_res}), 200
        return jsonify({"error": "Attempt already submitted"}), 409

    try:
        exam_id = attempt.get("examId") or attempt.get("paperId")
        exam = None
        series_paper = None
        series_doc = None

        if ObjectId.is_valid(str(exam_id)):
            exam = db.exams.find_one({"_id": ObjectId(str(exam_id))})
            if not exam:
                series_paper = db.series_papers.find_one({"_id": ObjectId(str(exam_id))})
        if not exam and not series_paper:
            exam = db.exams.find_one({"_id": exam_id})
            if not exam:
                series_paper = db.series_papers.find_one({"_id": exam_id})
        if not exam and not series_paper:
            exam = db.exams.find_one({"_id": str(exam_id)})
            if not exam:
                series_paper = db.series_papers.find_one({"_id": str(exam_id)})

        if series_paper:
            is_series = True
            series_id_val = series_paper.get("seriesId")
            if series_id_val:
                try:
                    series_doc = db.test_series.find_one({"_id": ObjectId(str(series_id_val))})
                except Exception:
                    series_doc = db.test_series.find_one({"_id": series_id_val})

            passing_percentage = float(series_paper.get("passingMarks") or 33)
            exam = {
                "_id": series_paper["_id"],
                "name": f"{series_doc.get('name', '')} — {series_paper.get('paperName', '')}" if series_doc else series_paper.get("paperName", "Test Series Paper"),
                "duration": series_paper.get("duration", 60),
                "passingPercentage": passing_percentage,
                "totalMarks": float(series_paper.get("totalMarks") or 100),
                "tenantId": series_paper.get("tenantId", DEFAULT_TENANT_ID),
                "negativeMarkingScheme": series_paper.get("negativeMarkingScheme", "none"),
            }
            questions = list(series_paper.get("questions", []))
        elif exam:
            passing_percentage = float(exam.get("passingPercentage", 40))
            q_match = [{"examId": exam_id}, {"examId": str(exam_id)}]
            if ObjectId.is_valid(str(exam_id)):
                q_match.append({"examId": ObjectId(str(exam_id))})
            questions = list(db.questions.find({"$or": q_match}))
        else:
            return jsonify({"error": "Exam not found"}), 404

        computed = compute_result(questions, answers, passing_percentage)
        # Ensure question times are properly recorded
        total_q_time = sum(int(v or 0) for v in question_times.values())
        if total_q_time == 0 and time_spent > 0:
            review_items = computed.get("review", [])
            answered_items = [it for it in review_items if it.get("userAnswer") and (len(it["userAnswer"]) > 0 if isinstance(it["userAnswer"], list) else bool(it["userAnswer"]))]
            targets = answered_items if answered_items else review_items
            if targets:
                avg_per_q = max(1, round(time_spent / len(targets)))
                for it in targets:
                    question_times[str(it["questionId"])] = avg_per_q

        q_map = {}
        for q in questions:
            for qkey in (q.get("qid"), q.get("id"), q.get("_id"), q.get("question_id")):
                if qkey is not None:
                    q_map[str(qkey)] = q

        question_review = [
            {
                "questionId": str(item["questionId"]),
                "question": item.get("question") or (q_map.get(str(item["questionId"])) or {}).get("question", ""),
                "context": item.get("context", "") or (q_map.get(str(item["questionId"])) or {}).get("context", ""),
                "contextType": item.get("contextType", "") or (q_map.get(str(item["questionId"])) or {}).get("contextType", ""),
                "type": item.get("type") or (q_map.get(str(item["questionId"])) or {}).get("type", "single"),
                "options": item.get("options") or (q_map.get(str(item["questionId"])) or {}).get("options", []),
                "isCorrect": item["isCorrect"],
                "userAnswer": item["userAnswer"],
                "correctAnswer": item["correctAnswer"] or (q_map.get(str(item["questionId"])) or {}).get("correctAnswer"),
                "marks": item["marks"],
                "section": item["section"],
                "timeSpentSec": max(0, int(question_times.get(str(item["questionId"]), 0) or 0)),
            }
            for item in computed.get("review", [])
        ]

        section_wise = {
            item["section"]: {
                "total": item["totalMarks"],
                "scored": item["scoredMarks"],
                "percentage": item.get("percentage", 0),
            }
            for item in computed.get("sectionBreakdown", [])
        }

        res_tenant_id = (
            attempt.get("tenantId")
            or (exam.get("tenantId") if exam else None)
            or DEFAULT_TENANT_ID
        )

        now_utc = datetime.utcnow()
        result_doc = {
            "attemptId": str(attempt["_id"]),
            "examId": str(exam["_id"]),
            "userId": str(attempt.get("userId", user_id)),
            "tenantId": str(res_tenant_id),
            "totalMarks": computed.get("totalMarks", 0),
            "scoredMarks": computed.get("scoredMarks", 0),
            "percentage": computed.get("percentage", 0),
            "passed": computed.get("passed", False),
            "percentile": 0,
            "sectionWise": section_wise,
            "questionReview": question_review,
            "submittedAt": now_utc,
            "timeSpentSec": time_spent,
            "questionTimes": question_times,
            "isSeries": is_series,
        }
        if is_series and series_paper:
            result_doc["paperId"] = str(series_paper["_id"])
            result_doc["seriesId"] = str(series_paper.get("seriesId", ""))
            result_doc["paperName"] = series_paper.get("paperName", "")
            result_doc["seriesName"] = series_doc.get("name", "") if series_doc else ""

        # Store or update the completed test result in MongoDB results collection
        db.results.update_one(
            {"attemptId": str(attempt["_id"])},
            {"$set": result_doc},
            upsert=True
        )

        # Update attempt record and link with evaluation queue
        if is_series:
            resolved_series_id = (series_paper.get("seriesId") if series_paper else None) or attempt.get("seriesId")
            resolved_paper_id = (series_paper.get("_id") if series_paper else None) or attempt.get("paperId")
            series_att_update = {
                "seriesId": resolved_series_id,
                "paperId": resolved_paper_id,
                "userId": str(attempt.get("userId", user_id)),
                "tenantId": (series_doc.get("tenantId") if series_doc else None) or res_tenant_id,
                "status": "submitted",
                "questionTimes": question_times,
                "timeSpentSec": time_spent,
                "submittedAt": now_utc,
                "scoredMarks": computed.get("scoredMarks", 0),
                "totalMarks": computed.get("totalMarks", 0) or exam.get("totalMarks", 100),
                "score": computed.get("scoredMarks", 0),
                "maxMarks": computed.get("totalMarks", 0) or exam.get("totalMarks", 100),
                "percentage": computed.get("percentage", 0),
                "passed": computed.get("passed", False),
                "questionReview": question_review,
                "sectionWise": section_wise,
                "answers": answers,
                "paperType": series_paper.get("paperType", "mcq") if series_paper else attempt.get("paperType", "mcq"),
                "seriesName": series_doc.get("name", "") if series_doc else attempt.get("seriesName", ""),
                "paperName": series_paper.get("paperName", "") if series_paper else attempt.get("paperName", ""),
            }
            # Upsert into series_attempts by attempt _id or by seriesId+paperId+userId
            res_up = db.series_attempts.update_one(
                {"_id": attempt["_id"]},
                {"$set": series_att_update},
                upsert=True
            )
            if resolved_series_id and resolved_paper_id:
                db.series_attempts.update_one(
                    {"seriesId": resolved_series_id, "paperId": resolved_paper_id, "userId": str(attempt.get("userId", user_id))},
                    {"$set": series_att_update},
                    upsert=True
                )
            # Upsert into series_evaluations collection for Admin Review workflow
            db.series_evaluations.update_one(
                {"attemptId": attempt["_id"]},
                {"$set": {
                    "attemptId": attempt["_id"],
                    "seriesId": attempt.get("seriesId") or (series_paper.get("seriesId") if series_paper else None),
                    "paperId": attempt.get("paperId") or (series_paper.get("_id") if series_paper else None),
                    "userId": str(attempt.get("userId", user_id)),
                    "score": computed.get("scoredMarks", 0),
                    "maxMarks": computed.get("totalMarks", 0) or exam.get("totalMarks", 100),
                    "percentage": computed.get("percentage", 0),
                    "feedback": "",
                    "evaluatedBy": "auto_scoring",
                    "evaluatedAt": now_utc,
                    "published": False,
                    "tenantId": res_tenant_id,
                }},
                upsert=True
            )
        else:
            db.attempts.update_one(
                {"_id": attempt["_id"]},
                {"$set": {"status": "submitted", "questionTimes": question_times, "timeSpentSec": time_spent, "submittedAt": now_utc}}
            )

        # Audit log the exam submission
        audit_log(
            "EXAM_SUBMITTED",
            user_id=str(result_doc.get("userId", user_id)),
            details={
                "attemptId": str(attempt["_id"]),
                "examId": str(exam["_id"]),
                "percentage": computed.get("percentage", 0),
                "passed": computed.get("passed", False),
                "isSeries": is_series,
            },
        )

        response_data = {
            "attemptId": str(result_doc["attemptId"]),
            "examId": str(result_doc["examId"]),
            "userId": str(result_doc["userId"]),
            "totalMarks": result_doc["totalMarks"],
            "scoredMarks": result_doc["scoredMarks"],
            "percentage": result_doc["percentage"],
            "passed": result_doc["passed"],
            "percentile": result_doc["percentile"],
            "sectionWise": result_doc["sectionWise"],
            "questionReview": question_review,
            "timeSpentSec": time_spent,
            "submittedAt": result_doc["submittedAt"].isoformat() + "Z",
            "isSeries": is_series,
        }

        return jsonify({"result": response_data, **response_data})
    except Exception as ex:
        import traceback
        print("[SUBMIT_ATTEMPT_ERROR]", traceback.format_exc())
        return jsonify({"error": f"Failed to calculate exam result: {str(ex)}"}), 500


@answerer_bp.route("/attempts/submit", methods=["POST"])
def submit_attempt_generic():
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId") or "").strip()
    exam_id_str = str(payload.get("examId") or payload.get("paperId") or "").strip()

    db = get_db()
    if not user_id or not exam_id_str:
        return jsonify({"error": "userId and examId are required"}), 400

    exam_matches = [exam_id_str]
    if ObjectId.is_valid(exam_id_str):
        exam_matches.append(ObjectId(exam_id_str))

    attempt = db.attempts.find_one({
        "examId": {"$in": exam_matches},
        "userId": user_id,
        "status": "in_progress"
    })
    if not attempt:
        attempt = db.series_attempts.find_one({
            "paperId": {"$in": exam_matches},
            "userId": user_id,
            "status": "in_progress"
        })
    if not attempt:
        attempt = db.attempts.find_one({
            "examId": {"$in": exam_matches},
            "userId": user_id,
        }, sort=[("startedAt", -1)])
    if not attempt:
        attempt = db.series_attempts.find_one({
            "paperId": {"$in": exam_matches},
            "userId": user_id,
        }, sort=[("startedAt", -1)])

    if not attempt or attempt.get("status") == "submitted":
        now = datetime.utcnow()
        exam_val = ObjectId(exam_id_str) if ObjectId.is_valid(exam_id_str) else exam_id_str
        is_sp = db.series_papers.find_one({"_id": exam_val}) if ObjectId.is_valid(exam_id_str) else None
        if not is_sp:
            is_sp = db.series_papers.find_one({"_id": exam_id_str})

        if is_sp:
            s_doc = db.test_series.find_one({"_id": is_sp.get("seriesId")})
            att_doc = {
                "seriesId": is_sp.get("seriesId"),
                "paperId": is_sp["_id"],
                "seriesName": s_doc.get("name", "") if s_doc else "",
                "paperName": is_sp.get("paperName", ""),
                "paperType": is_sp.get("paperType", "mcq"),
                "userId": user_id,
                "tenantId": is_sp.get("tenantId", DEFAULT_TENANT_ID),
                "status": "in_progress",
                "answers": payload.get("answers", []),
                "startedAt": now,
                "updatedAt": now,
                "submittedAt": None,
                "timeSpentSec": int(payload.get("timeSpentSec", 0)),
                "currentQuestionIndex": 0,
                "currentSection": "",
                "questionTimes": payload.get("questionTimes") or {},
            }
            res = db.series_attempts.insert_one(att_doc)
            attempt_id = str(res.inserted_id)
        else:
            attempt_doc = {
                "examId": exam_val,
                "userId": user_id,
                "status": "in_progress",
                "answers": payload.get("answers", []),
                "startedAt": now,
                "updatedAt": now,
                "submittedAt": None,
                "timeSpentSec": int(payload.get("timeSpentSec", 0)),
                "currentQuestionIndex": 0,
                "currentSection": "",
                "questionTimes": payload.get("questionTimes") or {},
            }
            res = db.attempts.insert_one(attempt_doc)
            attempt_id = str(res.inserted_id)
    else:
        attempt_id = str(attempt["_id"])

    return submit_attempt(attempt_id)


@answerer_bp.get("/results/<attempt_id>")
def get_result(attempt_id: str):
    db = get_db()
    try:
        oid = ObjectId(attempt_id)
    except Exception:
        return jsonify({"error": "Invalid attempt id"}), 400

    # Support both legacy and current Shine Exam result identifiers during migration.
    res = db.results.find_one({"attemptId": {"$in": [oid, attempt_id]}})
    if not res:
        return jsonify({"error": "Result not found"}), 404

    out = {**res}
    # Fill older reports with question text/options so every attempt renders like an exam paper.
    review = out.get("questionReview") or []
    if review and out.get("examId"):
        question_docs = list(db.questions.find({"examId": out["examId"]}))
        question_map = {}
        for question in question_docs:
            for raw_id in (question.get("qid"), question.get("id"), question.get("_id")):
                if raw_id is not None:
                    question_map[str(raw_id)] = question
        for item in review:
            question = question_map.get(str(item.get("questionId")))
            if question:
                item.setdefault("question", question.get("question"))
                item.setdefault("context", question.get("context", ""))
                item.setdefault("contextType", question.get("contextType", ""))
                item.setdefault("type", question.get("type"))
                item.setdefault("options", question.get("options", []))
                item.setdefault("correctAnswer", question.get("correctAnswer"))
                item.setdefault("section", question.get("section"))
        cohort = list(db.results.find({"examId": out["examId"]}, {"questionReview": 1, "percentage": 1, "userId": 1}))
        topper = max(cohort, key=lambda row: float(row.get("percentage", 0)), default=None)
        topper_times = {str(item.get("questionId")): int(item.get("timeSpentSec", 0) or 0) for item in (topper or {}).get("questionReview", [])}
        cohort_times = {}
        for result in cohort:
            for result_item in result.get("questionReview", []):
                seconds = int(result_item.get("timeSpentSec", 0) or 0)
                if seconds > 0:
                    cohort_times.setdefault(str(result_item.get("questionId")), []).append(seconds)
        for item in review:
            qid = str(item.get("questionId")); values = cohort_times.get(qid, [])
            item["avgTimeSec"] = round(sum(values) / len(values)) if values else 0
            item["topperTimeSec"] = topper_times.get(qid, 0)
            item["topperUserId"] = (topper or {}).get("userId", "")
        out["questionReview"] = review
    out["id"] = str(out.pop("_id"))
    out["attemptId"] = str(out.get("attemptId"))
    out["examId"] = str(out.get("examId"))

    return jsonify({"result": to_jsonable(out)})

"""
backend/routes/student_test_series.py
──────────────────────────────────────
Student-facing API routes for Test Series.
Enrollment-gated browsing, MCQ paper attempts, descriptive/essay uploads,
and result retrieval.
"""

from datetime import datetime
from pathlib import Path
import uuid

from bson import ObjectId
from flask import Blueprint, g, jsonify, request, send_file
from werkzeug.utils import secure_filename

from config.db import get_db
from utils.assessment_records import reference_values, stored_int
from utils.json import to_jsonable
from utils.tenant import get_request_tenant_id, DEFAULT_TENANT_ID
from services.scoring import compute_result

student_series_bp = Blueprint("student_series", __name__)

SUBMISSIONS_DIR = Path(__file__).resolve().parents[1] / "uploads" / "series_submissions"
SUBMISSIONS_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_SUBMISSION_EXTENSIONS = {"pdf", "doc", "docx", "jpg", "jpeg", "png", "webp", "heic"}


# ────────────────────────────────────────────────────────────────
# Helpers
# ────────────────────────────────────────────────────────────────

def _get_user(db, user_id: str):
    uid = str(user_id).strip()
    actor = g.get("current_user")
    if actor and actor.get("role") == "answerer":
        return actor if uid in (actor.get("userId"), actor.get("naxUnid")) else None
    return db.users.find_one({
        "$or": [{"userId": uid}, {"naxUnid": uid}],
        "role": "answerer"
    })


def _user_aliases(user_id, user_doc):
    user_doc = user_doc or {}
    return list(dict.fromkeys(uid for uid in (user_id, user_doc.get("userId"), user_doc.get("naxUnid")) if uid))


def _series_assignment(db, series_id, user_ids):
    return db.series_assignments.find_one({
        "seriesId": {"$in": reference_values(series_id)}, "userId": {"$in": user_ids},
    })


def _paper_visible(paper, user_ids, full_series_access):
    assigned = paper.get("assignedUserIds")
    if isinstance(assigned, str):
        return assigned in user_ids
    if assigned:
        return isinstance(assigned, list) and any(uid in assigned for uid in user_ids)
    return full_series_access


def _papers_for_student(db, series_id, user_ids, full_series_access):
    query = {"seriesId": {"$in": reference_values(series_id)}}
    if not full_series_access:
        query["assignedUserIds"] = {"$in": user_ids}
    return [paper for paper in db.series_papers.find(query).sort("paperNumber", 1)
            if _paper_visible(paper, user_ids, full_series_access)]


def _get_user_courses(db, user_id: str):
    """Return list of course IDs and course type tags enrolled by this student."""
    assignments = list(db.course_assignments.find({"userId": user_id}, {"courseId": 1}))
    if not assignments:
        return [], []
    course_ids = [a["courseId"] for a in assignments if a.get("courseId")]
    courses = list(db.courses.find({"_id": {"$in": course_ids}}, {"courseType": 1, "_id": 1}))
    course_types = [c.get("courseType", "") for c in courses if c.get("courseType")]
    return [str(c["_id"]) for c in courses], course_types


def _series_accessible(series, user_assigned_ids: set, user_course_types: list, user_doc: dict = None) -> bool:
    """Check if the series is accessible to this student (assigned, batch, or student match)."""
    # 1. Directly assigned via series_assignments
    if str(series.get("_id")) in user_assigned_ids:
        return True

    # 2. Check if student or student's batch is explicitly assigned in the series document
    if user_doc:
        uid = str(user_doc.get("userId", "")).strip()
        nax = str(user_doc.get("naxUnid", "")).strip()
        user_ids = [u for u in [uid, nax] if u]
        batch = str(user_doc.get("batch", "")).strip()
        batches = [str(b).strip() for b in (user_doc.get("batches") or []) if str(b).strip()]
        if batch and batch not in batches:
            batches.append(batch)

        assigned_students = series.get("assignedStudentIds") or series.get("assignedUsers") or []
        if isinstance(assigned_students, list) and any(u in assigned_students for u in user_ids):
            return True

        assigned_batches = series.get("assignedBatches") or []
        if isinstance(assigned_batches, list) and any(b in assigned_batches for b in batches):
            return True

    return False


def _can_open_paper(db, series, paper, user_id):
    user_doc = _get_user(db, user_id)
    ids = _user_aliases(user_id, user_doc)
    series_id = series["_id"]
    assigned = _series_assignment(db, series_id, ids)
    full_access = _series_accessible(series, {str(series_id)} if assigned else set(), [], user_doc)
    return _paper_visible(paper, ids, full_access)


def _attempt_status_for_paper(db, user_id: str, paper_id):
    """Return the latest attempt record for a user+paper combo."""
    return db.series_attempts.find_one(
        {"userId": user_id, "paperId": {"$in": reference_values(paper_id)}},
        sort=[("submittedAt", -1)]
    )


def _serialize_series_card(series, papers, user_id, db, *, assignment=None, full_series_access=True):
    """Serialize series as a student-facing card with per-paper attempt status and optional subject tracking."""
    selected_optional = assignment.get("optionalSubject", "") if assignment else ""

    # Collect all available optional subjects across papers in this series
    optional_subjects_set = set()
    for p in papers:
        if p.get("isOptional") and p.get("optionalSubject"):
            optional_subjects_set.add(p["optionalSubject"])
    available_optionals = sorted(list(optional_subjects_set))

    paper_list = []
    for p in papers:
        is_opt = bool(p.get("isOptional", False))
        opt_subject = p.get("optionalSubject", "")

        attempt = _attempt_status_for_paper(db, user_id, p["_id"])
        paper_list.append({
            "id": str(p["_id"]),
            "paperNumber": p.get("paperNumber", 1),
            "paperName": p.get("paperName", ""),
            "paperType": p.get("paperType", "mcq"),
            "duration": stored_int(p.get("duration"), 60),
            "totalMarks": stored_int(p.get("totalMarks"), 100),
            "questionCount": stored_int(p.get("questionCount")),
            "isOptional": is_opt,
            "optionalSubject": opt_subject,
            "subjectCategory": p.get("subjectCategory", "General Studies"),
            "paperStage": p.get("paperStage", "Mains"),
            "matchesUserOptional": (opt_subject == selected_optional) if is_opt and selected_optional else False,
            "submissionConfig": p.get("submissionConfig", {}),
            "attemptStatus": _resolve_attempt_status(attempt, p.get("paperType", "mcq")),
            "attemptId": str(attempt["_id"]) if attempt else None,
            "score": attempt.get("score") or attempt.get("scoredMarks") if attempt else None,
            "feedback": attempt.get("feedback", "") if attempt else "",
            "publishedAt": attempt.get("publishedAt") if attempt else None,
        })

    # Total and attempted calculations
    # If user has a selected optional, only count compulsory papers + their selected optional papers
    active_papers = [
        pp for pp in paper_list
        if not pp["isOptional"] or (selected_optional and pp["optionalSubject"] == selected_optional)
    ] if selected_optional else paper_list

    attempted_papers = sum(1 for pp in active_papers if pp["attemptStatus"] not in ("not_started", ""))
    total_active_marks = sum(pp["totalMarks"] for pp in active_papers) if active_papers else stored_int(series.get("totalMarks"))

    return {
        "id": str(series["_id"]),
        "name": str(series.get("name") or "Test Series"),
        "description": series.get("description", ""),
        "examType": series.get("examType", "other"),
        "status": series.get("status", "draft"),
        "availableFrom": series.get("availableFrom"),
        "validUntil": series.get("validUntil"),
        "totalMarks": total_active_marks,
        "passingPercentage": series.get("passingPercentage", 33),
        "paperCount": len(active_papers),
        "attemptedPapers": attempted_papers,
        "availableOptionalSubjects": available_optionals,
        "selectedOptionalSubject": selected_optional,
        "hasOptionalPapers": len(available_optionals) > 0,
        "requiresOptionalSelection": full_series_access and bool(available_optionals) and not selected_optional,
        "papers": paper_list,
    }


def _resolve_attempt_status(attempt, paper_type: str) -> str:
    if not attempt:
        return "not_started"
    status = attempt.get("status", "")
    if paper_type in ("descriptive", "essay"):
        # pending → submitted (under evaluation) → evaluated → published
        if status == "published":
            return "result_published"
        if status == "evaluated":
            return "under_evaluation"
        if status in ("submitted", "pending"):
            return "submitted"
        return "not_started"
    else:
        # MCQ
        if status == "submitted":
            return "submitted"
        if status == "in_progress":
            return "in_progress"
        return "not_started"


# ────────────────────────────────────────────────────────────────
# Browse Series
# ────────────────────────────────────────────────────────────────

@student_series_bp.route("", methods=["GET"])
@student_series_bp.route("/", methods=["GET"])
def list_accessible_series():
    """Student: List all test series accessible based on enrollment & assignments."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    exam_type = request.args.get("examType", "")

    # Get user's course enrollments
    _, user_course_types = _get_user_courses(db, user_id)

    user_doc = _get_user(db, user_id)
    user_ids = _user_aliases(user_id, user_doc)

    # Get series directly assigned to this student
    assigned = {
        str(row["seriesId"]): row for row in db.series_assignments.find({"userId": {"$in": user_ids}})
        if row.get("seriesId")
    }
    paper_series_ids = {str(series_id) for series_id in
                        db.series_papers.distinct("seriesId", {"assignedUserIds": {"$in": user_ids}})}

    # Fetch all active series for tenant
    tenant_id = get_request_tenant_id(user_doc)
    query = {"status": {"$regex": "^active$", "$options": "i"}}
    if tenant_id and tenant_id != "all":
        query["$or"] = [
            {"tenantId": tenant_id},
            {"tenantId": {"$exists": False}},
            {"tenantId": None},
        ]
    if exam_type:
        query["examType"] = exam_type

    all_series = list(db.test_series.find(query).sort("createdAt", -1))

    accessible = []
    for s in all_series:
        series_key = str(s["_id"])
        full_access = _series_accessible(s, assigned, user_course_types, user_doc)
        if full_access or series_key in paper_series_ids:
            papers = _papers_for_student(db, s["_id"], user_ids, full_access)
            if full_access or papers:
                accessible.append(_serialize_series_card(
                    s, papers, user_id, db, assignment=assigned.get(series_key), full_series_access=full_access,
                ))

    return jsonify({"series": to_jsonable(accessible)})


@student_series_bp.route("/<series_id>", methods=["GET"])
def get_series_detail(series_id):
    """Student: Get full series detail with per-paper attempt status."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    try:
        oid = ObjectId(series_id)
    except Exception:
        return jsonify({"error": "Invalid series ID"}), 400

    series = db.test_series.find_one({"_id": oid})
    if not series:
        return jsonify({"error": "Series not found"}), 404

    user_doc = _get_user(db, user_id)
    user_ids = _user_aliases(user_id, user_doc)

    # Access check
    _, user_course_types = _get_user_courses(db, user_id)
    assigned = _series_assignment(db, oid, user_ids)
    full_access = _series_accessible(series, {str(oid)} if assigned else set(), user_course_types, user_doc)
    papers = _papers_for_student(db, oid, user_ids, full_access)
    if not full_access and not papers:
        return jsonify({"error": "You do not have access to this series"}), 403

    return jsonify({"series": to_jsonable(_serialize_series_card(
        series, papers, user_id, db, assignment=assigned, full_series_access=full_access,
    ))})


@student_series_bp.route("/<series_id>/select-optional", methods=["POST"])
def select_optional_subject(series_id):
    """Student: Select or change optional subject track for a test series."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    user_id = str(data.get("userId", "")).strip()
    optional_subject = str(data.get("optionalSubject", "")).strip()

    if not user_id:
        return jsonify({"error": "userId required"}), 400
    if not optional_subject:
        return jsonify({"error": "optionalSubject required"}), 400

    try:
        series_oid = ObjectId(series_id)
    except Exception:
        return jsonify({"error": "Invalid series ID"}), 400

    series = db.test_series.find_one({"_id": series_oid})
    if not series:
        return jsonify({"error": "Series not found"}), 404

    user_doc = _get_user(db, user_id)
    user_ids = _user_aliases(user_id, user_doc)
    assignment = _series_assignment(db, series_oid, user_ids)
    if not _series_accessible(series, {str(series_oid)} if assignment else set(), [], user_doc):
        return jsonify({"error": "You do not have access to select a subject for this series"}), 403

    now = datetime.utcnow().isoformat()
    db.series_assignments.update_one(
        {"_id": assignment["_id"]} if assignment else {"seriesId": series_oid, "userId": user_id},
        {
            "$set": {
                "seriesId": series_oid,
                "userId": user_id,
                "optionalSubject": optional_subject,
                "assignedAt": now,
            }
        },
        upsert=True
    )

    papers = _papers_for_student(db, series_oid, user_ids, True)
    return jsonify({
        "message": f"Optional subject set to '{optional_subject}' successfully",
        "series": to_jsonable(_serialize_series_card(
            series, papers, user_id, db, assignment={"optionalSubject": optional_subject},
        )),
    })


# ────────────────────────────────────────────────────────────────
# MCQ Paper Attempt
# ────────────────────────────────────────────────────────────────

@student_series_bp.route("/<series_id>/papers/<paper_id>/start", methods=["GET"])
def start_mcq_paper(series_id, paper_id):
    """Student: Start or resume an MCQ paper attempt."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    try:
        series_oid = ObjectId(series_id)
        paper_oid = ObjectId(paper_id)
    except Exception:
        return jsonify({"error": "Invalid ID"}), 400

    series = db.test_series.find_one({"_id": series_oid})
    paper = db.series_papers.find_one({"_id": paper_oid, "seriesId": {"$in": reference_values(series_oid)}})
    if not series or not paper:
        return jsonify({"error": "Paper not found"}), 404
    if not _can_open_paper(db, series, paper, user_id):
        return jsonify({"error": "This paper is not assigned to you"}), 403
    if paper.get("paperType") != "mcq":
        return jsonify({"error": "This paper is not an MCQ paper"}), 400

    # Check if already submitted
    existing = _attempt_status_for_paper(db, user_id, paper_oid)
    if existing and existing.get("status") == "submitted":
        return jsonify({"error": "You have already submitted this paper"}), 400

    series_tenant_id = (series.get("tenantId") if series else None) or paper.get("tenantId") or DEFAULT_TENANT_ID

    now = datetime.utcnow()
    if not existing:
        new_att = {
            "seriesId": series_oid,
            "paperId": paper_oid,
            "seriesName": series.get("name", "") if series else "",
            "paperName": paper.get("paperName", ""),
            "paperType": "mcq",
            "userId": user_id,
            "tenantId": series_tenant_id,
            "status": "in_progress",
            "answers": {},
            "startedAt": now,
            "submittedAt": None,
            "score": None,
            "totalMarks": paper.get("totalMarks", 100),
            "maxMarks": paper.get("totalMarks", 100),
        }
        res = db.series_attempts.insert_one(new_att)
        existing = {"_id": res.inserted_id, "answers": {}}

    return jsonify({
        "exam": to_jsonable({
            "id": str(paper_oid),
            "testName": f"{series.get('name', '')} — {paper.get('paperName', '')}",
            "duration": paper.get("duration", 60),
            "passingPercentage": paper.get("passingMarks", 33),
            "questions": paper.get("questions", []),
            "timerMode": "overall",
            "negativeMarkingScheme": paper.get("negativeMarkingScheme", "none"),
            "seriesId": series_id,
            "paperId": paper_id,
            "isSeries": True,
        }),
        "attemptId": str(existing["_id"]) if existing else None,
        "savedAnswers": existing.get("answers", {}) if existing else {},
    })


@student_series_bp.route("/<series_id>/papers/<paper_id>/submit", methods=["POST"])
def submit_mcq_paper(series_id, paper_id):
    """Student: Submit MCQ answers for auto-grading."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    user_id = str(data.get("userId", "")).strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    try:
        series_oid = ObjectId(series_id)
        paper_oid = ObjectId(paper_id)
    except Exception:
        return jsonify({"error": "Invalid ID"}), 400

    series_ids = {"$in": reference_values(series_oid)}
    paper = db.series_papers.find_one({"_id": paper_oid, "seriesId": series_ids})
    if not paper:
        return jsonify({"error": "Paper not found"}), 404

    attempt = db.series_attempts.find_one({
        "seriesId": series_ids, "paperId": {"$in": reference_values(paper_oid)}, "userId": user_id,
    })
    if not attempt:
        return jsonify({"error": "Start an authorized attempt before submitting"}), 409
    from routes.answerer import submit_attempt
    return submit_attempt(str(attempt["_id"]))


# ────────────────────────────────────────────────────────────────
# Descriptive / Essay Submission
# ────────────────────────────────────────────────────────────────

@student_series_bp.route("/<series_id>/papers/<paper_id>/upload", methods=["POST"])
def upload_descriptive(series_id, paper_id):
    """Student: Upload a descriptive/essay submission file."""
    db = get_db()

    user_id = str(request.form.get("userId", "")).strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    try:
        series_oid = ObjectId(series_id)
        paper_oid = ObjectId(paper_id)
    except Exception:
        return jsonify({"error": "Invalid ID"}), 400

    series_ids = {"$in": reference_values(series_oid)}
    series = db.test_series.find_one({"_id": series_oid})
    paper = db.series_papers.find_one({"_id": paper_oid, "seriesId": series_ids})
    if not series or not paper:
        return jsonify({"error": "Paper not found"}), 404
    if not _can_open_paper(db, series, paper, user_id):
        return jsonify({"error": "This paper is not assigned to you"}), 403

    paper_type = paper.get("paperType", "")
    if paper_type not in ("descriptive", "essay"):
        return jsonify({"error": "This paper does not accept file submissions"}), 400

    # Check if already submitted (cannot re-submit)
    existing = db.series_attempts.find_one(
        {"seriesId": series_ids, "paperId": {"$in": reference_values(paper_oid)}, "userId": user_id}
    )
    if existing and existing.get("status") in ("submitted", "evaluated", "published", "pending"):
        return jsonify({"error": "You have already submitted this paper. Contact admin to allow re-submission."}), 400

    upload = request.files.get("file")
    if not upload:
        return jsonify({"error": "No file uploaded"}), 400

    original_name = secure_filename(upload.filename or "submission")
    ext = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
    if ext not in ALLOWED_SUBMISSION_EXTENSIONS:
        return jsonify({"error": f"Unsupported file type. Allowed: {', '.join(ALLOWED_SUBMISSION_EXTENSIONS)}"}), 400

    # Enforce file size limit from submission config
    sub_config = paper.get("submissionConfig", {})
    max_size_mb = int(sub_config.get("maxFileSizeMb", 10))
    upload.seek(0, 2)  # Seek to end
    file_size = upload.tell()
    upload.seek(0)
    if file_size > max_size_mb * 1024 * 1024:
        return jsonify({"error": f"File exceeds maximum allowed size of {max_size_mb} MB"}), 400

    # Check allowed formats from config
    allowed_formats = [f.lower() for f in sub_config.get("allowedFormats", list(ALLOWED_SUBMISSION_EXTENSIONS))]
    if ext not in allowed_formats:
        return jsonify({"error": f"This paper only accepts: {', '.join(allowed_formats)}"}), 400

    stored_name = f"{uuid.uuid4().hex}_{secure_filename(user_id)}_{secure_filename(paper_id)}.{ext}"
    path = SUBMISSIONS_DIR / stored_name
    upload.save(str(path))
    from utils.media_access import register_upload
    register_upload(path)

    word_count = int(request.form.get("wordCount", 0)) or None
    page_count = int(request.form.get("pageCount", 0)) or None

    now = datetime.utcnow()
    series = db.test_series.find_one({"_id": series_oid})

    attempt_doc = {
        "seriesId": series_oid,
        "paperId": paper_oid,
        "seriesName": series.get("name", "") if series else "",
        "paperName": paper.get("paperName", ""),
        "paperType": paper_type,
        "userId": user_id,
        "filename": stored_name,
        "originalName": original_name,
        "fileSizeBytes": file_size,
        "wordCount": word_count,
        "pageCount": page_count,
        "status": "pending",  # Awaiting admin evaluation
        "submittedAt": now,
        "score": None,
        "maxMarks": paper.get("totalMarks", 100),
        "feedback": "",
        "tenantId": (series.get("tenantId") if series else None) or paper.get("tenantId") or DEFAULT_TENANT_ID,
    }

    if existing:
        db.series_attempts.update_one({"_id": existing["_id"]}, {"$set": attempt_doc})
        attempt_id = str(existing["_id"])
    else:
        inserted = db.series_attempts.insert_one(attempt_doc)
        attempt_id = str(inserted.inserted_id)

    return jsonify({
        "attemptId": attempt_id,
        "message": "Submission received. Admin will evaluate and publish your result.",
        "submittedAt": now.isoformat() + "Z",
    }), 201


# ────────────────────────────────────────────────────────────────
# History & Results
# ────────────────────────────────────────────────────────────────

@student_series_bp.route("/history", methods=["GET"])
def student_series_history():
    """Student: All attempted series with aggregated scores."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    attempts = list(db.series_attempts.find({"userId": user_id}).sort("submittedAt", -1))
    if not attempts:
        return jsonify({"history": []})

    # Group by seriesId
    series_ids = list(set(a.get("seriesId") for a in attempts if a.get("seriesId")))
    series_docs = {str(s["_id"]): s for s in db.test_series.find({"_id": {"$in": series_ids}})}
    papers_docs = {
        str(p["_id"]): p
        for p in db.series_papers.find({"seriesId": {"$in": series_ids}})
    }

    grouped = {}
    for attempt in attempts:
        sid = str(attempt.get("seriesId", ""))
        if sid not in grouped:
            grouped[sid] = []
        grouped[sid].append(attempt)

    history = []
    for sid, atts in grouped.items():
        s = series_docs.get(sid, {})
        total_scored = sum(
            (a.get("score") or a.get("scoredMarks") or 0)
            for a in atts if a.get("status") in ("submitted", "evaluated", "published")
        )
        total_max = sum(
            (a.get("maxMarks") or a.get("totalMarks") or 0)
            for a in atts
        )
        paper_items = []
        for a in atts:
            pid = str(a.get("paperId", ""))
            p = papers_docs.get(pid, {})
            paper_items.append({
                "attemptId": str(a["_id"]),
                "paperId": pid,
                "paperName": a.get("paperName") or p.get("paperName", ""),
                "paperType": a.get("paperType", "mcq"),
                "score": a.get("score") or a.get("scoredMarks"),
                "maxMarks": a.get("maxMarks") or a.get("totalMarks"),
                "percentage": a.get("percentage"),
                "status": a.get("status", ""),
                "feedback": a.get("feedback", ""),
                "submittedAt": a.get("submittedAt"),
                "publishedAt": a.get("publishedAt"),
            })

        history.append({
            "seriesId": sid,
            "seriesName": s.get("name", atts[0].get("seriesName", "")),
            "examType": s.get("examType", ""),
            "totalScored": total_scored,
            "totalMax": total_max,
            "percentage": round(total_scored / total_max * 100, 2) if total_max else None,
            "paperResults": paper_items,
            "lastAttemptAt": max((a.get("submittedAt") for a in atts if a.get("submittedAt")), default=None),
        })

    history.sort(key=lambda x: x["lastAttemptAt"] or datetime.min, reverse=True)
    return jsonify({"history": to_jsonable(history)})


@student_series_bp.route("/results/<attempt_id>", methods=["GET"])
def get_attempt_result(attempt_id):
    """Student: Get detailed result for a single paper attempt."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()

    try:
        oid = ObjectId(attempt_id)
    except Exception:
        return jsonify({"error": "Invalid attempt ID"}), 400

    attempt = db.series_attempts.find_one({"_id": oid})
    if not attempt:
        return jsonify({"error": "Attempt not found"}), 404

    # Security: only the student or admin
    if user_id and attempt.get("userId") != user_id:
        return jsonify({"error": "Access denied"}), 403

    paper_type = attempt.get("paperType", "mcq")
    result = {
        "attemptId": str(attempt["_id"]),
        "seriesId": str(attempt.get("seriesId", "")),
        "paperId": str(attempt.get("paperId", "")),
        "seriesName": attempt.get("seriesName", ""),
        "paperName": attempt.get("paperName", ""),
        "paperType": paper_type,
        "status": attempt.get("status", ""),
        "submittedAt": attempt.get("submittedAt"),
        "score": attempt.get("score") or attempt.get("scoredMarks"),
        "maxMarks": attempt.get("maxMarks") or attempt.get("totalMarks"),
        "percentage": attempt.get("percentage"),
        "passed": attempt.get("passed"),
        "feedback": attempt.get("feedback", ""),
        "improvementSuggestions": attempt.get("improvementSuggestions", ""),
        "strengths": attempt.get("strengths", ""),
        "criteriaScores": attempt.get("criteriaScores", []),
        "annotatedFileUrl": attempt.get("annotatedFileUrl", ""),
        "evaluatedBy": attempt.get("evaluatedBy", ""),
        "evaluatedAt": attempt.get("evaluatedAt"),
        "publishedAt": attempt.get("publishedAt"),
    }

    # For MCQ: include question review
    if paper_type == "mcq":
        result["questionReview"] = attempt.get("questionReview", [])
        result["sectionWise"] = attempt.get("sectionWise", {})

    # For descriptive: result only shown if published
    if paper_type in ("descriptive", "essay"):
        if attempt.get("status") != "published":
            result["feedback"] = ""
            result["improvementSuggestions"] = ""
            result["strengths"] = ""
            result["criteriaScores"] = []
            result["score"] = None

    return jsonify({"result": to_jsonable(result)})

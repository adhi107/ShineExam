from flask import Blueprint, jsonify, request
from datetime import datetime, time
from bson import ObjectId
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

from config.db import get_db
from utils.json import to_jsonable
from utils.validators import require_fields
from services.document_parser import parse_document_file, validate_parsed_test_data
from services.exam_payload import read_exam_payload
from utils.assessment_records import exam_name, reference_values, stored_datetime, stored_float, stored_int
from utils.tenant import (
    get_request_tenant_id,
    build_tenant_filter,
    DEFAULT_TENANT_ID,
)

admin_exams_bp = Blueprint("admin_exams", __name__)


@admin_exams_bp.errorhandler(BadRequest)
@admin_exams_bp.errorhandler(RequestEntityTooLarge)
def exam_request_error(error):
    return jsonify({"error": error.description}), error.code


def _parse_validity_date(value, end_of_day=False):
    if value in (None, ""):
        return None
    try:
        raw = str(value).strip().replace("Z", "+00:00")
        parsed = datetime.fromisoformat(raw)
        if len(raw) == 10:
            parsed = datetime.combine(parsed.date(), time.max if end_of_day else time.min)
        return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
    except (TypeError, ValueError):
        raise ValueError("Validity dates must use YYYY-MM-DD format")


@admin_exams_bp.route("", methods=["GET"])
@admin_exams_bp.route("/", methods=["GET"])
def list_exams():
    db = get_db()
    tenant_id = get_request_tenant_id()
    filter_q = build_tenant_filter(tenant_id)

    exams = list(db.exams.find(filter_q, {"questions": 0}))
    assignments = list(db.exam_assignments.find({}, {"examId": 1, "userId": 1}))
    users = list(db.users.find({**filter_q}, {"userId": 1, "collegeName": 1}))

    user_college_by_id = {
        str(user.get("userId") or ""): str(user.get("collegeName") or "").strip()
        for user in users
        if user.get("userId")
    }
    assignment_summary = {}
    for assignment in assignments:
        exam_key = str(assignment.get("examId") or "")
        user_id = str(assignment.get("userId") or "").strip()
        if not exam_key or not user_id:
            continue
        summary = assignment_summary.setdefault(exam_key, {"userIds": set(), "colleges": set()})
        summary["userIds"].add(user_id)
        college_name = user_college_by_id.get(user_id, "")
        if college_name:
            summary["colleges"].add(college_name)

    out = []
    now = datetime.utcnow()
    for e in exams:
        exam_key = str(e["_id"])
        summary = assignment_summary.get(exam_key, {"userIds": set(), "colleges": set()})
        created_at = stored_datetime(e.get("createdAt"))
        available_from = stored_datetime(e.get("availableFrom")) or created_at
        valid_until = stored_datetime(e.get("validUntil"))
        stored_status = str(e.get("status") or "draft").strip().lower()
        if stored_status in {"published", "ongoing"}:
            stored_status = "active"
        effective_status = "expired" if valid_until and valid_until < now else "upcoming" if available_from and available_from > now else stored_status
        out.append({
            "id": exam_key,
            "name": exam_name(e),
            "duration": stored_int(e.get("duration")),
            "questions": stored_int(e.get("questionCount")),
            "sections": e.get("sections") or [],
            "passingPercentage": stored_int(e.get("passingPercentage"), 40),
            "targetBatch": e.get("targetBatch") or e.get("courseStream") or "All Batches",
            "createdAt": created_at.isoformat() if created_at else None,
            "updatedAt": stored_datetime(e.get("updatedAt")),
            "status": effective_status,
            "availableFrom": available_from,
            "validUntil": valid_until,
            "categoryId": e.get("categoryId"),
            "categoryName": e.get("categoryName"),
            "subcategoryId": e.get("subcategoryId"),
            "subcategoryName": e.get("subcategoryName"),
            "stage": e.get("stage"),
            "assignmentCount": len(summary["userIds"]),
            "assignedColleges": sorted(summary["colleges"]),
        })
    out.sort(key=lambda x: x.get("createdAt") or "", reverse=True)
    tests_payload = to_jsonable(out)
    return jsonify({"tests": tests_payload, "exams": tests_payload})


@admin_exams_bp.route("", methods=["POST"])
@admin_exams_bp.route("/", methods=["POST"])
def create_exam():
    """Create exam + questions.

    Payload:
    {
      "testName": "...",
      "duration": 60,
      "passingPercentage": 40,
      "sections": ["General"],
      "questions": [...]
    }
    """
    payload = read_exam_payload()
    if "name" in payload and "testName" not in payload:
        payload["testName"] = payload["name"]

    ok, msg = require_fields(payload, ["testName", "duration", "sections", "questions"])
    if not ok:
        return jsonify({"error": msg}), 400

    db = get_db()
    tenant_id = str(payload.get("tenantId") or get_request_tenant_id() or DEFAULT_TENANT_ID).strip()
    tenant_filter = build_tenant_filter(tenant_id)

    test_name = str(payload.get("testName") or payload.get("name") or "Untitled Test").strip()
    duration = int(payload.get("duration", 60))

    category_id = str(payload.get("categoryId") or "").strip()
    subcategory_id = str(payload.get("subcategoryId") or "").strip()
    stage = str(payload.get("stage") or "").strip()
    
    category = None
    if category_id:
        try:
            category = db.exam_categories.find_one({"_id": ObjectId(category_id), "isActive": {"$ne": False}})
        except Exception:
            category = None

    if not category:
        category = db.exam_categories.find_one({**tenant_filter, "isActive": {"$ne": False}}) or db.exam_categories.find_one({"isActive": {"$ne": False}})
        if category:
            category_id = str(category["_id"])

    subcategory = None
    if category:
        subs = category.get("subcategories", [])
        if subcategory_id:
            subcategory = next((item for item in subs if item.get("id") == subcategory_id and item.get("isActive", True)), None)
        if not subcategory and subs:
            subcategory = subs[0]
            subcategory_id = subcategory.get("id", "")

    if subcategory and not stage:
        stages = subcategory.get("stages", [])
        if stages:
            stage = stages[0]

    category_name = category.get("name") if category else "General Assessment"
    subcategory_name = subcategory.get("name") if subcategory else "General"
    stage_name = stage if stage else "Prelims"

    passing_percentage = int(payload.get("passingPercentage", 40))
    if not (1 <= passing_percentage <= 100):
        return jsonify({"error": "passingPercentage must be between 1 and 100"}), 400

    sections_input = payload.get("sections") or []
    questions = payload.get("questions") or []

    sections = []
    for s in sections_input:
        if isinstance(s, dict):
            sections.append(s.get("name", ""))
        else:
            sections.append(str(s))
    sections = [s for s in sections if s]

    if not isinstance(sections, list) or len(sections) == 0:
        sections = ["General"]
    if not isinstance(questions, list) or len(questions) == 0:
        return jsonify({"error": "questions must be a non-empty list"}), 400

    now = datetime.utcnow()
    try:
        available_from = _parse_validity_date(payload.get("availableFrom")) or now
        valid_until = _parse_validity_date(payload.get("validUntil"), end_of_day=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if valid_until and valid_until < available_from:
        return jsonify({"error": "Valid until date must be on or after the start date"}), 400

    exam_doc = {
        "name": test_name,
        "duration": duration,
        "passingPercentage": passing_percentage,
        "sections": sections,
        "negativeMarkingScheme": str(payload.get("negativeMarkingScheme") or "quarter").strip(),
        "negativeMarks": float(payload.get("negativeMarks", 0.25) or 0),
        "status": "active",
        "questionCount": len(questions),
        "tenantId": tenant_id,
        "createdAt": now,
        "updatedAt": now,
        "availableFrom": available_from,
        "validUntil": valid_until,
        "categoryId": category_id,
        "categoryName": category_name,
        "subcategoryId": subcategory_id,
        "subcategoryName": subcategory_name,
        "stage": stage_name,
    }

    exam_res = db.exams.insert_one(exam_doc)
    exam_id = exam_res.inserted_id

    q_docs = []
    for q in questions:
        if not q.get("type") or not q.get("question") or not q.get("section"):
            continue
        q_docs.append({
            "examId": exam_id,
            "tenantId": tenant_id,
            "qid": str(q.get("id") or q.get("question_id") or ""),
            "question_id": str(q.get("question_id") or q.get("id") or ""),
            "type": q.get("type"),
            "question": q.get("question"),
            **({"sourceFormatVersion": 2} if q.get("sourceFormatVersion") == 2 else {}),
            "context": q.get("context", ""),
            "contextType": q.get("contextType", ""),
            "groupId": q.get("groupId") or q.get("context_id") or q.get("sharedContentId"),
            "sharedContentId": q.get("sharedContentId") or q.get("groupId") or q.get("context_id"),
            "context_id": q.get("context_id") or q.get("groupId") or q.get("sharedContentId"),
            "questionRange": q.get("questionRange"),
            "sharedContent": q.get("sharedContent"),
            "options": q.get("options", []),
            "options_detail": q.get("options_detail", []),
            "correctAnswer": q.get("correctAnswer"),
            "correct_option_id": q.get("correct_option_id") or q.get("correctAnswer"),
            "section": q.get("section"),
            "sequence": q.get("sequence") or q.get("source_order") or 1,
            "source_order": q.get("source_order") or q.get("sequence") or 1,
            "marks": stored_int(q.get("marks")),
            "negativeMarks": stored_float(q.get("negativeMarks")),
            "chartData": q.get("chartData"),
            "tableData": q.get("tableData"),
            "visual_asset": q.get("visual_asset") or q.get("imageReference") or "",
            "visual_data": q.get("visual_data") or q.get("chartData") or q.get("tableData"),
            "visualId": q.get("visualId") or q.get("visual_id"),
            "visual_id": q.get("visual_id") or q.get("visualId"),
            "visualIds": q.get("visualIds") or ([q.get("visualId")] if q.get("visualId") else []),
            "visualReferences": q.get("visualReferences") or q.get("visuals") or [],
            "imageReference": q.get("imageReference") or "",
            "sourceReference": q.get("sourceReference"),
            "pageNumber": q.get("pageNumber"),
            "region": q.get("region"),
            "mappingConfidence": q.get("mappingConfidence", "HIGH"),
            "validationStatus": q.get("validationStatus", "passed"),
            "validationError": q.get("validationError", ""),
            "createdAt": now,
        })

    if len(q_docs) == 0:
        db.exams.delete_one({"_id": exam_id})
        return jsonify({"error": "No valid questions provided"}), 400

    db.questions.insert_many(q_docs)

    created_test = to_jsonable({
        "id": str(exam_id),
        "name": exam_doc["name"],
        "duration": exam_doc["duration"],
        "passingPercentage": exam_doc["passingPercentage"],
        "questions": exam_doc["questionCount"],
        "sections": exam_doc["sections"],
        "createdAt": exam_doc["createdAt"].isoformat(),
        "status": exam_doc["status"],
        "availableFrom": exam_doc.get("availableFrom") or exam_doc.get("createdAt"),
        "validUntil": exam_doc.get("validUntil"),
        "categoryId": exam_doc["categoryId"],
        "subcategoryId": exam_doc["subcategoryId"],
        "stage": exam_doc["stage"],
    })
    return jsonify({
        "test": created_test,
        "exam": created_test,
        "message": "Test created successfully",
    }), 201


@admin_exams_bp.route("/parse-document", methods=["POST"], strict_slashes=False)
def parse_document_route():
    # Existing callers keep their original parser and response contract.
    if request.form.get("parserVersion") == "2":
        from services.parser_v2.http_api import parse_request
        return parse_request()


    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    if not file or not file.filename:
        return jsonify({"error": "Selected file is empty"}), 400

    filename = file.filename
    try:
        file_bytes = file.read()
        if not file_bytes:
            return jsonify({"error": "Uploaded file is empty"}), 400

        sections, questions = parse_document_file(file_bytes, filename)
        if not questions:
            return jsonify({"error": "No questions could be parsed from the document. Please check the document structure."}), 400

        validation_report = validate_parsed_test_data(sections, questions)

        # Summarise context types & visual stats for frontend info panel & preview modal
        di_count = sum(1 for q in questions if q.get("contextType") == "table" or q.get("tableData"))
        passage_count = sum(1 for q in questions if q.get("contextType") == "passage")
        graph_count = sum(1 for q in questions if q.get("contextType") == "graph" or q.get("chartData"))
        image_count = sum(1 for q in questions if "data:image" in (q.get("context") or "") or "![" in (q.get("context") or ""))
        
        passed_count = sum(1 for q in questions if q.get("validationStatus") == "passed")
        needs_review_count = sum(1 for q in questions if q.get("validationStatus") == "failed")

        return jsonify({
            "success": True,
            "filename": filename,
            "sections": sections,
            "questions": questions,
            "totalParsed": len(questions),
            "validation": validation_report,
            "stats": {
                "totalQuestions": len(questions),
                "textQuestions": len(questions) - graph_count - di_count - passage_count,
                "chartQuestions": graph_count,
                "tableQuestions": di_count,
                "passageBased": passage_count,
                "imagesCount": image_count,
                "validationPassed": passed_count,
                "needsReview": needs_review_count,
                "dataInterpretation": di_count,
                "graphBased": graph_count,
                "plainMCQ": len(questions) - di_count - passage_count - graph_count,
            }
        })
    except Exception:
        return jsonify({"error": "Failed to parse document"}), 500


@admin_exams_bp.route("/<exam_id>", methods=["GET"])
@admin_exams_bp.route("/<exam_id>/", methods=["GET"])
def get_exam(exam_id: str):
    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    exam = db.exams.find_one({"_id": oid})
    if not exam:
        return jsonify({"error": "Exam not found"}), 404

    qs = list(db.questions.find({"examId": {"$in": reference_values(oid)}}))

    out_questions = []
    for q in qs:
        out_questions.append({
            "id": str(q.get("qid") or q.get("_id")),
            "_id": str(q.get("_id")),
            "type": q.get("type"),
            "question": q.get("question"),
            **({"sourceFormatVersion": 2} if q.get("sourceFormatVersion") == 2 else {}),
            "context": q.get("context", ""),
            "contextType": q.get("contextType", ""),
            "groupId": q.get("groupId") or q.get("sharedContentId"),
            "sharedContentId": q.get("sharedContentId") or q.get("groupId"),
            "questionRange": q.get("questionRange"),
            "sharedContent": q.get("sharedContent"),
            "options": q.get("options", []),
            "correctAnswer": q.get("correctAnswer"),
            "section": q.get("section"),
            "marks": stored_int(q.get("marks")),
            "negativeMarks": stored_float(q.get("negativeMarks")),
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
            "validationStatus": q.get("validationStatus", "passed"),
            "validationError": q.get("validationError", ""),
        })

    return jsonify({
        "test": to_jsonable({
            "id": str(exam["_id"]),
            "testName": exam_name(exam),
            "duration": stored_int(exam.get("duration")),
            "passingPercentage": stored_int(exam.get("passingPercentage"), 40),
            "sections": exam.get("sections") or [],
            "status": exam.get("status", "draft"),
            "negativeMarkingScheme": exam.get("negativeMarkingScheme", "quarter"),
            "negativeMarks": stored_float(exam.get("negativeMarks", 0.25)),
            "questions": out_questions,
            "createdAt": exam.get("createdAt"),
            "updatedAt": exam.get("updatedAt"),
            "availableFrom": exam.get("availableFrom") or exam.get("createdAt"),
            "validUntil": exam.get("validUntil"),
            "categoryId": exam.get("categoryId"),
            "categoryName": exam.get("categoryName"),
            "subcategoryId": exam.get("subcategoryId"),
            "subcategoryName": exam.get("subcategoryName"),
            "stage": exam.get("stage"),
        })
    })


@admin_exams_bp.route("/<exam_id>", methods=["PUT"])
@admin_exams_bp.route("/<exam_id>/", methods=["PUT"])
def update_exam(exam_id: str):
    payload = read_exam_payload()
    if "name" in payload and "testName" not in payload:
        payload["testName"] = payload["name"]

    ok, msg = require_fields(payload, ["testName", "duration", "sections", "questions"])
    if not ok:
        return jsonify({"error": msg}), 400
    questions = payload["questions"]
    if not isinstance(questions, list) or not questions or any(not isinstance(q, dict) for q in questions):
        return jsonify({"error": "Provide a non-empty list of questions"}), 400

    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    exam = db.exams.find_one({"_id": oid})
    if not exam:
        return jsonify({"error": "Exam not found"}), 404

    category_id = str(payload.get("categoryId") or exam.get("categoryId") or "").strip()
    subcategory_id = str(payload.get("subcategoryId") or exam.get("subcategoryId") or "").strip()
    stage = str(payload.get("stage") or exam.get("stage") or "").strip()

    category = None
    if category_id:
        try:
            category = db.exam_categories.find_one({"_id": ObjectId(category_id), "isActive": {"$ne": False}})
        except Exception:
            category = None

    if not category:
        category = db.exam_categories.find_one({"isActive": {"$ne": False}})
        if category:
            category_id = str(category["_id"])

    subcategory = None
    if category:
        subs = category.get("subcategories", [])
        if subcategory_id:
            subcategory = next((item for item in subs if item.get("id") == subcategory_id and item.get("isActive", True)), None)
        if not subcategory and subs:
            subcategory = subs[0]
            subcategory_id = subcategory.get("id", "")

    if subcategory and not stage:
        stages = subcategory.get("stages", [])
        if stages:
            stage = stages[0]

    category_name = category.get("name") if category else (exam.get("categoryName") or "General Assessment")
    subcategory_name = subcategory.get("name") if subcategory else (exam.get("subcategoryName") or "General")
    stage_name = stage if stage else (exam.get("stage") or "Prelims")

    passing_percentage = int(payload.get("passingPercentage", 40))
    if not (1 <= passing_percentage <= 100):
        return jsonify({"error": "passingPercentage must be between 1 and 100"}), 400

    now = datetime.utcnow()
    try:
        available_from = (_parse_validity_date(payload.get("availableFrom"))
                          or stored_datetime(exam.get("availableFrom"))
                          or stored_datetime(exam.get("createdAt")) or now)
        valid_until = _parse_validity_date(payload.get("validUntil"), end_of_day=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if valid_until and valid_until < available_from:
        return jsonify({"error": "Valid until date must be on or after the start date"}), 400
    sections_input = payload.get("sections") or []

    sections = []
    for s in sections_input:
        if isinstance(s, dict):
            sections.append(s.get("name", ""))
        else:
            sections.append(str(s))
    sections = [s for s in sections if s]

    update = {
        "name": str(payload["testName"]).strip(),
        "duration": int(payload["duration"]),
        "passingPercentage": passing_percentage,
        "sections": sections,
        "negativeMarkingScheme": str(payload.get("negativeMarkingScheme") or exam.get("negativeMarkingScheme") or "quarter").strip(),
        "negativeMarks": float(payload.get("negativeMarks", exam.get("negativeMarks", 0.25)) or 0),
        "targetBatch": str(payload.get("targetBatch") or payload.get("courseStream") or exam.get("targetBatch") or "All Batches").strip(),
        "questionCount": len(questions),
        "updatedAt": now,
        "availableFrom": available_from,
        "validUntil": valid_until,
        "categoryId": category_id,
        "categoryName": category_name,
        "subcategoryId": subcategory_id,
        "subcategoryName": subcategory_name,
        "stage": stage_name,
    }

    q_docs = []
    for q in questions:
        marks = stored_int(q.get("marks", 0), None)
        negative_marks = stored_float(q.get("negativeMarks") or 0, None)
        if marks is None or negative_marks is None:
            return jsonify({"error": f"Question {len(q_docs) + 1} has invalid marks"}), 400
        q_docs.append({
            "examId": oid,
            "qid": str(q.get("id") or ""),
            "type": q.get("type"),
            "question": q.get("question"),
            **({"sourceFormatVersion": 2} if q.get("sourceFormatVersion") == 2 else {}),
            "context": q.get("context", ""),
            "contextType": q.get("contextType", ""),
            "groupId": q.get("groupId") or q.get("sharedContentId"),
            "sharedContentId": q.get("sharedContentId") or q.get("groupId"),
            "questionRange": q.get("questionRange"),
            "sharedContent": q.get("sharedContent"),
            "options": q.get("options", []),
            "correctAnswer": q.get("correctAnswer"),
            "section": q.get("section"),
            "marks": marks,
            "negativeMarks": negative_marks,
            "chartData": q.get("chartData"),
            "tableData": q.get("tableData"),
            "visual_asset": q.get("visual_asset") or q.get("imageReference") or "",
            "visual_data": q.get("visual_data") or q.get("chartData") or q.get("tableData"),
            "visualId": q.get("visualId"),
            "visualIds": q.get("visualIds") or ([q.get("visualId")] if q.get("visualId") else []),
            "visualReferences": q.get("visualReferences") or q.get("visuals") or [],
            "imageReference": q.get("imageReference") or "",
            "sourceReference": q.get("sourceReference"),
            "pageNumber": q.get("pageNumber"),
            "region": q.get("region"),
            "mappingConfidence": q.get("mappingConfidence", "HIGH"),
            "validationStatus": q.get("validationStatus", "passed"),
            "validationError": q.get("validationError", ""),
            "createdAt": now,
        })

    db.exams.update_one({"_id": oid}, {"$set": update})
    db.questions.delete_many({"examId": {"$in": reference_values(oid)}})
    db.questions.insert_many(q_docs)

    return jsonify({"message": "Updated"})


@admin_exams_bp.route("/<exam_id>", methods=["DELETE"])
@admin_exams_bp.route("/<exam_id>/", methods=["DELETE"])
def delete_exam(exam_id: str):
    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    exam = db.exams.find_one({"_id": oid})
    if not exam:
        return jsonify({"error": "Exam not found"}), 404

    db.exams.delete_one({"_id": oid})
    db.questions.delete_many({"examId": {"$in": reference_values(oid)}})
    db.exam_assignments.delete_many({"examId": {"$in": reference_values(oid)}})
    db.attempts.delete_many({"examId": oid})
    db.results.delete_many({"examId": oid})
    return jsonify({"message": "Deleted"})


@admin_exams_bp.route("/<exam_id>/publish", methods=["POST"])
@admin_exams_bp.route("/<exam_id>/publish/", methods=["POST"])
def publish_exam(exam_id: str):
    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    res = db.exams.update_one({"_id": oid}, {"$set": {"status": "active", "updatedAt": datetime.utcnow()}})
    if res.matched_count == 0:
        return jsonify({"error": "Exam not found"}), 404
    return jsonify({"message": "Published"})


@admin_exams_bp.route("/<exam_id>/assign", methods=["POST"])
@admin_exams_bp.route("/<exam_id>/assign/", methods=["POST"])
def assign_exam(exam_id: str):
    payload = request.get_json(silent=True) or {}
    userIds = payload.get("userIds") or []
    batches = payload.get("batches") or []

    if not isinstance(userIds, list):
        userIds = []
    if not isinstance(batches, list):
        batches = []

    db = get_db()
    try:
        oid = ObjectId(exam_id)
    except Exception:
        return jsonify({"error": "Invalid exam id"}), 400

    exam = db.exams.find_one({"_id": oid})
    if not exam:
        return jsonify({"error": "Exam not found"}), 404

    tenant_id = get_request_tenant_id()
    filter_q = build_tenant_filter(tenant_id)

    target_user_ids = set(str(uid).strip() for uid in userIds if str(uid).strip())
    clean_batches = [str(b).strip() for b in batches if str(b).strip()] if batches else []

    # If batches are provided, resolve all candidate user IDs in those batches
    if clean_batches:
        batch_users = list(db.users.find(
            {"role": "answerer", "$or": [
                {"batch": {"$in": clean_batches}},
                {"batches": {"$in": clean_batches}}
            ]},
            {"userId": 1, "naxUnid": 1}
        ))
        for bu in batch_users:
            if bu.get("userId"):
                target_user_ids.add(str(bu["userId"]).strip())
            if bu.get("naxUnid"):
                target_user_ids.add(str(bu["naxUnid"]).strip())

    if not target_user_ids and not clean_batches:
        return jsonify({"error": "No students or batches selected to assign"}), 400

    now = datetime.utcnow()
    upserts = 0
    for uid in target_user_ids:
        db.exam_assignments.update_one(
            {"examId": oid, "userId": uid},
            {"$setOnInsert": {"createdAt": now}, "$set": {"status": "assigned", "updatedAt": now}},
            upsert=True,
        )
        # Clear past submitted attempts on explicit admin assignment/re-assignment
        db.attempts.delete_many({"examId": oid, "userId": uid})
        upserts += 1

    # Also update the exam document itself
    update_doc = {"$set": {"status": "published", "updatedAt": now}}
    if target_user_ids:
        update_doc["$addToSet"] = update_doc.get("$addToSet", {})
        update_doc["$addToSet"]["assignedStudentIds"] = {"$each": list(target_user_ids)}
    if clean_batches:
        update_doc["$addToSet"] = update_doc.get("$addToSet", {})
        update_doc["$addToSet"]["assignedBatches"] = {"$each": clean_batches}

    db.exams.update_one({"_id": oid}, update_doc)

    return jsonify({
        "message": "Assigned successfully",
        "assigned": upserts,
        "batches": clean_batches,
        "totalAssigned": upserts
    })

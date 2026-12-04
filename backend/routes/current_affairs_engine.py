"""
backend/routes/current_affairs_engine.py
────────────────────────────────────────
Enterprise Current Affairs Management & Learning System.
Features:
- Admin Dashboard metrics, article authoring (Draft/Scheduled/Published/Archived)
- 24+ Configurable categories, syllabus mapping (UPSC GS1-4, APPSC, TSPSC), priority levels
- Duplicate detection, source attribution
- Daily Current Affairs Quizzes with manual assignment integration
- Student Reader with bookmarks, private personal notes, revision filters & reading analytics
"""

import base64
import io
import mimetypes
import re
import json
from datetime import datetime
import hashlib
from pathlib import Path
import uuid
from bson import ObjectId
from flask import Blueprint, g, jsonify, request, send_file
from werkzeug.utils import secure_filename

# ── Document Extraction Libraries ──────────────────────────────────────────
try:
    import fitz  # PyMuPDF
    _HAVE_FITZ = True
except ImportError:
    _HAVE_FITZ = False

try:
    import docx as python_docx
    _HAVE_DOCX = True
except ImportError:
    _HAVE_DOCX = False

try:
    import pdfplumber
    _HAVE_PLUMBER = True
except ImportError:
    _HAVE_PLUMBER = False

try:
    import PyPDF2
    _HAVE_PYPDF2 = True
except ImportError:
    _HAVE_PYPDF2 = False

from config.db import get_db
from utils.json import to_jsonable
from utils.tenant import get_request_tenant_id, DEFAULT_TENANT_ID
from utils.validators import require_fields
from utils.audit import log_audit_event

ca_engine_bp = Blueprint("current_affairs_engine", __name__)

UPLOAD_ATTACHMENTS_DIR = Path(__file__).resolve().parents[1] / "uploads" / "attachments"
UPLOAD_ATTACHMENTS_DIR.mkdir(parents=True, exist_ok=True)


def _extract_text_from_file(file_bytes: bytes, filename: str) -> str:
    """Extract raw text from PDF, DOCX, XLSX, CSV, TXT, or other document formats."""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    text_chunks = []

    if ext == "pdf":
        if _HAVE_FITZ:
            try:
                doc = fitz.open(stream=file_bytes, filetype="pdf")
                for page in doc:
                    t = page.get_text()
                    if t:
                        text_chunks.append(t)
            except Exception:
                pass
        if not text_chunks and _HAVE_PLUMBER:
            try:
                with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                    for page in pdf.pages:
                        t = page.extract_text() or ""
                        if t:
                            text_chunks.append(t)
            except Exception:
                pass
        if not text_chunks and _HAVE_PYPDF2:
            try:
                reader = PyPDF2.PdfReader(io.BytesIO(file_bytes))
                for page in reader.pages:
                    t = page.extract_text() or ""
                    if t:
                        text_chunks.append(t)
            except Exception:
                pass
    elif ext in ("docx", "doc"):
        if _HAVE_DOCX:
            try:
                doc = python_docx.Document(io.BytesIO(file_bytes))
                for p in doc.paragraphs:
                    if p.text.strip():
                        text_chunks.append(p.text)
                for table in doc.tables:
                    for row in table.rows:
                        row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                        if row_text:
                            text_chunks.append(row_text)
            except Exception:
                pass
    elif ext in ("xlsx", "xls", "csv", "tsv"):
        try:
            raw_str = file_bytes.decode("utf-8", errors="ignore")
            text_chunks.append(raw_str)
        except Exception:
            pass
    else:
        try:
            raw_str = file_bytes.decode("utf-8", errors="ignore")
            text_chunks.append(raw_str)
        except Exception:
            pass

    return "\n".join(text_chunks).strip()


def _extract_ca_content_from_file(file_bytes: bytes, filename: str) -> dict:
    """
    Intelligently analyze document text and extract structured Current Affairs fields:
    - Title / Headline
    - Category & Subcategory
    - Executive Summary
    - Detailed In-depth Analysis
    - Key Takeaways / Points
    - Important Facts & Figures
    - MCQ Practice Questions
    """
    full_text = _extract_text_from_file(file_bytes, filename)

    # 1. Try to extract MCQs / practice questions using question parser
    extracted_questions = []
    try:
        from services.document_parser import parse_document_file
        _, q_objs = parse_document_file(file_bytes, filename)
        if q_objs:
            for q in q_objs:
                extracted_questions.append({
                    "question": q.get("question", ""),
                    "options": q.get("options", []),
                    "correctAnswer": q.get("correctAnswer", ""),
                    "explanation": q.get("explanation", "") or q.get("solution", ""),
                    "marks": q.get("marks", 2),
                    "negativeMarks": q.get("negativeMarks", 0.66)
                })
    except Exception:
        pass

    # 2. Extract Title / Headline
    lines = [line.strip() for line in full_text.splitlines() if line.strip()]
    title = ""
    for l in lines:
        cleaned = re.sub(
            r'^(page\s+\d+|daily\s+current\s+affairs|current\s+affairs|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b',
            '',
            l,
            flags=re.IGNORECASE
        ).strip()
        if len(cleaned) > 12 and not cleaned.isdigit():
            title = cleaned[:180]
            break
    if not title:
        title = filename.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").title()

    # 3. Detect Category
    category = "National"
    text_lower = full_text.lower()
    cat_keywords = {
        "Polity & Governance": ["parliament", "constitution", "supreme court", "governance", "bill", "act", "election", "judiciary", "article", "cabinet", "amendment"],
        "Economy": ["gdp", "rbi", "inflation", "fiscal", "economy", "monetary", "repo rate", "banking", "finance", "trade", "export", "import", "budget", "tax"],
        "Science & Technology": ["isro", "nasa", "ai", "artificial intelligence", "quantum", "biotechnology", "semiconductor", "cyber", "satellite", "5g", "supercomputer"],
        "Environment & Ecology": ["climate", "cop28", "cop29", "biodiversity", "wildlife", "forest", "pollution", "renewable", "carbon", "tiger", "sanctuary", "environment"],
        "Defence": ["drdo", "missile", "indian army", "navy", "air force", "defence", "exercise", "warship", "submarine", "frigate", "fighter jet"],
        "Space": ["chandrayaan", "gaganyaan", "aditya", "space", "launch vehicle", "orbit", "payload", "telescope"],
        "International": ["un", "united nations", "g20", "brics", "asean", "bilateral", "treaty", "foreign", "summit", "geopolitics", "who", "wto", "imf"],
        "Government Schemes": ["yojana", "scheme", "pradhan mantri", "initiative", "mission", "portal", "subsidies", "welfare"],
        "Reports & Indices": ["index", "ranking", "report", "survey", "published by", "scorecard", "rank"],
        "Andhra Pradesh": ["andhra pradesh", "amaravati", "visakhapatnam", "ap cabinet", "appsc"],
        "Telangana": ["telangana", "hyderabad", "tspsc", "kaleshwaram", "tg cabinet"],
        "Social Issues": ["education", "health", "poverty", "gender", "tribal", "employment", "caste", "census"]
    }
    for cat_name, kws in cat_keywords.items():
        if any(kw in text_lower for kw in kws):
            category = cat_name
            break

    # 4. Extract Key Points / Bullets
    key_points = []
    bullet_regex = re.compile(r'^\s*([•\-\*■◆]|(?:\d+\.))\s+(.*)$')
    for l in lines:
        m = bullet_regex.match(l)
        if m:
            pt = m.group(2).strip()
            if 15 < len(pt) < 300:
                key_points.append(pt)
        elif l.lower().startswith("key point") or l.lower().startswith("highlight") or l.lower().startswith("takeaway"):
            continue

    if not key_points:
        sentences = [s.strip() for s in re.split(r'\.\s+', full_text) if 25 < len(s.strip()) < 250]
        key_points = sentences[:5]
    else:
        key_points = key_points[:8]

    # 5. Extract Important Facts & Figures
    important_facts = []
    for l in lines:
        if any(kw in l.lower() for kw in ["percent", "%", "crore", "lakh", "billion", "million", "committee", "headed by", "established in", "target", "allocated", "ranked"]):
            if 20 <= len(l) <= 220:
                important_facts.append(l)
    important_facts = important_facts[:6]

    # 6. Extract Summary
    paragraphs = [p.strip() for p in full_text.split("\n\n") if len(p.strip()) > 40]
    if not paragraphs:
        paragraphs = [p.strip() for p in full_text.splitlines() if len(p.strip()) > 40]

    short_summary = ""
    if paragraphs:
        short_summary = " ".join(paragraphs[:2])
        if len(short_summary) > 450:
            short_summary = short_summary[:447] + "..."
    else:
        short_summary = full_text[:300]

    detailed_body = "\n\n".join(paragraphs[2:8]) if len(paragraphs) > 2 else full_text[len(short_summary):2500].strip()

    return {
        "title": title,
        "category": category,
        "shortSummary": short_summary.strip(),
        "detailedExplanation": detailed_body.strip(),
        "keyPoints": key_points,
        "importantFacts": important_facts,
        "questions": extracted_questions,
        "rawText": full_text[:12000]
    }


def _serialize(doc):
    if not doc:
        return None
    doc["id"] = str(doc.get("_id", ""))
    return doc


def _compute_article_hash(title: str, date: str) -> str:
    content = title.strip().lower() + "_" + str(date).strip()
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


DEFAULT_CATEGORIES = [
    "National", "International", "Polity & Governance", "Economy",
    "Environment & Ecology", "Science & Technology", "Defence", "Space",
    "Geography", "History & Culture", "Social Issues", "Government Schemes",
    "Reports & Indices", "Awards & Honours", "Sports", "Important Appointments",
    "International Relations", "Agriculture", "Banking & Finance", "Infrastructure",
    "Andhra Pradesh", "Telangana", "State Government", "Miscellaneous"
]


# ────────────────────────────────────────────────────────────────
# 1. Admin Dashboard Stats & Metrics
# ────────────────────────────────────────────────────────────────

@ca_engine_bp.route("/admin/dashboard", methods=["GET"])
def get_admin_ca_dashboard_stats():
    """Admin: Overview cards and engagement metrics."""
    db = get_db()
    tenant_id = get_request_tenant_id()
    query = {}
    if tenant_id and tenant_id != "all":
        query["$or"] = [
            {"tenantId": tenant_id},
            {"tenantId": {"$exists": False}},
            {"tenantId": None},
        ]

    today_str = datetime.utcnow().strftime("%Y-%m-%d")
    month_str = datetime.utcnow().strftime("%Y-%m")

    today_count = db.current_affairs.count_documents({**query, "publishDate": today_str})
    month_count = db.current_affairs.count_documents({**query, "month": month_str, "status": "published"})
    draft_count = db.current_affairs.count_documents({**query, "status": "draft"})
    scheduled_count = db.current_affairs.count_documents({**query, "status": "scheduled"})
    total_articles = db.current_affairs.count_documents(query)
    total_bookmarks = db.current_affair_bookmarks.count_documents({})
    total_notes = db.current_affair_notes.count_documents({})
    total_quizzes = db.current_affair_quizzes.count_documents(query)

    # Category distribution
    cat_pipeline = [
        {"$match": query},
        {"$group": {"_id": "$category", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}}
    ]
    cat_stats = list(db.current_affairs.aggregate(cat_pipeline))

    return jsonify({
        "metrics": {
            "todayArticles": today_count,
            "publishedThisMonth": month_count,
            "drafts": draft_count,
            "scheduled": scheduled_count,
            "totalArticles": total_articles,
            "totalBookmarks": total_bookmarks,
            "totalNotes": total_notes,
            "totalQuizzes": total_quizzes,
        },
        "categoryStats": [{"category": c["_id"] or "General", "count": c["count"]} for c in cat_stats]
    })


# ────────────────────────────────────────────────────────────────
# 2. Daily Current Affairs CRUD & Workflow
# ────────────────────────────────────────────────────────────────

@ca_engine_bp.route("/articles", methods=["GET"])
def list_articles():
    """List current affairs with advanced compound filters and role-aware status defaults."""
    db = get_db()
    tenant_id = get_request_tenant_id()
    and_conditions = []

    if tenant_id and tenant_id != "all":
        and_conditions.append({
            "$or": [
                {"tenantId": tenant_id},
                {"tenantId": {"$exists": False}},
                {"tenantId": None},
            ]
        })

    category = request.args.get("category")
    status = request.args.get("status")
    exam = request.args.get("exam")
    stage = request.args.get("stage")
    priority = request.args.get("priority")
    date = request.args.get("date")
    month = request.args.get("month")
    is_important = request.args.get("isImportant")
    search = request.args.get("search", "").strip()

    # Role-aware status check: non-admin students should ONLY see published articles
    user_role = (request.headers.get("X-User-Role") or "").lower().strip()
    is_admin = user_role in ("admin", "super_admin")

    if category and category.lower() != "all":
        and_conditions.append({"category": {"$regex": f"^{re.escape(category)}$", "$options": "i"}})
    if not is_admin:
        and_conditions.append({"status": "published"})
    elif status:
        and_conditions.append({"status": status})

    if exam:
        and_conditions.append({"applicableExams": exam})
    if stage:
        and_conditions.append({"examRelevance": stage})
    if priority:
        and_conditions.append({"priority": priority})
    if date:
        clean_date = date.strip().split("T")[0]
        and_conditions.append({
            "$or": [
                {"publishDate": clean_date},
                {"publishDate": {"$regex": f"^{re.escape(clean_date)}"}},
            ]
        })
    if month:
        clean_month = month.strip()
        and_conditions.append({
            "$or": [
                {"month": clean_month},
                {"publishDate": {"$regex": f"^{re.escape(clean_month)}"}},
            ]
        })
    if is_important is not None:
        and_conditions.append({"isHighlyImportant": is_important.lower() in ("true", "1")})
    if search:
        and_conditions.append({
            "$or": [
                {"title": {"$regex": search, "$options": "i"}},
                {"shortSummary": {"$regex": search, "$options": "i"}},
                {"detailedExplanation": {"$regex": search, "$options": "i"}},
                {"category": {"$regex": search, "$options": "i"}},
                {"tags": {"$regex": search, "$options": "i"}},
                {"keywords": {"$regex": search, "$options": "i"}},
            ]
        })

    query = {"$and": and_conditions} if and_conditions else {}

    page = max(1, int(request.args.get("page", 1)))
    limit = min(200, max(1, int(request.args.get("limit", 50))))
    skip = (page - 1) * limit

    total = db.current_affairs.count_documents(query)
    articles = list(db.current_affairs.find(query).sort("publishDate", -1).skip(skip).limit(limit))

    return jsonify({
        "total": total,
        "page": page,
        "limit": limit,
        "categories": DEFAULT_CATEGORIES,
        "articles": to_jsonable([_serialize(a) for a in articles])
    })


@ca_engine_bp.route("/articles/<article_id>", methods=["GET"])
def get_article(article_id):
    """Get single current affairs article."""
    db = get_db()
    try:
        oid = ObjectId(article_id)
    except Exception:
        return jsonify({"error": "Invalid article ID"}), 400

    doc = db.current_affairs.find_one({"_id": oid})
    if not doc:
        return jsonify({"error": "Article not found"}), 404

    # Increment view counter
    db.current_affairs.update_one({"_id": oid}, {"$inc": {"viewsCount": 1}})
    doc["viewsCount"] = doc.get("viewsCount", 0) + 1

    return jsonify({"article": to_jsonable(_serialize(doc))})


@ca_engine_bp.get("/articles/<article_id>/attachments/<int:index>/download")
@ca_engine_bp.get("/articles/<article_id>/attachments/<int:index>/download/<download_filename>")
def download_embedded_attachment(article_id, index, download_filename=None):
    if not ObjectId.is_valid(article_id):
        return jsonify({"error": "Invalid article ID"}), 400
    db = get_db()
    query = {"_id": ObjectId(article_id)}
    if g.current_user["role"] == "answerer":
        query["status"] = "published"
        organization = db.organizations.find_one({"tenantId": g.tenant_id}) or {}
        if (organization.get("securityPolicy") or {}).get("allowPdfDownloads") is False:
            return jsonify({"error": "Download is disabled by your organization"}), 403
    article = db.current_affairs.find_one(query, {"attachments": 1})
    attachments = (article or {}).get("attachments") or []
    if index >= len(attachments) or not isinstance(attachments[index], dict):
        return jsonify({"error": "Attachment not found"}), 404
    attachment = attachments[index]
    data_url = str(attachment.get("dataUrl") or attachment.get("url") or "")
    header, separator, encoded = data_url.partition(",")
    if not separator or not header.startswith("data:") or not header.endswith(";base64"):
        return jsonify({"error": "Attachment file is missing"}), 404
    try:
        data = base64.b64decode(encoded, validate=True)
    except ValueError:
        return jsonify({"error": "Attachment could not be decoded"}), 422
    name = secure_filename(attachment.get("name") or "handout") or "handout"
    response = send_file(
        io.BytesIO(data), as_attachment=True, download_name=name,
        mimetype=mimetypes.guess_type(name)[0] or "application/octet-stream",
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response


@ca_engine_bp.route("/upload-attachment", methods=["POST"])
def upload_ca_attachment():
    """Upload article attachment file (PDF, DOCX, XLSX, TXT, EPUB, Images, RTF, PPTX, etc.) and return static URL."""
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify({"error": "No file uploaded"}), 400

    filename = secure_filename(file.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    allowed = {
        "pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx", "txt", "epub",
        "json", "png", "jpg", "jpeg", "webp", "bmp", "svg", "rtf", "odt", "ods", "odp", "tsv"
    }
    if ext and ext not in allowed:
        return jsonify({"error": f"File type .{ext} is not supported"}), 400

    unique_name = f"{uuid.uuid4().hex}_{filename}"
    save_path = UPLOAD_ATTACHMENTS_DIR / unique_name
    file.save(save_path)
    from utils.media_access import register_upload
    register_upload(save_path)
    file_size = save_path.stat().st_size

    file_url = f"/api/uploads/attachments/{unique_name}"
    return jsonify({
        "attachment": {
            "name": filename,
            "url": file_url,
            "size": file_size,
            "type": file.mimetype or "application/octet-stream"
        }
    }), 201


@ca_engine_bp.route("/parse-document", methods=["POST"])
def parse_current_affairs_document():
    """
    Parse uploaded PDF / DOCX / TXT / etc. and extract:
    - Structured Article Metadata (Title, Category, Summary, Detailed Body, Key Points, Important Facts)
    - Any embedded MCQ practice questions with options and answer keys
    - Static attachment reference for instant reading & download
    """
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify({"error": "No document uploaded"}), 400

    filename = secure_filename(file.filename)
    file_bytes = file.read()
    if not file_bytes:
        return jsonify({"error": "Uploaded file is empty"}), 400

    # Save to attachments directory for instant static access
    unique_name = f"{uuid.uuid4().hex}_{filename}"
    save_path = UPLOAD_ATTACHMENTS_DIR / unique_name
    with open(save_path, "wb") as f:
        f.write(file_bytes)
    from utils.media_access import register_upload
    register_upload(save_path)

    file_url = f"/api/uploads/attachments/{unique_name}"
    file_size = len(file_bytes)

    # Extract text and structure
    parsed_data = _extract_ca_content_from_file(file_bytes, filename)
    parsed_data["attachment"] = {
        "name": filename,
        "url": file_url,
        "size": file_size,
        "type": file.mimetype or "application/octet-stream"
    }

    return jsonify({
        "message": "Document parsed successfully",
        "data": parsed_data
    }), 200


def _sanitize_attachments(attachments):
    """Strip out any giant base64 dataUrls before storing in MongoDB to prevent BSON DocumentTooLarge."""
    if not attachments or not isinstance(attachments, list):
        return []
    clean = []
    for att in attachments:
        if not isinstance(att, dict):
            continue
        item = {
            "name": str(att.get("name", "document")),
            "size": int(att.get("size", 0)),
            "type": str(att.get("type", "application/octet-stream")),
            "url": str(att.get("url", "")).strip(),
        }
        # Only keep dataUrl if url is missing and dataUrl length is small (< 50KB)
        raw_data = att.get("dataUrl")
        if not item["url"] and raw_data and len(raw_data) < 50000:
            item["dataUrl"] = raw_data
        clean.append(item)
    return clean


@ca_engine_bp.route("/articles", methods=["POST"])
def create_article():
    """Admin: Create or schedule a new current affairs article."""
    db = get_db()
    data = request.get_json(silent=True) or {}

    ok, msg = require_fields(data, ["title", "category", "shortSummary"])
    if not ok:
        return jsonify({"error": msg}), 400

    title = str(data["title"]).strip()
    pub_date = data.get("publishDate", datetime.utcnow().strftime("%Y-%m-%d"))
    tenant_id = get_request_tenant_id() or DEFAULT_TENANT_ID
    now = datetime.utcnow().isoformat()

    # Duplicate check
    a_hash = _compute_article_hash(title, pub_date)
    existing = db.current_affairs.find_one({"tenantId": tenant_id, "contentHash": a_hash})
    if existing:
        return jsonify({
            "error": "A current affairs article with this title and date already exists.",
            "existingId": str(existing["_id"])
        }), 409

    status = data.get("status", "published")  # draft | scheduled | published | archived

    doc = {
        "tenantId": tenant_id,
        "title": title,
        "shortSummary": str(data["shortSummary"]).strip(),
        "detailedExplanation": str(data.get("detailedExplanation", "")).strip(),
        "keyPoints": data.get("keyPoints", []),
        "importantFacts": data.get("importantFacts", []),
        "mcqPracticeQuestions": data.get("mcqPracticeQuestions", []),
        "publishDate": pub_date,
        "month": data.get("month", pub_date[:7]),
        "scheduledAt": data.get("scheduledAt"),
        "category": str(data["category"]).strip(),
        "subcategory": str(data.get("subcategory", "")).strip(),
        "priority": str(data.get("priority", "Medium")).strip(), # High | Medium | Low
        "isHighlyImportant": bool(data.get("isHighlyImportant", False)),
        "examRelevance": data.get("examRelevance", ["Prelims", "Mains"]),  # Prelims | Mains | Interview
        "applicableExams": data.get("applicableExams", ["UPSC", "APPSC", "TSPSC"]),
        "relatedSyllabusTopics": data.get("relatedSyllabusTopics", []),
        "relatedSubjects": data.get("relatedSubjects", []),
        "targetAudience": str(data.get("targetAudience", "all")).strip(), # all | batches | exams | students
        "assignedBatches": data.get("assignedBatches", []),
        "assignedStudentIds": data.get("assignedStudentIds", []),
        "source": {
            "name": str(data.get("sourceName", "The Hindu / PIB")).strip(),
            "url": str(data.get("sourceUrl", "")).strip(),
            "publicationDate": data.get("sourceDate", pub_date),
            "isTrusted": True
        },
        "attachments": _sanitize_attachments(data.get("attachments", [])),
        "pdfUrl": str(data.get("pdfUrl", "")).strip(),
        "imageUrl": str(data.get("imageUrl", "")).strip(),
        "tags": data.get("tags", []),
        "keywords": data.get("keywords", []),
        "viewsCount": 0,
        "bookmarksCount": 0,
        "status": status,
        "contentHash": a_hash,
        "createdAt": now,
        "updatedAt": now,
    }

    res = db.current_affairs.insert_one(doc)
    doc["_id"] = res.inserted_id

    log_audit_event("create_current_affairs", {
        "articleId": str(res.inserted_id),
        "title": title,
        "category": doc["category"],
        "status": status
    })

    return jsonify({
        "message": f"Current affairs article successfully {status}.",
        "article": to_jsonable(_serialize(doc))
    }), 201


@ca_engine_bp.route("/articles/<article_id>", methods=["PUT"])
def update_article(article_id):
    """Admin: Update an existing article or published document."""
    db = get_db()
    try:
        oid = ObjectId(article_id)
    except Exception:
        return jsonify({"error": "Invalid article ID"}), 400

    data = request.get_json(silent=True) or {}
    now = datetime.utcnow().isoformat()

    allowed = [
        "title", "shortSummary", "detailedExplanation", "keyPoints", "importantFacts",
        "mcqPracticeQuestions", "publishDate", "month", "scheduledAt", "category",
        "subcategory", "priority", "isHighlyImportant", "examRelevance", "applicableExams",
        "relatedSyllabusTopics", "relatedSubjects", "targetAudience", "assignedBatches",
        "assignedStudentIds", "source", "attachments", "pdfUrl", "imageUrl", "tags",
        "keywords", "status"
    ]
    updates = {k: data[k] for k in allowed if k in data}
    if "attachments" in updates:
        updates["attachments"] = _sanitize_attachments(updates["attachments"])
    updates["updatedAt"] = now

    if "title" in updates or "publishDate" in updates:
        t = updates.get("title", data.get("title", ""))
        d = updates.get("publishDate", data.get("publishDate", ""))
        if t: updates["contentHash"] = _compute_article_hash(t, d)

    res = db.current_affairs.update_one({"_id": oid}, {"$set": updates})
    if res.matched_count == 0:
        return jsonify({"error": "Article not found"}), 404

    updated = db.current_affairs.find_one({"_id": oid})
    log_audit_event("update_current_affairs", {"articleId": article_id, "fields": list(updates.keys())})
    return jsonify({"message": "Article updated successfully", "article": to_jsonable(_serialize(updated))})


@ca_engine_bp.route("/articles/<article_id>", methods=["DELETE"])
def delete_article(article_id):
    """Admin: Delete published article and its associated attachment files."""
    db = get_db()
    try:
        oid = ObjectId(article_id)
    except Exception:
        return jsonify({"error": "Invalid article ID"}), 400

    doc = db.current_affairs.find_one({"_id": oid})
    if not doc:
        return jsonify({"error": "Article not found"}), 404

    # Remove physical attachments from disk if they reside in UPLOAD_ATTACHMENTS_DIR
    attachments = doc.get("attachments", [])
    for att in attachments:
        url = att.get("url", "")
        if "/attachments/" in url:
            fname = url.split("/attachments/")[-1].split("?")[0]
            fpath = UPLOAD_ATTACHMENTS_DIR / fname
            if fpath.exists():
                try:
                    fpath.unlink()
                except Exception:
                    pass

    res = db.current_affairs.delete_one({"_id": oid})
    if res.deleted_count == 0:
        return jsonify({"error": "Article not found"}), 404

    # Clean up associated bookmarks & notes
    db.current_affair_bookmarks.delete_many({"articleId": article_id})
    db.current_affair_notes.delete_many({"articleId": article_id})

    log_audit_event("delete_current_affairs", {"articleId": article_id, "title": doc.get("title")})
    return jsonify({"message": "Current affairs document deleted successfully", "id": article_id})


@ca_engine_bp.route("/articles/<article_id>/attachments/<path:attachment_name>", methods=["DELETE"])
def delete_article_attachment(article_id, attachment_name):
    """Admin: Delete a specific attached document from a published article."""
    db = get_db()
    try:
        oid = ObjectId(article_id)
    except Exception:
        return jsonify({"error": "Invalid article ID"}), 400

    doc = db.current_affairs.find_one({"_id": oid})
    if not doc:
        return jsonify({"error": "Article not found"}), 404

    attachments = doc.get("attachments", [])
    new_attachments = []
    removed_url = None

    for att in attachments:
        if att.get("name") == attachment_name or att.get("url", "").endswith(attachment_name):
            removed_url = att.get("url", "")
        else:
            new_attachments.append(att)

    if removed_url and "/attachments/" in removed_url:
        fname = removed_url.split("/attachments/")[-1].split("?")[0]
        fpath = UPLOAD_ATTACHMENTS_DIR / fname
        if fpath.exists():
            try:
                fpath.unlink()
            except Exception:
                pass

    db.current_affairs.update_one(
        {"_id": oid},
        {"$set": {"attachments": new_attachments, "updatedAt": datetime.utcnow().isoformat()}}
    )

    return jsonify({
        "message": "Attachment removed successfully",
        "attachments": new_attachments
    })


# ────────────────────────────────────────────────────────────────
# 3. Student Bookmarks & Private Notes
# ────────────────────────────────────────────────────────────────

@ca_engine_bp.route("/bookmarks", methods=["POST"])
def toggle_bookmark():
    """Student: Bookmark or unbookmark an article."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    ok, msg = require_fields(data, ["userId", "articleId"])
    if not ok:
        return jsonify({"error": msg}), 400

    user_id = str(data["userId"]).strip()
    article_id = str(data["articleId"]).strip()
    try: a_oid = ObjectId(article_id)
    except Exception: return jsonify({"error": "Invalid articleId"}), 400

    existing = db.current_affair_bookmarks.find_one({"userId": user_id, "articleId": a_oid})
    if existing:
        db.current_affair_bookmarks.delete_one({"_id": existing["_id"]})
        db.current_affairs.update_one({"_id": a_oid}, {"$inc": {"bookmarksCount": -1}})
        return jsonify({"message": "Bookmark removed", "isBookmarked": False})
    else:
        now = datetime.utcnow().isoformat()
        article = db.current_affairs.find_one({"_id": a_oid})
        db.current_affair_bookmarks.insert_one({
            "userId": user_id,
            "articleId": a_oid,
            "articleTitle": article.get("title", "") if article else "",
            "category": article.get("category", "") if article else "",
            "publishDate": article.get("publishDate", "") if article else "",
            "createdAt": now
        })
        db.current_affairs.update_one({"_id": a_oid}, {"$inc": {"bookmarksCount": 1}})
        return jsonify({"message": "Bookmark saved", "isBookmarked": True})


@ca_engine_bp.route("/bookmarks", methods=["GET"])
def list_student_bookmarks():
    """Student: Retrieve personal bookmarked articles."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    bookmarks = list(db.current_affair_bookmarks.find({"userId": user_id}).sort("createdAt", -1))
    return jsonify({"bookmarks": to_jsonable([_serialize(b) for b in bookmarks])})


@ca_engine_bp.route("/notes", methods=["POST"])
def save_personal_note():
    """Student: Create or update a private study note on a current affairs article."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    ok, msg = require_fields(data, ["userId", "articleId", "noteText"])
    if not ok:
        return jsonify({"error": msg}), 400

    user_id = str(data["userId"]).strip()
    article_id = str(data["articleId"]).strip()
    note_text = str(data["noteText"]).strip()
    now = datetime.utcnow().isoformat()

    try: a_oid = ObjectId(article_id)
    except Exception: return jsonify({"error": "Invalid articleId"}), 400

    res = db.current_affair_notes.update_one(
        {"userId": user_id, "articleId": a_oid},
        {
            "$set": {
                "userId": user_id,
                "articleId": a_oid,
                "noteText": note_text,
                "updatedAt": now
            },
            "$setOnInsert": {"createdAt": now}
        },
        upsert=True
    )

    return jsonify({"message": "Personal study note saved successfully"})


@ca_engine_bp.route("/notes", methods=["GET"])
def get_personal_notes():
    """Student: Retrieve private notes."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    article_id = request.args.get("articleId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    query = {"userId": user_id}
    if article_id:
        try: query["articleId"] = ObjectId(article_id)
        except Exception: pass

    notes = list(db.current_affair_notes.find(query).sort("updatedAt", -1))
    return jsonify({"notes": to_jsonable([_serialize(n) for n in notes])})


# ────────────────────────────────────────────────────────────────
# 4. Daily Current Affairs Quizzes
# ────────────────────────────────────────────────────────────────

@ca_engine_bp.route("/quizzes", methods=["POST"])
def create_daily_quiz():
    """Admin: Create a Daily Current Affairs Quiz."""
    db = get_db()
    data = request.get_json(silent=True) or {}
    ok, msg = require_fields(data, ["title", "quizDate", "questions"])
    if not ok:
        return jsonify({"error": msg}), 400

    tenant_id = get_request_tenant_id() or DEFAULT_TENANT_ID
    now = datetime.utcnow().isoformat()
    q_list = data.get("questions", [])

    doc = {
        "tenantId": tenant_id,
        "title": str(data["title"]).strip(),
        "quizDate": str(data["quizDate"]).strip(),
        "duration": int(data.get("duration", 20)),
        "totalMarks": float(data.get("totalMarks", len(q_list) * 2)),
        "negativeMarking": float(data.get("negativeMarking", 0.66)),
        "questionsCount": len(q_list),
        "questions": q_list,
        "applicableExams": data.get("applicableExams", ["UPSC", "APPSC", "TSPSC"]),
        "status": data.get("status", "published"),
        "createdAt": now,
        "updatedAt": now,
    }

    res = db.current_affair_quizzes.insert_one(doc)
    doc["_id"] = res.inserted_id

    log_audit_event("create_ca_quiz", {"quizId": str(res.inserted_id), "title": doc["title"]})
    return jsonify({"message": "Daily Current Affairs Quiz created", "quiz": to_jsonable(_serialize(doc))}), 201


@ca_engine_bp.route("/quizzes", methods=["GET"])
def list_quizzes():
    """List available daily current affairs quizzes."""
    db = get_db()
    tenant_id = get_request_tenant_id()
    query = {}
    if tenant_id and tenant_id != "all":
        query["$or"] = [
            {"tenantId": tenant_id},
            {"tenantId": {"$exists": False}},
            {"tenantId": None},
        ]

    date = request.args.get("date")
    if date: query["quizDate"] = date

    quizzes = list(db.current_affair_quizzes.find(query).sort("quizDate", -1).limit(30))
    return jsonify({"quizzes": to_jsonable([_serialize(q) for q in quizzes])})


@ca_engine_bp.route("/quizzes/<quiz_id>", methods=["GET"])
def get_quiz_detail(quiz_id):
    """Retrieve details for a single current affairs quiz."""
    db = get_db()
    try:
        oid = ObjectId(quiz_id)
    except Exception:
        return jsonify({"error": "Invalid quiz ID"}), 400

    quiz = db.current_affair_quizzes.find_one({"_id": oid})
    if not quiz:
        return jsonify({"error": "Quiz not found"}), 404

    return jsonify({"quiz": to_jsonable(_serialize(quiz))})


@ca_engine_bp.route("/quizzes/<quiz_id>/submit", methods=["POST"])
def submit_daily_quiz(quiz_id):
    """
    Student: Submit answers for a Daily Current Affairs Quiz.
    Computes real score, accuracy, negative marks, saves candidate attempt,
    and logs score so it directly impacts their performance telemetry.
    """
    db = get_db()
    try:
        oid = ObjectId(quiz_id)
    except Exception:
        return jsonify({"error": "Invalid quiz ID"}), 400

    quiz = db.current_affair_quizzes.find_one({"_id": oid})
    if not quiz:
        return jsonify({"error": "Quiz not found"}), 404

    data = request.get_json(silent=True) or {}
    user_id = str(data.get("userId", "")).strip() or "student"
    answers = data.get("answers", {})
    time_spent_secs = int(data.get("timeSpentSeconds", 0))

    questions = quiz.get("questions", [])
    total_q = len(questions)
    correct_count = 0
    incorrect_count = 0
    unattempted_count = 0
    total_marks = 0.0
    mark_per_q = float(quiz.get("totalMarks", total_q * 2)) / max(1, total_q)
    negative_marking = float(quiz.get("negativeMarking", 0.66))

    review_list = []
    for idx, q in enumerate(questions):
        user_ans = answers.get(str(idx)) or answers.get(idx) or ""
        correct_ans = str(q.get("correctAnswer", "")).strip()
        options = q.get("options", [])
        explanation = q.get("explanation", "") or q.get("solution", "")

        is_correct = False
        if not user_ans:
            unattempted_count += 1
            status = "unattempted"
        else:
            norm_user = str(user_ans).strip().lower()
            norm_correct = correct_ans.lower()

            if len(correct_ans) == 1 and correct_ans.upper() in ["A", "B", "C", "D", "E"]:
                opt_idx = ord(correct_ans.upper()) - ord("A")
                if 0 <= opt_idx < len(options):
                    norm_correct = options[opt_idx].lower()

            if norm_user == norm_correct or norm_user == correct_ans.lower():
                is_correct = True
                correct_count += 1
                total_marks += mark_per_q
                status = "correct"
            else:
                incorrect_count += 1
                total_marks -= negative_marking
                status = "incorrect"

        review_list.append({
            "questionIndex": idx,
            "question": q.get("question", ""),
            "options": options,
            "userAnswer": user_ans,
            "correctAnswer": correct_ans,
            "isCorrect": is_correct,
            "status": status,
            "explanation": explanation
        })

    total_marks = max(0.0, round(total_marks, 2))
    max_marks = float(quiz.get("totalMarks", total_q * 2))
    percentage = max(0.0, min(100.0, round((total_marks / max(1.0, max_marks)) * 100, 1)))

    now = datetime.utcnow().isoformat()
    attempt_doc = {
        "userId": user_id,
        "quizId": oid,
        "quizTitle": quiz.get("title", "Daily Current Affairs Quiz"),
        "quizDate": quiz.get("quizDate", now[:10]),
        "totalQuestions": total_q,
        "correctCount": correct_count,
        "incorrectCount": incorrect_count,
        "unattemptedCount": unattempted_count,
        "scoredMarks": total_marks,
        "maxMarks": max_marks,
        "percentage": percentage,
        "timeSpentSeconds": time_spent_secs,
        "answers": answers,
        "review": review_list,
        "submittedAt": now
    }

    res = db.current_affair_quiz_attempts.insert_one(attempt_doc)
    attempt_doc["_id"] = res.inserted_id

    log_audit_event("submit_ca_quiz", {
        "quizId": str(oid),
        "userId": user_id,
        "score": total_marks,
        "percentage": percentage
    })

    return jsonify({
        "message": "Quiz submitted successfully",
        "result": to_jsonable(_serialize(attempt_doc))
    }), 200


@ca_engine_bp.route("/quizzes/attempts", methods=["GET"])
def get_user_quiz_attempts():
    """Retrieve past quiz attempts for a candidate."""
    db = get_db()
    user_id = request.args.get("userId", "").strip()
    if not user_id:
        return jsonify({"error": "userId required"}), 400

    attempts = list(db.current_affair_quiz_attempts.find({"userId": user_id}).sort("submittedAt", -1).limit(50))
    return jsonify({"attempts": to_jsonable([_serialize(a) for a in attempts])})


@ca_engine_bp.route("/quizzes/<quiz_id>", methods=["DELETE"])
def delete_daily_quiz(quiz_id):
    """Admin: Delete a Daily Current Affairs Quiz."""
    db = get_db()
    try:
        oid = ObjectId(quiz_id)
    except Exception:
        return jsonify({"error": "Invalid quiz ID"}), 400

    res = db.current_affair_quizzes.delete_one({"_id": oid})
    if res.deleted_count == 0:
        return jsonify({"error": "Quiz not found"}), 404

    log_audit_event("delete_ca_quiz", {"quizId": quiz_id})
    return jsonify({"message": "Quiz deleted successfully"})

"""Per-upload filesystem ownership and scoped legacy metadata checks.
No database schema migration. Unreferenced legacy files fail closed for review.
"""
import hashlib
import json
import os
import re
import uuid
from pathlib import Path
from flask import g, request
from utils.error_diagnostics import record_security_event
from utils.module_access import modules_for_path

UPLOAD_ROOT = Path(__file__).resolve().parents[1] / "uploads"


def _relative(path):
    try:
        relative = Path(path).resolve().relative_to(UPLOAD_ROOT.resolve()).as_posix()
        return relative if not relative.startswith(".") else None
    except (ValueError, TypeError):
        return None


def _owner_path(relative):
    return UPLOAD_ROOT / ".ownership" / (hashlib.sha256(relative.encode()).hexdigest() + ".json")


def register_upload(path):
    relative = _relative(path)
    user = getattr(g, "current_user", None)
    if not relative or not user:
        raise ValueError("Upload ownership requires a trusted user and contained path")
    target = _owner_path(relative)
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(f".{uuid.uuid4().hex}.tmp")
    temp.write_text(json.dumps({
        "tenantId": g.tenant_id, "userId": user["userId"], "modules": modules_for_path(request.path),
    }), encoding="utf-8")
    os.replace(temp, target)


def is_public_logo(relative, database):
    if not relative.startswith("logos/") or "/" in relative.removeprefix("logos/"):
        return False
    expression = r"/(?:api/)?uploads/" + re.escape(relative) + r"$"
    query = {"logoUrl": {"$regex": expression}}
    if g.get("verified_tenant_id"):
        query["tenantId"] = g.verified_tenant_id
    return bool(database.organizations.find_one(query))


def can_read_upload(relative, database, user):
    if not relative or relative.startswith(".") or ".." in relative.split("/") or "\\" in relative: return False
    if is_public_logo(relative, database): return True
    if not user: return False
    if user.get("role") == "super_admin" and getattr(g, "tenant_id", "all") in {"all", "global"}: return True
    disabled = g.get("disabled_org_modules", set())
    owner_known = False
    owner_access = False
    try:
        owner = json.loads(_owner_path(relative).read_text(encoding="utf-8"))
        owner_tenant, owner_user = owner["tenantId"], owner["userId"]
        if not isinstance(owner_tenant, str) or not isinstance(owner_user, str):
            return False
        owner_known = True
        if owner_tenant != g.tenant_id: return False
        owner_modules = owner.get("modules") or []
        if disabled.intersection(owner_modules): return False
        owner_access = user.get("role") in {"admin", "super_admin"} or owner_user == user["userId"]
        if owner_access and (owner_modules or not disabled): return True
    except FileNotFoundError: pass
    except (OSError, ValueError, KeyError, TypeError): return False
    suffix = re.escape(relative.rsplit("/", 1)[-1]) + r"(?:\?.*)?$"
    references = {
        "documents": ["filename", "fileUrl"], "videos": ["filename", "videoUrl", "originalUrl"],
        "questions": ["image", "imageUrl", "imageReference", "visualAsset.url", "sharedContent.asset.url"],
        "series_papers": ["documents.url", "attachments.url", "questionPaperUrl", "fileUrl"],
        "series_attempts": ["filename", "fileUrl", "submittedFile", "attachments.url"],
        "attempts": ["answers.answer", "attachments.url"],
        "current_affairs": ["attachments.url", "imageUrl", "pdfUrl"],
        "announcements": ["imageFilename", "imageName", "imageUrl", "image"],
        "course_materials": ["fileUrl", "url", "content.fileUrl"],
    }
    if not owner_known:
        # A client-created link must not claim another tenant's legacy file.
        # Inspect ownership only, never return cross-tenant metadata to callers.
        from config.db import get_raw_db
        raw = get_raw_db()
        owners = set()
        for collection, fields in references.items():
            for row in raw[collection].find({"$or": [{field: {"$regex": suffix}} for field in fields]}, {"tenantId": 1}):
                owners.add(row.get("tenantId") or "default")
        if any(owner != g.tenant_id for owner in owners): return False
    media_modules = {
        "documents": "learningDocuments", "videos": "videoClasses", "course_materials": "learningDocuments",
        "series_papers": "testSeries", "series_attempts": "testSeries", "attempts": "onlineExams",
        "current_affairs": "currentAffairs", "announcements": "announcements",
    }
    disabled_reference = False
    for collection, fields in references.items():
        for row in database[collection].find({"$or": [{field: {"$regex": suffix}} for field in fields]}):
            module = media_modules.get(collection)
            if collection == "questions":
                module = "onlineExams" if row.get("examId") else "pyqBank"
            if module in disabled:
                disabled_reference = True
                continue
            if user.get("role") in {"admin", "super_admin"}: return True
            if collection == "documents" and database.document_assignments.find_one({"documentId": row["_id"]}): return True
            if collection == "videos":
                identifiers = {user["userId"], user.get("naxUnid"), user.get("batch"), *(user.get("batches") or [])}
                assigned = []
                for field in ("assignedTo", "assignedStudentIds", "assignedUsers", "assignedBatches"):
                    value = row.get(field) or []; assigned.extend(value if isinstance(value, list) else [value])
                if any(value in identifiers for value in assigned): return True
            if collection in {"attempts", "series_attempts"}: return True
            if collection == "current_affairs" and row.get("status") == "published": return True
            if collection == "announcements" and database.announcement_assignments.find_one({"announcementId": row["_id"]}): return True
            if collection == "questions" and database.exam_assignments.find_one({"examId": row.get("examId")}): return True
            if collection == "course_materials" and database.course_assignments.find_one({"courseId": row.get("courseId")}): return True
            if collection == "series_papers" and (database.series_assignments.find_one({"seriesId": row.get("seriesId")}) or user["userId"] in (row.get("assignedStudentIds") or [])): return True
    return owner_access and not disabled_reference


def install_media_access(app):
    @app.before_request
    def protect_uploads():
        from config.db import get_db
        from flask import jsonify
        relative = None
        document_match = re.fullmatch(
            r"/api/(?:admin|answerer)/documents/([a-fA-F0-9]{24})/(view|download)(?:/[^/]+)?",
            request.path,
        )
        if document_match:
            from bson import ObjectId
            document = get_db().documents.find_one({"_id": ObjectId(document_match[1])})
            if document:
                relative = _relative(UPLOAD_ROOT / "documents" / document.get("filename", ""))
                if relative is None:
                    return jsonify({"error": "Media not found or access denied"}), 404
        for prefix in ("/api/uploads/", "/uploads/"):
            if request.path.startswith(prefix): relative = request.path.removeprefix(prefix)
        for prefix in ("/api/answerer/classes/stream/", "/api/admin/videos/stream/"):
            if request.path.startswith(prefix): relative = "videos/" + request.path.removeprefix(prefix)
        if relative is None: return None
        user = g.get("current_user")
        db = get_db()
        if not can_read_upload(relative, db, user):
            record_security_event("Protected video access denied" if relative.startswith("videos/") else "Protected document access denied")
            return jsonify({"error": "Media not found or access denied"}), 404
        requested_download = (
            (document_match is not None and document_match[2] == "download")
            or request.path.endswith("/download")
            or request.args.get("download", "").lower() in {"1", "true"}
        )
        if user and user.get("role") == "answerer" and requested_download:
            org = db.organizations.find_one({"tenantId": g.tenant_id}) or {}
            policy = org.get("securityPolicy") or {}
            setting = "allowVideoDownloads" if relative.startswith("videos/") else "allowPdfDownloads"
            if policy.get(setting) is False:
                record_security_event("Tenant policy denied a media download")
                return jsonify({"error": "Download is disabled by your organization"}), 403
        return None

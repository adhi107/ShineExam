"""
backend/routes/admin_audit.py
──────────────────────────────
Audit Logs management endpoints:
- View all system, auth, and security audit logs
- Filter by action category, severity, user, IP, date range
- Export audit logs to CSV
- Summary metrics
"""

import io
import csv
import re
from datetime import date, datetime, time, timedelta, timezone
from flask import Blueprint, g, jsonify, request, send_file
from config.db import get_db
from utils.error_diagnostics import IST
from utils.json import to_jsonable
from utils.tenant import PLATFORM_TENANT_IDS

admin_audit_bp = Blueprint("admin_audit", __name__)
AUDIT_TIMESTAMP = {"$ifNull": [
    {"$convert": {"input": field, "to": "date", "onError": None, "onNull": None}}
    for field in ("$timestamp", "$createdAt")
]}
SECURITY_ACTIONS = "BLOCK|SECURITY|VIOLATION|SCREEN|RECORDING|PRINT|TAB|COPY|SHARE"


def timestamp_in_ist(value):
    if not isinstance(value, datetime):
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).astimezone(IST)


def audit_date_range(start, stop):
    comparisons = [{"$ne": [AUDIT_TIMESTAMP, None]}]
    if start:
        comparisons.append({"$gte": [AUDIT_TIMESTAMP, datetime.combine(start, time.min, IST)]})
    if stop:
        comparisons.append({"$lt": [AUDIT_TIMESTAMP, datetime.combine(stop, time.min, IST)]})
    return {"$expr": {"$and": comparisons}}


def recent_audit_logs(collection, query, limit, skip=0):
    return collection.aggregate([
        {"$match": query},
        {"$addFields": {"_sortTimestamp": AUDIT_TIMESTAMP}},
        {"$sort": {"_sortTimestamp": -1, "_id": -1}},
        {"$skip": skip},
        {"$limit": limit},
    ])


@admin_audit_bp.after_request
def prevent_audit_response_caching(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


@admin_audit_bp.before_request
def require_tenant_audit_access():
    if (g.get("current_user") or {}).get("role") not in {"admin", "super_admin"}:
        return jsonify({"error": "Administrator permission required"}), 403
    tenant = g.get("tenant_id")
    if not tenant or tenant in PLATFORM_TENANT_IDS:
        return jsonify({"error": "Select an organization to view its audit logs"}), 403


def audit_query():
    search = (request.args.get("search") or "").strip()
    severity = (request.args.get("severity") or "all").strip().lower()
    category = (request.args.get("category") or "all").strip().lower()
    start_date = (request.args.get("startDate") or "").strip()
    end_date = (request.args.get("endDate") or "").strip()
    query = {}

    if severity != "all":
        query["severity"] = severity

    if category == "auth":
        query["action"] = {"$regex": "LOGIN|LOGOUT|SESSION|PASSWORD"}
    elif category == "security":
        query["action"] = {"$regex": SECURITY_ACTIONS}
    elif category == "exam":
        query["action"] = {"$regex": "EXAM|ATTEMPT|SUBMIT"}
    elif category == "admin":
        query["action"] = {"$regex": "ADMIN|USER_CREATED|TEST_CREATED"}

    if search:
        pattern = re.escape(search[:200])
        query["$or"] = [
            {"userId": {"$regex": pattern, "$options": "i"}},
            {"action": {"$regex": pattern, "$options": "i"}},
            {"ip": {"$regex": pattern, "$options": "i"}},
        ]

    if start_date or end_date:
        try:
            start = date.fromisoformat(start_date) if start_date else None
            end = date.fromisoformat(end_date) if end_date else None
            query.update(audit_date_range(start, end + timedelta(days=1) if end else None))
        except (ValueError, OverflowError) as error:
            raise ValueError("Enter a valid date in YYYY-MM-DD format") from error
        if start and end and start > end:
            raise ValueError("The start date must be on or before the end date")
    return query


@admin_audit_bp.get("")
@admin_audit_bp.get("/")
def get_audit_logs():
    try:
        query = audit_query()
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    db = get_db()
    page = max(1, request.args.get("page", 1, type=int))
    limit = min(200, max(10, request.args.get("limit", 50, type=int)))

    total = db.audit_logs.count_documents(query)
    total_pages = (total + limit - 1) // limit
    page = min(page, max(1, total_pages))

    logs_cursor = recent_audit_logs(db.audit_logs, query, limit, (page - 1) * limit)
    
    logs = []
    for doc in logs_cursor:
        timestamp = timestamp_in_ist(doc.get("_sortTimestamp"))
        logs.append({
            "id": str(doc["_id"]),
            "action": doc.get("action", "UNKNOWN"),
            "userId": doc.get("userId", "system"),
            "tenantId": doc.get("tenantId", ""),
            "severity": doc.get("severity", "info"),
            "ip": doc.get("ip", "Unknown"),
            "userAgent": doc.get("userAgent", ""),
            "details": doc.get("details", {}),
            "timestamp": timestamp.isoformat() if timestamp else "",
        })

    # Aggregated Stats
    today = datetime.now(IST).date()
    total_logs = db.audit_logs.count_documents({})
    logins_today = db.audit_logs.count_documents({
        "action": {"$in": ["LOGIN_SUCCESS", "FRONTEND_LOGIN_SUCCESS"]},
        **audit_date_range(today, today + timedelta(days=1)),
    })
    security_alerts = db.audit_logs.count_documents({
        "action": {"$regex": SECURITY_ACTIONS}
    })
    critical_events = db.audit_logs.count_documents({"severity": "critical"})

    return jsonify({
        "logs": to_jsonable(logs),
        "pagination": {
            "page": page,
            "limit": limit,
            "total": total,
            "totalPages": total_pages,
        },
        "stats": {
            "totalLogs": total_logs,
            "loginsToday": logins_today,
            "securityAlerts": security_alerts,
            "criticalEvents": critical_events,
        }
    })


@admin_audit_bp.get("/export")
@admin_audit_bp.get("/export/<download_filename>")
def export_audit_logs(download_filename=None):
    """
    Export filtered audit logs as a downloadable CSV file.
    """
    try:
        query = audit_query()
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    db = get_db()
    logs_cursor = recent_audit_logs(db.audit_logs, query, 5000)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Timestamp (IST)", "Event / Action", "User ID", "Severity", "IP Address", "User Agent", "Details Context"])

    for doc in logs_cursor:
        timestamp = timestamp_in_ist(doc.get("_sortTimestamp"))
        writer.writerow([
            timestamp.isoformat(sep=" ", timespec="seconds") if timestamp else "",
            doc.get("action", ""),
            doc.get("userId", ""),
            doc.get("severity", "info").upper(),
            doc.get("ip", ""),
            doc.get("userAgent", ""),
            str(doc.get("details", {})),
        ])

    output.seek(0)
    mem_file = io.BytesIO(output.getvalue().encode("utf-8-sig"))
    filename = f"Shine_Exam_Audit_Logs_{datetime.now(IST).strftime('%Y%m%d_%H%M%S')}.csv"

    return send_file(
        mem_file,
        mimetype="text/csv",
        as_attachment=True,
        download_name=filename,
    )

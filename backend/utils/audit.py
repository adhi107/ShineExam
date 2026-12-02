"""
backend/utils/audit.py
──────────────────────
Centralized audit event logging helper for administrator and candidate actions.
"""

from datetime import datetime, timezone
from flask import g, has_request_context, request
from config.db import get_raw_db
from utils.error_diagnostics import record_exception
from utils.tenant import DEFAULT_TENANT_ID


def audit_scope(actor=None):
    """Assign visibility using a verified account or the verified portal domain."""
    portal = None
    if has_request_context():
        actor = g.get("current_user") or actor
        portal = g.get("verified_tenant_id")
    if actor:
        role = actor.get("role")
        tenant = "global" if role == "super_admin" else actor.get("tenantId") or DEFAULT_TENANT_ID
        return tenant, role
    return portal or "global", None


def log_audit_event(action: str, details: dict = None, severity: str = "info", category: str = "admin", user_id: str = None):
    """
    Log an audit event to the db.audit_logs collection.
    Automatically captures request context (IP, user agent, tenant) if available.
    """
    try:
        db = get_raw_db()
        now = datetime.now(timezone.utc)
        tenant_id, actor_role = audit_scope()
        ip_addr = "127.0.0.1"
        req_path = ""
        uid = user_id or "system_admin"

        if has_request_context():
            ip_addr = request.headers.get("X-Forwarded-For", request.remote_addr or "127.0.0.1").split(",")[0].strip()
            req_path = request.path
            if not user_id:
                uid = request.headers.get("X-User-Id") or request.args.get("userId") or "admin"

        doc = {
            "tenantId": tenant_id,
            "actorRole": actor_role,
            "action": action.upper(),
            "category": category,
            "severity": severity,
            "userId": uid,
            "ip": ip_addr,
            "path": req_path,
            "details": details or {},
            "timestamp": now,
            "createdAt": now,
        }
        db.audit_logs.insert_one(doc)
    except Exception as error:
        # Never crash the primary request if logging encounters a transient DB issue
        record_exception(error, "Could not write audit event", kind="database")

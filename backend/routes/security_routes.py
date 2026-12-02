"""
backend/routes/security_routes.py
──────────────────────────────────
Security-related API endpoints for the Shine Exam portal.

Endpoints:
  POST /security/session     — Issue a short-lived session token (for watermark ID)
  POST /security/audit       — Receive frontend security events for audit logging
  GET  /security/session/validate — Check if a session token is still valid

These endpoints complement the frontend security module: the session token is
used as the unique watermark ID, tying screenshots back to specific sessions.
"""

import hashlib
import uuid
from datetime import datetime, timedelta

from bson import ObjectId
from flask import Blueprint, g, jsonify, request
from pymongo.errors import DuplicateKeyError
from config.db import get_db
from config.settings import settings
from utils.security import rate_limit, audit_log

security_bp = Blueprint("security", __name__)


# ─────────────────────────────────────────────────────────────
# GET /security/config (alias for public security config)
# ─────────────────────────────────────────────────────────────
@security_bp.get("/config")
def get_security_config_alias():
    """Alias for /api/public/security/config so both routes succeed seamlessly."""
    from routes.admin_security_controls import get_public_security_config
    return get_public_security_config()


# ─────────────────────────────────────────────────────────────
# POST /security/session
# ─────────────────────────────────────────────────────────────
@security_bp.post("/session")
@rate_limit(max_calls=20, period_seconds=60)
def create_session():
    """
    Issue a short-lived session token tied to a userId.

    Request body: { "userId": "john.doe" }

    Response: { "sessionId": "<uuid>", "expiresAt": "<ISO datetime>" }

    The sessionId is embedded in the DynamicWatermark so every screenshot
    can be traced back to a specific user session and point in time.
    """
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId", "")).strip()

    if not user_id:
        return jsonify({"error": "userId is required"}), 400

    session_id = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(hours=settings.SESSION_TTL_HOURS)

    try:
        db = get_db()
        db.security_sessions.insert_one({
            "sessionId": session_id,
            "userId": user_id,
            "createdAt": datetime.utcnow(),
            "expiresAt": expires_at,
            "active": True,
        })

        # Audit log the session creation
        audit_log(
            action="SESSION_CREATED",
            user_id=user_id,
            details={"sessionId": session_id},
        )
    except Exception:
        # If DB is down, return a locally-generated UUID so the watermark still works
        pass

    return jsonify({
        "sessionId": session_id,
        "expiresAt": expires_at.isoformat() + "Z",
    })


# ─────────────────────────────────────────────────────────────
# GET /security/session/validate
# ─────────────────────────────────────────────────────────────
@security_bp.get("/session/validate")
def validate_session():
    """
    Check whether a session token is still valid.

    Query params: ?sessionId=<uuid>&userId=<userId>

    Response: { "valid": true/false, "expiresAt": "<ISO datetime>" }
    """
    session_id = request.args.get("sessionId", "").strip()
    user_id = request.args.get("userId", "").strip()

    if not session_id or not user_id:
        return jsonify({"valid": False, "reason": "Missing parameters"}), 400

    try:
        db = get_db()
        session = db.security_sessions.find_one({
            "sessionId": session_id,
            "userId": user_id,
            "active": True,
            "expiresAt": {"$gt": datetime.utcnow()},
        })

        if session:
            return jsonify({
                "valid": True,
                "expiresAt": session["expiresAt"].isoformat() + "Z",
            })
        else:
            return jsonify({"valid": False, "reason": "Session expired or not found"})

    except Exception:
        # If DB unavailable, don't block the user
        return jsonify({"valid": True, "reason": "Validation service temporarily unavailable"})


# ─────────────────────────────────────────────────────────────
# POST /security/audit
# ─────────────────────────────────────────────────────────────
@security_bp.post("/audit")
@rate_limit(max_calls=60, period_seconds=60)
def record_audit_event():
    """
    Receive security events from the frontend for audit logging.

    Request body:
    {
        "userId": "john.doe",
        "sessionId": "<uuid>",
        "event": "SCREEN_SHARE_DETECTED" | "TAB_HIDDEN" | "COPY_ATTEMPT" | ...,
        "context": { ... }   // optional additional data
    }

    Response: { "logged": true }

    This allows the backend to maintain a server-side record of security
    events that occurred on the frontend, even if the user clears local storage.
    """
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId", "")).strip()
    session_id = str(payload.get("sessionId", "")).strip()
    event = str(payload.get("event", "UNKNOWN_EVENT")).strip()
    context = payload.get("context", {})

    # Basic validation — don't trust client-provided event names blindly
    allowed_events = {
        "SCREEN_SHARE_DETECTED",
        "SCREEN_SHARE_STOPPED",
        "TAB_HIDDEN",
        "TAB_VISIBLE",
        "COPY_BLOCKED",
        "PRINT_BLOCKED",
        "CONTEXT_MENU_BLOCKED",
        "DRAG_BLOCKED",
        "KEYBOARD_SHORTCUT_BLOCKED",
        "PAGE_UNLOAD",
        "WATERMARK_RENDERED",
    }

    if event not in allowed_events:
        # Log unknown events with warning severity but don't error
        event = f"UNKNOWN:{event[:50]}"

    audit_log(
        action=f"FRONTEND_{event}",
        user_id=user_id,
        details={"sessionId": session_id, "context": context},
        severity="warning" if "SHARE" in event or "COPY" in event else "info",
    )

    return jsonify({"logged": True})


# ─────────────────────────────────────────────────────────────
# POST /security/session/invalidate
# ─────────────────────────────────────────────────────────────
@security_bp.post("/session/invalidate")
@rate_limit(max_calls=20, period_seconds=60)
def invalidate_session():
    """
    Invalidate a session token on logout.

    Request body: { "userId": "john.doe", "sessionId": "<uuid>" }
    """
    payload = request.get_json(silent=True) or {}
    user_id = str(payload.get("userId", "")).strip()
    session_id = str(payload.get("sessionId", "")).strip()

    if not user_id or not session_id:
        return jsonify({"error": "userId and sessionId required"}), 400

    try:
        db = get_db()
        db.security_sessions.update_one(
            {"sessionId": session_id, "userId": user_id},
            {"$set": {"active": False, "invalidatedAt": datetime.utcnow()}},
        )
        audit_log(
            action="SESSION_INVALIDATED",
            user_id=user_id,
            details={"sessionId": session_id},
        )
    except Exception:
        pass

    return jsonify({"invalidated": True})


# ─────────────────────────────────────────────────────────────
# POST /security/violation/block
# ─────────────────────────────────────────────────────────────
@security_bp.post("/violation/block")
def block_user_on_violation():
    """Record a capture report for the currently authenticated student."""
    from routes.admin_security_controls import tenant_screen_policy
    from utils.cache import invalidate_user_cache

    user = g.get("current_user")
    if not user or user.get("role") != "answerer":
        return jsonify({"error": "A student session is required"}), 403
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "A capture report is required"}), 400
    reported_reason = payload.get("reason")
    module = payload.get("module")
    session_id = g.auth_session_id
    detected_types = {"screenshot_shortcut": "screenshot", "recording_detected": "recording"}
    if not isinstance(reported_reason, str) or not isinstance(module, str) or (
        reported_reason not in detected_types and reported_reason not in ("screenshot", "screenshot_attempt", "recording")
    ):
        return jsonify({"error": "Invalid capture type or module"}), 400
    if payload.get("sessionId") not in (None, "", session_id):
        return jsonify({"error": "Capture report session mismatch"}), 403

    db = get_db()
    tenant_id = g.tenant_id
    org = db.organizations.find_one({"tenantId": tenant_id})
    settings = db.system_settings.find_one({"type": "security_config"}) or {}
    policy = tenant_screen_policy(org, settings)
    if module not in policy["screenshotProtectedModules"]:
        return jsonify({"blocked": False, "warned": False})

    now = datetime.utcnow()
    user_id = user["userId"]
    student_id = str(user["_id"])
    # Legacy reports did not distinguish capture signals from unverified events.
    detected = reported_reason in detected_types
    reason = detected_types.get(reported_reason, "screenshot_attempt" if reported_reason == "screenshot" else reported_reason)
    status_reason = f"security_violation_{reason}"
    strict = detected and policy["blockOnScreenshot" if reason == "screenshot" else "blockOnScreenRecord"]
    allowance = policy["screenshotAllowedAttempts"]
    history = {"userObjectId": student_id, "type": reason, "captureDetected": detected}
    if user.get("statusReason") == "unblocked_by_admin" and isinstance(user.get("statusUpdatedAt"), datetime):
        history["recordedAt"] = {"$gte": user["statusUpdatedAt"]}

    event_id = payload.get("eventId")
    if event_id is not None:
        try:
            event_id = str(uuid.UUID(event_id))
        except (AttributeError, TypeError, ValueError):
            return jsonify({"error": "Invalid capture event ID"}), 400
        unique = ObjectId(hashlib.sha256(f"{student_id}:{session_id}:{reported_reason}:{event_id}".encode()).digest()[:12])
        prior = db.security_violations.find_one({"_id": unique})
    else:
        unique = ObjectId()
        prior = db.security_violations.find_one({
            **history, "sessionId": session_id,
            "recordedAt": {"$gte": now - timedelta(seconds=3)},
        })

    if not prior:
        try:
            db.security_violations.insert_one({
                "_id": unique, "tenantId": tenant_id, "userId": user_id, "userObjectId": student_id,
                "userName": user.get("name", user_id), "userEmail": user.get("email", ""),
                "type": reason, "captureDetected": detected, "module": module, "sessionId": session_id,
                "status": "reported", "recordedAt": now,
            })
        except DuplicateKeyError:
            prior = db.security_violations.find_one({"_id": unique})
    if prior:
        unique = prior["_id"]

    pending = not prior or prior.get("status") == "reported"
    attempt = db.security_violations.count_documents(history) if pending else int(prior.get("attemptNumber", 1))
    blocked = strict and (attempt >= allowance if pending else prior.get("status") == "blocked")
    if blocked and pending:
        db.users.update_one({"_id": user["_id"]}, {"$set": {
            "isActive": False, "statusReason": status_reason, "statusUpdatedAt": now,
            "blockedDueTo": f"Capture policy threshold reached in {module}",
        }})
        db.security_sessions.update_many({"userId": user_id, "$or": [
            {"userObjectId": student_id}, {"userObjectId": {"$exists": False}},
        ]}, {"$set": {"active": False, "invalidatedAt": now}})
        for collection in (db.attempts, db.series_attempts):
            collection.update_many({"userId": user_id, "status": {"$in": ["in_progress", "paused"]}}, {"$set": {
                "status": "terminated_security_violation", "terminatedAt": now,
                "terminationReason": f"Capture policy threshold reached in {module}",
            }})
        invalidate_user_cache(user_id)
        if user.get("naxUnid"):
            invalidate_user_cache(user["naxUnid"])

    if pending:
        db.security_violations.update_one({"_id": unique}, {"$set": {
            "attemptNumber": attempt, "status": "blocked" if blocked else "warned",
        }})
        audit_log(
            f"ACCOUNT_PERMANENTLY_BLOCKED_{reason.upper()}" if blocked else f"VIOLATION_WARNED_{reason.upper()}",
            user_id=user_id, severity="critical" if blocked else "warning",
            details={"sessionId": session_id, "module": module, "attempt": attempt},
        )

    message = "Account blocked after reaching the capture policy threshold. Contact your administrator." if blocked else "A capture attempt was recorded."
    return jsonify({
        "blocked": blocked, "warned": not blocked, "warningOnly": not strict,
        "userId": user_id, "reason": status_reason, "attempt": attempt,
        "allowedAttempts": allowance, "remainingAttempts": max(0, allowance - attempt),
        "message": message,
    })

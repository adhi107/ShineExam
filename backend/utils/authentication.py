"""Signed sessions shared by browser, Android portal and native clients.

Identity headers remain supported as consistency assertions, never credentials.
No token is stored in browser JavaScript storage.
"""
import hashlib
import hmac
import os
from datetime import datetime, timezone

from bson import ObjectId
from flask import g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash
from utils.error_diagnostics import record_exception, record_security_event
from utils.module_access import modules_for_path
from utils.tenant import DEFAULT_TENANT_ID, PLATFORM_TENANT_IDS, enabled_org_modules
from utils.tenant_domains import bootstrap_mapping

COOKIE_NAME = "shine_session"


def password_hash(value):
    value = str(value)
    return value if value.startswith(("scrypt:", "pbkdf2:")) else generate_password_hash(value)


def verify_password(stored, supplied):
    stored = str(stored or "")
    if stored.startswith(("scrypt:", "pbkdf2:")):
        try:
            return check_password_hash(stored, supplied)
        except ValueError:
            return False
    # Legacy records migrate only after a successful password check.
    return hmac.compare_digest(stored.encode(), supplied.encode())


def validity_deadline(value):
    expiry = value if isinstance(value, datetime) else datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return expiry.replace(tzinfo=timezone.utc) if expiry.tzinfo is None else expiry.astimezone(timezone.utc)


def _serializer(salt="shine-auth-v1"):
    secret = os.getenv("SHINE_SESSION_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("SHINE_SESSION_SECRET must contain at least 32 characters")
    return URLSafeTimedSerializer(secret, salt=salt)


def issue_token(user, session_id):
    return _serializer().dumps({
        "uid": str(user["_id"]), "sid": session_id,
        "tid": user.get("tenantId") or "default",
        "credential": hashlib.sha256(str(user.get("password", "")).encode()).hexdigest(),
    })


def authenticate(db):
    header = request.headers.get("Authorization", "")
    token = header[7:] if header.startswith("Bearer ") else request.cookies.get(COOKIE_NAME)
    if not token:
        return None
    try:
        claims = _serializer().loads(token, max_age=72 * 3600)
        user = db.users.find_one({"_id": ObjectId(claims["uid"])})
        if not user or not hmac.compare_digest(
            claims["credential"], hashlib.sha256(str(user.get("password", "")).encode()).hexdigest()):
            return None
        assigned = user.get("tenantId") or "default"
        if user.get("role") != "super_admin" and (not isinstance(assigned, str) or assigned in PLATFORM_TENANT_IDS):
            return None
        domain = g.get("verified_tenant_domain")
        if claims.get("tid", assigned) != assigned or (domain and user.get("role") != "super_admin" and g.verified_tenant_id != assigned):
            return None
        if domain and user.get("role") == "super_admin" and domain != bootstrap_mapping()[0]:
            return None
        from utils.tenant import build_tenant_filter
        session = db.security_sessions.find_one({**build_tenant_filter(assigned),
            "sessionId": claims["sid"], "userId": user["userId"],
            "active": True, "expiresAt": {"$gt": datetime.now(timezone.utc).replace(tzinfo=None)},
        })
        if not session:
            record_security_event("Authentication session expired or was revoked")
            return None
        if ((session.get("tenantId") or "default") != assigned
                or session.get("userObjectId", str(user["_id"])) != str(user["_id"])
                or (session.get("domain") and session["domain"] != domain)):
            return None
        from utils.session_devices import browser_device_id
        if session.get("deviceBound") and session.get("deviceId") != browser_device_id():
            return None
        g.auth_session_id = claims["sid"]
        g.auth_session = session
        return user
    except SignatureExpired as error:
        record_exception(error, "Expired authentication token", kind="security")
        return None
    except (BadSignature, KeyError, ValueError, TypeError):
        return None


def set_session_cookie(response, token, max_age=None):
    # Local HTTP development must explicitly opt out of secure cookies.
    secure = os.getenv("SHINE_COOKIE_SECURE", "true").lower() != "false"
    response.set_cookie(COOKIE_NAME, token, httponly=True, secure=secure,
                        samesite="Lax", path="/", max_age=max_age if max_age is not None else int(os.getenv("SESSION_TTL_HOURS", "8")) * 3600)
    return response


def install_authentication(app):
    """Install before every legacy gate/blueprint to establish trusted context."""
    @app.before_request
    def authenticate_request():
        path = request.path.rstrip("/") or "/"
        if path.startswith(("/uploads/logos/", "/api/uploads/logos/")):
            from config.db import get_raw_db
            from utils.media_access import is_public_logo
            relative = path.split("/uploads/", 1)[-1]
            if is_public_logo(relative, get_raw_db()): return None
        if request.method == "OPTIONS" or path in {
            "/", "/api/auth/login", "/api/auth/tenant-branding", "/api/auth/logout",
            "/api/public/security/config", "/api/security/config", "/api/public/tenants/resolve",
            "/api/public/integrity/challenge", "/api/public/integrity/verify",
        }:
            return None
        from config.db import get_raw_db
        try:
            user = authenticate(get_raw_db())
        except RuntimeError:
            return jsonify({"error": "Authentication is not configured"}), 503
        if not user:
            return jsonify({"error": "Authentication required"}), 401
        g.current_user = user
        role = user.get("role")
        # Preserve the legacy final-answer exception, while still requiring a
        # valid, unrevoked signed session and enforcing actor/tenant ownership.
        final_submission = (role == "answerer" and request.method == "POST" and path.endswith("/submit")
                            and path.startswith(("/api/answerer/attempts/", "/api/answerer/test-series/")))
        if role not in {"answerer", "admin", "super_admin"}:
            return jsonify({"error": "Insufficient permissions"}), 403
        if not user.get("isActive", True) and not final_submission:
            reason = user.get("statusReason", "")
            if reason == "validity_expired":
                return jsonify({"error": "Your account validity has expired", "statusReason": reason}), 403
            if role == "answerer" and str(reason).startswith("security_violation"):
                return jsonify({"error": "Account is suspended due to a security violation",
                                "blocked": True, "statusReason": reason}), 403
            return jsonify({"error": "Account is inactive. Please contact your administrator"}), 403
        valid_until = user.get("validUntil")
        if role == "answerer" and valid_until and not final_submission:
            try:
                if validity_deadline(valid_until) < datetime.now(timezone.utc):
                    return jsonify({"error": "Your account validity has expired"}), 403
            except ValueError:
                return jsonify({"error": "Invalid account validity configuration"}), 403
        assigned = user.get("tenantId") or DEFAULT_TENANT_ID
        org = None
        if role != "super_admin":
            org = get_raw_db().organizations.find_one({"tenantId": assigned})
            if org and org.get("status") in {"inactive", "suspended"} and not final_submission:
                return jsonify({"error": "Your organization is inactive", "blocked": True}), 403
            from utils.session_devices import integer_policy
            limit = integer_policy((org or {}).get("securityPolicy") or {}, "maxConcurrentDevices", 0, 0, 10)
            if limit and not final_submission:
                slots = user.get("activeDeviceSlots", [])[-limit:]
                if not any(slot["deviceId"] == g.auth_session.get("deviceId") for slot in slots):
                    return jsonify({"error": "Device session ended. Sign in again to continue."}), 401
        restoring = path == "/api/auth/session"
        json_body = request.get_json(silent=True) if request.is_json else None
        body_tenant = json_body.get("tenantId") if isinstance(json_body, dict) else None
        tenant_hints = () if restoring else (request.headers.get("X-Tenant-Id"), *request.args.getlist("tenantId"), body_tenant)
        if role == "super_admin":
            requested = next((hint for hint in tenant_hints if hint), "all")
            if not isinstance(requested, str):
                return jsonify({"error": "A valid tenant ID is required"}), 400
            g.tenant_id = requested
        else:
            if any(hint not in (None, "", assigned) for hint in tenant_hints):
                return jsonify({"error": "Tenant access denied"}), 403
            g.tenant_id = assigned
        # Check actor identity without treating resource user IDs in admin URLs as actors.
        actor = request.headers.get("X-User-Id")
        if not restoring and actor and actor != user["userId"]:
            return jsonify({"error": "Session identity mismatch"}), 403
        if not restoring and request.headers.get("X-User-Role") not in {None, "", role}:
            return jsonify({"error": "Session role mismatch"}), 403
        request.environ["HTTP_X_USER_ID"] = user["userId"]
        request.environ["HTTP_X_USER_ROLE"] = role
        if path.startswith("/api/super-admin") and role != "super_admin":
            return jsonify({"error": "Super administrator permission required"}), 403
        if path.startswith("/api/admin") and role == "answerer":
            # Existing CurrentAffairsHub uses admin read routes in student mode.
            allowed_reads = path == "/api/admin/current-affairs/articles" or (
                path.startswith("/api/admin/current-affairs/articles/") and "/attachments/" not in path)
            allowed_reads = allowed_reads or path in {"/api/admin/current-affairs/quizzes"}
            if request.method not in {"GET", "HEAD"} or not allowed_reads:
                return jsonify({"error": "Administrator permission required"}), 403
        if role == "answerer":
            payload = request.get_json(silent=True) if request.is_json else request.form
            payload = payload or {}
            if not hasattr(payload, "get"):
                return jsonify({"error": "A JSON object is required"}), 400
            for identity in (request.args.get("userId"), payload.get("userId")):
                if identity and identity not in {user["userId"], user.get("naxUnid")}:
                    return jsonify({"error": "User access denied"}), 403
            if path.startswith("/api/answerer/enrollments") and path != "/api/answerer/enrollments/student-profile":
                return jsonify({"error": "Administrator permission required"}), 403
            if path.startswith("/api/answerer/current-affairs") and request.method not in {"GET", "HEAD"}:
                suffix = path.removeprefix("/api/answerer/current-affairs")
                if suffix not in {"/bookmarks", "/notes"} and not (
                    suffix.startswith("/quizzes/") and suffix.endswith("/submit") and request.method == "POST"):
                    return jsonify({"error": "Administrator permission required"}), 403
        modules = modules_for_path(path)
        if g.tenant_id not in PLATFORM_TENANT_IDS:
            if role == "super_admin" and (modules or path.startswith(("/api/uploads/", "/uploads/"))):
                org = get_raw_db().organizations.find_one({"tenantId": g.tenant_id})
            g.disabled_org_modules = {key for key, value in enabled_org_modules(org).items() if value is False}
        if not final_submission:
            for module in modules:
                if module in g.get("disabled_org_modules", ()):
                    return jsonify({"error": "This module is disabled for your organization.",
                                    "code": "MODULE_DISABLED", "module": module}), 403
        # Cookie-authenticated writes require a same-site/explicitly allowed Origin.
        if request.method not in {"GET", "HEAD", "OPTIONS"} and request.cookies.get(COOKIE_NAME) and not request.headers.get("Authorization"):
            from urllib.parse import urlsplit
            origin = request.headers.get("Origin")
            allowed = {o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")}
            if origin and origin not in allowed and urlsplit(origin).netloc != request.host:
                return jsonify({"error": "Request origin denied"}), 403
        return None

import re
import os
import uuid
from datetime import datetime, timedelta, timezone
from flask import Blueprint, jsonify, request, g
from config.db import get_db, get_raw_db
from config.settings import settings
from utils.json import to_jsonable
from utils.validators import require_fields
from utils.security import rate_limit, audit_log
from utils.authentication import authenticate, verify_password, password_hash, issue_token, set_session_cookie, validity_deadline, COOKIE_NAME
from utils.error_diagnostics import record_exception, record_security_event
from utils.session_devices import integer_policy, login_device, release_unused_device, remember_device, reserve_device
from utils.tenant_domains import bootstrap_mapping

from utils.tenant import (
    get_tenant_branding,
    ensure_default_organization,
    ensure_super_admin,
    DEFAULT_TENANT_ID,
    PLATFORM_TENANT_IDS,
)

auth_bp = Blueprint("auth", __name__)


@auth_bp.after_request
def prevent_auth_response_caching(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


@auth_bp.get("/tenant-branding")
def get_branding():
    """Expose portal appearance before login and organization settings to its members."""
    requested = (
        request.args.get("tenantId", "").strip()
        or request.headers.get("X-Tenant-Id", "").strip()
    )
    domain_tenant = g.get("verified_tenant_id")
    user = authenticate(get_raw_db())
    signed_in = bool(user and user.get("isActive", True))
    tenant_id = domain_tenant or requested or DEFAULT_TENANT_ID
    if signed_in:
        tenant_id = user.get("tenantId") or DEFAULT_TENANT_ID
        if user["role"] == "super_admin":
            tenant_id = requested or domain_tenant or DEFAULT_TENANT_ID
    branding = get_tenant_branding(tenant_id)
    if not signed_in:
        public_fields = ("tenantId", "name", "brandTitle", "logoUrl", "primaryColor", "accentColor")
        branding = {field: branding[field] for field in public_fields}
    return jsonify({"branding": branding})


@auth_bp.post("/login")
@rate_limit(max_calls=settings.RATE_LIMIT_LOGIN_MAX, period_seconds=settings.RATE_LIMIT_LOGIN_PERIOD)
def login():
    """Login using userId (or naxUnid / email) + password + role with Super Admin API support."""
    if len(os.getenv("SHINE_SESSION_SECRET", "")) < 32:
        return jsonify({"error": "Authentication is not configured"}), 503
    payload = request.get_json(silent=True) or {}
    if not isinstance(payload, dict):
        return jsonify({"error": "A JSON object is required"}), 400
    ok, msg = require_fields(payload, ["userId", "password"])
    if not ok:
        return jsonify({"error": msg}), 400

    userId   = str(payload["userId"]).strip()
    password = str(payload["password"]).strip()
    role     = str(payload.get("role", "auto")).strip()

    db = get_db()
    ensure_default_organization(db)
    ensure_super_admin(db)

    # Normalize user input for flexible matching (e.g. "super admin" -> "superadmin")
    normalized_id = re.sub(r"[\s_-]+", "", userId)

    # Build search conditions for userId, naxUnid, email, or normalized form
    user_match_conditions = [
        {"userId": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
        {"naxUnid": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
        {"email": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
    ]
    if normalized_id and normalized_id != userId:
        user_match_conditions.extend([
            {"userId": {"$regex": f"^{re.escape(normalized_id)}$", "$options": "i"}},
            {"name": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
        ])
    if normalized_id.lower() in ("superadmin", "super_admin", "super-admin", "admin"):
        user_match_conditions.extend([
            {"userId": {"$regex": r"^super[\s_-]*admin$", "$options": "i"}},
        ])

    # Determine allowed roles based on input
    if role in ("super_admin",):
        valid_roles = ["super_admin"]
    elif role in ("admin",):
        # Admin tab allows both regular Admins and Super Admin
        valid_roles = ["admin", "super_admin"]
    elif role in ("answerer", "candidate", "test_taker", "student"):
        valid_roles = ["answerer"]
    else:
        # "auto" or omitted: match any role
        valid_roles = None

    identity_query = {"$or": user_match_conditions}
    domain = g.get("verified_tenant_domain")
    tenant_scope = g.get("verified_tenant_id") or str(request.headers.get("X-Tenant-Id") or payload.get("tenantId") or "").strip()
    global_login = not domain or domain == bootstrap_mapping()[0]
    if tenant_scope and tenant_scope not in {"all", "global"}:
        from utils.tenant import build_tenant_filter
        scope_filter = build_tenant_filter(tenant_scope)
        if global_login and (valid_roles is None or "super_admin" in valid_roles):
            scope_filter = {"$or": [scope_filter, {"role": "super_admin"}]}
        identity_query = {"$and": [identity_query, scope_filter]}
    query = dict(identity_query)
    if valid_roles:
        query["role"] = {"$in": valid_roles}

    # Lookup user
    candidates = list(db.users.find(query, limit=2))
    if len(candidates) > 1:
        return jsonify({"error": "This identifier belongs to more than one organization. Open your organization's portal to sign in."}), 409
    user = candidates[0] if candidates else None

    # If not found with role filter, check without role filter to give clearer error
    if not user and valid_roles:
        any_user = db.users.find_one(identity_query)
        if any_user:
            actual_role = any_user.get("role", "answerer")
            if actual_role in ("admin", "super_admin"):
                role_label = "Administrator"
                tab_target = "Admin"
            else:
                role_label = "Student"
                tab_target = "Student"
            audit_log("LOGIN_FAILED", user_id=userId, details={"reason": "role_mismatch", "selectedRole": role, "actualRole": actual_role}, severity="warning", actor=any_user)
            return jsonify({
                "error": f"Role mismatch: This account is registered as {role_label}. Please switch to the {tab_target} tab."
            }), 401

    if not user:
        audit_log("LOGIN_FAILED", user_id=userId,
                  details={"reason": "user_not_found", "role": role}, severity="warning")
        return jsonify({"error": "Invalid User ID or password. Please check your credentials."}), 401

    if not verify_password(user.get("password"), password):
        audit_log("LOGIN_FAILED", user_id=userId,
                  details={"reason": "wrong_password", "role": role}, severity="warning", actor=user)
        return jsonify({"error": "Invalid credentials. Please check your User ID and password."}), 401

    # Upgrade an existing plaintext record only after successful verification.
    hashed = password_hash(user.get("password", ""))
    if os.getenv("SHINE_MIGRATE_LEGACY_PASSWORDS", "false").lower() == "true" and hashed != user.get("password"):
        db.users.update_one({"_id": user["_id"]}, {"$set": {"password": hashed}})
        user["password"] = hashed
    role = user.get("role", "answerer")
    if role == "super_admin" and not global_login:
        return jsonify({"error": "Use the main portal for Super Admin sign-in"}), 403
    
    valid_until = user.get("validUntil")
    if role == "answerer" and valid_until:
        try:
            if validity_deadline(valid_until) < datetime.now(timezone.utc):
                db.users.update_one(
                    {"_id": user["_id"]},
                    {"$set": {"isActive": False, "statusReason": "validity_expired", "statusUpdatedAt": datetime.utcnow()}}
                )
                audit_log("LOGIN_FAILED", user_id=userId,
                          details={"reason": "validity_expired"}, severity="warning", actor=user)
                return jsonify({"error": "Your account validity has expired. Please contact your administrator."}), 403
        except (TypeError, ValueError) as error:
            record_exception(error, "Invalid account validity configuration", kind="security")
            return jsonify({"error": "Invalid account validity configuration"}), 403

    if not user.get("isActive", True):
        status_reason = user.get("statusReason", "")
        if status_reason == "validity_expired":
            error_msg = "Your account validity has expired. Please contact your administrator."
        elif role == "answerer" and status_reason in ("security_violation_screenshot", "security_violation_recording"):
            error_msg = "Your account has been blocked due to security violations (screenshot/screen recording). Please contact the administrator to unblock your account."
        else:
            error_msg = "Your account is deactivated. Please contact your administrator to regain access."
        
        audit_log("LOGIN_FAILED", user_id=userId, details={"reason": "account_blocked", "statusReason": status_reason}, severity="warning", actor=user)
        return jsonify({"error": error_msg, "blocked": role == "answerer", "statusReason": status_reason}), 403

    # Check Organization Status for non-superadmin
    tenant_id = user.get("tenantId") or DEFAULT_TENANT_ID
    org = None
    if role != "super_admin":
        if not isinstance(tenant_id, str) or tenant_id in PLATFORM_TENANT_IDS:
            return jsonify({"error": "Invalid organization assignment"}), 403
        org = db.organizations.find_one({"tenantId": tenant_id})
        if org and org.get("status") in ("inactive", "suspended"):
            return jsonify({
                "error": f"Your organization '{org.get('name', tenant_id)}' is currently inactive. Please contact the Super Administrator.",
                "blocked": True,
            }), 403

    db.users.update_one({"_id": user["_id"]}, {"$set": {"lastLoginAt": datetime.utcnow()}})

    # Fetch tenant branding object
    tenant_info = get_tenant_branding(tenant_id)

    # Issue a short-lived security session token for the watermark system
    session_id = str(uuid.uuid4())
    policy = (org or {}).get("securityPolicy") or {}
    if role == "answerer" and policy.get("requirePlayIntegrity") is True:
        from routes.play_integrity import integrity_verified
        if not integrity_verified():
            return jsonify({"error": "This organization requires a verified Google Play installation"}), 403
    ttl = integer_policy(policy, "sessionHours", max(1, min(settings.SESSION_TTL_HOURS, 72)), 1, 72)
    limit = integer_policy(policy, "maxConcurrentDevices", 0, 0, 10)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    session_expires = now + timedelta(hours=ttl)
    device_cookie, device_id = login_device()
    identity = {"_id": user["_id"]}
    if "tenantId" in user:
        identity["tenantId"] = user["tenantId"]
    session_scope = {"tenantId": tenant_id, "userObjectId": str(user["_id"])}
    native_client = request.headers.get("X-Shine-Client") == "native"
    if native_client and (limit or policy.get("requirePlayIntegrity") is True):
        return jsonify({"error": "Use the current portal app to sign in under this organization's security policy"}), 403
    if native_client and (limit or policy.get("requirePlayIntegrity") is True):
        return jsonify({"error": "Use the current portal app to sign in under this organization's security policy"}), 403
    try:
        db.security_sessions.insert_one({
            "sessionId": session_id,
            "userId": user["userId"],
            **session_scope,
            "createdAt": now,
            "expiresAt": session_expires,
            "active": True,
            "domain": domain,
            "deviceId": device_id,
            "deviceBound": not native_client,
        })
        if limit and not reserve_device(db, identity, device_id, session_expires, limit):
            db.security_sessions.update_one({**session_scope, "sessionId": session_id}, {"$set": {"active": False}})
            record_security_event("Concurrent device limit reached")
            response = jsonify({"error": "Device limit reached. Sign out on another device or contact your administrator."})
            return remember_device(response, device_cookie), 409
        if db.security_sessions.find_one({**session_scope, "active": True, "expiresAt": {"$gt": now},
                                          "deviceId": {"$exists": True, "$ne": device_id}}):
            record_security_event("Account signed in while another device was active")
    except Exception:
        return jsonify({"error": "Unable to establish a secure session"}), 503

    audit_log("LOGIN_SUCCESS", user_id=userId, details={"role": role, "tenantId": tenant_id}, actor=user)

    res_user = {
        "id":        str(user["_id"]),
        "userId":    user.get("userId"),
        "name":      user.get("name"),
        "email":     user.get("email"),
        "role":      user.get("role"),
        "tenantId":  tenant_id,
        "tenant":    tenant_info,
        "sessionId": session_id,
        "expiresAt": session_expires.replace(tzinfo=timezone.utc).isoformat(),
        "watermarkEnabled": policy.get("enforceWatermark") is not False,
        "allowPdfDownloads": policy.get("allowPdfDownloads") is not False,
    }
    try:
        token = issue_token(user, session_id)
    except RuntimeError:
        return jsonify({"error": "Authentication is not configured"}), 503
    # Browser sessions use the HttpOnly cookie. Only explicit native clients
    # receive a bearer token, which must be stored in Android Keystore storage.
    if native_client:
        res_user["token"] = token
    response = set_session_cookie(jsonify({"user": to_jsonable(res_user)}), token, ttl * 3600)
    return remember_device(response, device_cookie)


@auth_bp.post("/change-password")
def change_password():
    payload = request.get_json(silent=True) or {}
    ok, msg = require_fields(payload, ["userId", "oldPassword", "newPassword", "role"])
    if not ok:
        return jsonify({"error": msg}), 400

    userId       = str(payload["userId"]).strip()
    old_password = str(payload["oldPassword"]).strip()
    new_password = str(payload["newPassword"]).strip()
    role         = str(payload["role"]).strip()

    if old_password == new_password:
        return jsonify({"error": "New password cannot be same as old password"}), 400

    db = get_db()

    role_filter = {"$in": ["admin", "super_admin"]} if role in ("admin", "super_admin") else role

    user = db.users.find_one({
        "$or": [
            {"userId": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
            {"naxUnid": {"$regex": f"^{re.escape(userId)}$", "$options": "i"}},
        ],
        "role": role_filter,
    })
    if not user:
        return jsonify({"error": "User not found"}), 404
    if not verify_password(user.get("password"), old_password):
        return jsonify({"error": "Old password is incorrect"}), 401

    db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {
            "password": password_hash(new_password),
            "passwordUpdatedAt": datetime.utcnow(),
        }}
    )
    # The changed password revokes older tokens. Keep this authenticated client
    # signed in with a replacement bound to the updated credential fingerprint.
    # Read the exact persisted hash (hashing uses a random salt).
    user = db.users.find_one({"_id": user["_id"]})
    token = issue_token(user, g.auth_session_id)
    body = {"message": "Password updated successfully"}
    if request.headers.get("X-Shine-Client") == "native":
        body["token"] = token
    remaining = (g.auth_session["expiresAt"].replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).total_seconds()
    return set_session_cookie(jsonify(body), token, max(0, int(remaining)))


@auth_bp.get("/session")
def get_authenticated_session():
    """Restore HttpOnly sessions after an Android process/browser restart."""
    user = g.current_user
    tenant = user.get("tenantId") or DEFAULT_TENANT_ID
    organization = get_db().organizations.find_one({"tenantId": tenant}) or {}
    return jsonify({"user": {
        "userId": user["userId"], "role": user["role"], "name": user.get("name"),
        "tenantId": tenant,
        "sessionId": g.auth_session_id,
        "tenant": get_tenant_branding(tenant),
        "expiresAt": g.auth_session["expiresAt"].replace(tzinfo=timezone.utc).isoformat(),
        "watermarkEnabled": (organization.get("securityPolicy") or {}).get("enforceWatermark") is not False,
        "allowPdfDownloads": (organization.get("securityPolicy") or {}).get("allowPdfDownloads") is not False,
    }})


@auth_bp.post("/logout")
def logout():
    from config.db import get_raw_db
    from utils.authentication import authenticate
    if g.get("verified_tenant_domain") and request.headers.get("Origin") not in {None, f"https://{g.verified_tenant_domain}"}:
        return jsonify({"error": "Request origin denied"}), 403
    user = authenticate(get_raw_db())
    if user:
        db = get_raw_db()
        db.security_sessions.update_one({"sessionId": g.auth_session_id, "userId": user["userId"]}, {"$set": {"active": False}})
        identity = {"_id": user["_id"]}
        if "tenantId" in user:
            identity["tenantId"] = user["tenantId"]
        release_unused_device(db, identity, g.auth_session.get("deviceId"), {
            "tenantId": user.get("tenantId") or DEFAULT_TENANT_ID, "userObjectId": str(user["_id"]),
        })
    response = jsonify({"message": "Signed out"})
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="Lax")
    return response


@auth_bp.get("/devices")
def list_devices():
    from config.db import get_raw_db
    user = g.current_user
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    sessions = get_raw_db().security_sessions.find({"tenantId": user.get("tenantId") or DEFAULT_TENANT_ID,
        "userObjectId": str(user["_id"]), "active": True, "expiresAt": {"$gt": now}},
        {"deviceId": 1, "createdAt": 1, "expiresAt": 1, "domain": 1}).sort("createdAt", -1).limit(50)
    devices = {}
    for session in sessions:
        device = session.get("deviceId")
        if device and device not in devices:
            devices[device] = {"id": device, "signedInAt": session["createdAt"], "expiresAt": session["expiresAt"],
                               "domain": session.get("domain"), "current": device == g.auth_session.get("deviceId")}
    return jsonify({"devices": list(devices.values())})


@auth_bp.post("/session/refresh")
def refresh_session():
    """Rotate the authenticated token within the original session lifetime."""
    from config.db import get_raw_db
    user = g.current_user
    current = g.auth_session
    now = datetime.now(timezone.utc)
    expires = current["expiresAt"].replace(tzinfo=timezone.utc)
    remaining = int((expires - now).total_seconds())
    if remaining <= 0:
        return jsonify({"error": "Session expired"}), 401
    session_id = str(uuid.uuid4())
    token = issue_token(user, session_id)
    from utils.tenant import build_tenant_filter
    updated = get_raw_db().security_sessions.update_one({
        **build_tenant_filter(user.get("tenantId") or DEFAULT_TENANT_ID), "_id": current["_id"],
        "sessionId": g.auth_session_id, "active": True, "expiresAt": {"$gt": now.replace(tzinfo=None)},
    }, {"$set": {"sessionId": session_id}})
    if not updated.modified_count:
        return jsonify({"error": "Session changed. Sign in again to continue."}), 409
    response = {"sessionId": session_id, "expiresAt": expires.isoformat()}
    if request.headers.get("X-Shine-Client") == "native" and current.get("deviceBound") is False:
        response["token"] = token
    return set_session_cookie(jsonify(response), token, remaining)


@auth_bp.delete("/devices/<device_id>")
def revoke_device(device_id):
    from config.db import get_raw_db
    if not re.fullmatch(r"[a-f0-9]{64}", device_id):
        return jsonify({"error": "Invalid device ID"}), 400
    user = g.current_user
    identity = {"_id": user["_id"]}
    if "tenantId" in user:
        identity["tenantId"] = user["tenantId"]
    sessions = {"tenantId": user.get("tenantId") or DEFAULT_TENANT_ID, "userObjectId": str(user["_id"])}
    db = get_raw_db()
    db.security_sessions.update_many({**sessions, "deviceId": device_id}, {"$set": {"active": False}})
    release_unused_device(db, identity, device_id, sessions)
    response = jsonify({"message": "Device signed out"})
    if device_id == g.auth_session.get("deviceId"):
        response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="Lax")
    return response

"""Server-side Play Integrity verification for the portal's Android package."""

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from flask import Blueprint, g, jsonify, request
from itsdangerous import BadData

from config.db import get_raw_db
from utils.authentication import _serializer
from utils.error_diagnostics import record_exception
from utils.security import rate_limit


play_integrity_bp = Blueprint("play_integrity", __name__)
PACKAGE = "com.shineexam.portal"
VERDICT_COOKIE = "shine_play_verdict"
MAX_AGE = 180


def scope():
    return {"tenantId": g.get("verified_tenant_id"), "domain": g.get("verified_tenant_domain")}


def integrity_verified():
    token = request.cookies.get(VERDICT_COOKIE)
    if not token:
        return False
    try:
        return _serializer("shine-play-integrity-v1").loads(token, max_age=900) == scope()
    except BadData:
        return False


@lru_cache(maxsize=1)
def google_session():
    import google.auth
    from google.auth.transport.requests import AuthorizedSession

    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/playintegrity"])
    return AuthorizedSession(credentials, refresh_timeout=4)


def evaluate_verdict(payload, expected_hash, now_ms):
    request_details = payload.get("requestDetails") or {}
    app = payload.get("appIntegrity") or {}
    device = payload.get("deviceIntegrity") or {}
    try:
        request_time = int(request_details.get("timestampMillis", "0"))
    except (TypeError, ValueError):
        return False
    return (request_details.get("requestPackageName") == PACKAGE
            and request_details.get("requestHash") == expected_hash
            and -20_000 <= now_ms - request_time <= MAX_AGE * 1000
            and app.get("appRecognitionVerdict") == "PLAY_RECOGNIZED"
            and app.get("packageName") == PACKAGE
            and "MEETS_DEVICE_INTEGRITY" in (device.get("deviceRecognitionVerdict") or []))


@play_integrity_bp.post("/challenge")
@rate_limit(max_calls=20, period_seconds=60)
def create_challenge():
    if not g.get("verified_tenant_domain") or os.getenv("SHINE_PLAY_INTEGRITY_ENABLED") != "true":
        return jsonify({"error": "Play Integrity is unavailable"}), 503
    nonce = secrets.token_urlsafe(24)
    binding = scope()
    digest = hashlib.sha256(f"{PACKAGE}\n{binding['tenantId']}\n{binding['domain']}\n{nonce}".encode()).hexdigest()
    get_raw_db().integrity_challenges.insert_one({"_id": nonce, **binding, "requestHash": digest,
                                                "expiresAt": datetime.now(timezone.utc) + timedelta(seconds=MAX_AGE)})
    response = jsonify({"challenge": nonce, "requestHash": digest})
    response.headers["Cache-Control"] = "no-store"
    return response


@play_integrity_bp.post("/verify")
@rate_limit(max_calls=20, period_seconds=60)
def verify_challenge():
    if not g.get("verified_tenant_domain") or os.getenv("SHINE_PLAY_INTEGRITY_ENABLED") != "true":
        return jsonify({"error": "Play Integrity is unavailable"}), 503
    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    nonce, token = body.get("challenge"), body.get("token")
    if not isinstance(nonce, str) or len(nonce) != 32 or not isinstance(token, str) or not 1 <= len(token) <= 16000:
        return jsonify({"error": "Invalid integrity proof"}), 400
    now = datetime.now(timezone.utc)
    challenge = get_raw_db().integrity_challenges.find_one_and_delete({"_id": nonce, **scope(), "expiresAt": {"$gt": now}})
    if not challenge:
        return jsonify({"error": "Integrity challenge expired"}), 403
    try:
        result = google_session().post(f"https://playintegrity.googleapis.com/v1/{PACKAGE}:decodeIntegrityToken",
                                       json={"integrity_token": token}, timeout=6)
        if result.status_code == 400:
            return jsonify({"error": "Play Integrity check failed"}), 403
        result.raise_for_status()
        accepted = evaluate_verdict(result.json()["tokenPayloadExternal"], challenge["requestHash"], int(now.timestamp() * 1000))
    except Exception as error:
        record_exception(error, "Play Integrity verification service failed", kind="security")
        return jsonify({"error": "Play Integrity is temporarily unavailable"}), 503
    if not accepted:
        return jsonify({"error": "Play Integrity check failed"}), 403
    response = jsonify({"verified": True})
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(VERDICT_COOKIE, _serializer("shine-play-integrity-v1").dumps(scope()), max_age=900,
                        secure=True, httponly=True, samesite="Lax", path="/")
    return response

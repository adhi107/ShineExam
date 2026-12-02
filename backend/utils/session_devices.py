"""Remember browser installations and enforce optional tenant device limits."""

import hashlib
import os
import secrets
from datetime import datetime, timezone

from flask import request
from itsdangerous import BadData

from utils.authentication import _serializer


DEVICE_COOKIE = "shine_device"


def browser_device_id(token=None):
    token = token or request.cookies.get(DEVICE_COOKIE)
    if not token:
        return None
    try:
        value = _serializer("shine-device-v1").loads(token, max_age=365 * 86400)
        return hashlib.sha256(value.encode()).hexdigest() if isinstance(value, str) else None
    except BadData:
        return None


def login_device():
    token = request.cookies.get(DEVICE_COOKIE)
    device = browser_device_id(token)
    if not device:
        token = _serializer("shine-device-v1").dumps(secrets.token_urlsafe(32))
        device = browser_device_id(token)
    return token, device


def remember_device(response, token):
    response.set_cookie(DEVICE_COOKIE, token, httponly=True, samesite="Lax", path="/",
                        secure=os.getenv("SHINE_COOKIE_SECURE", "true").lower() != "false", max_age=365 * 86400)
    return response


def integer_policy(policy, key, default, minimum, maximum):
    value = policy.get(key, default)
    return min(max(value, minimum), maximum) if type(value) is int else default


def reserve_device(db, identity, device, expiry, limit):
    """Compare and set the account's slots to enforce the cap across workers."""
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for _ in range(6):
        account = db.users.find_one(identity, {"activeDeviceSlots": 1})
        if not account:
            return False
        previous = account.get("activeDeviceSlots", [])
        active = [slot for slot in previous if slot["expiresAt"].replace(tzinfo=None) > now]
        if len(active) >= limit and all(slot["deviceId"] != device for slot in active):
            return False
        replacement = [slot for slot in active if slot["deviceId"] != device]
        replacement.append({"deviceId": device, "expiresAt": expiry})
        match = previous if "activeDeviceSlots" in account else {"$exists": False}
        result = db.users.update_one({**identity, "activeDeviceSlots": match}, {"$set": {"activeDeviceSlots": replacement}})
        if result.matched_count:
            return True
    raise RuntimeError("Concurrent device registration could not be completed")


def release_unused_device(db, identity, device, sessions):
    if not device:
        return
    # Remove only the slot that existed before checking the sessions. A concurrent
    # sign-in refreshing that slot keeps its reservation.
    account = db.users.find_one(identity, {"activeDeviceSlots": 1}) or {}
    slot = next((item for item in account.get("activeDeviceSlots", []) if item["deviceId"] == device), None)
    if slot and not db.security_sessions.find_one({**sessions, "deviceId": device, "active": True,
                                                   "expiresAt": {"$gt": datetime.now(timezone.utc).replace(tzinfo=None)}}):
        db.users.update_one(identity, {"$pull": {"activeDeviceSlots": slot}})

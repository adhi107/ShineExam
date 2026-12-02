"""Super Admin domain onboarding and the Android tenant directory."""

import secrets
from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, request
from pymongo.errors import DuplicateKeyError

from config.db import get_raw_db
from utils.security import rate_limit
from utils.tenant_domains import bootstrap_mapping, canonical_domain, resolve_tenant, verify_ownership


tenant_domains_bp = Blueprint("tenant_domains", __name__)
tenant_directory_bp = Blueprint("tenant_directory", __name__)


@tenant_domains_bp.before_request
def require_super_admin():
    if not g.get("current_user") or g.current_user.get("role") != "super_admin":
        return jsonify({"error": "Super administrator permission required"}), 403
    return None


def payload():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


@tenant_domains_bp.get("")
def list_domains():
    tenant = request.args.get("tenantId", "")
    db = get_raw_db()
    organization = db.organizations.find_one({"tenantId": tenant}, {"primaryDomain": 1, "securityPolicy": 1})
    if not organization:
        return jsonify({"error": "Organization not found"}), 404
    host, bootstrap_tenant = bootstrap_mapping()
    domains = [{"domain": item["_id"], "status": item["status"],
                "challenge": f"vsc-tenant={item['challenge']}" if item["status"] == "pending" else None}
               for item in db.tenant_domains.find({"tenantId": tenant}).sort("_id", 1)]
    if host and tenant == bootstrap_tenant:
        domains.insert(0, {"domain": host, "status": "verified", "bootstrap": True})
    return jsonify({"domains": domains, "primaryDomain": organization.get("primaryDomain") or
                    (host if tenant == bootstrap_tenant else None), "policy": organization.get("securityPolicy") or {}})


@tenant_domains_bp.put("/policy")
def update_tenant_policy():
    body = payload()
    tenant, policy = body.get("tenantId"), body.get("policy")
    switches = {"enforceScreenShield", "enforceWatermark", "allowPdfDownloads", "allowVideoDownloads", "requirePlayIntegrity"}
    ranges = {"sessionHours": (1, 72), "maxConcurrentDevices": (0, 10)}
    if not isinstance(tenant, str) or not isinstance(policy, dict) or not policy:
        return jsonify({"error": "An organization and security policy are required"}), 400
    updates = {}
    for key, value in policy.items():
        valid_switch = key in switches and type(value) is bool
        valid_number = key in ranges and type(value) is int and ranges[key][0] <= value <= ranges[key][1]
        if not (valid_switch or valid_number):
            return jsonify({"error": "Invalid tenant security setting"}), 400
        updates[f"securityPolicy.{key}"] = value
    if policy.get("requirePlayIntegrity") is True:
        import os
        if os.getenv("SHINE_PLAY_INTEGRITY_ENABLED") != "true" or os.getenv("SHINE_REQUIRE_VERIFIED_DOMAINS") != "true":
            return jsonify({"error": "Configure verified domains and Play Integrity before enforcing verification"}), 409
    result = get_raw_db().organizations.update_one({"tenantId": tenant}, {"$set": updates})
    if not result.matched_count:
        return jsonify({"error": "Organization not found"}), 404
    return jsonify({"message": "Tenant security policy saved"})


@tenant_domains_bp.post("")
def register_domain():
    body = payload()
    tenant = body.get("tenantId")
    try:
        domain = canonical_domain(body.get("domain"))
    except ValueError:
        return jsonify({"error": "Enter a DNS domain name"}), 400
    db = get_raw_db()
    if not isinstance(tenant, str) or not db.organizations.find_one({"tenantId": tenant}):
        return jsonify({"error": "Organization not found"}), 404
    if domain == bootstrap_mapping()[0]:
        return jsonify({"error": "Domain already registered"}), 409
    token = secrets.token_urlsafe(24)
    try:
        db.tenant_domains.insert_one({"_id": domain, "tenantId": tenant, "status": "pending", "challenge": token})
    except DuplicateKeyError:
        return jsonify({"error": "Domain already registered"}), 409
    return jsonify({"domain": domain, "record": f"_shine-tenant.{domain}", "challenge": f"vsc-tenant={token}"}), 201


@tenant_domains_bp.post("/<domain>/verify")
@rate_limit(max_calls=12, period_seconds=60)
def activate_domain(domain):
    db = get_raw_db()
    entry = db.tenant_domains.find_one({"_id": domain, "status": "pending"})
    if not entry:
        return jsonify({"error": "Pending domain not found"}), 404
    if not verify_ownership(domain, entry["challenge"]):
        return jsonify({"error": "DNS ownership record or public HTTPS certificate could not be verified"}), 409
    matched = db.tenant_domains.update_one({"_id": domain, "status": "pending", "challenge": entry["challenge"]},
                                           {"$set": {"status": "verified", "verifiedAt": datetime.now(timezone.utc)}})
    if not matched.modified_count:
        return jsonify({"error": "Domain changed while verifying"}), 409
    if entry["tenantId"] != bootstrap_mapping()[1]:
        db.organizations.update_one({"tenantId": entry["tenantId"], "primaryDomain": None}, {"$set": {"primaryDomain": domain}})
    return jsonify({"domain": domain, "status": "verified"})


@tenant_domains_bp.put("/<domain>/primary")
def set_primary_domain(domain):
    db = get_raw_db()
    bootstrap, bootstrap_tenant = bootstrap_mapping()
    entry = db.tenant_domains.find_one({"_id": domain, "status": "verified"}) if domain != bootstrap else {"tenantId": bootstrap_tenant}
    if not entry:
        return jsonify({"error": "Verified domain not found"}), 404
    db.organizations.update_one({"tenantId": entry["tenantId"]}, {"$set": {"primaryDomain": domain}})
    return jsonify({"primaryDomain": domain})


@tenant_domains_bp.post("/<domain>/disable")
def disable_domain(domain):
    db = get_raw_db()
    entry = db.tenant_domains.find_one({"_id": domain})
    if not entry:
        return jsonify({"error": "Custom domain not found"}), 404
    db.tenant_domains.update_one({"_id": domain}, {"$set": {"status": "disabled"}})
    db.organizations.update_one({"tenantId": entry["tenantId"], "primaryDomain": domain}, {"$unset": {"primaryDomain": ""}})
    return jsonify({"domain": domain, "status": "disabled"})


@tenant_directory_bp.get("/resolve")
@rate_limit(max_calls=60, period_seconds=60)
def resolve_directory_entry():
    if not g.get("verified_tenant_domain"):
        return jsonify({"error": "Verified institution directory is unavailable"}), 503
    tenant, domain = request.args.get("tenant"), request.args.get("domain")
    if bool(tenant) == bool(domain):
        return jsonify({"error": "Enter one institution code or domain"}), 400
    try:
        entry = resolve_tenant(get_raw_db(), tenant=tenant, domain=domain)
    except ValueError:
        return jsonify({"error": "Enter a valid institution code or domain"}), 400
    if not entry:
        return jsonify({"error": "Institution domain is unavailable"}), 404
    response = jsonify(entry)
    response.headers["Cache-Control"] = "no-store"
    return response

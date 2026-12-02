from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from bson import ObjectId
from flask import Flask, g, jsonify

from routes.play_integrity import PACKAGE, evaluate_verdict
from utils.authentication import authenticate, issue_token
from utils.session_devices import reserve_device
from utils.tenant_domains import canonical_domain, install_domain_context, resolve_tenant


@pytest.fixture
def directory(monkeypatch):
    db = SimpleNamespace(tenant_domains=Mock(), organizations=Mock())
    domains = {
        "b.example.org": {"_id": "b.example.org", "tenantId": "B", "status": "verified"},
        "pending.example.org": {"_id": "pending.example.org", "tenantId": "B", "status": "pending"},
    }
    organizations = {
        "default": {"tenantId": "default", "name": "Victory Study Circle Vizag"},
        "B": {"tenantId": "B", "primaryDomain": "b.example.org", "name": "Institution B"},
    }

    def get_domain(query):
        entry = domains.get(query["_id"])
        return entry if entry and entry["status"] == query["status"] else None

    db.tenant_domains.find_one.side_effect = get_domain
    db.organizations.find_one.side_effect = lambda query: organizations.get(query["tenantId"])
    monkeypatch.setenv("SHINE_REQUIRE_VERIFIED_DOMAINS", "true")
    monkeypatch.setenv("SHINE_BOOTSTRAP_DOMAIN", "vsc.example.org")
    monkeypatch.setenv("SHINE_BOOTSTRAP_TENANT", "default")
    monkeypatch.setenv("SHINE_TRUSTED_HTTPS_PROXY_HOPS", "0")
    monkeypatch.setenv("SHINE_SESSION_SECRET", "fixture-session-key-used-only-for-unit-tests")
    monkeypatch.setattr("config.db.get_raw_db", lambda: db)
    return db


def test_directory_resolves_verified_domains_only(directory):
    assert resolve_tenant(directory, tenant="default")["origin"] == "https://vsc.example.org"
    assert resolve_tenant(directory, tenant="B")["origin"] == "https://b.example.org"
    assert resolve_tenant(directory, domain="B.Example.Org.")["tenantId"] == "B"
    assert resolve_tenant(directory, domain="pending.example.org") is None
    assert resolve_tenant(directory, domain="unknown.example.org") is None


@pytest.mark.parametrize("domain", ["127.0.0.1", "admin@school.example.org", "https://school.example.org", "*.school.example.org"])
def test_directory_rejects_non_dns_hostnames(domain):
    with pytest.raises(ValueError):
        canonical_domain(domain)


def test_request_domain_overrides_untrusted_tenant_hint(directory):
    app = Flask(__name__)
    install_domain_context(app)
    app.add_url_rule("/resource", view_func=lambda: jsonify(tenant=g.verified_tenant_id))
    client = app.test_client()
    assert client.get("/resource", base_url="https://b.example.org", headers={"X-Tenant-Id": "default"}).json == {"tenant": "B"}
    assert client.get("/resource", base_url="https://pending.example.org").status_code == 421
    assert client.get("/resource", base_url="https://unknown.example.org").status_code == 421
    assert client.get("/resource", base_url="http://b.example.org", headers={"X-Forwarded-Proto": "https"}).status_code == 400


def test_same_tenant_session_requires_issuing_domain(directory):
    app = Flask(__name__)
    user = {"_id": ObjectId(), "userId": "student", "role": "answerer", "tenantId": "B", "password": "test-hash"}
    database = SimpleNamespace(users=Mock(), security_sessions=Mock())
    database.users.find_one.return_value = user
    database.security_sessions.find_one.return_value = {"tenantId": "B", "domain": "b.example.org", "userObjectId": str(user["_id"])}
    header = {"Authorization": "Bearer " + issue_token(user, "test-session-only")}
    for domain, tenant, allowed in [("b.example.org", "B", True), ("other.example.org", "B", False),
                                     ("vsc.example.org", "default", False)]:
        with app.test_request_context("/resource", headers=header):
            g.verified_tenant_id = tenant
            g.verified_tenant_domain = domain
            assert (authenticate(database) is not None) is allowed
    assert database.security_sessions.find_one.call_args.args[0]["tenantId"] == "B"


def test_device_slot_competing_sign_in_rechecks_cap():
    database = SimpleNamespace(users=Mock())
    expiry = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=1)
    database.users.find_one.side_effect = [{"_id": 1}, {"_id": 1, "activeDeviceSlots": [{"deviceId": "A", "expiresAt": expiry}]}]
    database.users.update_one.return_value = SimpleNamespace(matched_count=0)
    assert not reserve_device(database, {"_id": 1, "tenantId": "B"}, "B", expiry, 1)
    assert database.users.update_one.call_count == 1


def test_integrity_verdict_is_bound_to_request_and_package():
    now = 1000000000
    result = {"requestDetails": {"requestPackageName": PACKAGE, "requestHash": "expected", "timestampMillis": str(now)},
              "appIntegrity": {"appRecognitionVerdict": "PLAY_RECOGNIZED", "packageName": PACKAGE},
              "deviceIntegrity": {"deviceRecognitionVerdict": ["MEETS_DEVICE_INTEGRITY"]}}
    assert evaluate_verdict(result, "expected", now)
    assert not evaluate_verdict(result, "another-request", now)
    assert not evaluate_verdict(result, "expected", now + 181_000)
    result["appIntegrity"]["packageName"] = "com.example.anotherapp"
    assert not evaluate_verdict(result, "expected", now)

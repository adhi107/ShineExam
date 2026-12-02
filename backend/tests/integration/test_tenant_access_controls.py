import csv
import io
from datetime import datetime
from uuid import uuid4

import pytest


def test_platform_logs_and_audit_history_use_verified_tenant_and_ist(real_system, tmp_path):
    from utils.error_diagnostics import ErrorJournal

    system = real_system
    client = system.app.test_client()
    journal = ErrorJournal(tmp_path)
    system.app.extensions["backend_error_journal"] = journal
    journal.record("api", "Synthetic platform diagnostic", status=500)
    admin = system.login("admin-a")
    root = system.login("test-root", "all")
    student = system.login()
    for endpoint in ("error-logs", "audit-logs", "diagnostics"):
        path = f"/api/super-admin/system/{endpoint}"
        assert client.get(path, headers=admin).status_code == 403
        assert client.get(path, headers=student).status_code == 403
        assert client.get(path, headers={"X-User-Role": "super_admin"}).status_code == 401
    platform = client.get("/api/super-admin/system/error-logs", headers=root)
    assert platform.status_code == 200
    assert {"private", "no-store"} <= {directive.strip() for directive in platform.headers["Cache-Control"].split(",")}
    assert any(entry["error"] == "Synthetic platform diagnostic" for entry in platform.json["logs"])
    assert system.db.audit_logs.find_one({"action": "LOGIN_SUCCESS", "userId": "test-root"})["tenantId"] == "global"

    system.db.audit_logs.insert_many([
        {"tenantId": "A", "action": "A_BEFORE_IST_DAY", "timestamp": datetime(2026, 12, 1, 18, 29)},
        {"tenantId": "A", "action": "A_OPEN", "timestamp": "2026-12-01T18:30:00"},
        {"tenantId": "A", "action": "A_LOCAL_OFFSET", "timestamp": "2026-12-02T09:10:11+05:30"},
        {"tenantId": "A", "action": "A_CREATED_AT", "timestamp": "invalid", "createdAt": "2026-12-02T09:11:12+05:30"},
        {"tenantId": "A", "action": "A_CLOSE", "timestamp": datetime(2026, 12, 2, 18, 29, 59, 999000)},
        {"tenantId": "A", "action": "A_AFTER_IST_DAY", "timestamp": "2026-12-02T18:30:00Z"},
        {"tenantId": "B", "action": "B_PRIVATE", "timestamp": "2026-12-02T01:00:00Z"},
        {"tenantId": "A", "action": "LEGACY_PLATFORM_LOGIN", "details": {"role": "super_admin"},
         "timestamp": "2026-12-02T01:00:00Z"},
        {"tenantId": "A", "action": "TENANT_MODULES_UPDATED", "userId": "superadmin",
         "timestamp": "2026-12-02T01:00:00Z"},
        {"tenantId": "A", "action": "ADMIN_UPDATED", "userId": "Super Admin",
         "timestamp": "2026-12-02T01:00:00Z"},
    ])
    period = "startDate=2026-12-02&endDate=2026-12-02"
    response = client.get(f"/api/admin/audit-logs?{period}&search=A_", headers=admin)
    assert response.status_code == 200, response.json
    assert [(row["action"], row["timestamp"]) for row in response.json["logs"]] == [
        ("A_CLOSE", "2026-12-02T23:59:59.999000+05:30"), ("A_CREATED_AT", "2026-12-02T09:11:12+05:30"),
        ("A_LOCAL_OFFSET", "2026-12-02T09:10:11+05:30"), ("A_OPEN", "2026-12-02T00:00:00+05:30"),
    ]
    assert client.get("/api/admin/audit-logs?tenantId=B", headers={**admin, "X-Tenant-Id": "A"}).status_code == 403
    assert client.get("/api/admin/audit-logs", headers=root).status_code == 403
    csv_response = client.get(f"/api/admin/audit-logs/export?{period}", headers=admin)
    exported = list(csv.DictReader(io.StringIO(csv_response.data.decode("utf-8-sig"))))
    assert not {"B_PRIVATE", "LEGACY_PLATFORM_LOGIN", "TENANT_MODULES_UPDATED", "ADMIN_UPDATED",
                "A_BEFORE_IST_DAY", "A_AFTER_IST_DAY"} & {row["Event / Action"] for row in exported}
    assert next(row["Timestamp (IST)"] for row in exported if row["Event / Action"] == "A_OPEN") == "2026-12-02 00:00:00+05:30"

    platform_audit = client.get(f"/api/super-admin/system/audit-logs?{period}", headers={**root, "X-Tenant-Id": "A"})
    assert platform_audit.status_code == 200
    assert "B_PRIVATE" in {row["action"] for row in platform_audit.json["logs"]}


def test_module_switches_apply_only_to_the_selected_organization(real_system):
    system = real_system
    client = system.app.test_client()
    admin_a, admin_b = system.login("admin-a"), system.login("admin-b", "B")
    root = system.login("test-root", "all")
    routes = {
        "enrollment": "/api/admin/enrollments/stats",
        "pyqBank": "/api/admin/question-bank",
        "currentAffairs": "/api/admin/current-affairs/articles",
        "testSeries": "/api/admin/test-series",
    }
    module_path = "/api/super-admin/tenants/A/modules"
    flags = {module: False for module in routes}
    assert client.put(module_path, headers=admin_a, json={"modules": flags}).status_code == 403
    update = client.put(module_path, headers=root, json={"modules": flags})
    assert update.status_code == 200, update.json
    assert all(update.json["modules"][module] is False for module in flags)
    assert client.get(module_path, headers=root).json["modules"]["enrollment"] is False
    for module, path in routes.items():
        denied = client.get(path, headers=admin_a)
        assert denied.status_code == 403
        assert denied.json["code"] == "MODULE_DISABLED" and denied.json["module"] == module
        assert client.get(path, headers=admin_b).status_code == 200
    branding = client.get("/api/auth/tenant-branding?tenantId=B", headers=admin_a).json["branding"]
    assert branding["tenantId"] == "A" and branding["enabledModules"]["enrollment"] is False
    assert "enabledModules" not in client.get("/api/auth/tenant-branding?tenantId=A").json["branding"]

    result = client.put(module_path, headers=root, json={"modules": {"enrollment": True}})
    assert result.status_code == 200 and result.json["modules"]["pyqBank"] is False
    assert client.get(routes["enrollment"], headers=admin_a).status_code == 200


@pytest.mark.parametrize("capture", ["screenshot_shortcut", "recording_detected"])
def test_capture_reports_follow_tenant_policy_and_retry_only_counts_once(real_system, capture):
    system = real_system
    system.db.system_settings.insert_one({"tenantId": "A", "type": "security_config",
                                         "screenshotAllowedAttempts": 2, "screenshotProtectedModules": ["exam"]})
    client = system.app.test_client()
    student = system.login()
    admin = system.login("admin-a")
    path = "/api/security/violation/block"
    def report(headers=student, **fields):
        return client.post(path, headers=headers, json={"reason": capture, "module": "exam",
                                                        "eventId": str(uuid4()), **fields})

    assert report(admin).status_code == 403
    assert report(userId="student-b").status_code == 403
    assert report(sessionId="different-session").status_code == 403
    assert report(module="results").json == {"blocked": False, "warned": False}
    for reason in ("screenshot", "screenshot_attempt", "recording"):
        warning = report(reason=reason)
        assert warning.json["warningOnly"] and not warning.json["blocked"]
    assert client.get("/api/auth/session", headers=student).status_code == 200

    event = str(uuid4())
    warning = report(eventId=event)
    assert warning.status_code == 200 and warning.json["attempt"] == 1 and not warning.json["blocked"]
    assert report(eventId=event).json == warning.json
    blocked = report()
    assert blocked.status_code == 200 and blocked.json["blocked"]
    assert system.db.security_violations.count_documents({"tenantId": "A"}) == 5
    assert system.db.users.find_one({"userId": "student-a"})["isActive"] is False
    assert system.db.users.find_one({"userId": "student-b"})["isActive"] is True
    assert client.get("/api/answerer/tests", headers=student).status_code == 401
    assert client.get("/api/auth/session", headers=admin).status_code == 200

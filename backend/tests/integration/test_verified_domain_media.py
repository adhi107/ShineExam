from pathlib import Path
from werkzeug.security import generate_password_hash


def test_verified_domain_login_media_and_device_release(real_system, monkeypatch, tmp_path):
    """End-to-end HTTP authorization using the private MongoDB process."""
    from app import create_app
    from routes import admin_videos, learning_resources
    from utils import media_access

    db = real_system.db
    monkeypatch.setenv("SHINE_REQUIRE_VERIFIED_DOMAINS", "true")
    monkeypatch.setenv("SHINE_BOOTSTRAP_DOMAIN", "a.example.org")
    monkeypatch.setenv("SHINE_BOOTSTRAP_TENANT", "A")
    monkeypatch.setenv("SHINE_TRUSTED_HTTPS_PROXY_HOPS", "0")
    db.tenant_domains.insert_one({"_id": "b.example.org", "tenantId": "B", "status": "verified"})
    db.organizations.update_one({"tenantId": "B"}, {"$set": {"primaryDomain": "b.example.org"}})
    db.organizations.update_one({"tenantId": "A"}, {
        "$set": {"securityPolicy": {"maxConcurrentDevices": 1, "allowPdfDownloads": False}},
    })
    password = "synthetic-integration-credential"
    for tenant in ("A", "B"):
        db.users.update_one({"tenantId": tenant, "role": "answerer"}, {"$set": {"password": generate_password_hash(password)}})

    documents = tmp_path / "documents"
    videos = tmp_path / "videos"
    documents.mkdir()
    videos.mkdir()
    (documents / "fixture.pdf").write_bytes(b"%PDF-1.4 sample transport fixture")
    (videos / "fixture.webm").write_bytes(b"0123456789")
    monkeypatch.setattr(media_access, "UPLOAD_ROOT", Path(tmp_path))
    monkeypatch.setattr(learning_resources, "UPLOAD_DIR", documents)
    monkeypatch.setattr(admin_videos, "get_videos_dir", lambda: str(videos))
    document_id = db.documents.insert_one({"tenantId": "A", "filename": "fixture.pdf", "originalName": "fixture.pdf"}).inserted_id
    db.document_assignments.insert_one({"tenantId": "A", "documentId": document_id, "userId": "student-a"})
    db.videos.insert_one({"tenantId": "A", "filename": "fixture.webm", "assignedTo": ["student-a"]})

    app = create_app()
    app.config.update(TESTING=True)
    origin_a = "https://a.example.org"
    origin_b = "https://b.example.org"
    a, b, second_device = app.test_client(), app.test_client(), app.test_client()

    def login(client, origin, user):
        return client.post("/api/auth/login", base_url=origin, json={"userId": user, "password": password, "role": "answerer"})

    assert a.get("/api/public/tenants/resolve?tenant=B", base_url=origin_a).json["origin"] == origin_b
    assert login(a, origin_a, "student-a").status_code == 200
    assert login(b, origin_b, "student-b").status_code == 200
    assert login(second_device, origin_a, "student-a").status_code == 409
    view = f"/api/answerer/documents/{document_id}/view"
    assert a.get(view, base_url=origin_a).status_code == 200
    original_token = a.get_cookie("shine_session", domain="a.example.org").value
    refreshed = a.post("/api/auth/session/refresh", base_url=origin_a)
    assert refreshed.status_code == 200
    assert a.get_cookie("shine_session", domain="a.example.org").value != original_token
    assert a.get(view, base_url=origin_a, headers={"Authorization": "Bearer " + original_token}).status_code == 401
    assert a.get(view, base_url=origin_a).status_code == 200
    assert a.get(view.replace("/view", "/download"), base_url=origin_a).status_code == 403
    named = view.replace("/view", "/download/Study%20Guide.pdf")
    assert a.get(named, base_url=origin_a).status_code == 403
    assert b.get(view, base_url=origin_b).status_code != 200
    assert b.get(named, base_url=origin_b).status_code != 200
    db.organizations.update_one({"tenantId": "A"}, {"$set": {"securityPolicy.allowPdfDownloads": True}})
    download = a.get(named, base_url=origin_a)
    assert download.status_code == 200 and download.headers["Content-Disposition"].startswith("attachment")
    assert download.data == (documents / "fixture.pdf").read_bytes()
    stream = "/api/answerer/classes/stream/fixture.webm"
    response = a.get(stream, base_url=origin_a, headers={"Range": "bytes=0-3"})
    assert response.status_code == 206 and response.data == b"0123"
    assert b.get(stream, base_url=origin_b).status_code == 404
    assert a.post("/api/auth/logout", base_url=origin_a).status_code == 200
    assert a.get(view, base_url=origin_a).status_code == 401
    assert login(second_device, origin_a, "student-a").status_code == 200


def test_office_document_preview_preserves_access_and_original(real_system, monkeypatch, tmp_path):
    from routes import learning_resources
    from services.parser_v2 import source_extraction
    from utils import media_access

    directory = tmp_path / "documents"
    directory.mkdir()
    original = b"office transport fixture"
    (directory / "office.docx").write_bytes(original)
    monkeypatch.setattr(learning_resources, "UPLOAD_DIR", directory)
    monkeypatch.setattr(media_access, "UPLOAD_ROOT", tmp_path)
    rendered = b"%PDF-1.4 converted preview"
    monkeypatch.setattr(source_extraction, "convert_legacy_office", lambda data, ext: rendered if data == original and ext == "docx" else b"")

    db = real_system.db
    identifier = db.documents.insert_one({"tenantId": "A", "filename": "office.docx", "originalName": "office.docx"}).inserted_id
    db.document_assignments.insert_one({"tenantId": "A", "documentId": identifier, "userId": "student-a"})
    student_path = f"/api/answerer/documents/{identifier}"
    admin_path = f"/api/admin/documents/{identifier}"
    student = real_system.login()
    admin = real_system.login("admin-a")
    other_tenant = real_system.login("student-b", "B")
    client = real_system.app.test_client()
    for path, headers in ((student_path, student), (admin_path, admin)):
        preview = client.get(path + "/view?preview=pdf", headers=headers)
        assert preview.status_code == 200 and preview.mimetype == "application/pdf"
        assert preview.data == rendered
        assert {"private", "no-store"}.issubset(preview.cache_control)
        assert client.get(path + "/download/office.docx", headers=headers).data == original
    assert client.get(student_path + "/view?preview=pdf", headers=other_tenant).status_code != 200


def test_embedded_handout_download_uses_publication_and_tenant_policy(real_system):
    db = real_system.db
    article_id = db.current_affairs.insert_one({
        "tenantId": "A", "status": "published",
        "attachments": [{"name": "Handout.pdf", "dataUrl": "data:application/pdf;base64,JVBERg=="}],
    }).inserted_id
    client = real_system.app.test_client()
    student = real_system.login()
    other_tenant = real_system.login("student-b", "B")
    url = f"/api/answerer/current-affairs/articles/{article_id}/attachments/0/download/Handout.pdf"
    response = client.get(url, headers=student)
    assert response.status_code == 200 and response.data == b"%PDF"
    assert response.headers["Content-Disposition"].startswith("attachment")
    assert client.get(url, headers=other_tenant).status_code == 404
    db.organizations.update_one({"tenantId": "A"}, {"$set": {"securityPolicy.allowPdfDownloads": False}})
    assert client.get(url, headers=student).status_code == 403
    db.organizations.update_one({"tenantId": "A"}, {"$set": {"securityPolicy.allowPdfDownloads": True}})
    db.current_affairs.update_one({"_id": article_id}, {"$set": {"status": "draft"}})
    assert client.get(url, headers=student).status_code == 404


def test_domain_onboarding_requires_super_admin_and_verification(real_system, monkeypatch):
    from app import create_app
    from routes import tenant_domains

    monkeypatch.setenv("SHINE_REQUIRE_VERIFIED_DOMAINS", "true")
    monkeypatch.setenv("SHINE_BOOTSTRAP_DOMAIN", "a.example.org")
    monkeypatch.setenv("SHINE_BOOTSTRAP_TENANT", "A")
    monkeypatch.setenv("SHINE_TRUSTED_HTTPS_PROXY_HOPS", "0")
    password = "synthetic-domain-management-credential"
    real_system.db.users.update_many({"userId": {"$in": ["test-root", "student-a"]}},
                                    {"$set": {"password": generate_password_hash(password)}})
    origin = "https://a.example.org"
    app = create_app()
    admin, student = app.test_client(), app.test_client()
    assert admin.post("/api/auth/login", base_url=origin, json={"userId": "test-root", "password": password, "role": "super_admin"}).status_code == 200
    assert student.post("/api/auth/login", base_url=origin, json={"userId": "student-a", "password": password, "role": "answerer"}).status_code == 200
    route = "/api/super-admin/tenant-domains"
    registration = {"tenantId": "B", "domain": "school.example.org"}
    assert student.post(route, base_url=origin, json=registration).status_code == 403
    registered = admin.post(route, base_url=origin, json=registration)
    assert registered.status_code == 201
    verify = f"{route}/school.example.org/verify"
    lookup = "/api/public/tenants/resolve?tenant=B"
    assert admin.get(lookup, base_url=origin).status_code == 404
    monkeypatch.setattr(tenant_domains, "verify_ownership", lambda domain, challenge: False)
    assert admin.post(verify, base_url=origin).status_code == 409
    monkeypatch.setattr(tenant_domains, "verify_ownership", lambda domain, challenge: registered.json["challenge"] == f"vsc-tenant={challenge}")
    assert admin.post(verify, base_url=origin).status_code == 200
    assert admin.get(lookup, base_url=origin).json["origin"] == "https://school.example.org"
    assert admin.post(f"{route}/school.example.org/disable", base_url=origin).status_code == 200
    assert admin.get(lookup, base_url=origin).status_code == 404

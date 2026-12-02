"""Launch a private Mongo process; never reuse an existing server or database."""
import os
import secrets
import socket
import subprocess
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from pymongo import MongoClient
from werkzeug.security import generate_password_hash

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(scope="session")
def isolated_mongo():
    binary = Path(os.getenv("SHINE_TEST_MONGOD", r"C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe"))
    if not binary.is_file():
        pytest.skip("Install MongoDB locally or set SHINE_TEST_MONGOD to its executable")
    directory = (ROOT / "build" / "integration" / ("mongo-" + uuid.uuid4().hex)).resolve()
    directory.mkdir(parents=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0)); port = sock.getsockname()[1]
    process = subprocess.Popen([str(binary), "--dbpath", str(directory), "--bind_ip", "127.0.0.1", "--port", str(port),
                                "--logpath", str(directory / "server.log")],
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    uri = f"mongodb://127.0.0.1:{port}/?directConnection=true"
    client = MongoClient(uri, serverSelectionTimeoutMS=300)
    try:
        for _ in range(120):
            if process.poll() is not None: pytest.fail("Private MongoDB process stopped; see its workspace log")
            try: client.admin.command("ping"); break
            except Exception: time.sleep(.2)
        else: pytest.fail("Private MongoDB process did not start")
        configured = Path(client.admin.command("getCmdLineOpts")["parsed"]["storage"]["dbPath"]).resolve()
        assert configured == directory and ROOT in directory.parents
        yield SimpleNamespace(uri=uri, client=client, directory=str(directory))
    finally:
        client.close()
        if process.poll() is None:
            process.terminate()
            try: process.wait(timeout=10)
            except subprocess.TimeoutExpired: process.kill(); process.wait(timeout=5)


@pytest.fixture
def real_system(isolated_mongo, monkeypatch):
    name = "shine_mobile_it_" + uuid.uuid4().hex
    db = isolated_mongo.client[name]
    secret = secrets.token_urlsafe(48)
    monkeypatch.setenv("SHINE_SESSION_SECRET", secret)
    monkeypatch.setenv("SHINE_AUTO_SEED", "false")
    monkeypatch.delenv("SHINE_BOOTSTRAP_ADMIN_PASSWORD", raising=False)
    import config.db
    monkeypatch.setattr(config.db, "_db", db)
    from app import create_app
    from utils.security import _rate_limit_store
    _rate_limit_store.clear()
    app = create_app(); app.config.update(TESTING=True)
    password = secrets.token_urlsafe(24)
    for tenant in ("A", "B"):
        db.organizations.insert_one({"tenantId": tenant, "name": "Synthetic " + tenant, "status": "active", "isActive": True})
        for role, prefix in (("answerer", "student"), ("admin", "admin")):
            db.users.insert_one({"userId": prefix + "-" + tenant.lower(), "role": role, "tenantId": tenant,
                                 "password": generate_password_hash(password), "isActive": True, "name": "Synthetic account"})
    db.users.insert_one({"userId": "test-root", "role": "super_admin", "tenantId": "global", "isActive": True,
                         "password": generate_password_hash(password)})
    def login(user="student-a", tenant="A"):
        response = app.test_client().post("/api/auth/login", json={"userId": user, "password": password, "tenantId": tenant},
                                          headers={"X-Shine-Client": "native"})
        assert response.status_code == 200, response.json
        return {"Authorization": "Bearer " + response.json["user"]["token"]}
    yield SimpleNamespace(db=db, app=app, login=login, uri=isolated_mongo.uri, name=name,
                          directory=isolated_mongo.directory, secret=secret)
    # The entire temporary process directory is disposable. No shared database is dropped.

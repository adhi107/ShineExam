import os
import sys
import time
import logging
import mimetypes
import threading

# Ensure backend root is in sys.path so modules (config, routes, etc.) resolve cleanly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Ensure unbuffered stdout on Windows/Linux so logs appear in the terminal immediately
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except Exception:
        pass

from flask import Flask, g, jsonify, request, send_file
from flask_cors import CORS
from werkzeug.utils import safe_join

from config.db import get_db
from config.settings import settings
from routes.auth_routes import auth_bp
from routes.admin_users import admin_users_bp
from routes.admin_exams import admin_exams_bp
from routes.admin_dashboard import admin_dashboard_bp
from routes.admin_results import admin_results_bp
from routes.admin_courses import admin_courses_bp
from routes.answerer import answerer_bp
from routes.exam_categories import admin_exam_categories_bp, answerer_exam_categories_bp
from routes.learning_resources import admin_documents_bp, admin_announcements_bp, answerer_resources_bp, announcement_image
from routes.admin_videos import admin_videos_bp, answerer_videos_bp, stream_video
from routes.security_routes import security_bp
from routes.admin_violations import admin_violations_bp
from routes.admin_audit import admin_audit_bp
from routes.super_admin import super_admin_bp
from routes.tenant_domains import tenant_directory_bp, tenant_domains_bp
from routes.play_integrity import play_integrity_bp
from routes.admin_security_controls import admin_security_controls_bp, public_security_bp
from routes.test_series import test_series_bp
from routes.student_test_series import student_series_bp
from routes.exam_configurations import exam_config_bp
from routes.syllabus_management import syllabus_bp
from routes.question_bank import question_bank_bp
from routes.descriptive_evaluation import descriptive_eval_bp
from routes.manual_assignments import manual_assign_bp
from routes.pyq_current_affairs import pyq_ca_bp
from routes.student_enrollment_engine import enrollment_bp
from routes.current_affairs_engine import ca_engine_bp
from utils.security import add_security_headers
from utils.authentication import install_authentication
from utils.cache import get_cached_user_status, set_cached_user_status
from utils.error_diagnostics import DiagnosticsFlask, error_journal, record_api_failure, record_exception, route_template
from utils.media_access import install_media_access
from utils.tenant_domains import install_domain_context


def create_app() -> Flask:
    # Setup standard logging
    logging.basicConfig(
        level=logging.INFO,
        format="[%(asctime)s] [%(levelname)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        stream=sys.stdout
    )
    logging.getLogger("werkzeug").setLevel(logging.WARNING)

    app = DiagnosticsFlask(__name__)
    with app.app_context():
        journal = error_journal()
        if journal is not None:
            journal.prune()
    install_domain_context(app)

    @app.before_request
    def record_request_start():
        g.request_start_time = time.perf_counter()
        # Preflight must finish before authentication and media ownership checks.
        if request.method == "OPTIONS":
            return app.make_default_options_response()
        return None

    install_authentication(app)
    install_media_access(app)

    # Allow the configured Shine Exam frontend origins.
    origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    CORS(
        app,
        resources={r"/*": {"origins": origins}},
        supports_credentials=True,
        expose_headers=[
            "Content-Disposition", "Content-Type", "Content-Length",
            "Content-Range", "Accept-Ranges", "ETag",
        ],
    )

    # Allow large video uploads (up to 2 GB)
    app.config['MAX_CONTENT_LENGTH'] = 2 * 1024 * 1024 * 1024

    @app.get("/")
    def health():
        return jsonify({"status": "ok", "service": "exam-portal-backend"})

    @app.route("/uploads/<path:filename>", methods=["GET", "HEAD"])
    @app.route("/api/uploads/<path:filename>", methods=["GET", "HEAD"])
    def serve_uploads(filename):
        # Route videos directly to high-speed partial-content streaming engine
        clean_name = filename.replace("\\", "/")
        if clean_name.startswith("videos/"):
            video_file = clean_name.split("videos/", 1)[-1]
            return stream_video(video_file)

        uploads_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
        file_path = safe_join(uploads_dir, filename)

        if not file_path or not os.path.isfile(file_path):
            return jsonify({"error": "File not found"}), 404

        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        mime, _ = mimetypes.guess_type(file_path)
        if not mime:
            mime_map = {
                "pdf": "application/pdf",
                "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "doc": "application/msword",
                "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "xls": "application/vnd.ms-excel",
                "csv": "text/csv",
                "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "ppt": "application/vnd.ms-powerpoint",
                "txt": "text/plain",
                "epub": "application/epub+zip",
                "png": "image/png",
                "jpg": "image/jpeg",
                "jpeg": "image/jpeg",
                "webp": "image/webp",
            }
            mime = mime_map.get(ext, "application/octet-stream")

        as_attachment = request.args.get("download") in ("1", "true")
        download_name = request.args.get("filename") or os.path.basename(filename)

        resp = send_file(
            file_path,
            mimetype=mime,
            as_attachment=as_attachment,
            download_name=download_name,
            conditional=True
        )
        resp.headers["Accept-Ranges"] = "bytes"
        resp.headers["Cache-Control"] = "private, no-store"
        resp.headers["Content-Security-Policy"] = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; sandbox"
        resp.headers.pop("X-Frame-Options", None)
        return resp

    # Register active Shine Exam API route groups.
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(super_admin_bp, url_prefix="/api/super-admin")
    app.register_blueprint(tenant_domains_bp, url_prefix="/api/super-admin/tenant-domains")
    app.register_blueprint(tenant_directory_bp, url_prefix="/api/public/tenants")
    app.register_blueprint(play_integrity_bp, url_prefix="/api/public/integrity")
    app.register_blueprint(admin_users_bp, url_prefix="/api/admin/users")
    app.register_blueprint(admin_exams_bp, url_prefix="/api/admin/exams")
    app.register_blueprint(admin_dashboard_bp, url_prefix="/api/admin")
    app.register_blueprint(admin_results_bp, url_prefix="/api/admin/results")
    app.register_blueprint(admin_courses_bp, url_prefix="/api/admin/courses")
    app.register_blueprint(answerer_bp, url_prefix="/api/answerer")
    app.register_blueprint(admin_exam_categories_bp, url_prefix="/api/admin/exam-categories")
    app.register_blueprint(answerer_exam_categories_bp, url_prefix="/api/answerer/exam-categories")
    app.register_blueprint(admin_documents_bp, url_prefix="/api/admin/documents")
    app.register_blueprint(admin_announcements_bp, url_prefix="/api/admin/announcements")
    app.register_blueprint(admin_videos_bp, url_prefix="/api/admin/videos")
    app.register_blueprint(answerer_videos_bp, url_prefix="/api/answerer/classes")
    app.register_blueprint(answerer_resources_bp, url_prefix="/api/answerer")

    @app.route("/answerer/announcements/<announcement_id>/image", methods=["GET"])
    @app.route("/admin/announcements/<announcement_id>/image", methods=["GET"])
    def route_announcement_image_direct(announcement_id):
        return announcement_image(announcement_id)
    app.register_blueprint(security_bp,    url_prefix="/api/security")
    app.register_blueprint(admin_violations_bp, url_prefix="/api/admin/violations")
    app.register_blueprint(admin_audit_bp,      url_prefix="/api/admin/audit-logs")
    app.register_blueprint(admin_security_controls_bp, url_prefix="/api/admin")
    app.register_blueprint(public_security_bp, url_prefix="/api/public/security")
    app.register_blueprint(test_series_bp, url_prefix="/api/admin/test-series")
    app.register_blueprint(student_series_bp, url_prefix="/api/answerer/test-series")
    app.register_blueprint(exam_config_bp, url_prefix="/api/admin/exam-config")
    app.register_blueprint(syllabus_bp, url_prefix="/api/admin/syllabus")
    app.register_blueprint(question_bank_bp, url_prefix="/api/admin/question-bank")
    app.register_blueprint(descriptive_eval_bp, url_prefix="/api/admin/evaluations")
    app.register_blueprint(manual_assign_bp, url_prefix="/api/admin/assignments")
    app.register_blueprint(pyq_ca_bp, url_prefix="/api/answerer/learning-hub")
    app.register_blueprint(enrollment_bp, url_prefix="/api/admin/enrollments")
    app.register_blueprint(enrollment_bp, url_prefix="/api/answerer/enrollments", name="answerer_enrollments")
    app.register_blueprint(ca_engine_bp, url_prefix="/api/admin/current-affairs")
    app.register_blueprint(ca_engine_bp, url_prefix="/api/answerer/current-affairs", name="answerer_current_affairs")

    # Global firewall: If a candidate account is inactive/suspended, block all requests
    @app.before_request
    def global_candidate_security_gate():
        path = request.path

        # Always allow these paths without account checks
        if (
            path.startswith("/api/admin")
            or path.startswith("/api/super-admin")
            or path.startswith("/api/public")
            or path.startswith("/api/answerer/classes/stream")
            or path.startswith("/api/admin/videos/stream")
            or path.startswith("/uploads")
            or path.startswith("/api/uploads")
            or path == "/"
            or path == "/api/auth/login"
            or path == "/api/security/violation/block"
        ):
            return None

        # CRITICAL: Never block exam submission
        if request.method == "POST" and path.startswith("/api/answerer/") and path.rstrip("/").endswith("/submit"):
            return None

        # Authentication establishes the actor; public payloads are not identities.
        current_user = getattr(g, "current_user", None)
        if not current_user or current_user.get("role") != "answerer":
            return None
        user_id = current_user.get("userId")
        if not user_id:
            return None

        user_key = str(user_id).strip()
        cached_info = get_cached_user_status(user_key)

        if cached_info is not None:
            if not cached_info.get("isActive", True):
                return jsonify({
                    "error": "Your account is suspended due to security policy violations. Contact the administrator to unblock your account.",
                    "blocked": True,
                    "statusReason": cached_info.get("statusReason", "")
                }), 403
            return None

        db = get_db()
        user = db.users.find_one(
            {"$or": [{"userId": user_key}, {"naxUnid": user_key}], "role": "answerer"},
            {"isActive": 1, "statusReason": 1}
        )
        if user:
            is_active = bool(user.get("isActive", True))
            status_reason = str(user.get("statusReason", ""))
            set_cached_user_status(user_key, {"isActive": is_active, "statusReason": status_reason}, ttl_seconds=15)
            if not is_active:
                return jsonify({
                    "error": "Your account is suspended due to security policy violations. Contact the administrator to unblock your account.",
                    "blocked": True,
                    "statusReason": status_reason
                }), 403
        else:
            set_cached_user_status(user_key, {"isActive": True, "statusReason": ""}, ttl_seconds=15)
        return None

    # Add security headers and log every API response to the terminal
    @app.after_request
    def process_response_and_log(response):
        # 1. Apply security headers
        content_security_policy = response.headers.get("Content-Security-Policy")
        response = add_security_headers(response)
        if request.path.startswith((
            "/uploads/", "/api/uploads/", "/api/admin/videos/stream/",
            "/api/answerer/classes/stream/",
        )):
            response.headers.pop("X-Frame-Options", None)
            # Let Flask-CORS apply the configured origin and credential policy,
            # including for responses returned by the video streaming engine.
            response.headers.pop("Access-Control-Allow-Origin", None)
            response.headers["Cache-Control"] = "private, no-store"
            if content_security_policy:
                response.headers["Content-Security-Policy"] = content_security_policy

        # 2. Calculate execution time
        start_time = getattr(g, "request_start_time", None)
        if start_time is not None:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            latency_str = f"{latency_ms}ms"
        else:
            latency_str = "-ms"

        # Use the route template to avoid logging user data in URLs.
        method = request.method
        status_code = response.status_code
        app.logger.info("[API] %s %s -> [%s] (%s)", method, route_template(), status_code, latency_str)
        return record_api_failure(response)


    @app.errorhandler(404)
    def not_found(_):
        return jsonify({"error": "Not found"}), 404

    @app.errorhandler(500)
    def server_error(_):
        return jsonify({"error": "Internal server error"}), 500

    # Auto-seed master database on fresh initialization if empty
    try:
        if os.getenv("SHINE_AUTO_SEED", "false").lower() == "true":
            _db = get_db()
            if _db.exams.count_documents({}) == 0:
                # Keep optional seed-module initialization out of normal startup.
                from seed import seed_db  # noqa: PLC0415
                threading.Thread(target=seed_db, kwargs={"drop": False}, daemon=True).start()
    except Exception as error:
        record_exception(error, "Database auto-seed check failed", kind="database")

    return app

app = create_app()

if __name__ == "__main__":
    # On Windows, use_reloader=False prevents WinError 10038 socket collision
    app.run(
        host="0.0.0.0", port=settings.PORT,
        debug=os.getenv("FLASK_DEBUG", "false").lower() in {"1", "true"},
        threaded=True, use_reloader=False,
    )

"""Secret-free operational diagnostics shared by Flask and MongoDB."""

import ast
import heapq
import json
import logging
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from http import HTTPStatus
from inspect import unwrap
from pathlib import Path
from threading import Lock
from time import monotonic
from uuid import uuid4

from flask import Flask, current_app, g, has_app_context, has_request_context, request
from flask.json.provider import DefaultJSONProvider
from pymongo.errors import PyMongoError
from pymongo.monitoring import CommandListener
from werkzeug.exceptions import HTTPException
from config.settings import settings


BACKEND = Path(__file__).resolve().parents[1]
MODULE = Path(__file__).resolve()
IST = timezone(timedelta(hours=5, minutes=30), "IST")
RETENTION_DAYS = 7
MAX_LOGS = 150
LOG_NAME = re.compile(r"[A-Za-z0-9_.-]+\.log\Z")
DATE_NAME = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
logger = logging.getLogger(__name__)


def _location(filename, lineno):
    path = Path(filename)
    try:
        if path == MODULE or path.suffix != ".py":
            return None
        return path.relative_to(BACKEND).as_posix(), lineno
    except ValueError:
        return None


def _caller_location():
    frame = sys._getframe(1)
    fallback = None
    while frame is not None:
        location = _location(frame.f_code.co_filename, frame.f_lineno)
        if location:
            if location[0].startswith(("routes/", "services/")):
                return location
            fallback = fallback or location
        frame = frame.f_back
    return fallback


def _exception_location(error):
    location = None
    item = error.__traceback__
    while item is not None:
        location = _location(item.tb_frame.f_code.co_filename, item.tb_lineno) or location
        item = item.tb_next
    return location


def route_template():
    return request.url_rule.rule if request.url_rule else "<unmatched route>"


def _endpoint_location():
    view = current_app.view_functions.get(request.endpoint)
    code = getattr(unwrap(view), "__code__", None) if view else None
    return _location(code.co_filename, code.co_firstlineno) if code else None


def _request_id():
    if "diagnostic_request_id" not in g:
        g.diagnostic_request_id = uuid4().hex
    return g.diagnostic_request_id


@lru_cache(maxsize=128)
def _public_error_literals(file):
    """Allow messages declared in source, without recording interpolated response data."""
    try:
        tree = ast.parse((BACKEND / file).read_text(encoding="utf-8"))
    except (OSError, SyntaxError, UnicodeError):
        return set()
    return {
        value.value
        for item in ast.walk(tree) if isinstance(item, ast.Dict)
        for key, value in zip(item.keys, item.values)
        if isinstance(key, ast.Constant) and key.value == "error"
        and isinstance(value, ast.Constant) and isinstance(value.value, str) and len(value.value) <= 240
    }


class ErrorJournal:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self._prune_lock = Lock()
        self._next_prune = 0
        self._last_prune_day = None

    @staticmethod
    def retained_days():
        latest = datetime.now(IST).date()
        return [(latest - timedelta(days=offset)).isoformat() for offset in range(RETENTION_DAYS)]

    def prune(self):
        today = datetime.now(IST).date()
        if self._last_prune_day == today and monotonic() < self._next_prune:
            return
        with self._prune_lock:
            if self._last_prune_day == today and monotonic() < self._next_prune:
                return
            self._last_prune_day = today
            self._next_prune = monotonic() + 3600
            oldest = self.retained_days()[-1]
            try:
                if not self.root.is_dir():
                    return
                for month in self.root.iterdir():
                    if month.is_symlink() or not month.is_dir() or not re.fullmatch(r"\d{4}-\d{2}", month.name):
                        continue
                    for day in month.iterdir():
                        if (day.is_symlink() or not day.is_dir() or not DATE_NAME.fullmatch(day.name)
                                or not day.name.startswith(month.name + "-") or day.name >= oldest):
                            continue
                        for file in day.iterdir():
                            if not file.is_symlink() and file.is_file() and LOG_NAME.fullmatch(file.name):
                                file.unlink(missing_ok=True)
                        if not any(day.iterdir()):
                            day.rmdir()
                    if not any(month.iterdir()):
                        month.rmdir()
            except OSError:
                logger.warning("Could not prune backend error logs")

    def record(self, kind, message, *, location=None, exception=None, status=None, operation=None, database_code=None):
        now = datetime.now(IST)
        file, line = location or ("unknown.py", None)
        event = {
            "id": uuid4().hex,
            "timestamp": now.isoformat(timespec="milliseconds"),
            "kind": kind,
            "error": message,
            "file": file,
            "line": line,
            "exception": type(exception).__name__ if exception is not None else None,
            "status": status,
            "operation": operation,
            "databaseCode": database_code,
        }
        if has_request_context():
            event.update(requestId=_request_id(), method=request.method, route=route_template())
            tenant = g.get("verified_tenant_id") or (g.get("current_user") or {}).get("tenantId")
            if isinstance(tenant, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", tenant):
                event["tenantId"] = tenant
        # Single append per record keeps worker writes independent.
        folder = self.root / now.strftime("%Y-%m") / now.date().isoformat()
        name = Path(file).stem
        if name == "__init__":
            name = file.removesuffix(".py").replace("/", ".")
        path = folder / f"{name}.log"
        self.prune()
        try:
            if folder.parent.is_symlink() or folder.is_symlink() or path.is_symlink():
                raise OSError("Invalid log location")
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            descriptor = os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT | getattr(os, "O_BINARY", 0), 0o600)
            try:
                os.write(descriptor, (json.dumps(event, ensure_ascii=True) + "\n").encode("utf-8"))
            finally:
                os.close(descriptor)
        except OSError:
            logger.error("Backend diagnostic could not be written (reference %s)", event.get("requestId", event["id"]))

    def recent(self, day):
        if day not in self.retained_days():
            return []
        self.prune()
        folder = self.root / day[:7] / day
        if folder.parent.is_symlink() or folder.is_symlink() or not folder.is_dir():
            return []

        def entries():
            for path in folder.iterdir():
                if path.is_symlink() or not path.is_file() or not LOG_NAME.fullmatch(path.name):
                    continue
                try:
                    with path.open("rb") as stream:
                        size = stream.seek(0, os.SEEK_END)
                        offset = max(0, size - MAX_LOGS * 2048)
                        stream.seek(offset)
                        if offset:
                            stream.readline()  # The tail may begin inside a record.
                        for line in stream:
                            try:
                                event = json.loads(line)
                                if isinstance(event, dict) and isinstance(event.get("timestamp"), str):
                                    yield event
                            except (ValueError, UnicodeDecodeError):
                                continue
                except FileNotFoundError:
                    continue

        return heapq.nlargest(MAX_LOGS, entries(), key=lambda event: event["timestamp"])


DEFAULT_JOURNAL = ErrorJournal(os.getenv("BACKEND_ERROR_LOG_DIR") or BACKEND / "logs")


def error_journal() -> ErrorJournal | None:
    if has_app_context():
        journal = current_app.extensions.get("backend_error_journal")
        if journal is not None:
            return journal
    return DEFAULT_JOURNAL if settings.ERROR_LOG_ENABLED else None


def _record_event(journal, kind, message, **fields):
    try:
        journal.record(kind, message, **fields)
        return True
    except Exception:
        logger.warning("Backend error journal could not record an event")
        return False


def record_exception(error, message, *, kind="exception"):
    journal = error_journal()
    if journal is not None:
        _record_event(journal, kind, message, exception=error, location=_exception_location(error) or _caller_location())


def record_security_event(message):
    journal = error_journal()
    if journal is not None:
        _record_event(journal, "security", message, location=_caller_location())


class ErrorResponseJSONProvider(DefaultJSONProvider):
    def response(self, *args, **kwargs):
        response = super().response(*args, **kwargs)
        body = args[0] if len(args) == 1 else kwargs
        if isinstance(body, dict) and ("error" in body or "message" in body):
            response.diagnostic_location = _caller_location()
            response.diagnostic_exception = sys.exc_info()[1]
        return response


class DiagnosticsFlask(Flask):
    json_provider_class = ErrorResponseJSONProvider

    def log_exception(self, exc_info):
        error = exc_info[1]
        journal = error_journal()
        if journal is not None:
            kind = "database" if isinstance(error, PyMongoError) else "exception"
            g.diagnostic_exception_logged = _record_event(
                journal, kind, "Unhandled backend exception", status=500, exception=error,
                location=_exception_location(error) or _endpoint_location(),
            )
        self.logger.error("Unhandled backend exception (reference %s)", _request_id())

    def handle_http_exception(self, error):
        g.diagnostic_http_error = error
        return super().handle_http_exception(error)


def record_api_failure(response):
    journal = error_journal()
    if journal is not None:
        try:
            journal.prune()
        except Exception:
            logger.warning("Backend error journal could not be pruned")
    status = response.status_code
    if status < 400:
        return response
    error = getattr(response, "diagnostic_exception", None) or g.get("diagnostic_http_error")
    response_location = getattr(response, "diagnostic_location", None) or _endpoint_location()
    location = (_exception_location(error) if error is not None else None) or response_location
    body = None
    if response.is_json and not response.is_streamed and (response.content_length or 0) <= 8192:
        body = response.get_json(silent=True)
    public_error = body.get("error") if isinstance(body, dict) else None
    if not (isinstance(public_error, str) and response_location and public_error in _public_error_literals(response_location[0])):
        public_error = None
    if journal is not None and not g.get("diagnostic_exception_logged"):
        try:
            message = HTTPStatus(status).phrase
        except ValueError:
            message = "HTTP error"
        kind = "database" if isinstance(error, PyMongoError) else "api"
        _record_event(journal, kind, public_error or message, location=location, exception=error, status=status)
    if status >= 500 and error is not None and not isinstance(error, HTTPException) and response.is_json:
        if isinstance(body, dict):
            for key in ("error", "message", "details"):
                if key in body:
                    body[key] = (public_error if key == "error" else None) or "Internal server error"
            for key in ("trace", "traceback"):
                body.pop(key, None)
            response.set_data(current_app.json.dumps(body) + "\n")
        elif not response.is_streamed:
            response.set_data(current_app.json.dumps({"error": "Internal server error"}) + "\n")
    response.headers.setdefault("X-Request-ID", _request_id())
    return response


class MongoErrorListener(CommandListener):
    def started(self, event):
        pass

    def succeeded(self, event):
        errors = event.reply.get("writeErrors")
        error = errors[0] if errors else event.reply.get("writeConcernError")
        if isinstance(error, dict):
            self._record(event.command_name, error)

    def failed(self, event):
        self._record(event.command_name, event.failure)

    @staticmethod
    def _record(operation, details):
        journal = error_journal()
        if journal is None:
            return
        code = details.get("code") if isinstance(details, dict) else None
        _record_event(journal, "database", "MongoDB command failed", location=_caller_location(),
                      operation=operation if re.fullmatch(r"[a-zA-Z_]+", operation) else None,
                      database_code=code if type(code) is int else None)

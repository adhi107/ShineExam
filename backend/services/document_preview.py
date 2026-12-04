"""Serve an inline PDF for authorized previews of Office attachments."""

from io import BytesIO
from pathlib import Path

from flask import jsonify, request, send_file

OFFICE_EXTENSIONS = {".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp", ".rtf"}
MAX_OFFICE_BYTES = 25 * 1024 * 1024


def office_preview(path: Path, filename: str):
    if request.args.get("preview") != "pdf" or path.suffix.lower() not in OFFICE_EXTENSIONS:
        return None
    if path.stat().st_size > MAX_OFFICE_BYTES:
        return jsonify({"error": "This Office file is too large to preview. Download the original to open it."}), 413
    from services.parser_v2.source_extraction import convert_legacy_office

    try:
        content = convert_legacy_office(path.read_bytes(), path.suffix.lower().lstrip("."))
    except (ValueError, OSError):
        return jsonify({"error": "Unable to preview this Office file. Download the original to open it."}), 422
    except RuntimeError:
        return jsonify({"error": "Office previews are unavailable. Download the original to open it."}), 503
    response = send_file(
        BytesIO(content), mimetype="application/pdf",
        download_name=f"{Path(filename).stem}.pdf",
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response

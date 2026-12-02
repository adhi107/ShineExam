"""Provide a stable session-signing key before starting the Docker backend."""

import os
import secrets
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile


def _load_or_create_key(path: Path) -> str:
    try:
        key = path.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        key = secrets.token_urlsafe(48)
        file = NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False)
        temporary_path = Path(file.name)
        try:
            with file:
                file.write(key + "\n")
            # Publish a complete key without replacing a concurrent startup's key.
            os.link(temporary_path, path)
        except FileExistsError:
            key = path.read_text(encoding="utf-8").strip()
        finally:
            temporary_path.unlink()
    if len(key) < 32:
        raise ValueError("The persisted session-signing key must contain at least 32 characters")
    return key


def configure_session_secret() -> None:
    if len(os.environ.get("SHINE_SESSION_SECRET", "")) >= 32:
        return
    key_path = os.environ.get("SHINE_SESSION_SECRET_PATH")
    if key_path:
        os.environ["SHINE_SESSION_SECRET"] = _load_or_create_key(Path(key_path))


if __name__ == "__main__":
    try:
        configure_session_secret()
    except (OSError, ValueError):
        sys.exit("Could not initialize the session-signing key. Check the configured key file and volume.")
    os.execvp(sys.argv[1], sys.argv[1:])

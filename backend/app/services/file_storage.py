from __future__ import annotations

import hashlib
from pathlib import Path
from typing import BinaryIO
from uuid import UUID, uuid4

from app.core.config import settings


class UploadTooLargeError(Exception):
    """Raised when an upload exceeds the configured size limit."""


def storage_root() -> Path:
    configured = Path(settings.storage_root)
    if not configured.is_absolute():
        configured = Path(__file__).resolve().parents[2] / configured
    root = configured.resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _safe_storage_path(storage_key: str) -> Path:
    parts = Path(storage_key).parts
    if len(parts) != 2 or any(part in {"", ".", ".."} for part in parts):
        raise ValueError("Invalid storage key")

    root = storage_root()
    target = (root / parts[0] / parts[1]).resolve()
    if root not in target.parents:
        raise ValueError("Storage key resolves outside the storage directory")
    return target


def save_upload(owner_id: UUID, source: BinaryIO) -> tuple[str, int, str]:
    """Stream an upload to private storage and return key, size, and SHA-256."""
    storage_key = f"{owner_id}/{uuid4().hex}"
    destination = _safe_storage_path(storage_key)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".uploading")
    digest = hashlib.sha256()
    total = 0

    try:
        with temporary.open("xb") as output:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > settings.max_upload_size:
                    raise UploadTooLargeError
                digest.update(chunk)
                output.write(chunk)
        temporary.replace(destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

    return storage_key, total, digest.hexdigest()


def get_storage_path(storage_key: str) -> Path:
    path = _safe_storage_path(storage_key)
    if not path.is_file():
        raise FileNotFoundError("Stored file is missing")
    return path


def remove_stored_file(storage_key: str) -> None:
    try:
        get_storage_path(storage_key).unlink(missing_ok=True)
    except (ValueError, FileNotFoundError):
        return

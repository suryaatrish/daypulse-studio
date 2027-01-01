from __future__ import annotations

import os
import sqlite3
import threading
import time
from pathlib import Path

import httpx

from app.config import DATA_DIR, settings

BLOB_API_BASE = "https://blob.vercel-storage.com"
BLOB_PATHNAME = "daypulse/first_principles.db"
_BACKUP_LOCK = threading.Lock()
_LAST_BACKUP_TS = 0.0


def _is_blob_sqlite_enabled() -> bool:
    return bool(os.environ.get("BLOB_READ_WRITE_TOKEN")) and settings.database_url.startswith("sqlite")


def _sqlite_db_path() -> Path:
    return DATA_DIR / "first_principles.db"


def restore_sqlite_from_blob_if_present() -> bool:
    """On serverless cold start, pull latest SQLite snapshot from private Vercel Blob if present."""
    if not _is_blob_sqlite_enabled():
        return False
    token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    if not token:
        return False

    target = _sqlite_db_path()
    try:
        headers = {"Authorization": f"Bearer {token}", "x-api-version": "7"}
        with httpx.Client(timeout=15.0) as client:
            list_res = client.get(
                BLOB_API_BASE,
                params={"prefix": BLOB_PATHNAME, "limit": "5"},
                headers=headers,
            )
            if list_res.status_code != 200:
                return False
            blobs = list_res.json().get("blobs") or []
            match = next((b for b in blobs if b.get("pathname") == BLOB_PATHNAME), None)
            if not match:
                return False
            dl_url = match.get("downloadUrl") or match.get("url")
            if not dl_url:
                return False
            dl_res = client.get(dl_url, headers={"Authorization": f"Bearer {token}"}, follow_redirects=True)
            if dl_res.status_code == 200 and len(dl_res.content) > 4096:
                target.parent.mkdir(parents=True, exist_ok=True)
                tmp = target.with_suffix(".restore.tmp")
                tmp.write_bytes(dl_res.content)
                tmp.replace(target)
                return True
    except Exception:
        return False
    return False


def backup_sqlite_to_blob(force: bool = False) -> bool:
    """Persist checkpointed SQLite DB snapshot back to private Vercel Blob store."""
    global _LAST_BACKUP_TS
    if not _is_blob_sqlite_enabled():
        return False
    token = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
    if not token:
        return False

    now = time.monotonic()
    if not force and (now - _LAST_BACKUP_TS) < 2.0:
        return False

    with _BACKUP_LOCK:
        target = _sqlite_db_path()
        if not target.exists():
            return False
        try:
            # Safely flush WAL journal into the main DB file before uploading
            conn = sqlite3.connect(str(target), timeout=5.0)
            try:
                conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
            finally:
                conn.close()

            data = target.read_bytes()
            if len(data) < 4096:
                return False

            headers = {
                "Authorization": f"Bearer {token}",
                "x-api-version": "7",
                "x-content-type": "application/octet-stream",
                "x-add-random-suffix": "0",
                "x-allow-overwrite": "1",
                "x-access": "private",
            }
            with httpx.Client(timeout=20.0) as client:
                put_res = client.put(
                    f"{BLOB_API_BASE}/{BLOB_PATHNAME}",
                    content=data,
                    headers=headers,
                )
                if put_res.status_code in (200, 201):
                    _LAST_BACKUP_TS = time.monotonic()
                    return True
        except Exception:
            return False
    return False

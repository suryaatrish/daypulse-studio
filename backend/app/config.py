from __future__ import annotations

import base64
import hashlib
import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
MONOREPO_DIR = BACKEND_DIR.parent
_default_data_dir = (
    "/tmp/daypulse_studio_data"
    if os.environ.get("VERCEL")
    else str(BACKEND_DIR / "data")
)
DATA_DIR = Path(os.environ.get("STUDIO_DATA_DIR", _default_data_dir)).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

IST_ZONE = ZoneInfo("Asia/Kolkata")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(MONOREPO_DIR / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "FirstPrinciples Studio"
    app_timezone: str = "Asia/Kolkata"
    database_url: str = f"sqlite:///{DATA_DIR / 'first_principles.db'}"
    gemini_api_key: str = ""
    gemini_reasoning_model: str = "gemini-2.5-pro"
    gemini_fast_model: str = "gemini-2.5-flash"
    sandbox_timeout_seconds: int = 5
    llm_timeout_seconds: int = 75


settings = Settings()


def now_ist() -> datetime:
    return datetime.now(IST_ZONE)


def today_ist_str() -> str:
    return now_ist().strftime("%Y-%m-%d")


def _local_cipher_bytes(raw: bytes) -> bytes:
    secret_seed = f"fps-local-{os.uname().nodename}-{BACKEND_DIR}".encode("utf-8")
    digest = hashlib.sha256(secret_seed).digest()
    return bytes(b ^ digest[i % len(digest)] for i, b in enumerate(raw))


def obfuscate_secret(plain: str) -> str:
    if not plain:
        return ""
    enc = _local_cipher_bytes(plain.encode("utf-8"))
    return "enc1:" + base64.urlsafe_b64encode(enc).decode("ascii")


def deobfuscate_secret(stored: str) -> str:
    if not stored:
        return ""
    if not stored.startswith("enc1:"):
        return stored
    try:
        raw = base64.urlsafe_b64decode(stored[5:].encode("ascii"))
        return _local_cipher_bytes(raw).decode("utf-8")
    except Exception:
        return ""


def mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}...{key[-4:]}"

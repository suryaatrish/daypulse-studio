from __future__ import annotations

import hmac
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import deobfuscate_secret, now_ist, settings
from app.db.database import Base, SessionLocal, engine
from app.db.models import AppSetting
from app.db.seed import seed_database
from app.services.cloud_snapshot import (
    backup_sqlite_to_blob,
    restore_sqlite_from_blob_if_present,
)
from app.routers import (
    arena,
    assessment,
    career,
    copilot,
    curriculum,
    daypulse,
    exams,
    ingest,
    portfolio,
    profile,
    tts,
    tutor_chat,
)


def _get_configured_passcode() -> str:
    env_code = (os.environ.get("STUDIO_PASSCODE") or "").strip()
    if env_code:
        return env_code
    db = SessionLocal()
    try:
        row = db.get(AppSetting, "studio_passcode")
        return deobfuscate_secret(row.value).strip() if row and row.value else ""
    except Exception:
        return ""
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    restore_sqlite_from_blob_if_present()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Personal First-Principles AI Tutor, Live IST Daily Copilot, Sandboxed Python/SQL Arena & May 2027 Career Engine",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost",
        "https://localhost",
        "capacitor://localhost",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_origin_regex=r"^https?://(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|100\.|.*\.ts\.net|.*\.vercel\.app|.*\.onrender\.com|.*\.up\.railway\.app).*$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PUBLIC_API_PATHS = {"/api/health", "/api/auth/status", "/api/auth/verify"}


@app.middleware("http")
async def passcode_and_cloud_persistence_middleware(request: Request, call_next):
    path = request.url.path
    if request.method != "OPTIONS" and path.startswith("/api/") and path not in PUBLIC_API_PATHS:
        active_code = _get_configured_passcode()
        if active_code:
            provided = (request.headers.get("x-studio-passcode") or "").strip()
            if not provided or not hmac.compare_digest(provided, active_code):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "Personal passcode required to access this workspace.", "auth_required": True},
                )

    response = await call_next(request)

    if (
        request.method in ("POST", "PUT", "PATCH", "DELETE")
        and path.startswith("/api/")
        and response.status_code < 400
        and os.environ.get("BLOB_READ_WRITE_TOKEN")
    ):
        backup_sqlite_to_blob()

    return response

app.include_router(profile.router)
app.include_router(copilot.router)
app.include_router(curriculum.router)
app.include_router(arena.router)
app.include_router(assessment.router)
app.include_router(portfolio.router)
app.include_router(exams.router)
app.include_router(career.router)
app.include_router(ingest.router)
app.include_router(tutor_chat.router)
app.include_router(tts.router)
app.include_router(daypulse.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "app": settings.app_name,
        "ist_time": now_ist().isoformat(),
    }

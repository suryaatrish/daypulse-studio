from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import now_ist, settings
from app.db.database import Base, SessionLocal, engine
from app.db.seed import seed_database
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


@asynccontextmanager
async def lifespan(_app: FastAPI):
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

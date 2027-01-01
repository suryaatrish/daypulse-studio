from __future__ import annotations

import hmac
import json
import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import DATA_DIR, deobfuscate_secret, obfuscate_secret
from app.db.database import get_db
from app.db.models import (
    AppSetting,
    ArenaProblem,
    CodeSubmission,
    ConceptEdge,
    ConceptNode,
    IngestedDocument,
    LessonArtifact,
    PortfolioProject,
    ProjectMilestone,
    QuizAndFeynmanAttempt,
    ReplanLog,
    StudyBlock,
    Track,
    UserProfile,
)
from pydantic import BaseModel, Field
from app.schemas.profile import (
    ProfileResponse,
    ProfileUpdateRequest,
    SettingsResponse,
    SettingsUpdateRequest,
)
from app.services.llm_service import resolve_api_config

router = APIRouter(prefix="/api", tags=["profile & settings"])

DEFAULT_LEARNING_PREFERENCES: dict[str, Any] = {
    "technical_skills": [
        "Python & Backend System Design",
        "Machine Learning & Anomaly Detection",
        "Analytical SQL & Data Engineering",
        "Quantum Machine Learning (QML)",
    ],
    "non_technical_skills": [
        "Executive Communication & Storytelling",
        "Personal Finance & Index Investing",
        "Negotiation & High-Stakes Interview Presence",
    ],
    "target_exams": [
        "BARC OCES / DGFS 2027",
        "GATE CS & Data Science (DA)",
        "ISRO Scientist-B / SEBI Grade A",
    ],
    "target_jobs": [
        "AI / ML Engineer",
        "Applied Scientist / Research Engineer",
        "Backend / Data Platform Engineer",
    ],
    "learning_style": "first_principles_deep",
    "preferred_modality": "video_audio_interactive",
    "daily_minutes_budget": 90,
    "custom_notes": "",
}


class LearningPreferencesPayload(BaseModel):
    technical_skills: list[str] = Field(default_factory=list)
    non_technical_skills: list[str] = Field(default_factory=list)
    target_exams: list[str] = Field(default_factory=list)
    target_jobs: list[str] = Field(default_factory=list)
    learning_style: str = "first_principles_deep"
    preferred_modality: str = "video_audio_interactive"
    daily_minutes_budget: int = Field(default=90, ge=15, le=600)
    custom_notes: str = ""


@router.get("/learning-preferences")
def get_learning_preferences(db: Session = Depends(get_db)) -> dict[str, Any]:
    row = db.get(AppSetting, "user_learning_preferences")
    if not row or not row.value:
        return DEFAULT_LEARNING_PREFERENCES
    try:
        parsed = json.loads(row.value)
        return {**DEFAULT_LEARNING_PREFERENCES, **parsed}
    except Exception:
        return DEFAULT_LEARNING_PREFERENCES


@router.put("/learning-preferences")
def update_learning_preferences(
    payload: LearningPreferencesPayload,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    data = payload.model_dump()
    _upsert_setting(db, "user_learning_preferences", json.dumps(data))
    db.commit()
    return data


class PasscodeVerifyPayload(BaseModel):
    passcode: str = Field(..., min_length=1, max_length=64)


class PasscodeUpdatePayload(BaseModel):
    current_passcode: str = ""
    new_passcode: str = ""  # Empty string clears DB passcode


def _active_passcode_info(db: Session) -> tuple[str, str]:
    env_code = (os.environ.get("STUDIO_PASSCODE") or "").strip()
    if env_code:
        return env_code, "env"
    row = db.get(AppSetting, "studio_passcode")
    if row and row.value:
        code = deobfuscate_secret(row.value).strip()
        if code:
            return code, "settings_db"
    return "", "none"


@router.get("/auth/status")
def get_auth_status(request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    active_code, source = _active_passcode_info(db)
    if not active_code:
        return {"locked": False, "unlocked": True, "source": "none"}
    provided = (request.headers.get("x-studio-passcode") or "").strip()
    ok = bool(provided) and hmac.compare_digest(provided, active_code)
    return {"locked": True, "unlocked": ok, "source": source}


@router.post("/auth/verify")
def verify_passcode(payload: PasscodeVerifyPayload, db: Session = Depends(get_db)) -> dict[str, Any]:
    active_code, _source = _active_passcode_info(db)
    if not active_code:
        return {"ok": True, "locked": False}
    if not hmac.compare_digest(payload.passcode.strip(), active_code):
        raise HTTPException(status_code=401, detail="Incorrect passcode.")
    return {"ok": True, "locked": True}


@router.put("/auth/passcode")
def update_passcode(payload: PasscodeUpdatePayload, db: Session = Depends(get_db)) -> dict[str, Any]:
    active_code, source = _active_passcode_info(db)
    if source == "env":
        raise HTTPException(
            status_code=400,
            detail="Passcode is managed via STUDIO_PASSCODE environment variable on this server.",
        )
    if active_code and not hmac.compare_digest(payload.current_passcode.strip(), active_code):
        raise HTTPException(status_code=401, detail="Current passcode does not match.")

    clean_new = payload.new_passcode.strip()
    if clean_new and len(clean_new) < 4:
        raise HTTPException(status_code=400, detail="Passcode must be at least 4 characters.")

    _upsert_setting(db, "studio_passcode", obfuscate_secret(clean_new) if clean_new else "")
    db.commit()
    return {"locked": bool(clean_new), "source": "settings_db" if clean_new else "none"}


def _serialize_profile(prof: UserProfile) -> ProfileResponse:
    return ProfileResponse(
        id=prof.id,
        name=prof.name,
        age=prof.age,
        institution=prof.institution,
        degree=prof.degree,
        home_location=prof.home_location,
        preferred_locations=json.loads(prof.preferred_locations_json or "[]"),
        thesis_title=prof.thesis_title,
        publications_summary=prof.publications_summary,
        graduation_date=prof.graduation_date,
        timezone=prof.timezone,
        weekday_hours=prof.weekday_hours,
        weekend_hours=prof.weekend_hours,
        weekday_start_time=prof.weekday_start_time,
        weekend_start_time=prof.weekend_start_time,
        target_pay_min_lpa=prof.target_pay_min_lpa,
        communication_rating=prof.communication_rating,
        target_tracks=json.loads(prof.target_tracks_json or "[]"),
        resume_text=prof.resume_text,
    )


@router.get("/profile", response_model=ProfileResponse)
def get_profile(db: Session = Depends(get_db)) -> ProfileResponse:
    prof = db.scalar(select(UserProfile).limit(1))
    if not prof:
        raise HTTPException(status_code=404, detail="Profile not initialized")
    return _serialize_profile(prof)


@router.put("/profile", response_model=ProfileResponse)
def update_profile(payload: ProfileUpdateRequest, db: Session = Depends(get_db)) -> ProfileResponse:
    prof = db.scalar(select(UserProfile).limit(1))
    if not prof:
        raise HTTPException(status_code=404, detail="Profile not initialized")

    updates = payload.model_dump(exclude_unset=True)
    if "preferred_locations" in updates and updates["preferred_locations"] is not None:
        prof.preferred_locations_json = json.dumps(updates.pop("preferred_locations"))
    if "target_tracks" in updates and updates["target_tracks"] is not None:
        prof.target_tracks_json = json.dumps(updates.pop("target_tracks"))

    for field, val in updates.items():
        if val is not None and hasattr(prof, field):
            setattr(prof, field, val)

    db.commit()
    db.refresh(prof)
    return _serialize_profile(prof)


@router.get("/settings", response_model=SettingsResponse)
def get_settings(db: Session = Depends(get_db)) -> SettingsResponse:
    cfg = resolve_api_config(db)
    return SettingsResponse(
        api_key_configured=cfg["api_key_configured"],
        api_key_masked=cfg["api_key_masked"],
        api_key_source=cfg["api_key_source"],
        reasoning_model=cfg["reasoning_model"],
        fast_model=cfg["fast_model"],
        enable_live_web_default=cfg["enable_live_web_default"],
    )


def _upsert_setting(db: Session, key: str, value: str) -> None:
    row = db.get(AppSetting, key)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=key, value=value))


@router.put("/settings", response_model=SettingsResponse)
def update_settings(payload: SettingsUpdateRequest, db: Session = Depends(get_db)) -> SettingsResponse:
    if payload.clear_api_key:
        _upsert_setting(db, "gemini_api_key", "")
    elif payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        _upsert_setting(db, "gemini_api_key", obfuscate_secret(payload.gemini_api_key.strip()))

    if payload.reasoning_model is not None and payload.reasoning_model.strip():
        _upsert_setting(db, "reasoning_model", payload.reasoning_model.strip())
    if payload.fast_model is not None and payload.fast_model.strip():
        _upsert_setting(db, "fast_model", payload.fast_model.strip())
    if payload.enable_live_web_default is not None:
        _upsert_setting(db, "enable_live_web_default", "true" if payload.enable_live_web_default else "false")

    db.commit()
    return get_settings(db)


@router.get("/settings/export-json")
def export_full_backup_json(db: Session = Depends(get_db)) -> dict[str, Any]:
    prof = db.scalar(select(UserProfile).limit(1))
    return {
        "schema_version": "1.0",
        "profile": _serialize_profile(prof).model_dump() if prof else None,
        "tracks": [
            {
                "slug": t.slug,
                "title": t.title,
                "priority_weight": t.priority_weight,
                "phase": t.phase,
                "target_completion_week": t.target_completion_week,
                "description": t.description,
            }
            for t in db.scalars(select(Track)).all()
        ],
        "concepts": [
            {
                "slug": c.slug,
                "title": c.title,
                "mastery_score": c.mastery_score,
                "status": c.status,
                "sm2_ease_factor": c.sm2_ease_factor,
                "sm2_interval_days": c.sm2_interval_days,
                "sm2_repetitions": c.sm2_repetitions,
                "next_review_date": c.next_review_date,
            }
            for c in db.scalars(select(ConceptNode)).all()
        ],
        "study_blocks_count": len(db.scalars(select(StudyBlock.id)).all()),
        "lesson_artifacts_count": len(db.scalars(select(LessonArtifact.id)).all()),
        "code_submissions_count": len(db.scalars(select(CodeSubmission.id)).all()),
        "attempts_count": len(db.scalars(select(QuizAndFeynmanAttempt.id)).all()),
        "replan_logs": [
            {
                "triggered_by": r.triggered_by,
                "summary_diff_text": r.summary_diff_text,
                "deadline_risk_level": r.deadline_risk_level,
                "created_at": r.created_at.isoformat(),
            }
            for r in db.scalars(select(ReplanLog)).all()
        ],
        "portfolio_milestones": [
            {
                "id": m.id,
                "title": m.title,
                "verification_quiz_passed": m.verification_quiz_passed,
                "status": m.status,
            }
            for m in db.scalars(select(ProjectMilestone)).all()
        ],
        "ingested_documents_count": len(db.scalars(select(IngestedDocument.id)).all()),
        "arena_problems_count": len(db.scalars(select(ArenaProblem.id)).all()),
        "edges_count": len(db.scalars(select(ConceptEdge.id)).all()),
    }


@router.post("/settings/import-json")
def import_backup_json(backup: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
    prof_data = backup.get("profile")
    prof = db.scalar(select(UserProfile).limit(1))
    if prof and isinstance(prof_data, dict):
        for field in (
            "name",
            "age",
            "institution",
            "degree",
            "home_location",
            "thesis_title",
            "publications_summary",
            "graduation_date",
            "weekday_hours",
            "weekend_hours",
            "weekday_start_time",
            "weekend_start_time",
            "target_pay_min_lpa",
            "resume_text",
        ):
            if field in prof_data and prof_data[field] is not None:
                setattr(prof, field, prof_data[field])

    updated_concepts = 0
    for c_item in backup.get("concepts", []):
        slug = c_item.get("slug")
        if not slug:
            continue
        node = db.scalar(select(ConceptNode).where(ConceptNode.slug == slug))
        if node:
            for k in (
                "mastery_score",
                "status",
                "sm2_ease_factor",
                "sm2_interval_days",
                "sm2_repetitions",
                "next_review_date",
            ):
                if k in c_item:
                    setattr(node, k, c_item[k])
            updated_concepts += 1

    db.commit()
    return {"status": "imported", "updated_concepts": updated_concepts}


@router.get("/settings/export-sqlite")
def export_sqlite_file() -> FileResponse:
    db_file: Path = DATA_DIR / "first_principles.db"
    if not db_file.exists():
        raise HTTPException(status_code=404, detail="SQLite file not found on disk.")
    return FileResponse(
        path=str(db_file),
        media_type="application/octet-stream",
        filename="first_principles_backup.db",
    )

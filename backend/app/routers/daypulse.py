from __future__ import annotations

import base64
import json
import socket
import subprocess
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import now_ist
from app.db.database import get_db
from app.services.llm_service import resolve_api_config
from app.db.models import (
    CareerOpportunity,
    ConceptNode,
    DayPulseBiometricRecord,
    DayPulseDailyLogRecord,
    DayPulseSettingRecord,
    DayPulseWorkoutRecord,
    ExamCourseJob,
    TrackedExam,
)

router = APIRouter(prefix="/api/daypulse", tags=["daypulse"])


class DayPulseSyncRequest(BaseModel):
    settings: dict[str, Any] | None = None
    dailyLogs: list[dict[str, Any]] = Field(default_factory=list)
    workoutSessions: list[dict[str, Any]] = Field(default_factory=list)
    biometrics: list[dict[str, Any]] = Field(default_factory=list)


def _merge_collection(
    db: Session,
    model_cls: type[Any],
    pk_field: str,
    incoming_items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    existing_rows = {getattr(r, pk_field): r for r in db.query(model_cls).all()}

    for item in incoming_items:
        pk_val = item.get(pk_field)
        if not pk_val or not isinstance(pk_val, str):
            continue
        inc_ts = str(item.get("updatedAt") or "")
        row = existing_rows.get(pk_val)
        if row is None:
            new_row = model_cls(
                **{
                    pk_field: pk_val,
                    "payload_json": json.dumps(item),
                    "updated_at_iso": inc_ts,
                }
            )
            db.add(new_row)
            existing_rows[pk_val] = new_row
        elif inc_ts >= (row.updated_at_iso or ""):
            row.payload_json = json.dumps(item)
            row.updated_at_iso = inc_ts

    db.commit()

    merged: list[dict[str, Any]] = []
    for row in sorted(existing_rows.values(), key=lambda r: getattr(r, pk_field)):
        try:
            merged.append(json.loads(row.payload_json))
        except Exception:
            continue
    return merged


@router.post("/sync")
def sync_daypulse_state(
    payload: DayPulseSyncRequest, db: Session = Depends(get_db)
) -> dict[str, Any]:
    merged_settings: dict[str, Any] | None = None
    setting_row = db.query(DayPulseSettingRecord).filter_by(key="profile").first()

    if payload.settings and isinstance(payload.settings, dict):
        inc_ts = str(payload.settings.get("updatedAt") or "")
        if setting_row is None:
            setting_row = DayPulseSettingRecord(
                key="profile",
                payload_json=json.dumps(payload.settings),
                updated_at_iso=inc_ts,
            )
            db.add(setting_row)
            db.commit()
        elif inc_ts >= (setting_row.updated_at_iso or ""):
            setting_row.payload_json = json.dumps(payload.settings)
            setting_row.updated_at_iso = inc_ts
            db.commit()

    if setting_row is not None:
        try:
            merged_settings = json.loads(setting_row.payload_json)
        except Exception:
            merged_settings = None

    merged_logs = _merge_collection(db, DayPulseDailyLogRecord, "date", payload.dailyLogs)
    merged_workouts = _merge_collection(db, DayPulseWorkoutRecord, "date", payload.workoutSessions)
    merged_biometrics = _merge_collection(db, DayPulseBiometricRecord, "date", payload.biometrics)

    return {
        "syncedAt": now_ist().isoformat(),
        "settings": merged_settings,
        "dailyLogs": merged_logs,
        "workoutSessions": merged_workouts,
        "biometrics": merged_biometrics,
    }


def _detect_lan_ip() -> str | None:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.5)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        sock.close()
        return ip
    except Exception:
        return None


def _detect_tailscale_host() -> str | None:
    try:
        out = subprocess.check_output(
            ["tailscale", "status", "--json"],
            stderr=subprocess.DEVNULL,
            timeout=1.0,
            text=True,
        )
        data = json.loads(out)
        dns = (data.get("Self") or {}).get("DNSName") or ""
        dns = dns.rstrip(".")
        return dns or None
    except Exception:
        return None


@router.get("/network-info")
def get_network_info() -> dict[str, Any]:
    lan_ip = _detect_lan_ip()
    ts_host = _detect_tailscale_host()
    return {
        "localUrl": "http://localhost:3000",
        "lanUrl": f"http://{lan_ip}:3000" if lan_ip else None,
        "tailscaleUrl": f"https://{ts_host}" if ts_host else None,
        "istTime": now_ist().isoformat(),
    }


@router.get("/alerts")
def get_studio_alerts(db: Session = Depends(get_db)) -> dict[str, Any]:
    today_iso = now_ist().strftime("%Y-%m-%d")
    alerts: list[dict[str, Any]] = []

    # 0. Autonomous Exam Course Generation Jobs (processing & newly completed courses)
    course_jobs = (
        db.query(ExamCourseJob)
        .order_by(ExamCourseJob.updated_at.desc())
        .limit(8)
        .all()
    )
    for cj in course_jobs:
        if cj.status == "completed":
            first_cids = json.loads(cj.created_concept_ids_json or "[]")
            target_href = f"/learn/{first_cids[0]}" if first_cids else "/roadmap"
            alerts.append(
                {
                    "id": f"course-ready-{cj.id}",
                    "category": "course",
                    "title": f"Course Ready: {cj.exam_name}",
                    "detail": f"{cj.completed_concepts} full Video/Audio/Text lessons + Roadmap DAG ready to study",
                    "href": target_href,
                    "urgency": "high",
                    "updatedAt": cj.updated_at.isoformat() if cj.updated_at else "",
                }
            )
        elif cj.status not in ("failed",):
            alerts.append(
                {
                    "id": f"course-building-{cj.id}-{cj.status}",
                    "category": "course",
                    "title": f"Building Course ({cj.progress_pct}%): {cj.exam_name}",
                    "detail": cj.current_stage_message,
                    "href": "/exams",
                    "urgency": "high",
                    "updatedAt": cj.updated_at.isoformat() if cj.updated_at else "",
                }
            )

    # 1. Career Opportunities / Jobs & Active Applications
    opps = (
        db.query(CareerOpportunity)
        .order_by(CareerOpportunity.updated_at.desc())
        .limit(20)
        .all()
    )
    for o in opps:
        status = (o.status or "watchlist").lower()
        if status in ("rejected", "closed"):
            continue
        is_app = status in ("applied", "interviewing", "referral_requested")
        alerts.append(
            {
                "id": f"job-{o.id}-{status}",
                "category": "application" if is_app else "job",
                "title": f"{o.company} — {o.role_title}",
                "detail": " · ".join(
                    p
                    for p in [
                        o.tier,
                        o.pay_range or None,
                        f"Status: {o.status}",
                        f"Window: {o.target_apply_window}" if o.target_apply_window else None,
                    ]
                    if p
                ),
                "href": "/career",
                "urgency": "high" if is_app or o.tier == "Tier A" else "normal",
                "updatedAt": o.updated_at.isoformat() if o.updated_at else "",
            }
        )

    # 2. Tracked Exams & Application Deadlines
    exams = (
        db.query(TrackedExam)
        .order_by(TrackedExam.updated_at.desc())
        .limit(20)
        .all()
    )
    for ex in exams:
        status = (ex.decision_status or "watchlist").lower()
        if status == "skipped":
            continue
        alerts.append(
            {
                "id": f"exam-{ex.id}-{status}",
                "category": "exam",
                "title": ex.exam_name,
                "detail": " · ".join(
                    p
                    for p in [
                        ex.conducting_body or None,
                        f"Deadline: {ex.application_deadline}" if ex.application_deadline else None,
                        f"Exam: {ex.exam_date}" if ex.exam_date else None,
                    ]
                    if p
                ),
                "href": "/exams",
                "urgency": "high" if ex.application_deadline or status in ("registered", "target") else "normal",
                "updatedAt": ex.updated_at.isoformat() if ex.updated_at else "",
            }
        )

    # 3. Due SM-2 Spaced Reviews today
    due_reviews = (
        db.query(ConceptNode)
        .filter(ConceptNode.next_review_date != None, ConceptNode.next_review_date <= today_iso)  # noqa: E711
        .limit(5)
        .all()
    )
    for c in due_reviews:
        alerts.append(
            {
                "id": f"review-{c.id}-{today_iso}",
                "category": "review",
                "title": f"Spaced Review Due: {c.title}",
                "detail": f"Mastery {round(c.mastery_score)}% · Review due {c.next_review_date}",
                "href": f"/learn/{c.id}",
                "urgency": "normal",
                "updatedAt": today_iso,
            }
        )

    return {
        "generatedAt": now_ist().isoformat(),
        "alerts": alerts,
    }


class MealPhotoRequest(BaseModel):
    imageBase64: str = Field(..., min_length=50)
    mimeType: str = Field(default="image/jpeg")
    mealSlot: str = Field(default="lunch")


class MealPhotoParsedLLM(BaseModel):
    description: str = Field(..., min_length=5)
    items: list[str] = Field(default_factory=list)
    rotis: float = Field(default=0, ge=0, le=12)
    riceKatori: float = Field(default=0, ge=0, le=8)
    dalKatori: float = Field(default=0, ge=0, le=8)
    sabziKatori: float = Field(default=0, ge=0, le=6)
    saladFirst: bool = False
    skippedFried: bool = True
    skippedSweet: bool = True
    estKcal: int = Field(default=450, ge=30, le=3000)
    estProteinG: int = Field(default=16, ge=0, le=180)


@router.post("/analyze-meal-photo")
def analyze_meal_photo(
    payload: MealPhotoRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cfg = resolve_api_config(db)
    if not cfg["api_key_configured"]:
        raise HTTPException(
            status_code=400,
            detail="Add your GEMINI_API_KEY in Settings to analyze plate photos with Gemini Vision (voice & text Smart Fill work offline anytime).",
        )

    raw_b64 = payload.imageBase64.split(",")[-1].strip()
    try:
        img_bytes = base64.b64decode(raw_b64)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image: {exc}")

    client = genai.Client(api_key=cfg["api_key"])
    prompt = (
        f"You are an Indian hostel/home meal nutrition estimator analyzing a {payload.mealSlot} plate photo. "
        "Identify all visible food items (rotis/parathas, rice katoris, dal/chana/rajma katoris, sabzi/paneer/curd, salad, fried items, sweets). "
        "Estimate realistic portions in 0.5 increments (rotis, riceKatori, dalKatori, sabziKatori), "
        "set saladFirst=true if raw salad/cucumber/onion/fruit is visibly present, "
        "skippedFried=false if deep-fried items (bhature, samosa, pakoda, fryums, vada) are visible, "
        "skippedSweet=false if dessert/sweet (gulab jamun, jalebi, kheer, halwa) is visible, "
        "and provide realistic approximate estKcal & estProteinG plus a concise 1-sentence description."
    )
    try:
        resp = client.models.generate_content(
            model=cfg["fast_model"],
            contents=[
                types.Part.from_bytes(data=img_bytes, mime_type=payload.mimeType or "image/jpeg"),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=MealPhotoParsedLLM,
                temperature=0.2,
            ),
        )
        parsed = MealPhotoParsedLLM.model_validate_json((resp.text or "").strip())
        return {**parsed.model_dump(), "source": cfg["fast_model"]}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini Vision analysis failed: {exc}")

from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class DailyCheckInRequest(BaseModel):
    available_hours: float = Field(ge=0.25, le=16.0)
    energy_level: Literal["Low", "Medium", "High"] = "Medium"
    notes: str = ""


class BlockActionRequest(BaseModel):
    action: Literal["start", "complete_early", "extend_20m", "stuck", "short_on_time", "skip"]
    actual_minutes: int | None = None
    notes: str = ""


class StudyBlockOut(BaseModel):
    id: int
    scheduled_date: str
    start_time: str
    end_time: str
    duration_minutes: int
    block_type: str
    concept_id: int | None
    concept_slug: str | None = None
    title: str
    action_payload: dict
    status: str
    actual_minutes_spent: int
    energy_tag: str
    temporal_state: Literal["active_now", "upcoming", "overdue", "done"] = "upcoming"


class ReadinessGauges(BaseModel):
    fresher_interviews_pct: float
    thesis_defense_pct: float
    exam_readiness_pct: float
    overall_critical_path_pct: float
    days_until_deadline: int
    remaining_available_hours: float
    remaining_required_critical_hours: float
    deadline_risk_level: Literal["on_track", "caution", "at_risk"]


class ReplanLogOut(BaseModel):
    id: int
    triggered_by: str
    summary_diff_text: str
    changes: list[dict]
    deadline_risk_level: str
    created_at: str

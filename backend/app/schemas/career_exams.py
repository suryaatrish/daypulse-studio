from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class JDGapAnalysisRequest(BaseModel):
    role_title: str = "AI / ML Engineer (Fresher)"
    company: str = ""
    jd_text: str
    resume_text_override: str | None = None


class RankedSkillGap(BaseModel):
    skill_name: str
    importance: Literal["critical", "high", "nice_to_have"]
    current_mastery_pct: float
    estimated_hours_to_close: float
    mapped_track_slug: str
    recommended_action: str


class ATSBulletRewrite(BaseModel):
    original_area: str
    rewritten_bullet: str
    why_it_passes_ats: str


class JDGapAnalysisResponse(BaseModel):
    match_score_pct: float
    achievability_tier: Literal["Strong Match Now", "Achievable in 3–6 Weeks", "Stretch — Needs Core Rebuild"]
    matched_strengths: list[str]
    ranked_skill_gaps: list[RankedSkillGap]
    ats_bullet_rewrites: list[ATSBulletRewrite]
    ingested_doc_id: int | None = None


class PushSkillsToPlanRequest(BaseModel):
    role_title: str
    skill_names: list[str]


class MilestoneVerifyRequest(BaseModel):
    milestone_id: int
    repo_url: str = ""
    checklist_state: dict[str, bool] = Field(default_factory=dict)
    code_explanation: str


class ExamSyllabusFetchRequest(BaseModel):
    exam_name: str
    raw_syllabus_text: str = ""
    use_live_web: bool = True


class ExamMockGenerateRequest(BaseModel):
    exam_name: str
    topic: str
    num_questions: int = Field(default=5, ge=3, le=15)


class ExamMockSubmitRequest(BaseModel):
    exam_name: str
    topic: str
    questions: list[dict]
    selected_indices: list[int]
    time_taken_seconds: int = 0

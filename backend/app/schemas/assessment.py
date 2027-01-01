from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class AssessmentSubmitRequest(BaseModel):
    concept_id: int
    study_block_id: int | None = None
    actual_minutes: int | None = None
    stuck_events_count: int = 0
    mcq_selected_indices: list[int] = Field(default_factory=list)
    derivation_answer: str = ""
    feynman_explanation: str = ""
    code_pass_rate_pct: float | None = None


class FeynmanGradeOutput(BaseModel):
    score_pct: float = Field(ge=0.0, le=100.0)
    strengths: list[str]
    missing_or_imprecise_points: list[str]
    model_first_principles_answer: str


class VivaTurnRequest(BaseModel):
    mode: Literal["thesis_qml", "sces_2027_paper", "ml_system_design"] = "thesis_qml"
    focus_topic: str = "Ancilla-Reset QRC vs VQC & QSVM for Anomaly Detection"
    question_asked: str = ""
    candidate_answer: str = ""
    document_id: int | None = None


class VivaTurnResponse(BaseModel):
    next_examiner_question: str
    answer_score_pct: float | None = None
    rigor_critique: str = ""
    math_or_code_gap: str = ""
    ideal_defense_bullet: str = ""

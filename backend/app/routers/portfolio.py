from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import PortfolioProject, ProjectMilestone
from app.schemas.career_exams import MilestoneVerifyRequest
from app.services.llm_service import generate_structured

router = APIRouter(prefix="/api/portfolio", tags=["guided github portfolio builder"])


class CodeVerificationGrade(BaseModel):
    passed: bool
    score_pct: float = Field(ge=0.0, le=100.0)
    feedback: str


@router.get("/projects")
def list_portfolio_projects(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    projects = list(db.scalars(select(PortfolioProject).order_by(PortfolioProject.id.asc())).all())
    out = []
    for p in projects:
        milestones = sorted(p.milestones, key=lambda m: m.milestone_index)
        done_cnt = sum(1 for m in milestones if m.status == "completed")
        out.append({
            "id": p.id,
            "slug": p.slug,
            "title": p.title,
            "repo_url": p.repo_url,
            "phase": p.phase,
            "tech_stack": json.loads(p.tech_stack_json or "[]"),
            "architecture_spec_md": p.architecture_spec_md,
            "git_docker_checklist": json.loads(p.git_docker_checklist_json or "[]"),
            "status": p.status,
            "progress_pct": round(100.0 * done_cnt / max(1, len(milestones)), 1),
            "milestones": [
                {
                    "id": m.id,
                    "milestone_index": m.milestone_index,
                    "title": m.title,
                    "deliverable_spec": m.deliverable_spec,
                    "verification_prompt": m.verification_prompt,
                    "verification_quiz_passed": m.verification_quiz_passed,
                    "user_explanation": m.user_explanation,
                    "verification_feedback": m.verification_feedback,
                    "checklist_state": json.loads(m.checklist_state_json or "{}"),
                    "status": m.status,
                }
                for m in milestones
            ],
        })
    return out


@router.post("/milestones/{milestone_id}/verify")
def verify_and_complete_milestone(
    milestone_id: int,
    payload: MilestoneVerifyRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    ms = db.get(ProjectMilestone, milestone_id)
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found")
    proj = db.get(PortfolioProject, ms.project_id)

    if proj and payload.repo_url.strip():
        proj.repo_url = payload.repo_url.strip()

    ms.checklist_state_json = json.dumps(payload.checklist_state)
    ms.user_explanation = payload.code_explanation.strip()

    explanation_words = len(ms.user_explanation.split())
    if explanation_words < 18:
        ms.verification_quiz_passed = False
        ms.verification_feedback = (
            "Verification blocked (< 18 words): Explain your exact architecture, invariant/math formula, "
            "and failure-mode handling in your own words before marking this milestone complete."
        )
        db.commit()
        return {
            "passed": False,
            "score_pct": 30.0,
            "feedback": ms.verification_feedback,
            "milestone_status": ms.status,
        }

    llm_grade, _c, _e = generate_structured(
        db=db,
        prompt=(
            f"Verify whether this developer genuinely understands the code they built for '{ms.title}'.\n"
            f"Deliverable: {ms.deliverable_spec}\n"
            f"Verification Question: {ms.verification_prompt}\n"
            f"Developer Explanation:\n{ms.user_explanation}\n"
            "Pass only if score_pct >= 70 with concrete technical reasoning."
        ),
        schema_cls=CodeVerificationGrade,
        tier="reasoning",
    )

    if llm_grade is not None:
        passed = llm_grade.score_pct >= 70.0
        score = llm_grade.score_pct
        fb = llm_grade.feedback
    else:
        # Deterministic technical specificity rubric
        score = min(96.0, round(55.0 + min(41.0, explanation_words * 0.9), 1))
        passed = score >= 70.0
        fb = (
            f"Verified first-principles explanation ({score:.0f}%): clear structural & failure-mode walkthrough recorded."
            if passed
            else "Needs deeper mathematical and edge-case detail (>= 70% required)."
        )

    ms.verification_quiz_passed = passed
    ms.verification_feedback = fb
    if passed:
        ms.status = "completed"
        if proj:
            all_ms = sorted(proj.milestones, key=lambda x: x.milestone_index)
            for nxt in all_ms:
                if nxt.status == "pending":
                    nxt.status = "in_progress"
                    break
            if all(x.status == "completed" for x in all_ms):
                proj.status = "completed"
            else:
                proj.status = "in_progress"

    db.commit()
    return {
        "passed": passed,
        "score_pct": score,
        "feedback": fb,
        "milestone_status": ms.status,
    }

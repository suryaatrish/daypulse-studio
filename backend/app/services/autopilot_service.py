from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import now_ist
from app.db.models import (
    ArenaProblem,
    CodeSubmission,
    ConceptNode,
    ProjectMilestone,
    QuizAndFeynmanAttempt,
    Track,
)


def build_guided_mission_queue(db: Session) -> dict[str, Any]:
    """
    Build a concrete, zero-guesswork 5-step Guided Mission Playlist for RIGHT NOW
    derived dynamically from live SQLite mastery, solved Arena problems, mock attempts,
    and active Portfolio milestones.
    """
    today_date = now_ist().date()

    # Track what was solved / attempted today & overall
    all_subs = list(db.scalars(select(CodeSubmission).order_by(desc(CodeSubmission.id))).all())
    solved_prob_ids: set[int] = {
        s.problem_id
        for s in all_subs
        if s.problem_id is not None and s.total_tests > 0 and s.passed_tests == s.total_tests
    }
    solved_today_ids: set[int] = {
        s.problem_id
        for s in all_subs
        if s.problem_id is not None
        and s.total_tests > 0
        and s.passed_tests == s.total_tests
        and s.created_at.date() == today_date
    }

    attempts = list(
        db.scalars(select(QuizAndFeynmanAttempt).order_by(desc(QuizAndFeynmanAttempt.id))).all()
    )
    attempted_concepts_today: set[int] = {
        a.concept_id
        for a in attempts
        if a.concept_id is not None and a.created_at.date() == today_date
    }
    mocked_concepts_today: set[int] = {
        a.concept_id
        for a in attempts
        if a.concept_id is not None
        and a.attempt_type == "adaptive_mock"
        and a.created_at.date() == today_date
    }

    # Fetch concepts ordered by critical path -> phase -> track priority -> lowest mastery
    rows = db.execute(
        select(ConceptNode, Track)
        .join(Track, ConceptNode.track_id == Track.id)
        .order_by(
            ConceptNode.is_critical_path.desc(),
            Track.phase.asc(),
            Track.priority_weight.desc(),
            ConceptNode.mastery_score.asc(),
            ConceptNode.id.asc(),
        )
    ).all()

    available_concepts = [
        (c, t) for c, t in rows if c.status in {"needs_remediation", "available", "in_progress"} and c.mastery_score < 85.0
    ]

    # Pick exact Concept #1 (highest priority rebuild or remediation)
    remediation_first = [(c, t) for c, t in available_concepts if c.status == "needs_remediation"]
    primary_concept, primary_track = (
        remediation_first[0] if remediation_first else (available_concepts[0] if available_concepts else rows[0])
    )

    # Pick exact Unsolved Python/DSA Problem (prefer curated DSA 1..15 first, then MBPP/HumanEval)
    py_probs = list(
        db.scalars(
            select(ArenaProblem)
            .where(ArenaProblem.language == "python")
            .order_by(ArenaProblem.id.asc())
            .limit(40)
        ).all()
    )
    next_py = next((p for p in py_probs if p.id not in solved_prob_ids), py_probs[0] if py_probs else None)
    py_done_today = bool(solved_today_ids & {p.id for p in py_probs})

    # Pick exact Unsolved SQL Problem (curated SQL 16..24)
    sql_probs = list(
        db.scalars(
            select(ArenaProblem)
            .where(ArenaProblem.language == "sql")
            .order_by(ArenaProblem.id.asc())
        ).all()
    )
    next_sql = next((p for p in sql_probs if p.id not in solved_prob_ids), sql_probs[0] if sql_probs else None)
    sql_done_today = bool(solved_today_ids & {p.id for p in sql_probs})

    # Pick exact Partial-Familiarity Concept (35-65% mastery) for Adaptive Escalating Mock Revision
    partial_pool = [
        (c, t) for c, t in rows if 35.0 <= c.mastery_score < 85.0
    ]
    mock_concept = partial_pool[0][0] if partial_pool else primary_concept

    # Pick active Portfolio Milestone
    active_ms = db.scalar(
        select(ProjectMilestone)
        .where(ProjectMilestone.status != "completed")
        .order_by(ProjectMilestone.project_id.asc(), ProjectMilestone.milestone_index.asc())
        .limit(1)
    )

    steps: list[dict[str, Any]] = []

    # STEP 1: Focused First-Principles Concept Lesson + Active Check
    s1_done = primary_concept.id in attempted_concepts_today or primary_concept.mastery_score >= 65.0
    steps.append({
        "step_number": 1,
        "step_kind": "learn_concept",
        "badge": "LEARN & DERIVE",
        "title": f"Master First-Principles: {primary_concept.title}",
        "why_now": (
            f"Currently at {round(primary_concept.mastery_score)}% ({primary_concept.status.replace('_', ' ')}) in Phase {primary_track.phase}. "
            "Read Intuition + Math Derivation, run the Scratch Sandbox, and submit the 3-question check to unlock downstream concepts."
        ),
        "estimated_minutes": 30,
        "completed": s1_done,
        "cta_label": "Open Exact Lesson Now",
        "href": f"/learn/{primary_concept.id}",
        "concept_id": primary_concept.id,
    })

    # STEP 2: Exact Python / DSA Coding Problem
    if next_py:
        steps.append({
            "step_number": 2,
            "step_kind": "solve_python",
            "badge": "CODE PYTHON / DSA",
            "title": f"Solve Unassisted: {next_py.title}",
            "why_now": (
                f"DSA baseline is 0% (blocking Gate 1 Tier A interviews). Solve this {next_py.difficulty.upper()} problem "
                "with autocomplete OFF until all unit tests pass."
            ),
            "estimated_minutes": next_py.time_limit_minutes,
            "completed": py_done_today,
            "cta_label": f"Solve Problem #{next_py.id} Now",
            "href": f"/arena?problemId={next_py.id}",
            "problem_id": next_py.id,
        })

    # STEP 3: Exact SQL Fraud / Analytics Problem
    if next_sql:
        steps.append({
            "step_number": 3,
            "step_kind": "solve_sql",
            "badge": "SQL DRILL",
            "title": f"Solve SQL Query: {next_sql.title}",
            "why_now": (
                f"SQL is a top Gate 1 requirement across Data/ML/Fraud roles. Complete this {next_sql.difficulty.upper()} SQLite drill "
                "and inspect the exact result table diff."
            ),
            "estimated_minutes": next_sql.time_limit_minutes,
            "completed": sql_done_today,
            "cta_label": f"Open SQL Problem #{next_sql.id}",
            "href": f"/arena?problemId={next_sql.id}",
            "problem_id": next_sql.id,
        })

    # STEP 4: Adaptive Escalating Mock on Partial-Familiarity Concept
    s4_done = mock_concept.id in mocked_concepts_today
    steps.append({
        "step_number": 4,
        "step_kind": "adaptive_mock",
        "badge": "ESCALATING REVISION MOCK",
        "title": f"Non-Repeating Adaptive Mock: {mock_concept.title}",
        "why_now": (
            f"You have partial familiarity ({round(mock_concept.mastery_score)}%) here — take a fresh non-repeating Tier mock "
            "to lock in depth and escalate to the next difficulty tier."
        ),
        "estimated_minutes": 15,
        "completed": s4_done,
        "cta_label": "Launch Fresh Adaptive Mock",
        "href": f"/learn/{mock_concept.id}?tab=adaptive_mock",
        "concept_id": mock_concept.id,
    })

    # STEP 5: Guided Portfolio Milestone Push
    if active_ms:
        steps.append({
            "step_number": 5,
            "step_kind": "portfolio_milestone",
            "badge": "GITHUB PORTFOLIO",
            "title": f"Advance Milestone {active_ms.milestone_index}: {active_ms.title}",
            "why_now": (
                "Verifying Project 1 Milestones 1–5 eliminates the 'no internship' gap and unlocks Gate 1 off-campus referrals."
            ),
            "estimated_minutes": 30,
            "completed": active_ms.status == "completed",
            "cta_label": "Open Milestone Checklist",
            "href": "/portfolio",
        })

    current_step = next((s for s in steps if not s["completed"]), steps[-1] if steps else None)
    completed_count = sum(1 for s in steps if s["completed"])

    return {
        "completed_steps": completed_count,
        "total_steps": len(steps),
        "current_step": current_step,
        "mission_steps": steps,
    }

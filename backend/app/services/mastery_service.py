from __future__ import annotations

from datetime import timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.config import now_ist
from app.db.models import ConceptNode
from app.services.dag_service import recompute_unlock_statuses


def compute_composite_mastery(
    quiz_score: float | None = None,
    code_pass_rate: float | None = None,
    feynman_score: float | None = None,
) -> float:
    """
    Deterministic weighted mastery score:
    mastery = 0.35 * quiz + 0.35 * code + 0.30 * feynman
    with exact weight renormalization when one or two components don't apply in a session.
    """
    components: list[tuple[float, float]] = []
    if quiz_score is not None:
        components.append((0.35, max(0.0, min(100.0, float(quiz_score)))))
    if code_pass_rate is not None:
        components.append((0.35, max(0.0, min(100.0, float(code_pass_rate)))))
    if feynman_score is not None:
        components.append((0.30, max(0.0, min(100.0, float(feynman_score)))))

    if not components:
        return 0.0

    total_w = sum(w for w, _s in components)
    weighted_sum = sum(w * s for w, s in components)
    return round(weighted_sum / total_w, 2)


def mastery_to_status(score: float) -> str:
    if score < 65.0:
        return "needs_remediation"
    if score < 85.0:
        return "in_progress"
    return "mastered"


def mastery_to_sm2_quality(score: float) -> int:
    """Map 0-100 mastery to SM-2 quality q in 0..5 aligned with <65% remediation threshold."""
    if score < 20.0:
        return 0
    if score < 40.0:
        return 1
    if score < 65.0:
        return 2
    if score < 75.0:
        return 3
    if score < 90.0:
        return 4
    return 5


def compute_sm2_update(
    mastery_score: float,
    prev_ef: float,
    prev_interval: int,
    prev_reps: int,
) -> tuple[float, int, int, int]:
    """
    Standard SM-2 Spaced Repetition update:
    Returns (new_ease_factor, new_interval_days, new_repetitions, quality_q).
    """
    q = mastery_to_sm2_quality(mastery_score)
    if q < 3:
        new_reps = 0
        new_interval = 1
        new_ef = max(1.3, round(prev_ef - 0.15, 3))
    else:
        new_reps = prev_reps + 1
        if new_reps == 1:
            new_interval = 1
        elif new_reps == 2:
            new_interval = 6
        else:
            new_interval = max(1, int(round(prev_interval * prev_ef)))
        delta_ef = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)
        new_ef = max(1.3, round(prev_ef + delta_ef, 3))

    return new_ef, new_interval, new_reps, q


def update_concept_mastery_and_sm2(
    db: Session,
    concept_id: int,
    quiz_score: float | None = None,
    code_pass_rate: float | None = None,
    feynman_score: float | None = None,
) -> dict[str, Any]:
    node = db.get(ConceptNode, concept_id)
    if not node:
        raise ValueError(f"Concept {concept_id} not found.")

    old_score = node.mastery_score
    old_status = node.status

    session_mastery = compute_composite_mastery(
        quiz_score=quiz_score,
        code_pass_rate=code_pass_rate,
        feynman_score=feynman_score,
    )

    new_status = mastery_to_status(session_mastery)
    new_ef, new_interval, new_reps, q = compute_sm2_update(
        mastery_score=session_mastery,
        prev_ef=node.sm2_ease_factor,
        prev_interval=node.sm2_interval_days,
        prev_reps=node.sm2_repetitions,
    )

    next_rev_dt = (now_ist().date() + timedelta(days=new_interval)).strftime("%Y-%m-%d")

    node.mastery_score = session_mastery
    node.status = new_status
    node.sm2_ease_factor = new_ef
    node.sm2_interval_days = new_interval
    node.sm2_repetitions = new_reps
    node.next_review_date = next_rev_dt
    db.flush()

    unlock_changes = recompute_unlock_statuses(db)
    db.flush()

    return {
        "concept_id": node.id,
        "concept_title": node.title,
        "previous_mastery": old_score,
        "new_mastery": node.mastery_score,
        "previous_status": old_status,
        "new_status": node.status,
        "sm2_quality": q,
        "sm2_ease_factor": node.sm2_ease_factor,
        "sm2_interval_days": node.sm2_interval_days,
        "sm2_repetitions": node.sm2_repetitions,
        "next_review_date": node.next_review_date,
        "unlock_changes": unlock_changes,
    }

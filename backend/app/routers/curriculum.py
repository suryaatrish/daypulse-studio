from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import (
    ArenaProblem,
    ConceptEdge,
    ConceptNode,
    QuizAndFeynmanAttempt,
    ReplanLog,
    Track,
)
from app.services.dag_service import (
    add_edge_safe,
    build_mermaid_dag,
    get_dependents,
    get_prerequisites,
)
from app.services.lesson_service import get_or_generate_lesson
from app.services.replanner_service import compute_readiness_and_deadline_risk

router = APIRouter(prefix="/api/curriculum", tags=["curriculum & theory studio"])


class AddEdgeRequest(BaseModel):
    prerequisite_id: int
    dependent_id: int
    relation_type: str = "hard_prereq"


@router.get("/roadmap")
def get_full_roadmap(
    track_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tracks = list(db.scalars(select(Track).order_by(Track.phase.asc(), Track.priority_weight.desc(), Track.id.asc())).all())
    concepts = list(db.scalars(select(ConceptNode).order_by(ConceptNode.id.asc())).all())
    edges = list(db.scalars(select(ConceptEdge)).all())
    replans = list(db.scalars(select(ReplanLog).order_by(desc(ReplanLog.id)).limit(25)).all())

    concepts_by_track: dict[int, list[dict[str, Any]]] = {t.id: [] for t in tracks}
    for c in concepts:
        concepts_by_track.setdefault(c.track_id, []).append({
            "id": c.id,
            "track_id": c.track_id,
            "slug": c.slug,
            "title": c.title,
            "difficulty": c.difficulty,
            "estimated_minutes": c.estimated_minutes,
            "mastery_score": c.mastery_score,
            "status": c.status,
            "sm2_ease_factor": c.sm2_ease_factor,
            "sm2_interval_days": c.sm2_interval_days,
            "sm2_repetitions": c.sm2_repetitions,
            "next_review_date": c.next_review_date,
            "is_critical_path": c.is_critical_path,
        })

    track_list = []
    for t in tracks:
        t_concepts = concepts_by_track.get(t.id, [])
        avg_mastery = (
            round(sum(item["mastery_score"] for item in t_concepts) / len(t_concepts), 1)
            if t_concepts
            else 0.0
        )
        track_list.append({
            "id": t.id,
            "slug": t.slug,
            "title": t.title,
            "priority_weight": t.priority_weight,
            "phase": t.phase,
            "target_completion_week": t.target_completion_week,
            "description": t.description,
            "avg_mastery_pct": avg_mastery,
            "concepts": t_concepts,
        })

    mermaid_str = build_mermaid_dag(db, track_id=track_id)
    readiness = compute_readiness_and_deadline_risk(db)

    return {
        "tracks": track_list,
        "edges": [
            {
                "id": e.id,
                "prerequisite_id": e.prerequisite_id,
                "dependent_id": e.dependent_id,
                "relation_type": e.relation_type,
            }
            for e in edges
        ],
        "mermaid_dag": mermaid_str,
        "readiness": readiness,
        "replan_logs": [
            {
                "id": r.id,
                "triggered_by": r.triggered_by,
                "summary_diff_text": r.summary_diff_text,
                "changes": json.loads(r.changes_json or "[]"),
                "deadline_risk_level": r.deadline_risk_level,
                "created_at": r.created_at.isoformat(),
            }
            for r in replans
        ],
    }


@router.get("/concepts/{concept_ref}")
def get_concept_detail(concept_ref: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    if concept_ref.isdigit():
        node = db.get(ConceptNode, int(concept_ref))
    else:
        node = db.scalar(select(ConceptNode).where(ConceptNode.slug == concept_ref))
    if not node:
        raise HTTPException(status_code=404, detail=f"Concept '{concept_ref}' not found.")

    track = db.get(Track, node.track_id)
    prereqs = [
        {"id": p.id, "slug": p.slug, "title": p.title, "mastery_score": p.mastery_score, "status": p.status, "relation_type": rel}
        for p, rel in get_prerequisites(db, node.id)
    ]
    dependents = [
        {"id": d.id, "slug": d.slug, "title": d.title, "mastery_score": d.mastery_score, "status": d.status, "relation_type": rel}
        for d, rel in get_dependents(db, node.id)
    ]
    linked_problems = list(
        db.scalars(select(ArenaProblem).where(ArenaProblem.concept_id == node.id)).all()
    )
    attempts = list(
        db.scalars(
            select(QuizAndFeynmanAttempt)
            .where(QuizAndFeynmanAttempt.concept_id == node.id)
            .order_by(desc(QuizAndFeynmanAttempt.id))
            .limit(5)
        ).all()
    )

    return {
        "concept": {
            "id": node.id,
            "track_id": node.track_id,
            "track_title": track.title if track else "",
            "phase": track.phase if track else 1,
            "slug": node.slug,
            "title": node.title,
            "difficulty": node.difficulty,
            "estimated_minutes": node.estimated_minutes,
            "mastery_score": node.mastery_score,
            "status": node.status,
            "sm2_ease_factor": node.sm2_ease_factor,
            "sm2_interval_days": node.sm2_interval_days,
            "sm2_repetitions": node.sm2_repetitions,
            "next_review_date": node.next_review_date,
            "is_critical_path": node.is_critical_path,
        },
        "prerequisites": prereqs,
        "dependents": dependents,
        "local_mermaid_dag": build_mermaid_dag(db, focus_concept_id=node.id),
        "linked_arena_problems": [
            {"id": p.id, "slug": p.slug, "title": p.title, "language": p.language, "difficulty": p.difficulty}
            for p in linked_problems
        ],
        "recent_attempts": [
            {
                "id": a.id,
                "attempt_type": a.attempt_type,
                "score_pct": a.score_pct,
                "created_at": a.created_at.isoformat(),
            }
            for a in attempts
        ],
    }


@router.get("/concepts/{concept_ref}/lesson")
def get_concept_lesson(
    concept_ref: str,
    refresh: bool = Query(default=False),
    live_web: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if concept_ref.isdigit():
        node = db.get(ConceptNode, int(concept_ref))
    else:
        node = db.scalar(select(ConceptNode).where(ConceptNode.slug == concept_ref))
    if not node:
        raise HTTPException(status_code=404, detail=f"Concept '{concept_ref}' not found.")

    return get_or_generate_lesson(
        db=db,
        concept_id=node.id,
        force_refresh=refresh,
        use_live_web=live_web,
    )


@router.post("/edges")
def create_prerequisite_edge(payload: AddEdgeRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    try:
        edge = add_edge_safe(db, payload.prerequisite_id, payload.dependent_id, payload.relation_type)
        db.commit()
        return {"id": edge.id, "prerequisite_id": edge.prerequisite_id, "dependent_id": edge.dependent_id}
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc

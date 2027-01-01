from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import now_ist, today_ist_str
from app.db.database import get_db
from app.db.models import ConceptNode, ReplanLog
from app.schemas.copilot import BlockActionRequest, DailyCheckInRequest
from app.services.autopilot_service import build_guided_mission_queue
from app.services.replanner_service import (
    apply_daily_checkin,
    apply_study_block_action,
    compute_readiness_and_deadline_risk,
    ensure_today_blocks_and_sm2_injections,
    serialize_blocks_with_ist_state,
)

router = APIRouter(prefix="/api/copilot", tags=["live daily copilot"])


def _serialize_replan(r: ReplanLog) -> dict[str, Any]:
    return {
        "id": r.id,
        "triggered_by": r.triggered_by,
        "summary_diff_text": r.summary_diff_text,
        "changes": json.loads(r.changes_json or "[]"),
        "deadline_risk_level": r.deadline_risk_level,
        "created_at": r.created_at.isoformat(),
    }


@router.get("/today")
def get_today_copilot(db: Session = Depends(get_db)) -> dict[str, Any]:
    t_str = today_ist_str()
    ist_dt = now_ist()
    blocks = ensure_today_blocks_and_sm2_injections(db)
    serialized_blocks = serialize_blocks_with_ist_state(db, blocks)
    spotlight = next((b for b in serialized_blocks if b["temporal_state"] == "active_now"), None)
    if spotlight is None and serialized_blocks:
        spotlight = serialized_blocks[0]

    readiness = compute_readiness_and_deadline_risk(db)
    recent_replans = list(
        db.scalars(select(ReplanLog).order_by(desc(ReplanLog.id)).limit(8)).all()
    )
    due_reviews_count = len(
        db.scalars(
            select(ConceptNode.id).where(
                ConceptNode.next_review_date.is_not(None),
                ConceptNode.next_review_date <= t_str,
                ConceptNode.status != "locked",
            )
        ).all()
    )

    return {
        "today_ist": t_str,
        "current_time_ist": ist_dt.strftime("%H:%M:%S"),
        "weekday_name": ist_dt.strftime("%A"),
        "spotlight_block": spotlight,
        "blocks": serialized_blocks,
        "readiness": readiness,
        "due_reviews_count": due_reviews_count,
        "latest_replan": _serialize_replan(recent_replans[0]) if recent_replans else None,
        "recent_replans": [_serialize_replan(r) for r in recent_replans],
        "mission": build_guided_mission_queue(db),
    }


@router.get("/mission")
def get_guided_mission(db: Session = Depends(get_db)) -> dict[str, Any]:
    return build_guided_mission_queue(db)


@router.post("/checkin")
def post_daily_checkin(payload: DailyCheckInRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    return apply_daily_checkin(
        db=db,
        available_hours=payload.available_hours,
        energy_level=payload.energy_level,
        notes=payload.notes,
    )


@router.post("/blocks/{block_id}/action")
def post_block_action(
    block_id: int,
    payload: BlockActionRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return apply_study_block_action(
            db=db,
            block_id=block_id,
            action=payload.action,
            actual_minutes=payload.actual_minutes,
            notes=payload.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/replans")
def get_replan_logs(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    logs = db.scalars(select(ReplanLog).order_by(desc(ReplanLog.id)).limit(50)).all()
    return [_serialize_replan(r) for r in logs]

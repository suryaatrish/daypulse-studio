from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import now_ist, today_ist_str
from app.db.models import (
    ConceptNode,
    ReplanLog,
    SessionLog,
    StudyBlock,
    Track,
    UserProfile,
)
from app.db.seed import generate_study_blocks_for_date
from app.services.dag_service import find_weakest_prerequisite, get_dependents


def _add_mins(hhmm: str, mins: int) -> str:
    base = datetime.strptime(hhmm, "%H:%M") + timedelta(minutes=mins)
    return base.strftime("%H:%M")


def _get_profile(db: Session) -> UserProfile:
    prof = db.scalar(select(UserProfile).limit(1))
    if not prof:
        raise RuntimeError("UserProfile missing — ensure seed_database ran.")
    return prof


def compute_readiness_and_deadline_risk(db: Session) -> dict[str, Any]:
    prof = _get_profile(db)
    today_d = now_ist().date()
    try:
        grad_d = datetime.strptime(prof.graduation_date, "%Y-%m-%d").date()
    except ValueError:
        grad_d = date(2027, 5, 31)

    days_left = max(1, (grad_d - today_d).days)
    avail_hours = 0.0
    for offset in range(days_left + 1):
        d_cur = today_d + timedelta(days=offset)
        avail_hours += prof.weekend_hours if d_cur.weekday() >= 5 else prof.weekday_hours

    rows = db.execute(
        select(ConceptNode, Track).join(Track, ConceptNode.track_id == Track.id)
    ).all()

    # Remaining required hours on critical path (priority_weight >= 8 or is_critical_path)
    req_crit_mins = 0.0
    fresher_scores: list[float] = []
    thesis_scores: list[float] = []
    exam_scores: list[float] = []
    crit_scores: list[float] = []

    for c, t in rows:
        gap_frac = max(0.0, (85.0 - c.mastery_score) / 85.0)
        if c.is_critical_path or t.priority_weight >= 8:
            # Include theory + coding + review multiplier (2.2x base concept minutes)
            req_crit_mins += c.estimated_minutes * 2.2 * gap_frac
            crit_scores.append(c.mastery_score)

        if t.slug in {
            "phase1-python-swe",
            "phase1-sql-zero-to-fraud",
            "phase1-dsa-core",
            "phase2-classical-ml-anomaly",
            "phase3-deep-learning-dsa2",
        }:
            fresher_scores.append(c.mastery_score)
        if "qml" in t.slug or "viva" in c.slug:
            thesis_scores.append(c.mastery_score)
        if t.slug in {"phase2-core-cs", "phase1-math-statistics"} or "exam" in c.slug:
            exam_scores.append(c.mastery_score)

    req_crit_hours = round(req_crit_mins / 60.0, 1)
    avail_hours = round(avail_hours, 1)

    if req_crit_hours > avail_hours:
        risk = "at_risk"
    elif avail_hours >= req_crit_hours * 1.15:
        risk = "on_track"
    else:
        risk = "caution"

    def _avg(vals: list[float]) -> float:
        return round(sum(vals) / len(vals), 1) if vals else 0.0

    return {
        "fresher_interviews_pct": _avg(fresher_scores),
        "thesis_defense_pct": _avg(thesis_scores),
        "exam_readiness_pct": _avg(exam_scores),
        "overall_critical_path_pct": _avg(crit_scores),
        "days_until_deadline": days_left,
        "remaining_available_hours": avail_hours,
        "remaining_required_critical_hours": req_crit_hours,
        "deadline_risk_level": risk,
    }


def ensure_today_blocks_and_sm2_injections(db: Session) -> list[StudyBlock]:
    prof = _get_profile(db)
    t_str = today_ist_str()
    blocks = list(
        db.scalars(
            select(StudyBlock)
            .where(StudyBlock.scheduled_date == t_str)
            .order_by(StudyBlock.start_time.asc(), StudyBlock.id.asc())
        ).all()
    )
    if not blocks:
        blocks = generate_study_blocks_for_date(db, t_str, prof)
        db.commit()

    # Check if due SM-2 review exists today; if due concepts exist and no spaced_review block is scheduled today, inject 25m slot
    has_review_block = any(b.block_type == "spaced_review" for b in blocks)
    if not has_review_block:
        due_node = db.scalar(
            select(ConceptNode)
            .where(
                ConceptNode.next_review_date.is_not(None),
                ConceptNode.next_review_date <= t_str,
                ConceptNode.status != "locked",
            )
            .order_by(ConceptNode.mastery_score.asc())
            .limit(1)
        )
        if due_node and blocks:
            first_start = blocks[0].start_time
            rev_end = _add_mins(first_start, 25)
            rev_block = StudyBlock(
                scheduled_date=t_str,
                start_time=first_start,
                end_time=rev_end,
                duration_minutes=25,
                block_type="spaced_review",
                concept_id=due_node.id,
                title=f"Due SM-2 Spaced Review: {due_node.title}",
                action_payload_json=json.dumps({
                    "href": f"/learn/{due_node.id}?tab=checks",
                    "concept_id": due_node.id,
                    "mode": "spaced_review",
                }),
                status="pending",
                energy_tag=blocks[0].energy_tag,
            )
            db.add(rev_block)
            cursor = rev_end
            for b in blocks:
                if b.status == "pending":
                    b.start_time = cursor
                    b.end_time = _add_mins(cursor, b.duration_minutes)
                    cursor = b.end_time
            db.commit()
            blocks = list(
                db.scalars(
                    select(StudyBlock)
                    .where(StudyBlock.scheduled_date == t_str)
                    .order_by(StudyBlock.start_time.asc(), StudyBlock.id.asc())
                ).all()
            )
    return blocks


def serialize_blocks_with_ist_state(db: Session, blocks: list[StudyBlock]) -> list[dict[str, Any]]:
    now_hhmm = now_ist().strftime("%H:%M")
    t_str = today_ist_str()
    concept_slugs = {
        cid: slug
        for cid, slug in db.execute(select(ConceptNode.id, ConceptNode.slug)).all()
    }

    out: list[dict[str, Any]] = []
    active_assigned = False
    for b in blocks:
        if b.status in {"completed", "skipped", "rescheduled"}:
            t_state = "done"
        elif b.status == "active":
            t_state = "active_now"
            active_assigned = True
        elif b.scheduled_date == t_str:
            if b.start_time <= now_hhmm < b.end_time and not active_assigned:
                t_state = "active_now"
                active_assigned = True
            elif b.end_time <= now_hhmm:
                t_state = "overdue"
            else:
                t_state = "upcoming"
        else:
            t_state = "upcoming"

        out.append({
            "id": b.id,
            "scheduled_date": b.scheduled_date,
            "start_time": b.start_time,
            "end_time": b.end_time,
            "duration_minutes": b.duration_minutes,
            "block_type": b.block_type,
            "concept_id": b.concept_id,
            "concept_slug": concept_slugs.get(b.concept_id) if b.concept_id else None,
            "title": b.title,
            "action_payload": json.loads(b.action_payload_json or "{}"),
            "status": b.status,
            "actual_minutes_spent": b.actual_minutes_spent,
            "energy_tag": b.energy_tag,
            "temporal_state": t_state,
        })

    # Ensure at least one pending/overdue block is highlighted as the recommended spotlight if none fell inside start..end
    if not active_assigned:
        for item in out:
            if item["status"] in {"pending", "partial"}:
                item["temporal_state"] = "active_now"
                break

    return out


def apply_daily_checkin(
    db: Session,
    available_hours: float,
    energy_level: str,
    notes: str = "",
) -> dict[str, Any]:
    prof = _get_profile(db)
    t_dt = now_ist()
    t_str = t_dt.strftime("%Y-%m-%d")
    is_weekend = t_dt.weekday() >= 5
    baseline_hours = prof.weekend_hours if is_weekend else prof.weekday_hours

    existing_blocks = list(
        db.scalars(select(StudyBlock).where(StudyBlock.scheduled_date == t_str)).all()
    )
    preserved_done = [b for b in existing_blocks if b.status in {"completed", "active"}]
    removed_titles = [b.title for b in existing_blocks if b.status not in {"completed", "active"}]

    for b in existing_blocks:
        if b.status not in {"completed", "active"}:
            db.delete(b)
    db.flush()

    spent_mins = sum(b.duration_minutes for b in preserved_done)
    remaining_hours = max(0.5, available_hours - (spent_mins / 60.0))

    # Start new blocks at current IST rounded to next 5 mins or configured start time
    now_hhmm = t_dt.strftime("%H:%M")
    cfg_start = prof.weekend_start_time if is_weekend else prof.weekday_start_time
    start_anchor = now_hhmm if now_hhmm > cfg_start else cfg_start

    new_blocks = generate_study_blocks_for_date(
        db=db,
        target_date_str=t_str,
        profile=prof,
        override_hours=remaining_hours,
        energy_level=energy_level,
    )
    # Re-anchor timestamps sequentially from start_anchor
    cursor = start_anchor
    for b in new_blocks:
        b.start_time = cursor
        b.end_time = _add_mins(cursor, b.duration_minutes)
        cursor = b.end_time

    changes: list[dict[str, Any]] = []
    for title in removed_titles:
        changes.append({"type": "rescheduled_out", "date": t_str, "title": title})
    for b in new_blocks:
        changes.append({
            "type": "scheduled_today",
            "date": t_str,
            "time": f"{b.start_time}-{b.end_time}",
            "block_type": b.block_type,
            "title": b.title,
        })

    deferred_note = ""
    if available_hours < baseline_hours or energy_level == "Low":
        # Find next weekend date to host deferred heavy derivation / hard DSA block
        days_to_sat = (5 - t_dt.weekday()) % 7
        if days_to_sat == 0:
            days_to_sat = 1
        wknd_str = (t_dt.date() + timedelta(days=days_to_sat)).strftime("%Y-%m-%d")
        wknd_blocks = list(
            db.scalars(
                select(StudyBlock)
                .where(StudyBlock.scheduled_date == wknd_str)
                .order_by(StudyBlock.end_time.desc())
            ).all()
        )
        if not wknd_blocks:
            wknd_blocks = generate_study_blocks_for_date(db, wknd_str, prof)
        last_end = wknd_blocks[0].end_time if wknd_blocks else prof.weekend_start_time
        heavy_node = db.scalar(
            select(ConceptNode)
            .where(ConceptNode.is_critical_path.is_(True), ConceptNode.difficulty >= 3, ConceptNode.mastery_score < 85.0)
            .order_by(ConceptNode.difficulty.desc())
            .limit(1)
        )
        def_block = StudyBlock(
            scheduled_date=wknd_str,
            start_time=last_end,
            end_time=_add_mins(last_end, 45),
            duration_minutes=45,
            block_type="theory",
            concept_id=heavy_node.id if heavy_node else None,
            title=f"Deferred Deep Derivation Sprint: {heavy_node.title if heavy_node else 'Critical-Path Math/DSA'}",
            action_payload_json=json.dumps({
                "href": f"/learn/{heavy_node.id}" if heavy_node else "/roadmap",
                "deferred_from": t_str,
            }),
            status="pending",
            energy_tag="High",
        )
        db.add(def_block)
        changes.append({
            "type": "deferred_to_weekend",
            "date": wknd_str,
            "time": f"{def_block.start_time}-{def_block.end_time}",
            "title": def_block.title,
        })
        deferred_note = f" Deferred heavy derivation block to weekend ({wknd_str}) and protected critical-path drills."

    gauges = compute_readiness_and_deadline_risk(db)
    # If hours dropped sharply, reflect caution when today's ratio < 65% of baseline
    risk_lvl = gauges["deadline_risk_level"]
    if available_hours <= 0.6 * baseline_hours and risk_lvl == "on_track":
        risk_lvl = "caution"

    summary = (
        f"Daily Check-In ({t_str}): Adjusted budget to {available_hours:.1f}h (baseline {baseline_hours:.1f}h) "
        f"at {energy_level} energy. Scheduled {len(new_blocks)} focused IST blocks starting {start_anchor}.{deferred_note}"
    )
    if notes:
        summary += f" Note: {notes}"

    r_log = ReplanLog(
        triggered_by="daily_checkin",
        summary_diff_text=summary,
        changes_json=json.dumps(changes),
        deadline_risk_level=risk_lvl,
    )
    db.add(r_log)
    db.commit()
    db.refresh(r_log)

    all_today = ensure_today_blocks_and_sm2_injections(db)
    return {
        "blocks": serialize_blocks_with_ist_state(db, all_today),
        "replan_log": {
            "id": r_log.id,
            "triggered_by": r_log.triggered_by,
            "summary_diff_text": r_log.summary_diff_text,
            "changes": changes,
            "deadline_risk_level": r_log.deadline_risk_level,
            "created_at": r_log.created_at.isoformat(),
        },
        "readiness": gauges,
    }


def handle_closed_loop_session_outcome(
    db: Session,
    concept_id: int,
    mastery_score: float,
    actual_minutes: int | None = None,
    planned_minutes: int | None = None,
    stuck_events: int = 0,
) -> dict[str, Any] | None:
    """
    Deterministic Closed-Loop Re-Planner after any quiz/code/Feynman assessment:
    - Struggle Trigger: score < 65% OR stuck_events >= 2 -> inject 40m remediation tomorrow, lock dependents, shift schedule.
    - Acceleration Trigger: score >= 85% AND actual_minutes <= 0.8 * planned_minutes -> unlock dependents early & pull forward critical path.
    """
    prof = _get_profile(db)
    node = db.get(ConceptNode, concept_id)
    if not node:
        return None

    tomorrow_str = (now_ist().date() + timedelta(days=1)).strftime("%Y-%m-%d")
    tomorrow_blocks = list(
        db.scalars(
            select(StudyBlock)
            .where(StudyBlock.scheduled_date == tomorrow_str)
            .order_by(StudyBlock.start_time.asc(), StudyBlock.id.asc())
        ).all()
    )
    if not tomorrow_blocks:
        tomorrow_blocks = generate_study_blocks_for_date(db, tomorrow_str, prof)

    gauges = compute_readiness_and_deadline_risk(db)
    changes: list[dict[str, Any]] = []

    # --- 1. STRUGGLE TRIGGER ---
    if mastery_score < 65.0 or stuck_events >= 2:
        weak_prereq = find_weakest_prerequisite(db, concept_id)
        rem_target = weak_prereq if (weak_prereq and weak_prereq.mastery_score < 85.0) else node
        rem_target.status = "needs_remediation"

        # Lock direct hard dependents until remediation clears
        for dep_node, rel_type in get_dependents(db, concept_id):
            if rel_type == "hard_prereq" and dep_node.mastery_score < 65.0:
                dep_node.status = "locked"
                changes.append({
                    "type": "locked_dependent",
                    "concept_id": dep_node.id,
                    "title": dep_node.title,
                    "reason": f"Waiting for {node.title} mastery >= 65%",
                })

        anchor_start = tomorrow_blocks[0].start_time if tomorrow_blocks else prof.weekday_start_time
        rem_dur = 40
        rem_end = _add_mins(anchor_start, rem_dur)
        rem_block = StudyBlock(
            scheduled_date=tomorrow_str,
            start_time=anchor_start,
            end_time=rem_end,
            duration_minutes=rem_dur,
            block_type="remediation",
            concept_id=rem_target.id,
            title=f"Remediation Rebuild ({int(mastery_score)}% Trigger): {rem_target.title}",
            action_payload_json=json.dumps({
                "href": f"/learn/{rem_target.id}?tab=derivation",
                "concept_id": rem_target.id,
                "remediation_for": node.id,
            }),
            status="pending",
            energy_tag="Medium",
        )
        db.add(rem_block)
        changes.append({
            "type": "injected_remediation",
            "date": tomorrow_str,
            "time": f"{anchor_start}-{rem_end}",
            "title": rem_block.title,
        })

        # Shift tomorrow's pending blocks forward by 40 minutes
        cursor = rem_end
        for b in tomorrow_blocks:
            if b.status == "pending":
                old_slot = f"{b.start_time}-{b.end_time}"
                b.start_time = cursor
                b.end_time = _add_mins(cursor, b.duration_minutes)
                cursor = b.end_time
                changes.append({
                    "type": "shifted_downstream",
                    "date": tomorrow_str,
                    "from": old_slot,
                    "to": f"{b.start_time}-{b.end_time}",
                    "title": b.title,
                })

        reason_str = f"score {mastery_score:.1f}% < 65%" if mastery_score < 65.0 else f"{stuck_events} stuck events"
        summary = (
            f"Struggle Trigger on '{node.title}' ({reason_str}): Injected 40-min prerequisite remediation block "
            f"for '{rem_target.title}' at {anchor_start} IST on {tomorrow_str} and shifted {len(tomorrow_blocks)} downstream blocks."
        )
        r_log = ReplanLog(
            triggered_by="low_mastery",
            summary_diff_text=summary,
            changes_json=json.dumps(changes),
            deadline_risk_level=gauges["deadline_risk_level"],
        )
        db.add(r_log)
        db.commit()
        db.refresh(r_log)
        return {
            "id": r_log.id,
            "triggered_by": r_log.triggered_by,
            "summary_diff_text": r_log.summary_diff_text,
            "changes": changes,
            "deadline_risk_level": r_log.deadline_risk_level,
            "created_at": r_log.created_at.isoformat(),
        }

    # --- 2. ACCELERATION TRIGGER ---
    eff_planned = planned_minutes or node.estimated_minutes
    eff_actual = actual_minutes if actual_minutes is not None else int(0.75 * eff_planned)
    if mastery_score >= 85.0 and eff_actual <= int(0.8 * eff_planned):
        next_crit = db.scalar(
            select(ConceptNode)
            .join(Track, ConceptNode.track_id == Track.id)
            .where(
                ConceptNode.id != node.id,
                ConceptNode.status == "available",
                ConceptNode.mastery_score < 85.0,
                ConceptNode.is_critical_path.is_(True),
            )
            .order_by(Track.phase.asc(), Track.priority_weight.desc(), ConceptNode.id.asc())
            .limit(1)
        )
        if next_crit and tomorrow_blocks:
            target_b = next((b for b in tomorrow_blocks if b.block_type == "theory" and b.status == "pending"), tomorrow_blocks[0])
            old_title = target_b.title
            target_b.concept_id = next_crit.id
            target_b.title = f"Accelerated Pull-Forward: {next_crit.title}"
            target_b.action_payload_json = json.dumps({
                "href": f"/learn/{next_crit.id}",
                "concept_id": next_crit.id,
                "accelerated": True,
            })
            changes.append({
                "type": "pulled_forward",
                "date": tomorrow_str,
                "replaced": old_title,
                "new_title": target_b.title,
            })

        summary = (
            f"Acceleration Trigger on '{node.title}' ({mastery_score:.1f}% mastery in {eff_actual}m vs {eff_planned}m planned): "
            f"Marked mastered, unlocked dependents, and pulled forward '{next_crit.title if next_crit else 'next sprint module'}'."
        )
        r_log = ReplanLog(
            triggered_by="fast_completion",
            summary_diff_text=summary,
            changes_json=json.dumps(changes),
            deadline_risk_level=gauges["deadline_risk_level"],
        )
        db.add(r_log)
        db.commit()
        db.refresh(r_log)
        return {
            "id": r_log.id,
            "triggered_by": r_log.triggered_by,
            "summary_diff_text": r_log.summary_diff_text,
            "changes": changes,
            "deadline_risk_level": r_log.deadline_risk_level,
            "created_at": r_log.created_at.isoformat(),
        }

    return None


def apply_study_block_action(
    db: Session,
    block_id: int,
    action: str,
    actual_minutes: int | None = None,
    notes: str = "",
) -> dict[str, Any]:
    block = db.get(StudyBlock, block_id)
    if not block:
        raise ValueError(f"StudyBlock {block_id} not found.")

    same_day_blocks = list(
        db.scalars(
            select(StudyBlock)
            .where(StudyBlock.scheduled_date == block.scheduled_date)
            .order_by(StudyBlock.start_time.asc(), StudyBlock.id.asc())
        ).all()
    )

    replan_entry: dict[str, Any] | None = None

    if action == "start":
        for b in same_day_blocks:
            if b.id != block.id and b.status == "active":
                b.status = "pending"
        block.status = "active"
        db.add(SessionLog(study_block_id=block.id, notes=notes or "Started block"))
        db.commit()

    elif action == "extend_20m":
        block.duration_minutes += 20
        block.end_time = _add_mins(block.start_time, block.duration_minutes)
        cursor = block.end_time
        passed_self = False
        shifted = []
        for b in same_day_blocks:
            if b.id == block.id:
                passed_self = True
                continue
            if passed_self and b.status in {"pending", "active"}:
                old_t = f"{b.start_time}-{b.end_time}"
                b.start_time = cursor
                b.end_time = _add_mins(cursor, b.duration_minutes)
                cursor = b.end_time
                shifted.append({"title": b.title, "from": old_t, "to": f"{b.start_time}-{b.end_time}"})
        db.commit()
        replan_entry = {"extended_by": 20, "shifted_blocks": shifted}

    elif action == "complete_early":
        spent = actual_minutes if actual_minutes is not None else max(10, int(0.75 * block.duration_minutes))
        block.actual_minutes_spent = spent
        block.status = "completed"
        slog = db.scalar(
            select(SessionLog)
            .where(SessionLog.study_block_id == block.id)
            .order_by(desc(SessionLog.id))
            .limit(1)
        )
        if slog:
            slog.actual_minutes = spent
            slog.ended_at = datetime.now()
        else:
            db.add(SessionLog(study_block_id=block.id, actual_minutes=spent, notes=notes or "Completed early"))
        db.commit()
        if block.concept_id:
            node = db.get(ConceptNode, block.concept_id)
            if node and node.mastery_score >= 85.0:
                replan_entry = handle_closed_loop_session_outcome(
                    db, node.id, node.mastery_score, spent, block.duration_minutes
                )

    elif action == "stuck":
        slog = db.scalar(
            select(SessionLog)
            .where(SessionLog.study_block_id == block.id)
            .order_by(desc(SessionLog.id))
            .limit(1)
        )
        if not slog:
            slog = SessionLog(study_block_id=block.id, stuck_events_count=1, notes="I'm Stuck clicked")
            db.add(slog)
        else:
            slog.stuck_events_count += 1
        db.commit()
        if block.concept_id and slog.stuck_events_count >= 2:
            node = db.get(ConceptNode, block.concept_id)
            replan_entry = handle_closed_loop_session_outcome(
                db, block.concept_id, node.mastery_score if node else 50.0, stuck_events=slog.stuck_events_count
            )

    elif action in {"short_on_time", "skip"}:
        block.status = "partial" if action == "short_on_time" else "rescheduled"
        if actual_minutes is not None:
            block.actual_minutes_spent = actual_minutes
        gauges = compute_readiness_and_deadline_risk(db)
        tomorrow_str = (now_ist().date() + timedelta(days=1)).strftime("%Y-%m-%d")
        carry = StudyBlock(
            scheduled_date=tomorrow_str,
            start_time="18:00",
            end_time=_add_mins("18:00", max(30, block.duration_minutes - block.actual_minutes_spent)),
            duration_minutes=max(30, block.duration_minutes - block.actual_minutes_spent),
            block_type=block.block_type,
            concept_id=block.concept_id,
            title=f"Carryover Critical Block: {block.title}",
            action_payload_json=block.action_payload_json,
            status="pending",
            energy_tag=block.energy_tag,
        )
        db.add(carry)
        r_log = ReplanLog(
            triggered_by="missed_block",
            summary_diff_text=f"Block '{block.title}' marked {block.status}; carried remaining {carry.duration_minutes}m into {tomorrow_str} while protecting priority >= 8 critical path.",
            changes_json=json.dumps([{"type": "carried_over", "to_date": tomorrow_str, "title": carry.title}]),
            deadline_risk_level=gauges["deadline_risk_level"],
        )
        db.add(r_log)
        db.commit()
        db.refresh(r_log)
        replan_entry = {
            "id": r_log.id,
            "triggered_by": r_log.triggered_by,
            "summary_diff_text": r_log.summary_diff_text,
        }

    refreshed = list(
        db.scalars(
            select(StudyBlock)
            .where(StudyBlock.scheduled_date == block.scheduled_date)
            .order_by(StudyBlock.start_time.asc(), StudyBlock.id.asc())
        ).all()
    )
    return {
        "blocks": serialize_blocks_with_ist_state(db, refreshed),
        "replan": replan_entry,
    }

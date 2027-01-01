from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import now_ist
from app.db.career_seed_data import OUTREACH_PLAYBOOK
from app.db.database import get_db
from app.db.models import (
    CareerOpportunity,
    CodeSubmission,
    ConceptNode,
    IngestedDocument,
    PortfolioProject,
    ProjectMilestone,
    QuizAndFeynmanAttempt,
    ReplanLog,
    StudyBlock,
    Track,
    TrackedExam,
    UserProfile,
)
from app.schemas.career_exams import (
    ATSBulletRewrite,
    JDGapAnalysisRequest,
    JDGapAnalysisResponse,
    PushSkillsToPlanRequest,
    RankedSkillGap,
)
from app.services.ingest_service import (
    detect_skills_deterministic,
    extract_text_from_pdf_bytes,
)
from app.services.llm_service import generate_structured
from app.services.replanner_service import compute_readiness_and_deadline_risk

router = APIRouter(prefix="/api/career", tags=["resume refiner & jd gap analyzer"])


@router.post("/upload-resume")
async def upload_resume_pdf(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    if file.filename and file.filename.lower().endswith(".pdf"):
        text = extract_text_from_pdf_bytes(raw_bytes)
    else:
        text = raw_bytes.decode("utf-8", errors="ignore")

    if not text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from uploaded resume.")

    prof = db.scalar(select(UserProfile).limit(1))
    if prof:
        prof.resume_text = text[:25000]
        db.commit()

    return {"filename": file.filename, "extracted_chars": len(text), "resume_text": text[:25000]}


@router.post("/analyze-jd", response_model=JDGapAnalysisResponse)
def analyze_job_description(
    payload: JDGapAnalysisRequest,
    db: Session = Depends(get_db),
) -> JDGapAnalysisResponse:
    prof = db.scalar(select(UserProfile).limit(1))
    resume_txt = (payload.resume_text_override or (prof.resume_text if prof else "")).strip()

    # Compute live per-track mastery from SQLite so gap scores reflect real DB mastery!
    tracks = {t.slug: t for t in db.scalars(select(Track)).all()}
    concepts = list(db.scalars(select(ConceptNode)).all())
    track_mastery: dict[str, float] = {}
    for slug, tr in tracks.items():
        t_nodes = [c.mastery_score for c in concepts if c.track_id == tr.id]
        track_mastery[slug] = round(sum(t_nodes) / len(t_nodes), 1) if t_nodes else 15.0

    doc = IngestedDocument(
        source_type="jd",
        title=f"JD: {payload.role_title}" + (f" @ {payload.company}" if payload.company else ""),
        raw_text=payload.jd_text[:30000],
        extracted_skills_json=json.dumps([m["skill_name"] for m in detect_skills_deterministic(payload.jd_text)]),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    llm_out, _c, _e = generate_structured(
        db=db,
        prompt=(
            f"Perform an honest, ATS-grounded Fresher Job Description Skill-Gap Analysis for Surya Atrish "
            f"(MTech AI & ML @ NIT Uttarakhand, graduating May 2027).\n"
            f"Role: {payload.role_title} ({payload.company})\n"
            f"Current DB Track Masteries (%): {json.dumps(track_mastery)}\n"
            f"Candidate Resume:\n{resume_txt[:4000]}\n\n"
            f"Job Description:\n{payload.jd_text[:6000]}"
        ),
        schema_cls=JDGapAnalysisResponse,
        tier="reasoning",
    )
    if llm_out is not None:
        llm_out.ingested_doc_id = doc.id
        return llm_out

    # Deterministic, DB-grounded JD Skill-Gap & ATS Rewrite engine
    detected = detect_skills_deterministic(payload.jd_text)
    gaps: list[RankedSkillGap] = []
    strengths: list[str] = [
        "M.Tech AI & ML research rigor + SCES 2027 anomaly detection submission",
        "Strong verbal & structured technical communication (4/5 baseline)",
    ]

    scores_acc: list[float] = []
    for idx, item in enumerate(detected):
        tr_slug = item["mapped_track_slug"]
        cur_m = track_mastery.get(tr_slug, 15.0)
        scores_acc.append(cur_m)
        if cur_m >= 60.0:
            strengths.append(f"{item['skill_name']} ({cur_m:.0f}% mastery)")
        else:
            hrs = round(max(4.0, (80.0 - cur_m) * 0.22), 1)
            gaps.append(
                RankedSkillGap(
                    skill_name=item["skill_name"],
                    importance="critical" if idx < 3 else "high",
                    current_mastery_pct=cur_m,
                    estimated_hours_to_close=hrs,
                    mapped_track_slug=tr_slug,
                    recommended_action=f"Complete first-principles derivations + 3 unassisted Arena drills in track '{tr_slug}'.",
                )
            )

    # Blend resume keyword overlap + DB mastery
    res_low = resume_txt.lower()
    kw_hits = sum(1 for item in detected if any(k in res_low for k in item["matched_keywords"]))
    kw_pct = 100.0 * kw_hits / max(1, len(detected))
    db_pct = sum(scores_acc) / max(1, len(scores_acc))
    match_score = round(min(95.0, 0.45 * kw_pct + 0.55 * max(25.0, db_pct)), 1)

    if match_score >= 72.0:
        tier = "Strong Match Now"
    elif match_score >= 38.0:
        tier = "Achievable in 3–6 Weeks"
    else:
        tier = "Stretch — Needs Core Rebuild"

    rewrites = [
        ATSBulletRewrite(
            original_area="MTech Thesis / SCES 2027 Anomaly Detection Research",
            rewritten_bullet=(
                "Engineered and benchmarked sequential anomaly & degradation detection pipelines in Python (NumPy, scikit-learn, PyTorch), "
                "evaluating PR-AUC and Split Conformal false-alarm thresholds across strictly disjoint unit splits (SCES 2027 submission)."
            ),
            why_it_passes_ats="Translates academic QML research into recruiter-searchable production ML metrics (PR-AUC, Python, PyTorch, anomaly calibration).",
        ),
        ATSBulletRewrite(
            original_area="Portfolio Project 1 — Real-Time Fraud & API Engineering",
            rewritten_bullet=(
                "Built a Dockerized FastAPI + SQL real-time transaction anomaly scoring microservice (<15ms p99 latency) with rolling "
                "window velocity CTEs, Isolation Forest / GBDT ensembles, CUSUM drift alarms, and automated Pytest CI suites."
            ),
            why_it_passes_ats="Directly closes the SWE/deployment keyword gap (FastAPI, SQL Window Functions, Docker, CI/CD, latency SLA).",
        ),
    ]

    return JDGapAnalysisResponse(
        match_score_pct=match_score,
        achievability_tier=tier,
        matched_strengths=strengths,
        ranked_skill_gaps=gaps,
        ats_bullet_rewrites=rewrites,
        ingested_doc_id=doc.id,
    )


@router.post("/push-to-plan")
def push_missing_jd_skills_to_plan(
    payload: PushSkillsToPlanRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not payload.skill_names:
        raise HTTPException(status_code=400, detail="Select at least one skill gap to push.")

    tomorrow_str = (now_ist().date() + timedelta(days=1)).strftime("%Y-%m-%d")
    injected = []

    for idx, skill in enumerate(payload.skill_names[:3]):
        # Match best concept node in DB needing mastery
        det = detect_skills_deterministic(skill)
        tr_slug = det[0]["mapped_track_slug"]
        tr = db.scalar(select(Track).where(Track.slug == tr_slug))
        target_node = None
        if tr:
            target_node = db.scalar(
                select(ConceptNode)
                .where(ConceptNode.track_id == tr.id, ConceptNode.mastery_score < 85.0)
                .order_by(ConceptNode.mastery_score.asc())
                .limit(1)
            )

        start_h = 18 + idx
        s_t = f"{min(22, start_h):02d}:00"
        e_t = f"{min(22, start_h):02d}:45"
        blk = StudyBlock(
            scheduled_date=tomorrow_str,
            start_time=s_t,
            end_time=e_t,
            duration_minutes=45,
            block_type="theory" if target_node else "coding_dsa",
            concept_id=target_node.id if target_node else None,
            title=f"JD Gap Sprint ({payload.role_title}): {target_node.title if target_node else skill}",
            action_payload_json=json.dumps({
                "href": f"/learn/{target_node.id}" if target_node else "/arena",
                "jd_role": payload.role_title,
                "skill": skill,
            }),
            status="pending",
            energy_tag="High",
        )
        db.add(blk)
        injected.append({
            "type": "jd_skill_injected",
            "date": tomorrow_str,
            "time": f"{s_t}-{e_t}",
            "skill": skill,
            "title": blk.title,
        })

    gauges = compute_readiness_and_deadline_risk(db)
    rlog = ReplanLog(
        triggered_by="new_jd_ingested",
        summary_diff_text=(
            f"Pushed {len(injected)} missing JD skill gap(s) for '{payload.role_title}' "
            f"({', '.join(payload.skill_names[:3])}) into {tomorrow_str} IST schedule."
        ),
        changes_json=json.dumps(injected),
        deadline_risk_level=gauges["deadline_risk_level"],
    )
    db.add(rlog)
    db.commit()
    db.refresh(rlog)

    return {
        "replan_id": rlog.id,
        "summary_diff_text": rlog.summary_diff_text,
        "injected_blocks": injected,
        "deadline_risk_level": rlog.deadline_risk_level,
    }


@router.get("/gemini-sync-brief")
def generate_gemini_reminder_sync_brief(db: Session = Depends(get_db)) -> dict[str, Any]:
    """
    Generate a concise, copy-pasteable live progress brief for external Gemini Career Planner
    scheduled reminders (Mon/Thu job & exam alerts) so reminders automatically adapt to
    newly mastered concepts, Arena solves, and verified portfolio milestones.
    """
    gauges = compute_readiness_and_deadline_risk(db)
    tracks = list(db.scalars(select(Track).order_by(Track.phase.asc(), Track.id.asc())).all())
    concepts = list(db.scalars(select(ConceptNode)).all())
    milestones = list(db.scalars(select(ProjectMilestone)).all())
    subs = list(db.scalars(select(CodeSubmission)).all())
    attempts = list(db.scalars(select(QuizAndFeynmanAttempt)).all())

    solved_ids = {
        s.problem_id for s in subs if s.problem_id is not None and s.total_tests > 0 and s.passed_tests == s.total_tests
    }
    verified_ms = [m for m in milestones if m.status == "completed"]
    mastered_nodes = [c for c in concepts if c.mastery_score >= 85.0]
    in_prog_nodes = [c for c in concepts if 40.0 <= c.mastery_score < 85.0]
    rem_nodes = [c for c in concepts if c.status == "needs_remediation"]

    # Track averages
    track_lines: list[str] = []
    track_avg_map: dict[str, float] = {}
    for tr in tracks:
        t_c = [c.mastery_score for c in concepts if c.track_id == tr.id]
        avg_m = round(sum(t_c) / len(t_c), 1) if t_c else 0.0
        track_avg_map[tr.slug] = avg_m
        track_lines.append(f"- **Phase {tr.phase} | {tr.title}:** {avg_m}%")

    gate1_unlocked = (
        track_avg_map.get("phase1-sql-zero-to-fraud", 0) >= 75.0
        and track_avg_map.get("phase1-dsa-core", 0) >= 70.0
        and track_avg_map.get("phase1-python-swe", 0) >= 75.0
        and len(verified_ms) >= 5
    )
    gate2_unlocked = (
        track_avg_map.get("phase3-qml-thesis-rebuild", 0) >= 80.0
        and len(verified_ms) >= 10
    )

    registered_exams = [
        e.exam_name for e in db.scalars(select(TrackedExam).where(TrackedExam.decision_status == "registered")).all()
    ]
    active_apps = [
        f"{j.company} ({j.role_title}: {j.status})"
        for j in db.scalars(
            select(CareerOpportunity).where(
                CareerOpportunity.status.in_(["applied", "interviewing", "cooldown"])
            )
        ).all()
    ]

    as_of = now_ist().strftime("%Y-%m-%d %H:%M IST")
    brief_md = (
        f"### FirstPrinciples Studio → Gemini Career Planner Reminder Sync ({as_of})\n"
        f"- **Sync Date:** {now_ist().strftime('%Y-%m-%d')}\n"
        f"- **Readiness Gauges (`/api/copilot/today`):**\n"
        f"  - Fresher Interviews Readiness: **{gauges['fresher_interviews_pct']}%**\n"
        f"  - Thesis / SCES 2027 Defense Readiness: **{gauges['thesis_defense_pct']}%**\n"
        f"  - Exam Readiness: **{gauges['exam_readiness_pct']}%**\n"
        f"  - Deadline Risk Level: `{gauges['deadline_risk_level']}` ({gauges['days_until_deadline']} days to May 31, 2027)\n"
        f"- **Track Mastery Averages:**\n"
        + "\n".join(track_lines)
        + f"\n- **Execution Proof:**\n"
        f"  - Newly Mastered Concepts (`>=85%`): {', '.join(c.slug for c in mastered_nodes) if mastered_nodes else 'None yet'}\n"
        f"  - Active Remediation Alerts: {', '.join(c.slug for c in rem_nodes) if rem_nodes else 'None'}\n"
        f"  - Arena Problems Solved: **{len(solved_ids)}** | Graded Mocks/Quizzes: **{len(attempts)}**\n"
        f"  - Verified Portfolio Milestones Passed: **{len(verified_ms)}/{len(milestones)}**\n"
        f"- **Gates & Pipeline Changes:**\n"
        f"  - Newly Unlocked Gate: **{'Gate 2 (Tier B/QML/Abroad Ready)' if gate2_unlocked else ('Gate 1 (Tier A Ready)' if gate1_unlocked else 'None (Gate 0 Active)')}**\n"
        f"  - Newly Registered Exams (track past deadline): {', '.join(registered_exams) if registered_exams else 'None'}\n"
        f"  - Companies Applied / Interviewing / Cooldown: {', '.join(active_apps) if active_apps else 'None yet'}\n"
    )

    return {
        "generated_at_ist": as_of,
        "gate1_unlocked": gate1_unlocked,
        "gate2_unlocked": gate2_unlocked,
        "brief_markdown": brief_md,
    }


class OpportunityUpdateRequest(BaseModel):
    status: str | None = None
    cooldown_until: str | None = None
    notes: str | None = None


@router.get("/opportunities")
def list_career_opportunities(
    tier: str | None = Query(default=None),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(CareerOpportunity).order_by(CareerOpportunity.id.asc())
    if tier:
        stmt = stmt.where(CareerOpportunity.tier == tier)
    if status:
        stmt = stmt.where(CareerOpportunity.status == status)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            CareerOpportunity.company.ilike(q)
            | CareerOpportunity.role_title.ilike(q)
            | CareerOpportunity.location.ilike(q)
            | CareerOpportunity.required_skills_json.ilike(q)
        )
    items = list(db.scalars(stmt).all())
    return [
        {
            "id": j.id,
            "company": j.company,
            "role_title": j.role_title,
            "tier": j.tier,
            "location": j.location,
            "pay_range": j.pay_range,
            "apply_url": j.apply_url,
            "status": j.status,
            "cooldown_until": j.cooldown_until,
            "required_skills": json.loads(j.required_skills_json or "[]"),
            "target_apply_window": j.target_apply_window,
            "notes": j.notes,
        }
        for j in items
    ]


@router.patch("/opportunities/{opp_id}")
def update_career_opportunity(
    opp_id: int,
    payload: OpportunityUpdateRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    job = db.get(CareerOpportunity, opp_id)
    if not job:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    if payload.status is not None:
        job.status = payload.status
    if payload.cooldown_until is not None:
        job.cooldown_until = payload.cooldown_until
    if payload.notes is not None:
        job.notes = payload.notes
    db.commit()
    return {"id": job.id, "status": job.status, "cooldown_until": job.cooldown_until}


@router.get("/playbook")
def get_career_outreach_playbook() -> dict[str, Any]:
    return OUTREACH_PLAYBOOK


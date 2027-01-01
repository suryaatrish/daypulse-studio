from __future__ import annotations

import hashlib
import json
import os
import re
import threading
from datetime import datetime, timezone
from typing import Any, Callable

from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import (
    ConceptEdge,
    ConceptNode,
    ExamCourseJob,
    IngestedDocument,
    LessonArtifact,
    ReplanLog,
    Track,
    TrackedExam,
)
from app.services.lesson_service import get_or_generate_lesson
from app.services.llm_service import generate_structured, resolve_api_config


def _slugify(text: str, max_len: int = 80) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return (s or "exam-course")[:max_len]


def _unique_slug(db: Session, model_cls: type[Any], base: str) -> str:
    candidate = _slugify(base, max_len=110)
    idx = 1
    while db.scalar(select(model_cls.id).where(model_cls.slug == candidate)) is not None:
        idx += 1
        candidate = f"{_slugify(base, max_len=100)}-{idx}"
    return candidate


class PlannedConceptModuleLLM(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    summary: str = Field(..., min_length=8)
    difficulty: int = Field(default=3, ge=1, le=5)
    estimated_minutes: int = Field(default=90, ge=30, le=240)
    prerequisite_indices: list[int] = Field(default_factory=list)
    exam_weightage: str = Field(default="High-Yield")


class ExamCourseBlueprintLLM(BaseModel):
    exam_name: str = Field(..., min_length=2, max_length=240)
    conducting_body: str = Field(default="Official Examination Board")
    category: str = Field(default="Technical / Competitive Exam")
    pattern_summary: str = Field(..., min_length=15)
    marking_scheme: str = Field(default="Objective + Conceptual / Analytical")
    application_window: str = Field(default="Check official notification")
    exam_date_window: str = Field(default="Upcoming cycle")
    official_portal_url: str = Field(default="")
    study_strategy: str = Field(..., min_length=15)
    high_yield_topics: list[str] = Field(min_length=4, max_length=16)
    roadmap_modules: list[PlannedConceptModuleLLM] = Field(min_length=4, max_length=12)


def _build_fallback_blueprint(
    user_request: str,
    raw_syllabus_text: str,
    requested_concepts: int,
) -> ExamCourseBlueprintLLM:
    """Deterministic local syllabus & roadmap extractor when Gemini API key is not set or unreachable."""
    cleaned_req = user_request.strip()
    # Extract a crisp exam title from natural language request
    exam_name = cleaned_req
    for prefix in [
        "prepare me for ",
        "prepare for ",
        "build a course for ",
        "build course for ",
        "create a roadmap for ",
        "help me prepare for ",
        "study plan for ",
        "course for ",
        "exam: ",
    ]:
        if exam_name.lower().startswith(prefix):
            exam_name = exam_name[len(prefix) :].strip()
    exam_name = re.split(r"\bin\s+\d+\s+weeks?\b|\bfocusing\b|\bwith\b", exam_name, flags=re.I)[0].strip(" .,-:")
    if len(exam_name) < 3 or len(exam_name) > 120:
        exam_name = cleaned_req[:80] or "Custom Competitive Exam"

    # Extract explicit topics from pasted syllabus or comma-separated mentions in user request
    extracted: list[str] = []
    if raw_syllabus_text.strip():
        for ln in raw_syllabus_text.splitlines():
            clean = re.sub(r"^[\s\d\.\)\-•*]+", "", ln).strip()
            if 5 <= len(clean) <= 140:
                extracted.append(clean)

    if len(extracted) < 4:
        # Check for topic phrases inside the user's request
        focus_match = re.search(r"(?:focus(?:ing)?\s+on|covering|topics?:?|with)\s+(.+)$", cleaned_req, flags=re.I)
        if focus_match:
            acronym_map = {
                "ml": "Machine Learning (ML)",
                "ai": "Artificial Intelligence (AI)",
                "os": "Operating Systems (OS)",
                "cn": "Computer Networks (CN)",
                "dp": "Dynamic Programming (DP)",
                "dl": "Deep Learning (DL)",
                "dbms": "Database Management Systems (DBMS)",
                "dsa": "Data Structures & Algorithms (DSA)",
                "coa": "Computer Organization & Architecture (COA)",
                "toc": "Theory of Computation (TOC)",
            }
            chunks = re.split(r",|&|\band\b|;", focus_match.group(1))
            for ch in chunks:
                c = ch.strip(" .")
                if len(c) >= 2:
                    extracted.append(acronym_map.get(c.lower(), c))

    hay = f"{exam_name} {raw_syllabus_text}".lower()
    if len(extracted) < 4:
        if any(k in hay for k in ["gate da", "data science", "ai", "ml", "machine learning"]):
            extracted = [
                "Probability, Distributions & Bayes Inference",
                "Linear Algebra, Eigenvalues & Matrix Decompositions (SVD)",
                "Calculus, Gradients & Convex Optimization",
                "Python Data Structures, Algorithms & Complexity",
                "Database Management, Normalization & Analytical SQL",
                "Supervised Learning, Bias-Variance & Regularization",
                "SVM, Kernel Methods & Decision Trees / Ensembles",
                "Neural Networks, Backpropagation & Unsupervised Clustering",
            ]
        elif any(k in hay for k in ["barc", "isro", "drdo", "gate cs", "nic", "computer science"]):
            extracted = [
                "Discrete Mathematics, Logic & Graph Theory",
                "Data Structures, Trees & Asymptotic Algorithms",
                "Computer Organization, Cache Mapping & Pipelining",
                "Operating Systems: Scheduling, Concurrency & Virtual Memory",
                "DBMS: Relational Algebra, B+ Trees & MVCC Transactions",
                "Computer Networks: TCP Congestion Control & IP Subnetting",
                "Theory of Computation, Compilers & Digital Logic",
                "Engineering Math: Linear Algebra, Calculus & Probability",
            ]
        elif any(k in hay for k in ["rbi", "sebi", "nabard", "finance", "quant", "cfa"]):
            extracted = [
                "Quantitative Aptitude, Time-Value & Financial Math",
                "Probability, Hypothesis Testing & Time-Series Statistics",
                "Macroeconomics, Monetary Policy & Financial Markets",
                "Analytical SQL, Data Warehousing & Risk Metrics",
                "Algorithmic Thinking, Python & Cybersecurity Fundamentals",
                "Financial Derivatives, Valuation & Portfolio Optimization",
            ]
        elif any(k in hay for k in ["physics", "aai", "atc", "quantum"]):
            extracted = [
                "Vectors, Matrices & Differential Equations",
                "Mechanics, Oscillations & Wave Interference",
                "Electromagnetism & Modern Quantum Foundations",
                "Probability, Combinatorics & Analytical Geometry",
                "Signals, Fourier Transforms & Control Intuition",
                "Speed Accuracy Drills & Edge-Case Numerical Traps",
            ]
        else:
            extracted = [
                f"{exam_name}: Core Foundations & Terminology",
                f"{exam_name}: Mathematical & Analytical Models",
                f"{exam_name}: Core Problem-Solving Frameworks",
                f"{exam_name}: Applied Case Studies & Systems",
                f"{exam_name}: High-Yield Numerical & Edge-Case Drills",
                f"{exam_name}: Full Mock Strategy & Error Analysis",
            ]

    count = max(4, min(12, requested_concepts))
    chosen = extracted[:count]
    while len(chosen) < 4:
        chosen.append(f"{exam_name}: Advanced Practice Module {len(chosen) + 1}")

    modules: list[PlannedConceptModuleLLM] = []
    for idx, topic in enumerate(chosen):
        modules.append(
            PlannedConceptModuleLLM(
                title=topic,
                summary=f"First-principles mastery of {topic} tailored for {exam_name}, including derivations, numerical hand calculations, edge cases, and exam MCQs.",
                difficulty=min(5, 2 + (idx // 2)),
                estimated_minutes=90,
                prerequisite_indices=[idx - 1] if idx > 0 else [],
                exam_weightage="High-Yield Core" if idx < 4 else "Rank Booster",
            )
        )

    return ExamCourseBlueprintLLM(
        exam_name=exam_name,
        conducting_body="Official Exam Authority",
        category="Custom Exam Course",
        pattern_summary=(
            f"Structured first-principles preparation blueprint for {exam_name}. "
            "Covers core theoretical invariants, numerical problem solving, edge-case traps, and timed active recall."
        ),
        marking_scheme="Standard objective / analytical screening with accuracy-weighted scoring",
        application_window="Verify latest official notification",
        exam_date_window="Target upcoming exam cycle",
        official_portal_url="",
        study_strategy=(
            "Work strictly in topological prerequisite order: watch each concept in Interactive Video + Audio Mode, "
            "verify the hand calculation, run the code/visual intuition lab, and lock mastery via active MCQs & Feynman recall."
        ),
        high_yield_topics=chosen,
        roadmap_modules=modules,
    )


def _prewarm_intro_audio_best_effort(db: Session, concept_title: str, tagline: str) -> None:
    """Best-effort pre-warm of opening TTS narration clip into tts_cache so AV mode starts fast."""
    try:
        from app.routers.tts import TTS_CACHE_DIR, _synthesize_gemini_sync, _write_pcm_to_wav

        cfg = resolve_api_config(db)
        if not cfg["api_key_configured"]:
            return
        intro_text = f"Welcome to Audio-Visual Focus Mode for {concept_title}. {tagline}".strip()[:600]
        voice_id = "gemini:Charon"
        key_hash = hashlib.sha256(f"{voice_id}|1.05|{intro_text}".encode("utf-8")).hexdigest()[:24]
        wav_path = TTS_CACHE_DIR / f"{key_hash}.wav"
        if wav_path.exists() and wav_path.stat().st_size > 1000:
            return
        pcm = _synthesize_gemini_sync(cfg["api_key"], "Charon", intro_text)
        if pcm:
            _write_pcm_to_wav(pcm, wav_path)
    except Exception:
        # Never fail course generation if optional audio prefetch hits a rate limit or offline state
        return


def _run_exam_course_pipeline(
    job_id: int,
    session_factory: Callable[[], Session] = SessionLocal,
) -> None:
    db = session_factory()
    try:
        job = db.get(ExamCourseJob, job_id)
        if not job:
            return

        # STAGE 1: Understand request & extract full syllabus
        job.status = "extracting_syllabus"
        job.progress_pct = 8
        job.current_stage_message = (
            "Analyzing your exam request and extracting official syllabus, pattern & high-yield units..."
        )
        db.commit()

        sys_inst = (
            "You are a world-class Exam Curriculum Architect and First-Principles Professor. "
            "Given any user request about an exam (GATE, BARC, ISRO, DRDO, UPSC, RBI, SEBI, CAT, GRE, CFA, "
            "university finals, or custom technical certifications) and optional pasted syllabus notes, "
            "extract the accurate official syllabus, exam pattern, marking scheme, and design a clean, "
            "prerequisite-ordered first-principles course roadmap with 4 to 12 deep conceptual modules."
        )
        prompt = (
            f"User Exam Request: {job.user_request}\n"
            f"Target Timeline: {job.target_weeks} weeks\n"
            f"Desired Number of Deep Modules: {job.requested_concepts} (strictly between 4 and 12)\n"
            f"Optional Pasted Syllabus / Notes:\n{job.raw_syllabus_text[:8000]}\n\n"
            "Produce a comprehensive structured ExamCourseBlueprintLLM JSON:\n"
            "- exam_name: concise official name of the exam.\n"
            "- conducting_body, category, pattern_summary, marking_scheme, application_window, exam_date_window, official_portal_url.\n"
            "- study_strategy: actionable first-principles strategy tailored to the timeline.\n"
            "- high_yield_topics: ordered list of official syllabus topics.\n"
            f"- roadmap_modules: exactly {max(4, min(12, job.requested_concepts))} ordered modules progressing from foundations to advanced exam traps. "
            "For each module, set prerequisite_indices to indices (< current index) of prerequisite modules so the graph is a strict DAG."
        )

        blueprint, citations, _err = generate_structured(
            db=db,
            prompt=prompt,
            schema_cls=ExamCourseBlueprintLLM,
            tier="reasoning",
            use_google_search=job.use_live_web,
            system_instruction=sys_inst,
        )
        if blueprint is None:
            blueprint = _build_fallback_blueprint(
                job.user_request,
                job.raw_syllabus_text,
                job.requested_concepts,
            )

        job.exam_name = blueprint.exam_name
        job.conducting_body = blueprint.conducting_body
        job.syllabus_json = blueprint.model_dump_json()
        job.citations_json = json.dumps(citations)
        job.progress_pct = 24
        job.status = "building_roadmap"
        job.current_stage_message = (
            f"Syllabus extracted for {blueprint.exam_name}. Building prerequisite DAG roadmap ({len(blueprint.roadmap_modules)} modules)..."
        )
        db.commit()

        # Persist into IngestedDocument + TrackedExam
        doc = IngestedDocument(
            source_type="syllabus",
            title=blueprint.exam_name,
            raw_text=(
                f"Pattern: {blueprint.pattern_summary}\n"
                f"Marking: {blueprint.marking_scheme}\n"
                f"Strategy: {blueprint.study_strategy}"
            ),
            extracted_skills_json=json.dumps(blueprint.high_yield_topics),
        )
        db.add(doc)

        tracked = db.scalar(
            select(TrackedExam).where(TrackedExam.exam_name == blueprint.exam_name)
        )
        if not tracked:
            tracked = TrackedExam(
                exam_name=blueprint.exam_name,
                conducting_body=blueprint.conducting_body,
                category=blueprint.category,
                eligibility_match="Auto-extracted from your custom exam course request",
                application_start=blueprint.application_window,
                application_deadline=blueprint.application_window,
                exam_date=blueprint.exam_date_window,
                official_portal_url=blueprint.official_portal_url,
                syllabus_topics_json=json.dumps(blueprint.high_yield_topics),
                decision_status="target",
                notes=blueprint.study_strategy,
            )
            db.add(tracked)
            db.flush()
        else:
            tracked.syllabus_topics_json = json.dumps(blueprint.high_yield_topics)
            tracked.notes = blueprint.study_strategy
        job.tracked_exam_id = tracked.id

        # STAGE 2: Create dedicated Track + ConceptNodes + acyclic ConceptEdges
        track_slug = _unique_slug(db, Track, f"exam-{blueprint.exam_name}")
        track = Track(
            slug=track_slug,
            title=f"Exam Course: {blueprint.exam_name}",
            priority_weight=10,
            phase=4,
            target_completion_week=max(1, min(52, job.target_weeks)),
            description=f"{blueprint.pattern_summary} ({blueprint.marking_scheme})",
        )
        db.add(track)
        db.flush()
        job.track_id = track.id

        created_nodes: list[ConceptNode] = []
        for idx, mod in enumerate(blueprint.roadmap_modules):
            c_slug = _unique_slug(db, ConceptNode, f"{blueprint.exam_name}-{mod.title}")
            node = ConceptNode(
                track_id=track.id,
                slug=c_slug,
                title=mod.title,
                difficulty=mod.difficulty,
                estimated_minutes=mod.estimated_minutes,
                mastery_score=0.0,
                status="available" if idx == 0 or not mod.prerequisite_indices else "available",
                is_critical_path=True,
            )
            db.add(node)
            db.flush()
            created_nodes.append(node)

        # Wire prerequisite DAG edges strictly forward (prereq_idx < idx guarantees acyclicity)
        for idx, mod in enumerate(blueprint.roadmap_modules):
            prereqs = [p for p in mod.prerequisite_indices if 0 <= p < idx]
            if not prereqs and idx > 0:
                prereqs = [idx - 1]
            for p_idx in prereqs[:2]:
                edge = ConceptEdge(
                    prerequisite_id=created_nodes[p_idx].id,
                    dependent_id=created_nodes[idx].id,
                    relation_type="hard_prereq",
                )
                db.add(edge)

        replan = ReplanLog(
            triggered_by="exam_course_builder",
            summary_diff_text=(
                f"Built autonomous exam course '{blueprint.exam_name}' ({len(created_nodes)} first-principles modules, "
                f"{job.target_weeks}-week target) with full Video/Audio/Text lessons."
            ),
            changes_json=json.dumps([{"track_id": track.id, "concept_ids": [n.id for n in created_nodes]}]),
            deadline_risk_level="on_track",
        )
        db.add(replan)

        job.total_concepts = len(created_nodes)
        job.completed_concepts = 0
        job.created_concept_ids_json = json.dumps([n.id for n in created_nodes])
        job.status = "generating_lessons"
        job.progress_pct = 35
        job.current_stage_message = (
            f"Roadmap ready! Generating {len(created_nodes)} full Video/Audio/Text lessons in depth..."
        )
        db.commit()

        # STAGE 3: Deep Lesson Generation (one concept at a time, persisted incrementally)
        exam_ctx = (
            f"Exam: {blueprint.exam_name} ({blueprint.conducting_body}). "
            f"Pattern: {blueprint.pattern_summary}. Marking: {blueprint.marking_scheme}. "
            f"Strategy: {blueprint.study_strategy}."
        )
        generated_taglines: list[tuple[str, str]] = []
        total = max(1, len(created_nodes))

        for idx, node in enumerate(created_nodes, start=1):
            job.current_stage_message = (
                f"Crafting deep lesson {idx}/{total}: {node.title} "
                "(derivations, hand-calc, NumPy code, interactive visual & MCQs)..."
            )
            job.progress_pct = 35 + int(((idx - 1) / total) * 50)
            db.commit()

            lesson_bundle = get_or_generate_lesson(
                db=db,
                concept_id=node.id,
                force_refresh=True,
                use_live_web=job.use_live_web,
                exam_context=exam_ctx,
            )
            tagline = str(lesson_bundle.get("lesson", {}).get("tagline", ""))
            generated_taglines.append((node.title, tagline))

            job.completed_concepts = idx
            job.progress_pct = 35 + int((idx / total) * 50)
            db.commit()

        # STAGE 4: Optional best-effort TTS audio pre-warming for instant AV Video+Audio playback
        if job.prewarm_audio:
            job.status = "prewarming_audio"
            job.progress_pct = 90
            job.current_stage_message = (
                "Pre-warming Studio narrator audio for instant Video + Audio lesson playback..."
            )
            db.commit()
            for title, tagline in generated_taglines[:4]:
                _prewarm_intro_audio_best_effort(db, title, tagline)

        # STAGE 5: Complete!
        job.status = "completed"
        job.progress_pct = 100
        job.completed_at = datetime.now(timezone.utc)
        job.current_stage_message = (
            f"Course ready! {len(created_nodes)} full Video/Audio/Text lessons + Roadmap built for {blueprint.exam_name}."
        )
        db.commit()
    except Exception as exc:
        try:
            job = db.get(ExamCourseJob, job_id)
            if job:
                job.status = "failed"
                job.error_message = str(exc)[:1000]
                job.current_stage_message = f"Course build paused due to an error: {str(exc)[:180]}"
                db.commit()
        except Exception:
            pass
    finally:
        db.close()


def create_and_start_exam_course_job(
    db: Session,
    user_request: str,
    raw_syllabus_text: str = "",
    target_weeks: int = 8,
    requested_concepts: int = 6,
    use_live_web: bool = True,
    prewarm_audio: bool = True,
    run_sync: bool = False,
    session_factory: Callable[[], Session] = SessionLocal,
) -> ExamCourseJob:
    job = ExamCourseJob(
        user_request=user_request.strip(),
        raw_syllabus_text=raw_syllabus_text.strip(),
        exam_name=user_request.strip()[:100] or "Custom Exam Course",
        target_weeks=max(1, min(52, target_weeks)),
        requested_concepts=max(4, min(12, requested_concepts)),
        use_live_web=use_live_web,
        prewarm_audio=prewarm_audio,
        status="queued",
        progress_pct=3,
        current_stage_message="Queued — starting deep syllabus analysis & course builder in background...",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    if run_sync:
        _run_exam_course_pipeline(job.id, session_factory=session_factory)
        db.refresh(job)
    elif not os.environ.get("VERCEL"):
        t = threading.Thread(
            target=_run_exam_course_pipeline,
            args=(job.id, session_factory),
            daemon=True,
            name=f"exam-course-job-{job.id}",
        )
        t.start()

    return job


def advance_exam_course_job_step(db: Session, job_id: int) -> ExamCourseJob | None:
    """Serverless-safe incremental step driver (1 stage or 1 lesson per HTTP call)."""
    job = db.get(ExamCourseJob, job_id)
    if not job or job.status in ("completed", "failed"):
        return job

    try:
        # Step A: Extract syllabus & build roadmap DAG if not yet created
        if not job.track_id:
            job.status = "extracting_syllabus"
            job.progress_pct = 12
            job.current_stage_message = "Extracting official syllabus & designing prerequisite roadmap..."
            db.commit()

            blueprint, citations, _err = generate_structured(
                db=db,
                prompt=(
                    f"User Exam Request: {job.user_request}\n"
                    f"Target Timeline: {job.target_weeks} weeks\n"
                    f"Desired Number of Deep Modules: {job.requested_concepts}\n"
                    f"Optional Pasted Syllabus:\n{job.raw_syllabus_text[:8000]}"
                ),
                schema_cls=ExamCourseBlueprintLLM,
                tier="reasoning",
                use_google_search=job.use_live_web,
            )
            if blueprint is None:
                blueprint = _build_fallback_blueprint(
                    job.user_request, job.raw_syllabus_text, job.requested_concepts
                )

            job.exam_name = blueprint.exam_name
            job.conducting_body = blueprint.conducting_body
            job.syllabus_json = blueprint.model_dump_json()
            job.citations_json = json.dumps(citations)

            doc = IngestedDocument(
                source_type="syllabus",
                title=blueprint.exam_name,
                raw_text=f"Pattern: {blueprint.pattern_summary}\nStrategy: {blueprint.study_strategy}",
                extracted_skills_json=json.dumps(blueprint.high_yield_topics),
            )
            db.add(doc)

            tracked = db.scalar(select(TrackedExam).where(TrackedExam.exam_name == blueprint.exam_name))
            if not tracked:
                tracked = TrackedExam(
                    exam_name=blueprint.exam_name,
                    conducting_body=blueprint.conducting_body,
                    category=blueprint.category,
                    eligibility_match="Auto-extracted from custom exam course request",
                    application_start=blueprint.application_window,
                    application_deadline=blueprint.application_window,
                    exam_date=blueprint.exam_date_window,
                    official_portal_url=blueprint.official_portal_url,
                    syllabus_topics_json=json.dumps(blueprint.high_yield_topics),
                    decision_status="target",
                    notes=blueprint.study_strategy,
                )
                db.add(tracked)
                db.flush()
            job.tracked_exam_id = tracked.id

            track = Track(
                slug=_unique_slug(db, Track, f"exam-{blueprint.exam_name}"),
                title=f"Exam Course: {blueprint.exam_name}",
                priority_weight=10,
                phase=4,
                target_completion_week=max(1, min(52, job.target_weeks)),
                description=f"{blueprint.pattern_summary} ({blueprint.marking_scheme})",
            )
            db.add(track)
            db.flush()
            job.track_id = track.id

            created_nodes: list[ConceptNode] = []
            for idx, mod in enumerate(blueprint.roadmap_modules):
                node = ConceptNode(
                    track_id=track.id,
                    slug=_unique_slug(db, ConceptNode, f"{blueprint.exam_name}-{mod.title}"),
                    title=mod.title,
                    difficulty=mod.difficulty,
                    estimated_minutes=mod.estimated_minutes,
                    mastery_score=0.0,
                    status="available",
                    is_critical_path=True,
                )
                db.add(node)
                db.flush()
                created_nodes.append(node)

            for idx, mod in enumerate(blueprint.roadmap_modules):
                prereqs = [p for p in mod.prerequisite_indices if 0 <= p < idx]
                if not prereqs and idx > 0:
                    prereqs = [idx - 1]
                for p_idx in prereqs[:2]:
                    db.add(
                        ConceptEdge(
                            prerequisite_id=created_nodes[p_idx].id,
                            dependent_id=created_nodes[idx].id,
                            relation_type="hard_prereq",
                        )
                    )

            job.total_concepts = len(created_nodes)
            job.completed_concepts = 0
            job.created_concept_ids_json = json.dumps([n.id for n in created_nodes])
            job.status = "generating_lessons"
            job.progress_pct = 35
            job.current_stage_message = f"Roadmap ready! Generating {len(created_nodes)} deep Video/Audio/Text lessons..."
            db.commit()
            db.refresh(job)
            return job

        # Step B: Generate next missing ConceptNode lesson
        concept_ids: list[int] = json.loads(job.created_concept_ids_json or "[]")
        ready_ids = set(
            db.scalars(
                select(LessonArtifact.concept_id).where(LessonArtifact.concept_id.in_(concept_ids))
            ).all()
        )
        next_cid = next((cid for cid in concept_ids if cid not in ready_ids), None)
        if next_cid is not None:
            node = db.get(ConceptNode, next_cid)
            syl = json.loads(job.syllabus_json or "{}")
            exam_ctx = f"Exam: {job.exam_name} ({job.conducting_body}). Pattern: {syl.get('pattern_summary', '')}."
            if node:
                get_or_generate_lesson(
                    db=db,
                    concept_id=node.id,
                    force_refresh=True,
                    use_live_web=job.use_live_web,
                    exam_context=exam_ctx,
                )
            done_count = len(ready_ids) + 1
            total = max(1, len(concept_ids))
            job.completed_concepts = done_count
            job.progress_pct = 35 + int((done_count / total) * 60)
            if done_count >= total:
                job.status = "completed"
                job.progress_pct = 100
                job.completed_at = datetime.now(timezone.utc)
                job.current_stage_message = (
                    f"Course ready! {total} full Video/Audio/Text lessons + Roadmap built for {job.exam_name}."
                )
            else:
                next_node = db.get(ConceptNode, concept_ids[done_count])
                job.current_stage_message = (
                    f"Lesson {done_count}/{total} ready. Next: {next_node.title if next_node else 'Module'}..."
                )
            db.commit()
            db.refresh(job)
            return job

        job.status = "completed"
        job.progress_pct = 100
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(job)
        return job
    except Exception as exc:
        job.status = "failed"
        job.error_message = str(exc)[:1000]
        job.current_stage_message = f"Course build error: {str(exc)[:180]}"
        db.commit()
        db.refresh(job)
        return job


def serialize_exam_course_job(db: Session, job: ExamCourseJob) -> dict[str, Any]:
    concept_ids: list[int] = json.loads(job.created_concept_ids_json or "[]")
    concepts_out: list[dict[str, Any]] = []
    if concept_ids:
        nodes = list(db.scalars(select(ConceptNode).where(ConceptNode.id.in_(concept_ids))).all())
        node_map = {n.id: n for n in nodes}
        ready_lesson_ids = set(
            db.scalars(
                select(LessonArtifact.concept_id).where(LessonArtifact.concept_id.in_(concept_ids))
            ).all()
        )
        for cid in concept_ids:
            n = node_map.get(cid)
            if n:
                concepts_out.append(
                    {
                        "id": n.id,
                        "title": n.title,
                        "difficulty": n.difficulty,
                        "estimated_minutes": n.estimated_minutes,
                        "mastery_score": n.mastery_score,
                        "has_lesson": n.id in ready_lesson_ids,
                    }
                )

    return {
        "id": job.id,
        "driver": "serverless_step" if os.environ.get("VERCEL") else "background_thread",
        "user_request": job.user_request,
        "exam_name": job.exam_name,
        "conducting_body": job.conducting_body,
        "target_weeks": job.target_weeks,
        "requested_concepts": job.requested_concepts,
        "status": job.status,
        "progress_pct": job.progress_pct,
        "current_stage_message": job.current_stage_message,
        "total_concepts": job.total_concepts,
        "completed_concepts": job.completed_concepts,
        "track_id": job.track_id,
        "tracked_exam_id": job.tracked_exam_id,
        "concepts": concepts_out,
        "syllabus": json.loads(job.syllabus_json or "{}"),
        "citations": json.loads(job.citations_json or "[]"),
        "error_message": job.error_message,
        "created_at": job.created_at.isoformat() if job.created_at else "",
        "updated_at": job.updated_at.isoformat() if job.updated_at else "",
        "completed_at": job.completed_at.isoformat() if job.completed_at else None,
    }


def list_exam_course_jobs(db: Session, limit: int = 12) -> list[dict[str, Any]]:
    jobs = list(
        db.scalars(select(ExamCourseJob).order_by(desc(ExamCourseJob.id)).limit(limit)).all()
    )
    return [serialize_exam_course_job(db, j) for j in jobs]

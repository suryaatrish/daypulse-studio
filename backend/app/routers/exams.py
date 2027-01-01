from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import now_ist
from app.db.database import get_db
from app.db.models import (
    ConceptNode,
    ExamCourseJob,
    IngestedDocument,
    QuizAndFeynmanAttempt,
    ReplanLog,
    StudyBlock,
    TrackedExam,
)
from app.services.exam_course_service import (
    advance_exam_course_job_step,
    create_and_start_exam_course_job,
    list_exam_course_jobs,
    serialize_exam_course_job,
)
from app.schemas.career_exams import (
    ExamMockGenerateRequest,
    ExamMockSubmitRequest,
    ExamSyllabusFetchRequest,
)
from app.services.llm_service import generate_structured
from app.services.replanner_service import compute_readiness_and_deadline_risk

router = APIRouter(prefix="/api/exams", tags=["govt & technical exam engine"])


EXAM_PRESETS: dict[str, dict[str, Any]] = {
    "BARC OCES / DGFS (CSE & AI)": {
        "category": "Scientist / Engineer Officer",
        "topics": [
            "Data Structures & Graph Algorithms",
            "Operating Systems (Paging, Semaphores, Deadlocks)",
            "DBMS (B+ Trees, Normalization, MVCC Transactions)",
            "Computer Networks (TCP Flow/Congestion, Subnetting)",
            "Discrete Math, Probability & Linear Algebra",
        ],
    },
    "ISRO ICRB / DRDO Scientist-B (CS)": {
        "category": "Scientist-B Technical",
        "topics": [
            "COA (Cache Mapping, Pipelining Hazards, IEEE-754)",
            "Operating Systems & Concurrency",
            "Algorithms & Time-Complexity Recurrences",
            "DBMS, SQL Relational Algebra & Indexing",
            "Engineering Maths (Eigenvalues, Calculus, Probability)",
        ],
    },
    "NIC Scientist-B / Scientific Officer": {
        "category": "Govt IT & Cybersecurity",
        "topics": [
            "Python, Data Structures & OOP",
            "Computer Networks, TLS & Network Security / Anomaly Detection",
            "DBMS & Analytical SQL",
            "Operating Systems & Cloud/Linux Essentials",
        ],
    },
    "SEBI Grade A (IT) / RBI Grade B": {
        "category": "Financial Regulator Technical / High-Pay Grade",
        "topics": [
            "SQL Window Functions, Joins & Data Warehousing",
            "Python, Algorithms & Software Engineering",
            "Statistics, Hypothesis Testing, Regression & Risk Metrics",
            "Cybersecurity, Fraud/Anomaly Detection & Networking",
        ],
    },
    "AAI ATC / SSC CGL (Quant & Physics/Math)": {
        "category": "Open High-Pay Technical & General Govt",
        "topics": [
            "Linear Algebra, Calculus & Differential Equations",
            "Probability, Combinatorics & Quantitative Aptitude",
            "Complex Numbers, Vectors & Wave Mechanics",
        ],
    },
}


class SyllabusBreakdownLLM(BaseModel):
    exam_name: str
    pattern_summary: str
    high_yield_topics: list[str] = Field(min_length=4, max_length=10)
    first_principles_study_strategy: str


class MockQuestionItem(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str


class MockQuestionListLLM(BaseModel):
    questions: list[MockQuestionItem] = Field(min_length=3)


@router.get("/catalog")
def get_exams_catalog(db: Session = Depends(get_db)) -> dict[str, Any]:
    ingested_syllabi = list(
        db.scalars(
            select(IngestedDocument)
            .where(IngestedDocument.source_type == "syllabus")
            .order_by(desc(IngestedDocument.id))
            .limit(10)
        ).all()
    )
    attempts = list(
        db.scalars(
            select(QuizAndFeynmanAttempt)
            .where(QuizAndFeynmanAttempt.attempt_type == "exam_mock")
            .order_by(desc(QuizAndFeynmanAttempt.id))
            .limit(20)
        ).all()
    )

    weak_error_log = []
    for a in attempts:
        fb = json.loads(a.grading_feedback_json or "{}")
        if a.score_pct < 75.0 or fb.get("wrong_items"):
            weak_error_log.append({
                "attempt_id": a.id,
                "exam_name": fb.get("exam_name", "Technical Exam"),
                "topic": fb.get("topic", "Core Topic"),
                "score_pct": a.score_pct,
                "wrong_items": fb.get("wrong_items", []),
                "created_at": a.created_at.isoformat(),
            })

    return {
        "presets": EXAM_PRESETS,
        "ingested_syllabi": [
            {
                "id": d.id,
                "title": d.title,
                "topics": json.loads(d.extracted_skills_json or "[]"),
                "summary": d.raw_text[:800],
            }
            for d in ingested_syllabi
        ],
        "recent_mocks": [
            {
                "id": a.id,
                "score_pct": a.score_pct,
                "meta": json.loads(a.grading_feedback_json or "{}"),
                "created_at": a.created_at.isoformat(),
            }
            for a in attempts[:10]
        ],
        "weak_topic_error_log": weak_error_log,
        "tracked_exams": [
            {
                "id": ex.id,
                "exam_name": ex.exam_name,
                "conducting_body": ex.conducting_body,
                "category": ex.category,
                "eligibility_match": ex.eligibility_match,
                "application_start": ex.application_start,
                "application_deadline": ex.application_deadline,
                "exam_date": ex.exam_date,
                "interview_or_stage2_date": ex.interview_or_stage2_date,
                "pay_grade_or_ctc": ex.pay_grade_or_ctc,
                "official_portal_url": ex.official_portal_url,
                "syllabus_topics": json.loads(ex.syllabus_topics_json or "[]"),
                "decision_status": ex.decision_status,
                "notes": ex.notes,
            }
            for ex in db.scalars(select(TrackedExam).order_by(TrackedExam.id.asc())).all()
        ],
    }


class TrackedExamStatusUpdate(BaseModel):
    decision_status: str


@router.patch("/tracked/{exam_id}")
def update_tracked_exam_status(
    exam_id: int,
    payload: TrackedExamStatusUpdate,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    ex = db.get(TrackedExam, exam_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Tracked exam not found")
    ex.decision_status = payload.decision_status
    db.commit()
    return {"id": ex.id, "exam_name": ex.exam_name, "decision_status": ex.decision_status}


@router.post("/fetch-syllabus")
def fetch_live_exam_syllabus(
    payload: ExamSyllabusFetchRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    llm_res, citations, err = generate_structured(
        db=db,
        prompt=(
            f"Fetch and structure the latest official technical syllabus, exam pattern, marking scheme, and highest-yield "
            f"first-principles topics for '{payload.exam_name}'.\n"
            f"Additional pasted notes (if any): {payload.raw_syllabus_text[:4000]}"
        ),
        schema_cls=SyllabusBreakdownLLM,
        tier="reasoning",
        use_google_search=payload.use_live_web,
    )

    if llm_res is None:
        preset = EXAM_PRESETS.get(payload.exam_name) or next(iter(EXAM_PRESETS.values()))
        topics = preset["topics"]
        if payload.raw_syllabus_text.strip():
            extra = [ln.strip(" -•*") for ln in payload.raw_syllabus_text.splitlines() if len(ln.strip()) > 6][:6]
            if extra:
                topics = extra
        llm_res = SyllabusBreakdownLLM(
            exam_name=payload.exam_name,
            pattern_summary="Objective numerical & conceptual screening (+3 / -1 negative marking standard) followed by deep technical interview.",
            high_yield_topics=topics,
            first_principles_study_strategy=(
                "Prioritize speed without guessing: master exact OS/DBMS/CN/DSA & Linear Algebra/Probability invariants first, "
                "drill 25-minute timed mocks, and push every <65% weak topic directly into tomorrow's remediation queue."
            ),
        )

    doc = IngestedDocument(
        source_type="syllabus",
        title=llm_res.exam_name,
        raw_text=f"{llm_res.pattern_summary}\n\nStrategy: {llm_res.first_principles_study_strategy}",
        extracted_skills_json=json.dumps(llm_res.high_yield_topics),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    return {
        "document_id": doc.id,
        "syllabus": llm_res.model_dump(),
        "web_citations": citations,
        "llm_warning": err,
    }


@router.post("/generate-mock")
def generate_exam_mock_questions(
    payload: ExamMockGenerateRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    llm_q, _c, _e = generate_structured(
        db=db,
        prompt=(
            f"Generate {payload.num_questions} GATE / BARC / ISRO / SEBI standard conceptual & numerical MCQs "
            f"for exam '{payload.exam_name}' on topic '{payload.topic}'. Include exact step-by-step explanations."
        ),
        schema_cls=MockQuestionListLLM,
        tier="fast",
    )

    if llm_q is not None:
        qs = [q.model_dump() for q in llm_q.questions[: payload.num_questions]]
    else:
        base_bank = [
            {
                "question": f"[{payload.exam_name} — {payload.topic}] A 4-way set-associative cache of total size 64 KB has 64-byte cache lines on a 32-bit physical address CPU. How many bits are in the Tag field?",
                "options": ["18 bits", "16 bits", "20 bits", "14 bits"],
                "correct_index": 0,
                "explanation": "64 KB / 64 B = 1024 lines -> 1024 / 4 = 256 sets (8 index bits) + 6 byte-offset bits -> Tag = 32 - 8 - 6 = 18 bits.",
            },
            {
                "question": f"[{payload.exam_name} — {payload.topic}] A 3x3 real symmetric matrix A has trace Tr(A) = 9, determinant det(A) = 24, and one eigenvalue lambda_1 = 2. What are the remaining two eigenvalues?",
                "options": ["3 and 4", "1 and 6", "2 and 5", "-3 and -4"],
                "correct_index": 0,
                "explanation": "lambda_2 + lambda_3 = 9 - 2 = 7 and lambda_2 * lambda_3 = 24 / 2 = 12 -> roots of t^2 - 7t + 12 = 0 are 3 and 4.",
            },
            {
                "question": f"[{payload.exam_name} — {payload.topic}] In DBMS B+ Tree indexing of order p = 100, roughly how many block accesses are required to search among N = 1,000,000 keys?",
                "options": ["3 to 4 block accesses (ceil(log_{50..100}(10^6)))", "500 block accesses", "10,000 block accesses", "log_2(10^6) = 20 disk seeks"],
                "correct_index": 0,
                "explanation": "High fanout (~50-100 children per internal node) keeps B+ tree height at 3-4 levels for 10^6 keys.",
            },
            {
                "question": f"[{payload.exam_name} — {payload.topic}] In TCP Reno congestion control, if ssthresh = 16 MSS and a triple duplicate ACK occurs at cwnd = 24 MSS, what is the new cwnd under Fast Recovery?",
                "options": ["12 MSS (ssthresh set to 12 MSS)", "1 MSS (slow start reset)", "23 MSS", "16 MSS"],
                "correct_index": 0,
                "explanation": "Triple duplicate ACK triggers multiplicative decrease: ssthresh = cwnd / 2 = 12 MSS and cwnd = 12 MSS (unlike timeout which drops cwnd to 1 MSS).",
            },
            {
                "question": f"[{payload.exam_name} — {payload.topic}] Given binary hypothesis test with Type-I error alpha = 0.05 and Type-II error beta = 0.15, what is the statistical Power of the test?",
                "options": ["0.85", "0.95", "0.20", "0.75"],
                "correct_index": 0,
                "explanation": "Statistical Power = P(reject H_0 | H_1 true) = 1 - beta = 1 - 0.15 = 0.85.",
            },
        ]
        qs = base_bank[: payload.num_questions]

    return {
        "exam_name": payload.exam_name,
        "topic": payload.topic,
        "time_limit_seconds": len(qs) * 120,
        "questions": qs,
    }


@router.post("/submit-mock")
def submit_exam_mock(
    payload: ExamMockSubmitRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    correct = 0
    wrong_items = []
    graded = []
    for idx, q in enumerate(payload.questions):
        sel = payload.selected_indices[idx] if idx < len(payload.selected_indices) else -1
        c_idx = int(q.get("correct_index", 0))
        ok = sel == c_idx
        if ok:
            correct += 1
        else:
            wrong_items.append({
                "question": q.get("question", ""),
                "selected": sel,
                "correct_index": c_idx,
                "explanation": q.get("explanation", ""),
            })
        graded.append({**q, "selected": sel, "correct": ok})

    score_pct = round(100.0 * correct / max(1, len(payload.questions)), 1)
    exam_node = db.scalar(select(ConceptNode).where(ConceptNode.slug == "exam-sprint-scientist-govt"))

    meta = {
        "exam_name": payload.exam_name,
        "topic": payload.topic,
        "time_taken_seconds": payload.time_taken_seconds,
        "wrong_items": wrong_items,
    }
    att = QuizAndFeynmanAttempt(
        concept_id=exam_node.id if exam_node else None,
        attempt_type="exam_mock",
        questions_json=json.dumps(payload.questions),
        user_answers_json=json.dumps(payload.selected_indices),
        grading_feedback_json=json.dumps(meta),
        score_pct=score_pct,
    )
    db.add(att)

    replan_summary = None
    if score_pct < 65.0:
        tomorrow_str = (now_ist().date() + timedelta(days=1)).strftime("%Y-%m-%d")
        rem_b = StudyBlock(
            scheduled_date=tomorrow_str,
            start_time="17:20",
            end_time="18:00",
            duration_minutes=40,
            block_type="remediation",
            concept_id=exam_node.id if exam_node else None,
            title=f"Exam Error-Log Remediation ({payload.exam_name}): {payload.topic}",
            action_payload_json=json.dumps({"href": "/exams", "topic": payload.topic}),
            status="pending",
            energy_tag="Medium",
        )
        db.add(rem_b)
        gauges = compute_readiness_and_deadline_risk(db)
        rlog = ReplanLog(
            triggered_by="exam_weakness",
            summary_diff_text=(
                f"Exam Mock Weakness ({payload.exam_name} — {payload.topic}: {score_pct}% < 65%): "
                f"Logged {len(wrong_items)} error items and injected a 40m remediation drill on {tomorrow_str}."
            ),
            changes_json=json.dumps([{"type": "exam_remediation", "date": tomorrow_str, "title": rem_b.title}]),
            deadline_risk_level=gauges["deadline_risk_level"],
        )
        db.add(rlog)
        replan_summary = rlog.summary_diff_text

    db.commit()
    return {
        "attempt_id": att.id,
        "score_pct": score_pct,
        "correct": correct,
        "total": len(payload.questions),
        "graded_questions": graded,
        "replan_triggered": replan_summary,
    }


class ExamCourseJobCreateRequest(BaseModel):
    user_request: str = Field(..., min_length=3, max_length=2000)
    raw_syllabus_text: str = Field(default="", max_length=20000)
    target_weeks: int = Field(default=8, ge=1, le=52)
    requested_concepts: int = Field(default=6, ge=4, le=12)
    use_live_web: bool = Field(default=True)
    prewarm_audio: bool = Field(default=True)


@router.post("/course-jobs")
def start_exam_course_job(
    payload: ExamCourseJobCreateRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    job = create_and_start_exam_course_job(
        db=db,
        user_request=payload.user_request,
        raw_syllabus_text=payload.raw_syllabus_text,
        target_weeks=payload.target_weeks,
        requested_concepts=payload.requested_concepts,
        use_live_web=payload.use_live_web,
        prewarm_audio=payload.prewarm_audio,
    )
    return {
        "job": serialize_exam_course_job(db, job),
        "notice": "Background exam course preparation started. You can keep using the app — we will notify you as lessons and the roadmap finish.",
    }


@router.get("/course-jobs")
def get_exam_course_jobs(db: Session = Depends(get_db)) -> dict[str, Any]:
    jobs = list_exam_course_jobs(db, limit=15)
    active = [j for j in jobs if j["status"] not in ("completed", "failed")]
    return {
        "jobs": jobs,
        "active_count": len(active),
    }


@router.get("/course-jobs/{job_id}")
def get_exam_course_job(job_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    job = db.get(ExamCourseJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Exam course job not found")
    return {"job": serialize_exam_course_job(db, job)}


@router.post("/course-jobs/{job_id}/advance")
def advance_exam_course_job(job_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    job = advance_exam_course_job_step(db, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Exam course job not found")
    return {"job": serialize_exam_course_job(db, job)}


@router.delete("/course-jobs/{job_id}")
def delete_exam_course_job(job_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    job = db.get(ExamCourseJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Exam course job not found")
    db.delete(job)
    db.commit()
    return {"deleted": True, "id": job_id}

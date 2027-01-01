from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import ArenaProblem, CodeSubmission
from app.db.seed import BANKING_SQL_SCHEMA, BANKING_SQL_SEED
from app.schemas.arena import (
    GenerateArenaProblemRequest,
    SandboxRunRequest,
    SandboxRunResponse,
)
from app.services.llm_service import generate_structured
from app.services.mastery_service import update_concept_mastery_and_sm2
from app.services.problem_importer import import_all_public_problem_banks
from app.services.replanner_service import handle_closed_loop_session_outcome
from app.services.sandbox_runner import run_python_sandbox, run_sql_sandbox

router = APIRouter(prefix="/api/arena", tags=["coding & sql interview arena"])


class GeneratedPythonProblemLLM(BaseModel):
    title: str
    description_md: str
    entry_fn: str
    starter_code: str
    hints: list[str] = Field(min_length=3, max_length=3)
    tests: list[dict[str, Any]] = Field(min_length=3)


@router.get("/stats")
def get_arena_stats(db: Session = Depends(get_db)) -> dict[str, Any]:
    probs = list(db.scalars(select(ArenaProblem)).all())
    by_cat: dict[str, int] = {}
    py_cnt = 0
    sql_cnt = 0
    for p in probs:
        by_cat[p.category] = by_cat.get(p.category, 0) + 1
        if p.language == "python":
            py_cnt += 1
        else:
            sql_cnt += 1
    subs = list(db.scalars(select(CodeSubmission)).all())
    solved_ids = {
        s.problem_id for s in subs if s.problem_id is not None and s.total_tests > 0 and s.passed_tests == s.total_tests
    }
    return {
        "total_problems": len(probs),
        "python_count": py_cnt,
        "sql_count": sql_cnt,
        "solved_count": len(solved_ids),
        "by_category": by_cat,
    }


@router.post("/import-public")
def trigger_public_problem_import(
    cf_limit: int = Query(default=600, ge=50, le=2000),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return import_all_public_problem_banks(db, cf_limit=cf_limit)


@router.get("/problems")
def list_arena_problems(
    language: str | None = Query(default=None),
    category: str | None = Query(default=None),
    difficulty: str | None = Query(default=None),
    concept_id: int | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(ArenaProblem).order_by(ArenaProblem.id.asc())
    if language:
        stmt = stmt.where(ArenaProblem.language == language)
    if category:
        stmt = stmt.where(ArenaProblem.category == category)
    if difficulty:
        stmt = stmt.where(ArenaProblem.difficulty == difficulty)
    if concept_id is not None:
        stmt = stmt.where(ArenaProblem.concept_id == concept_id)
    if search and search.strip():
        q_like = f"%{search.strip()}%"
        stmt = stmt.where(
            ArenaProblem.title.ilike(q_like)
            | ArenaProblem.description_md.ilike(q_like)
            | ArenaProblem.category.ilike(q_like)
        )

    stmt = stmt.offset(offset).limit(limit)
    problems = list(db.scalars(stmt).all())
    subs = list(db.scalars(select(CodeSubmission).order_by(desc(CodeSubmission.id))).all())
    best_by_prob: dict[int, str] = {}
    for s in subs:
        if s.problem_id is None:
            continue
        is_solved = s.total_tests > 0 and s.passed_tests == s.total_tests
        if is_solved:
            best_by_prob[s.problem_id] = "solved"
        elif s.problem_id not in best_by_prob:
            best_by_prob[s.problem_id] = "attempted"

    return [
        {
            "id": p.id,
            "slug": p.slug,
            "title": p.title,
            "language": p.language,
            "category": p.category,
            "difficulty": p.difficulty,
            "concept_id": p.concept_id,
            "time_limit_minutes": p.time_limit_minutes,
            "solve_status": best_by_prob.get(p.id, "unsolved"),
        }
        for p in problems
    ]


@router.get("/problems/{problem_id}")
def get_arena_problem(problem_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    prob = db.get(ArenaProblem, problem_id)
    if not prob:
        raise HTTPException(status_code=404, detail="Arena problem not found")

    spec = json.loads(prob.test_spec_json or "{}")
    latest_sub = db.scalar(
        select(CodeSubmission)
        .where(CodeSubmission.problem_id == prob.id)
        .order_by(desc(CodeSubmission.id))
        .limit(1)
    )

    return {
        "id": prob.id,
        "slug": prob.slug,
        "title": prob.title,
        "language": prob.language,
        "category": prob.category,
        "difficulty": prob.difficulty,
        "concept_id": prob.concept_id,
        "description_md": prob.description_md,
        "starter_code": prob.starter_code,
        "hints": json.loads(prob.hints_json or "[]"),
        "time_limit_minutes": prob.time_limit_minutes,
        "schema_preview": spec.get("schema_sql", "") if prob.language == "sql" else "",
        "expects_plot": bool(spec.get("expects_plot", False)),
        "latest_submission_code": latest_sub.code if latest_sub else None,
    }


@router.post("/run", response_model=SandboxRunResponse)
def execute_sandbox_submission(
    payload: SandboxRunRequest,
    submit_grade: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> SandboxRunResponse:
    test_spec: dict[str, Any] = {}
    prob: ArenaProblem | None = None
    if payload.problem_id is not None:
        prob = db.get(ArenaProblem, payload.problem_id)
        if not prob:
            raise HTTPException(status_code=404, detail="Problem not found")
        test_spec = json.loads(prob.test_spec_json or "{}")

    if payload.language == "python":
        res = run_python_sandbox(payload.code, test_spec=test_spec)
    else:
        if not test_spec:
            test_spec = {"schema_sql": BANKING_SQL_SCHEMA, "seed_sql": BANKING_SQL_SEED}
        res = run_sql_sandbox(payload.code, test_spec=test_spec)

    sub = CodeSubmission(
        problem_id=prob.id if prob else None,
        language=payload.language,
        code=payload.code,
        passed_tests=res["passed_tests"],
        total_tests=res["total_tests"],
        runtime_ms=res["runtime_ms"],
        stdout=res["stdout"],
        stderr=res["stderr"],
        plot_base64=res.get("plot_base64"),
    )
    db.add(sub)
    db.flush()

    mastery_info: dict[str, Any] | None = None
    if submit_grade and prob and prob.concept_id and res["total_tests"] > 0:
        pass_pct = round(100.0 * res["passed_tests"] / res["total_tests"], 2)
        # Only update mastery automatically on full pass OR explicit graded multi-test attempt
        if res["all_passed"]:
            mastery_info = update_concept_mastery_and_sm2(
                db=db,
                concept_id=prob.concept_id,
                code_pass_rate=pass_pct,
            )
            replan = handle_closed_loop_session_outcome(
                db=db,
                concept_id=prob.concept_id,
                mastery_score=mastery_info["new_mastery"],
            )
            mastery_info["replan"] = replan

    db.commit()
    res["mastery_update"] = mastery_info
    return SandboxRunResponse(**res)


@router.post("/generate")
def generate_new_arena_problem(
    payload: GenerateArenaProblemRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    count_now = len(db.scalars(select(ArenaProblem.id)).all()) + 1
    safe_slug = re.sub(r"[^a-z0-9]+", "-", f"gen-{payload.language}-{payload.topic.lower()}-{count_now}").strip("-")

    if payload.language == "python":
        llm_prob, _cits, _err = generate_structured(
            db=db,
            prompt=(
                f"Design a {payload.difficulty} unassisted Python coding interview problem on '{payload.topic}'. "
                "Provide a clear function name `entry_fn`, `starter_code`, 3 progressive hints, and 3 deterministic JSON-serializable "
                "unit tests where each test dict has `name`, `args` (list), and `expected`."
            ),
            schema_cls=GeneratedPythonProblemLLM,
            tier="fast",
        )
        if llm_prob is not None:
            prob = ArenaProblem(
                slug=safe_slug,
                title=f"{count_now}. {llm_prob.title}",
                language="python",
                category="dsa",
                difficulty=payload.difficulty,
                concept_id=payload.concept_id,
                description_md=llm_prob.description_md,
                starter_code=llm_prob.starter_code,
                hints_json=json.dumps(llm_prob.hints),
                test_spec_json=json.dumps({"entry_fn": llm_prob.entry_fn, "tests": llm_prob.tests}),
                time_limit_minutes=20 if payload.difficulty != "hard" else 30,
            )
        else:
            # Deterministic offline problem synthesizer parameterized on topic
            prob = ArenaProblem(
                slug=safe_slug,
                title=f"{count_now}. Rolling Z-Score Spike Detector ({payload.topic})",
                language="python",
                category="ml_scratch",
                difficulty=payload.difficulty,
                concept_id=payload.concept_id,
                description_md=(
                    f"**Custom Drill ({payload.topic}):** Given a list of sensor/transaction floats `stream`, trailing window size `w >= 2`, "
                    "and threshold `thresh`, return all indices `i >= w` where `abs(stream[i] - mean(stream[i-w:i])) / max(std(stream[i-w:i]), 1e-6) > thresh` "
                    "(using population std over the trailing `w` elements — strictly zero lookahead)."
                ),
                starter_code="import numpy as np\n\ndef rolling_z_spikes(stream: list[float], w: int, thresh: float) -> list[int]:\n    pass\n",
                hints_json=json.dumps([
                    "Slice strictly trailing history `hist = stream[i - w : i]` so index `i` itself does not contaminate baseline mean/std.",
                    "Compute `mu = float(np.mean(hist))` and `sd = max(float(np.std(hist)), 1e-6)`.",
                    "Append `i` whenever `abs(stream[i] - mu) / sd > thresh`.",
                ]),
                test_spec_json=json.dumps({
                    "entry_fn": "rolling_z_spikes",
                    "tests": [
                        {"name": "Clear spike at index 4", "args": [[1.0, 1.1, 0.9, 1.0, 8.5, 1.0], 4, 3.0], "expected": [4]},
                        {"name": "Flat stream", "args": [[2.0, 2.0, 2.0, 2.0], 2, 2.5], "expected": []},
                    ],
                }),
                time_limit_minutes=20,
            )
    else:
        prob = ArenaProblem(
            slug=safe_slug,
            title=f"{count_now}. SQL Drill: Account Channel Concentration ({payload.topic})",
            language="sql",
            category="sql_fraud",
            difficulty=payload.difficulty,
            concept_id=payload.concept_id,
            description_md=(
                f"**Custom SQL Drill ({payload.topic}):** Using `accounts` and `transactions`, return `account_id`, `channel`, "
                "and `channel_total` (`SUM(amount)`) for `'SUCCESS'` transactions ordered by `channel_total DESC, account_id ASC`."
            ),
            starter_code="SELECT account_id, channel, SUM(amount) AS channel_total\nFROM transactions\nWHERE status = 'SUCCESS'\nGROUP BY account_id, channel\nORDER BY channel_total DESC, account_id ASC;\n",
            hints_json=json.dumps([
                "Filter `WHERE status = 'SUCCESS'` before `GROUP BY`.",
                "Group by `account_id, channel`.",
                "Sort with `ORDER BY channel_total DESC, account_id ASC`.",
            ]),
            test_spec_json=json.dumps({
                "schema_sql": BANKING_SQL_SCHEMA,
                "seed_sql": BANKING_SQL_SEED,
                "expected_sql": "SELECT account_id, channel, SUM(amount) AS channel_total FROM transactions WHERE status = 'SUCCESS' GROUP BY account_id, channel ORDER BY channel_total DESC, account_id ASC;",
                "order_matters": True,
            }),
            time_limit_minutes=18,
        )

    db.add(prob)
    db.commit()
    db.refresh(prob)
    return get_arena_problem(prob.id, db)

from __future__ import annotations

import json
import pytest
from sqlalchemy import inspect, select
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, build_engine
from app.db.models import ArenaProblem, ConceptEdge, ConceptNode, LessonArtifact, UserProfile
from app.db.seed import seed_database
from app.schemas.lesson import FirstPrinciplesLessonSchema
from app.services.dag_service import topological_order
from app.services.sandbox_runner import run_python_sandbox, run_sql_sandbox


@pytest.fixture()
def seeded_session(tmp_path):
    db_path = tmp_path / "test_fps.db"
    eng = build_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=eng)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)
    db = TestingSession()
    try:
        counts = seed_database(db)
        yield db, eng, counts
    finally:
        db.close()
        eng.dispose()


def test_schema_tables_and_idempotent_seeding(seeded_session):
    db, eng, counts1 = seeded_session
    inspector = inspect(eng)
    table_names = set(inspector.get_table_names())
    required_tables = {
        "user_profile",
        "app_settings",
        "tracks",
        "concept_nodes",
        "concept_edges",
        "lesson_artifacts",
        "study_blocks",
        "session_logs",
        "quiz_and_feynman_attempts",
        "arena_problems",
        "code_submissions",
        "portfolio_projects",
        "project_milestones",
        "ingested_documents",
        "replan_logs",
    }
    assert required_tables.issubset(table_names)
    assert counts1["tracks"] == 10
    assert counts1["concepts"] >= 40
    assert counts1["arena_problems"] == 24
    assert counts1["portfolio_projects"] == 2
    assert counts1["study_blocks"] >= 15

    # Verify learner profile matches Surya's exact constraints
    prof = db.scalar(select(UserProfile).limit(1))
    assert prof is not None
    assert prof.graduation_date == "2027-05-31"
    assert prof.timezone == "Asia/Kolkata"
    assert prof.weekday_hours == 3.0
    assert prof.weekend_hours == 6.0

    # Idempotency check
    counts2 = seed_database(db)
    assert counts1 == counts2

    # All pre-seeded lessons validate strictly against FirstPrinciplesLessonSchema
    artifacts = db.scalars(select(LessonArtifact)).all()
    assert len(artifacts) >= 10
    for art in artifacts:
        parsed = FirstPrinciplesLessonSchema.model_validate_json(art.structured_json)
        assert len(parsed.math_derivation) >= 3
        assert len(parsed.active_checks.mcqs) >= 3


def test_dag_topological_sort_and_cycle_rejection(seeded_session):
    db, _eng, _counts = seeded_session
    order = topological_order(db)
    assert len(order) >= 40

    # Find an existing chain A -> B -> C and attempt inserting C -> A
    n_a = db.scalar(select(ConceptNode).where(ConceptNode.slug == "sql-relational-joins"))
    n_c = db.scalar(select(ConceptNode).where(ConceptNode.slug == "sql-window-functions-fraud"))
    assert n_a and n_c
    with pytest.raises(ValueError, match="cycle"):
        db.add(ConceptEdge(prerequisite_id=n_c.id, dependent_id=n_a.id, relation_type="hard_prereq"))
        db.flush()
    db.rollback()


def test_python_sandbox_pass_fail_security_and_matplotlib(seeded_session):
    db, _eng, _counts = seeded_session
    prob = db.scalar(select(ArenaProblem).where(ArenaProblem.slug == "py-two-sum-indices"))
    assert prob is not None
    spec = json.loads(prob.test_spec_json)

    # 1. Passing Python solution
    good_code = """
def two_sum_indices(nums, target):
    seen = {}
    for idx, val in enumerate(nums):
        need = target - val
        if need in seen:
            return [seen[need], idx]
        seen[val] = idx
    return [-1, -1]
"""
    res_pass = run_python_sandbox(good_code, spec)
    assert res_pass["all_passed"] is True
    assert res_pass["passed_tests"] == res_pass["total_tests"] == 4

    # 2. Failing Python solution
    bad_code = """
def two_sum_indices(nums, target):
    return [0, 0]
"""
    res_fail = run_python_sandbox(bad_code, spec)
    assert res_fail["all_passed"] is False
    assert res_fail["passed_tests"] == 0

    # 3. AST Security Block
    blocked_res = run_python_sandbox("import subprocess\nsubprocess.run(['ls'])")
    assert blocked_res["all_passed"] is False
    assert "Blocked import" in blocked_res["stderr"]

    # 4. Matplotlib PNG Base64 Capture
    plot_prob = db.scalar(select(ArenaProblem).where(ArenaProblem.slug == "py-ml-robust-mad-anomaly-plot"))
    plot_spec = json.loads(plot_prob.test_spec_json)
    plot_code = """
import numpy as np
import matplotlib.pyplot as plt

def mad_anomaly_indices(values, z_thresh=3.5):
    arr = np.asarray(values, dtype=float)
    med = np.median(arr)
    mad = np.median(np.abs(arr - med)) + 1e-9
    mz = 0.6745 * np.abs(arr - med) / mad
    plt.figure(figsize=(5, 3))
    plt.plot(arr, marker="o")
    plt.title("MAD Anomaly Trace")
    plt.show()
    return [int(i) for i, z in enumerate(mz) if z > z_thresh]
"""
    res_plot = run_python_sandbox(plot_code, plot_spec)
    assert res_plot["all_passed"] is True
    assert res_plot["plot_base64"] is not None
    assert res_plot["plot_base64"].startswith("iVBORw0KGgo")


def test_sql_sandbox_pass_and_fail(seeded_session):
    db, _eng, _counts = seeded_session
    sql_prob = db.scalar(select(ArenaProblem).where(ArenaProblem.slug == "sql-rapid-velocity-5min-window"))
    assert sql_prob is not None
    spec = json.loads(sql_prob.test_spec_json)

    good_sql = """
    WITH velocity AS (
        SELECT
            txn_id,
            account_id,
            COUNT(*) OVER (
                PARTITION BY account_id
                ORDER BY minute_bucket ASC
                RANGE BETWEEN 5 PRECEDING AND CURRENT ROW
            ) AS burst_cnt,
            SUM(amount) OVER (
                PARTITION BY account_id
                ORDER BY minute_bucket ASC
                RANGE BETWEEN 5 PRECEDING AND CURRENT ROW
            ) AS burst_sum
        FROM transactions
        WHERE status = 'SUCCESS'
    )
    SELECT txn_id, account_id, burst_cnt, burst_sum
    FROM velocity
    WHERE burst_cnt >= 3
    ORDER BY txn_id ASC;
    """
    res_ok = run_sql_sandbox(good_sql, spec)
    assert res_ok["all_passed"] is True
    assert res_ok["passed_tests"] == 3
    assert len(res_ok["sql_output"]["rows"]) == 2

    bad_sql = "SELECT txn_id, account_id FROM transactions;"
    res_bad = run_sql_sandbox(bad_sql, spec)
    assert res_bad["all_passed"] is False

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.db.database import Base, build_engine, get_db
from app.db.seed import seed_database
from app.main import app


@pytest.fixture()
def api_client(tmp_path):
    db_path = tmp_path / "test_phase2.db"
    eng = build_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=eng)
    TestingSession = sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

    init_db = TestingSession()
    seed_database(init_db)
    init_db.close()

    def _override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    eng.dispose()


def test_openapi_docs_and_profile_settings(api_client: TestClient):
    r_docs = api_client.get("/docs")
    assert r_docs.status_code == 200
    r_oa = api_client.get("/openapi.json")
    assert r_oa.status_code == 200
    paths = r_oa.json()["paths"]
    assert "/api/copilot/today" in paths
    assert "/api/curriculum/roadmap" in paths
    assert "/api/arena/run" in paths
    assert "/api/tutor/chat" in paths

    r_prof = api_client.get("/api/profile")
    assert r_prof.status_code == 200
    assert r_prof.json()["graduation_date"] == "2027-05-31"

    r_set = api_client.get("/api/settings")
    assert r_set.status_code == 200
    assert "api_key_configured" in r_set.json()


def test_daily_checkin_and_low_mastery_replan_closed_loop(api_client: TestClient):
    # 1. Live IST today endpoint
    r_today = api_client.get("/api/copilot/today")
    assert r_today.status_code == 200
    today_data = r_today.json()
    assert today_data["spotlight_block"] is not None
    assert len(today_data["blocks"]) >= 2

    # 2. Reduced-hours (1.5h) Low-energy Daily Check-In -> verifies replan_logs diff
    r_chk = api_client.post(
        "/api/copilot/checkin",
        json={"available_hours": 1.5, "energy_level": "Low", "notes": "Thesis meeting evening"},
    )
    assert r_chk.status_code == 200
    chk_data = r_chk.json()
    assert chk_data["replan_log"]["triggered_by"] == "daily_checkin"
    assert "1.5h" in chk_data["replan_log"]["summary_diff_text"]

    # 3. Fetch a concept with prerequisites and submit a low-mastery (~0-25%) quiz -> verifies remediation injection!
    r_rm = api_client.get("/api/curriculum/roadmap")
    assert r_rm.status_code == 200
    tracks = r_rm.json()["tracks"]
    target_concept = None
    for tr in tracks:
        for c in tr["concepts"]:
            if c["slug"] == "anomaly-isolation-forest":
                target_concept = c
                break
    assert target_concept is not None

    r_lesson = api_client.get(f"/api/curriculum/concepts/{target_concept['id']}/lesson")
    assert r_lesson.status_code == 200
    mcqs = r_lesson.json()["lesson"]["active_checks"]["mcqs"]
    # Pick intentionally wrong answers for every MCQ -> score < 65%
    wrong_choices = [(q["correct_index"] + 1) % 4 for q in mcqs]

    r_sub = api_client.post(
        "/api/assessment/submit",
        json={
            "concept_id": target_concept["id"],
            "mcq_selected_indices": wrong_choices,
            "derivation_answer": "wrong_term",
            "feynman_explanation": "Short incomplete answer.",
        },
    )
    assert r_sub.status_code == 200
    sub_data = r_sub.json()
    assert sub_data["composite_mastery"]["new_mastery"] < 65.0
    assert sub_data["composite_mastery"]["new_status"] == "needs_remediation"
    assert sub_data["replan_log"] is not None
    assert sub_data["replan_log"]["triggered_by"] == "low_mastery"
    assert any(ch["type"] == "injected_remediation" for ch in sub_data["replan_log"]["changes"])


def test_arena_endpoint_career_jd_push_and_tutor_sse(api_client: TestClient):
    # 1. Arena run endpoint
    r_probs = api_client.get("/api/arena/problems?language=python")
    assert r_probs.status_code == 200
    first_prob = r_probs.json()[0]

    r_run = api_client.post(
        "/api/arena/run",
        json={
            "language": "python",
            "problem_id": first_prob["id"],
            "code": "def two_sum_indices(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return [-1, -1]\n",
        },
    )
    assert r_run.status_code == 200
    assert r_run.json()["all_passed"] is True

    # 2. Career JD gap analysis + Push to Daily Plan
    r_jd = api_client.post(
        "/api/career/analyze-jd",
        json={
            "role_title": "Applied ML & Fraud Detection Engineer",
            "company": "FinTech Bengaluru",
            "jd_text": "Required: Python, SQL Window Functions, FastAPI, Docker, Isolation Forest anomaly detection, PyTorch, DSA.",
        },
    )
    assert r_jd.status_code == 200
    jd_data = r_jd.json()
    assert len(jd_data["ranked_skill_gaps"]) >= 2

    gap_names = [g["skill_name"] for g in jd_data["ranked_skill_gaps"][:2]]
    r_push = api_client.post(
        "/api/career/push-to-plan",
        json={"role_title": "Applied ML & Fraud Detection Engineer", "skill_names": gap_names},
    )
    assert r_push.status_code == 200
    assert len(r_push.json()["injected_blocks"]) == len(gap_names)

    # 3. Tutor Chat SSE streaming endpoint
    with api_client.stream(
        "POST",
        "/api/tutor/chat",
        json={
            "message": "Why does Isolation Forest normalize by c(psi)?",
            "page_context": {"route": "/learn/22", "concept_title": "Isolation Forest"},
            "history": [],
            "use_live_web": False,
        },
    ) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
        assert "data:" in body
        assert '"type": "done"' in body

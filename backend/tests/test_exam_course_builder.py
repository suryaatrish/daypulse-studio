from __future__ import annotations

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.db.database import Base, get_db
from app.db.models import ConceptEdge, ConceptNode, LessonArtifact, Track, TrackedExam
from app.main import app
from app.services.exam_course_service import (
    create_and_start_exam_course_job,
    serialize_exam_course_job,
)


def test_autonomous_exam_course_builder_end_to_end():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        db = TestingSessionLocal()
        job = create_and_start_exam_course_job(
            db=db,
            user_request="Prepare me for GATE Data Science & AI 2027 in 10 weeks focusing on Linear Algebra, Probability, ML, DBMS & Python",
            target_weeks=10,
            requested_concepts=5,
            use_live_web=False,
            prewarm_audio=False,
            run_sync=True,
            session_factory=TestingSessionLocal,
        )
        assert job.status == "completed"
        assert job.progress_pct == 100
        assert job.total_concepts == 5
        assert job.completed_concepts == 5
        assert job.track_id is not None

        serialized = serialize_exam_course_job(db, job)
        assert len(serialized["concepts"]) == 5
        assert all(c["has_lesson"] is True for c in serialized["concepts"])

        # Verify Track, ConceptNodes, acyclic ConceptEdges, LessonArtifacts, and TrackedExam persisted
        track = db.get(Track, job.track_id)
        assert track is not None
        nodes = list(db.scalars(select(ConceptNode).where(ConceptNode.track_id == track.id)).all())
        assert len(nodes) == 5
        edges = list(db.scalars(select(ConceptEdge)).all())
        assert len(edges) >= 4
        lessons = list(db.scalars(select(LessonArtifact)).all())
        assert len(lessons) == 5
        tracked = db.get(TrackedExam, job.tracked_exam_id)
        assert tracked is not None
        db.close()

        # Verify API exposes the job and surfaces a Course Ready alert
        client = TestClient(app)
        jobs_res = client.get("/api/exams/course-jobs")
        assert jobs_res.status_code == 200
        assert len(jobs_res.json()["jobs"]) == 1
        assert jobs_res.json()["jobs"][0]["status"] == "completed"

        alerts_res = client.get("/api/daypulse/alerts")
        assert alerts_res.status_code == 200
        course_alerts = [a for a in alerts_res.json()["alerts"] if a["category"] == "course"]
        assert len(course_alerts) == 1
        assert "Course Ready:" in course_alerts[0]["title"]

        # Verify Learning Preferences API + Non-Technical Skill Course Builder
        prefs_put = client.put(
            "/api/learning-preferences",
            json={
                "technical_skills": ["Rust", "System Design"],
                "non_technical_skills": ["Public Speaking & Storytelling"],
                "target_exams": ["GATE DA 2027"],
                "target_jobs": ["AI Engineer"],
                "learning_style": "first_principles_deep",
                "preferred_modality": "video_audio_interactive",
                "daily_minutes_budget": 90,
                "custom_notes": "Keep lessons vivid and actionable.",
            },
        )
        assert prefs_put.status_code == 200
        assert "Public Speaking & Storytelling" in client.get("/api/learning-preferences").json()["non_technical_skills"]

        db2 = TestingSessionLocal()
        skill_job = create_and_start_exam_course_job(
            db=db2,
            user_request="Teach me Public Speaking, Storytelling & Executive Communication",
            target_weeks=4,
            requested_concepts=4,
            use_live_web=False,
            prewarm_audio=False,
            run_sync=True,
            session_factory=TestingSessionLocal,
        )
        assert skill_job.status == "completed"
        assert skill_job.tracked_exam_id is None  # Non-technical skill does not clutter TrackedExam calendar
        skill_track = db2.get(Track, skill_job.track_id)
        assert skill_track is not None and skill_track.title.startswith("Skill Studio:")
        db2.close()
    finally:
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=engine)

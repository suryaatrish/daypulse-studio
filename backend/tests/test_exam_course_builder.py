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
    finally:
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=engine)

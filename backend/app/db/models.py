from __future__ import annotations

from collections import defaultdict, deque
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
    select,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UserProfile(Base):
    __tablename__ = "user_profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="Surya Atrish")
    age: Mapped[int] = mapped_column(Integer, default=24)
    institution: Mapped[str] = mapped_column(String(160), default="NIT Uttarakhand")
    degree: Mapped[str] = mapped_column(String(160), default="MTech AI & ML")
    home_location: Mapped[str] = mapped_column(String(120), default="Delhi")
    preferred_locations_json: Mapped[str] = mapped_column(
        Text, default='["Delhi NCR", "Bengaluru", "Remote (India)", "Relocate Abroad"]'
    )
    thesis_title: Mapped[str] = mapped_column(
        String(300),
        default="Quantum Machine Learning (QML) for Anomaly Detection (QNN, QSVM, VQC, QRC)",
    )
    publications_summary: Mapped[str] = mapped_column(
        String(300), default="1 research paper submitted to SCES 2027"
    )
    graduation_date: Mapped[str] = mapped_column(String(20), default="2027-05-31")
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    weekday_hours: Mapped[float] = mapped_column(Float, default=3.0)
    weekend_hours: Mapped[float] = mapped_column(Float, default=6.0)
    weekday_start_time: Mapped[str] = mapped_column(String(10), default="18:00")
    weekend_start_time: Mapped[str] = mapped_column(String(10), default="10:00")
    target_pay_min_lpa: Mapped[float] = mapped_column(Float, default=6.0)
    communication_rating: Mapped[float] = mapped_column(Float, default=4.0)
    target_tracks_json: Mapped[str] = mapped_column(Text, default="[]")
    resume_text: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class Track(Base):
    __tablename__ = "tracks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(220))
    priority_weight: Mapped[int] = mapped_column(Integer, default=8)
    phase: Mapped[int] = mapped_column(Integer, default=1)
    target_completion_week: Mapped[int] = mapped_column(Integer, default=5)
    description: Mapped[str] = mapped_column(Text, default="")

    concepts: Mapped[list[ConceptNode]] = relationship(
        "ConceptNode", back_populates="track", cascade="all, delete-orphan"
    )


class ConceptNode(Base):
    __tablename__ = "concept_nodes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    track_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tracks.id", ondelete="CASCADE"), index=True
    )
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(240))
    difficulty: Mapped[int] = mapped_column(Integer, default=2)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=90)
    mastery_score: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(32), default="available")
    sm2_ease_factor: Mapped[float] = mapped_column(Float, default=2.5)
    sm2_interval_days: Mapped[int] = mapped_column(Integer, default=1)
    sm2_repetitions: Mapped[int] = mapped_column(Integer, default=0)
    next_review_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_critical_path: Mapped[bool] = mapped_column(Boolean, default=True)

    track: Mapped[Track] = relationship("Track", back_populates="concepts")
    lessons: Mapped[list[LessonArtifact]] = relationship(
        "LessonArtifact", back_populates="concept", cascade="all, delete-orphan"
    )


class ConceptEdge(Base):
    __tablename__ = "concept_edges"
    __table_args__ = (
        UniqueConstraint("prerequisite_id", "dependent_id", name="uq_concept_edge_pair"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    prerequisite_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="CASCADE"), index=True
    )
    dependent_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="CASCADE"), index=True
    )
    relation_type: Mapped[str] = mapped_column(String(32), default="hard_prereq")


@event.listens_for(ConceptEdge, "before_insert")
@event.listens_for(ConceptEdge, "before_update")
def _enforce_dag_acyclicity(_mapper, connection, target: ConceptEdge) -> None:
    if target.prerequisite_id == target.dependent_id:
        raise ValueError("DAG cycle detected: self-loop on concept_edges is forbidden.")

    rows = connection.execute(
        select(ConceptEdge.prerequisite_id, ConceptEdge.dependent_id, ConceptEdge.id)
    ).fetchall()
    adj: dict[int, list[int]] = defaultdict(list)
    for prereq_id, dep_id, edge_id in rows:
        if target.id is not None and edge_id == target.id:
            continue
        adj[prereq_id].append(dep_id)

    # Check if prerequisite_id is already reachable from dependent_id
    queue: deque[int] = deque([target.dependent_id])
    visited: set[int] = {target.dependent_id}
    while queue:
        curr = queue.popleft()
        if curr == target.prerequisite_id:
            raise ValueError(
                f"DAG cycle detected when adding edge {target.prerequisite_id} -> {target.dependent_id}."
            )
        for nxt in adj.get(curr, []):
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)


class LessonArtifact(Base):
    __tablename__ = "lesson_artifacts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    concept_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="CASCADE"), index=True
    )
    version: Mapped[int] = mapped_column(Integer, default=1)
    structured_json: Mapped[str] = mapped_column(Text)
    web_citations_json: Mapped[str] = mapped_column(Text, default="[]")
    generated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    concept: Mapped[ConceptNode] = relationship("ConceptNode", back_populates="lessons")


class StudyBlock(Base):
    __tablename__ = "study_blocks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    scheduled_date: Mapped[str] = mapped_column(String(20), index=True)
    start_time: Mapped[str] = mapped_column(String(10))
    end_time: Mapped[str] = mapped_column(String(10))
    duration_minutes: Mapped[int] = mapped_column(Integer, default=60)
    block_type: Mapped[str] = mapped_column(String(40), default="theory")
    concept_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(260))
    action_payload_json: Mapped[str] = mapped_column(Text, default="{}")
    status: Mapped[str] = mapped_column(String(32), default="pending")
    actual_minutes_spent: Mapped[int] = mapped_column(Integer, default=0)
    energy_tag: Mapped[str] = mapped_column(String(20), default="Medium")


class SessionLog(Base):
    __tablename__ = "session_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    study_block_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("study_blocks.id", ondelete="SET NULL"), nullable=True, index=True
    )
    started_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    actual_minutes: Mapped[int] = mapped_column(Integer, default=0)
    quiz_score_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    code_pass_rate_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    feynman_score_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    stuck_events_count: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")


class QuizAndFeynmanAttempt(Base):
    __tablename__ = "quiz_and_feynman_attempts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    concept_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    attempt_type: Mapped[str] = mapped_column(String(40))
    questions_json: Mapped[str] = mapped_column(Text, default="[]")
    user_answers_json: Mapped[str] = mapped_column(Text, default="[]")
    grading_feedback_json: Mapped[str] = mapped_column(Text, default="{}")
    score_pct: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class ArenaProblem(Base):
    __tablename__ = "arena_problems"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(240))
    language: Mapped[str] = mapped_column(String(20))  # python | sql
    category: Mapped[str] = mapped_column(String(40), default="dsa")
    difficulty: Mapped[str] = mapped_column(String(20), default="medium")
    concept_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("concept_nodes.id", ondelete="SET NULL"), nullable=True
    )
    description_md: Mapped[str] = mapped_column(Text)
    starter_code: Mapped[str] = mapped_column(Text)
    hints_json: Mapped[str] = mapped_column(Text, default="[]")
    test_spec_json: Mapped[str] = mapped_column(Text, default="{}")
    time_limit_minutes: Mapped[int] = mapped_column(Integer, default=25)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class CodeSubmission(Base):
    __tablename__ = "code_submissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    problem_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("arena_problems.id", ondelete="SET NULL"), nullable=True, index=True
    )
    language: Mapped[str] = mapped_column(String(20))
    code: Mapped[str] = mapped_column(Text)
    passed_tests: Mapped[int] = mapped_column(Integer, default=0)
    total_tests: Mapped[int] = mapped_column(Integer, default=0)
    runtime_ms: Mapped[float] = mapped_column(Float, default=0.0)
    stdout: Mapped[str] = mapped_column(Text, default="")
    stderr: Mapped[str] = mapped_column(Text, default="")
    plot_base64: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class PortfolioProject(Base):
    __tablename__ = "portfolio_projects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(240))
    repo_url: Mapped[str] = mapped_column(String(300), default="")
    phase: Mapped[int] = mapped_column(Integer, default=2)
    tech_stack_json: Mapped[str] = mapped_column(Text, default="[]")
    architecture_spec_md: Mapped[str] = mapped_column(Text, default="")
    git_docker_checklist_json: Mapped[str] = mapped_column(Text, default="[]")
    status: Mapped[str] = mapped_column(String(32), default="not_started")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    milestones: Mapped[list[ProjectMilestone]] = relationship(
        "ProjectMilestone", back_populates="project", cascade="all, delete-orphan"
    )


class ProjectMilestone(Base):
    __tablename__ = "project_milestones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    project_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("portfolio_projects.id", ondelete="CASCADE"), index=True
    )
    milestone_index: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(240))
    deliverable_spec: Mapped[str] = mapped_column(Text)
    verification_prompt: Mapped[str] = mapped_column(Text, default="")
    verification_quiz_passed: Mapped[bool] = mapped_column(Boolean, default=False)
    user_explanation: Mapped[str] = mapped_column(Text, default="")
    verification_feedback: Mapped[str] = mapped_column(Text, default="")
    checklist_state_json: Mapped[str] = mapped_column(Text, default="{}")
    status: Mapped[str] = mapped_column(String(32), default="pending")

    project: Mapped[PortfolioProject] = relationship("PortfolioProject", back_populates="milestones")


class IngestedDocument(Base):
    __tablename__ = "ingested_documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    source_type: Mapped[str] = mapped_column(String(32))  # pdf | url | jd | syllabus | thesis | paper
    title: Mapped[str] = mapped_column(String(260))
    raw_text: Mapped[str] = mapped_column(Text)
    extracted_skills_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class ReplanLog(Base):
    __tablename__ = "replan_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    triggered_by: Mapped[str] = mapped_column(String(40))
    summary_diff_text: Mapped[str] = mapped_column(Text)
    changes_json: Mapped[str] = mapped_column(Text, default="[]")
    deadline_risk_level: Mapped[str] = mapped_column(String(24), default="on_track")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class CareerOpportunity(Base):
    __tablename__ = "career_opportunities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company: Mapped[str] = mapped_column(String(200), index=True)
    role_title: Mapped[str] = mapped_column(String(260))
    tier: Mapped[str] = mapped_column(String(32), default="Tier A")  # Tier A | Tier B | Internship
    location: Mapped[str] = mapped_column(String(180), default="")
    pay_range: Mapped[str] = mapped_column(String(140), default="")
    apply_url: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(32), default="watchlist")
    cooldown_until: Mapped[str] = mapped_column(String(40), default="")
    required_skills_json: Mapped[str] = mapped_column(Text, default="[]")
    target_apply_window: Mapped[str] = mapped_column(String(140), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class TrackedExam(Base):
    __tablename__ = "tracked_exams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    exam_name: Mapped[str] = mapped_column(String(260), unique=True, index=True)
    conducting_body: Mapped[str] = mapped_column(String(220), default="")
    category: Mapped[str] = mapped_column(String(60), default="Scientist/Engineer")
    eligibility_match: Mapped[str] = mapped_column(Text, default="")
    application_start: Mapped[str] = mapped_column(String(120), default="")
    application_deadline: Mapped[str] = mapped_column(String(160), default="")
    exam_date: Mapped[str] = mapped_column(String(160), default="")
    interview_or_stage2_date: Mapped[str] = mapped_column(String(200), default="")
    pay_grade_or_ctc: Mapped[str] = mapped_column(String(200), default="")
    official_portal_url: Mapped[str] = mapped_column(String(500), default="")
    syllabus_topics_json: Mapped[str] = mapped_column(Text, default="[]")
    decision_status: Mapped[str] = mapped_column(String(32), default="watchlist")
    notes: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


# ============================================================================
# DAYPULSE ADDITIVE SYNC TABLES (Optional SQLite Mirror for LAN/Tailscale Sync)
# ============================================================================


class DayPulseSettingRecord(Base):
    __tablename__ = "daypulse_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at_iso: Mapped[str] = mapped_column(String(40), default="")


class DayPulseDailyLogRecord(Base):
    __tablename__ = "daypulse_daily_logs"

    date: Mapped[str] = mapped_column(String(16), primary_key=True, index=True)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at_iso: Mapped[str] = mapped_column(String(40), default="")


class DayPulseWorkoutRecord(Base):
    __tablename__ = "daypulse_workouts"

    date: Mapped[str] = mapped_column(String(16), primary_key=True, index=True)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at_iso: Mapped[str] = mapped_column(String(40), default="")


class DayPulseBiometricRecord(Base):
    __tablename__ = "daypulse_biometrics"

    date: Mapped[str] = mapped_column(String(16), primary_key=True, index=True)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at_iso: Mapped[str] = mapped_column(String(40), default="")


class ExamCourseJob(Base):
    """Persistent background job for autonomous Exam Syllabus -> Roadmap -> Full AV Lesson generation."""

    __tablename__ = "exam_course_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_request: Mapped[str] = mapped_column(Text)
    raw_syllabus_text: Mapped[str] = mapped_column(Text, default="")
    exam_name: Mapped[str] = mapped_column(String(260), default="Custom Exam Course")
    conducting_body: Mapped[str] = mapped_column(String(220), default="")
    target_weeks: Mapped[int] = mapped_column(Integer, default=8)
    requested_concepts: Mapped[int] = mapped_column(Integer, default=6)
    use_live_web: Mapped[bool] = mapped_column(Boolean, default=True)
    prewarm_audio: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(40), default="queued", index=True)
    progress_pct: Mapped[int] = mapped_column(Integer, default=0)
    current_stage_message: Mapped[str] = mapped_column(Text, default="Queued for deep course generation...")
    total_concepts: Mapped[int] = mapped_column(Integer, default=0)
    completed_concepts: Mapped[int] = mapped_column(Integer, default=0)
    track_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tracks.id", ondelete="SET NULL"), nullable=True
    )
    tracked_exam_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tracked_exams.id", ondelete="SET NULL"), nullable=True
    )
    created_concept_ids_json: Mapped[str] = mapped_column(Text, default="[]")
    syllabus_json: Mapped[str] = mapped_column(Text, default="{}")
    citations_json: Mapped[str] = mapped_column(Text, default="[]")
    error_message: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

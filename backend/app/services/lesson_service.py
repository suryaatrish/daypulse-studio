from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.models import AppSetting, ConceptNode, LessonArtifact, Track
from app.schemas.lesson import FirstPrinciplesLessonSchema
from app.services.dag_service import get_prerequisites
from app.services.lesson_templates import build_default_lesson_for_concept
from app.services.llm_service import generate_structured, resolve_api_config


def get_or_generate_lesson(
    db: Session,
    concept_id: int,
    force_refresh: bool = False,
    use_live_web: bool = True,
    exam_context: str | None = None,
) -> dict[str, Any]:
    node = db.get(ConceptNode, concept_id)
    if not node:
        raise ValueError(f"Concept {concept_id} not found.")

    track = db.get(Track, node.track_id)
    prereqs = [p.title for p, _rel in get_prerequisites(db, concept_id)]

    latest = db.scalar(
        select(LessonArtifact)
        .where(LessonArtifact.concept_id == concept_id)
        .order_by(desc(LessonArtifact.version), desc(LessonArtifact.id))
        .limit(1)
    )

    if latest and not force_refresh:
        lesson_model = FirstPrinciplesLessonSchema.model_validate_json(latest.structured_json)
        return {
            "concept_id": node.id,
            "concept_slug": node.slug,
            "version": latest.version,
            "generated_at": latest.generated_at.isoformat(),
            "lesson": lesson_model.model_dump(),
            "web_citations": json.loads(latest.web_citations_json or "[]"),
            "source": "sqlite_cache",
            "llm_warning": None,
        }

    cfg = resolve_api_config(db)
    next_version = (latest.version + 1) if latest else 1

    if cfg["api_key_configured"]:
        is_non_tech = bool(
            re.search(
                r"\b(skill studio|communication|speaking|storytelling|negotiation|leadership|management|product|"
                r"marketing|writing|language|guitar|piano|music|chess|psychology|habit|productivity|cooking|"
                r"personal finance|investing|sales|design|ux|behavioral|soft skill)\b",
                f"{node.title} {track.title if track else ''} {exam_context or ''}",
                re.I,
            )
        )
        pref_row = db.get(AppSetting, "user_learning_preferences")
        pref_note = ""
        if pref_row and pref_row.value:
            try:
                p = json.loads(pref_row.value)
                pref_note = (
                    f"\nLearner Preferences: style={p.get('learning_style', 'first_principles_deep')}, "
                    f"modality={p.get('preferred_modality', 'video_audio_interactive')}, "
                    f"daily_budget={p.get('daily_minutes_budget', 90)}m/day.\n"
                )
            except Exception:
                pass

        if is_non_tech:
            sys_inst = (
                "You are a world-class First-Principles Master Coach & Educator teaching practical human, creative, "
                "financial, communication, and leadership skills from ground-zero cause-and-effect principles. "
                "Avoid fluff platitudes: teach concrete mental models, step-by-step worked real-world dialogues or "
                "numerical scenarios, subtle failure traps, and actionable practice rubrics."
            )
        else:
            sys_inst = (
                "You are a world-class First-Principles AI/CS/Math/Engineering Professor. "
                "Produce rigorous, zero-fluff derivations, concrete hand calculations, "
                "standalone runnable Python/NumPy verification scripts, and sharp edge-case diagnostics."
            )

        exam_addon = (
            f"\nTarget Course / Skill / Exam Context: {exam_context}\n"
            if exam_context
            else ""
        )
        deriv_req = (
            "3. math_derivation: >= 3 numbered structural steps modeling the core cause-and-effect mental model "
            "(express key structural relationships cleanly in KaTeX latex_equation such as \\text{Impact} = \\frac{\\text{Clarity} \\times \\text{Specificity}}{\\text{Friction}}, "
            "with symbol_definitions, why_this_step_works, and geometric_meaning explaining the behavioral/structural intuition).\n"
            "4. examples: ALL 6 mandatory fields — real_world_analogy, worked_numerical_hand_calc (concrete step-by-step worked dialogue, case breakdown, or numerical scorecard), "
            "edge_cases_and_counterexamples (common mistakes & psychological traps), scratch_python_numpy_code (standalone runnable Python script simulating a practice rubric scorer or compounding tracker), "
            "domain_linked_example (how to apply this in real interviews, workplace, or daily life), and interactive_visual_spec.\n"
            if is_non_tech
            else "3. math_derivation: >= 3 numbered steps with clean KaTeX latex_equation (no surrounding $$ delimiters), symbol_definitions, why_this_step_works, geometric_meaning.\n"
            "4. examples: ALL 6 mandatory examples including worked_numerical_hand_calc with real small numbers, edge_cases_and_counterexamples, "
            "scratch_python_numpy_code (runnable standalone Python script printing verification numbers), "
            "domain_linked_example tied to production engineering, exams, or interviews, "
            "and interactive_visual_spec choosing plot_family from [logistic_boundary, isolation_anomaly, bloch_sphere_qubit, svm_rbf_kernel, gradient_descent_quadratic, hypothesis_pvalue, fourier_wave_packet] with 3 sliders + runnable matplotlib_script.\n"
        )
        prompt = (
            f"Generate a complete First-Principles Lesson for concept: '{node.title}' "
            f"(Track: '{track.title if track else 'Core'}', Difficulty: {node.difficulty}/5).\n"
            f"Prerequisites: {', '.join(prereqs) if prereqs else 'Foundational reasoning'}.\n"
            f"{pref_note}{exam_addon}"
            "Requirements:\n"
            "1. intuition_first: vivid everyday analogy with zero jargon.\n"
            "2. prerequisites_checklist: prerequisites + 3 readiness questions with quick answers.\n"
            f"{deriv_req}"
            "5. active_checks: 3 challenging scenario/edge-case MCQs, 1 derivation_gap_fill, and 1 feynman_prompt."
        )
        parsed, citations, err = generate_structured(
            db=db,
            prompt=prompt,
            schema_cls=FirstPrinciplesLessonSchema,
            tier="reasoning",
            use_google_search=use_live_web,
            system_instruction=sys_inst,
        )
        if parsed is not None:
            artifact = LessonArtifact(
                concept_id=node.id,
                version=next_version,
                structured_json=parsed.model_dump_json(),
                web_citations_json=json.dumps(citations),
            )
            db.add(artifact)
            db.commit()
            db.refresh(artifact)
            return {
                "concept_id": node.id,
                "concept_slug": node.slug,
                "version": artifact.version,
                "generated_at": artifact.generated_at.isoformat(),
                "lesson": parsed.model_dump(),
                "web_citations": citations,
                "source": "live_gemini_grounded" if use_live_web else "live_gemini",
                "llm_warning": None,
            }
        llm_err = err
    else:
        llm_err = "GEMINI_API_KEY not set — loaded deterministic local first-principles lesson. Add your API key in /settings for live Gemini + Google Search grounding."

    fallback_model = build_default_lesson_for_concept(
        slug=node.slug,
        title=node.title,
        track_title=track.title if track else "Core Track",
        prereq_titles=prereqs,
    )
    if not latest:
        artifact = LessonArtifact(
            concept_id=node.id,
            version=1,
            structured_json=fallback_model.model_dump_json(),
            web_citations_json="[]",
        )
        db.add(artifact)
        db.commit()
        db.refresh(artifact)
    else:
        artifact = latest

    return {
        "concept_id": node.id,
        "concept_slug": node.slug,
        "version": artifact.version,
        "generated_at": artifact.generated_at.isoformat(),
        "lesson": fallback_model.model_dump(),
        "web_citations": json.loads(artifact.web_citations_json or "[]"),
        "source": "local_template",
        "llm_warning": llm_err if force_refresh else None,
    }

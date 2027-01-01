from __future__ import annotations

import json
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.models import ConceptNode, LessonArtifact, Track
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
        sys_inst = (
            "You are a world-class First-Principles AI/CS/Math/Quantum Professor tutoring Surya Atrish "
            "(24yo MTech AI & ML scholar at NIT Uttarakhand targeting May 2027 technical fresher roles, "
            "Anomaly Detection, BARC/DRDO/ISRO Scientist exams, and defending an MTech thesis + SCES 2027 paper on "
            "QNN, QSVM, VQC, and Ancilla-Reset QRC). Produce rigorous, zero-fluff derivations, concrete hand calculations, "
            "standalone runnable NumPy/Matplotlib code (using only Python stdlib + numpy/scipy/sklearn/matplotlib), "
            "and sharp edge-case diagnostics."
        )
        exam_addon = (
            f"\nTarget Exam & Syllabus Context (tailor derivations, hand-calc examples, edge-case traps, and MCQs directly to this exam): {exam_context}\n"
            if exam_context
            else ""
        )
        prompt = (
            f"Generate a complete First-Principles Lesson for concept: '{node.title}' "
            f"(Track: '{track.title if track else 'Core'}', Difficulty: {node.difficulty}/5).\n"
            f"Prerequisites: {', '.join(prereqs) if prereqs else 'Foundational algebra & Python'}.\n"
            f"{exam_addon}"
            "Requirements:\n"
            "1. intuition_first: vivid everyday analogy with zero jargon.\n"
            "2. prerequisites_checklist: prerequisites + 3 readiness questions with quick answers.\n"
            "3. math_derivation: >= 3 numbered steps with clean KaTeX latex_equation (no surrounding $$ delimiters), symbol_definitions, why_this_step_works, geometric_meaning.\n"
            "4. examples: ALL 6 mandatory examples including worked_numerical_hand_calc with real small numbers, edge_cases_and_counterexamples, "
            "scratch_python_numpy_code (runnable standalone Python script printing verification numbers and plotting with matplotlib.pyplot), "
            "domain_linked_example tied to Fraud/Anomaly Detection, QNN/QSVM/VQC/QRC, Quant Finance, or CSE/Govt Exams, "
            "and interactive_visual_spec choosing plot_family from [logistic_boundary, isolation_anomaly, bloch_sphere_qubit, svm_rbf_kernel, gradient_descent_quadratic, hypothesis_pvalue, fourier_wave_packet] with 3 sliders + runnable matplotlib_script.\n"
            "5. active_checks: 3 challenging conceptual/edge-case MCQs, 1 derivation_gap_fill, and 1 feynman_prompt."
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

from __future__ import annotations

import json
import random
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import (
    ConceptNode,
    IngestedDocument,
    QuizAndFeynmanAttempt,
    StudyBlock,
)
from app.schemas.assessment import (
    AssessmentSubmitRequest,
    FeynmanGradeOutput,
    VivaTurnRequest,
    VivaTurnResponse,
)
from app.services.lesson_service import get_or_generate_lesson
from app.services.llm_service import generate_structured
from app.services.mastery_service import update_concept_mastery_and_sm2
from app.services.replanner_service import handle_closed_loop_session_outcome

router = APIRouter(prefix="/api/assessment", tags=["quizzes, feynman & viva defense"])


def _normalize_math_token(s: str) -> str:
    return re.sub(r"[\s\\{}()_*]", "", s.lower())


def _grade_feynman_deterministic(explanation: str, must_cover: list[str]) -> FeynmanGradeOutput:
    txt = explanation.strip()
    if len(txt) < 25:
        return FeynmanGradeOutput(
            score_pct=20.0,
            strengths=["Attempt submitted."],
            missing_or_imprecise_points=["Explanation is too brief — derive the core invariant, equation, and one failure mode."],
            model_first_principles_answer=" ".join(must_cover),
        )

    words = set(re.findall(r"[a-z0-9]+", txt.lower()))
    covered: list[str] = []
    missing: list[str] = []
    for pt in must_cover:
        pt_tokens = [w for w in re.findall(r"[a-z0-9]+", pt.lower()) if len(w) >= 4]
        overlap = sum(1 for w in pt_tokens if w in words)
        if pt_tokens and (overlap / len(pt_tokens)) >= 0.25:
            covered.append(pt)
        else:
            missing.append(pt)

    length_bonus = min(25.0, len(txt.split()) / 2.2)
    rubric_ratio = (len(covered) / max(1, len(must_cover))) * 75.0
    score = round(min(100.0, length_bonus + rubric_ratio), 1)
    return FeynmanGradeOutput(
        score_pct=score,
        strengths=covered or ["Clear plain-language framing started."],
        missing_or_imprecise_points=missing,
        model_first_principles_answer=" | ".join(must_cover),
    )


@router.post("/submit")
def submit_concept_assessment(
    payload: AssessmentSubmitRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    node = db.get(ConceptNode, payload.concept_id)
    if not node:
        raise HTTPException(status_code=404, detail="Concept not found")

    lesson_bundle = get_or_generate_lesson(db, node.id, force_refresh=False)
    checks = lesson_bundle["lesson"]["active_checks"]
    mcqs = checks["mcqs"]
    gap = checks["derivation_gap_fill"]
    feynman_spec = checks["feynman_prompt"]

    # 1. Grade MCQs + Derivation Gap-Fill -> combined quiz_score (0-100)
    mcq_correct = 0
    mcq_feedback = []
    for idx, q in enumerate(mcqs):
        sel = payload.mcq_selected_indices[idx] if idx < len(payload.mcq_selected_indices) else -1
        ok = sel == q["correct_index"]
        if ok:
            mcq_correct += 1
        mcq_feedback.append({
            "question": q["question"],
            "selected": sel,
            "correct_index": q["correct_index"],
            "correct": ok,
            "explanation": q["explanation"],
        })

    expected_norms = {_normalize_math_token(gap["expected_missing_term"])} | {
        _normalize_math_token(a) for a in gap.get("accepted_aliases", [])
    }
    user_gap_norm = _normalize_math_token(payload.derivation_answer)
    gap_ok = bool(user_gap_norm) and (
        user_gap_norm in expected_norms
        or any(en in user_gap_norm for en in expected_norms if len(en) >= 3)
    )

    total_quiz_items = len(mcqs) + 1
    earned_quiz_items = mcq_correct + (1 if gap_ok else 0)
    quiz_score_pct = round(100.0 * earned_quiz_items / max(1, total_quiz_items), 2)

    # 2. Grade Feynman Teach-Back (if provided)
    feynman_grade: FeynmanGradeOutput | None = None
    feynman_score_pct: float | None = None
    if payload.feynman_explanation.strip():
        llm_grade, _cits, _err = generate_structured(
            db=db,
            prompt=(
                f"Grade this candidate's first-principles Feynman Teach-Back for '{node.title}'.\n"
                f"Scenario prompt: {feynman_spec['scenario_prompt']}\n"
                f"Must-cover points: {json.dumps(feynman_spec['must_cover_points'])}\n\n"
                f"Candidate Explanation:\n{payload.feynman_explanation}"
            ),
            schema_cls=FeynmanGradeOutput,
            tier="reasoning",
        )
        feynman_grade = llm_grade or _grade_feynman_deterministic(
            payload.feynman_explanation, feynman_spec["must_cover_points"]
        )
        feynman_score_pct = feynman_grade.score_pct

    # 3. Update Composite Mastery + SM-2
    mastery_res = update_concept_mastery_and_sm2(
        db=db,
        concept_id=node.id,
        quiz_score=quiz_score_pct,
        code_pass_rate=payload.code_pass_rate_pct,
        feynman_score=feynman_score_pct,
    )

    planned_mins = node.estimated_minutes
    if payload.study_block_id:
        blk = db.get(StudyBlock, payload.study_block_id)
        if blk:
            planned_mins = blk.duration_minutes
            blk.status = "completed"
            if payload.actual_minutes is not None:
                blk.actual_minutes_spent = payload.actual_minutes

    feedback_blob = {
        "quiz_score_pct": quiz_score_pct,
        "mcq_feedback": mcq_feedback,
        "derivation_gap_passed": gap_ok,
        "expected_derivation_term": gap["expected_missing_term"],
        "derivation_explanation": gap["explanation"],
        "feynman_feedback": feynman_grade.model_dump() if feynman_grade else None,
    }

    attempt = QuizAndFeynmanAttempt(
        concept_id=node.id,
        attempt_type="feynman" if feynman_grade else "mcq",
        questions_json=json.dumps({"mcqs": mcqs, "gap_fill": gap}),
        user_answers_json=json.dumps({
            "mcq_selected_indices": payload.mcq_selected_indices,
            "derivation_answer": payload.derivation_answer,
            "feynman_explanation": payload.feynman_explanation,
        }),
        grading_feedback_json=json.dumps(feedback_blob),
        score_pct=mastery_res["new_mastery"],
    )
    db.add(attempt)
    db.flush()

    # 4. Run Deterministic Closed-Loop Re-Planner!
    replan_diff = handle_closed_loop_session_outcome(
        db=db,
        concept_id=node.id,
        mastery_score=mastery_res["new_mastery"],
        actual_minutes=payload.actual_minutes,
        planned_minutes=planned_mins,
        stuck_events=payload.stuck_events_count,
    )
    db.commit()

    return {
        "attempt_id": attempt.id,
        "quiz_score_pct": quiz_score_pct,
        "feynman_score_pct": feynman_score_pct,
        "composite_mastery": mastery_res,
        "feedback": feedback_blob,
        "replan_log": replan_diff,
    }


VIVA_QUESTION_BANK = [
    (
        "In your SCES 2027 paper and MTech thesis, you use a sequential ancilla-reset Quantum Reservoir (`1A + 4B`). "
        "Write the exact CPTP partial-trace state update for bath density matrix rho_t^(B) and prove why pure unitary evolution WITHOUT ancilla reset fails the Echo State Property.",
        ["partial trace", "cptp", "trace distance", "contraction", "echo state", "fading memory", "unitary"],
        "Pure unitary U preserves trace distance ||U(rho - sigma)U^dagger||_1 = ||rho - sigma||_1 (contraction eta = 1, zero forgetting). Resetting ancilla A to |0><0| and taking Tr_A yields a strict contraction eta < 1.",
    ),
    (
        "Your thesis compares QSVM / Fidelity Quantum Kernels, VQC, and QRC on anomaly detection. "
        "Why do deep VQCs suffer McClean Barren Plateaus while QRC avoids them—and what happens to your QRC Ridge readout under 10^4 finite NISQ shots?",
        ["barren plateau", "exponential", "gradient", "ridge", "convex", "shot", "variance", "regularization"],
        "Deep VQCs exhibit Var[dL/dtheta] ~ O(2^{-n}); QRC freezes the quantum dynamics and solves convex Ridge W* = (Z^T Z + lambda I)^{-1} Z^T Y, where finite-shot variance O(1/N_shots) acts as feature noise mitigated by lambda.",
    ),
    (
        "Suppose an external examiner asks: 'Did your quantum model beat a solver-matched classical RBF-SVM, Z-score, or Volterra/ESN baseline on identical disjoint splits, and how did you prevent Point-Adjusted F1 inflation?' Defend your protocol.",
        ["disjoint", "leakage", "classical", "rbf", "conformal", "cusum", "pr-auc", "point-adjusted"],
        "Never use Point-Adjusted F1; enforce unit/policy-disjoint splits, evaluate PR-AUC + Online Conformal / Split CQR false-alarm rates, and report classical parity/wins candidly alongside parameter/MCU budgets.",
    ),
    (
        "Derive the exact pi/2 Parameter-Shift Rule for a VQC gate exp(-i theta P / 2) where P^2 = I, and explain why finite-difference (theta + epsilon) collapses on real NISQ hardware.",
        ["parameter-shift", "pi/2", "eigenvalue", "sin", "cos", "shot noise", "epsilon", "variance"],
        "Because f(theta) = a + b cos(theta) + c sin(theta), [f(theta + pi/2) - f(theta - pi/2)] / 2 = -b sin(theta) + c cos(theta) = f'(theta) exactly, whereas dividing by tiny epsilon amplifies shot noise variance by 1/epsilon^2.",
    ),
]


@router.post("/viva", response_model=VivaTurnResponse)
def conduct_viva_defense_turn(
    payload: VivaTurnRequest,
    db: Session = Depends(get_db),
) -> VivaTurnResponse:
    doc_context = ""
    if payload.document_id:
        doc = db.get(IngestedDocument, payload.document_id)
        if doc:
            doc_context = doc.raw_text[:5000]
    else:
        doc = db.scalar(
            select(IngestedDocument).where(IngestedDocument.source_type.in_(["thesis", "paper"])).limit(1)
        )
        if doc:
            doc_context = doc.raw_text[:5000]

    # Opening turn (no candidate answer yet)
    if not payload.candidate_answer.strip():
        llm_open, _c, _e = generate_structured(
            db=db,
            prompt=(
                f"You are a strict MTech Thesis & SCES 2027 External Viva Examiner grilling Surya Atrish on '{payload.focus_topic}'.\n"
                f"Thesis/Paper context:\n{doc_context}\n"
                "Ask ONE razor-sharp opening first-principles derivation or code/protocol defense question (leave answer_score_pct null)."
            ),
            schema_cls=VivaTurnResponse,
            tier="reasoning",
        )
        if llm_open is not None:
            return llm_open
        return VivaTurnResponse(next_examiner_question=VIVA_QUESTION_BANK[0][0])

    # Grading candidate's answer + generating harsh follow-up
    llm_turn, _c, _e = generate_structured(
        db=db,
        prompt=(
            f"You are a strict MTech Thesis & SCES 2027 External Viva Examiner.\n"
            f"Context:\n{doc_context}\n"
            f"Question asked: {payload.question_asked}\n"
            f"Candidate answer: {payload.candidate_answer}\n"
            "Score strictly (0-100) on mathematical & algorithmic precision, critique any hand-waving or missing symbols, "
            "provide a crisp ideal_defense_bullet, and ask a tougher follow-up question."
        ),
        schema_cls=VivaTurnResponse,
        tier="reasoning",
    )

    if llm_turn is None:
        # Deterministic Viva scorer matching technical keywords across VIVA_QUESTION_BANK
        ans_low = payload.candidate_answer.lower()
        matched_idx = 0
        for idx, (q_txt, _kws, _ideal) in enumerate(VIVA_QUESTION_BANK):
            if q_txt[:35].lower() in payload.question_asked.lower():
                matched_idx = idx
                break
        _, kws, ideal = VIVA_QUESTION_BANK[matched_idx]
        hits = [k for k in kws if k in ans_low]
        missing = [k for k in kws if k not in ans_low]
        word_cnt = len(payload.candidate_answer.split())
        score = round(min(100.0, (len(hits) / max(1, len(kws))) * 75.0 + min(25.0, word_cnt / 2.5)), 1)
        nxt_q = VIVA_QUESTION_BANK[(matched_idx + 1) % len(VIVA_QUESTION_BANK)][0]
        llm_turn = VivaTurnResponse(
            next_examiner_question=nxt_q,
            answer_score_pct=score,
            rigor_critique=(
                f"Covered {len(hits)}/{len(kws)} core first-principles anchors ({', '.join(hits) if hits else 'none yet'})."
            ),
            math_or_code_gap=(
                f"Explicitly derive/mention: {', '.join(missing[:4])}." if missing else "Solid mathematical anchor coverage — tighten notation speed."
            ),
            ideal_defense_bullet=ideal,
        )

    viva_node = db.scalar(select(ConceptNode).where(ConceptNode.slug == "viva-thesis-sces2027-defense"))
    db.add(
        QuizAndFeynmanAttempt(
            concept_id=viva_node.id if viva_node else None,
            attempt_type="viva",
            questions_json=json.dumps([payload.question_asked]),
            user_answers_json=json.dumps([payload.candidate_answer]),
            grading_feedback_json=llm_turn.model_dump_json(),
            score_pct=float(llm_turn.answer_score_pct or 0.0),
        )
    )
    if viva_node and llm_turn.answer_score_pct is not None:
        update_concept_mastery_and_sm2(db, viva_node.id, feynman_score=llm_turn.answer_score_pct)
    db.commit()
    return llm_turn


# --- ADAPTIVE ESCALATING NON-REPEATING MOCK ENGINE (ALL CONCEPTS INCLUDING PARTIAL-FAMILIARITY) ---

class AdaptiveMockQuestion(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str
    sub_skill: str = ""


class AdaptiveMockLLMOutput(BaseModel):
    questions: list[AdaptiveMockQuestion] = Field(min_length=4, max_length=8)


class AdaptiveMockGenerateRequest(BaseModel):
    concept_id: int
    num_questions: int = Field(default=5, ge=3, le=8)


class AdaptiveMockSubmitRequest(BaseModel):
    concept_id: int
    tier_level: int
    questions: list[dict[str, Any]]
    selected_indices: list[int]
    actual_minutes: int | None = None


TIER_DESCRIPTIONS: dict[int, tuple[str, str]] = {
    1: ("Tier 1 — Ground-Zero Foundations", "Core definitions, invariants, and direct small-number calculations."),
    2: ("Tier 2 — Applied Revision & Edge Cases", "Designed for partially familiar concepts: subtle traps, boundary conditions, and numerical verification."),
    3: ("Tier 3 — Interview-Grade Multi-Step Synthesis", "Multi-step algorithmic/mathematical derivations, complexity trade-offs, and debugging broken implementations."),
    4: ("Tier 4 — Hard Counterexamples & Stress Testing", "Adversarial distributions, leakage traps, numerical instability, and deep proof edge cases."),
    5: ("Tier 5 — Principal / External Viva Mastery Grill", "Research-grade trade-offs, tight bounds, and cross-domain system/mathematical defense."),
}


def _compute_adaptive_tier(mastery_score: float, prior_mock_count: int) -> int:
    if mastery_score < 35.0:
        base = 1
    elif mastery_score < 55.0:
        base = 2
    elif mastery_score < 75.0:
        base = 3
    elif mastery_score < 90.0:
        base = 4
    else:
        base = 5
    # Escalate 1 tier after 2+ mocks if not yet at Tier 5 to keep pushing ceiling
    if prior_mock_count >= 2 and base < 5 and mastery_score >= 40.0:
        base = min(5, base + 1)
    return base


def _generate_parameterized_offline_questions(
    concept_title: str,
    tier: int,
    num_questions: int,
    seed_val: int,
) -> list[dict[str, Any]]:
    """Deterministic parameterized numerical generator ensuring fresh changing values on every run."""
    rng = random.Random(seed_val)
    a, b = rng.randint(2, 9), rng.randint(2, 9)
    n_samples = rng.choice([25, 36, 49, 64, 81, 100, 144])
    sqrt_n = int(n_samples ** 0.5)
    lam_1 = rng.randint(2, 6)
    lam_2 = rng.randint(3, 8)
    trace_val = lam_1 + lam_2
    det_val = lam_1 * lam_2
    lr_val = rng.choice([0.05, 0.1, 0.2, 0.25])
    reg_val = rng.choice([0.1, 0.2, 0.5])
    decay_factor = round(1.0 - lr_val * reg_val, 4)

    pool = [
        {
            "sub_skill": "Spectral / Linear Algebra Invariant",
            "question": f"[Tier {tier} | Seed #{seed_val % 997}] In the context of '{concept_title}', a 2x2 symmetric operator has trace {trace_val} and determinant {det_val}. What is its larger eigenvalue?",
            "options": [
                f"{max(lam_1, lam_2)}",
                f"{max(lam_1, lam_2) + 2}",
                f"{trace_val}",
                f"{abs(lam_1 - lam_2) + 1}",
            ],
            "correct_index": 0,
            "explanation": f"Eigenvalues satisfy t^2 - {trace_val}t + {det_val} = 0 -> roots are {lam_1} and {lam_2}; maximum is {max(lam_1, lam_2)}.",
        },
        {
            "sub_skill": "Statistical Scaling & Variance",
            "question": f"[Tier {tier} | Seed #{seed_val % 997}] While validating '{concept_title}' with i.i.d. observations of std sigma = {a * sqrt_n} and sample size n = {n_samples}, what is the exact standard error of the sample mean?",
            "options": [
                f"{a}",
                f"{a * sqrt_n}",
                f"{round(a / sqrt_n, 2)}",
                f"{a * n_samples}",
            ],
            "correct_index": 0,
            "explanation": f"SE = sigma / sqrt(n) = {a * sqrt_n} / {sqrt_n} = {a}.",
        },
        {
            "sub_skill": "Optimization & Regularization Shrinkage",
            "question": f"[Tier {tier} | Seed #{seed_val % 997}] Under L2-regularized gradient descent for '{concept_title}' with step size eta = {lr_val} and penalty lambda = {reg_val}, what multiplicative shrinkage factor scales weights w_t before subtracting the data gradient?",
            "options": [
                f"{decay_factor}",
                f"{round(1.0 + lr_val * reg_val, 4)}",
                f"{round(lr_val * reg_val, 4)}",
                f"{round(1.0 - reg_val, 4)}",
            ],
            "correct_index": 0,
            "explanation": f"w_(t+1) = (1 - eta * lambda) w_t - eta * grad_data -> factor = 1 - ({lr_val} * {reg_val}) = {decay_factor}.",
        },
        {
            "sub_skill": "Asymptotic & Algorithmic Trade-off",
            "question": f"[Tier {tier} | Seed #{seed_val % 997}] Suppose a naive routine for '{concept_title}' performs {a}*N^2 operations while an invariant-preserving version performs {b}*N*log2(N). At N = 1024 (log2 N = 10), roughly how much faster is the invariant version?",
            "options": [
                f"~{round((a * 1024) / (b * 10), 1)}x faster",
                f"~{round((b * 10) / (a * 1024), 3)}x faster",
                "Exactly 2x faster regardless of N",
                "Slower because log2(1024) > 1024",
            ],
            "correct_index": 0,
            "explanation": f"Ratio = ({a} * 1024^2) / ({b} * 1024 * 10) = ({a} * 1024) / ({b} * 10) ≈ {round((a * 1024) / (b * 10), 1)}x.",
        },
        {
            "sub_skill": "Edge-Case & Leakage Audit",
            "question": f"[Tier {tier} | Seed #{seed_val % 997}] Which experimental practice would silently invalidate a Tier-{tier} evaluation of '{concept_title}' on sequential/tabular production data?",
            "options": [
                "Fitting feature scalers or thresholds across the combined train + test split before cross-validation.",
                "Fixing a deterministic PRNG seed for reproducible splits.",
                "Reporting Precision-Recall AUC alongside confusion counts on imbalanced data.",
                "Running unit tests on boundary inputs N = 0 and N = 1.",
            ],
            "correct_index": 0,
            "explanation": "Computing scalers or thresholds on test rows introduces lookahead/target leakage, inflating offline metrics.",
        },
    ]

    # Shuffle option order per question using rng so correct_index varies too!
    randomized: list[dict[str, Any]] = []
    for item in pool[:num_questions]:
        opts = list(item["options"])
        correct_text = opts[item["correct_index"]]
        rng.shuffle(opts)
        randomized.append({
            **item,
            "options": opts,
            "correct_index": opts.index(correct_text),
        })
    return randomized


@router.post("/adaptive-mock/generate")
def generate_adaptive_escalating_mock(
    payload: AdaptiveMockGenerateRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    node = db.get(ConceptNode, payload.concept_id)
    if not node:
        raise HTTPException(status_code=404, detail="Concept not found")

    prior_attempts = list(
        db.scalars(
            select(QuizAndFeynmanAttempt)
            .where(
                QuizAndFeynmanAttempt.concept_id == node.id,
                QuizAndFeynmanAttempt.attempt_type == "adaptive_mock",
            )
            .order_by(desc(QuizAndFeynmanAttempt.id))
            .limit(12)
        ).all()
    )

    seen_stems: list[str] = []
    for att in prior_attempts:
        try:
            qs = json.loads(att.questions_json or "[]")
            for q in qs:
                if isinstance(q, dict) and q.get("question"):
                    seen_stems.append(str(q["question"])[:140])
        except Exception:
            pass

    tier = _compute_adaptive_tier(node.mastery_score, len(prior_attempts))
    tier_title, tier_desc = TIER_DESCRIPTIONS[tier]
    variation_seed = random.randint(10000, 999999)

    avoid_block = (
        "\n".join(f"- {s}" for s in seen_stems[:25])
        if seen_stems
        else "(None yet — first adaptive mock for this concept.)"
    )

    llm_mock, _cits, err = generate_structured(
        db=db,
        prompt=(
            f"Generate {payload.num_questions} BRAND-NEW, non-repeating technical mock test questions for concept '{node.title}'.\n"
            f"Learner's Current Mastery: {node.mastery_score:.1f}% | Prior Adaptive Mocks Taken: {len(prior_attempts)}\n"
            f"Target Difficulty: {tier_title} — {tier_desc}\n"
            f"Variation Seed: {variation_seed} (use fresh numerical scenarios, fresh counterexamples, and varied framing).\n"
            "CRITICAL RULE: Do NOT repeat or paraphrase any of these previously asked questions:\n"
            f"{avoid_block}\n\n"
            "Mix concrete numerical hand calculations, edge-case code/math traps, and conceptual invariants. "
            "Provide 4 plausible options, exact `correct_index` (0-3), `sub_skill`, and concise first-principles `explanation`."
        ),
        schema_cls=AdaptiveMockLLMOutput,
        tier="reasoning" if tier >= 4 else "fast",
        use_google_search=False,
    )

    if llm_mock is not None:
        questions = [q.model_dump() for q in llm_mock.questions[: payload.num_questions]]
        source = "live_gemini_adaptive"
    else:
        questions = _generate_parameterized_offline_questions(
            concept_title=node.title,
            tier=tier,
            num_questions=payload.num_questions,
            seed_val=variation_seed,
        )
        source = "local_parameterized_randomizer"

    return {
        "concept_id": node.id,
        "concept_title": node.title,
        "current_mastery_pct": node.mastery_score,
        "prior_mocks_taken": len(prior_attempts),
        "unique_questions_logged": len(seen_stems),
        "tier_level": tier,
        "tier_title": tier_title,
        "tier_description": tier_desc,
        "variation_seed": variation_seed,
        "source": source,
        "llm_note": err,
        "questions": questions,
    }


@router.post("/adaptive-mock/submit")
def submit_adaptive_escalating_mock(
    payload: AdaptiveMockSubmitRequest,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    node = db.get(ConceptNode, payload.concept_id)
    if not node:
        raise HTTPException(status_code=404, detail="Concept not found")

    correct = 0
    graded: list[dict[str, Any]] = []
    for idx, q in enumerate(payload.questions):
        sel = payload.selected_indices[idx] if idx < len(payload.selected_indices) else -1
        c_idx = int(q.get("correct_index", 0))
        ok = sel == c_idx
        if ok:
            correct += 1
        graded.append({**q, "selected": sel, "correct": ok})

    score_pct = round(100.0 * correct / max(1, len(payload.questions)), 1)

    att = QuizAndFeynmanAttempt(
        concept_id=node.id,
        attempt_type="adaptive_mock",
        questions_json=json.dumps(payload.questions),
        user_answers_json=json.dumps(payload.selected_indices),
        grading_feedback_json=json.dumps({
            "tier_level": payload.tier_level,
            "correct": correct,
            "total": len(payload.questions),
        }),
        score_pct=score_pct,
    )
    db.add(att)
    db.flush()

    mastery_res = update_concept_mastery_and_sm2(
        db=db,
        concept_id=node.id,
        quiz_score=score_pct,
    )
    replan_diff = handle_closed_loop_session_outcome(
        db=db,
        concept_id=node.id,
        mastery_score=mastery_res["new_mastery"],
        actual_minutes=payload.actual_minutes,
    )
    db.commit()

    next_tier = _compute_adaptive_tier(mastery_res["new_mastery"], 1)
    return {
        "attempt_id": att.id,
        "tier_completed": payload.tier_level,
        "next_recommended_tier": next_tier,
        "score_pct": score_pct,
        "correct": correct,
        "total": len(payload.questions),
        "graded_questions": graded,
        "composite_mastery": mastery_res,
        "replan_log": replan_diff,
    }


from __future__ import annotations

from pydantic import BaseModel, Field


class ReadinessQuestion(BaseModel):
    question: str
    quick_answer: str


class PrerequisitesChecklist(BaseModel):
    prerequisite_concepts: list[str] = Field(default_factory=list)
    readiness_questions: list[ReadinessQuestion] = Field(min_length=3, max_length=5)


class DerivationStep(BaseModel):
    step_number: int
    step_title: str
    latex_equation: str
    symbol_definitions: list[str]
    why_this_step_works: str
    geometric_meaning: str


class VisualSliderSpec(BaseModel):
    key: str
    label: str
    min_val: float
    max_val: float
    step: float
    default_val: float


class InteractiveVisualSpec(BaseModel):
    title: str
    caption: str
    plot_family: str = Field(
        default="logistic_boundary",
        description=(
            "Interactive Plotly family: logistic_boundary | isolation_anomaly | "
            "bloch_sphere_qubit | svm_rbf_kernel | gradient_descent_quadratic | "
            "hypothesis_pvalue | fourier_wave_packet"
        ),
    )
    sliders: list[VisualSliderSpec] = Field(default_factory=list)
    matplotlib_script: str = Field(
        description="Complete standalone Python + NumPy + Matplotlib script runnable in sandbox."
    )


class LessonExamples(BaseModel):
    real_world_analogy: str
    worked_numerical_hand_calc: str
    edge_cases_and_counterexamples: str
    scratch_python_numpy_code: str
    domain_linked_example: str
    interactive_visual_spec: InteractiveVisualSpec


class LessonMCQ(BaseModel):
    question: str
    options: list[str] = Field(min_length=4, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    explanation: str


class DerivationGapFill(BaseModel):
    prompt: str
    latex_with_blank: str
    expected_missing_term: str
    accepted_aliases: list[str] = Field(default_factory=list)
    hint: str
    explanation: str


class FeynmanTeachBackPrompt(BaseModel):
    scenario_prompt: str
    must_cover_points: list[str] = Field(min_length=3)


class ActiveChecks(BaseModel):
    mcqs: list[LessonMCQ] = Field(min_length=3, max_length=5)
    derivation_gap_fill: DerivationGapFill
    feynman_prompt: FeynmanTeachBackPrompt


class WebCitation(BaseModel):
    title: str
    url: str


class FirstPrinciplesLessonSchema(BaseModel):
    concept_title: str
    tagline: str
    intuition_first: str
    prerequisites_checklist: PrerequisitesChecklist
    math_derivation: list[DerivationStep] = Field(min_length=3)
    examples: LessonExamples
    active_checks: ActiveChecks

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  CloudOff,
  Code2,
  Download,
  ExternalLink,
  FlaskConical,
  GitBranch,
  GitCompare,
  Globe,
  GraduationCap,
  Headphones,
  Layers,
  RefreshCw,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { db } from "@/lib/daypulse/db";
import { getOfflineConcept, removeOfflineConcept } from "@/lib/daypulse/offlineCourses";
import { useStudio } from "@/lib/context";
import MathRenderer from "@/components/MathRenderer";
import MermaidDiagram from "@/components/MermaidDiagram";
import InteractivePlot, { VisualSpec } from "@/components/InteractivePlot";
import CodeSandbox from "@/components/CodeSandbox";
import AVFocusPlayer from "@/components/AVFocusPlayer";
import VoiceInputButton from "@/components/VoiceInputButton";
import ParsonsWarmup from "@/components/ParsonsWarmup";

interface ConceptMeta {
  concept: {
    id: number;
    track_title: string;
    phase: number;
    slug: string;
    title: string;
    difficulty: number;
    estimated_minutes: number;
    mastery_score: number;
    status: string;
    sm2_interval_days: number;
    next_review_date: string | null;
  };
  prerequisites: Array<{ id: number; title: string; mastery_score: number; status: string }>;
  dependents: Array<{ id: number; title: string; mastery_score: number; status: string }>;
  local_mermaid_dag: string;
  linked_arena_problems: Array<{ id: number; title: string; language: string; difficulty: string }>;
}

interface LessonPayload {
  concept_id: number;
  version: number;
  source: string;
  llm_warning: string | null;
  web_citations: Array<{ title: string; url: string }>;
  lesson: {
    concept_title: string;
    tagline: string;
    intuition_first: string;
    prerequisites_checklist: {
      prerequisite_concepts: string[];
      readiness_questions: Array<{ question: string; quick_answer: string }>;
    };
    math_derivation: Array<{
      step_number: number;
      step_title: string;
      latex_equation: string;
      symbol_definitions: string[];
      why_this_step_works: string;
      geometric_meaning: string;
    }>;
    examples: {
      real_world_analogy: string;
      worked_numerical_hand_calc: string;
      edge_cases_and_counterexamples: string;
      scratch_python_numpy_code: string;
      domain_linked_example: string;
      interactive_visual_spec: VisualSpec;
    };
    active_checks: {
      mcqs: Array<{
        question: string;
        options: string[];
        correct_index: number;
        explanation: string;
      }>;
      derivation_gap_fill: {
        prompt: string;
        latex_with_blank: string;
        expected_missing_term: string;
        hint: string;
        explanation: string;
      };
      feynman_prompt: {
        scenario_prompt: string;
        must_cover_points: string[];
      };
    };
  };
}

export default function FirstPrinciplesLearnPage() {
  const params = useParams();
  const router = useRouter();
  const conceptId = String(params?.conceptId || "22");
  const { setPageContext, activeBlock, triggerTutorPrompt } = useStudio();

  const [meta, setMeta] = useState<ConceptMeta | null>(null);
  const [bundle, setBundle] = useState<LessonPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadedFromOffline, setLoadedFromOffline] = useState<boolean>(false);
  const [savedOffline, setSavedOffline] = useState<boolean>(false);
  const [tab, setTab] = useState<"derivation" | "examples" | "visual" | "sandbox" | "checks" | "adaptive_mock">(
    "derivation"
  );
  const [avMode, setAvMode] = useState<boolean>(false);

  // Adaptive Escalating Non-Repeating Mock state
  const [adaptiveMock, setAdaptiveMock] = useState<{
    tier_level: number;
    tier_title: string;
    tier_description: string;
    prior_mocks_taken: number;
    unique_questions_logged: number;
    source: string;
    questions: Array<{
      question: string;
      options: string[];
      correct_index: number;
      explanation: string;
      sub_skill?: string;
    }>;
  } | null>(null);
  const [adaptiveSelected, setAdaptiveSelected] = useState<Record<number, number>>({});
  const [loadingAdaptive, setLoadingAdaptive] = useState<boolean>(false);
  const [adaptiveResult, setAdaptiveResult] = useState<{
    score_pct: number;
    correct: number;
    total: number;
    tier_completed: number;
    next_recommended_tier: number;
    graded_questions: Array<{
      question: string;
      options: string[];
      selected: number;
      correct_index: number;
      correct: boolean;
      explanation: string;
    }>;
    replan_log: Record<string, unknown> | null;
  } | null>(null);

  // Active Quiz + Feynman state
  const [selectedMcqs, setSelectedMcqs] = useState<Record<number, number>>({});
  const [gapAnswer, setGapAnswer] = useState<string>("");
  const [feynmanText, setFeynmanText] = useState<string>("");
  const [grading, setGrading] = useState<boolean>(false);
  const [gradeResult, setGradeResult] = useState<Record<string, unknown> | null>(null);
  const [nextMissionStep, setNextMissionStep] = useState<{
    step_number: number;
    badge: string;
    title: string;
    cta_label: string;
    href: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tParam = sp.get("tab");
      if (sp.get("mode") === "av") {
        setAvMode(true);
      }
      if (
        tParam === "derivation" ||
        tParam === "examples" ||
        tParam === "visual" ||
        tParam === "sandbox" ||
        tParam === "checks" ||
        tParam === "adaptive_mock"
      ) {
        setTab(tParam);
      }
    }
  }, [conceptId]);

  const loadConceptAndLesson = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      const cidNum = Number(conceptId);
      try {
        const [mRes, lRes] = await Promise.all([
          apiFetch<ConceptMeta>(`/api/curriculum/concepts/${conceptId}`),
          apiFetch<LessonPayload>(
            `/api/curriculum/concepts/${conceptId}/lesson?refresh=${forceRefresh}&live_web=true`
          ),
        ]);
        setMeta(mRes);
        setBundle(lRes);
        setLoadedFromOffline(false);
        const cached = !Number.isNaN(cidNum) ? await getOfflineConcept(cidNum) : undefined;
        setSavedOffline(Boolean(cached));
        setSelectedMcqs({});
        setGapAnswer("");
        setGradeResult(null);
        setPageContext({
          route: `/learn/${mRes.concept.id}`,
          concept_id: mRes.concept.id,
          concept_title: mRes.concept.title,
        });
      } catch {
        const cached = !Number.isNaN(cidNum) ? await getOfflineConcept(cidNum) : undefined;
        if (cached) {
          const mRes = cached.meta as unknown as ConceptMeta;
          const lRes = cached.lessonPayload as unknown as LessonPayload;
          setMeta(mRes);
          setBundle(lRes);
          setLoadedFromOffline(true);
          setSavedOffline(true);
          setPageContext({
            route: `/learn/${mRes.concept.id}`,
            concept_id: mRes.concept.id,
            concept_title: mRes.concept.title,
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [conceptId, setPageContext]
  );

  const toggleSaveOffline = async () => {
    if (!meta || !bundle) return;
    const cidNum = meta.concept.id;
    if (savedOffline) {
      await removeOfflineConcept(cidNum);
      setSavedOffline(false);
      return;
    }
    await db.offlineLessons.put({
      conceptId: cidNum,
      title: meta.concept.title,
      trackTitle: meta.concept.track_title,
      meta: meta as unknown as Record<string, unknown>,
      lessonPayload: bundle as unknown as Record<string, unknown>,
      savedAt: new Date().toISOString(),
    });
    setSavedOffline(true);
  };

  useEffect(() => {
    loadConceptAndLesson(false);
  }, [loadConceptAndLesson]);

  const submitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meta || !bundle) return;
    setGrading(true);
    try {
      const mcqArr = bundle.lesson.active_checks.mcqs.map((_, idx) =>
        selectedMcqs[idx] !== undefined ? selectedMcqs[idx] : -1
      );
      const res = await apiFetch<Record<string, unknown>>("/api/assessment/submit", {
        method: "POST",
        body: JSON.stringify({
          concept_id: meta.concept.id,
          study_block_id: activeBlock?.id ?? null,
          mcq_selected_indices: mcqArr,
          derivation_answer: gapAnswer,
          feynman_explanation: feynmanText,
        }),
      });
      setGradeResult(res);
      const refreshedMeta = await apiFetch<ConceptMeta>(
        `/api/curriculum/concepts/${meta.concept.id}`
      );
      setMeta(refreshedMeta);
      const mRes = await apiFetch<{ current_step: typeof nextMissionStep }>("/api/copilot/mission");
      setNextMissionStep(mRes.current_step);
    } finally {
      setGrading(false);
    }
  };

  const generateAdaptiveMock = async () => {
    if (!meta) return;
    setLoadingAdaptive(true);
    setAdaptiveResult(null);
    setAdaptiveSelected({});
    try {
      const res = await apiFetch<NonNullable<typeof adaptiveMock>>(
        "/api/assessment/adaptive-mock/generate",
        {
          method: "POST",
          body: JSON.stringify({
            concept_id: meta.concept.id,
            num_questions: 5,
          }),
        }
      );
      setAdaptiveMock(res);
    } finally {
      setLoadingAdaptive(false);
    }
  };

  const submitAdaptiveMock = async () => {
    if (!meta || !adaptiveMock) return;
    setLoadingAdaptive(true);
    try {
      const sel = adaptiveMock.questions.map((_, idx) =>
        adaptiveSelected[idx] !== undefined ? adaptiveSelected[idx] : -1
      );
      const res = await apiFetch<NonNullable<typeof adaptiveResult>>(
        "/api/assessment/adaptive-mock/submit",
        {
          method: "POST",
          body: JSON.stringify({
            concept_id: meta.concept.id,
            tier_level: adaptiveMock.tier_level,
            questions: adaptiveMock.questions,
            selected_indices: sel,
          }),
        }
      );
      setAdaptiveResult(res);
      const refreshedMeta = await apiFetch<ConceptMeta>(
        `/api/curriculum/concepts/${meta.concept.id}`
      );
      setMeta(refreshedMeta);
      const mRes = await apiFetch<{ current_step: typeof nextMissionStep }>("/api/copilot/mission");
      setNextMissionStep(mRes.current_step);
    } finally {
      setLoadingAdaptive(false);
    }
  };

  if (loading || !meta || !bundle) {
    return (
      <div className="p-8 text-sm text-slate-400">
        Loading First-Principles Theory Studio...
      </div>
    );
  }

  const { lesson } = bundle;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {avMode && (
        <AVFocusPlayer
          lesson={lesson}
          trackTitle={meta.concept.track_title}
          phase={meta.concept.phase}
          masteryScore={meta.concept.mastery_score}
          onClose={() => setAvMode(false)}
          onJumpToTab={(targetTab) => setTab(targetTab)}
          onAskTutorFlagged={(prompt) => triggerTutorPrompt(prompt)}
        />
      )}

      {/* Header */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-indigo-300 font-semibold">
            Phase {meta.concept.phase} • {meta.concept.track_title}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-emerald-300">
              Mastery: {Math.round(meta.concept.mastery_score)}% ({meta.concept.status})
            </span>
            <button
              type="button"
              onClick={() => setAvMode(true)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 shadow-sm transition hover:opacity-95"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              <Headphones className="w-3.5 h-3.5" />
              Watch &amp; Listen (AV Focus Mode)
            </button>
            <button
              type="button"
              onClick={toggleSaveOffline}
              className="px-3 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition"
              style={
                savedOffline
                  ? {
                      backgroundColor: "var(--accent-sage-soft)",
                      borderColor: "var(--accent-sage)",
                      color: "var(--accent-sage)",
                    }
                  : {
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }
              }
              title="Cache this lesson & Video Mode data on-device for zero-signal offline study"
            >
              {savedOffline ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              {savedOffline ? "Saved Offline" : "Save Offline"}
            </button>
            <button
              type="button"
              onClick={() => loadConceptAndLesson(true)}
              disabled={refreshing}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Refreshing via Gemini + Web..." : "Refresh with Live Web Search"}
            </button>
          </div>
        </div>

        <h1 className="text-2xl font-bold text-white">{lesson.concept_title}</h1>
        <p className="text-xs text-slate-300">{lesson.tagline}</p>

        {loadedFromOffline && (
          <div
            className="p-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5"
            style={{
              backgroundColor: "var(--accent-cobalt-soft)",
              borderColor: "var(--accent-cobalt)",
              color: "var(--accent-cobalt)",
            }}
          >
            <CloudOff className="w-3.5 h-3.5" />
            Offline Study Mode — loaded from device cache (Interactive Video Mode &amp; Notes work 100% offline).
          </div>
        )}

        {bundle.llm_warning && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            {bundle.llm_warning}
          </div>
        )}

        {bundle.web_citations?.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] text-emerald-400 font-semibold">
              Grounded Sources:
            </span>
            {bundle.web_citations.map((c, i) => (
              <a
                key={i}
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] text-indigo-300 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                {c.title}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Auto-Advancing Next Guided Step Banner after Quiz / Mock completion */}
      {nextMissionStep && (
        <div className="rounded-xl bg-emerald-950/40 border-2 border-emerald-500/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-emerald-300">
              ✓ Progress Saved • Autopilot Next Guided Step (Step {nextMissionStep.step_number}: {nextMissionStep.badge})
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {nextMissionStep.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.push(nextMissionStep.href)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shrink-0"
          >
            {nextMissionStep.cta_label} →
          </button>
        </div>
      )}

      {/* Clickable Local Prerequisite Neighborhood DAG */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
          Prerequisite & Dependent Neighborhood DAG (Click Any Node to Jump)
        </div>
        <MermaidDiagram
          chart={meta.local_mermaid_dag}
          onNodeClick={(cid) => router.push(`/learn/${cid}`)}
        />
      </div>

      {/* Studio Mode Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
        {[
          { id: "derivation", label: "1. Intuition & Math Derivation", icon: BookOpen },
          { id: "examples", label: "2. All 6 Concrete Examples", icon: Layers },
          { id: "visual", label: "3. Interactive Visual Lab", icon: FlaskConical },
          { id: "sandbox", label: "4. Scratch Code Sandbox", icon: Code2 },
          { id: "checks", label: "5. Active Quiz & Feynman Teach-Back", icon: GraduationCap },
          { id: "adaptive_mock", label: "6. Adaptive Escalating Mock", icon: RefreshCw },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                active
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: INTUITION & DERIVATION */}
      {tab === "derivation" && (
        <div className="space-y-5">
          <div className="rounded-xl bg-indigo-950/30 border border-indigo-500/30 p-5 space-y-2">
            <h3 className="text-sm font-bold text-indigo-300">
              Zero-Jargon Physical & Everyday Intuition
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed">
              {lesson.intuition_first}
            </p>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Prerequisites & 3-Question Readiness Check
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {lesson.prerequisites_checklist.prerequisite_concepts.map((p, i) => (
                <span
                  key={i}
                  className="px-2.5 py-1 rounded-md bg-slate-950 border border-slate-800 text-xs text-indigo-300"
                >
                  {p}
                </span>
              ))}
            </div>
            <div className="space-y-2 pt-2">
              {lesson.prerequisites_checklist.readiness_questions.map((rq, idx) => (
                <details
                  key={idx}
                  className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs"
                >
                  <summary className="cursor-pointer font-semibold text-slate-200">
                    Q{idx + 1}: {rq.question}
                  </summary>
                  <p className="mt-2 text-emerald-300 pl-3 border-l-2 border-emerald-500">
                    {rq.quick_answer}
                  </p>
                </details>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-base font-bold text-white">
              Line-by-Line First-Principles Mathematical Derivation
            </h3>
            {lesson.math_derivation.map((step) => (
              <div
                key={step.step_number}
                className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
              >
                <div className="text-xs font-bold text-indigo-400 uppercase">
                  Step {step.step_number}: {step.step_title}
                </div>
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto">
                  <MathRenderer latex={step.latex_equation} displayMode={true} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80">
                    <div className="font-semibold text-slate-300 mb-1">Symbol Definitions</div>
                    <ul className="list-disc list-inside text-slate-400 space-y-0.5">
                      {step.symbol_definitions.map((s, si) => (
                        <li key={si}>
                          <MathRenderer text={`$${s.includes("\\") ? s : ""}$`} />{" "}
                          {!s.includes("\\") && s}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-1.5">
                    <div>
                      <span className="font-semibold text-emerald-400">Why it works: </span>
                      <span className="text-slate-300">{step.why_this_step_works}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-sky-400">Geometric meaning: </span>
                      <span className="text-slate-300">{step.geometric_meaning}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: ALL 6 EXAMPLES */}
      {tab === "examples" && (
        <div className="grid grid-cols-1 gap-4">
          {[
            {
              num: "Example 1",
              title: "Everyday Real-World Analogy",
              body: lesson.examples.real_world_analogy,
            },
            {
              num: "Example 2",
              title: "Worked Numerical Hand Calculation (Step-by-Step Small Numbers)",
              body: lesson.examples.worked_numerical_hand_calc,
            },
            {
              num: "Example 3",
              title: "Edge Cases, Counterexamples & Common Interview Traps",
              body: lesson.examples.edge_cases_and_counterexamples,
            },
            {
              num: "Example 5",
              title: "Target-Domain Application (Anomaly Detection / QML Thesis / CSE & Govt Exams)",
              body: lesson.examples.domain_linked_example,
            },
          ].map((card) => (
            <div
              key={card.num}
              className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-2"
            >
              <div className="text-xs font-bold text-indigo-400 uppercase">
                {card.num} • {card.title}
              </div>
              <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                {card.body}
              </p>
            </div>
          ))}

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-emerald-400 uppercase">
                Example 4 • From-Scratch Python / NumPy Implementation (Zero Black-Box)
              </div>
              <button
                type="button"
                onClick={() => setTab("sandbox")}
                className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
              >
                Execute in Scratch Sandbox →
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 overflow-x-auto">
              {lesson.examples.scratch_python_numpy_code}
            </pre>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-sky-400 uppercase">
                Example 6 • Parameterized Visual Lab ({lesson.examples.interactive_visual_spec.title})
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {lesson.examples.interactive_visual_spec.caption}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab("visual")}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold shrink-0"
            >
              Open Interactive Sliders →
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: INTERACTIVE VISUAL LAB */}
      {tab === "visual" && (
        <InteractivePlot spec={lesson.examples.interactive_visual_spec} />
      )}

      {/* TAB 4: SCRATCH CODE SANDBOX */}
      {tab === "sandbox" && (
        <div className="space-y-4">
          <ParsonsWarmup
            sourceCode={lesson.examples.scratch_python_numpy_code}
            language="python"
            title="60-Second Parsons Logic Warm-Up (Reorder Before Coding)"
          />
          <CodeSandbox
            language="python"
            initialCode={lesson.examples.scratch_python_numpy_code}
            drillMode={true}
            submitGrade={false}
            height="380px"
          />
          {meta.linked_arena_problems?.length > 0 && (
            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4">
              <div className="text-xs font-bold text-white mb-2">
                Linked Graded Coding & SQL Arena Drills for This Concept
              </div>
              <div className="flex flex-wrap gap-2">
                {meta.linked_arena_problems.map((p) => (
                  <Link
                    key={p.id}
                    href={`/arena?problemId=${p.id}`}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs text-indigo-300"
                  >
                    {p.title} ({p.language.toUpperCase()} • {p.difficulty}) →
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ACTIVE QUIZ + DERIVATION GAP-FILL + FEYNMAN TEACH-BACK */}
      {tab === "checks" && (
        <form onSubmit={submitAssessment} className="space-y-5">
          {/* 3 MCQs */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">
              Part A: Conceptual & Edge-Case Multiple Choice (35% Mastery Weight)
            </h3>
            {lesson.active_checks.mcqs.map((q, qIdx) => (
              <div
                key={qIdx}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-100">
                  {qIdx + 1}. {q.question}
                </div>
                <div className="space-y-1.5">
                  {q.options.map((opt, oIdx) => (
                    <label
                      key={oIdx}
                      className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer ${
                        selectedMcqs[qIdx] === oIdx
                          ? "bg-indigo-600/20 border-indigo-500 text-white"
                          : "bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-900"
                      }`}
                    >
                      <input
                        type="radio"
                        name={`mcq-${qIdx}`}
                        checked={selectedMcqs[qIdx] === oIdx}
                        onChange={() =>
                          setSelectedMcqs((prev) => ({ ...prev, [qIdx]: oIdx }))
                        }
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Derivation Gap-Fill */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Part B: Mathematical Derivation Gap-Fill
            </h3>
            <p className="text-xs text-slate-300">
              {lesson.active_checks.derivation_gap_fill.prompt}
            </p>
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
              <MathRenderer
                latex={lesson.active_checks.derivation_gap_fill.latex_with_blank}
                displayMode={true}
              />
            </div>
            <input
              type="text"
              value={gapAnswer}
              onChange={(e) => setGapAnswer(e.target.value)}
              placeholder={`Enter missing expression (Hint: ${lesson.active_checks.derivation_gap_fill.hint})`}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>

          {/* Feynman Teach-Back */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Part C: Unassisted Feynman Teach-Back (30% Mastery Weight)
              </h3>
              <VoiceInputButton
                label="Speak Feynman Explanation"
                onTranscriptAppend={(spoken) =>
                  setFeynmanText((prev) => (prev ? `${prev} ${spoken}` : spoken))
                }
              />
            </div>
            <p className="text-xs text-slate-300">
              {lesson.active_checks.feynman_prompt.scenario_prompt}
            </p>
            <textarea
              rows={5}
              value={feynmanText}
              onChange={(e) => setFeynmanText(e.target.value)}
              placeholder="Explain from scratch in your own words without looking back at notes..."
              className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={grading}
            className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-bold text-white"
          >
            {grading
              ? "Grading & Running Closed-Loop Re-Planner..."
              : "Submit Assessment → Update SM-2 Mastery & Daily Plan"}
          </button>

          {/* Grading & Closed-Loop Replan Output */}
          {gradeResult && (
            <div className="rounded-2xl bg-slate-900 border border-indigo-500/40 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-base font-bold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  Composite Mastery Updated:{" "}
                  <span className="font-mono text-indigo-300">
                    {String(
                      (gradeResult.composite_mastery as Record<string, unknown>)?.new_mastery
                    )}
                    %
                  </span>{" "}
                  (
                  {String(
                    (gradeResult.composite_mastery as Record<string, unknown>)?.new_status
                  )}
                  )
                </div>
                <div className="text-xs font-mono text-slate-400">
                  Next SM-2 Review:{" "}
                  {String(
                    (gradeResult.composite_mastery as Record<string, unknown>)
                      ?.next_review_date
                  )}
                </div>
              </div>

              {Boolean(gradeResult.replan_log) && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-1.5">
                  <div className="text-xs font-bold text-amber-300 uppercase flex items-center gap-1.5">
                    <GitCompare className="w-4 h-4" />
                    Closed-Loop Re-Planner Triggered (
                    {String(
                      (gradeResult.replan_log as Record<string, unknown>)?.triggered_by
                    )}
                    )
                  </div>
                  <p className="text-xs text-slate-100">
                    {String(
                      (gradeResult.replan_log as Record<string, unknown>)
                        ?.summary_diff_text
                    )}
                  </p>
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* TAB 6: ADAPTIVE ESCALATING NON-REPEATING MOCK (ALL CONCEPTS INCL. PARTIAL-FAMILIARITY) */}
      {tab === "adaptive_mock" && (
        <div className="space-y-5">
          <div className="rounded-xl bg-slate-900 border border-indigo-500/40 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                Escalating Difficulty Engine (Tiers 1 → 5) • Zero Repeated Questions
              </div>
              <h3 className="text-base font-bold text-white">
                Adaptive Progress Mock for {meta.concept.title}
              </h3>
              <p className="text-xs text-slate-400">
                Automatically calibrates to your current mastery ({Math.round(meta.concept.mastery_score)}%), excludes all previously asked questions in SQLite, and escalates difficulty as you improve — including concepts you already have partial familiarity with.
              </p>
            </div>

            <button
              type="button"
              onClick={generateAdaptiveMock}
              disabled={loadingAdaptive}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-2 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loadingAdaptive ? "animate-spin" : ""}`} />
              {loadingAdaptive
                ? "Generating Fresh Questions..."
                : adaptiveMock
                ? "Generate Brand-New Next Mock"
                : "Generate Fresh Adaptive Mock"}
            </button>
          </div>

          {adaptiveMock && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs">
                <span className="font-bold text-emerald-300">
                  {adaptiveMock.tier_title}:{" "}
                  <span className="font-normal text-slate-300">
                    {adaptiveMock.tier_description}
                  </span>
                </span>
                <span className="font-mono text-slate-400">
                  Prior Mocks: {adaptiveMock.prior_mocks_taken} • Excluded History:{" "}
                  {adaptiveMock.unique_questions_logged} Qs
                </span>
              </div>

              {adaptiveMock.questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-white">
                      Q{qIdx + 1}. {q.question}
                    </div>
                    {q.sub_skill && (
                      <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] text-indigo-300 shrink-0">
                        {q.sub_skill}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {q.options.map((opt, oIdx) => (
                      <label
                        key={oIdx}
                        className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer ${
                          adaptiveSelected[qIdx] === oIdx
                            ? "bg-indigo-600/20 border-indigo-500 text-white"
                            : "bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-950"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`adaptive-q-${qIdx}`}
                          checked={adaptiveSelected[qIdx] === oIdx}
                          onChange={() =>
                            setAdaptiveSelected((prev) => ({ ...prev, [qIdx]: oIdx }))
                          }
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={submitAdaptiveMock}
                disabled={loadingAdaptive}
                className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                {loadingAdaptive
                  ? "Grading & Escalating Difficulty..."
                  : "Submit Adaptive Mock → Update Mastery & Escalate Next Tier"}
              </button>
            </div>
          )}

          {adaptiveResult && (
            <div className="rounded-2xl bg-slate-900 border border-emerald-500/40 p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-bold text-white">
                  Score: {adaptiveResult.score_pct}% ({adaptiveResult.correct}/
                  {adaptiveResult.total})
                </span>
                <span className="px-2.5 py-1 rounded bg-indigo-500/20 text-indigo-200 font-mono font-bold">
                  Completed Tier {adaptiveResult.tier_completed} → Next Mock: Tier{" "}
                  {adaptiveResult.next_recommended_tier}
                </span>
              </div>

              {adaptiveResult.graded_questions.map((gq, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-lg border ${
                    gq.correct
                      ? "bg-emerald-950/25 border-emerald-700/50 text-emerald-200"
                      : "bg-rose-950/25 border-rose-700/50 text-rose-200"
                  }`}
                >
                  <div className="font-semibold">
                    Q{idx + 1}: {gq.correct ? "Correct" : `Incorrect (Correct: ${gq.options[gq.correct_index]})`}
                  </div>
                  <div className="text-slate-300 mt-1">{gq.explanation}</div>
                </div>
              ))}

              {adaptiveResult.replan_log && (
                <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200">
                  <strong>Re-Planner Updated:</strong>{" "}
                  {String(adaptiveResult.replan_log.summary_diff_text)}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

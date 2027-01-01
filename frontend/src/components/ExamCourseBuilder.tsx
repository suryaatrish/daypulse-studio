"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  CloudOff,
  Compass,
  Download,
  Film,
  Globe,
  Loader2,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fireInstantNotification } from "@/lib/daypulse/notifications";
import {
  listOfflineConcepts,
  saveCourseOffline,
} from "@/lib/daypulse/offlineCourses";
import type { OfflineLessonRecord } from "@/lib/daypulse/db";
import {
  loadLocalLearningPrefs,
  type UserLearningPreferences,
} from "@/components/LearningPreferencesModal";

export interface CourseConceptPreview {
  id: number;
  title: string;
  difficulty: number;
  estimated_minutes: number;
  mastery_score: number;
  has_lesson: boolean;
}

export interface ExamCourseJobItem {
  id: number;
  driver?: "serverless_step" | "background_thread";
  user_request: string;
  exam_name: string;
  conducting_body: string;
  target_weeks: number;
  requested_concepts: number;
  status:
    | "queued"
    | "extracting_syllabus"
    | "building_roadmap"
    | "generating_lessons"
    | "prewarming_audio"
    | "completed"
    | "failed";
  progress_pct: number;
  current_stage_message: string;
  total_concepts: number;
  completed_concepts: number;
  track_id: number | null;
  tracked_exam_id: number | null;
  concepts: CourseConceptPreview[];
  syllabus: {
    pattern_summary?: string;
    marking_scheme?: string;
    study_strategy?: string;
    high_yield_topics?: string[];
  };
  citations: Array<{ title: string; url: string }>;
  error_message: string;
  created_at: string;
  completed_at: string | null;
}

const DOMAIN_STARTERS: Record<
  "all" | "tech" | "nontech" | "exam" | "job",
  { label: string; prompts: string[] }
> = {
  all: {
    label: "Featured Starters",
    prompts: [
      "Teach me Executive Communication, Storytelling & High-Stakes Presentations from first principles",
      "Build a complete System Design & Distributed Backend Engineering course in 8 weeks",
      "Prepare me for GATE Data Science & AI 2027 focusing on Linear Algebra, Probability, ML, DBMS & Python",
      "Teach me Personal Finance, Tax Planning & Index Investing from ground zero",
    ],
  },
  tech: {
    label: "Technical Skills",
    prompts: [
      "Master Rust Programming, Ownership, Concurrency & Systems Engineering",
      "Build a deep Kubernetes, Docker & Cloud-Native DevOps course",
      "Teach me LLM Engineering, RAG, Agents & Evaluation from first principles",
      "Master Modern TypeScript, Next.js Architecture & Web Performance",
    ],
  },
  nontech: {
    label: "Non-Technical & Life Skills",
    prompts: [
      "Teach me Public Speaking, Persuasive Storytelling & Vocal Presence",
      "Master Negotiation, Conflict Resolution & Win-Win Deal Making",
      "Teach me Music Theory, Rhythm & Acoustic Guitar Fundamentals",
      "Master Product Management, User Discovery & Strategic Prioritization",
    ],
  },
  exam: {
    label: "Exams & Certifications",
    prompts: [
      "Prepare me for BARC OCES Computer Science with OS, DBMS, CN, COA & Algorithms",
      "Create an ISRO Scientist-B CS roadmap and lessons with edge-case numerical traps",
      "Prepare me for SEBI Grade A IT & RBI Grade B technical + finance syllabus",
      "Build a quantitative & verbal mastery course for GRE / CAT",
    ],
  },
  job: {
    label: "Jobs & Interview Prep",
    prompts: [
      "Prepare me end-to-end for Applied AI / ML Engineer interviews (coding, ML design & behavioral)",
      "Build a Backend & Data Platform Engineer interview course (SQL, Python, Distributed Systems)",
      "Prepare me for Quantitative Researcher interviews (Probability, Brainteasers & Market Microstructure)",
      "Master STAR Behavioral Interviews, Salary Negotiation & Leadership Communication",
    ],
  },
};

const STAGES = [
  { key: "extracting_syllabus", label: "1. Extract Syllabus" },
  { key: "building_roadmap", label: "2. Build Roadmap DAG" },
  { key: "generating_lessons", label: "3. Deep Lessons" },
  { key: "prewarming_audio", label: "4. Audio + Video Ready" },
];

function stageRank(status: ExamCourseJobItem["status"]): number {
  switch (status) {
    case "queued":
      return 0;
    case "extracting_syllabus":
      return 1;
    case "building_roadmap":
      return 2;
    case "generating_lessons":
      return 3;
    case "prewarming_audio":
      return 4;
    case "completed":
      return 5;
    default:
      return 0;
  }
}

export default function ExamCourseBuilder({
  onCourseUpdated,
}: {
  onCourseUpdated?: () => void;
}) {
  const [userRequest, setUserRequest] = useState("");
  const [rawSyllabus, setRawSyllabus] = useState("");
  const [showSyllabusPaste, setShowSyllabusPaste] = useState(false);
  const [targetWeeks, setTargetWeeks] = useState(8);
  const [numConcepts, setNumConcepts] = useState(6);
  const [useLiveWeb, setUseLiveWeb] = useState(true);
  const [prewarmAudio, setPrewarmAudio] = useState(true);
  const [starterCategory, setStarterCategory] = useState<"all" | "tech" | "nontech" | "exam" | "job">("all");
  const [savedPrefs, setSavedPrefs] = useState<UserLearningPreferences | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string>("");
  const [jobs, setJobs] = useState<ExamCourseJobItem[]>([]);
  const [offlineLessons, setOfflineLessons] = useState<OfflineLessonRecord[]>([]);
  const [savingCourseId, setSavingCourseId] = useState<number | null>(null);
  const [saveOfflineMsg, setSaveOfflineMsg] = useState<Record<number, string>>({});
  const prevStatusMapRef = useRef<Record<number, string>>({});

  const refreshOfflineList = useCallback(() => {
    listOfflineConcepts().then(setOfflineLessons).catch(() => {});
  }, []);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await apiFetch<{ jobs: ExamCourseJobItem[]; active_count: number }>(
        "/api/exams/course-jobs"
      );
      const list = res.jobs || [];

      // Detect newly completed jobs to notify the user immediately
      for (const j of list) {
        const prev = prevStatusMapRef.current[j.id];
        if (prev && prev !== "completed" && j.status === "completed") {
          fireInstantNotification(
            `Course Ready: ${j.exam_name}`,
            `${j.completed_concepts} full Video/Audio/Text lessons + Roadmap DAG are ready to study!`
          ).catch(() => {});
          onCourseUpdated?.();
        }
        prevStatusMapRef.current[j.id] = j.status;
      }

      setJobs(list);
    } catch {
      // Offline or unreachable backend
    }
  }, [onCourseUpdated]);

  useEffect(() => {
    fetchJobs();
    refreshOfflineList();
    setSavedPrefs(loadLocalLearningPrefs());
    const onPrefsUpdate = () => setSavedPrefs(loadLocalLearningPrefs());
    window.addEventListener("dp-learning-prefs-updated", onPrefsUpdate);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const buildPrompt = sp.get("build");
      if (buildPrompt) {
        setUserRequest(buildPrompt);
      }
    }
    return () => window.removeEventListener("dp-learning-prefs-updated", onPrefsUpdate);
  }, [fetchJobs]);

  const hasActiveJob = jobs.some((j) => j.status !== "completed" && j.status !== "failed");

  const activeServerlessJob = jobs.find(
    (j) =>
      j.driver === "serverless_step" &&
      j.status !== "completed" &&
      j.status !== "failed"
  );

  useEffect(() => {
    if (!hasActiveJob) return;
    if (activeServerlessJob) {
      let cancelled = false;
      const runStep = async () => {
        try {
          const res = await apiFetch<{ job: ExamCourseJobItem }>(
            `/api/exams/course-jobs/${activeServerlessJob.id}/advance`,
            { method: "POST" }
          );
          if (!cancelled && res.job) {
            if (res.job.status === "completed") {
              fireInstantNotification(
                `Course Ready: ${res.job.exam_name}`,
                `${res.job.completed_concepts} full Video/Audio/Text lessons + Roadmap DAG are ready to study!`
              ).catch(() => {});
              onCourseUpdated?.();
            }
            setJobs((prev) => prev.map((p) => (p.id === res.job.id ? res.job : p)));
          }
        } catch {
          // retry on next tick
        }
      };
      const t = setTimeout(runStep, 600);
      return () => {
        cancelled = true;
        clearTimeout(t);
      };
    }
    const iv = setInterval(fetchJobs, 3500);
    return () => clearInterval(iv);
  }, [hasActiveJob, activeServerlessJob, fetchJobs, onCourseUpdated]);

  const handleStartCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userRequest.trim()) return;
    setSubmitting(true);
    setBannerMsg("");
    try {
      const res = await apiFetch<{ job: ExamCourseJobItem; notice: string }>(
        "/api/exams/course-jobs",
        {
          method: "POST",
          body: JSON.stringify({
            user_request: userRequest.trim(),
            raw_syllabus_text: rawSyllabus.trim(),
            target_weeks: targetWeeks,
            requested_concepts: numConcepts,
            use_live_web: useLiveWeb,
            prewarm_audio: prewarmAudio,
          }),
        }
      );
      prevStatusMapRef.current[res.job.id] = res.job.status;
      setJobs((prev) => [res.job, ...prev.filter((p) => p.id !== res.job.id)]);
      setBannerMsg(
        `Processing started in background for "${res.job.exam_name}". Feel free to switch tabs or use DayPulse — we'll notify you live as your syllabus, roadmap & full Video/Audio/Text lessons are built.`
      );
      setUserRequest("");
      setRawSyllabus("");
      setShowSyllabusPaste(false);

      fireInstantNotification(
        `Preparing Exam Course: ${res.job.exam_name}`,
        "Extracting syllabus, building prerequisite roadmap & deep Video/Audio/Text lessons in background..."
      ).catch(() => {});
    } catch (err) {
      setBannerMsg(
        `Could not start course builder: ${err instanceof Error ? err.message : "Backend offline"}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteJob = async (jobId: number) => {
    try {
      await apiFetch(`/api/exams/course-jobs/${jobId}`, { method: "DELETE" });
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="indie-card-elevated rounded-2xl p-5 sm:p-6 space-y-5 border"
      style={{ borderColor: "var(--border-strong)" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div
            className="text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
            style={{ color: "var(--accent-terracotta)" }}
          >
            <Wand2 className="w-3.5 h-3.5" />
            Universal On-Demand Course &amp; Skill Maker · Technical, Non-Technical, Exams &amp; Jobs
          </div>
          <h2 className="font-serif text-xl sm:text-2xl font-semibold" style={{ color: "var(--ink-primary)" }}>
            Learn Any Skill, Role, or Exam → Full Roadmap + Video, Audio &amp; Text Lessons
          </h2>
          <p className="text-xs sm:text-sm max-w-3xl" style={{ color: "var(--ink-secondary)" }}>
            Ask for any technical skill, non-technical life skill (communication, finance, languages, music, leadership), job interview prep, or competitive exam. Processing runs in the background using your Gemini capabilities &amp; saved preferences, notifying you as lessons finish.
          </p>
        </div>

        <Link
          href="/roadmap"
          className="px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          style={{
            backgroundColor: "var(--bg-surface-alt)",
            borderColor: "var(--border-hairline)",
            color: "var(--ink-primary)",
          }}
        >
          <Compass className="w-3.5 h-3.5" style={{ color: "var(--accent-cobalt)" }} />
          View All Roadmaps
        </Link>
      </div>

      {/* Request Form */}
      <form onSubmit={handleStartCourse} className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            name="course_request_prompt"
            value={userRequest}
            onChange={(e) => setUserRequest(e.target.value)}
            placeholder='e.g. "Teach me Executive Communication & Storytelling", "Master Rust & Systems", or "Prepare me for GATE DA 2027"'
            className="flex-1 min-h-[44px] rounded-xl px-4 py-2.5 text-sm border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-strong)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="submit"
            disabled={submitting || !userRequest.trim()}
            className="min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-bold text-white inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 transition hover:opacity-95"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Starting...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Build Full Course in Background
              </>
            )}
          </button>
        </div>

        {/* Category Tabs + Saved Goals Quick Picks */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(DOMAIN_STARTERS) as Array<keyof typeof DOMAIN_STARTERS>).map((catKey) => (
              <button
                key={catKey}
                type="button"
                onClick={() => setStarterCategory(catKey)}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold border transition"
                style={
                  starterCategory === catKey
                    ? {
                        backgroundColor: "var(--accent-terracotta-soft)",
                        borderColor: "var(--accent-terracotta)",
                        color: "var(--accent-terracotta)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-muted)",
                      }
                }
              >
                {DOMAIN_STARTERS[catKey].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DOMAIN_STARTERS[starterCategory].prompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setUserRequest(p)}
                className="px-2.5 py-1 rounded-full text-[11px] border transition hover:opacity-85 text-left"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-secondary)",
                }}
              >
                + {p.slice(0, 62)}...
              </button>
            ))}
          </div>

          {savedPrefs && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] font-mono uppercase font-semibold" style={{ color: "var(--ink-muted)" }}>
                Your Saved Goals:
              </span>
              {[
                ...savedPrefs.non_technical_skills.slice(0, 2),
                ...savedPrefs.technical_skills.slice(0, 2),
                ...savedPrefs.target_exams.slice(0, 2),
                ...savedPrefs.target_jobs.slice(0, 1),
              ].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setUserRequest(`Build a complete first-principles course for: ${g}`)}
                  className="px-2 py-0.5 rounded-md text-[11px] font-medium border transition hover:opacity-90"
                  style={{
                    backgroundColor: "var(--accent-cobalt-soft)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--accent-cobalt)",
                  }}
                >
                  ★ {g}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Configuration Row */}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <label className="inline-flex items-center gap-1.5" style={{ color: "var(--ink-secondary)" }}>
            <span>Timeline:</span>
            <select
              value={targetWeeks}
              onChange={(e) => setTargetWeeks(Number(e.target.value))}
              className="rounded-lg border px-2 py-1 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              {[4, 6, 8, 10, 12, 16, 20, 24].map((w) => (
                <option key={w} value={w}>
                  {w} weeks
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5" style={{ color: "var(--ink-secondary)" }}>
            <span>Course Depth:</span>
            <select
              value={numConcepts}
              onChange={(e) => setNumConcepts(Number(e.target.value))}
              className="rounded-lg border px-2 py-1 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              <option value={4}>4 Deep Modules (Fast)</option>
              <option value={6}>6 Deep Modules (Balanced)</option>
              <option value={8}>8 Deep Modules (Thorough)</option>
              <option value={10}>10 Deep Modules (Comprehensive)</option>
              <option value={12}>12 Deep Modules (Full Exam)</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
            <input
              type="checkbox"
              checked={useLiveWeb}
              onChange={(e) => setUseLiveWeb(e.target.checked)}
              className="rounded"
            />
            <Globe className="w-3.5 h-3.5" style={{ color: "var(--accent-cobalt)" }} />
            <span>Live Google Search Syllabus Grounding</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--ink-secondary)" }}>
            <input
              type="checkbox"
              checked={prewarmAudio}
              onChange={(e) => setPrewarmAudio(e.target.checked)}
              className="rounded"
            />
            <Volume2 className="w-3.5 h-3.5" style={{ color: "var(--accent-sage)" }} />
            <span>Pre-warm Studio Audio</span>
          </label>

          <button
            type="button"
            onClick={() => setShowSyllabusPaste((v) => !v)}
            className="text-xs font-semibold underline underline-offset-2 ml-auto"
            style={{ color: "var(--accent-cobalt)" }}
          >
            {showSyllabusPaste ? "Hide Pasted Syllabus" : "+ Paste Official Syllabus Text (Optional)"}
          </button>
        </div>

        {showSyllabusPaste && (
          <textarea
            value={rawSyllabus}
            onChange={(e) => setRawSyllabus(e.target.value)}
            rows={4}
            placeholder="Paste official exam syllabus PDF text, module list, or weightage notes here (optional)..."
            className="w-full rounded-xl p-3 text-xs border font-mono"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          />
        )}
      </form>

      {bannerMsg && (
        <div
          className="rounded-xl px-4 py-3 border text-xs font-medium flex items-center gap-2"
          style={{
            backgroundColor: "var(--accent-sage-soft)",
            borderColor: "var(--accent-sage)",
            color: "var(--accent-sage)",
          }}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Live & Completed Course Build Jobs */}
      {jobs.length > 0 && (
        <div className="space-y-3 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
            Prepared &amp; In-Progress Exam Courses ({jobs.length})
          </div>

          <div className="space-y-3">
            {jobs.map((job) => {
              const isRunning = job.status !== "completed" && job.status !== "failed";
              const rank = stageRank(job.status);

              return (
                <div
                  key={job.id}
                  className="rounded-xl border p-4 space-y-3"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: isRunning
                      ? "var(--accent-terracotta)"
                      : job.status === "completed"
                      ? "var(--accent-sage)"
                      : "var(--border-hairline)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {job.exam_name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase inline-flex items-center gap-1"
                          style={{
                            backgroundColor: isRunning
                              ? "var(--accent-terracotta-soft)"
                              : job.status === "completed"
                              ? "var(--accent-sage-soft)"
                              : "var(--accent-ochre-soft)",
                            color: isRunning
                              ? "var(--accent-terracotta)"
                              : job.status === "completed"
                              ? "var(--accent-sage)"
                              : "var(--accent-ochre)",
                          }}
                        >
                          {isRunning && <Loader2 className="w-3 h-3 animate-spin" />}
                          {job.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                          {job.status === "completed"
                            ? `Ready · ${job.completed_concepts} Lessons`
                            : `${job.progress_pct}% · ${job.status.replace("_", " ")}`}
                        </span>
                        <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
                          {job.target_weeks}w plan
                        </span>
                      </div>
                      <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                        {job.current_stage_message}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {job.concepts.some((c) => c.has_lesson) && (
                        <button
                          type="button"
                          disabled={savingCourseId === job.id}
                          onClick={async () => {
                            const readyIds = job.concepts.filter((c) => c.has_lesson).map((c) => c.id);
                            setSavingCourseId(job.id);
                            setSaveOfflineMsg((m) => ({ ...m, [job.id]: `Saving 0/${readyIds.length}...` }));
                            const count = await saveCourseOffline(readyIds, (done, total) => {
                              setSaveOfflineMsg((m) => ({ ...m, [job.id]: `Saving ${done}/${total}...` }));
                            });
                            setSaveOfflineMsg((m) => ({ ...m, [job.id]: `Saved ${count}/${readyIds.length} offline ✓` }));
                            setSavingCourseId(null);
                            refreshOfflineList();
                          }}
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--accent-sage)",
                            color: "var(--accent-sage)",
                          }}
                          title="Save every lesson & Interactive Video Mode data into IndexedDB for offline study"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {saveOfflineMsg[job.id] || "Save Course Offline"}
                        </button>
                      )}
                      {job.track_id && (
                        <Link
                          href="/roadmap"
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--accent-cobalt)",
                            color: "var(--accent-cobalt)",
                          }}
                        >
                          <Compass className="w-3.5 h-3.5" /> Roadmap DAG
                        </Link>
                      )}
                      {!isRunning && (
                        <button
                          type="button"
                          onClick={() => handleDeleteJob(job.id)}
                          className="p-1.5 rounded-lg border opacity-70 hover:opacity-100"
                          style={{
                            borderColor: "var(--border-hairline)",
                            color: "var(--ink-muted)",
                          }}
                          title="Dismiss job card (keeps generated roadmap & lessons)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Bar + 4-Stage Stepper */}
                  <div className="space-y-2">
                    <div
                      className="w-full h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: "var(--bg-surface)" }}
                    >
                      <div
                        className="h-full transition-all duration-500 rounded-full"
                        style={{
                          width: `${Math.max(4, job.progress_pct)}%`,
                          backgroundColor:
                            job.status === "completed"
                              ? "var(--accent-sage)"
                              : "var(--accent-terracotta)",
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-mono">
                      {STAGES.map((st, idx) => {
                        const done = rank > idx + 1 || job.status === "completed";
                        const active = rank === idx + 1 && isRunning;
                        return (
                          <div
                            key={st.key}
                            className="px-2 py-1 rounded border text-center"
                            style={{
                              backgroundColor: done
                                ? "var(--accent-sage-soft)"
                                : active
                                ? "var(--accent-terracotta-soft)"
                                : "var(--bg-surface)",
                              borderColor: done
                                ? "var(--accent-sage)"
                                : active
                                ? "var(--accent-terracotta)"
                                : "var(--border-hairline)",
                              color: done
                                ? "var(--accent-sage)"
                                : active
                                ? "var(--accent-terracotta)"
                                : "var(--ink-muted)",
                            }}
                          >
                            {done ? "✓ " : active ? "● " : ""}
                            {st.label}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Extracted Pattern Summary */}
                  {job.syllabus?.pattern_summary && (
                    <div
                      className="rounded-lg p-3 text-xs border space-y-1"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <div>
                        <strong style={{ color: "var(--ink-primary)" }}>Syllabus Pattern:</strong>{" "}
                        {job.syllabus.pattern_summary}
                      </div>
                      {job.syllabus.study_strategy && (
                        <div>
                          <strong style={{ color: "var(--accent-sage)" }}>Strategy:</strong>{" "}
                          {job.syllabus.study_strategy}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Generated Lessons Grid (Clickable as each finishes!) */}
                  {job.concepts.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                      {job.concepts.map((c, idx) => (
                        <div
                          key={c.id}
                          className="rounded-lg border p-3 flex flex-col justify-between gap-2"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: c.has_lesson
                              ? "var(--border-strong)"
                              : "var(--border-hairline)",
                            opacity: c.has_lesson ? 1 : 0.72,
                          }}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono">
                              <span style={{ color: "var(--ink-muted)" }}>
                                Module {idx + 1} · D{c.difficulty}/5
                              </span>
                              <span
                                style={{
                                  color: c.has_lesson ? "var(--accent-sage)" : "var(--accent-ochre)",
                                }}
                              >
                                {c.has_lesson ? "✓ Video/Audio/Text" : "Preparing..."}
                              </span>
                            </div>
                            <div className="text-xs font-semibold leading-snug" style={{ color: "var(--ink-primary)" }}>
                              {c.title}
                            </div>
                          </div>

                          {c.has_lesson ? (
                            <div className="flex items-center gap-1.5 pt-1">
                              <Link
                                href={`/learn/${c.id}?mode=av`}
                                className="flex-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold text-white inline-flex items-center justify-center gap-1"
                                style={{ backgroundColor: "var(--accent-terracotta)" }}
                              >
                                <Film className="w-3 h-3" /> Video + Audio
                              </Link>
                              <Link
                                href={`/learn/${c.id}`}
                                className="px-2.5 py-1.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1"
                                style={{
                                  backgroundColor: "var(--bg-surface-alt)",
                                  borderColor: "var(--border-hairline)",
                                  color: "var(--ink-primary)",
                                }}
                              >
                                <BookOpen className="w-3 h-3" /> Text &amp; Code
                              </Link>
                            </div>
                          ) : (
                            <div className="text-[11px] inline-flex items-center gap-1.5" style={{ color: "var(--ink-muted)" }}>
                              <Loader2 className="w-3 h-3 animate-spin" /> Crafting deep lesson...
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Offline Saved Lessons Strip (Works on Trains / Zero Signal) */}
      {offlineLessons.length > 0 && (
        <div className="space-y-2 pt-3 border-t" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--accent-sage)" }}>
            <CloudOff className="w-3.5 h-3.5" />
            Saved Offline on This Device ({offlineLessons.length} Lessons — Zero Signal Ready)
          </div>
          <div className="flex flex-wrap gap-2">
            {offlineLessons.slice(0, 10).map((ol) => (
              <Link
                key={ol.conceptId}
                href={`/learn/${ol.conceptId}?mode=av`}
                className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition hover:opacity-85"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                <Film className="w-3 h-3" style={{ color: "var(--accent-terracotta)" }} />
                <span className="max-w-[200px] truncate">{ol.title}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

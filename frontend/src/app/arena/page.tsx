"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code,
  Database,
  DownloadCloud,
  Lightbulb,
  Plus,
  Search,
  Timer,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import CodeSandbox from "@/components/CodeSandbox";
import ParsonsWarmup from "@/components/ParsonsWarmup";

interface ProblemListItem {
  id: number;
  slug: string;
  title: string;
  language: "python" | "sql";
  category: string;
  difficulty: string;
  time_limit_minutes: number;
  solve_status: "solved" | "attempted" | "unsolved";
}

interface ProblemDetail extends ProblemListItem {
  description_md: string;
  starter_code: string;
  hints: string[];
  schema_preview: string;
  latest_submission_code: string | null;
}

interface ArenaStats {
  total_problems: number;
  python_count: number;
  sql_count: number;
  solved_count: number;
  by_category: Record<string, number>;
}

const PAGE_SIZE = 40;

function ArenaInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialLang = searchParams.get("lang") || "";
  const initialProbId = searchParams.get("problemId");

  const { setPageContext } = useStudio();
  const [nextMissionStep, setNextMissionStep] = useState<{
    step_number: number;
    badge: string;
    title: string;
    cta_label: string;
    href: string;
  } | null>(null);
  const [stats, setStats] = useState<ArenaStats | null>(null);
  const [problems, setProblems] = useState<ProblemListItem[]>([]);
  const [langFilter, setLangFilter] = useState<string>(initialLang);
  const [catFilter, setCatFilter] = useState<string>("");
  const [diffFilter, setDiffFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pageIndex, setPageIndex] = useState<number>(0);

  const [activeProblem, setActiveProblem] = useState<ProblemDetail | null>(null);
  const [revealedHints, setRevealedHints] = useState<number>(0);
  const [importing, setImporting] = useState<boolean>(false);
  const [importMsg, setImportMsg] = useState<string>("");

  // Timed Interview Mode countdown & Parsons Warm-Up toggle
  const [interviewSecondsLeft, setInterviewSecondsLeft] = useState<number | null>(null);
  const [showParsons, setShowParsons] = useState<boolean>(false);

  // Generate New Problem controls
  const [showGen, setShowGen] = useState<boolean>(false);
  const [genLang, setGenLang] = useState<"python" | "sql">("python");
  const [genTopic, setGenTopic] = useState<string>("Sliding Window Fraud Spike");
  const [genDiff, setGenDiff] = useState<"easy" | "medium" | "hard">("medium");
  const [generating, setGenerating] = useState<boolean>(false);

  const selectProblem = useCallback(
    async (pid: number) => {
      const det = await apiFetch<ProblemDetail>(`/api/arena/problems/${pid}`);
      setActiveProblem(det);
      setRevealedHints(0);
      setInterviewSecondsLeft(null);
      setPageContext({
        route: "/arena",
        concept_title: `Arena: ${det.title}`,
        code: det.latest_submission_code || det.starter_code,
      });
    },
    [setPageContext]
  );

  const loadStats = useCallback(async () => {
    try {
      const st = await apiFetch<ArenaStats>("/api/arena/stats");
      setStats(st);
    } catch {
      // ignore
    }
  }, []);

  const loadList = useCallback(async () => {
    const params = new URLSearchParams();
    if (langFilter) params.set("language", langFilter);
    if (catFilter) params.set("category", catFilter);
    if (diffFilter) params.set("difficulty", diffFilter);
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(pageIndex * PAGE_SIZE));

    const list = await apiFetch<ProblemListItem[]>(
      `/api/arena/problems?${params.toString()}`
    );
    setProblems(list);
    if (list.length > 0 && !activeProblem) {
      const targetId = initialProbId ? Number(initialProbId) : list[0].id;
      const found = list.find((p) => p.id === targetId) || list[0];
      selectProblem(found.id);
    }
  }, [activeProblem, catFilter, diffFilter, initialProbId, langFilter, pageIndex, searchQuery, selectProblem]);

  useEffect(() => {
    if (initialProbId) {
      selectProblem(Number(initialProbId));
    }
  }, [initialProbId, selectProblem]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (interviewSecondsLeft === null || interviewSecondsLeft <= 0) return;
    const iv = setInterval(() => {
      setInterviewSecondsLeft((s) => (s && s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(iv);
  }, [interviewSecondsLeft]);

  const handleImportPublic = async () => {
    setImporting(true);
    setImportMsg("");
    try {
      const res = await apiFetch<{
        mbpp_added: number;
        humaneval_added: number;
        codeforces_added: number;
        total_arena_problems: number;
        errors: string[];
      }>("/api/arena/import-public?cf_limit=600", { method: "POST" });
      setImportMsg(
        `Synced public banks: +${res.mbpp_added} MBPP, +${res.humaneval_added} HumanEval, +${res.codeforces_added} Codeforces (Total: ${res.total_arena_problems} genuine problems).`
      );
      await loadStats();
      await loadList();
    } catch (e) {
      setImportMsg(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const created = await apiFetch<ProblemDetail>("/api/arena/generate", {
        method: "POST",
        body: JSON.stringify({
          language: genLang,
          topic: genTopic,
          difficulty: genDiff,
        }),
      });
      setShowGen(false);
      await loadStats();
      await loadList();
      setActiveProblem(created);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">
              Python / DSA & SQL Coding Interview Arena
            </h1>
            {stats && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-bold">
                {stats.total_problems.toLocaleString()} Problems ({stats.solved_count} solved)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Zero-autocomplete Monaco drill environment • Isolated Python (-I + Matplotlib PNG) & In-Memory SQLite Grader
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleImportPublic}
            disabled={importing}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-emerald-300 flex items-center gap-1.5"
          >
            <DownloadCloud className="w-4 h-4" />
            {importing ? "Importing Public Banks..." : "Sync Public Banks (MBPP/HE/CF)"}
          </button>

          <button
            type="button"
            onClick={() => setShowGen((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Generate New Problem
          </button>
        </div>
      </div>

      {importMsg && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200">
          {importMsg}
        </div>
      )}

      {nextMissionStep && (
        <div className="rounded-xl bg-emerald-950/40 border-2 border-emerald-500/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-emerald-300">
              ✓ Problem Passed! Autopilot Next Guided Step (Step {nextMissionStep.step_number}: {nextMissionStep.badge})
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              {nextMissionStep.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setNextMissionStep(null);
              router.push(nextMissionStep.href);
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shrink-0"
          >
            {nextMissionStep.cta_label} →
          </button>
        </div>
      )}

      {showGen && (
        <form
          onSubmit={handleGenerate}
          className="rounded-xl bg-slate-900 border border-indigo-500/40 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs text-slate-300 mb-1">Language</label>
            <select
              value={genLang}
              onChange={(e) => setGenLang(e.target.value as "python" | "sql")}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              <option value="python">Python / DSA / ML</option>
              <option value="sql">SQL (SQLite Analytics/Fraud)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Topic</label>
            <input
              type="text"
              value={genTopic}
              onChange={(e) => setGenTopic(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Difficulty</label>
            <select
              value={genDiff}
              onChange={(e) => setGenDiff(e.target.value as "easy" | "medium" | "hard")}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={generating}
            className="py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
          >
            {generating ? "Generating..." : "Create & Open Problem"}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Problem Bank List */}
        <div className="lg:col-span-4 rounded-xl bg-slate-900 border border-slate-800 p-3.5 space-y-3 h-fit">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPageIndex(0);
              }}
              placeholder="Search 1,700+ problems (dp, graph, sql...)"
              className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Language & Source Filters */}
          <div className="flex flex-wrap gap-1.5">
            {[
              { k: "", label: "All" },
              { k: "python", label: "Python" },
              { k: "sql", label: "SQL" },
            ].map((b) => (
              <button
                key={b.k}
                type="button"
                onClick={() => {
                  setLangFilter(b.k);
                  setPageIndex(0);
                }}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  langFilter === b.k
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-950 text-slate-400"
                }`}
              >
                {b.label}
              </button>
            ))}

            <select
              value={catFilter}
              onChange={(e) => {
                setCatFilter(e.target.value);
                setPageIndex(0);
              }}
              className="rounded bg-slate-950 border border-slate-800 px-2 py-1 text-xs text-slate-300"
            >
              <option value="">All Sources</option>
              <option value="dsa">Curated DSA</option>
              <option value="ml_scratch">ML / QML Scratch</option>
              <option value="sql_core">SQL Core</option>
              <option value="sql_fraud">SQL Fraud</option>
              <option value="dsa_mbpp">MBPP (~974 w/ Tests)</option>
              <option value="dsa_humaneval">HumanEval (164 w/ Tests)</option>
              <option value="dsa_codeforces">Codeforces (600+ Rated)</option>
            </select>

            <select
              value={diffFilter}
              onChange={(e) => {
                setDiffFilter(e.target.value);
                setPageIndex(0);
              }}
              className="rounded bg-slate-950 border border-slate-800 px-2 py-1 text-xs text-slate-300"
            >
              <option value="">All Levels</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-1">
            {problems.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectProblem(p.id)}
                className={`w-full text-left p-2.5 rounded-lg border text-xs transition flex items-start justify-between gap-2 ${
                  activeProblem?.id === p.id
                    ? "bg-indigo-600/20 border-indigo-500 text-white"
                    : "bg-slate-950/70 border-slate-800/80 text-slate-300 hover:bg-slate-800/70"
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold flex items-center gap-1.5">
                    {p.language === "sql" ? (
                      <Database className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Code className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                    <span className="truncate">{p.title}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {p.category} • {p.difficulty} • {p.time_limit_minutes}m
                  </div>
                </div>
                {p.solve_status === "solved" && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
              </button>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
            <button
              type="button"
              disabled={pageIndex === 0}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="font-mono text-slate-400">
              Page {pageIndex + 1} ({problems.length} shown)
            </span>
            <button
              type="button"
              disabled={problems.length < PAGE_SIZE}
              onClick={() => setPageIndex((p) => p + 1)}
              className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 flex items-center gap-1"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Problem Spec + Monaco Sandbox */}
        <div className="lg:col-span-8 space-y-4">
          {activeProblem && (
            <>
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-white">{activeProblem.title}</h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowParsons((v) => !v)}
                      className="px-3 py-1 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-200 text-xs font-semibold"
                    >
                      {showParsons ? "Hide Warm-Up" : "60s Parsons Warm-Up"}
                    </button>
                    {interviewSecondsLeft === null ? (
                      <button
                        type="button"
                        onClick={() =>
                          setInterviewSecondsLeft(activeProblem.time_limit_minutes * 60)
                        }
                        className="px-3 py-1 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Timer className="w-3.5 h-3.5" />
                        Start {activeProblem.time_limit_minutes}m Timed Interview
                      </button>
                    ) : (
                      <span className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 font-mono text-xs font-bold text-rose-200 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {Math.floor(interviewSecondsLeft / 60)}:
                        {String(interviewSecondsLeft % 60).padStart(2, "0")}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-200 whitespace-pre-line leading-relaxed break-words">
                  {activeProblem.description_md}
                </p>

                {activeProblem.schema_preview && (
                  <details className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs">
                    <summary className="cursor-pointer font-semibold text-amber-300">
                      Inspect SQLite Table Schema
                    </summary>
                    <pre className="mt-2 font-mono text-[11px] text-slate-300 overflow-x-auto">
                      {activeProblem.schema_preview.trim()}
                    </pre>
                  </details>
                )}

                {/* Progressive 3-Level Hints */}
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-300 flex items-center gap-1">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      Progressive First-Principles Hints ({revealedHints}/
                      {activeProblem.hints.length})
                    </span>
                    {revealedHints < activeProblem.hints.length && (
                      <button
                        type="button"
                        onClick={() => setRevealedHints((h) => h + 1)}
                        className="text-xs text-indigo-300 hover:underline"
                      >
                        Reveal Hint {revealedHints + 1} →
                      </button>
                    )}
                  </div>
                  {activeProblem.hints.slice(0, revealedHints).map((h, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-700/40 text-xs text-amber-200"
                    >
                      <strong>Hint {idx + 1}:</strong> {h}
                    </div>
                  ))}
                </div>
              </div>

              {showParsons && (
                <ParsonsWarmup
                  sourceCode={
                    activeProblem.latest_submission_code ||
                    activeProblem.starter_code ||
                    activeProblem.schema_preview
                  }
                  language={activeProblem.language}
                  title={`60-Second Warm-Up: ${activeProblem.title}`}
                />
              )}

              <CodeSandbox
                language={activeProblem.language}
                initialCode={
                  activeProblem.latest_submission_code || activeProblem.starter_code
                }
                problemId={activeProblem.id}
                drillMode={true}
                submitGrade={true}
                height="350px"
                onResult={async (res) => {
                  loadStats();
                  loadList();
                  if (res.all_passed) {
                    try {
                      const mRes = await apiFetch<{ current_step: typeof nextMissionStep }>(
                        "/api/copilot/mission"
                      );
                      setNextMissionStep(mRes.current_step);
                    } catch {
                      // ignore
                    }
                  }
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ArenaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-400">Loading Coding Arena...</div>}>
      <ArenaInner />
    </Suspense>
  );
}

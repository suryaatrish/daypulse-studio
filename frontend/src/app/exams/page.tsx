"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, Clock, ExternalLink, Globe, Play, TriangleAlert } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import ExamCourseBuilder from "@/components/ExamCourseBuilder";

interface TrackedExamItem {
  id: number;
  exam_name: string;
  conducting_body: string;
  category: string;
  eligibility_match: string;
  application_start: string;
  application_deadline: string;
  exam_date: string;
  interview_or_stage2_date: string;
  pay_grade_or_ctc: string;
  official_portal_url: string;
  syllabus_topics: string[];
  decision_status: string;
  notes: string;
}

interface CatalogResponse {
  presets: Record<string, { category: string; topics: string[] }>;
  ingested_syllabi: Array<{ id: number; title: string; topics: string[]; summary: string }>;
  weak_topic_error_log: Array<{
    attempt_id: number;
    exam_name: string;
    topic: string;
    score_pct: number;
    created_at: string;
  }>;
  tracked_exams?: TrackedExamItem[];
}

interface MockQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export default function ExamsEnginePage() {
  const { setPageContext } = useStudio();
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [examName, setExamName] = useState<string>("BARC OCES / DGFS (CSE & AI)");
  const [selectedTopic, setSelectedTopic] = useState<string>(
    "Operating Systems (Paging, Semaphores, Deadlocks)"
  );
  const [fetchingSyllabus, setFetchingSyllabus] = useState<boolean>(false);
  const [fetchedSyllabus, setFetchedSyllabus] = useState<{
    pattern_summary: string;
    high_yield_topics: string[];
    first_principles_study_strategy: string;
  } | null>(null);
  const [citations, setCitations] = useState<Array<{ title: string; url: string }>>([]);

  // Timed Mock State
  const [mockQuestions, setMockQuestions] = useState<MockQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [mockRunning, setMockRunning] = useState<boolean>(false);
  const [mockResult, setMockResult] = useState<Record<string, unknown> | null>(null);

  const loadCatalog = useCallback(async () => {
    const res = await apiFetch<CatalogResponse>("/api/exams/catalog");
    setCatalog(res);
    setPageContext({
      route: "/exams",
      concept_title: `Govt & Technical Exams: ${examName}`,
    });
  }, [examName, setPageContext]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (!mockRunning || secondsLeft <= 0) return;
    const iv = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(iv);
  }, [mockRunning, secondsLeft]);

  const handleFetchLiveSyllabus = async () => {
    setFetchingSyllabus(true);
    try {
      const res = await apiFetch<{
        syllabus: {
          pattern_summary: string;
          high_yield_topics: string[];
          first_principles_study_strategy: string;
        };
        web_citations: Array<{ title: string; url: string }>;
      }>("/api/exams/fetch-syllabus", {
        method: "POST",
        body: JSON.stringify({ exam_name: examName, use_live_web: true }),
      });
      setFetchedSyllabus(res.syllabus);
      setCitations(res.web_citations || []);
      if (res.syllabus.high_yield_topics.length > 0) {
        setSelectedTopic(res.syllabus.high_yield_topics[0]);
      }
      await loadCatalog();
    } finally {
      setFetchingSyllabus(false);
    }
  };

  const startMockTest = async () => {
    const res = await apiFetch<{
      time_limit_seconds: number;
      questions: MockQuestion[];
    }>("/api/exams/generate-mock", {
      method: "POST",
      body: JSON.stringify({
        exam_name: examName,
        topic: selectedTopic,
        num_questions: 5,
      }),
    });
    setMockQuestions(res.questions);
    setAnswers({});
    setMockResult(null);
    setSecondsLeft(res.time_limit_seconds);
    setMockRunning(true);
  };

  const submitMockTest = async () => {
    setMockRunning(false);
    const selArr = mockQuestions.map((_, i) =>
      answers[i] !== undefined ? answers[i] : -1
    );
    const res = await apiFetch<Record<string, unknown>>("/api/exams/submit-mock", {
      method: "POST",
      body: JSON.stringify({
        exam_name: examName,
        topic: selectedTopic,
        questions: mockQuestions,
        selected_indices: selArr,
      }),
    });
    setMockResult(res);
    await loadCatalog();
  };

  const activeTopics =
    fetchedSyllabus?.high_yield_topics ||
    catalog?.presets?.[examName]?.topics ||
    [];

  const updateExamDecision = async (examId: number, status: string) => {
    await apiFetch(`/api/exams/tracked/${examId}`, {
      method: "PATCH",
      body: JSON.stringify({ decision_status: status }),
    });
    await loadCatalog();
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <div className="text-xs uppercase tracking-wider text-sky-400 font-semibold flex items-center gap-1.5">
          <Award className="w-4 h-4" />
          BARC • DRDO • ISRO • NIC • RBI Grade B • SEBI Grade A • AAI ATC • Custom Exams
        </div>
        <h1 className="text-2xl font-bold text-white mt-1">
          Autonomous Exam Course Builder, Calendar &amp; Timed Mock Engine
        </h1>
      </div>

      {/* Autonomous Deep Exam Course Builder (Syllabus -> Roadmap -> Video/Audio/Text Lessons) */}
      <ExamCourseBuilder onCourseUpdated={loadCatalog} />

      {/* Tracked Open & Watchlist Exam Calendar (Separate Application Deadline & Exam Date) */}
      {catalog?.tracked_exams && catalog.tracked_exams.length > 0 && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">
              Open & Watchlist Technical / Govt Exam Calendar ({catalog.tracked_exams.length} Tracked)
            </h2>
            <span className="text-[11px] text-slate-400">
              Application Deadlines & Exam Dates tracked strictly in separate columns
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-950 text-slate-300 text-left">
                <tr>
                  <th className="px-3 py-2.5 border-b border-slate-800">Exam & Authority</th>
                  <th className="px-3 py-2.5 border-b border-slate-800">Application Deadline</th>
                  <th className="px-3 py-2.5 border-b border-slate-800">Exam / Selection Date</th>
                  <th className="px-3 py-2.5 border-b border-slate-800">Pay / Eligibility</th>
                  <th className="px-3 py-2.5 border-b border-slate-800">Decision Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {catalog.tracked_exams.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-950/60">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-white">{ex.exam_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {ex.conducting_body} •{" "}
                        <a
                          href={ex.official_portal_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-300 hover:underline"
                        >
                          Official Portal
                        </a>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-amber-300">
                      {ex.application_deadline}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-sky-300">
                      {ex.exam_date}
                    </td>
                    <td className="px-3 py-2.5 text-slate-300 max-w-xs">
                      <div>{ex.pay_grade_or_ctc}</div>
                      <div className="text-[11px] text-slate-400 truncate" title={ex.eligibility_match}>
                        {ex.eligibility_match}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={ex.decision_status}
                        onChange={(e) => updateExamDecision(ex.id, e.target.value)}
                        className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200"
                      >
                        <option value="decide_soon">decide_soon</option>
                        <option value="apply_now">apply_now</option>
                        <option value="registered">registered</option>
                        <option value="watchlist">watchlist</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Exam & Live Grounded Syllabus Fetcher */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Target Exam</label>
            <select
              value={examName}
              onChange={(e) => {
                const next = e.target.value;
                setExamName(next);
                const firstT = catalog?.presets?.[next]?.topics?.[0];
                if (firstT) setSelectedTopic(firstT);
              }}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              {Object.keys(catalog?.presets || {}).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              High-Yield Topic for Timed Mock
            </label>
            <select
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            >
              {activeTopics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleFetchLiveSyllabus}
              disabled={fetchingSyllabus}
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              {fetchingSyllabus ? "Searching..." : "Live Syllabus Fetch"}
            </button>

            <button
              type="button"
              onClick={startMockTest}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Start Timed Mock
            </button>
          </div>
        </div>

        {fetchedSyllabus && (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
            <div className="font-bold text-indigo-300">Pattern & Marking Scheme</div>
            <p className="text-slate-300">{fetchedSyllabus.pattern_summary}</p>
            <div className="font-bold text-emerald-300 pt-1">
              First-Principles Preparation Strategy
            </div>
            <p className="text-slate-300">
              {fetchedSyllabus.first_principles_study_strategy}
            </p>
            {citations.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {citations.map((c, i) => (
                  <a
                    key={i}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-300 hover:underline flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" /> {c.title}
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Active Timed Mock Runner */}
      {mockQuestions.length > 0 && (
        <div className="rounded-xl bg-slate-900 border border-indigo-500/40 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              Timed Mock Sprint: {examName} — {selectedTopic}
            </h2>
            <span className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 font-mono text-xs font-bold text-rose-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
            </span>
          </div>

          {mockQuestions.map((q, qIdx) => (
            <div
              key={qIdx}
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
            >
              <div className="font-semibold text-white">
                Q{qIdx + 1}. {q.question}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {q.options.map((opt, oIdx) => (
                  <label
                    key={oIdx}
                    className={`p-2.5 rounded-lg border cursor-pointer flex items-center gap-2 ${
                      answers[qIdx] === oIdx
                        ? "bg-indigo-600/25 border-indigo-500 text-white"
                        : "bg-slate-900 border-slate-800 text-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`exam-q-${qIdx}`}
                      checked={answers[qIdx] === oIdx}
                      onChange={() =>
                        setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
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
            onClick={submitMockTest}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
          >
            Submit Mock & Sync Weak Topics to Re-Planner
          </button>

          {mockResult && (
            <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/40 text-xs space-y-2">
              <div className="text-sm font-bold text-white">
                Score: {String(mockResult.score_pct)}% ({String(mockResult.correct)}/
                {String(mockResult.total)})
              </div>
              {Boolean(mockResult.replan_triggered) && (
                <div className="p-2.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200">
                  <strong>Re-Planner Triggered:</strong>{" "}
                  {String(mockResult.replan_triggered)}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Weak-Topic Error Log */}
      {catalog && catalog.weak_topic_error_log.length > 0 && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
            <TriangleAlert className="w-4 h-4" />
            Weak-Topic Error Log (Auto-Wired to Re-Planner)
          </h3>
          <div className="space-y-2">
            {catalog.weak_topic_error_log.map((item) => (
              <div
                key={item.attempt_id}
                className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs flex items-center justify-between"
              >
                <div>
                  <span className="font-semibold text-white">{item.exam_name}</span> •{" "}
                  <span className="text-slate-300">{item.topic}</span>
                </div>
                <span className="font-mono text-rose-300 font-bold">
                  {item.score_pct}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Compass, GitBranch, GitCompare, Layers } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import MermaidDiagram from "@/components/MermaidDiagram";

interface ConceptItem {
  id: number;
  slug: string;
  title: string;
  difficulty: number;
  estimated_minutes: number;
  mastery_score: number;
  status: string;
  next_review_date: string | null;
  is_critical_path: boolean;
}

interface TrackItem {
  id: number;
  slug: string;
  title: string;
  priority_weight: number;
  phase: number;
  target_completion_week: number;
  description: string;
  avg_mastery_pct: number;
  concepts: ConceptItem[];
}

interface RoadmapResponse {
  tracks: TrackItem[];
  mermaid_dag: string;
  replan_logs: Array<{
    id: number;
    triggered_by: string;
    summary_diff_text: string;
    deadline_risk_level: string;
    created_at: string;
  }>;
}

const PHASE_LABELS: Record<number, string> = {
  1: "Phase 1 (Weeks 1–5) — Fresher Foundation Sprint (Python, SQL, Unassisted DSA, Math/Stats)",
  2: "Phase 2 (Weeks 6–11) — Classical ML, Anomaly Detection, Core CS & Portfolio Project 1",
  3: "Phase 3 (Weeks 12–16) — Deep Learning, Ground-Zero QML Thesis Rebuild & Project 2",
  4: "Phase 4 (Weeks 17–21) — Interview Conversion, SCES 2027 Viva Defense & Exam Sprints",
};

export default function RoadmapPage() {
  const router = useRouter();
  const { setPageContext } = useStudio();
  const [data, setData] = useState<RoadmapResponse | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<number | null>(null);
  const [activePhase, setActivePhase] = useState<number>(0);

  const loadRoadmap = useCallback(
    async (trackId: number | null) => {
      const q = trackId ? `?track_id=${trackId}` : "";
      const res = await apiFetch<RoadmapResponse>(`/api/curriculum/roadmap${q}`);
      setData(res);
      setPageContext({
        route: "/roadmap",
        concept_title: "21-Week May 2027 Critical-Path Roadmap & Prerequisite DAG",
      });
    },
    [setPageContext]
  );

  useEffect(() => {
    loadRoadmap(selectedTrackId);
  }, [loadRoadmap, selectedTrackId]);

  if (!data) {
    return <div className="p-8 text-sm text-slate-400">Loading 21-Week May 2027 Roadmap...</div>;
  }

  const phases = [1, 2, 3, 4].filter((p) => activePhase === 0 || activePhase === p);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            27 hrs/week • ~567 Total Sprint Hours → May 31, 2027
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">
            21-Week Critical-Path Roadmap & Prerequisite DAG
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          <Link
            href="/exams"
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            + Build Exam Course
          </Link>
          {[0, 1, 2, 3, 4].map((ph) => (
            <button
              key={ph}
              type="button"
              onClick={() => setActivePhase(ph)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                activePhase === ph
                  ? "bg-indigo-600 border-indigo-400 text-white"
                  : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {ph === 0 ? "All 4 Phases" : `Phase ${ph}`}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Clickable Prerequisite Dependency Graph */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-emerald-400" />
              Interactive Prerequisite Dependency Graph (Click Any Node to Open Studio)
            </h2>
            <p className="text-xs text-slate-400">
              Solid arrows = hard prerequisites (must reach ≥65% to unlock); dashed = recommended. Green = Mastered (≥85%), Blue = In Progress, Red = Needs Remediation.
            </p>
          </div>
          <select
            value={selectedTrackId ?? ""}
            onChange={(e) =>
              setSelectedTrackId(e.target.value ? Number(e.target.value) : null)
            }
            className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="">All Tracks (Full Curriculum DAG)</option>
            {data.tracks.map((t) => (
              <option key={t.id} value={t.id}>
                Phase {t.phase}: {t.title}
              </option>
            ))}
          </select>
        </div>

        <MermaidDiagram
          chart={data.mermaid_dag}
          onNodeClick={(cid) => router.push(`/learn/${cid}`)}
        />
      </div>

      {/* Phases 1-4 Track & Mastery Heatmap Grid */}
      {phases.map((ph) => {
        const phTracks = data.tracks.filter((t) => t.phase === ph);
        return (
          <section key={ph} className="space-y-3">
            <h2 className="text-sm font-bold text-indigo-300 uppercase tracking-wide flex items-center gap-2">
              <Layers className="w-4 h-4" />
              {PHASE_LABELS[ph]}
            </h2>

            <div className="space-y-4">
              {phTracks.map((tr) => (
                <div
                  key={tr.id}
                  className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">{tr.title}</h3>
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[11px] font-mono">
                          Priority {tr.priority_weight}/10 • Target Wk {tr.target_completion_week}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{tr.description}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-bold font-mono text-emerald-400">
                        {tr.avg_mastery_pct}%
                      </div>
                      <div className="text-[11px] text-slate-400">Avg Mastery</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {tr.concepts.map((c) => {
                      const badgeColor =
                        c.status === "mastered"
                          ? "border-emerald-500/50 bg-emerald-950/25"
                          : c.status === "needs_remediation"
                          ? "border-rose-500/60 bg-rose-950/30"
                          : c.status === "in_progress"
                          ? "border-indigo-500/40 bg-indigo-950/25"
                          : c.status === "locked"
                          ? "border-slate-800 bg-slate-950/40 opacity-65"
                          : "border-slate-800 bg-slate-950/80";

                      return (
                        <Link
                          key={c.id}
                          href={`/learn/${c.id}`}
                          className={`p-3 rounded-xl border ${badgeColor} hover:border-indigo-400 transition block space-y-2`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-100 leading-snug">
                              {c.title}
                            </span>
                            <span className="font-mono text-xs font-bold text-indigo-300 shrink-0">
                              {Math.round(c.mastery_score)}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full ${
                                c.mastery_score >= 85
                                  ? "bg-emerald-500"
                                  : c.status === "needs_remediation"
                                  ? "bg-rose-500"
                                  : "bg-indigo-500"
                              }`}
                              style={{ width: `${Math.max(3, c.mastery_score)}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                            <span>{c.status.replace("_", " ")}</span>
                            <span>
                              D{c.difficulty}/5 • {c.estimated_minutes}m
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {/* Re-Plan Audit Diff Log */}
      <section className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <GitCompare className="w-4 h-4 text-indigo-400" />
          Closed-Loop Re-Plan Change History ({data.replan_logs.length})
        </h2>
        <div className="space-y-2">
          {data.replan_logs.map((r) => (
            <div
              key={r.id}
              className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono uppercase text-[10px]">
                  {r.triggered_by}
                </span>
                <span className="text-slate-500 font-mono text-[11px]">
                  {new Date(r.created_at).toLocaleString()} • {r.deadline_risk_level}
                </span>
              </div>
              <p className="text-slate-200">{r.summary_diff_text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

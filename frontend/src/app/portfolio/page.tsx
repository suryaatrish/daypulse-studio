"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FolderGit2, Github, Lock, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";

interface MilestoneItem {
  id: number;
  milestone_index: number;
  title: string;
  deliverable_spec: string;
  verification_prompt: string;
  verification_quiz_passed: boolean;
  user_explanation: string;
  verification_feedback: string;
  checklist_state: Record<string, boolean>;
  status: string;
}

interface ProjectItem {
  id: number;
  slug: string;
  title: string;
  repo_url: string;
  phase: number;
  tech_stack: string[];
  architecture_spec_md: string;
  git_docker_checklist: string[];
  status: string;
  progress_pct: number;
  milestones: MilestoneItem[];
}

export default function PortfolioBuilderPage() {
  const { setPageContext } = useStudio();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [activeMilestone, setActiveMilestone] = useState<MilestoneItem | null>(null);
  const [activeProject, setActiveProject] = useState<ProjectItem | null>(null);
  const [repoInput, setRepoInput] = useState<string>("");
  const [explanation, setExplanation] = useState<string>("");
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [verifying, setVerifying] = useState<boolean>(false);
  const [verifyMsg, setVerifyMsg] = useState<string>("");

  const loadProjects = useCallback(async () => {
    const list = await apiFetch<ProjectItem[]>("/api/portfolio/projects");
    setProjects(list);
    setPageContext({
      route: "/portfolio",
      concept_title: "Guided GitHub Portfolio Builder (Projects 1 & 2)",
    });
  }, [setPageContext]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const openVerifyDrawer = (proj: ProjectItem, ms: MilestoneItem) => {
    setActiveProject(proj);
    setActiveMilestone(ms);
    setRepoInput(proj.repo_url || "");
    setExplanation(ms.user_explanation || "");
    setChecks(ms.checklist_state || {});
    setVerifyMsg("");
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMilestone) return;
    setVerifying(true);
    try {
      const res = await apiFetch<{
        passed: boolean;
        score_pct: number;
        feedback: string;
      }>(`/api/portfolio/milestones/${activeMilestone.id}/verify`, {
        method: "POST",
        body: JSON.stringify({
          milestone_id: activeMilestone.id,
          repo_url: repoInput,
          checklist_state: checks,
          code_explanation: explanation,
        }),
      });
      setVerifyMsg(`${res.passed ? "PASSED" : "NEEDS DEPTH"} (${res.score_pct}%): ${res.feedback}`);
      await loadProjects();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <div className="text-xs uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
          <FolderGit2 className="w-3.5 h-3.5" />
          Zero Toy Notebooks • Deployable Production GitHub Portfolio
        </div>
        <h1 className="text-2xl font-bold text-white mt-1">
          Guided GitHub Portfolio Builder
        </h1>
      </div>

      {projects.map((proj) => (
        <div
          key={proj.id}
          className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[11px] font-mono">
                Phase {proj.phase} Flagship Deliverable • {proj.progress_pct}% Verified
              </span>
              <h2 className="text-lg font-bold text-white">{proj.title}</h2>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {proj.tech_stack.map((ts) => (
                  <span
                    key={ts}
                    className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300 font-mono"
                  >
                    {ts}
                  </span>
                ))}
              </div>
            </div>

            {proj.repo_url && (
              <a
                href={proj.repo_url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-indigo-300 flex items-center gap-1.5"
              >
                <Github className="w-4 h-4" />
                Repository Linked
              </a>
            )}
          </div>

          <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
            {proj.architecture_spec_md}
          </pre>

          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-200 uppercase">
              5 Verified Engineering Milestones (Mandatory &ldquo;Explain Your Code&rdquo; Gate)
            </div>
            {proj.milestones.map((ms) => (
              <div
                key={ms.id}
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                  ms.status === "completed"
                    ? "bg-emerald-950/20 border-emerald-700/50"
                    : "bg-slate-950/70 border-slate-800"
                }`}
              >
                <div className="space-y-1 max-w-3xl">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    {ms.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    Milestone {ms.milestone_index}: {ms.title}
                  </div>
                  <p className="text-xs text-slate-400">{ms.deliverable_spec}</p>
                  {ms.verification_feedback && (
                    <p className="text-[11px] text-indigo-300">
                      Last Verification: {ms.verification_feedback}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openVerifyDrawer(proj, ms)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shrink-0"
                >
                  {ms.status === "completed" ? "Review Defense" : "Verify & Unlock"}
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Verification Gate Form */}
      {activeMilestone && activeProject && (
        <form
          onSubmit={handleVerifySubmit}
          className="rounded-2xl bg-indigo-950/30 border border-indigo-500/50 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            Explain-Your-Code Defense Gate — {activeMilestone.title}
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Public GitHub Repository URL
            </label>
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="https://github.com/suryaatrish/realtime-fraud-anomaly-engine"
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-300">
              Git / Docker / Testing Production Checklist
            </div>
            {activeProject.git_docker_checklist.map((item) => (
              <label key={item} className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(checks[item])}
                  onChange={(e) =>
                    setChecks((prev) => ({ ...prev, [item]: e.target.checked }))
                  }
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-amber-300 mb-1">
              Interviewer Defense Prompt: {activeMilestone.verification_prompt}
            </label>
            <textarea
              rows={4}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Write your unassisted architectural and mathematical explanation (>= 20 words)..."
              className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-white"
            />
          </div>

          {verifyMsg && (
            <div className="p-3 rounded-lg bg-slate-950 border border-indigo-500/40 text-xs text-emerald-300">
              {verifyMsg}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={verifying}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
            >
              {verifying ? "Grading Code Defense..." : "Submit Explanation & Mark Milestone Done"}
            </button>
            <button
              type="button"
              onClick={() => setActiveMilestone(null)}
              className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-300"
            >
              Close
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  CalendarPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileUp,
  Search,
  Sparkles,
} from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";

interface SkillGap {
  skill_name: string;
  importance: string;
  current_mastery_pct: number;
  estimated_hours_to_close: number;
  mapped_track_slug: string;
  recommended_action: string;
}

interface JDAnalysis {
  match_score_pct: number;
  achievability_tier: string;
  matched_strengths: string[];
  ranked_skill_gaps: SkillGap[];
  ats_bullet_rewrites: Array<{
    original_area: string;
    rewritten_bullet: string;
    why_it_passes_ats: string;
  }>;
}

interface OpportunityItem {
  id: number;
  company: string;
  role_title: string;
  tier: string;
  location: string;
  pay_range: string;
  apply_url: string;
  status: string;
  cooldown_until: string;
  required_skills: string[];
  target_apply_window: string;
  notes: string;
}

interface PlaybookData {
  positioning_rules: string[];
  ats_bullets: Array<{ title: string; unlock_gate: string; bullet: string }>;
  templates: Array<{ name: string; deploy_gate: string; body: string }>;
}

export default function CareerJdAnalyzerPage() {
  const { setPageContext } = useStudio();
  const [activeTab, setActiveTab] = useState<"pipeline" | "analyzer" | "playbook">("pipeline");

  // Pipeline state (all 79 roles)
  const [jobs, setJobs] = useState<OpportunityItem[]>([]);
  const [tierFilter, setTierFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [jobSearch, setJobSearch] = useState<string>("");

  // Playbook state
  const [playbook, setPlaybook] = useState<PlaybookData | null>(null);
  const [copiedTpl, setCopiedTpl] = useState<string>("");

  // JD Analyzer state
  const [resumeText, setResumeText] = useState<string>("");
  const [roleTitle, setRoleTitle] = useState<string>(
    "Applied AI / ML & Fraud Detection Engineer (Fresher)"
  );
  const [company, setCompany] = useState<string>("Bengaluru FinTech / AI Lab");
  const [jdText, setJdText] = useState<string>(
    "Hiring 2027 M.Tech AI/ML & CS Freshers (8-12 LPA). Must be able to write clean Python, analytical SQL (CTEs, Window Functions), unassisted Data Structures & Algorithms, build FastAPI + Docker microservices, and derive/implement Classical ML & Anomaly Detection (Isolation Forest, XGBoost, PR-AUC calibration, PyTorch)."
  );
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysis, setAnalysis] = useState<JDAnalysis | null>(null);
  const [pushMessage, setPushMessage] = useState<string>("");
  const [syncBrief, setSyncBrief] = useState<string>("");
  const [copiedBrief, setCopiedBrief] = useState<boolean>(false);

  const loadJobs = useCallback(async () => {
    const p = new URLSearchParams();
    if (tierFilter) p.set("tier", tierFilter);
    if (statusFilter) p.set("status", statusFilter);
    if (jobSearch.trim()) p.set("search", jobSearch.trim());
    const list = await apiFetch<OpportunityItem[]>(`/api/career/opportunities?${p.toString()}`);
    setJobs(list);
  }, [jobSearch, statusFilter, tierFilter]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    apiFetch<{ resume_text: string }>("/api/profile").then((p) => {
      setResumeText(p.resume_text || "");
    });
    apiFetch<PlaybookData>("/api/career/playbook").then(setPlaybook).catch(() => {});
    setPageContext({
      route: "/career",
      concept_title: "Career Pipeline (79 Roles), Outreach Playbook & JD Gap Analyzer",
    });
  }, [setPageContext]);

  const handleStatusChange = async (jobId: number, newStatus: string) => {
    await apiFetch(`/api/career/opportunities/${jobId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: newStatus }),
    });
    await loadJobs();
  };

  const handleUploadResume = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/api/career/upload-resume`, {
      method: "POST",
      body: fd,
    });
    if (res.ok) {
      const data = await res.json();
      setResumeText(data.resume_text);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzing(true);
    setPushMessage("");
    try {
      const res = await apiFetch<JDAnalysis>("/api/career/analyze-jd", {
        method: "POST",
        body: JSON.stringify({
          role_title: roleTitle,
          company,
          jd_text: jdText,
          resume_text_override: resumeText,
        }),
      });
      setAnalysis(res);
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePushGapsToPlan = async () => {
    if (!analysis || analysis.ranked_skill_gaps.length === 0) return;
    const res = await apiFetch<{ summary_diff_text: string }>(
      "/api/career/push-to-plan",
      {
        method: "POST",
        body: JSON.stringify({
          role_title: roleTitle,
          skill_names: analysis.ranked_skill_gaps.map((g) => g.skill_name),
        }),
      }
    );
    setPushMessage(res.summary_diff_text);
  };

  const handleGenerateSyncBrief = async () => {
    const res = await apiFetch<{ brief_markdown: string }>(
      "/api/career/gemini-sync-brief"
    );
    setSyncBrief(res.brief_markdown);
    try {
      await navigator.clipboard.writeText(res.brief_markdown);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2500);
    } catch {
      // user can copy from displayed block
    }
  };

  const copyTemplate = async (name: string, body: string) => {
    try {
      await navigator.clipboard.writeText(body);
      setCopiedTpl(name);
      setTimeout(() => setCopiedTpl(""), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
            <Briefcase className="w-4 h-4" />
            Off-Campus Pipeline • Cooldown Gating • 6–10+ LPA & Abroad QML/Quant
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">
            Career Pipeline, JD Skill-Gap Analyzer & Outreach Playbook
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateSyncBrief}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-2"
          >
            <Copy className="w-4 h-4" />
            {copiedBrief ? "Copied Reminder Sync Brief!" : "Copy Gemini Reminder Sync Brief"}
          </button>

          <label className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer flex items-center gap-2">
            <FileUp className="w-4 h-4 text-indigo-400" />
            Upload Resume PDF / TXT
            <input
              type="file"
              accept=".pdf,.txt,.md"
              onChange={handleUploadResume}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {syncBrief && (
        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/40 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-300">
              Live Progress Brief Ready — Paste into Your Gemini Career Planner Chat to Calibrate Mon/Thu Reminders
            </span>
            <button
              type="button"
              onClick={() => setSyncBrief("")}
              className="text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap font-mono max-h-60 overflow-y-auto">
            {syncBrief}
          </pre>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2">
        {[
          { id: "pipeline", label: `1. Job Pipeline (${jobs.length} Roles)` },
          { id: "analyzer", label: "2. JD Skill-Gap Analyzer & Push to Plan" },
          { id: "playbook", label: "3. Resume Positioning & Referral Templates" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={`px-4 py-2 rounded-lg text-xs font-bold ${
              activeTab === t.id
                ? "bg-indigo-600 text-white"
                : "bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 79-ROLE JOB PIPELINE */}
      {activeTab === "pipeline" && (
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={jobSearch}
                onChange={(e) => setJobSearch(e.target.value)}
                placeholder="Search company, role, location, or skill (QML, Quant, Delhi, Remote...)"
                className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-8 pr-3 py-1.5 text-xs text-white"
              />
            </div>

            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="">All Tiers</option>
              <option value="Tier A">Tier A (Achievable Fresher)</option>
              <option value="Tier B">Tier B (Dream / Quant / QML / Abroad)</option>
              <option value="Internship">Internship / Trainee (Gate 0)</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="">All Statuses</option>
              <option value="ready">Ready (Gate 0)</option>
              <option value="watchlist">Watchlist</option>
              <option value="applied">Applied</option>
              <option value="interviewing">Interviewing</option>
              <option value="cooldown">Cooldown</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-white text-sm">{j.company}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          j.tier === "Tier A"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : j.tier === "Internship"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {j.tier}
                      </span>
                    </div>
                    <div className="text-indigo-300 font-semibold mt-0.5">
                      {j.role_title}
                    </div>
                  </div>

                  <select
                    value={j.status}
                    onChange={(e) => handleStatusChange(j.id, e.target.value)}
                    className="rounded bg-slate-950 border border-slate-700 px-2 py-1 text-[11px] font-mono text-slate-200"
                  >
                    <option value="watchlist">watchlist</option>
                    <option value="ready">ready</option>
                    <option value="applied">applied</option>
                    <option value="interviewing">interviewing</option>
                    <option value="cooldown">cooldown</option>
                    <option value="closed">closed</option>
                  </select>
                </div>

                <div className="text-slate-400">
                  <strong>Location:</strong> {j.location} • <strong>Pay:</strong> {j.pay_range}
                </div>
                <div className="text-amber-200/90 text-[11px]">
                  <strong>Target Window:</strong> {j.target_apply_window}
                </div>
                <div className="flex flex-wrap gap-1">
                  {j.required_skills.map((sk, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
                {j.notes && <p className="text-slate-400 text-[11px]">{j.notes}</p>}
                {j.apply_url && (
                  <a
                    href={j.apply_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-300 hover:underline text-[11px] pt-1"
                  >
                    Open Listing / Portal <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: JD SKILL-GAP ANALYZER */}
      {activeTab === "analyzer" && (
        <div className="space-y-6">
          <form
            onSubmit={handleAnalyze}
            className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          >
            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
              <label className="block text-xs font-bold text-slate-200">
                Active Resume Baseline (Synced with SQLite Profile)
              </label>
              <textarea
                rows={10}
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs font-mono text-slate-200"
              />
            </div>

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Role Title</label>
                  <input
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Company</label>
                  <input
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-1.5 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">
                  Paste Target Job Description (JD)
                </label>
                <textarea
                  rows={6}
                  value={jdText}
                  onChange={(e) => setJdText(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-slate-200"
                />
              </div>

              <button
                type="submit"
                disabled={analyzing}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                {analyzing ? "Computing DB Mastery Gap & ATS Bullets..." : "Analyze JD Skill Gaps & Rewrite ATS Bullets"}
              </button>
            </div>
          </form>

          {analysis && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-slate-900 border border-indigo-500/40 p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-indigo-300 font-semibold uppercase">
                    Achievability Tier: {analysis.achievability_tier}
                  </div>
                  <div className="text-2xl font-bold text-white font-mono">
                    Current Match Score: {analysis.match_score_pct}%
                  </div>
                </div>

                {analysis.ranked_skill_gaps.length > 0 && (
                  <button
                    type="button"
                    onClick={handlePushGapsToPlan}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-2 shadow-lg"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    Push Missing Skills to My Daily Plan
                  </button>
                )}
              </div>

              {pushMessage && (
                <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{pushMessage}</span>
                </div>
              )}

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">
                  Ranked Skill Gaps (Calibrated Against Your Live SQLite Mastery)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {analysis.ranked_skill_gaps.map((g, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{g.skill_name}</span>
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono text-[11px]">
                          {g.importance} • ~{g.estimated_hours_to_close}h
                        </span>
                      </div>
                      <div className="text-slate-400">
                        Current DB Mastery: <strong>{g.current_mastery_pct}%</strong> • Track:{" "}
                        <code>{g.mapped_track_slug}</code>
                      </div>
                      <div className="text-indigo-300">{g.recommended_action}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RESUME POSITIONING & OUTREACH TEMPLATES */}
      {activeTab === "playbook" && playbook && (
        <div className="space-y-5">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-white">
              Core Positioning & Verification Guardrails
            </h3>
            <ul className="list-disc list-inside space-y-1.5 text-slate-300">
              {playbook.positioning_rules.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-white">
              Gate-Verified ATS Resume Bullets
            </h3>
            {playbook.ats_bullets.map((b, i) => (
              <div
                key={i}
                className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-300">{b.title}</span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px]">
                    Unlock: {b.unlock_gate}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">• {b.bullet}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-white">
              Referral & Cold-Email Outreach Templates
            </h3>
            {playbook.templates.map((tpl) => (
              <div
                key={tpl.name}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-white">{tpl.name}</span>
                    <span className="ml-2 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px]">
                      {tpl.deploy_gate}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyTemplate(tpl.name, tpl.body)}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedTpl === tpl.name ? "Copied!" : "Copy Template"}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-slate-300 leading-relaxed">
                  {tpl.body}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { Database, Download, KeyRound, Save, Settings, Upload } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";

export default function SettingsPage() {
  const { setPageContext, refreshSettingsStatus } = useStudio();

  const [apiKeyInput, setApiKeyInput] = useState<string>("");
  const [apiKeyMasked, setApiKeyMasked] = useState<string>("");
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean>(false);
  const [reasoningModel, setReasoningModel] = useState<string>("gemini-2.5-pro");
  const [fastModel, setFastModel] = useState<string>("gemini-2.5-flash");
  const [liveWebDefault, setLiveWebDefault] = useState<boolean>(true);

  const [name, setName] = useState<string>("Surya Atrish");
  const [graduationDate, setGraduationDate] = useState<string>("2027-05-31");
  const [weekdayHours, setWeekdayHours] = useState<number>(3.0);
  const [weekendHours, setWeekendHours] = useState<number>(6.0);
  const [weekdayStart, setWeekdayStart] = useState<string>("18:00");
  const [weekendStart, setWeekendStart] = useState<string>("10:00");
  const [minPayLpa, setMinPayLpa] = useState<number>(6.0);

  const [toast, setToast] = useState<string>("");

  useEffect(() => {
    setPageContext({ route: "/settings", concept_title: "Settings, IST Windows & Backup" });
    apiFetch<{
      api_key_configured: boolean;
      api_key_masked: string;
      reasoning_model: string;
      fast_model: string;
      enable_live_web_default: boolean;
    }>("/api/settings").then((s) => {
      setApiKeyConfigured(s.api_key_configured);
      setApiKeyMasked(s.api_key_masked);
      setReasoningModel(s.reasoning_model);
      setFastModel(s.fast_model);
      setLiveWebDefault(s.enable_live_web_default);
    });

    apiFetch<{
      name: string;
      graduation_date: string;
      weekday_hours: number;
      weekend_hours: number;
      weekday_start_time: string;
      weekend_start_time: string;
      target_pay_min_lpa: number;
    }>("/api/profile").then((p) => {
      setName(p.name);
      setGraduationDate(p.graduation_date);
      setWeekdayHours(p.weekday_hours);
      setWeekendHours(p.weekend_hours);
      setWeekdayStart(p.weekday_start_time);
      setWeekendStart(p.weekend_start_time);
      setMinPayLpa(p.target_pay_min_lpa);
    });
  }, [setPageContext]);

  const saveApiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{
      api_key_configured: boolean;
      api_key_masked: string;
    }>("/api/settings", {
      method: "PUT",
      body: JSON.stringify({
        gemini_api_key: apiKeyInput || undefined,
        reasoning_model: reasoningModel,
        fast_model: fastModel,
        enable_live_web_default: liveWebDefault,
      }),
    });
    setApiKeyConfigured(res.api_key_configured);
    setApiKeyMasked(res.api_key_masked);
    setApiKeyInput("");
    await refreshSettingsStatus();
    setToast("Saved Gemini API & model routing settings.");
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        name,
        graduation_date: graduationDate,
        weekday_hours: weekdayHours,
        weekend_hours: weekendHours,
        weekday_start_time: weekdayStart,
        weekend_start_time: weekendStart,
        target_pay_min_lpa: minPayLpa,
      }),
    });
    setToast("Updated Learner Profile & IST Study Windows.");
  };

  const downloadJsonBackup = async () => {
    const data = await apiFetch<Record<string, unknown>>("/api/settings/export-json");
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `first_principles_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const txt = await f.text();
    const parsed = JSON.parse(txt);
    const res = await apiFetch<{ updated_concepts: number }>(
      "/api/settings/import-json",
      {
        method: "POST",
        body: JSON.stringify(parsed),
      }
    );
    setToast(`Restored backup (${res.updated_concepts} concepts synced).`);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <div className="text-xs uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
          <Settings className="w-4 h-4" />
          Local-Only Encrypted Storage • Asia/Kolkata Timezone
        </div>
        <h1 className="text-2xl font-bold text-white mt-1">
          Studio Settings, IST Study Windows & SQLite/JSON Backup
        </h1>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-200">
          {toast}
        </div>
      )}

      {/* Gemini API & Model Routing */}
      <form
        onSubmit={saveApiSettings}
        className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            Gemini API Key & Smart Model Routing
          </h2>
          <span className="text-xs font-mono text-emerald-300">
            Status: {apiKeyConfigured ? `Configured (${apiKeyMasked})` : "Not Set (Offline Mode)"}
          </span>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">
            GEMINI_API_KEY (Stored locally in SQLite, never sent to third parties)
          </label>
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Reasoning Model (Derivations, Viva, JD Gap)
            </label>
            <input
              type="text"
              value={reasoningModel}
              onChange={(e) => setReasoningModel(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Fast Model (Live Tutor SSE, Hints, MCQs)
            </label>
            <input
              type="text"
              value={fastModel}
              onChange={(e) => setFastModel(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={liveWebDefault}
            onChange={(e) => setLiveWebDefault(e.target.checked)}
          />
          <span>Enable Google Search Live Web Grounding by default in Tutor Chat</span>
        </label>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white flex items-center gap-2"
        >
          <Save className="w-3.5 h-3.5" /> Save API & Model Config
        </button>
      </form>

      {/* Learner Profile & IST Windows */}
      <form
        onSubmit={saveProfile}
        className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4"
      >
        <h2 className="text-sm font-bold text-white">
          Learner Profile & Daily IST Study Windows (27h/wk Default)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Learner Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Target Deadline Date
            </label>
            <input
              type="date"
              value={graduationDate}
              onChange={(e) => setGraduationDate(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Target Floor Pay (LPA)
            </label>
            <input
              type="number"
              step="0.5"
              value={minPayLpa}
              onChange={(e) => setMinPayLpa(parseFloat(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Mon–Fri Hours/Day
            </label>
            <input
              type="number"
              step="0.5"
              value={weekdayHours}
              onChange={(e) => setWeekdayHours(parseFloat(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Mon–Fri Start (IST)
            </label>
            <input
              type="time"
              value={weekdayStart}
              onChange={(e) => setWeekdayStart(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Sat–Sun Hours/Day
            </label>
            <input
              type="number"
              step="0.5"
              value={weekendHours}
              onChange={(e) => setWeekendHours(parseFloat(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Sat–Sun Start (IST)
            </label>
            <input
              type="time"
              value={weekendStart}
              onChange={(e) => setWeekendStart(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-2"
        >
          <Save className="w-3.5 h-3.5" /> Save Profile & Study Budget
        </button>
      </form>

      {/* Export / Import Backup */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-400" />
          Full Data Ownership — Export / Import JSON & Raw SQLite Backup
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={downloadJsonBackup}
            className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-indigo-400" />
            Export JSON Mastery Backup
          </button>

          <a
            href={`${API_BASE}/api/settings/export-sqlite`}
            className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-2"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            Download Raw SQLite (.db)
          </a>

          <label className="px-4 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer flex items-center gap-2">
            <Upload className="w-4 h-4 text-amber-400" />
            Import JSON Backup
            <input
              type="file"
              accept=".json"
              onChange={importJsonBackup}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

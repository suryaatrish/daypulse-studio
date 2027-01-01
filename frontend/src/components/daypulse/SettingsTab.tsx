"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Check,
  Database,
  Download,
  Laptop,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from "lucide-react";
import {
  apiFetch,
  getSavedPasscode,
  getSavedServerUrl,
  setSavedPasscode,
  setSavedServerUrl,
} from "@/lib/api";
import { DEFAULT_MESS_MENU, DEFAULT_PORTION_LOOKUP } from "@/lib/daypulse/defaults";
import {
  loadNotificationRules,
  requestAllNotificationPermissions,
  saveNotificationRules,
  type NotificationRule,
} from "@/lib/daypulse/notifications";
import {
  getHealthConnectStatus,
  isNativeAndroidApp,
  openHealthConnectAppSettings,
  requestHealthConnectPermissions,
  syncHealthConnectData,
  type HealthConnectStatus,
} from "@/lib/daypulse/healthConnect";
import {
  buildSummaryCsv,
  clearAllDayPulseData,
  exportBackupJson,
  importBackupJson,
  importGoogleFitRows,
  loadSampleData14Days,
  parseGoogleFitCsv,
  shareOrDownloadFile,
} from "@/lib/daypulse/portability";
import { fetchNetworkInfo, syncWithMacBookBackend, type NetworkInfo } from "@/lib/daypulse/sync";
import type {
  BiometricEntry,
  DailyLog,
  DayPulseSettings,
  LandingPreference,
  MealTag,
  WeekdayKey,
} from "@/lib/daypulse/types";

interface SettingsTabProps {
  settings: DayPulseSettings;
  logs: DailyLog[];
  biometrics: BiometricEntry[];
  onSaveSettings: (next: DayPulseSettings) => Promise<void>;
}

const WEEKDAY_ORDER: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const APP_VERSION = "v1.2.0";

interface ReleaseUpdateInfo {
  latestTag: string;
  downloadUrl: string;
  releaseUrl: string;
  hasUpdate: boolean;
}

export default function SettingsTab({
  settings,
  logs,
  biometrics,
  onSaveSettings,
}: SettingsTabProps) {
  const [draft, setDraft] = useState<DayPulseSettings>(settings);
  const [editDay, setEditDay] = useState<WeekdayKey>("mon");
  const [showMenuJson, setShowMenuJson] = useState<boolean>(false);
  const [menuJsonText, setMenuJsonText] = useState<string>("");
  const [newHabitLabel, setNewHabitLabel] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [syncing, setSyncing] = useState<boolean>(false);
  const [netInfo, setNetInfo] = useState<NetworkInfo | null>(null);
  const [hcStatus, setHcStatus] = useState<HealthConnectStatus | null>(null);
  const [hcBusy, setHcBusy] = useState<boolean>(false);
  const [serverUrl, setServerUrl] = useState<string>("");
  const [notifRules, setNotifRules] = useState<NotificationRule[]>([]);
  const [newRuleTime, setNewRuleTime] = useState<string>("19:00");
  const [newRuleTitle, setNewRuleTitle] = useState<string>("");

  // Personal Cloud Passcode Lock + In-App APK Update Checker
  const [authStatus, setAuthStatus] = useState<{ locked: boolean; source: string } | null>(null);
  const [newPasscode, setNewPasscode] = useState<string>("");
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);

  const checkApkUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await fetch("https://api.github.com/repos/suryaatrish/daypulse-studio/releases/latest", {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Could not reach GitHub Releases");
      const data = await res.json();
      const latestTag: string = data.tag_name || APP_VERSION;
      const apkAsset = (data.assets || []).find((a: { name?: string }) =>
        (a.name || "").endsWith(".apk")
      );
      setUpdateInfo({
        latestTag,
        downloadUrl: apkAsset?.browser_download_url || data.html_url || "https://github.com/suryaatrish/daypulse-studio/releases",
        releaseUrl: data.html_url || "https://github.com/suryaatrish/daypulse-studio/releases",
        hasUpdate: latestTag !== APP_VERSION,
      });
    } catch {
      flash("Could not check GitHub Releases right now (offline or rate limited).");
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    setServerUrl(getSavedServerUrl());
    setNotifRules(loadNotificationRules());
    fetchNetworkInfo().then(setNetInfo);
    getHealthConnectStatus().then(setHcStatus);
    apiFetch<{ locked: boolean; source: string }>("/api/auth/status")
      .then(setAuthStatus)
      .catch(() => {});
  }, []);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(""), 3500);
  };

  const handleSaveProfile = async () => {
    await onSaveSettings(draft);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dp_landing_pref", draft.landingPreference);
    }
    flash("Settings saved to IndexedDB.");
  };

  const handleExportJson = async () => {
    const json = await exportBackupJson();
    const mode = await shareOrDownloadFile(
      `daypulse-backup-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      "application/json"
    );
    flash(mode === "shared" ? "Shared JSON backup." : "Downloaded JSON backup.");
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      flash(`Restored ${res.logs} days, ${res.workouts} workouts, ${res.biometrics} check-ins.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to import JSON.");
    }
    e.target.value = "";
  };

  const handleExportCsv = async () => {
    const csv = buildSummaryCsv(logs, biometrics);
    await shareOrDownloadFile(
      `daypulse-summary-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      "text/csv"
    );
    flash("Exported CSV summary.");
  };

  const handleGoogleFitCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = parseGoogleFitCsv(text);
      const count = await importGoogleFitRows(rows);
      flash(`Imported Google Fit steps for ${count} day(s).`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Invalid Google Fit CSV.");
    }
    e.target.value = "";
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await syncWithMacBookBackend();
    setSyncing(false);
    if (res.ok) {
      flash(`Synced with MacBook SQLite (${res.mergedLogs ?? 0} days merged).`);
    } else {
      flash(`Sync offline (${res.error || "unreachable"}) — check MacBook server & Wi-Fi.`);
    }
  };

  const handleLoadSample = async () => {
    const n = await loadSampleData14Days();
    flash(`Loaded ${n} days of realistic sample data.`);
  };

  const handleClearAll = async () => {
    if (typeof window !== "undefined" && !window.confirm("Clear all local DayPulse logs, workouts, and check-ins?")) {
      return;
    }
    await clearAllDayPulseData();
    flash("All DayPulse data cleared and defaults restored.");
  };

  const daySpec = draft.messMenu[editDay];

  const updateDayMenuField = (
    slot: "breakfast" | "lunch" | "dinner",
    field: "description" | "tag",
    val: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      messMenu: {
        ...prev.messMenu,
        [editDay]: {
          ...prev.messMenu[editDay],
          [slot]: {
            ...prev.messMenu[editDay][slot],
            [field]: val,
            ...(field === "description"
              ? { items: val.split("+").map((s) => s.trim()).filter(Boolean) }
              : {}),
          },
        },
      },
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold" style={{ color: "var(--ink-primary)" }}>
            Settings &amp; Portability
          </h2>
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            All targets, hostel mess menus, habits, and backups live locally in IndexedDB
          </p>
        </div>
        <button
          type="button"
          onClick={handleSaveProfile}
          className="min-h-[42px] px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5"
          style={{ backgroundColor: "var(--accent-sage)" }}
        >
          <Check className="w-4 h-4" /> Save All Changes
        </button>
      </div>

      {statusMsg && (
        <div
          className="rounded-lg border px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--accent-sage-soft)",
            borderColor: "var(--accent-sage)",
            color: "var(--accent-sage)",
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* 1. Profile, Ramp Start & Daily Targets */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-4">
        <h3 className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
          Profile, Milestones &amp; Daily Targets
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>4-Week Ramp Start</span>
            <input
              type="date"
              value={draft.startDate}
              onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Baseline Weight (kg)</span>
            <input
              type="number"
              step="0.1"
              value={draft.baselineWeightKg}
              onChange={(e) => setDraft({ ...draft, baselineWeightKg: Number(e.target.value) })}
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>5% Weight Goal (kg)</span>
            <input
              type="number"
              step="0.1"
              value={draft.weightMilestoneKg}
              onChange={(e) => setDraft({ ...draft, weightMilestoneKg: Number(e.target.value) })}
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Waist Target (&lt;cm)</span>
            <input
              type="number"
              step="0.5"
              value={draft.waistTargetCm}
              onChange={(e) => setDraft({ ...draft, waistTargetCm: Number(e.target.value) })}
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>

          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Hydration Goal (ml)</span>
            <input
              type="number"
              step="50"
              value={draft.targets.waterMl}
              onChange={(e) =>
                setDraft({ ...draft, targets: { ...draft.targets, waterMl: Number(e.target.value) } })
              }
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Protein Min (g/day)</span>
            <input
              type="number"
              value={draft.targets.proteinMinG}
              onChange={(e) =>
                setDraft({ ...draft, targets: { ...draft.targets, proteinMinG: Number(e.target.value) } })
              }
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Campus Steps Min</span>
            <input
              type="number"
              step="500"
              value={draft.targets.campusStepsMin}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  targets: { ...draft.targets, campusStepsMin: Number(e.target.value) },
                })
              }
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
          <label className="space-y-1">
            <span style={{ color: "var(--ink-muted)" }}>Break Floor Steps</span>
            <input
              type="number"
              step="500"
              value={draft.targets.breakStepsMin}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  targets: { ...draft.targets, breakStepsMin: Number(e.target.value) },
                })
              }
              className="w-full min-h-[40px] rounded-lg border px-2.5 font-mono"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
          </label>
        </div>

        {/* Default Mode & Unified App Landing Preference */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t text-xs" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="space-y-1.5">
            <span style={{ color: "var(--ink-muted)" }}>Default Step Mode</span>
            <div className="grid grid-cols-2 gap-2">
              {(["campus", "break"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraft({ ...draft, defaultMode: m })}
                  className="min-h-[40px] rounded-lg border font-semibold capitalize"
                  style={
                    draft.defaultMode === m
                      ? { backgroundColor: "var(--accent-terracotta-soft)", borderColor: "var(--accent-terracotta)", color: "var(--accent-terracotta)" }
                      : { backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }
                  }
                >
                  {m === "campus" ? "Campus Mode" : "Break / Leave"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span style={{ color: "var(--ink-muted)" }}>Unified App Default Landing</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "auto", label: "Auto (Phone/PC)" },
                  { id: "daypulse", label: "DayPulse" },
                  { id: "studio", label: "Studio" },
                ] as Array<{ id: LandingPreference; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, landingPreference: opt.id })}
                  className="min-h-[40px] px-2 rounded-lg border font-medium"
                  style={
                    draft.landingPreference === opt.id
                      ? { backgroundColor: "var(--accent-cobalt-soft)", borderColor: "var(--accent-cobalt)", color: "var(--accent-cobalt)" }
                      : { backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Editable Hostel Mess Menu */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
            Editable Hostel Mess Menu (Mon–Sun)
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setMenuJsonText(JSON.stringify(draft.messMenu, null, 2));
                setShowMenuJson((v) => !v);
              }}
              className="px-2.5 py-1.5 rounded-md border text-xs font-medium"
              style={{ borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
            >
              {showMenuJson ? "Form View" : "JSON View"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft({
                  ...draft,
                  messMenu: structuredClone(DEFAULT_MESS_MENU),
                  portionLookup: { ...DEFAULT_PORTION_LOOKUP },
                });
                flash("Restored default mess menu & portion lookup (click Save All Changes).");
              }}
              className="px-2.5 py-1.5 rounded-md border text-xs font-medium"
              style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
            >
              Reset Defaults
            </button>
          </div>
        </div>

        {showMenuJson ? (
          <div className="space-y-2">
            <textarea
              rows={10}
              value={menuJsonText}
              onChange={(e) => setMenuJsonText(e.target.value)}
              className="w-full rounded-lg border p-3 font-mono text-xs"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            />
            <button
              type="button"
              onClick={() => {
                try {
                  const parsed = JSON.parse(menuJsonText);
                  setDraft({ ...draft, messMenu: parsed });
                  setShowMenuJson(false);
                  flash("Applied Mess Menu JSON (click Save All Changes).");
                } catch {
                  flash("Invalid Mess Menu JSON.");
                }
              }}
              className="px-3 py-1.5 rounded-md text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              Apply JSON
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {WEEKDAY_ORDER.map((wd) => (
                <button
                  key={wd}
                  type="button"
                  onClick={() => setEditDay(wd)}
                  className="min-h-[38px] px-3 rounded-lg border text-xs font-semibold capitalize shrink-0"
                  style={
                    editDay === wd
                      ? { backgroundColor: "var(--accent-terracotta)", borderColor: "var(--accent-terracotta)", color: "#fff" }
                      : { backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }
                  }
                >
                  {wd}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 text-xs">
              {(["breakfast", "lunch", "dinner"] as const).map((slot) => (
                <div key={slot} className="grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-12 sm:col-span-2 font-semibold capitalize" style={{ color: "var(--ink-secondary)" }}>
                    {slot}
                  </span>
                  <input
                    type="text"
                    value={daySpec[slot].description}
                    onChange={(e) => updateDayMenuField(slot, "description", e.target.value)}
                    className="col-span-9 sm:col-span-8 min-h-[40px] rounded-lg border px-2.5"
                    style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
                  />
                  <select
                    value={daySpec[slot].tag}
                    onChange={(e) => updateDayMenuField(slot, "tag", e.target.value as MealTag)}
                    className="col-span-3 sm:col-span-2 min-h-[40px] rounded-lg border px-2 capitalize"
                    style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
                  >
                    <option value="green">Green</option>
                    <option value="yellow">Yellow</option>
                    <option value="red">Red</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Optional Habit Tiles */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-3">
        <h3 className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
          Optional Daily Habit Tiles
        </h3>
        <div className="space-y-2">
          {draft.customHabits.map((h) => (
            <div
              key={h.id}
              className="rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div>
                <div className="font-semibold" style={{ color: "var(--ink-primary)" }}>{h.label}</div>
                {h.note && <div style={{ color: "var(--ink-muted)" }}>{h.note}</div>}
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    customHabits: draft.customHabits.map((x) =>
                      x.id === h.id ? { ...x, enabled: !x.enabled } : x
                    ),
                  })
                }
                className="min-h-[36px] px-3 rounded-md border font-semibold"
                style={
                  h.enabled
                    ? { backgroundColor: "var(--accent-sage-soft)", borderColor: "var(--accent-sage)", color: "var(--accent-sage)" }
                    : { backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }
                }
              >
                {h.enabled ? "Shown" : "Hidden"}
              </button>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Add custom daily habit tile..."
            value={newHabitLabel}
            onChange={(e) => setNewHabitLabel(e.target.value)}
            className="flex-1 min-h-[42px] rounded-lg border px-3 text-xs"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
          />
          <button
            type="button"
            onClick={() => {
              if (!newHabitLabel.trim()) return;
              setDraft({
                ...draft,
                customHabits: [
                  ...draft.customHabits,
                  {
                    id: `habit_${Date.now()}`,
                    label: newHabitLabel.trim(),
                    kind: "boolean",
                    enabled: true,
                  },
                ],
              });
              setNewHabitLabel("");
            }}
            className="min-h-[42px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
      </section>

      {/* 3.5 Time-Based Notifications Schedule (Android Native Alarms + Web Alerts) */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
              <Bell className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
              Time-Based Task, Job &amp; Exam Notifications
            </h3>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Schedules Android background alarms + MacBook browser alerts for every daily task, plus instant alerts for new jobs, exams &amp; applications.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await requestAllNotificationPermissions();
              saveNotificationRules(notifRules);
              flash(ok ? "All reminders enabled & scheduled on device ✓" : "Enable notification permissions in device settings.");
            }}
            className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold text-white"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            Enable &amp; Sync Alarms
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
          {notifRules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate" style={{ color: "var(--ink-primary)" }}>
                  {rule.title}
                </div>
                <div className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                  {rule.body}
                </div>
              </div>
              <input
                type="time"
                value={rule.time}
                onChange={(e) => {
                  const next = notifRules.map((r) =>
                    r.id === rule.id ? { ...r, time: e.target.value } : r
                  );
                  setNotifRules(next);
                  saveNotificationRules(next);
                }}
                className="rounded border px-1.5 py-1 font-mono text-[11px]"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              />
              <button
                type="button"
                onClick={() => {
                  const next = notifRules.map((r) =>
                    r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                  );
                  setNotifRules(next);
                  saveNotificationRules(next);
                }}
                className="px-2 py-1 rounded border text-[11px] font-semibold shrink-0"
                style={
                  rule.enabled
                    ? { backgroundColor: "var(--accent-sage-soft)", borderColor: "var(--accent-sage)", color: "var(--accent-sage)" }
                    : { backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }
                }
              >
                {rule.enabled ? "On" : "Off"}
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <input
            type="time"
            value={newRuleTime}
            onChange={(e) => setNewRuleTime(e.target.value)}
            className="min-h-[40px] rounded-lg border px-2.5 font-mono text-xs"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
          />
          <input
            type="text"
            placeholder="Add custom timed reminder (e.g. Apply to 2 jobs, Stretch)..."
            value={newRuleTitle}
            onChange={(e) => setNewRuleTitle(e.target.value)}
            className="flex-1 min-h-[40px] rounded-lg border px-3 text-xs"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
          />
          <button
            type="button"
            onClick={() => {
              if (!newRuleTitle.trim()) return;
              const next: NotificationRule[] = [
                ...notifRules,
                {
                  id: Math.floor(Date.now() % 90000) + 1000,
                  key: `custom_${Date.now()}`,
                  time: newRuleTime,
                  title: newRuleTitle.trim(),
                  body: `Scheduled DayPulse reminder (${newRuleTime} IST).`,
                  enabled: true,
                  category: "health",
                },
              ];
              setNotifRules(next);
              saveNotificationRules(next);
              setNewRuleTitle("");
              flash(`Scheduled daily reminder at ${newRuleTime}.`);
            }}
            className="min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
          >
            <Plus className="w-3.5 h-3.5" /> Add Alarm
          </button>
        </div>
      </section>

      {/* 4. Mobile & PC Install Guide + Data Portability */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 indie-card rounded-xl p-4 space-y-3">
          <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
            <Database className="w-4 h-4" style={{ color: "var(--accent-cerulean)" }} />
            Backups, Google Fit &amp; MacBook Sync
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              style={{ backgroundColor: "var(--accent-cobalt-soft)", borderColor: "var(--accent-cobalt)", color: "var(--accent-cobalt)" }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync with MacBook
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            >
              <Download className="w-3.5 h-3.5" /> Export JSON Backup
            </button>

            <label
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            >
              <Upload className="w-3.5 h-3.5" /> Import JSON Backup
              <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
            </label>

            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            >
              <Download className="w-3.5 h-3.5" /> Export CSV Summary
            </button>

            <label
              className="sm:col-span-2 min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
            >
              <Upload className="w-3.5 h-3.5" /> Import Google Fit CSV (Daily activity metrics.csv)
              <input type="file" accept=".csv,text/csv" onChange={handleGoogleFitCsv} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
            <button
              type="button"
              onClick={handleLoadSample}
              className="min-h-[42px] px-3 rounded-lg border text-xs font-medium"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
            >
              Load 14-day sample data
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="min-h-[42px] px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1"
              style={{ backgroundColor: "var(--accent-rose-soft)", borderColor: "var(--accent-rose)", color: "var(--accent-rose)" }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear all data
            </button>
          </div>
        </section>

        {/* Mobile & PC App Install Guide + Android Health Connect */}
        <section className="lg:col-span-6 indie-card rounded-xl p-4 space-y-3 text-xs">
          <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
            <Activity className="w-4 h-4" style={{ color: "var(--accent-sage)" }} />
            Android Health Connect (Google Fit) &amp; Server Link
          </h3>

          <div
            className="rounded-lg border p-3 space-y-2.5"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                On-Device Health Connect Sync
              </span>
              <span
                className="px-2 py-0.5 rounded font-mono text-[10px]"
                style={{
                  backgroundColor: hcStatus?.authorized
                    ? "var(--accent-sage-soft)"
                    : "var(--bg-surface)",
                  color: hcStatus?.authorized ? "var(--accent-sage)" : "var(--ink-muted)",
                }}
              >
                {hcStatus?.isNative
                  ? hcStatus.authorized
                    ? "Connected"
                    : hcStatus.available
                      ? "Ready to Connect"
                      : "Needs Health Connect"
                  : "Android APK Feature"}
              </span>
            </div>
            <p style={{ color: "var(--ink-muted)" }}>
              Reads Steps, Sleep, and Workouts directly from Android Health Connect (which Google Fit syncs to on Android) — zero cloud login.
            </p>
            {isNativeAndroidApp() ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={hcBusy}
                  onClick={async () => {
                    setHcBusy(true);
                    const ok = await requestHealthConnectPermissions();
                    const st = await getHealthConnectStatus();
                    setHcStatus(st);
                    if (ok) {
                      const res = await syncHealthConnectData(7, draft.baselineWeightKg);
                      flash(res.message);
                    } else {
                      flash("Permissions not granted yet — tap Open Settings if needed.");
                    }
                    setHcBusy(false);
                  }}
                  className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: "var(--accent-sage)" }}
                >
                  {hcStatus?.authorized ? "Sync Last 7 Days" : "Connect Health Connect"}
                </button>
                <button
                  type="button"
                  onClick={() => openHealthConnectAppSettings()}
                  className="min-h-[40px] px-3 rounded-lg border text-xs font-medium"
                  style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
                >
                  Open Health Settings
                </button>
              </div>
            ) : (
              <div className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                Install <code>DayPulse-Studio-android.apk</code> on your Android phone to enable 1-tap Health Connect syncing (Google Fit → Health Connect → DayPulse).
              </div>
            )}
          </div>

          {/* Configurable MacBook Server URL (for Native Android APK LAN/Tailscale sync) */}
          <div className="space-y-1.5">
            <span className="font-semibold" style={{ color: "var(--ink-secondary)" }}>
              MacBook Studio Server URL (Optional for Android APK Sync)
            </span>
            <div className="flex gap-2">
              <input
                type="url"
                placeholder={netInfo?.lanUrl || "http://192.168.31.154:3000"}
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                className="flex-1 min-h-[40px] rounded-lg border px-2.5 font-mono text-xs"
                style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              />
              <button
                type="button"
                onClick={async () => {
                  setSavedServerUrl(serverUrl);
                  setSyncing(true);
                  const res = await syncWithMacBookBackend();
                  setSyncing(false);
                  if (res.ok) {
                    flash(`Connected & synced (${res.mergedLogs ?? 0} days merged)!`);
                  } else {
                    flash(`Saved URL, but sync failed (${res.error || "server unreachable"}).`);
                  }
                }}
                className="min-h-[40px] px-3 rounded-lg border text-xs font-semibold"
                style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              >
                Save &amp; Test
              </button>
            </div>
          </div>

          <div
            className="rounded-lg border p-3 space-y-1.5 font-mono"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
          >
            <div>
              <span style={{ color: "var(--ink-muted)" }}>MacBook: </span>
              <span style={{ color: "var(--ink-primary)" }}>{netInfo?.localUrl ?? "http://localhost:3000"}</span>
            </div>
            <div>
              <span style={{ color: "var(--ink-muted)" }}>Hostel Wi-Fi LAN: </span>
              <span style={{ color: "var(--accent-sage)" }}>
                {netInfo?.lanUrl ?? "Run ./start.sh --prod to detect Wi-Fi IP"}
              </span>
            </div>
            {netInfo?.tailscaleUrl && (
              <div>
                <span style={{ color: "var(--ink-muted)" }}>Tailscale HTTPS: </span>
                <span style={{ color: "var(--accent-cerulean)" }}>{netInfo.tailscaleUrl}</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5 leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            <div className="flex items-start gap-2">
              <Laptop className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--accent-terracotta)" }} />
              <span>
                <strong>MacBook Air:</strong> Drag <code>DayPulse Studio.app</code> into your Dock or run <code>./start.sh --prod</code>.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Smartphone className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--accent-sage)" }} />
              <span>
                <strong>Android Phone:</strong> Install <code>DayPulse-Studio-release.apk</code> for Health Connect, Local Notifications, Offline Courses &amp; Long-Press App Shortcuts.
              </span>
            </div>
          </div>

          {/* Personal Cloud Passcode Lock */}
          <div
            className="rounded-lg border p-3 space-y-2.5"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
                <Lock className="w-3.5 h-3.5" style={{ color: "var(--accent-terracotta)" }} />
                Personal Cloud Passcode Lock
              </div>
              <span
                className="text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold"
                style={{
                  backgroundColor: authStatus?.locked ? "var(--accent-sage-soft)" : "var(--bg-surface)",
                  color: authStatus?.locked ? "var(--accent-sage)" : "var(--ink-muted)",
                }}
              >
                {authStatus?.locked ? "Protected ✓" : "Unlocked"}
              </span>
            </div>
            <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
              Protect your public Vercel cloud workspace &amp; Gemini quota with a personal PIN (stored locally on trusted devices; offline DayPulse stays instant).
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                name="set_studio_passcode"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="Set 4+ char PIN (leave blank to clear)"
                className="flex-1 min-h-[38px] rounded-lg border px-2.5 text-xs font-mono"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch<{ locked: boolean; source: string }>("/api/auth/passcode", {
                      method: "PUT",
                      body: JSON.stringify({
                        current_passcode: getSavedPasscode(),
                        new_passcode: newPasscode.trim(),
                      }),
                    });
                    setSavedPasscode(newPasscode.trim());
                    setAuthStatus(res);
                    setNewPasscode("");
                    flash(res.locked ? "Personal passcode enabled & saved on this device." : "Personal passcode cleared.");
                  } catch (err) {
                    flash(err instanceof Error ? err.message : "Could not update passcode.");
                  }
                }}
                className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-white shrink-0"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                {newPasscode.trim() ? "Save PIN" : "Clear PIN"}
              </button>
            </div>
          </div>

          {/* In-App APK Update Checker */}
          <div
            className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
          >
            <div className="space-y-0.5">
              <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
                <ShieldCheck className="w-3.5 h-3.5" style={{ color: "var(--accent-sage)" }} />
                App Version: <span className="font-mono">{APP_VERSION}</span>
              </div>
              <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                {updateInfo
                  ? updateInfo.hasUpdate
                    ? `New release ${updateInfo.latestTag} is available on GitHub!`
                    : `Up to date (${updateInfo.latestTag}).`
                  : "Check GitHub Releases for the latest signed Android APK."}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {updateInfo?.hasUpdate && (
                <a
                  href={updateInfo.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[36px] px-3 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1"
                  style={{ backgroundColor: "var(--accent-sage)" }}
                >
                  <Download className="w-3.5 h-3.5" /> Update APK
                </a>
              )}
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={checkApkUpdate}
                className="min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
                Check Updates
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

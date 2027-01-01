"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  db,
  getOrInitSettings,
  getPreviousWorkoutByTemplate,
  patchDailyLog,
  saveBiometricEntry,
  saveSettings,
  saveWorkoutSession,
} from "@/lib/daypulse/db";
import {
  createDefaultSettings,
  createEmptyDailyLog,
  createWorkoutSession,
  getWorkoutTemplateForWeekday,
} from "@/lib/daypulse/defaults";
import {
  formatFriendlyDate,
  getTodayIso,
  getWeekdayKey,
  shiftIsoDate,
} from "@/lib/daypulse/date";
import { computeAnalyticsSummary } from "@/lib/daypulse/analytics";
import {
  normalizeDailyLog,
  normalizeSettings,
  startAutoSyncEngine,
  subscribeSyncStatus,
  syncWithMacBookBackend,
  type SyncStatus,
} from "@/lib/daypulse/sync";
import type { BiometricEntry, DailyLog, DayPulseSettings, WorkoutSession } from "@/lib/daypulse/types";
import TodayTab from "./TodayTab";
import FuelTab from "./FuelTab";
import MoveTab from "./MoveTab";
import TrendsTab from "./TrendsTab";
import CalendarJournalTab from "./CalendarJournalTab";
import SettingsTab from "./SettingsTab";
import QuickAddSheet from "./QuickAddSheet";
import { useVisualViewportFix } from "@/lib/useVisualViewportFix";

export type DayPulseTabId = "today" | "fuel" | "move" | "trends" | "calendar" | "settings";

const TAB_ROUTES: Record<DayPulseTabId, string> = {
  today: "/daypulse",
  fuel: "/daypulse/fuel",
  move: "/daypulse/move",
  trends: "/daypulse/trends",
  calendar: "/daypulse/calendar",
  settings: "/daypulse/settings",
};

interface DayPulseWorkspaceProps {
  initialTab?: DayPulseTabId;
}

export default function DayPulseWorkspace({ initialTab = "today" }: DayPulseWorkspaceProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>("2027-01-04");
  const [quickOpen, setQuickOpen] = useState<boolean>(false);
  const [syncState, setSyncState] = useState<SyncStatus>("idle");
  const [prevWorkout, setPrevWorkout] = useState<WorkoutSession | null>(null);
  const [shortcutToast, setShortcutToast] = useState<string>("");
  const { fabStyle } = useVisualViewportFix();

  const updateSelectedDate = useCallback((nextIsoOrFn: string | ((prev: string) => string)) => {
    setSelectedDate((prev) => {
      const next = typeof nextIsoOrFn === "function" ? nextIsoOrFn(prev) : nextIsoOrFn;
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("dp_selected_date", next);
      }
      return next;
    });
  }, []);

  // Hydrate client date (preserving selected date across tab switches), handle Android/PWA shortcuts, and run continuous background autosync
  useEffect(() => {
    const savedDate =
      typeof window !== "undefined" ? window.sessionStorage.getItem("dp_selected_date") : null;
    const targetIso = savedDate || getTodayIso();
    setSelectedDate(targetIso);
    setMounted(true);

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("quick") === "water500") {
        const today = getTodayIso();
        setSelectedDate(today);
        patchDailyLog(today, (cur) => ({
          ...cur,
          waterMl: cur.waterMl + 500,
          waterHistory: [...cur.waterHistory, 500],
        })).then(() => {
          setShortcutToast("+500 ml water logged via App Shortcut ✓");
          setTimeout(() => setShortcutToast(""), 4000);
        });
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
    let stopAutoSync: (() => void) | null = null;
    const unsub = subscribeSyncStatus(setSyncState);
    getOrInitSettings().then(() => {
      stopAutoSync = startAutoSyncEngine();
    });
    return () => {
      unsub();
      if (stopAutoSync) stopAutoSync();
    };
  }, []);

  const rawSettings = useLiveQuery(() => db.settings.get("profile"), []);
  const settings = useMemo(() => normalizeSettings(rawSettings), [rawSettings]);
  const rawLogs = useLiveQuery(() => db.dailyLogs.toArray(), []) ?? [];
  const allLogs = useMemo(
    () => rawLogs.map(normalizeDailyLog).filter((x): x is DailyLog => x !== null),
    [rawLogs]
  );
  const allBiometrics = useLiveQuery(() => db.biometrics.toArray(), []) ?? [];
  const allWorkouts = useLiveQuery(() => db.workoutSessions.toArray(), []) ?? [];
  const storedLog = useLiveQuery(() => db.dailyLogs.get(selectedDate), [selectedDate]);
  const storedWorkout = useLiveQuery(() => db.workoutSessions.get(selectedDate), [selectedDate]);
  const studioMission = useLiveQuery(() => db.studioCache.get("today"), []) ?? null;

  const weekday = getWeekdayKey(selectedDate);
  const templateType = getWorkoutTemplateForWeekday(weekday);

  useEffect(() => {
    getPreviousWorkoutByTemplate(templateType, selectedDate).then(setPrevWorkout);
  }, [templateType, selectedDate]);

  const activeLog: DailyLog = useMemo(
    () => (storedLog ? normalizeDailyLog(storedLog) : null) ?? createEmptyDailyLog(selectedDate, settings.defaultMode),
    [storedLog, selectedDate, settings.defaultMode]
  );

  const activeWorkout: WorkoutSession = useMemo(
    () => storedWorkout ?? createWorkoutSession(selectedDate, weekday, "bodyweight"),
    [storedWorkout, selectedDate, weekday]
  );

  const analytics7d = useMemo(
    () => computeAnalyticsSummary(allLogs, allBiometrics, selectedDate, 7),
    [allLogs, allBiometrics, selectedDate]
  );

  const currentWeightKg = analytics7d.latestWeightKg ?? settings.baselineWeightKg;

  const handlePatchLog = useCallback(
    async (updater: (cur: DailyLog) => DailyLog) => {
      await patchDailyLog(selectedDate, updater);
    },
    [selectedDate]
  );

  const handleSaveWorkout = useCallback(async (next: WorkoutSession) => {
    await saveWorkoutSession(next);
  }, []);

  const handleSaveBiometric = useCallback(async (entry: Omit<BiometricEntry, "updatedAt">) => {
    await saveBiometricEntry(entry);
  }, []);

  const handleSaveSettings = useCallback(async (next: DayPulseSettings) => {
    await saveSettings(next);
  }, []);

  const handleNavigateTab = useCallback(
    (tab: DayPulseTabId) => {
      router.push(TAB_ROUTES[tab]);
    },
    [router]
  );

  const todayIso = mounted ? getTodayIso() : selectedDate;

  if (!mounted) {
    return (
      <div className="py-12 text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
        Loading DayPulse...
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-20 md:pb-6">
      {shortcutToast && (
        <div
          className="rounded-xl border px-4 py-2.5 text-xs font-semibold"
          style={{
            backgroundColor: "var(--accent-sage-soft)",
            borderColor: "var(--accent-sage)",
            color: "var(--accent-sage)",
          }}
        >
          {shortcutToast}
        </div>
      )}
      {/* Global Date Switcher & Mode Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => updateSelectedDate((d) => shiftIsoDate(d, -1))}
            className="w-9 h-9 rounded-lg border flex items-center justify-center transition active:scale-95"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <label
            className="relative min-h-[36px] px-3 rounded-lg border flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          >
            <Calendar className="w-3.5 h-3.5" style={{ color: "var(--accent-terracotta)" }} />
            <span className="text-xs font-semibold">{formatFriendlyDate(selectedDate)}</span>
            <input
              type="date"
              name="daypulse_date"
              value={selectedDate}
              onChange={(e) => e.target.value && updateSelectedDate(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
              aria-label="Select date"
            />
          </label>

          <button
            type="button"
            onClick={() => updateSelectedDate((d) => shiftIsoDate(d, 1))}
            className="w-9 h-9 rounded-lg border flex items-center justify-center transition active:scale-95"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => handleNavigateTab(initialTab === "calendar" ? "today" : "calendar")}
            className="min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition"
            style={
              initialTab === "calendar"
                ? {
                    backgroundColor: "var(--accent-terracotta)",
                    borderColor: "var(--accent-terracotta)",
                    color: "#ffffff",
                  }
                : {
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }
            }
            title="Open Google Fit-style Monthly Ring Calendar & Full-Day Journal"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Calendar</span>
          </button>

          {selectedDate !== todayIso && (
            <button
              type="button"
              onClick={() => updateSelectedDate(todayIso)}
              className="px-2.5 py-1.5 rounded-md text-xs font-semibold"
              style={{
                backgroundColor: "var(--accent-terracotta-soft)",
                color: "var(--accent-terracotta)",
              }}
            >
              Today
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              handlePatchLog((cur) => ({
                ...cur,
                mode: cur.mode === "campus" ? "break" : "campus",
              }))
            }
            className="min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold"
            style={
              activeLog.mode === "campus"
                ? {
                    backgroundColor: "var(--accent-sage-soft)",
                    borderColor: "var(--accent-sage)",
                    color: "var(--accent-sage)",
                  }
                : {
                    backgroundColor: "var(--accent-ochre-soft)",
                    borderColor: "var(--accent-ochre)",
                    color: "var(--accent-ochre)",
                  }
            }
            title="Toggle Campus vs Break/Leave step floor"
          >
            {activeLog.mode === "campus" ? "Campus Mode" : "Break Mode"}
          </button>

          <button
            type="button"
            onClick={async () => {
              const res = await syncWithMacBookBackend();
              setSyncState(res.ok ? "synced" : "offline");
            }}
            className="min-h-[34px] px-2.5 rounded-lg border text-[11px] font-mono inline-flex items-center gap-1"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: syncState === "synced" ? "var(--accent-sage)" : "var(--ink-muted)",
            }}
            title="DayPulse stores all data locally offline; tap to sync with MacBook when on Wi-Fi/Tailscale"
          >
            {syncState === "offline" ? (
              <>
                <CloudOff className="w-3 h-3" /> Local Offline
              </>
            ) : (
              <>
                <RefreshCw className={`w-3 h-3 ${syncState === "syncing" ? "animate-spin" : ""}`} />{" "}
                {syncState === "syncing" ? "Syncing..." : syncState === "synced" ? "Synced" : "Auto-Sync"}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Active Tab Content */}
      {initialTab === "today" && (
        <TodayTab
          selectedDate={selectedDate}
          log={activeLog}
          settings={settings}
          workout={storedWorkout ?? null}
          studioMission={studioMission}
          meTimeStreak={analytics7d.meTimeStreak}
          antiDandruffThisWeek={analytics7d.antiDandruffThisWeek}
          onPatch={handlePatchLog}
          onNavigateTab={handleNavigateTab}
        />
      )}

      {initialTab === "fuel" && (
        <FuelTab
          selectedDate={selectedDate}
          log={activeLog}
          settings={settings}
          onPatch={handlePatchLog}
        />
      )}

      {initialTab === "move" && (
        <MoveTab
          selectedDate={selectedDate}
          log={activeLog}
          settings={settings}
          workout={activeWorkout}
          previousWorkout={prevWorkout}
          currentWeightKg={currentWeightKg}
          onPatchLog={handlePatchLog}
          onSaveWorkout={handleSaveWorkout}
        />
      )}

      {initialTab === "trends" && (
        <TrendsTab
          selectedDate={selectedDate}
          logs={allLogs}
          biometrics={allBiometrics}
          settings={settings}
          onSaveBiometric={handleSaveBiometric}
        />
      )}

      {initialTab === "calendar" && (
        <CalendarJournalTab
          selectedDate={selectedDate}
          onSelectDate={updateSelectedDate}
          logs={allLogs}
          workouts={allWorkouts}
          biometrics={allBiometrics}
          settings={settings}
          onNavigateTab={handleNavigateTab}
        />
      )}

      {initialTab === "settings" && (
        <SettingsTab
          settings={settings}
          logs={allLogs}
          biometrics={allBiometrics}
          onSaveSettings={handleSaveSettings}
        />
      )}

      {/* Floating '+' Quick-Add Button */}
      <button
        type="button"
        onClick={() => setQuickOpen(true)}
        className="fixed right-4 bottom-20 md:bottom-6 z-40 w-12 h-12 rounded-full shadow-lg text-white flex items-center justify-center transition active:scale-95 hover:opacity-95"
        style={{ backgroundColor: "var(--accent-terracotta)", ...fabStyle }}
        aria-label="Quick log"
      >
        <Plus className="w-6 h-6" />
      </button>

      <QuickAddSheet
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        log={activeLog}
        onPatch={handlePatchLog}
        onNavigateTab={handleNavigateTab}
      />
    </div>
  );
}

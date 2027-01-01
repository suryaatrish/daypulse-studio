"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Dumbbell,
  Flame,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Utensils,
} from "lucide-react";
import ProgressRing from "./ProgressRing";
import RangeSlider from "./RangeSlider";
import { computeDailyAnchorProgress, getRightNowPrompt } from "@/lib/daypulse/copilot";
import { getCurrentTimeHHmm, getWeekdayKey, timeToMinutes } from "@/lib/daypulse/date";
import { getWorkoutTemplateForWeekday, ME_TIME_TAGS } from "@/lib/daypulse/defaults";
import { getDailyNutritionTotals } from "@/lib/daypulse/nutrition";
import { getRampPhase } from "@/lib/daypulse/ramp";
import { computeSleepDurationMin, formatSleepDuration } from "@/lib/daypulse/sleep";
import type {
  DailyLog,
  DayPulseSettings,
  StudioMissionCache,
  WorkoutSession,
} from "@/lib/daypulse/types";

interface TodayTabProps {
  selectedDate: string;
  log: DailyLog;
  settings: DayPulseSettings;
  workout: WorkoutSession | null;
  studioMission: StudioMissionCache | null;
  meTimeStreak: number;
  antiDandruffThisWeek: number;
  onPatch: (updater: (cur: DailyLog) => DailyLog) => Promise<void>;
  onNavigateTab: (tab: "today" | "fuel" | "move" | "trends" | "settings") => void;
}

const FOCUS_OPTIONS = [
  "Classes",
  "M.Tech Thesis / QML",
  "FirstPrinciples Sprint",
] as const;

const QUALITY_LABELS = ["", "1 · Groggy", "2 · Fair", "3 · Okay", "4 · Rested", "5 · Refreshed"];
const MOOD_LABELS = ["", "1 · Drained", "2 · Low", "3 · Steady", "4 · Good", "5 · Great"];

// Bedtime slider offset: minutes since 20:00 (0 = 20:00, 180 = 23:00, 390 = 02:30)
function bedtimeToSlider(hhmm: string): number {
  const m = timeToMinutes(hhmm);
  const offset = m >= 20 * 60 ? m - 20 * 60 : m + 4 * 60;
  return Math.max(0, Math.min(390, Math.round(offset / 15) * 15));
}

function sliderToBedtime(offset: number): string {
  const total = (20 * 60 + offset) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// Wake slider: minutes since 04:30 (0 = 04:30, 180 = 07:30, 420 = 11:30)
function wakeToSlider(hhmm: string): number {
  const m = timeToMinutes(hhmm);
  const offset = m - 270;
  return Math.max(0, Math.min(420, Math.round(offset / 15) * 15));
}

function sliderToWake(offset: number): string {
  const total = 270 + offset;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export default function TodayTab({
  selectedDate,
  log,
  settings,
  workout,
  studioMission,
  meTimeStreak,
  antiDandruffThisWeek,
  onPatch,
  onNavigateTab,
}: TodayTabProps) {
  const [nowHHmm, setNowHHmm] = useState<string>("12:00");
  const [sleepExpanded, setSleepExpanded] = useState<boolean>(log.sleep.durationMin === 0);
  const [rampExpanded, setRampExpanded] = useState<boolean>(false);
  const [showWaterSlider, setShowWaterSlider] = useState<boolean>(false);

  // Light Study Timer (60 min straight or 25/5 Pomodoro)
  const [studyMode, setStudyMode] = useState<"straight" | "pomodoro">("straight");
  const [studySecLeft, setStudySecLeft] = useState<number>(60 * 60);
  const [studyRunning, setStudyRunning] = useState<boolean>(false);
  const [studyElapsedSec, setStudyElapsedSec] = useState<number>(0);

  // Protected Me Time Timer
  const [meRunning, setMeRunning] = useState<boolean>(false);
  const [meElapsedSec, setMeElapsedSec] = useState<number>(0);

  useEffect(() => {
    setNowHHmm(getCurrentTimeHHmm());
    const iv = setInterval(() => setNowHHmm(getCurrentTimeHHmm()), 30_000);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (!studyRunning) return;
    const iv = setInterval(() => {
      setStudyElapsedSec((s) => s + 1);
      setStudySecLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(iv);
  }, [studyRunning]);

  useEffect(() => {
    if (!meRunning) return;
    const iv = setInterval(() => setMeElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [meRunning]);

  const ramp = useMemo(
    () => getRampPhase(selectedDate, settings.startDate),
    [selectedDate, settings.startDate]
  );

  const totals = useMemo(() => getDailyNutritionTotals(log), [log]);
  const weekday = getWeekdayKey(selectedDate);
  const workoutTemplate = getWorkoutTemplateForWeekday(weekday);
  const completedSets =
    workout?.exercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
      0
    ) ?? 0;
  const totalSets =
    workout?.exercises.reduce((sum, ex) => sum + ex.sets.length, 0) ?? 0;
  const workoutDone =
    (totalSets > 0 && completedSets >= Math.ceil(totalSets * 0.5)) ||
    (workoutTemplate === "cardio_day" && log.cardio.length > 0);

  const anchorProgress = useMemo(
    () => computeDailyAnchorProgress(log, settings, workoutDone),
    [log, settings, workoutDone]
  );

  const prompt = useMemo(
    () =>
      getRightNowPrompt(
        log,
        settings,
        nowHHmm,
        selectedDate,
        workoutDone,
        studioMission
      ),
    [log, settings, nowHHmm, selectedDate, workoutDone, studioMission]
  );

  const stepTarget =
    log.mode === "campus"
      ? settings.targets.campusStepsMin
      : settings.targets.breakStepsMin;

  const sleepHrs = log.sleep.durationMin > 0 ? log.sleep.durationMin / 60 : 0;

  const updateSleepTimes = (bedtime: string, wakeTime: string) => {
    const durationMin = computeSleepDurationMin(bedtime, wakeTime);
    onPatch((cur) => ({
      ...cur,
      sleep: { ...cur.sleep, bedtime, wakeTime, durationMin },
    }));
  };

  const commitStudyTimer = async () => {
    const addMin = Math.max(1, Math.round(studyElapsedSec / 60));
    setStudyRunning(false);
    setStudyElapsedSec(0);
    await onPatch((cur) => ({
      ...cur,
      work: { ...cur.work, studyMinutes: cur.work.studyMinutes + addMin },
    }));
  };

  const commitMeTimer = async () => {
    const addMin = Math.max(5, Math.round(meElapsedSec / 60));
    setMeRunning(false);
    setMeElapsedSec(0);
    await onPatch((cur) => ({
      ...cur,
      play: {
        ...cur.play,
        meTimeDone: true,
        meTimeMinutes: addMin,
      },
    }));
  };

  const enabledHabits = settings.customHabits.filter((h) => h.enabled);

  return (
    <div className="space-y-6">
      {/* 1. Auto-Calculated 4-Week Ramp Banner */}
      <section
        className="indie-card rounded-xl px-4 py-3.5 transition"
        style={{ borderLeftWidth: "3px", borderLeftColor: "var(--accent-terracotta)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="px-2 py-0.5 rounded-md text-[11px] font-semibold font-mono"
                style={{
                  backgroundColor: "var(--accent-terracotta-soft)",
                  color: "var(--accent-terracotta)",
                }}
              >
                {ramp.badge}
              </span>
              <span className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                {ramp.dateWindow}
              </span>
            </div>
            <h2 className="font-serif text-base md:text-lg font-semibold leading-snug" style={{ color: "var(--ink-primary)" }}>
              {ramp.headline}
            </h2>
            {rampExpanded && (
              <p className="text-xs leading-relaxed pt-0.5" style={{ color: "var(--ink-secondary)" }}>
                {ramp.guidance}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setRampExpanded((v) => !v)}
            className="p-2 rounded-lg border shrink-0"
            style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
            aria-label="Toggle ramp details"
          >
            {rampExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </section>

      {/* 2. Live IST "Right Now" Prompt + Compact Inline Summary Rings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 indie-card-elevated rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--accent-sage)" }}
              >
                Right Now · {nowHHmm} IST
              </span>
              <span className="font-mono text-[11px]" style={{ color: "var(--ink-muted)" }}>
                {anchorProgress.completed}/{anchorProgress.total} anchors
              </span>
            </div>
            <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
              {prompt.badge}
            </div>
            <h3 className="font-serif text-xl font-semibold leading-snug" style={{ color: "var(--ink-primary)" }}>
              {prompt.title}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              {prompt.detail}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {prompt.targetTab === "studio" ? (
              <Link
                href={studioMission?.currentHref || "/"}
                className="min-h-[42px] px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                {prompt.ctaLabel} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (prompt.targetTab === "today") {
                    setSleepExpanded(true);
                  } else if (prompt.targetTab !== "studio") {
                    onNavigateTab(prompt.targetTab);
                  }
                }}
                className="min-h-[42px] px-4 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                {prompt.ctaLabel} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
              Do anchors in any order
            </span>
          </div>
        </section>

        {/* Compact Summary Rings */}
        <section className="lg:col-span-7 indie-card rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
              Daily Pulse
            </span>
            <span
              className="px-2 py-0.5 rounded-md border text-xs font-mono"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
              title="Rough hostel estimate — guide only, not lab-exact"
            >
              ~{totals.estKcal} kcal guide ({settings.targets.kcalMin}–{settings.targets.kcalMax})
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 py-1">
            <ProgressRing
              value={log.waterMl}
              max={settings.targets.waterMl}
              color="var(--accent-cerulean)"
              label={`${(log.waterMl / 1000).toFixed(1)}L`}
              sublabel={`Water / ${(settings.targets.waterMl / 1000).toFixed(2)}L`}
            />
            <ProgressRing
              value={log.steps}
              max={stepTarget}
              color="var(--accent-terracotta)"
              label={log.steps >= 1000 ? `${(log.steps / 1000).toFixed(1)}k` : String(log.steps)}
              sublabel={`Steps (${log.mode === "campus" ? "Campus" : "Break"})`}
            />
            <ProgressRing
              value={totals.estProteinG}
              max={settings.targets.proteinMinG}
              color="var(--accent-sage)"
              label={`~${totals.estProteinG}g`}
              sublabel={`Protein / ${settings.targets.proteinMinG}g`}
            />
            <ProgressRing
              value={sleepHrs}
              max={settings.targets.sleepMinHrs}
              color="var(--accent-plum)"
              label={sleepHrs > 0 ? `${sleepHrs.toFixed(1)}h` : "—"}
              sublabel={`Sleep / ${settings.targets.sleepMinHrs}h`}
            />
          </div>

          {/* One-tap quick water & morning actions right under rings */}
          <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    waterMl: cur.waterMl + 500,
                    waterHistory: [...cur.waterHistory, 500],
                  }))
                }
                className="min-h-[38px] px-3 rounded-lg border text-xs font-mono font-semibold transition active:scale-95"
                style={{
                  backgroundColor: "var(--accent-cerulean-soft)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--accent-cerulean)",
                }}
              >
                +500 ml
              </button>
              <button
                type="button"
                onClick={() => setShowWaterSlider((v) => !v)}
                className="min-h-[38px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-secondary)",
                }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Adjust Water
              </button>
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    postLunchSunWalk: !cur.postLunchSunWalk,
                  }))
                }
                className="min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5"
                style={
                  log.postLunchSunWalk
                    ? {
                        backgroundColor: "var(--accent-sage-soft)",
                        borderColor: "var(--accent-sage)",
                        color: "var(--accent-sage)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }
                }
              >
                <Sun className="w-3.5 h-3.5" /> Sun Walk
              </button>
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    postDinnerWalk: !cur.postDinnerWalk,
                  }))
                }
                className="min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5"
                style={
                  log.postDinnerWalk
                    ? {
                        backgroundColor: "var(--accent-sage-soft)",
                        borderColor: "var(--accent-sage)",
                        color: "var(--accent-sage)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }
                }
              >
                <Moon className="w-3.5 h-3.5" /> Dinner Walk
              </button>
            </div>

            {showWaterSlider && (
              <RangeSlider
                label="Adjust Total Water"
                value={log.waterMl}
                min={0}
                max={7000}
                step={50}
                unit=" ml"
                displayValue={`${log.waterMl} ml`}
                accentColor="var(--accent-cerulean)"
                recommendedRange={[settings.targets.waterMinMl, settings.targets.waterMaxMl]}
                recommendedLabel={`Rec ${(settings.targets.waterMinMl / 1000).toFixed(1)}–${(settings.targets.waterMaxMl / 1000).toFixed(1)}L`}
                onChange={(ml) =>
                  onPatch((cur) => ({
                    ...cur,
                    waterMl: ml,
                  }))
                }
                presets={[
                  { label: "0", value: 0 },
                  { label: "2L", value: 2000 },
                  { label: "3.25L", value: 3250 },
                  { label: "4.5L", value: 4500 },
                ]}
              />
            )}
          </div>
        </section>
      </div>

      {/* 3. Flexible Daily Anchors */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Sleep, Meals, College/Studio, Light Study */}
        <div className="lg:col-span-7 space-y-4">
          {/* Sleep & Morning Recovery */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSleepExpanded((v) => !v)}
                className="flex items-center gap-2.5 text-left"
              >
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: "var(--accent-plum-soft)", color: "var(--accent-plum)" }}
                >
                  <Moon className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                    Sleep &amp; Morning Recovery
                  </div>
                  <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                    {log.sleep.durationMin > 0
                      ? `${log.sleep.bedtime} → ${log.sleep.wakeTime} (${formatSleepDuration(log.sleep.durationMin)})`
                      : `Target ${settings.targets.bedtime}–${settings.targets.wakeTime} (${settings.targets.sleepMinHrs}–${settings.targets.sleepMaxHrs}h)`}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSleepExpanded((v) => !v)}
                className="px-2.5 py-1.5 rounded-md border text-xs font-medium"
                style={{ borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
              >
                {sleepExpanded ? "Hide" : "Edit"}
              </button>
            </div>

            {sleepExpanded && (
              <div className="space-y-3 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <RangeSlider
                      label="Bedtime (slide 15m)"
                      value={bedtimeToSlider(log.sleep.bedtime)}
                      min={0}
                      max={390}
                      step={15}
                      displayValue={log.sleep.bedtime}
                      accentColor="var(--accent-plum)"
                      onChange={(off) => updateSleepTimes(sliderToBedtime(off), log.sleep.wakeTime)}
                      presets={[
                        { label: "22:30", value: 150 },
                        { label: "23:00", value: 180 },
                        { label: "23:30", value: 210 },
                        { label: "00:30", value: 270 },
                      ]}
                    />
                    <input
                      type="time"
                      value={log.sleep.bedtime}
                      onChange={(e) => updateSleepTimes(e.target.value, log.sleep.wakeTime)}
                      className="w-full min-h-[38px] rounded-lg border px-3 font-mono text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      aria-label="Exact bedtime"
                    />
                  </div>
                  <div className="space-y-2">
                    <RangeSlider
                      label="Wake Time (slide 15m)"
                      value={wakeToSlider(log.sleep.wakeTime)}
                      min={0}
                      max={420}
                      step={15}
                      displayValue={log.sleep.wakeTime}
                      accentColor="var(--accent-plum)"
                      onChange={(off) => updateSleepTimes(log.sleep.bedtime, sliderToWake(off))}
                      presets={[
                        { label: "06:30", value: 120 },
                        { label: "07:00", value: 150 },
                        { label: "07:30", value: 180 },
                        { label: "08:30", value: 240 },
                      ]}
                    />
                    <input
                      type="time"
                      value={log.sleep.wakeTime}
                      onChange={(e) => updateSleepTimes(log.sleep.bedtime, e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border px-3 font-mono text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }}
                      aria-label="Exact wake time"
                    />
                  </div>
                </div>

                {/* Sleep Quality Slider (1-5) */}
                <RangeSlider
                  label="Sleep Quality"
                  value={log.sleep.quality ?? 4}
                  min={1}
                  max={5}
                  step={1}
                  displayValue={
                    log.sleep.quality ? QUALITY_LABELS[log.sleep.quality] : "Tap or slide (1–5)"
                  }
                  accentColor="var(--accent-plum)"
                  onChange={(q) =>
                    onPatch((cur) => ({
                      ...cur,
                      sleep: {
                        ...cur.sleep,
                        durationMin:
                          cur.sleep.durationMin ||
                          computeSleepDurationMin(cur.sleep.bedtime, cur.sleep.wakeTime),
                        quality: q,
                      },
                    }))
                  }
                  presets={[
                    { label: "1", value: 1 },
                    { label: "2", value: 2 },
                    { label: "3", value: 3 },
                    { label: "4", value: 4 },
                    { label: "5", value: 5 },
                  ]}
                />

                {/* 3 Recovery Checkboxes */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { key: "morningWaterStretch" as const, label: "500 ml water + 5m stretch" },
                    { key: "screenDimmed" as const, label: "22:45 screen dim" },
                    { key: "noLateSnack" as const, label: "No late-night snack" },
                  ].map((item) => {
                    const checked = log.sleep[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          onPatch((cur) => ({
                            ...cur,
                            sleep: {
                              ...cur.sleep,
                              durationMin:
                                cur.sleep.durationMin ||
                                computeSleepDurationMin(cur.sleep.bedtime, cur.sleep.wakeTime),
                              [item.key]: !checked,
                            },
                          }))
                        }
                        className="min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 text-left"
                        style={
                          checked
                            ? {
                                backgroundColor: "var(--accent-sage-soft)",
                                borderColor: "var(--accent-sage)",
                                color: "var(--accent-sage)",
                              }
                            : {
                                backgroundColor: "var(--bg-surface-alt)",
                                borderColor: "var(--border-hairline)",
                                color: "var(--ink-secondary)",
                              }
                        }
                      >
                        <span
                          className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                          style={{
                            borderColor: checked ? "var(--accent-sage)" : "var(--border-strong)",
                            backgroundColor: checked ? "var(--accent-sage)" : "transparent",
                            color: "#fff",
                          }}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Meals Summary Anchor */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: "var(--accent-sage-soft)", color: "var(--accent-sage)" }}
                >
                  <Utensils className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                    Hostel Mess &amp; Fuel
                  </div>
                  <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                    {totals.loggedMealsCount}/3 meals · {log.snacks.length} snacks · {log.drinks.length} chai/coffee
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab("fuel")}
                className="min-h-[38px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                Log Meals <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(["breakfast", "lunch", "dinner"] as const).map((slot) => {
                const m = log.meals[slot];
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => onNavigateTab("fuel")}
                    className="rounded-lg border px-3 py-2.5 text-left transition"
                    style={
                      m.logged
                        ? {
                            backgroundColor: "var(--accent-sage-soft)",
                            borderColor: "var(--accent-sage)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface-alt)",
                            borderColor: "var(--border-hairline)",
                          }
                    }
                  >
                    <div className="text-xs font-semibold capitalize" style={{ color: "var(--ink-primary)" }}>
                      {slot}
                    </div>
                    <div className="text-[11px] font-mono mt-0.5" style={{ color: "var(--ink-muted)" }}>
                      {m.logged ? `~${m.estKcal} · ~${m.estProteinG}g P` : "No entry yet"}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* College, M.Tech Thesis & FirstPrinciples Work Blocks */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: "var(--accent-cobalt-soft)", color: "var(--accent-cobalt)" }}
                >
                  <BookOpen className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                    College &amp; FirstPrinciples Work
                  </div>
                  <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                    {settings.schedule.collegeBlock1} · {settings.schedule.collegeBlock2}
                  </div>
                </div>
              </div>
              <Link
                href="/"
                className="min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--accent-cobalt)",
                }}
              >
                Open Studio <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {studioMission && (
              <div
                className="rounded-lg border px-3 py-2.5 flex items-center justify-between gap-3"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-mono" style={{ color: "var(--accent-cobalt)" }}>
                    Studio Queue · {studioMission.completedSteps}/{studioMission.totalSteps} done
                  </div>
                  <div className="text-xs font-semibold truncate" style={{ color: "var(--ink-primary)" }}>
                    {studioMission.currentTitle}
                  </div>
                </div>
                <Link
                  href={studioMission.currentHref || "/"}
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold shrink-0 text-white"
                  style={{ backgroundColor: "var(--accent-cobalt)" }}
                >
                  Go
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  {
                    key: "collegeBlock1" as const,
                    focusKey: "block1Focus" as const,
                    label: `Block 1 (${settings.schedule.collegeBlock1})`,
                  },
                  {
                    key: "collegeBlock2" as const,
                    focusKey: "block2Focus" as const,
                    label: `Block 2 (${settings.schedule.collegeBlock2})`,
                  },
                ] as const
              ).map((blk) => {
                const done = log.work[blk.key];
                return (
                  <div
                    key={blk.key}
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      backgroundColor: done ? "var(--accent-cobalt-soft)" : "var(--bg-surface-alt)",
                      borderColor: done ? "var(--accent-cobalt)" : "var(--border-hairline)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPatch((cur) => ({
                          ...cur,
                          work: { ...cur.work, [blk.key]: !done },
                        }))
                      }
                      className="w-full flex items-center justify-between text-xs font-semibold"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      <span>{blk.label}</span>
                      <span
                        className="w-5 h-5 rounded border flex items-center justify-center"
                        style={{
                          borderColor: done ? "var(--accent-cobalt)" : "var(--border-strong)",
                          backgroundColor: done ? "var(--accent-cobalt)" : "transparent",
                          color: "#fff",
                        }}
                      >
                        {done && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                    <select
                      value={log.work[blk.focusKey]}
                      onChange={(e) =>
                        onPatch((cur) => ({
                          ...cur,
                          work: {
                            ...cur.work,
                            [blk.focusKey]: e.target.value as typeof log.work.block1Focus,
                          },
                        }))
                      }
                      className="w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {FOCUS_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <RangeSlider
              label="Hourly Stand / Stretch Breaks"
              value={log.work.standBreaks}
              min={0}
              max={16}
              step={1}
              displayValue={`${log.work.standBreaks} breaks`}
              accentColor="var(--accent-cobalt)"
              recommendedValue={6}
              recommendedLabel="Rec 6+"
              onChange={(next) =>
                onPatch((cur) => ({ ...cur, work: { ...cur.work, standBreaks: next } }))
              }
              presets={[
                { label: "0", value: 0 },
                { label: "3", value: 3 },
                { label: "6", value: 6 },
                { label: "10", value: 10 },
              ]}
            />
          </section>

          {/* Light Study Block (20:15-21:15, 60-min Cap) */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
                  <Clock className="w-4 h-4" style={{ color: "var(--accent-ochre)" }} />
                  Light Study / Research ({settings.schedule.lightStudy})
                </div>
                <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                  Logged {log.work.studyMinutes} min · Evening cap {settings.schedule.lightStudyCapMin} min
                </div>
              </div>
              {log.work.studyMinutes > settings.schedule.lightStudyCapMin && (
                <span
                  className="px-2 py-0.5 rounded-md text-[11px] font-medium"
                  style={{
                    backgroundColor: "var(--accent-ochre-soft)",
                    color: "var(--accent-ochre)",
                  }}
                >
                  Past 60m cap — protect Me Time
                </span>
              )}
            </div>

            <RangeSlider
              label="Study Minutes Logged (direct adjust)"
              value={log.work.studyMinutes}
              min={0}
              max={300}
              step={5}
              unit="m"
              displayValue={`${log.work.studyMinutes} min`}
              accentColor="var(--accent-ochre)"
              recommendedRange={[30, settings.schedule.lightStudyCapMin]}
              recommendedLabel={`Rec ≤${settings.schedule.lightStudyCapMin}m evening`}
              onChange={(mins) =>
                onPatch((cur) => ({ ...cur, work: { ...cur.work, studyMinutes: mins } }))
              }
              presets={[
                { label: "0m", value: 0 },
                { label: "45m", value: 45 },
                { label: "60m", value: 60 },
                { label: "120m", value: 120 },
              ]}
            />

            <input
              type="text"
              placeholder="Evening task (e.g., QML lit review or 1 Studio SQL drill)"
              value={log.work.studyNote}
              onChange={(e) =>
                onPatch((cur) => ({ ...cur, work: { ...cur.work, studyNote: e.target.value } }))
              }
              className="w-full min-h-[42px] rounded-lg border px-3 text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setStudyMode("straight");
                    setStudySecLeft(60 * 60);
                    setStudyRunning(false);
                  }}
                  className="px-2.5 py-1.5 rounded-md border text-xs font-medium"
                  style={
                    studyMode === "straight"
                      ? {
                          backgroundColor: "var(--accent-ochre-soft)",
                          borderColor: "var(--accent-ochre)",
                          color: "var(--accent-ochre)",
                        }
                      : {
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-muted)",
                        }
                  }
                >
                  60 min
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudyMode("pomodoro");
                    setStudySecLeft(25 * 60);
                    setStudyRunning(false);
                  }}
                  className="px-2.5 py-1.5 rounded-md border text-xs font-medium"
                  style={
                    studyMode === "pomodoro"
                      ? {
                          backgroundColor: "var(--accent-ochre-soft)",
                          borderColor: "var(--accent-ochre)",
                          color: "var(--accent-ochre)",
                        }
                      : {
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-muted)",
                        }
                  }
                >
                  Pomodoro 25/5
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-bold tabular-nums" style={{ color: "var(--ink-primary)" }}>
                  {String(Math.floor(studySecLeft / 60)).padStart(2, "0")}:
                  {String(studySecLeft % 60).padStart(2, "0")}
                </span>
                <button
                  type="button"
                  onClick={() => setStudyRunning((r) => !r)}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1"
                  style={{ backgroundColor: "var(--accent-ochre)" }}
                >
                  {studyRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {studyRunning ? "Pause" : "Start"}
                </button>
                {studyElapsedSec > 0 && (
                  <button
                    type="button"
                    onClick={commitStudyTimer}
                    className="min-h-[38px] px-3 rounded-lg border text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--accent-sage-soft)",
                      borderColor: "var(--accent-sage)",
                      color: "var(--accent-sage)",
                    }}
                  >
                    Log
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStudyRunning(false);
                    setStudyElapsedSec(0);
                    setStudySecLeft(studyMode === "straight" ? 60 * 60 : 25 * 60);
                  }}
                  className="p-2 rounded-lg border"
                  style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                  aria-label="Reset study timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Pool, Workout Quick Card, Protected Me Time, Custom Habits */}
        <div className="lg:col-span-5 space-y-4">
          {/* Evening Pool (17:20-18:05) */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                  Evening Pool ({settings.schedule.eveningPool})
                </div>
                <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  Unwind &amp; socialize without sugary snacks
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    play: { ...cur.play, poolDone: !cur.play.poolDone },
                  }))
                }
                className="min-h-[38px] px-3 rounded-lg border text-xs font-semibold"
                style={
                  log.play.poolDone
                    ? {
                        backgroundColor: "var(--accent-sage)",
                        borderColor: "var(--accent-sage)",
                        color: "#fff",
                      }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }
                }
              >
                {log.play.poolDone ? "Played ✓" : "Mark Played"}
              </button>
            </div>

            <RangeSlider
              label="Pool Duration"
              value={log.play.poolMinutes}
              min={0}
              max={240}
              step={5}
              unit="m"
              displayValue={`${log.play.poolMinutes} min`}
              accentColor="var(--accent-sage)"
              recommendedRange={[30, 50]}
              recommendedLabel="Rec 45m"
              onChange={(next) =>
                onPatch((cur) => ({
                  ...cur,
                  play: { ...cur.play, poolMinutes: next, poolDone: next > 0 },
                }))
              }
              presets={[
                { label: "0m", value: 0 },
                { label: "45m", value: 45 },
                { label: "60m", value: 60 },
                { label: "90m", value: 90 },
              ]}
            />

            <div className="space-y-1.5">
              <div className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                Hangout Drink
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPatch((cur) => ({
                      ...cur,
                      play: { ...cur.play, poolDone: true, poolDrinkClean: true },
                    }))
                  }
                  className="min-h-[42px] px-2.5 py-1.5 rounded-lg border text-xs font-medium"
                  style={
                    log.play.poolDrinkClean === true
                      ? {
                          backgroundColor: "var(--accent-sage-soft)",
                          borderColor: "var(--accent-sage)",
                          color: "var(--accent-sage)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-secondary)",
                        }
                  }
                >
                  Water / Unsweetened
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPatch((cur) => ({
                      ...cur,
                      play: { ...cur.play, poolDone: true, poolDrinkClean: false },
                    }))
                  }
                  className="min-h-[42px] px-2.5 py-1.5 rounded-lg border text-xs font-medium"
                  style={
                    log.play.poolDrinkClean === false
                      ? {
                          backgroundColor: "var(--accent-ochre-soft)",
                          borderColor: "var(--accent-ochre)",
                          color: "var(--accent-ochre)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-secondary)",
                        }
                  }
                >
                  Sugary / Snacks
                </button>
              </div>
            </div>

            <RangeSlider
              label="Evening Mood"
              value={log.play.mood ?? 3}
              min={1}
              max={5}
              step={1}
              displayValue={log.play.mood ? MOOD_LABELS[log.play.mood] : "Slide (1–5)"}
              accentColor="var(--accent-terracotta)"
              onChange={(m) =>
                onPatch((cur) => ({
                  ...cur,
                  play: { ...cur.play, mood: m },
                }))
              }
              presets={[
                { label: "1", value: 1 },
                { label: "2", value: 2 },
                { label: "3", value: 3 },
                { label: "4", value: 4 },
                { label: "5", value: 5 },
              ]}
            />
          </section>

          {/* Workout Quick Link */}
          <section className="indie-card rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{
                  backgroundColor: "var(--accent-terracotta-soft)",
                  color: "var(--accent-terracotta)",
                }}
              >
                <Dumbbell className="w-4 h-4" />
              </span>
              <div>
                <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                  {workoutTemplate === "full_body"
                    ? "Full-Body Strength"
                    : workoutTemplate === "core_mobility"
                      ? "Core & Mobility Circuit"
                      : workoutTemplate === "cardio_day"
                        ? "Cardio Day"
                        : "Rest / Market Walk"}
                </div>
                <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                  {totalSets > 0
                    ? `${completedSets}/${totalSets} sets checked · ${settings.schedule.workout}`
                    : `${log.cardio.length} cardio sessions · ${log.steps.toLocaleString()} steps`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("move")}
              className="min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              Move <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>

          {/* Protected Me Time (21:15-22:45) */}
          <section className="indie-card rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
                  <ShieldCheck className="w-4 h-4" style={{ color: "var(--accent-plum)" }} />
                  Protected Me Time ({settings.schedule.protectedMeTime})
                </div>
                <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                  Uninterrupted guilt-free downtime before sleep
                </div>
              </div>
              <span
                className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold inline-flex items-center gap-1 shrink-0"
                style={{
                  backgroundColor: "var(--accent-plum-soft)",
                  color: "var(--accent-plum)",
                }}
              >
                <Flame className="w-3 h-3" /> {meTimeStreak}d streak
              </span>
            </div>

            <RangeSlider
              label="Me Time Duration"
              value={log.play.meTimeMinutes}
              min={0}
              max={300}
              step={15}
              unit="m"
              displayValue={`${log.play.meTimeMinutes} min`}
              accentColor="var(--accent-plum)"
              recommendedRange={[60, 90]}
              recommendedLabel="Rec 90m"
              onChange={(mins) =>
                onPatch((cur) => ({
                  ...cur,
                  play: { ...cur.play, meTimeMinutes: mins, meTimeDone: mins > 0 },
                }))
              }
              presets={[
                { label: "45m", value: 45 },
                { label: "90m", value: 90 },
                { label: "120m", value: 120 },
                { label: "180m", value: 180 },
              ]}
            />

            <div className="flex flex-wrap gap-1.5">
              {ME_TIME_TAGS.map((tag) => {
                const active = log.play.meTimeTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      onPatch((cur) => {
                        const tags = active
                          ? cur.play.meTimeTags.filter((t) => t !== tag)
                          : [...cur.play.meTimeTags, tag];
                        return {
                          ...cur,
                          play: {
                            ...cur.play,
                            meTimeTags: tags,
                            meTimeDone: tags.length > 0 || cur.play.meTimeDone,
                          },
                        };
                      })
                    }
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium"
                    style={
                      active
                        ? {
                            backgroundColor: "var(--accent-plum-soft)",
                            borderColor: "var(--accent-plum)",
                            color: "var(--accent-plum)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface-alt)",
                            borderColor: "var(--border-hairline)",
                            color: "var(--ink-secondary)",
                          }
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMeRunning((r) => !r)}
                  className="min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {meRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {meElapsedSec > 0
                    ? `${Math.floor(meElapsedSec / 60)}m ${meElapsedSec % 60}s`
                    : "Start Timer"}
                </button>
                {meElapsedSec > 0 && (
                  <button
                    type="button"
                    onClick={commitMeTimer}
                    className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-white"
                    style={{ backgroundColor: "var(--accent-plum)" }}
                  >
                    Save
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    play: { ...cur.play, meTimeDone: !cur.play.meTimeDone },
                  }))
                }
                className="min-h-[38px] px-3 rounded-lg text-xs font-semibold"
                style={
                  log.play.meTimeDone
                    ? { backgroundColor: "var(--accent-plum)", color: "#fff" }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        border: "1px solid var(--border-hairline)",
                        color: "var(--ink-primary)",
                      }
                }
              >
                {log.play.meTimeDone ? "Honored ✓" : "Mark Honored"}
              </button>
            </div>
          </section>

          {/* Optional Daily Habit Tiles */}
          {enabledHabits.length > 0 && (
            <section className="indie-card rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--ink-muted)" }}>
                  <Sparkles className="w-3.5 h-3.5" /> Optional Daily Habits
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab("settings")}
                  className="text-[11px] underline"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Configure
                </button>
              </div>

              <div className="space-y-2.5">
                {enabledHabits.map((h) => {
                  if (h.kind === "scalp") {
                    return (
                      <div
                        key={h.id}
                        className="rounded-lg border p-3 space-y-2"
                        style={{
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                            {h.label}
                          </span>
                          <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
                            Anti-dandruff: {antiDandruffThisWeek}/1–2× wk
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onPatch((cur) => ({
                                ...cur,
                                habits: { ...cur.habits, scalpApplied: !cur.habits.scalpApplied },
                              }))
                            }
                            className="min-h-[36px] px-2.5 py-1 rounded-md border text-xs font-medium"
                            style={
                              log.habits.scalpApplied
                                ? {
                                    backgroundColor: "var(--accent-sage-soft)",
                                    borderColor: "var(--accent-sage)",
                                    color: "var(--accent-sage)",
                                  }
                                : {
                                    backgroundColor: "var(--bg-surface)",
                                    borderColor: "var(--border-hairline)",
                                    color: "var(--ink-secondary)",
                                  }
                            }
                          >
                            Applied {log.habits.scalpApplied ? "✓" : ""}
                          </button>
                          {(
                            [
                              { val: "gentle", label: "Gentle wash" },
                              { val: "anti_dandruff", label: "Anti-dandruff wash" },
                            ] as const
                          ).map((opt) => {
                            const active = log.habits.scalpWashType === opt.val;
                            return (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() =>
                                  onPatch((cur) => ({
                                    ...cur,
                                    habits: {
                                      ...cur.habits,
                                      scalpWashType: active ? "none" : opt.val,
                                    },
                                  }))
                                }
                                className="min-h-[36px] px-2.5 py-1 rounded-md border text-xs font-medium"
                                style={
                                  active
                                    ? {
                                        backgroundColor: "var(--accent-cerulean-soft)",
                                        borderColor: "var(--accent-cerulean)",
                                        color: "var(--accent-cerulean)",
                                      }
                                    : {
                                        backgroundColor: "var(--bg-surface)",
                                        borderColor: "var(--border-hairline)",
                                        color: "var(--ink-secondary)",
                                      }
                                }
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  const checked =
                    h.id === "avoided_alcohol"
                      ? log.habits.avoidedAlcohol
                      : Boolean(log.habits.customChecks[h.id]);

                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() =>
                        onPatch((cur) => {
                          if (h.id === "avoided_alcohol") {
                            return {
                              ...cur,
                              habits: { ...cur.habits, avoidedAlcohol: !checked },
                            };
                          }
                          return {
                            ...cur,
                            habits: {
                              ...cur.habits,
                              customChecks: { ...cur.habits.customChecks, [h.id]: !checked },
                            },
                          };
                        })
                      }
                      className="w-full min-h-[44px] rounded-lg border px-3 py-2 flex items-center justify-between text-xs font-semibold"
                      style={
                        checked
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
                    >
                      <span>{h.label}</span>
                      <span>{checked ? "Done ✓" : "Check"}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

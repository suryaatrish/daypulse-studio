"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Check,
  Dumbbell,
  Footprints,
  Minus,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Timer,
  Trash2,
} from "lucide-react";
import RangeSlider from "./RangeSlider";
import { getWeekdayKey } from "@/lib/daypulse/date";
import {
  buildWorkoutExercises,
  CARDIO_OPTIONS,
  getWorkoutTemplateForWeekday,
} from "@/lib/daypulse/defaults";
import { isNativeAndroidApp, syncHealthConnectData } from "@/lib/daypulse/healthConnect";
import { estimateCardioKcal } from "@/lib/daypulse/nutrition";
import type {
  CardioType,
  DailyLog,
  DayPulseSettings,
  EquipmentPreset,
  LoadUnit,
  WorkoutSession,
} from "@/lib/daypulse/types";

interface MoveTabProps {
  selectedDate: string;
  log: DailyLog;
  settings: DayPulseSettings;
  workout: WorkoutSession;
  previousWorkout: WorkoutSession | null;
  currentWeightKg: number;
  onPatchLog: (updater: (cur: DailyLog) => DailyLog) => Promise<void>;
  onSaveWorkout: (next: WorkoutSession) => Promise<void>;
}

const PRESETS: Array<{ id: EquipmentPreset; label: string }> = [
  { id: "bodyweight", label: "Bodyweight" },
  { id: "dumbbells", label: "Dumbbells" },
  { id: "bands", label: "Bands" },
  { id: "bottles", label: "1L/2L Bottles" },
];

const LOAD_UNITS: LoadUnit[] = ["BW", "kg", "band", "1L/2L bottle"];

export default function MoveTab({
  selectedDate,
  log,
  settings,
  workout,
  previousWorkout,
  currentWeightKg,
  onPatchLog,
  onSaveWorkout,
}: MoveTabProps) {
  const weekday = getWeekdayKey(selectedDate);
  const templateType = getWorkoutTemplateForWeekday(weekday);
  const cardioSectionRef = useRef<HTMLDivElement | null>(null);

  // Rest & Circuit Timer
  const [timerMode, setTimerMode] = useState<"60s" | "90s" | "circuit">("60s");
  const [circuitPhase, setCircuitPhase] = useState<"work" | "rest">("work");
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  // Custom Exercise Adder
  const [newExName, setNewExName] = useState<string>("");

  // Steps & Cardio Form State
  const [stepsInput, setStepsInput] = useState<string>(String(log.steps || ""));
  const [hcSyncing, setHcSyncing] = useState<boolean>(false);
  const [hcNote, setHcNote] = useState<string>("");
  const [cardioType, setCardioType] = useState<CardioType>("brisk_walk");
  const [cardioMinutes, setCardioMinutes] = useState<number>(25);
  const [cardioDist, setCardioDist] = useState<number>(2.2);
  const [cardioPace, setCardioPace] = useState<"easy" | "brisk">("brisk");
  const [editingCardioId, setEditingCardioId] = useState<string | null>(null);

  useEffect(() => {
    setStepsInput(log.steps ? String(log.steps) : "");
  }, [log.steps, selectedDate]);

  useEffect(() => {
    if (!timerRunning) return;
    const iv = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (timerMode === "circuit") {
          const nextPhase = circuitPhase === "work" ? "rest" : "work";
          setCircuitPhase(nextPhase);
          return nextPhase === "work" ? 45 : 30;
        }
        setTimerRunning(false);
        return 0;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [timerRunning, timerMode, circuitPhase]);

  const selectTimerMode = (m: "60s" | "90s" | "circuit") => {
    setTimerMode(m);
    setTimerRunning(false);
    setCircuitPhase("work");
    setSecondsLeft(m === "60s" ? 60 : m === "90s" ? 90 : 45);
  };

  const applyPreset = (preset: EquipmentPreset) => {
    const fresh = buildWorkoutExercises(workout.templateType, preset);
    const merged = workout.exercises.map((ex, i) => ({
      ...ex,
      sets: ex.sets.map((s, si) =>
        s.completed
          ? s
          : {
              ...s,
              load: fresh[i]?.sets[si]?.load ?? s.load,
              unit: fresh[i]?.sets[si]?.unit ?? s.unit,
            }
      ),
    }));
    onSaveWorkout({ ...workout, equipmentPreset: preset, exercises: merged });
  };

  const updateSet = (
    exIdx: number,
    setIdx: number,
    patch: Partial<WorkoutSession["exercises"][number]["sets"][number]>
  ) => {
    const exercises = workout.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, ...patch } : s)),
      };
    });
    onSaveWorkout({ ...workout, exercises });
  };

  const addSetToExercise = (exIdx: number) => {
    const exercises = workout.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      const last = ex.sets[ex.sets.length - 1] ?? {
        reps: "12",
        load: "BW",
        unit: "BW" as LoadUnit,
        rpe: null,
        completed: false,
      };
      return { ...ex, sets: [...ex.sets, { ...last, completed: false }] };
    });
    onSaveWorkout({ ...workout, exercises });
  };

  const removeLastSetFromExercise = (exIdx: number) => {
    const exercises = workout.exercises.map((ex, i) => {
      if (i !== exIdx || ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.slice(0, -1) };
    });
    onSaveWorkout({ ...workout, exercises });
  };

  const setExerciseRpe = (exIdx: number, rpe: number) => {
    const exercises = workout.exercises.map((ex, i) => {
      if (i !== exIdx) return ex;
      return { ...ex, sets: ex.sets.map((s) => ({ ...s, rpe })) };
    });
    onSaveWorkout({ ...workout, exercises });
  };

  const addCustomExercise = () => {
    if (!newExName.trim()) return;
    const added = {
      id: `ex-${Date.now()}`,
      name: newExName.trim(),
      sets: [0, 1, 2].map(() => ({
        reps: "12",
        load: "BW",
        unit: "BW" as LoadUnit,
        rpe: null,
        completed: false,
      })),
    };
    onSaveWorkout({ ...workout, exercises: [...workout.exercises, added] });
    setNewExName("");
  };

  const removeExercise = (exIdx: number) => {
    onSaveWorkout({
      ...workout,
      exercises: workout.exercises.filter((_, i) => i !== exIdx),
    });
  };

  const prevExerciseSummary = (exerciseId: string): string | null => {
    const prev = previousWorkout?.exercises.find((e) => e.id === exerciseId);
    if (!prev) return null;
    const doneSets = prev.sets.filter((s) => s.completed);
    const sample = doneSets[0] ?? prev.sets[0];
    if (!sample) return null;
    return `Prev (${previousWorkout?.date.slice(5)}): ${prev.sets.length}×${sample.reps} @ ${sample.load}${
      sample.unit === "BW" ? "" : ` ${sample.unit}`
    }`;
  };

  const stepTarget =
    log.mode === "campus"
      ? settings.targets.campusStepsMin
      : settings.targets.breakStepsMin;
  const stepMax =
    log.mode === "campus"
      ? settings.targets.campusStepsStretch
      : settings.targets.breakStepsMax;
  const stepPct = Math.min(100, Math.round((log.steps / Math.max(1, stepTarget)) * 100));

  const saveSteps = () => {
    const n = Math.max(0, Math.round(Number(stepsInput) || 0));
    onPatchLog((cur) => ({ ...cur, steps: n }));
  };

  const addCardioSession = () => {
    const mins = Math.max(1, Math.round(cardioMinutes));
    const dist = Math.max(0, Number(cardioDist.toFixed(2)));
    const estKcal = estimateCardioKcal(cardioType, mins, cardioPace, currentWeightKg);
    onPatchLog((cur) => ({
      ...cur,
      postLunchSunWalk: cur.postLunchSunWalk || cardioType === "sun_walk",
      postDinnerWalk: cur.postDinnerWalk || cardioType === "dinner_walk",
      cardio: [
        ...cur.cardio,
        {
          id: `cd-${Date.now()}`,
          type: cardioType,
          minutes: mins,
          distanceKm: dist,
          pace: cardioPace,
          estKcal,
        },
      ],
    }));
  };

  const updateCardioSession = (
    id: string,
    patch: Partial<{ minutes: number; distanceKm: number; pace: "easy" | "brisk" }>
  ) => {
    onPatchLog((cur) => ({
      ...cur,
      cardio: cur.cardio.map((c) => {
        if (c.id !== id) return c;
        const nextMin = patch.minutes ?? c.minutes;
        const nextPace = patch.pace ?? c.pace;
        return {
          ...c,
          ...patch,
          estKcal: estimateCardioKcal(c.type, nextMin, nextPace, currentWeightKg),
        };
      }),
    }));
  };

  return (
    <div className="space-y-6">
      {/* 1. Scheduled Workout Section (18:10-18:50) */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider" style={{ color: "var(--accent-terracotta)" }}>
              Scheduled Window · {settings.schedule.workout}
            </div>
            <h2 className="font-serif text-lg font-semibold flex items-center gap-2 mt-0.5" style={{ color: "var(--ink-primary)" }}>
              <Dumbbell className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
              {templateType === "full_body"
                ? "Full-Body Strength (Mon / Wed / Fri)"
                : templateType === "core_mobility"
                  ? "Core & Mobility Circuit (Sat — 3 rounds, 45s/30s)"
                  : templateType === "cardio_day"
                    ? "Cardio Day (Tue / Thu)"
                    : "Rest / Sunday 6 km Market Walk"}
            </h2>
          </div>

          {/* Sticky Rest / Circuit Timer */}
          <div
            className="rounded-lg border px-3 py-2 flex flex-wrap items-center gap-2"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <Timer className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
            <div className="flex gap-1">
              {(
                [
                  { id: "60s", label: "60s" },
                  { id: "90s", label: "90s" },
                  { id: "circuit", label: "45/30" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => selectTimerMode(m.id)}
                  className="px-2 py-1 rounded text-[11px] font-mono font-semibold"
                  style={
                    timerMode === m.id
                      ? { backgroundColor: "var(--accent-terracotta)", color: "#fff" }
                      : { color: "var(--ink-muted)" }
                  }
                >
                  {m.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-sm font-bold tabular-nums min-w-[46px] text-center" style={{ color: "var(--ink-primary)" }}>
              {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:
              {String(secondsLeft % 60).padStart(2, "0")}
            </span>
            {timerMode === "circuit" && (
              <span className="text-[10px] font-mono uppercase" style={{ color: "var(--accent-sage)" }}>
                {circuitPhase}
              </span>
            )}
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="w-8 h-8 rounded-md flex items-center justify-center text-white"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
              aria-label="Start or pause rest timer"
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => selectTimerMode(timerMode)}
              className="w-8 h-8 rounded-md border flex items-center justify-center"
              style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
              aria-label="Reset rest timer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Strength / Core Exercises */}
        {workout.exercises.length > 0 ? (
          <div className="space-y-4">
            {/* Equipment Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                Equipment preset:
              </span>
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium"
                  style={
                    workout.equipmentPreset === p.id
                      ? {
                          backgroundColor: "var(--accent-terracotta-soft)",
                          borderColor: "var(--accent-terracotta)",
                          color: "var(--accent-terracotta)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-secondary)",
                        }
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {workout.exercises.map((ex, exIdx) => {
                const prevText = prevExerciseSummary(ex.id);
                const rpeVal = ex.sets[0]?.rpe ?? 7;
                return (
                  <div
                    key={ex.id}
                    className="rounded-lg border p-3.5 space-y-2.5"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {exIdx + 1}. {ex.name}
                        </div>
                        {prevText && (
                          <div className="text-[11px] font-mono" style={{ color: "var(--accent-sage)" }}>
                            {prevText}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => removeLastSetFromExercise(exIdx)}
                          disabled={ex.sets.length <= 1}
                          className="w-7 h-7 rounded border flex items-center justify-center disabled:opacity-30"
                          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                          title="Remove last set"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addSetToExercise(exIdx)}
                          className="px-2 h-7 rounded border text-[11px] font-semibold inline-flex items-center gap-0.5"
                          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
                        >
                          <Plus className="w-3 h-3" /> Set
                        </button>
                        <button
                          type="button"
                          onClick={() => removeExercise(exIdx)}
                          className="w-7 h-7 rounded flex items-center justify-center"
                          style={{ color: "var(--ink-muted)" }}
                          title="Remove exercise"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {ex.sets.map((s, setIdx) => (
                        <div key={setIdx} className="grid grid-cols-12 gap-1.5 items-center">
                          <span className="col-span-2 text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                            Set {setIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={s.reps}
                            onChange={(e) => updateSet(exIdx, setIdx, { reps: e.target.value })}
                            placeholder="Reps"
                            className="col-span-3 min-h-[38px] rounded-md border px-2 font-mono text-xs"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-primary)",
                            }}
                            aria-label={`${ex.name} set ${setIdx + 1} reps`}
                          />
                          <input
                            type="text"
                            value={s.load}
                            onChange={(e) => updateSet(exIdx, setIdx, { load: e.target.value })}
                            placeholder="Load"
                            className="col-span-2 min-h-[38px] rounded-md border px-2 font-mono text-xs"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-primary)",
                            }}
                            aria-label={`${ex.name} set ${setIdx + 1} load`}
                          />
                          <select
                            value={s.unit}
                            onChange={(e) =>
                              updateSet(exIdx, setIdx, { unit: e.target.value as LoadUnit })
                            }
                            className="col-span-3 min-h-[38px] rounded-md border px-1.5 text-[11px]"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {LOAD_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => updateSet(exIdx, setIdx, { completed: !s.completed })}
                            className="col-span-2 min-h-[38px] rounded-md border flex items-center justify-center font-semibold text-xs transition active:scale-95"
                            style={
                              s.completed
                                ? {
                                    backgroundColor: "var(--accent-sage)",
                                    borderColor: "var(--accent-sage)",
                                    color: "#fff",
                                  }
                                : {
                                    backgroundColor: "var(--bg-surface)",
                                    borderColor: "var(--border-strong)",
                                    color: "var(--ink-muted)",
                                  }
                            }
                            aria-label={`Complete ${ex.name} set ${setIdx + 1}`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Effort RPE Slider (1-10) */}
                    <div className="flex items-center gap-3 pt-1 text-[11px]">
                      <span className="font-mono shrink-0" style={{ color: "var(--ink-muted)" }}>
                        RPE {ex.sets[0]?.rpe ?? "—"}
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        step={1}
                        value={rpeVal}
                        onChange={(e) => setExerciseRpe(exIdx, Number(e.target.value))}
                        className="flex-1 h-2 cursor-pointer"
                        style={{ accentColor: "var(--accent-terracotta)" }}
                        aria-label={`${ex.name} effort RPE`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Exercise + Workout Notes */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add custom exercise (e.g. Band Pull-Apart, Farmer Walk)..."
                value={newExName}
                onChange={(e) => setNewExName(e.target.value)}
                className="flex-1 min-h-[40px] rounded-lg border px-3 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              />
              <button
                type="button"
                onClick={addCustomExercise}
                className="min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            <input
              type="text"
              placeholder="Workout notes (form cues, soreness, energy)..."
              value={workout.notes}
              onChange={(e) => onSaveWorkout({ ...workout, notes: e.target.value })}
              className="w-full min-h-[40px] rounded-lg border px-3 text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />

            {templateType === "core_mobility" && (
              <button
                type="button"
                onClick={() =>
                  onSaveWorkout({ ...workout, stretch10MinDone: !workout.stretch10MinDone })
                }
                className="w-full min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold flex items-center justify-between"
                style={
                  workout.stretch10MinDone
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
                <span>10-min Full-Body Mobility Stretch Check</span>
                <span>{workout.stretch10MinDone ? "Completed ✓" : "Mark Done"}</span>
              </button>
            )}
          </div>
        ) : (
          <div
            className="rounded-lg border p-4 space-y-3"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <p className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              {templateType === "cardio_day"
                ? "Today is scheduled for Cardio — brisk walk, stair intervals, or walk-jog below. Swapped your gym day? Load a strength template below."
                : "Rest & recovery day — log a relaxed Sunday 6 km Market Walk below, or load a strength/core template if you shifted days."}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  cardioSectionRef.current?.scrollIntoView({ behavior: "smooth" })
                }
                className="min-h-[40px] px-3.5 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                Log Cardio / Walk ↓
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveWorkout({
                    ...workout,
                    templateType: "full_body",
                    exercises: buildWorkoutExercises("full_body", workout.equipmentPreset),
                  })
                }
                className="min-h-[40px] px-3 rounded-lg border text-xs font-medium"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              >
                Load Strength Template
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveWorkout({
                    ...workout,
                    templateType: "core_mobility",
                    exercises: buildWorkoutExercises("core_mobility", workout.equipmentPreset),
                  })
                }
                className="min-h-[40px] px-3 rounded-lg border text-xs font-medium"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              >
                Load Core Circuit
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Steps & Cardio Sessions */}
      <div ref={cardioSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Steps Card with Smooth Slider + Quick Bump */}
        <section className="lg:col-span-5 indie-card rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
              <Footprints className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
              Daily Steps
            </h3>
            <button
              type="button"
              onClick={() =>
                onPatchLog((cur) => ({
                  ...cur,
                  mode: cur.mode === "campus" ? "break" : "campus",
                }))
              }
              className="px-2.5 py-1 rounded-md border text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
            >
              {log.mode === "campus"
                ? `Campus (${settings.targets.campusStepsMin.toLocaleString()}–${settings.targets.campusStepsMax.toLocaleString()})`
                : `Break Floor (${settings.targets.breakStepsMin.toLocaleString()}–${settings.targets.breakStepsMax.toLocaleString()})`}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between font-mono text-xs">
              <span style={{ color: "var(--ink-primary)" }}>
                {log.steps.toLocaleString()} steps
              </span>
              <span style={{ color: "var(--ink-muted)" }}>
                {stepPct}% · Stretch {stepMax.toLocaleString()}
              </span>
            </div>
            <div
              className="h-2.5 rounded-full overflow-hidden"
              style={{ backgroundColor: "var(--bg-surface-alt)" }}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${stepPct}%`,
                  backgroundColor: "var(--accent-terracotta)",
                }}
              />
            </div>
          </div>

          <RangeSlider
            label="Slide Steps (tap number to type any custom count)"
            value={log.steps}
            min={0}
            max={30000}
            step={250}
            displayValue={log.steps.toLocaleString()}
            accentColor="var(--accent-terracotta)"
            recommendedRange={
              log.mode === "campus"
                ? [settings.targets.campusStepsMin, settings.targets.campusStepsMax]
                : [settings.targets.breakStepsMin, settings.targets.breakStepsMax]
            }
            recommendedLabel={
              log.mode === "campus"
                ? `Rec ${(settings.targets.campusStepsMin / 1000).toFixed(1)}–${(settings.targets.campusStepsMax / 1000).toFixed(1)}k`
                : `Rec ${(settings.targets.breakStepsMin / 1000).toFixed(1)}–${(settings.targets.breakStepsMax / 1000).toFixed(1)}k`
            }
            onChange={(val) => onPatchLog((cur) => ({ ...cur, steps: val }))}
            presets={[
              { label: "5k", value: 5000 },
              { label: "9k", value: 9000 },
              { label: "12k", value: 12000 },
              { label: "15k", value: 15000 },
            ]}
          />

          <div className="grid grid-cols-3 gap-1.5">
            {[500, 1000, 2500].map((bump) => (
              <button
                key={bump}
                type="button"
                onClick={() => onPatchLog((cur) => ({ ...cur, steps: cur.steps + bump }))}
                className="min-h-[38px] rounded-lg border font-mono text-xs font-semibold transition active:scale-95"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                +{bump}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              placeholder="Exact step count"
              value={stepsInput}
              onChange={(e) => setStepsInput(e.target.value)}
              className="flex-1 min-h-[42px] rounded-lg border px-3 font-mono text-sm"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="button"
              onClick={saveSteps}
              className="min-h-[42px] px-4 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              Set
            </button>
          </div>

          {isNativeAndroidApp() && (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={hcSyncing}
                onClick={async () => {
                  setHcSyncing(true);
                  const res = await syncHealthConnectData(7, currentWeightKg);
                  setHcSyncing(false);
                  setHcNote(res.message);
                  setTimeout(() => setHcNote(""), 4000);
                }}
                className="w-full min-h-[42px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                style={{
                  backgroundColor: "var(--accent-sage-soft)",
                  borderColor: "var(--accent-sage)",
                  color: "var(--accent-sage)",
                }}
              >
                <Activity className={`w-3.5 h-3.5 ${hcSyncing ? "animate-pulse" : ""}`} />
                {hcSyncing ? "Syncing Health Connect..." : "Sync Steps & Sleep (Health Connect)"}
              </button>
              {hcNote && (
                <div className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                  {hcNote}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onPatchLog((cur) => ({ ...cur, postLunchSunWalk: !cur.postLunchSunWalk }))
              }
              className="min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5"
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
              <Sun className="w-3.5 h-3.5 shrink-0" />
              Post-Lunch Sun Walk
            </button>
            <button
              type="button"
              onClick={() =>
                onPatchLog((cur) => ({ ...cur, postDinnerWalk: !cur.postDinnerWalk }))
              }
              className="min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5"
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
              <Moon className="w-3.5 h-3.5 shrink-0" />
              Post-Dinner Walk
            </button>
          </div>
        </section>

        {/* Cardio Session Logger (with Sliders & Inline Edit!) */}
        <section className="lg:col-span-7 indie-card rounded-xl p-4 space-y-3.5">
          <div>
            <h3 className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
              Cardio Sessions
            </h3>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Approximate kcal burn calculated from current body weight ({currentWeightKg} kg)
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={cardioType}
              onChange={(e) => setCardioType(e.target.value as CardioType)}
              className="min-h-[44px] rounded-lg border px-3 text-xs font-medium"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              {CARDIO_OPTIONS.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-2">
              {(["easy", "brisk"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCardioPace(p)}
                  className="min-h-[44px] rounded-lg border text-xs font-semibold capitalize"
                  style={
                    cardioPace === p
                      ? {
                          backgroundColor: "var(--accent-terracotta-soft)",
                          borderColor: "var(--accent-terracotta)",
                          color: "var(--accent-terracotta)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-secondary)",
                        }
                  }
                >
                  {p} pace
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <RangeSlider
              label="Duration"
              value={cardioMinutes}
              min={5}
              max={240}
              step={5}
              unit="m"
              displayValue={`${cardioMinutes} min`}
              accentColor="var(--accent-sage)"
              recommendedRange={[20, 45]}
              recommendedLabel="Rec 20–45m"
              onChange={setCardioMinutes}
              presets={[
                { label: "15m", value: 15 },
                { label: "30m", value: 30 },
                { label: "60m", value: 60 },
                { label: "90m", value: 90 },
              ]}
            />
            <RangeSlider
              label="Estimated Distance"
              value={cardioDist}
              min={0}
              max={30}
              step={0.1}
              unit=" km"
              displayValue={`${cardioDist.toFixed(1)} km`}
              accentColor="var(--accent-cerulean)"
              recommendedRange={[1.5, 6]}
              recommendedLabel="Rec 1.5–6 km"
              onChange={setCardioDist}
              presets={[
                { label: "1.5 km", value: 1.5 },
                { label: "4 km", value: 4 },
                { label: "6 km", value: 6 },
                { label: "10 km", value: 10 },
              ]}
            />
          </div>

          <button
            type="button"
            onClick={addCardioSession}
            className="w-full min-h-[44px] rounded-lg text-xs font-semibold text-white"
            style={{ backgroundColor: "var(--accent-sage)" }}
          >
            + Log Cardio (~{estimateCardioKcal(cardioType, cardioMinutes, cardioPace, currentWeightKg)} kcal)
          </button>

          {log.cardio.length > 0 && (
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              {log.cardio.map((c) => {
                const label = CARDIO_OPTIONS.find((o) => o.type === c.type)?.label ?? c.type;
                const isEditing = editingCardioId === c.id;
                return (
                  <div
                    key={c.id}
                    className="rounded-lg border px-3 py-2.5 space-y-2"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {label}
                        </span>{" "}
                        <span className="font-mono" style={{ color: "var(--ink-muted)" }}>
                          · {c.minutes}m · {c.distanceKm} km · {c.pace} · ~{c.estKcal} kcal
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCardioId(isEditing ? null : c.id)}
                          style={{ color: isEditing ? "var(--accent-terracotta)" : "var(--ink-muted)" }}
                          aria-label="Edit cardio session"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPatchLog((cur) => ({
                              ...cur,
                              cardio: cur.cardio.filter((x) => x.id !== c.id),
                            }))
                          }
                          style={{ color: "var(--ink-muted)" }}
                          aria-label="Remove cardio session"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                        <RangeSlider
                          label="Minutes"
                          value={c.minutes}
                          min={5}
                          max={120}
                          step={5}
                          displayValue={`${c.minutes}m`}
                          accentColor="var(--accent-sage)"
                          onChange={(m) => updateCardioSession(c.id, { minutes: m })}
                        />
                        <RangeSlider
                          label="Distance (km)"
                          value={c.distanceKm}
                          min={0}
                          max={12}
                          step={0.1}
                          displayValue={`${c.distanceKm.toFixed(1)} km`}
                          accentColor="var(--accent-cerulean)"
                          onChange={(d) => updateCardioSession(c.id, { distanceKm: d })}
                        />
                        <div className="flex gap-1.5">
                          {(["easy", "brisk"] as const).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => updateCardioSession(c.id, { pace: p })}
                              className="px-2.5 py-1 rounded border text-[11px] capitalize"
                              style={
                                c.pace === p
                                  ? { backgroundColor: "var(--accent-terracotta-soft)", borderColor: "var(--accent-terracotta)", color: "var(--accent-terracotta)" }
                                  : { backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }
                              }
                            >
                              {p} pace
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Copy,
  Droplets,
  Dumbbell,
  FileText,
  Gamepad2,
  Moon,
  Printer,
  Scale,
  TrendingUp,
  Utensils,
  X,
} from "lucide-react";
import { formatFriendlyDate, getTodayIso, shiftIsoDate } from "@/lib/daypulse/date";
import { computeMessDisciplineScore, getDailyNutritionTotals } from "@/lib/daypulse/nutrition";
import { formatSleepDuration } from "@/lib/daypulse/sleep";
import type {
  BiometricEntry,
  DailyLog,
  DayPulseSettings,
  WorkoutSession,
} from "@/lib/daypulse/types";
import type { DayPulseTabId } from "./DayPulseWorkspace";

interface CalendarJournalTabProps {
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  logs: DailyLog[];
  workouts: WorkoutSession[];
  biometrics: BiometricEntry[];
  settings: DayPulseSettings;
  onNavigateTab: (tab: DayPulseTabId) => void;
}

interface DayEvaluation {
  hasData: boolean;
  movePct: number;
  fuelPct: number;
  recoverPct: number;
  pulseScore: number;
  positives: string[];
  watchouts: string[];
  kcal: number;
  proteinG: number;
  completedSets: number;
}

function evaluateDay(
  log: DailyLog | undefined,
  workout: WorkoutSession | undefined,
  settings: DayPulseSettings
): DayEvaluation {
  if (!log) {
    return {
      hasData: false,
      movePct: 0,
      fuelPct: 0,
      recoverPct: 0,
      pulseScore: 0,
      positives: [],
      watchouts: [],
      kcal: 0,
      proteinG: 0,
      completedSets: 0,
    };
  }

  const nutrition = getDailyNutritionTotals(log);
  const messScore = computeMessDisciplineScore(log) ?? 0;
  const completedSets =
    workout?.exercises.reduce(
      (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
      0
    ) ?? 0;

  const hasData =
    log.steps > 0 ||
    log.waterMl > 0 ||
    log.sleep.durationMin > 0 ||
    nutrition.loggedMealsCount > 0 ||
    log.snacks.length > 0 ||
    log.drinks.length > 0 ||
    log.cardio.length > 0 ||
    completedSets > 0 ||
    log.work.studyMinutes > 0 ||
    log.work.collegeBlock1 ||
    log.work.collegeBlock2 ||
    log.play.poolDone ||
    log.play.meTimeDone;

  if (!hasData) {
    return {
      hasData: false,
      movePct: 0,
      fuelPct: 0,
      recoverPct: 0,
      pulseScore: 0,
      positives: [],
      watchouts: [],
      kcal: 0,
      proteinG: 0,
      completedSets: 0,
    };
  }

  const stepTarget =
    log.mode === "campus"
      ? settings.targets.campusStepsMin
      : settings.targets.breakStepsMin;

  const stepRatio = Math.min(1.2, log.steps / Math.max(1000, stepTarget));
  const moveBonus =
    (completedSets >= 6 ? 0.25 : 0) +
    (log.postLunchSunWalk ? 0.1 : 0) +
    (log.postDinnerWalk ? 0.1 : 0) +
    (log.cardio.length > 0 ? 0.15 : 0);
  const movePct = Math.min(100, Math.round((stepRatio * 0.8 + moveBonus) * 100));

  const waterRatio = Math.min(1.1, log.waterMl / Math.max(1000, settings.targets.waterMl));
  const proteinRatio =
    nutrition.estProteinG > 0
      ? Math.min(1.15, nutrition.estProteinG / Math.max(40, settings.targets.proteinMinG))
      : 0;
  const fuelPct = Math.min(
    100,
    Math.round((waterRatio * 0.45 + proteinRatio * 0.35 + (messScore / 100) * 0.2) * 100)
  );

  const sleepTargetMin = settings.targets.sleepMinHrs * 60;
  const sleepRatio =
    log.sleep.durationMin > 0
      ? Math.min(1.1, log.sleep.durationMin / Math.max(360, sleepTargetMin))
      : 0;
  const windDownBonus =
    (log.sleep.screenDimmed ? 0.1 : 0) +
    (log.sleep.noLateSnack ? 0.1 : 0) +
    (log.play.meTimeDone ? 0.15 : 0);
  const recoverPct = Math.min(100, Math.round((sleepRatio * 0.75 + windDownBonus) * 100));

  const pulseScore = Math.round(movePct * 0.35 + fuelPct * 0.35 + recoverPct * 0.3);

  const positives: string[] = [];
  const watchouts: string[] = [];

  // --- POSITIVES (Google Fit Wins) ---
  if (log.steps >= stepTarget) {
    positives.push(
      `Hit ${log.mode === "campus" ? "Campus" : "Break"} step target (${log.steps.toLocaleString()} / ${stepTarget.toLocaleString()} steps)`
    );
  }
  if (completedSets > 0) {
    positives.push(
      `Completed ${completedSets} strength/mobility sets (${workout?.templateType.replace("_", " ")})`
    );
  }
  if (log.postLunchSunWalk || log.postDinnerWalk) {
    const walks = [
      log.postLunchSunWalk ? "Post-Lunch Sun Walk" : "",
      log.postDinnerWalk ? "Post-Dinner Walk" : "",
    ]
      .filter(Boolean)
      .join(" + ");
    positives.push(`Glucose & recovery walks done (${walks})`);
  }
  if (log.cardio.length > 0) {
    const totalCardioMin = log.cardio.reduce((s, c) => s + c.minutes, 0);
    positives.push(`Logged ${totalCardioMin} min dedicated cardio (${log.cardio.length} session${log.cardio.length > 1 ? "s" : ""})`);
  }
  if (log.waterMl >= settings.targets.waterMinMl) {
    positives.push(`Hydration in target zone (${log.waterMl.toLocaleString()} ml)`);
  }
  if (nutrition.estProteinG >= settings.targets.proteinMinG) {
    positives.push(
      `Protein target reached (~${Math.round(nutrition.estProteinG)} g vs ${settings.targets.proteinMinG}–${settings.targets.proteinMaxG} g goal)`
    );
  }
  if (nutrition.loggedMealsCount > 0 && messScore >= 65) {
    positives.push(`Strong mess discipline (${messScore}% smart edits — salad/oil/sweet control)`);
  }
  const cleanSnacks = log.snacks.filter((s) => s.isCleanSwap);
  if (cleanSnacks.length > 0) {
    positives.push(`Chose ${cleanSnacks.length} clean room-fuel snack${cleanSnacks.length > 1 ? "s" : ""} (${cleanSnacks.map((s) => s.label).slice(0, 2).join(", ")})`);
  }
  if (log.sleep.durationMin >= sleepTargetMin) {
    positives.push(
      `Restorative sleep logged (${formatSleepDuration(log.sleep.durationMin)}${log.sleep.quality ? ` · ${log.sleep.quality}/5 quality` : ""})`
    );
  }
  if (log.sleep.screenDimmed && log.sleep.noLateSnack) {
    positives.push("Honored 22:45 screen dim & zero late-night snacking");
  }
  if (log.work.studyMinutes > 0 && log.work.studyMinutes <= settings.schedule.lightStudyCapMin + 5) {
    positives.push(`Focused study sprint (${log.work.studyMinutes}m${log.work.studyNote ? `: ${log.work.studyNote}` : ""})`);
  }
  if (log.play.meTimeDone) {
    positives.push(`Protected Me Time honored (${log.play.meTimeMinutes}m${log.play.meTimeTags.length ? ` · ${log.play.meTimeTags.join(", ")}` : ""})`);
  }

  // --- WATCHOUTS / NEGATIVES (Objective Google Fit-style Friction Signals) ---
  if (log.steps > 0 && log.steps < stepTarget * 0.75) {
    watchouts.push(
      `Movement below ${log.mode} floor (${log.steps.toLocaleString()} vs ${stepTarget.toLocaleString()} target)`
    );
  }
  if (log.sleep.durationMin > 0 && log.sleep.durationMin < 420) {
    watchouts.push(
      `Short sleep (${formatSleepDuration(log.sleep.durationMin)} < 7h) — watch afternoon energy & evening snack cravings`
    );
  }
  if (log.waterMl > 0 && log.waterMl < 2200) {
    watchouts.push(`Low hydration (${log.waterMl.toLocaleString()} ml vs ${settings.targets.waterMl.toLocaleString()} ml target)`);
  }
  if (log.urineColor === "dark") {
    watchouts.push("Dark urine hydration check logged — prioritize +500–1,000 ml water");
  }
  if (nutrition.loggedMealsCount >= 2 && nutrition.estProteinG < settings.targets.proteinMinG * 0.8) {
    watchouts.push(
      `Protein under target (~${Math.round(nutrition.estProteinG)} g vs ${settings.targets.proteinMinG} g floor) — consider dal/chana/sattu/whey boost`
    );
  }
  if (nutrition.estKcal > settings.targets.kcalMax + 300) {
    watchouts.push(
      `Energy intake above steady guide (~${Math.round(nutrition.estKcal)} kcal vs ~${settings.targets.kcalMax} kcal guide)`
    );
  }
  const lateDrinks = log.drinks.filter((d) => d.afterCutoff);
  if (lateDrinks.length > 0) {
    watchouts.push(
      `Caffeine logged after 16:30 cutoff (${lateDrinks.map((d) => `${d.type} @ ${d.time}`).join(", ")})`
    );
  }
  const ironConflictDrinks = log.drinks.filter((d) => !d.mealGapOk);
  if (ironConflictDrinks.length > 0) {
    watchouts.push(
      `Chai/coffee within 60 min of meal (${ironConflictDrinks.map((d) => d.time).join(", ")}) — reduces plant-iron absorption`
    );
  }
  const sugaryDrinks = log.drinks.filter((d) => d.sugar === "full");
  if (sugaryDrinks.length > 0) {
    watchouts.push(`${sugaryDrinks.length} full-sugar chai/coffee cup${sugaryDrinks.length > 1 ? "s" : ""} logged`);
  }
  if (log.play.poolDone && log.play.poolDrinkClean === false) {
    watchouts.push("Sugary drink or fried snack logged during evening pool hangout");
  }
  if (log.work.studyMinutes > settings.schedule.lightStudyCapMin + 10) {
    watchouts.push(
      `Evening study exceeded ${settings.schedule.lightStudyCapMin}m cap (${log.work.studyMinutes}m) — protect 21:15 wind-down`
    );
  }
  if ((log.work.collegeBlock1 || log.work.collegeBlock2) && log.work.standBreaks < 3) {
    watchouts.push(`Only ${log.work.standBreaks}/6 hourly stand/stretch breaks logged during college blocks`);
  }

  return {
    hasData: true,
    movePct,
    fuelPct,
    recoverPct,
    pulseScore,
    positives,
    watchouts,
    kcal: Math.round(nutrition.estKcal),
    proteinG: Math.round(nutrition.estProteinG),
    completedSets,
  };
}

function ConcentricFitRings({
  movePct,
  fuelPct,
  recoverPct,
  size = 38,
  active = false,
}: {
  movePct: number;
  fuelPct: number;
  recoverPct: number;
  size?: number;
  active?: boolean;
}) {
  const c = size / 2;
  const rings = [
    { r: c - 3, pct: movePct, color: "var(--accent-sage)" },
    { r: c - 7.5, pct: fuelPct, color: "var(--accent-cobalt)" },
    { r: c - 12, pct: recoverPct, color: "var(--accent-terracotta)" },
  ];
  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0">
      {rings.map((rg, idx) => {
        if (rg.r <= 2) return null;
        const circ = 2 * Math.PI * rg.r;
        const clamped = Math.max(0, Math.min(100, rg.pct));
        return (
          <g key={idx}>
            <circle
              cx={c}
              cy={c}
              r={rg.r}
              fill="none"
              stroke={active ? "rgba(255,255,255,0.2)" : "var(--border-hairline)"}
              strokeWidth="3"
            />
            {clamped > 0 && (
              <circle
                cx={c}
                cy={c}
                r={rg.r}
                fill="none"
                stroke={rg.color}
                strokeWidth="3"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - clamped / 100)}
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export default function CalendarJournalTab({
  selectedDate,
  onSelectDate,
  logs,
  workouts,
  biometrics,
  settings,
  onNavigateTab,
}: CalendarJournalTabProps) {
  const [cursorYm, setCursorYm] = useState<{ year: number; month: number }>(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    return { year: y || 2027, month: (m || 1) - 1 };
  });
  const [digestOpen, setDigestOpen] = useState<boolean>(false);
  const [digestCopied, setDigestCopied] = useState<boolean>(false);

  const logMap = useMemo(() => new Map(logs.map((l) => [l.date, l])), [logs]);
  const workoutMap = useMemo(() => new Map(workouts.map((w) => [w.date, w])), [workouts]);
  const bioMap = useMemo(() => new Map(biometrics.map((b) => [b.date, b])), [biometrics]);

  // Build Monday-first calendar cells for active month
  const monthDays = useMemo(() => {
    const { year, month } = cursorYm;
    const firstDay = new Date(year, month, 1);
    const totalDays = new Date(year, month + 1, 0).getDate();
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const leadingBlanks = (firstDay.getDay() + 6) % 7;

    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [cursorYm]);

  // Evaluate every day of active month
  const monthStats = useMemo(() => {
    let loggedDays = 0;
    let moveGoalDays = 0;
    let fuelGoalDays = 0;
    let recoverGoalDays = 0;
    let totalSteps = 0;
    let stepDays = 0;
    let totalSleepMin = 0;
    let sleepDays = 0;
    let totalPositives = 0;
    let totalWatchouts = 0;

    const dayEvals = new Map<string, DayEvaluation>();
    for (const cell of monthDays) {
      if (!cell.iso) continue;
      const ev = evaluateDay(logMap.get(cell.iso), workoutMap.get(cell.iso), settings);
      dayEvals.set(cell.iso, ev);
      if (ev.hasData) {
        loggedDays += 1;
        if (ev.movePct >= 80) moveGoalDays += 1;
        if (ev.fuelPct >= 80) fuelGoalDays += 1;
        if (ev.recoverPct >= 80) recoverGoalDays += 1;
        totalPositives += ev.positives.length;
        totalWatchouts += ev.watchouts.length;
        const l = logMap.get(cell.iso);
        if (l && l.steps > 0) {
          totalSteps += l.steps;
          stepDays += 1;
        }
        if (l && l.sleep.durationMin > 0) {
          totalSleepMin += l.sleep.durationMin;
          sleepDays += 1;
        }
      }
    }

    return {
      dayEvals,
      loggedDays,
      moveGoalDays,
      fuelGoalDays,
      recoverGoalDays,
      avgSteps: stepDays > 0 ? Math.round(totalSteps / stepDays) : 0,
      avgSleepMin: sleepDays > 0 ? Math.round(totalSleepMin / sleepDays) : 0,
      totalPositives,
      totalWatchouts,
    };
  }, [monthDays, logMap, workoutMap, settings]);

  const activeLog = logMap.get(selectedDate);
  const activeWorkout = workoutMap.get(selectedDate);
  const activeBio = bioMap.get(selectedDate);
  const activeEval = useMemo(
    () =>
      monthStats.dayEvals.get(selectedDate) ??
      evaluateDay(activeLog, activeWorkout, settings),
    [monthStats.dayEvals, selectedDate, activeLog, activeWorkout, settings]
  );

  // Build chronological all-day event timeline for the selected day
  const timelineEvents = useMemo(() => {
    if (!activeLog) return [];
    const items: Array<{
      time: string;
      category: "sleep" | "water" | "meal" | "snack" | "drink" | "move" | "work" | "play" | "bio";
      title: string;
      detail: string;
      tone: "positive" | "neutral" | "watchout";
    }> = [];

    if (activeLog.sleep.durationMin > 0) {
      items.push({
        time: activeLog.sleep.wakeTime || "07:30",
        category: "sleep",
        title: `Sleep & Wake (${activeLog.sleep.bedtime} → ${activeLog.sleep.wakeTime})`,
        detail: `${formatSleepDuration(activeLog.sleep.durationMin)}${
          activeLog.sleep.quality ? ` · Quality ${activeLog.sleep.quality}/5` : ""
        }${activeLog.sleep.screenDimmed ? " · 22:45 Dimmed ✓" : ""}${
          activeLog.sleep.noLateSnack ? " · No late snack ✓" : ""
        }${activeLog.sleep.morningWaterStretch ? " · Morning 500ml + Stretch ✓" : ""}`,
        tone: activeLog.sleep.durationMin >= 450 ? "positive" : "watchout",
      });
    }

    if (activeBio && (activeBio.weightKg != null || activeBio.waistCm != null)) {
      items.push({
        time: "07:45",
        category: "bio",
        title: "Body Check-In Logged",
        detail: [
          activeBio.weightKg != null ? `Weight: ${activeBio.weightKg} kg` : "",
          activeBio.waistCm != null ? `Waist: ${activeBio.waistCm} cm` : "",
          activeBio.notes || "",
        ]
          .filter(Boolean)
          .join(" · "),
        tone: "positive",
      });
    }

    const mealDefaultTimes = { breakfast: "08:30", lunch: "13:15", dinner: "20:00" } as const;
    (["breakfast", "lunch", "dinner"] as const).forEach((slot) => {
      const m = activeLog.meals[slot];
      if (!m.logged && m.estKcal === 0 && m.rotis === 0 && m.riceKatori === 0) return;
      const edits = [
        m.isSickDiet ? "Sick Diet" : "",
        m.saladFirst ? "Salad first" : "",
        m.bottomScooped ? "Bottom-scooped oil" : "",
        m.skippedFried ? "Skipped fried" : "",
        m.skippedPicklePapad ? "Skipped pickle/papad" : "",
        m.skippedSweet ? "Skipped sweet" : "",
      ].filter(Boolean);
      const portions = [
        m.rotis > 0 ? `${m.rotis} roti` : "",
        m.riceKatori > 0 ? `${m.riceKatori} rice` : "",
        m.dalKatori > 0 ? `${m.dalKatori} dal` : "",
        m.sabziKatori > 0 ? `${m.sabziKatori} sabzi` : "",
      ].filter(Boolean);

      items.push({
        time: m.loggedTime || mealDefaultTimes[slot],
        category: "meal",
        title: `${slot.charAt(0).toUpperCase() + slot.slice(1)} (~${Math.round(
          m.manualKcal ?? m.estKcal
        )} kcal · ~${Math.round(m.manualProteinG ?? m.estProteinG)}g P)`,
        detail: [
          m.items.length ? m.items.join(", ") : "",
          portions.join(", "),
          edits.length ? `Edits: ${edits.join(" · ")}` : "",
        ]
          .filter(Boolean)
          .join(" — "),
        tone: edits.length >= 2 ? "positive" : "neutral",
      });
    });

    if (activeLog.work.collegeBlock1) {
      items.push({
        time: "10:00",
        category: "work",
        title: `Morning Block (10:00–13:00): ${activeLog.work.block1Focus}`,
        detail: `Stand/stretch breaks today: ${activeLog.work.standBreaks}/6`,
        tone: "positive",
      });
    }

    if (activeLog.postLunchSunWalk) {
      items.push({
        time: "13:35",
        category: "move",
        title: "10–15 min Post-Lunch Sun Walk",
        detail: "Vitamin D + post-meal glucose regulation ✓",
        tone: "positive",
      });
    }

    if (activeLog.work.collegeBlock2) {
      items.push({
        time: "14:00",
        category: "work",
        title: `Afternoon Block (14:00–17:00): ${activeLog.work.block2Focus}`,
        detail: "Completed focused afternoon block",
        tone: "positive",
      });
    }

    activeLog.snacks.forEach((sn) => {
      items.push({
        time: sn.time || "17:00",
        category: "snack",
        title: `Snack / Fuel: ${sn.label}`,
        detail: `~${sn.estKcal} kcal · ~${sn.estProteinG}g P · ${
          sn.isCleanSwap ? "Clean fuel swap ✓" : "Custom / Mess snack"
        }`,
        tone: sn.isCleanSwap ? "positive" : "neutral",
      });
    });

    activeLog.drinks.forEach((dr) => {
      items.push({
        time: dr.time || "17:10",
        category: "drink",
        title: `${dr.type === "chai" ? "Chai" : "Coffee"} (${dr.sugar} sugar)`,
        detail: [
          dr.mealGapOk ? "60m iron gap OK ✓" : "Within 60m of meal (iron spacing warning)",
          dr.afterCutoff ? "Logged after 16:30 sleep cutoff" : "Before 16:30 cutoff ✓",
        ].join(" · "),
        tone: !dr.mealGapOk || dr.afterCutoff || dr.sugar === "full" ? "watchout" : "positive",
      });
    });

    if (activeLog.play.poolDone) {
      items.push({
        time: "17:20",
        category: "play",
        title: `Evening Pool Hangout (${activeLog.play.poolMinutes} min)`,
        detail: `${
          activeLog.play.poolDrinkClean === false
            ? "Sugary drink / snack"
            : "Water / unsweetened clean hangout ✓"
        }${activeLog.play.mood ? ` · Mood ${activeLog.play.mood}/5` : ""}`,
        tone: activeLog.play.poolDrinkClean === false ? "watchout" : "positive",
      });
    }

    if (activeWorkout) {
      const doneEx = activeWorkout.exercises
        .map((ex) => {
          const done = ex.sets.filter((s) => s.completed);
          if (!done.length) return null;
          const top = done[0];
          return `${ex.name} (${done.length}×${top.reps}${top.load ? ` @ ${top.load} ${top.unit}` : ""})`;
        })
        .filter(Boolean);
      if (doneEx.length > 0 || activeWorkout.stretch10MinDone) {
        items.push({
          time: "18:10",
          category: "move",
          title: `Workout (${activeWorkout.templateType.replace("_", " ")})`,
          detail: [
            doneEx.join(" · "),
            activeWorkout.stretch10MinDone ? "10-min mobility stretch ✓" : "",
            activeWorkout.notes || "",
          ]
            .filter(Boolean)
            .join(" — "),
          tone: "positive",
        });
      }
    }

    activeLog.cardio.forEach((cd) => {
      items.push({
        time: "18:30",
        category: "move",
        title: `Cardio: ${cd.type.replace(/_/g, " ")} (${cd.minutes} min)`,
        detail: `${cd.distanceKm} km · ${cd.pace} pace · ~${cd.estKcal} kcal burned`,
        tone: "positive",
      });
    });

    if (activeLog.steps > 0) {
      const floor =
        activeLog.mode === "campus"
          ? settings.targets.campusStepsMin
          : settings.targets.breakStepsMin;
      items.push({
        time: "19:30",
        category: "move",
        title: `Daily Steps Total: ${activeLog.steps.toLocaleString()} steps`,
        detail: `${activeLog.mode === "campus" ? "Campus" : "Break"} target floor: ${floor.toLocaleString()} steps`,
        tone: activeLog.steps >= floor ? "positive" : "neutral",
      });
    }

    if (activeLog.waterMl > 0) {
      items.push({
        time: "19:45",
        category: "water",
        title: `Hydration Total: ${activeLog.waterMl.toLocaleString()} ml`,
        detail: `Target: ${settings.targets.waterMl.toLocaleString()} ml (${activeLog.waterHistory.length} water logs)${
          activeLog.urineColor ? ` · Urine check: ${activeLog.urineColor}` : ""
        }`,
        tone:
          activeLog.waterMl >= settings.targets.waterMinMl
            ? "positive"
            : activeLog.waterMl < 2200
            ? "watchout"
            : "neutral",
      });
    }

    if (activeLog.postDinnerWalk) {
      items.push({
        time: "20:25",
        category: "move",
        title: "10–15 min Post-Dinner Walk",
        detail: "Digestion & overnight glucose curve support ✓",
        tone: "positive",
      });
    }

    if (activeLog.work.studyMinutes > 0) {
      items.push({
        time: "20:15",
        category: "work",
        title: `Study / FirstPrinciples Sprint (${activeLog.work.studyMinutes} min)`,
        detail: activeLog.work.studyNote || "Evening study block",
        tone:
          activeLog.work.studyMinutes > settings.schedule.lightStudyCapMin + 10
            ? "watchout"
            : "positive",
      });
    }

    if (activeLog.play.meTimeDone) {
      items.push({
        time: "21:15",
        category: "play",
        title: `Protected Me Time (${activeLog.play.meTimeMinutes} min)`,
        detail: activeLog.play.meTimeTags.length
          ? `Activities: ${activeLog.play.meTimeTags.join(", ")}`
          : "Uninterrupted evening recovery",
        tone: "positive",
      });
    }

    return items.sort((a, b) => a.time.localeCompare(b.time));
  }, [activeLog, activeWorkout, activeBio, settings]);

  const shiftMonth = (delta: number) => {
    setCursorYm((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const todayIso = getTodayIso();

  // Compute 7-day rolling Weekly Progress Digest ending on selectedDate
  const weeklyDigest = useMemo(() => {
    const dates: string[] = [];
    for (let i = 6; i >= 0; i--) {
      dates.push(shiftIsoDate(selectedDate, -i));
    }
    let activeCount = 0;
    let sumMove = 0;
    let sumFuel = 0;
    let sumRec = 0;
    let sumPulse = 0;
    let sumSteps = 0;
    let stepDays = 0;
    let sumSleep = 0;
    let sleepDays = 0;
    let sumWater = 0;
    let sumProtein = 0;
    let sumStudyMin = 0;
    let totalWorkoutSets = 0;
    const allPos: string[] = [];
    const allNeg: string[] = [];
    const weights: Array<{ date: string; kg: number }> = [];

    for (const d of dates) {
      const l = logMap.get(d);
      const w = workoutMap.get(d);
      const b = bioMap.get(d);
      if (b?.weightKg != null) weights.push({ date: d, kg: b.weightKg });
      const ev = evaluateDay(l, w, settings);
      if (ev.hasData && l) {
        activeCount += 1;
        sumMove += ev.movePct;
        sumFuel += ev.fuelPct;
        sumRec += ev.recoverPct;
        sumPulse += ev.pulseScore;
        if (l.steps > 0) {
          sumSteps += l.steps;
          stepDays += 1;
        }
        if (l.sleep.durationMin > 0) {
          sumSleep += l.sleep.durationMin;
          sleepDays += 1;
        }
        sumWater += l.waterMl;
        sumProtein += ev.proteinG;
        sumStudyMin += l.work.studyMinutes;
        totalWorkoutSets += ev.completedSets;
        allPos.push(...ev.positives);
        allNeg.push(...ev.watchouts);
      }
    }

    const weightDelta =
      weights.length >= 2
        ? Number((weights[weights.length - 1].kg - weights[0].kg).toFixed(1))
        : null;

    return {
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      activeCount,
      avgMove: activeCount ? Math.round(sumMove / activeCount) : 0,
      avgFuel: activeCount ? Math.round(sumFuel / activeCount) : 0,
      avgRec: activeCount ? Math.round(sumRec / activeCount) : 0,
      avgPulse: activeCount ? Math.round(sumPulse / activeCount) : 0,
      avgSteps: stepDays ? Math.round(sumSteps / stepDays) : 0,
      avgSleepMin: sleepDays ? Math.round(sumSleep / sleepDays) : 0,
      avgWaterMl: activeCount ? Math.round(sumWater / activeCount) : 0,
      avgProteinG: activeCount ? Math.round(sumProtein / activeCount) : 0,
      totalStudyMin: sumStudyMin,
      totalWorkoutSets,
      latestWeightKg: weights.length ? weights[weights.length - 1].kg : null,
      weightDelta,
      topWins: allPos.slice(0, 6),
      topWatchouts: allNeg.slice(0, 6),
    };
  }, [selectedDate, logMap, workoutMap, bioMap, settings]);

  const copyWeeklyMarkdown = async () => {
    const md = [
      `# DayPulse Weekly Progress Digest (${weeklyDigest.startDate} → ${weeklyDigest.endDate})`,
      `- **Weekly Pulse Score:** ${weeklyDigest.avgPulse}/100 (Move ${weeklyDigest.avgMove}% · Fuel ${weeklyDigest.avgFuel}% · Recovery ${weeklyDigest.avgRec}%)`,
      `- **Active Days:** ${weeklyDigest.activeCount}/7`,
      `- **Avg Steps:** ${weeklyDigest.avgSteps.toLocaleString()} | **Avg Sleep:** ${weeklyDigest.avgSleepMin ? formatSleepDuration(weeklyDigest.avgSleepMin) : "—"}`,
      `- **Avg Hydration:** ${weeklyDigest.avgWaterMl.toLocaleString()} ml | **Avg Protein:** ~${weeklyDigest.avgProteinG} g`,
      `- **Study Time:** ${weeklyDigest.totalStudyMin} min | **Strength Sets:** ${weeklyDigest.totalWorkoutSets}`,
      weeklyDigest.latestWeightKg != null
        ? `- **Weight:** ${weeklyDigest.latestWeightKg} kg${weeklyDigest.weightDelta != null ? ` (${weeklyDigest.weightDelta > 0 ? "+" : ""}${weeklyDigest.weightDelta} kg)` : ""}`
        : "",
      "",
      "## Top Wins",
      ...(weeklyDigest.topWins.length ? weeklyDigest.topWins.map((w) => `- ✓ ${w}`) : ["- Log entries to surface wins"]),
      "",
      "## Watchouts & Focus Next Week",
      ...(weeklyDigest.topWatchouts.length ? weeklyDigest.topWatchouts.map((w) => `- • ${w}`) : ["- Zero friction flags this week"]),
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(md);
      setDigestCopied(true);
      setTimeout(() => setDigestCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Ring Legend + Weekly Digest PDF Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div
            className="text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
            style={{ color: "var(--accent-sage)" }}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            Google Fit-Style Activity Rings &amp; Full-Day Journal
          </div>
          <h2 className="font-serif text-xl sm:text-2xl font-semibold" style={{ color: "var(--ink-primary)" }}>
            Calendar History, Daily Wins &amp; Watchouts
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDigestOpen(true)}
            className="min-h-[38px] px-3.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-sm transition hover:opacity-90"
            style={{ backgroundColor: "var(--accent-terracotta)" }}
          >
            <FileText className="w-3.5 h-3.5" />
            Weekly Digest / Print PDF
          </button>

          {/* Concentric Ring Key */}
          <div
            className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: "var(--accent-sage)" }} />
              Outer: Move
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: "var(--accent-cobalt)" }} />
              Mid: Fuel &amp; Water
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: "var(--accent-terracotta)" }} />
              Inner: Sleep &amp; Recovery
            </span>
          </div>
        </div>
      </div>

      {/* Month Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="indie-card rounded-xl p-3.5 space-y-1">
          <div className="text-[11px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>
            Active Days ({MONTH_NAMES[cursorYm.month].slice(0, 3)})
          </div>
          <div className="text-xl font-bold font-mono" style={{ color: "var(--ink-primary)" }}>
            {monthStats.loggedDays} days
          </div>
          <div className="text-[11px]" style={{ color: "var(--accent-sage)" }}>
            Move {monthStats.moveGoalDays}d · Fuel {monthStats.fuelGoalDays}d · Sleep {monthStats.recoverGoalDays}d hit
          </div>
        </div>

        <div className="indie-card rounded-xl p-3.5 space-y-1">
          <div className="text-[11px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>
            Monthly Avg Steps
          </div>
          <div className="text-xl font-bold font-mono" style={{ color: "var(--accent-sage)" }}>
            {monthStats.avgSteps > 0 ? monthStats.avgSteps.toLocaleString() : "—"}
          </div>
          <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
            Campus target: {settings.targets.campusStepsMin.toLocaleString()}+
          </div>
        </div>

        <div className="indie-card rounded-xl p-3.5 space-y-1">
          <div className="text-[11px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>
            Monthly Avg Sleep
          </div>
          <div className="text-xl font-bold font-mono" style={{ color: "var(--accent-cobalt)" }}>
            {monthStats.avgSleepMin > 0 ? formatSleepDuration(monthStats.avgSleepMin) : "—"}
          </div>
          <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
            Target band: {settings.targets.sleepMinHrs}–{settings.targets.sleepMaxHrs}h
          </div>
        </div>

        <div className="indie-card rounded-xl p-3.5 space-y-1">
          <div className="text-[11px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>
            Positives vs Watchouts
          </div>
          <div className="text-xl font-bold font-mono flex items-center gap-2">
            <span style={{ color: "var(--accent-sage)" }}>+{monthStats.totalPositives}</span>
            <span className="text-xs" style={{ color: "var(--ink-muted)" }}>/</span>
            <span style={{ color: "var(--accent-ochre)" }}>−{monthStats.totalWatchouts}</span>
          </div>
          <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
            Tap any date below to inspect
          </div>
        </div>
      </div>

      {/* Main Split Grid: Left = Monthly Ring Calendar, Right = Selected Day Full Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Monthly Calendar Matrix */}
        <div className="lg:col-span-6 indie-card-elevated rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-9 h-9 rounded-lg border flex items-center justify-center transition hover:opacity-80"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="font-serif text-lg font-semibold" style={{ color: "var(--ink-primary)" }}>
                {MONTH_NAMES[cursorYm.month]} {cursorYm.year}
              </div>
              <button
                type="button"
                onClick={() => {
                  const [y, m] = todayIso.split("-").map(Number);
                  setCursorYm({ year: y, month: m - 1 });
                  onSelectDate(todayIso);
                }}
                className="text-[11px] font-semibold underline underline-offset-2"
                style={{ color: "var(--accent-terracotta)" }}
              >
                Jump to Today
              </button>
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-9 h-9 rounded-lg border flex items-center justify-center transition hover:opacity-80"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono font-semibold uppercase" style={{ color: "var(--ink-muted)" }}>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthDays.map((cell, idx) => {
              if (!cell.iso || cell.dayNum === null) {
                return <div key={`blank-${idx}`} className="aspect-square" />;
              }
              const ev = monthStats.dayEvals.get(cell.iso);
              const bio = bioMap.get(cell.iso);
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayIso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => onSelectDate(cell.iso!)}
                  className="rounded-xl border p-1.5 flex flex-col items-center justify-between min-h-[72px] sm:min-h-[82px] transition relative"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--accent-terracotta-soft)"
                      : ev?.hasData
                      ? "var(--bg-surface-alt)"
                      : "var(--bg-surface)",
                    borderColor: isSelected
                      ? "var(--accent-terracotta)"
                      : isToday
                      ? "var(--accent-sage)"
                      : "var(--border-hairline)",
                  }}
                >
                  <div className="w-full flex items-center justify-between px-0.5">
                    <span
                      className="text-[11px] font-mono font-bold"
                      style={{
                        color: isSelected
                          ? "var(--accent-terracotta)"
                          : isToday
                          ? "var(--accent-sage)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {cell.dayNum}
                    </span>
                    {ev?.hasData && (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            ev.positives.length >= ev.watchouts.length
                              ? "var(--accent-sage)"
                              : "var(--accent-ochre)",
                        }}
                      />
                    )}
                  </div>

                  <ConcentricFitRings
                    movePct={ev?.movePct ?? 0}
                    fuelPct={ev?.fuelPct ?? 0}
                    recoverPct={ev?.recoverPct ?? 0}
                    size={34}
                    active={isSelected}
                  />

                  <div className="text-[9px] font-mono truncate max-w-full" style={{ color: "var(--ink-muted)" }}>
                    {bio?.weightKg
                      ? `${bio.weightKg}kg`
                      : ev?.hasData
                      ? `${ev.pulseScore}%`
                      : "—"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Deep Inspector: Rings + Positives & Negatives + Chronological Journal */}
        <div className="lg:col-span-6 space-y-4">
          <div className="indie-card-elevated rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ConcentricFitRings
                  movePct={activeEval.movePct}
                  fuelPct={activeEval.fuelPct}
                  recoverPct={activeEval.recoverPct}
                  size={52}
                />
                <div>
                  <div className="font-serif text-lg font-semibold" style={{ color: "var(--ink-primary)" }}>
                    {formatFriendlyDate(selectedDate)}
                  </div>
                  <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                    {activeEval.hasData
                      ? `Daily Pulse ${activeEval.pulseScore}/100 · Move ${activeEval.movePct}% · Fuel ${activeEval.fuelPct}% · Recovery ${activeEval.recoverPct}%`
                      : "No entries logged for this date yet"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateTab("today")}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-white"
                  style={{ backgroundColor: "var(--accent-terracotta)" }}
                >
                  Log / Edit Day →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab("fuel")}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  Fuel
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab("move")}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  Move
                </button>
              </div>
            </div>

            {/* Quick Metric Strip for Selected Day */}
            {activeLog && activeEval.hasData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div className="rounded-lg p-2.5 border text-xs" style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}>
                  <div className="text-[10px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>Steps</div>
                  <div className="font-mono font-bold text-sm">{activeLog.steps.toLocaleString()}</div>
                </div>
                <div className="rounded-lg p-2.5 border text-xs" style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}>
                  <div className="text-[10px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>Water</div>
                  <div className="font-mono font-bold text-sm">{activeLog.waterMl.toLocaleString()} ml</div>
                </div>
                <div className="rounded-lg p-2.5 border text-xs" style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}>
                  <div className="text-[10px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>Fuel Est.</div>
                  <div className="font-mono font-bold text-sm">~{activeEval.kcal} kcal · {activeEval.proteinG}g P</div>
                </div>
                <div className="rounded-lg p-2.5 border text-xs" style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}>
                  <div className="text-[10px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>Sleep</div>
                  <div className="font-mono font-bold text-sm">
                    {activeLog.sleep.durationMin > 0 ? formatSleepDuration(activeLog.sleep.durationMin) : "—"}
                  </div>
                </div>
              </div>
            )}

            {/* Google Fit-Style Positives & Watchouts */}
            {activeEval.hasData ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div
                  className="rounded-xl border p-3.5 space-y-2"
                  style={{
                    backgroundColor: "var(--accent-sage-soft)",
                    borderColor: "var(--accent-sage)",
                  }}
                >
                  <div
                    className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5"
                    style={{ color: "var(--accent-sage)" }}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Positives &amp; Wins ({activeEval.positives.length})
                  </div>
                  {activeEval.positives.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                      Log meals, walks, water, or sleep to surface today&apos;s wins.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs" style={{ color: "var(--ink-primary)" }}>
                      {activeEval.positives.map((p, i) => (
                        <li key={i} className="flex items-start gap-1.5 leading-snug">
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0 mt-0.5"
                            style={{ color: "var(--accent-sage)" }}
                          />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div
                  className="rounded-xl border p-3.5 space-y-2"
                  style={{
                    backgroundColor: "var(--accent-ochre-soft)",
                    borderColor: "var(--accent-ochre)",
                  }}
                >
                  <div
                    className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5"
                    style={{ color: "var(--accent-ochre)" }}
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    Watchouts &amp; Gaps ({activeEval.watchouts.length})
                  </div>
                  {activeEval.watchouts.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                      Zero friction flags detected on logged entries for this day.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs" style={{ color: "var(--ink-primary)" }}>
                      {activeEval.watchouts.map((w, i) => (
                        <li key={i} className="flex items-start gap-1.5 leading-snug">
                          <span className="font-mono font-bold shrink-0" style={{ color: "var(--accent-ochre)" }}>
                            •
                          </span>
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div
                className="rounded-xl border p-4 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-muted)",
                }}
              >
                Tap <strong>Log / Edit Day →</strong> above to record sleep, meals, water, workouts, or study for {formatFriendlyDate(selectedDate)}.
              </div>
            )}
          </div>

          {/* Complete Chronological All-Day Log */}
          <div className="indie-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--ink-muted)" }}>
                <Clock className="w-3.5 h-3.5" />
                Complete Chronological Day Log ({timelineEvents.length} entries)
              </div>
            </div>

            {timelineEvents.length === 0 ? (
              <p className="text-xs py-3" style={{ color: "var(--ink-muted)" }}>
                Every meal, snack, chai cup, water bottle, walk, workout set, study block, and sleep entry you log appears here in full chronological detail.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {timelineEvents.map((ev, idx) => {
                  const Icon =
                    ev.category === "sleep"
                      ? Moon
                      : ev.category === "water"
                      ? Droplets
                      : ev.category === "meal" || ev.category === "snack"
                      ? Utensils
                      : ev.category === "drink"
                      ? Coffee
                      : ev.category === "move"
                      ? Dumbbell
                      : ev.category === "work"
                      ? BookOpen
                      : ev.category === "bio"
                      ? Scale
                      : Gamepad2;

                  const accent =
                    ev.tone === "positive"
                      ? "var(--accent-sage)"
                      : ev.tone === "watchout"
                      ? "var(--accent-ochre)"
                      : "var(--accent-cobalt)";

                  return (
                    <div
                      key={idx}
                      className="rounded-xl border p-3 flex items-start gap-3"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
                        <span className="font-mono text-[11px] font-bold" style={{ color: accent }}>
                          {ev.time}
                        </span>
                        <Icon className="w-3.5 h-3.5" style={{ color: accent }} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {ev.title}
                        </div>
                        {ev.detail && (
                          <div className="text-[11px] leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                            {ev.detail}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printable / Shareable 7-Day Weekly Digest Scorecard Modal */}
      {digestOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm print:bg-white print:p-0 print:static"
            onClick={() => setDigestOpen(false)}
          >
            <div
              className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border p-6 space-y-5 shadow-2xl print:max-h-none print:border-none print:shadow-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-strong)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ConcentricFitRings
                    movePct={weeklyDigest.avgMove}
                    fuelPct={weeklyDigest.avgFuel}
                    recoverPct={weeklyDigest.avgRec}
                    size={58}
                  />
                  <div>
                    <div className="text-[11px] font-mono uppercase font-bold" style={{ color: "var(--accent-terracotta)" }}>
                      7-Day Progress Digest Scorecard
                    </div>
                    <h3 className="font-serif text-xl font-semibold" style={{ color: "var(--ink-primary)" }}>
                      {formatFriendlyDate(weeklyDigest.startDate)} → {formatFriendlyDate(weeklyDigest.endDate)}
                    </h3>
                    <div className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                      Weekly Pulse: {weeklyDigest.avgPulse}/100 · {weeklyDigest.activeCount}/7 Active Days
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={copyWeeklyMarkdown}
                    className="px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {digestCopied ? "Copied ✓" : "Copy Summary"}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1"
                    style={{ backgroundColor: "var(--accent-terracotta)" }}
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setDigestOpen(false)}
                    className="p-1.5 rounded-lg border"
                    style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
                    aria-label="Close digest"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: "Avg Steps", val: weeklyDigest.avgSteps ? weeklyDigest.avgSteps.toLocaleString() : "—", sub: `Move Ring ${weeklyDigest.avgMove}%`, col: "var(--accent-sage)" },
                  { label: "Avg Sleep", val: weeklyDigest.avgSleepMin ? formatSleepDuration(weeklyDigest.avgSleepMin) : "—", sub: `Recovery Ring ${weeklyDigest.avgRec}%`, col: "var(--accent-cobalt)" },
                  { label: "Avg Hydration", val: `${weeklyDigest.avgWaterMl.toLocaleString()} ml`, sub: `Fuel Ring ${weeklyDigest.avgFuel}%`, col: "var(--accent-cerulean)" },
                  { label: "Avg Protein", val: `~${weeklyDigest.avgProteinG} g/d`, sub: `Goal ${settings.targets.proteinMinG}–${settings.targets.proteinMaxG}g`, col: "var(--accent-terracotta)" },
                  { label: "Study & Workouts", val: `${weeklyDigest.totalStudyMin}m · ${weeklyDigest.totalWorkoutSets} sets`, sub: "7-day cumulative", col: "var(--accent-plum)" },
                  {
                    label: "Body Check-In",
                    val: weeklyDigest.latestWeightKg != null ? `${weeklyDigest.latestWeightKg} kg` : "—",
                    sub: weeklyDigest.weightDelta != null ? `7d delta: ${weeklyDigest.weightDelta > 0 ? "+" : ""}${weeklyDigest.weightDelta} kg` : `Goal: ${settings.weightMilestoneKg} kg`,
                    col: "var(--accent-ochre)",
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border p-3 space-y-0.5"
                    style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
                  >
                    <div className="text-[10px] font-mono uppercase" style={{ color: "var(--ink-muted)" }}>{kpi.label}</div>
                    <div className="font-mono font-bold text-base" style={{ color: kpi.col }}>{kpi.val}</div>
                    <div className="text-[10px]" style={{ color: "var(--ink-muted)" }}>{kpi.sub}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border p-3.5 space-y-2" style={{ backgroundColor: "var(--accent-sage-soft)", borderColor: "var(--accent-sage)" }}>
                  <div className="text-xs font-bold uppercase" style={{ color: "var(--accent-sage)" }}>
                    Top Weekly Wins ({weeklyDigest.topWins.length})
                  </div>
                  <ul className="space-y-1 text-xs" style={{ color: "var(--ink-primary)" }}>
                    {weeklyDigest.topWins.length ? (
                      weeklyDigest.topWins.map((w, i) => <li key={i}>✓ {w}</li>)
                    ) : (
                      <li style={{ color: "var(--ink-muted)" }}>Log daily entries to populate your weekly wins.</li>
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border p-3.5 space-y-2" style={{ backgroundColor: "var(--accent-ochre-soft)", borderColor: "var(--accent-ochre)" }}>
                  <div className="text-xs font-bold uppercase" style={{ color: "var(--accent-ochre)" }}>
                    Watchouts &amp; Next-Week Focus ({weeklyDigest.topWatchouts.length})
                  </div>
                  <ul className="space-y-1 text-xs" style={{ color: "var(--ink-primary)" }}>
                    {weeklyDigest.topWatchouts.length ? (
                      weeklyDigest.topWatchouts.map((w, i) => <li key={i}>• {w}</li>)
                    ) : (
                      <li style={{ color: "var(--ink-muted)" }}>Zero watchout flags recorded over this 7-day window.</li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

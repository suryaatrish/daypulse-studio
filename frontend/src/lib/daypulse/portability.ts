import { db, getOrInitSettings, patchDailyLog, type DayPulseDB } from "./db";
import {
  createDefaultSettings,
  createEmptyDailyLog,
  createWorkoutSession,
} from "./defaults";
import { getTodayIso, getWeekdayKey, shiftIsoDate } from "./date";
import { computeMessDisciplineScore, estimateCardioKcal, estimateMealMacros, getDailyNutritionTotals } from "./nutrition";
import { computeSleepDurationMin } from "./sleep";
import type {
  BiometricEntry,
  DailyLog,
  DayPulseBackupPayload,
  WorkoutSession,
} from "./types";

export async function exportBackupJson(database: DayPulseDB = db): Promise<string> {
  const settings = await getOrInitSettings(database);
  const [dailyLogs, workoutSessions, biometrics] = await Promise.all([
    database.dailyLogs.toArray(),
    database.workoutSessions.toArray(),
    database.biometrics.toArray(),
  ]);

  const payload: DayPulseBackupPayload = {
    version: 1,
    app: "DayPulse",
    exportedAt: new Date().toISOString(),
    settings,
    dailyLogs,
    workoutSessions,
    biometrics,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(
  jsonText: string,
  database: DayPulseDB = db
): Promise<{ logs: number; workouts: number; biometrics: number }> {
  let parsed: Partial<DayPulseBackupPayload>;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Invalid JSON file.");
  }

  if (
    parsed.app !== "DayPulse" ||
    parsed.version !== 1 ||
    !parsed.settings ||
    !Array.isArray(parsed.dailyLogs) ||
    !Array.isArray(parsed.workoutSessions) ||
    !Array.isArray(parsed.biometrics)
  ) {
    throw new Error("Unrecognized DayPulse backup format.");
  }

  await database.transaction(
    "rw",
    database.settings,
    database.dailyLogs,
    database.workoutSessions,
    database.biometrics,
    async () => {
      await database.settings.put({ ...parsed.settings!, key: "profile" });
      if (parsed.dailyLogs!.length) await database.dailyLogs.bulkPut(parsed.dailyLogs!);
      if (parsed.workoutSessions!.length) {
        await database.workoutSessions.bulkPut(parsed.workoutSessions!);
      }
      if (parsed.biometrics!.length) await database.biometrics.bulkPut(parsed.biometrics!);
    }
  );

  return {
    logs: parsed.dailyLogs.length,
    workouts: parsed.workoutSessions.length,
    biometrics: parsed.biometrics.length,
  };
}

export async function shareOrDownloadFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<"shared" | "downloaded"> {
  if (typeof navigator !== "undefined" && typeof File !== "undefined" && navigator.share) {
    try {
      const file = new File([content], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: filename,
          files: [file],
        });
        return "shared";
      }
    } catch {
      // user cancelled or browser rejected file share -> fall back to download
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return "downloaded";
}

export function buildSummaryCsv(
  logs: DailyLog[],
  biometrics: BiometricEntry[]
): string {
  const bioMap = new Map(biometrics.map((b) => [b.date, b]));
  const header = [
    "date",
    "mode",
    "sleep_hours",
    "sleep_quality",
    "water_ml",
    "steps",
    "est_kcal",
    "est_protein_g",
    "mess_discipline_pct",
    "study_min",
    "pool_done",
    "me_time_done",
    "weight_kg",
    "waist_cm",
  ].join(",");

  const rows = [...logs]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((l) => {
      const totals = getDailyNutritionTotals(l);
      const mess = computeMessDisciplineScore(l);
      const bio = bioMap.get(l.date);
      return [
        l.date,
        l.mode,
        l.sleep.durationMin > 0 ? (l.sleep.durationMin / 60).toFixed(2) : "",
        l.sleep.quality ?? "",
        l.waterMl,
        l.steps,
        totals.estKcal,
        totals.estProteinG,
        mess ?? "",
        l.work.studyMinutes,
        l.play.poolDone ? 1 : 0,
        l.play.meTimeDone ? 1 : 0,
        bio?.weightKg ?? "",
        bio?.waistCm ?? "",
      ].join(",");
    });

  return [header, ...rows].join("\n");
}

export interface GoogleFitDayRow {
  date: string;
  steps: number;
  distanceKm: number;
  caloriesKcal: number;
  heartPoints: number;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseGoogleFitCsv(csvText: string): GoogleFitDayRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = headers.findIndex((h) => h === "date");
  const stepsIdx = headers.findIndex((h) => h.includes("step count") || h === "steps");
  const distIdx = headers.findIndex((h) => h.includes("distance"));
  const calIdx = headers.findIndex((h) => h.includes("calories"));
  const hpIdx = headers.findIndex((h) => h.includes("heart points"));

  if (dateIdx < 0 || stepsIdx < 0) {
    throw new Error("CSV must include Date and Step count columns.");
  }

  const rows: GoogleFitDayRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const date = cols[dateIdx];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const steps = Math.round(Number(cols[stepsIdx]) || 0);
    const distMeters = distIdx >= 0 ? Number(cols[distIdx]) || 0 : 0;
    const caloriesKcal = calIdx >= 0 ? Math.round(Number(cols[calIdx]) || 0) : 0;
    const heartPoints = hpIdx >= 0 ? Math.round(Number(cols[hpIdx]) || 0) : 0;
    rows.push({
      date,
      steps,
      distanceKm: Number((distMeters / 1000).toFixed(2)),
      caloriesKcal,
      heartPoints,
    });
  }
  return rows;
}

export async function importGoogleFitRows(
  rows: GoogleFitDayRow[],
  database: DayPulseDB = db
): Promise<number> {
  let updated = 0;
  for (const r of rows) {
    await patchDailyLog(
      r.date,
      (cur) => ({
        ...cur,
        steps: Math.max(cur.steps, r.steps),
      }),
      database
    );
    updated++;
  }
  return updated;
}

export async function loadSampleData14Days(
  anchorDate = getTodayIso(),
  database: DayPulseDB = db
): Promise<number> {
  const settings = await getOrInitSettings(database);
  const logs: DailyLog[] = [];
  const workouts: WorkoutSession[] = [];
  const bios: BiometricEntry[] = [];

  for (let offset = 13; offset >= 0; offset--) {
    const date = shiftIsoDate(anchorDate, -offset);
    const wd = getWeekdayKey(date);
    const menu = settings.messMenu[wd];
    const log = createEmptyDailyLog(date, offset === 5 ? "break" : "campus");

    const bed = offset % 4 === 0 ? "23:55" : "23:05";
    const wake = offset % 4 === 0 ? "06:35" : "07:30";
    log.sleep = {
      bedtime: bed,
      wakeTime: wake,
      durationMin: computeSleepDurationMin(bed, wake),
      quality: offset % 4 === 0 ? 3 : 4,
      screenDimmed: offset % 4 !== 0,
      noLateSnack: offset % 4 !== 0,
      morningWaterStretch: true,
    };
    log.waterMl = 2750 + (offset % 3) * 250;
    log.waterHistory = [500, 500, 500, 500, 500, 250];
    log.urineColor = log.waterMl >= 3000 ? "pale" : "dark";
    log.steps =
      offset === 5 ? 4650 : wd === "sun" ? 10400 : 8400 + ((13 - offset) % 5) * 350;

    // Populate realistic meals
    for (const slot of ["breakfast", "lunch", "dinner"] as const) {
      const m = log.meals[slot];
      const spec = menu[slot];
      m.logged = true;
      m.items = [...spec.items];
      m.rotis = slot === "breakfast" ? 0 : offset < 5 ? 2 : 3;
      m.riceKatori = slot === "breakfast" ? 0 : offset < 5 ? 1 : 2;
      m.dalKatori = slot === "breakfast" ? 0 : 2;
      m.sabziKatori = slot === "breakfast" ? 0 : 1;
      m.saladFirst = slot !== "breakfast" && !spec.noSaladFlag;
      m.bottomScooped = slot !== "breakfast";
      m.skippedFried = offset % 3 !== 0;
      m.skippedPicklePapad = true;
      m.skippedSweet = offset % 4 !== 0;
      const macros = estimateMealMacros(m, slot, spec.tag, settings.portionLookup);
      m.estKcal = macros.estKcal;
      m.estProteinG = macros.estProteinG;
    }

    log.snacks = [
      {
        id: `sn-${date}-1`,
        time: "17:05",
        label: offset % 4 === 0 ? menu.eveningSnack.description : "Roasted chana (35 g)",
        isCleanSwap: offset % 4 !== 0,
        estKcal: offset % 4 === 0 ? 220 : 130,
        estProteinG: offset % 4 === 0 ? 4 : 7,
      },
      {
        id: `sn-${date}-2`,
        time: "19:00",
        label: "Whey/Plant protein (1 scoop)",
        isCleanSwap: true,
        estKcal: 125,
        estProteinG: 24,
      },
    ];
    log.drinks = [
      {
        id: `dr-${date}-1`,
        time: "16:10",
        type: "chai",
        sugar: offset % 4 === 0 ? "less" : "none",
        mealGapOk: true,
        afterCutoff: false,
      },
    ];
    log.postLunchSunWalk = true;
    log.postDinnerWalk = offset % 2 === 0;
    log.cardio = [
      {
        id: `cd-${date}-1`,
        type: wd === "sun" ? "market_walk" : "sun_walk",
        minutes: wd === "sun" ? 65 : 15,
        distanceKm: wd === "sun" ? 6.0 : 1.2,
        pace: "brisk",
        estKcal: estimateCardioKcal(wd === "sun" ? "market_walk" : "sun_walk", wd === "sun" ? 65 : 15, "brisk", 94.5),
      },
    ];
    log.work = {
      collegeBlock1: wd !== "sun",
      collegeBlock2: wd !== "sun",
      block1Focus: "Classes",
      block2Focus: "M.Tech Thesis / QML",
      standBreaks: 5,
      studyMinutes: 55,
      studyNote: "QML thesis + FirstPrinciples drill",
    };
    log.play = {
      poolDone: wd !== "sun",
      poolMinutes: 45,
      poolDrinkClean: offset % 4 !== 0,
      meTimeDone: true,
      meTimeMinutes: 90,
      meTimeTags: ["Game", "Friends/Call home"],
      mood: 4,
    };
    log.habits = {
      scalpApplied: true,
      scalpWashType: offset % 5 === 0 ? "anti_dandruff" : offset % 2 === 0 ? "gentle" : "none",
      avoidedAlcohol: true,
      customChecks: {},
    };
    logs.push(log);

    if (wd === "mon" || wd === "wed" || wd === "fri" || wd === "sat") {
      const ws = createWorkoutSession(date, wd, "dumbbells");
      ws.exercises.forEach((ex) => {
        ex.sets.forEach((s) => {
          s.completed = true;
          s.rpe = 7;
        });
      });
      ws.stretch10MinDone = wd === "sat";
      workouts.push(ws);
    }

    if (wd === "sun" || offset === 13 || offset === 0) {
      bios.push({
        date,
        weightKg: Number((95.0 - (13 - offset) * 0.08).toFixed(1)),
        waistCm: offset === 13 ? 96.5 : offset === 0 ? 95.4 : null,
        notes: "Sunday morning empty-stomach check-in",
        updatedAt: new Date().toISOString(),
      });
    }
  }

  await database.transaction(
    "rw",
    database.dailyLogs,
    database.workoutSessions,
    database.biometrics,
    async () => {
      await database.dailyLogs.bulkPut(logs);
      await database.workoutSessions.bulkPut(workouts);
      await database.biometrics.bulkPut(bios);
    }
  );
  return logs.length;
}

export async function clearAllDayPulseData(database: DayPulseDB = db): Promise<void> {
  await database.transaction(
    "rw",
    database.settings,
    database.dailyLogs,
    database.workoutSessions,
    database.biometrics,
    async () => {
      await database.dailyLogs.clear();
      await database.workoutSessions.clear();
      await database.biometrics.clear();
      await database.settings.put(createDefaultSettings());
    }
  );
}

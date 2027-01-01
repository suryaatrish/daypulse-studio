import { formatFriendlyDate, getWeekdayKey, shiftIsoDate } from "./date";
import { computeMessDisciplineScore, getDailyNutritionTotals } from "./nutrition";
import type { BiometricEntry, DailyLog } from "./types";

export interface TrendPoint {
  date: string;
  shortLabel: string;
  steps: number;
  sleepHrs: number | null;
  waterMl: number;
  proteinG: number;
  kcal: number;
  messScore: number | null;
  mode: "campus" | "break";
}

export interface AnalyticsSummary {
  series: TrendPoint[];
  weekdayAvgSteps: number;
  weekendAvgSteps: number;
  weekdayAvgMess: number | null;
  weekendAvgMess: number | null;
  lowStepDays: string[]; // < 5,000 steps (non-zero or logged)
  shortSleepSnackAvg: number | null; // avg non-clean snacks/sugary drinks on <7h nights
  goodSleepSnackAvg: number | null; // avg on >=7.5h nights
  meTimeStreak: number;
  morningStreak: number;
  antiDandruffThisWeek: number;
  latestWeightKg: number | null;
  latestWaistCm: number | null;
}

export function buildRollingSeries(
  logs: DailyLog[],
  endDate: string,
  days: number
): TrendPoint[] {
  const byDate = new Map(logs.map((l) => [l.date, l]));
  const points: TrendPoint[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const date = shiftIsoDate(endDate, -i);
    const log = byDate.get(date);
    const totals = log ? getDailyNutritionTotals(log) : { estKcal: 0, estProteinG: 0 };
    points.push({
      date,
      shortLabel: formatFriendlyDate(date).replace(/^[A-Za-z]+,\s*/, ""),
      steps: log?.steps ?? 0,
      sleepHrs:
        log && log.sleep.durationMin > 0
          ? Number((log.sleep.durationMin / 60).toFixed(2))
          : null,
      waterMl: log?.waterMl ?? 0,
      proteinG: totals.estProteinG,
      kcal: totals.estKcal,
      messScore: log ? computeMessDisciplineScore(log) : null,
      mode: log?.mode ?? "campus",
    });
  }
  return points;
}

export function computeAnalyticsSummary(
  logs: DailyLog[],
  biometrics: BiometricEntry[],
  endDate: string,
  windowDays: number
): AnalyticsSummary {
  const series = buildRollingSeries(logs, endDate, windowDays);
  const startDate = shiftIsoDate(endDate, -(windowDays - 1));
  const inWindow = logs.filter((l) => l.date >= startDate && l.date <= endDate);

  const wkdaySteps: number[] = [];
  const wkndSteps: number[] = [];
  const wkdayMess: number[] = [];
  const wkndMess: number[] = [];
  const lowStepDays: string[] = [];

  const shortSleepTreats: number[] = [];
  const goodSleepTreats: number[] = [];

  for (const l of inWindow) {
    const wd = getWeekdayKey(l.date);
    const isWknd = wd === "sat" || wd === "sun";
    if (l.steps > 0) {
      if (isWknd) wkndSteps.push(l.steps);
      else wkdaySteps.push(l.steps);
      if (l.steps < 5000) lowStepDays.push(l.date);
    }

    const ms = computeMessDisciplineScore(l);
    if (ms != null) {
      if (isWknd) wkndMess.push(ms);
      else wkdayMess.push(ms);
    }

    if (l.sleep.durationMin > 0) {
      const treatCount =
        l.snacks.filter((s) => !s.isCleanSwap).length +
        l.drinks.filter((d) => d.sugar !== "none").length +
        (l.play.poolDrinkClean === false ? 1 : 0);
      if (l.sleep.durationMin < 420) shortSleepTreats.push(treatCount);
      else if (l.sleep.durationMin >= 450) goodSleepTreats.push(treatCount);
    }
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0;
  const avgFloat = (arr: number[]) =>
    arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null;

  // Streaks walking backwards from endDate
  const byDate = new Map(logs.map((l) => [l.date, l]));
  let meTimeStreak = 0;
  for (let i = 0; i < 60; i++) {
    const d = shiftIsoDate(endDate, -i);
    if (byDate.get(d)?.play.meTimeDone) meTimeStreak++;
    else break;
  }

  let morningStreak = 0;
  for (let i = 0; i < 60; i++) {
    const d = shiftIsoDate(endDate, -i);
    if (byDate.get(d)?.sleep.morningWaterStretch) morningStreak++;
    else break;
  }

  let antiDandruffThisWeek = 0;
  for (let i = 0; i < 7; i++) {
    const d = shiftIsoDate(endDate, -i);
    if (byDate.get(d)?.habits.scalpWashType === "anti_dandruff") {
      antiDandruffThisWeek++;
    }
  }

  const sortedBio = [...biometrics].sort((a, b) => (a.date < b.date ? 1 : -1));
  const latestWeightKg = sortedBio.find((b) => b.weightKg != null)?.weightKg ?? null;
  const latestWaistCm = sortedBio.find((b) => b.waistCm != null)?.waistCm ?? null;

  return {
    series,
    weekdayAvgSteps: avg(wkdaySteps),
    weekendAvgSteps: avg(wkndSteps),
    weekdayAvgMess: wkdayMess.length ? avg(wkdayMess) : null,
    weekendAvgMess: wkndMess.length ? avg(wkndMess) : null,
    lowStepDays,
    shortSleepSnackAvg: avgFloat(shortSleepTreats),
    goodSleepSnackAvg: avgFloat(goodSleepTreats),
    meTimeStreak,
    morningStreak,
    antiDandruffThisWeek,
    latestWeightKg,
    latestWaistCm,
  };
}

import { Capacitor } from "@capacitor/core";
import { Health, type HealthDataType, type HealthSample, type Workout } from "@capgo/capacitor-health";
import { patchDailyLog } from "./db";
import { estimateCardioKcal } from "./nutrition";
import type { CardioType } from "./types";

const READ_SCOPES: HealthDataType[] = ["steps", "sleep", "workouts", "distance", "calories"];

export interface HealthConnectStatus {
  isNative: boolean;
  available: boolean;
  authorized: boolean;
  reason?: string;
}

export interface HealthSyncSummary {
  ok: boolean;
  stepsDaysSynced: number;
  sleepDaysSynced: number;
  workoutsSynced: number;
  todaySteps?: number;
  message: string;
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

function isoDateInIst(isoString: string): string {
  const dt = new Date(isoString);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === "year")?.value ?? "2027";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function hhmmInIst(isoString: string): string {
  const dt = new Date(isoString);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h}:${m}`;
}

export function mapHealthWorkoutToCardioType(workoutType: string): CardioType {
  const wt = workoutType.toLowerCase();
  if (wt.includes("stair")) return "stair_intervals";
  if (wt.includes("run") || wt.includes("jog")) return "walk_jog";
  return "brisk_walk";
}

export interface DailySleepSummary {
  wakeDate: string;
  bedtime: string;
  wakeTime: string;
  durationMin: number;
}

export function aggregateSleepSamplesByWakeDate(
  samples: Array<Pick<HealthSample, "startDate" | "endDate" | "value" | "sleepState">>
): DailySleepSummary[] {
  const grouped = new Map<
    string,
    { earliestMs: number; latestMs: number; totalAsleepMin: number }
  >();

  for (const s of samples) {
    if (s.sleepState === "awake") continue;
    const startMs = new Date(s.startDate).getTime();
    const endMs = new Date(s.endDate).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) continue;

    const wakeDate = isoDateInIst(s.endDate);
    const segMin = Math.round((endMs - startMs) / 60_000);
    const cur = grouped.get(wakeDate);
    if (!cur) {
      grouped.set(wakeDate, {
        earliestMs: startMs,
        latestMs: endMs,
        totalAsleepMin: segMin,
      });
    } else {
      cur.earliestMs = Math.min(cur.earliestMs, startMs);
      cur.latestMs = Math.max(cur.latestMs, endMs);
      cur.totalAsleepMin += segMin;
    }
  }

  const results: DailySleepSummary[] = [];
  for (const [wakeDate, info] of Array.from(grouped.entries())) {
    const spanMin = Math.round((info.latestMs - info.earliestMs) / 60_000);
    const durationMin = Math.min(spanMin, Math.max(info.totalAsleepMin, 0)) || spanMin;
    results.push({
      wakeDate,
      bedtime: hhmmInIst(new Date(info.earliestMs).toISOString()),
      wakeTime: hhmmInIst(new Date(info.latestMs).toISOString()),
      durationMin,
    });
  }
  return results.sort((a, b) => (a.wakeDate < b.wakeDate ? -1 : 1));
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  if (!isNativeAndroidApp()) {
    return {
      isNative: false,
      available: false,
      authorized: false,
      reason: "Available inside the Android APK (Health Connect).",
    };
  }
  try {
    const avail = await Health.isAvailable();
    if (!avail.available) {
      return {
        isNative: true,
        available: false,
        authorized: false,
        reason: avail.reason || "Install or enable Android Health Connect.",
      };
    }
    const auth = await Health.checkAuthorization({ read: READ_SCOPES });
    const authorized = auth.readAuthorized.includes("steps");
    return {
      isNative: true,
      available: true,
      authorized,
    };
  } catch (err) {
    return {
      isNative: true,
      available: false,
      authorized: false,
      reason: err instanceof Error ? err.message : "Health Connect unavailable.",
    };
  }
}

export async function requestHealthConnectPermissions(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  const auth = await Health.requestAuthorization({ read: READ_SCOPES });
  return auth.readAuthorized.length > 0;
}

export async function openHealthConnectAppSettings(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  await Health.openHealthConnectSettings();
}

export async function syncHealthConnectData(
  days = 7,
  weightKg = 95
): Promise<HealthSyncSummary> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      stepsDaysSynced: 0,
      sleepDaysSynced: 0,
      workoutsSynced: 0,
      message: "Open inside the installed Android APK to sync Health Connect.",
    };
  }

  try {
    const status = await getHealthConnectStatus();
    if (!status.available) {
      return {
        ok: false,
        stepsDaysSynced: 0,
        sleepDaysSynced: 0,
        workoutsSynced: 0,
        message: status.reason || "Android Health Connect not available.",
      };
    }

    if (!status.authorized) {
      const granted = await requestHealthConnectPermissions();
      if (!granted) {
        return {
          ok: false,
          stepsDaysSynced: 0,
          sleepDaysSynced: 0,
          workoutsSynced: 0,
          message: "Health Connect permissions were not granted.",
        };
      }
    }

    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - Math.max(1, days - 1));
    start.setHours(0, 0, 0, 0);

    const startIso = start.toISOString();
    const endIso = end.toISOString();

    let stepsDaysSynced = 0;
    let sleepDaysSynced = 0;
    let workoutsSynced = 0;
    let todaySteps: number | undefined;
    const todayIst = isoDateInIst(endIso);

    // 1. Aggregated Daily Steps
    try {
      const stepRes = await Health.queryAggregated({
        dataType: "steps",
        startDate: startIso,
        endDate: endIso,
        bucket: "day",
        aggregation: "sum",
      });
      for (const bucket of stepRes.samples || []) {
        const count = Math.round(bucket.value || 0);
        if (count <= 0) continue;
        const date = isoDateInIst(bucket.startDate);
        await patchDailyLog(date, (cur) => ({
          ...cur,
          steps: Math.max(cur.steps, count),
        }));
        stepsDaysSynced++;
        if (date === todayIst) todaySteps = count;
      }
    } catch {
      // continue if steps scope denied
    }

    // 2. Sleep Sessions
    try {
      const sleepRes = await Health.readSamples({
        dataType: "sleep",
        startDate: startIso,
        endDate: endIso,
        limit: 250,
        ascending: true,
      });
      const summaries = aggregateSleepSamplesByWakeDate(sleepRes.samples || []);
      for (const s of summaries) {
        if (s.durationMin < 60) continue;
        await patchDailyLog(s.wakeDate, (cur) => ({
          ...cur,
          sleep: {
            ...cur.sleep,
            bedtime: s.bedtime,
            wakeTime: s.wakeTime,
            durationMin: s.durationMin,
          },
        }));
        sleepDaysSynced++;
      }
    } catch {
      // continue if sleep scope denied
    }

    // 3. Workouts / Cardio
    try {
      const wkRes = await Health.queryWorkouts({
        startDate: startIso,
        endDate: endIso,
        limit: 50,
        ascending: true,
      });
      for (const w of (wkRes.workouts || []) as Workout[]) {
        const mins = Math.max(1, Math.round((w.duration || 0) / 60));
        const date = isoDateInIst(w.startDate);
        const entryId = `hc-${w.platformId || w.startDate}`;
        const cardioType = mapHealthWorkoutToCardioType(w.workoutType);
        const distKm = w.totalDistance ? Number((w.totalDistance / 1000).toFixed(2)) : 0;
        const kcal =
          w.totalEnergyBurned && w.totalEnergyBurned > 0
            ? Math.round(w.totalEnergyBurned)
            : estimateCardioKcal(cardioType, mins, "brisk", weightKg);

        await patchDailyLog(date, (cur) => {
          if (cur.cardio.some((c) => c.id === entryId)) return cur;
          return {
            ...cur,
            cardio: [
              ...cur.cardio,
              {
                id: entryId,
                type: cardioType,
                minutes: mins,
                distanceKm: distKm,
                pace: "brisk",
                estKcal: kcal,
              },
            ],
          };
        });
        workoutsSynced++;
      }
    } catch {
      // continue if workouts scope denied
    }

    return {
      ok: true,
      stepsDaysSynced,
      sleepDaysSynced,
      workoutsSynced,
      todaySteps,
      message: `Synced Health Connect (${stepsDaysSynced}d steps${
        todaySteps != null ? `, ${todaySteps.toLocaleString()} today` : ""
      } · ${sleepDaysSynced}d sleep · ${workoutsSynced} workouts).`,
    };
  } catch (err) {
    return {
      ok: false,
      stepsDaysSynced: 0,
      sleepDaysSynced: 0,
      workoutsSynced: 0,
      message: err instanceof Error ? err.message : "Health Connect sync failed.",
    };
  }
}

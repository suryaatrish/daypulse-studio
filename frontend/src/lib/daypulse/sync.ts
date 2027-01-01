import { apiFetch } from "@/lib/api";
import { db, getOrInitSettings, registerMutationSyncHook } from "./db";
import { createDefaultSettings, createEmptyDailyLog } from "./defaults";
import { getHealthConnectStatus, syncHealthConnectData } from "./healthConnect";
import type {
  BiometricEntry,
  DailyLog,
  DayPulseSettings,
  WorkoutSession,
} from "./types";

interface SyncResponse {
  syncedAt: string;
  settings: Partial<DayPulseSettings> | null;
  dailyLogs: Array<Partial<DailyLog>>;
  workoutSessions: WorkoutSession[];
  biometrics: BiometricEntry[];
}

export interface NetworkInfo {
  localUrl: string;
  lanUrl: string | null;
  tailscaleUrl: string | null;
  istTime: string;
}

export type SyncStatus = "idle" | "syncing" | "synced" | "offline";

const statusListeners = new Set<(status: SyncStatus) => void>();
let currentStatus: SyncStatus = "idle";
let inFlightSync: Promise<{ ok: boolean; syncedAt?: string; mergedLogs?: number }> | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastHealthConnectAutoSyncMs = 0;

function emitStatus(next: SyncStatus): void {
  currentStatus = next;
  statusListeners.forEach((fn) => fn(next));
}

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function subscribeSyncStatus(listener: (status: SyncStatus) => void): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

export function normalizeSettings(
  raw: Partial<DayPulseSettings> | null | undefined
): DayPulseSettings {
  const def = createDefaultSettings();
  if (!raw || typeof raw !== "object") return def;
  return {
    ...def,
    ...raw,
    key: "profile",
    targets: { ...def.targets, ...(raw.targets ?? {}) },
    schedule: { ...def.schedule, ...(raw.schedule ?? {}) },
    messMenu: { ...def.messMenu, ...(raw.messMenu ?? {}) },
    portionLookup: { ...def.portionLookup, ...(raw.portionLookup ?? {}) },
    customHabits:
      Array.isArray(raw.customHabits) && raw.customHabits.length > 0
        ? raw.customHabits
        : def.customHabits,
    updatedAt: raw.updatedAt || def.updatedAt,
  };
}

export function normalizeDailyLog(raw: Partial<DailyLog>): DailyLog | null {
  if (!raw || !raw.date) return null;
  const def = createEmptyDailyLog(raw.date, raw.mode ?? "campus");
  return {
    ...def,
    ...raw,
    date: raw.date,
    sleep: { ...def.sleep, ...(raw.sleep ?? {}) },
    meals: {
      breakfast: { ...def.meals.breakfast, ...(raw.meals?.breakfast ?? {}) },
      lunch: { ...def.meals.lunch, ...(raw.meals?.lunch ?? {}) },
      dinner: { ...def.meals.dinner, ...(raw.meals?.dinner ?? {}) },
    },
    snacks: Array.isArray(raw.snacks) ? raw.snacks : def.snacks,
    drinks: Array.isArray(raw.drinks) ? raw.drinks : def.drinks,
    cardio: Array.isArray(raw.cardio) ? raw.cardio : def.cardio,
    waterHistory: Array.isArray(raw.waterHistory) ? raw.waterHistory : def.waterHistory,
    work: { ...def.work, ...(raw.work ?? {}) },
    play: {
      ...def.play,
      ...(raw.play ?? {}),
      meTimeTags: Array.isArray(raw.play?.meTimeTags)
        ? raw.play.meTimeTags
        : def.play.meTimeTags,
    },
    habits: {
      ...def.habits,
      ...(raw.habits ?? {}),
      customChecks: { ...def.habits.customChecks, ...(raw.habits?.customChecks ?? {}) },
    },
    updatedAt: raw.updatedAt || def.updatedAt,
  };
}

export async function syncWithMacBookBackend(): Promise<{
  ok: boolean;
  syncedAt?: string;
  mergedLogs?: number;
  error?: string;
}> {
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      emitStatus("offline");
      return { ok: false, error: "Device is offline" };
    }

    emitStatus("syncing");
    try {
      const settings = normalizeSettings(await getOrInitSettings());
      const [dailyLogs, workoutSessions, biometrics] = await Promise.all([
        db.dailyLogs.toArray(),
        db.workoutSessions.toArray(),
        db.biometrics.toArray(),
      ]);

      const res = await apiFetch<SyncResponse>("/api/daypulse/sync", {
        method: "POST",
        body: JSON.stringify({
          settings,
          dailyLogs,
          workoutSessions,
          biometrics,
        }),
      });

      const normalizedLogs = (res.dailyLogs || [])
        .map(normalizeDailyLog)
        .filter((x): x is DailyLog => x !== null);

      await db.transaction(
        "rw",
        db.settings,
        db.dailyLogs,
        db.workoutSessions,
        db.biometrics,
        async () => {
          if (
            res.settings &&
            res.settings.targets &&
            (res.settings.updatedAt || "") >= settings.updatedAt
          ) {
            await db.settings.put(normalizeSettings(res.settings));
          } else {
            await db.settings.put(settings);
          }
          if (normalizedLogs.length) await db.dailyLogs.bulkPut(normalizedLogs);
          if (res.workoutSessions?.length) await db.workoutSessions.bulkPut(res.workoutSessions);
          if (res.biometrics?.length) await db.biometrics.bulkPut(res.biometrics);
        }
      );

      emitStatus("synced");
      return { ok: true, syncedAt: res.syncedAt, mergedLogs: normalizedLogs.length };
    } catch (err) {
      emitStatus("offline");
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not reach MacBook server",
      };
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

export function scheduleAutoSync(delayMs = 2000): void {
  if (typeof window === "undefined") return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    syncWithMacBookBackend().catch(() => {});
  }, delayMs);
}

async function maybeAutoSyncHealthConnect(): Promise<void> {
  const now = Date.now();
  if (now - lastHealthConnectAutoSyncMs < 180_000) return; // throttle to every 3 min
  try {
    const hc = await getHealthConnectStatus();
    if (hc.isNative && hc.available && hc.authorized) {
      lastHealthConnectAutoSyncMs = now;
      const cfg = await getOrInitSettings();
      await syncHealthConnectData(2, cfg.baselineWeightKg);
      scheduleAutoSync(1200);
    }
  } catch {
    // non-blocking
  }
}

export function startAutoSyncEngine(): () => void {
  if (typeof window === "undefined") return () => {};

  // Push automatically after any local IndexedDB edit
  registerMutationSyncHook(() => scheduleAutoSync(2000));

  const runNow = () => {
    syncWithMacBookBackend().catch(() => {});
    maybeAutoSyncHealthConnect().catch(() => {});
  };

  // Immediate sync on startup
  runNow();

  const onOnline = () => runNow();
  const onFocus = () => runNow();
  const onVisibility = () => {
    if (document.visibilityState === "visible") runNow();
  };

  window.addEventListener("online", onOnline);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisibility);

  // Gentle periodic sync every 60s while app is open
  const intervalId = setInterval(() => {
    if (document.visibilityState === "visible") {
      runNow();
    }
  }, 60_000);

  return () => {
    registerMutationSyncHook(null);
    if (debounceTimer) clearTimeout(debounceTimer);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisibility);
    clearInterval(intervalId);
  };
}

export async function fetchNetworkInfo(): Promise<NetworkInfo | null> {
  try {
    return await apiFetch<NetworkInfo>("/api/daypulse/network-info");
  } catch {
    return null;
  }
}

import Dexie, { type Table } from "dexie";
import {
  createDefaultSettings,
  createEmptyDailyLog,
  createWorkoutSession,
} from "./defaults";
import { getWeekdayKey } from "./date";
import type {
  BiometricEntry,
  DailyLog,
  DayPulseSettings,
  EquipmentPreset,
  StudioMissionCache,
  WorkoutSession,
  WorkoutTemplateType,
} from "./types";

export interface OfflineLessonRecord {
  conceptId: number;
  title: string;
  trackTitle: string;
  meta: Record<string, unknown>;
  lessonPayload: Record<string, unknown>;
  savedAt: string;
}

export class DayPulseDB extends Dexie {
  settings!: Table<DayPulseSettings, "profile">;
  dailyLogs!: Table<DailyLog, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  biometrics!: Table<BiometricEntry, string>;
  studioCache!: Table<StudioMissionCache, "today">;
  offlineLessons!: Table<OfflineLessonRecord, number>;

  constructor(name = "DayPulseDB") {
    super(name);
    this.version(1).stores({
      settings: "key",
      dailyLogs: "date, mode, updatedAt",
      workoutSessions: "date, templateType, updatedAt",
      biometrics: "date, updatedAt",
      studioCache: "key",
    });
    this.version(2).stores({
      settings: "key",
      dailyLogs: "date, mode, updatedAt",
      workoutSessions: "date, templateType, updatedAt",
      biometrics: "date, updatedAt",
      studioCache: "key",
      offlineLessons: "conceptId, trackTitle, savedAt",
    });
  }
}

export const db = new DayPulseDB();

let mutationHook: (() => void) | null = null;

export function registerMutationSyncHook(cb: (() => void) | null): void {
  mutationHook = cb;
}

function notifyMutation(database: DayPulseDB): void {
  if (database === db && mutationHook) {
    mutationHook();
  }
}

export async function getOrInitSettings(
  database: DayPulseDB = db
): Promise<DayPulseSettings> {
  const existing = await database.settings.get("profile");
  if (existing) return existing;
  const fresh = createDefaultSettings();
  await database.settings.put(fresh);
  return fresh;
}

export async function saveSettings(
  next: DayPulseSettings,
  database: DayPulseDB = db
): Promise<DayPulseSettings> {
  const stamped: DayPulseSettings = {
    ...next,
    key: "profile",
    updatedAt: new Date().toISOString(),
  };
  await database.settings.put(stamped);
  notifyMutation(database);
  return stamped;
}

export async function getOrCreateDailyLog(
  date: string,
  database: DayPulseDB = db
): Promise<DailyLog> {
  const existing = await database.dailyLogs.get(date);
  if (existing) return existing;
  const settings = await getOrInitSettings(database);
  const created = createEmptyDailyLog(date, settings.defaultMode);
  await database.dailyLogs.put(created);
  return created;
}

export async function patchDailyLog(
  date: string,
  updater: (current: DailyLog) => DailyLog,
  database: DayPulseDB = db
): Promise<DailyLog> {
  const current = await getOrCreateDailyLog(date, database);
  const updated = updater(current);
  const stamped: DailyLog = {
    ...updated,
    date,
    updatedAt: new Date().toISOString(),
  };
  await database.dailyLogs.put(stamped);
  notifyMutation(database);
  return stamped;
}

export async function getOrCreateWorkoutSession(
  date: string,
  preset: EquipmentPreset = "bodyweight",
  database: DayPulseDB = db
): Promise<WorkoutSession> {
  const existing = await database.workoutSessions.get(date);
  if (existing) return existing;
  const session = createWorkoutSession(date, getWeekdayKey(date), preset);
  await database.workoutSessions.put(session);
  return session;
}

export async function saveWorkoutSession(
  session: WorkoutSession,
  database: DayPulseDB = db
): Promise<WorkoutSession> {
  const stamped: WorkoutSession = {
    ...session,
    updatedAt: new Date().toISOString(),
  };
  await database.workoutSessions.put(stamped);
  notifyMutation(database);
  return stamped;
}

export async function getPreviousWorkoutByTemplate(
  templateType: WorkoutTemplateType,
  beforeDate: string,
  database: DayPulseDB = db
): Promise<WorkoutSession | null> {
  const all = await database.workoutSessions
    .where("templateType")
    .equals(templateType)
    .toArray();
  const prev = all
    .filter((w) => w.date < beforeDate)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return prev[0] ?? null;
}

export async function saveBiometricEntry(
  entry: Omit<BiometricEntry, "updatedAt">,
  database: DayPulseDB = db
): Promise<BiometricEntry> {
  const stamped: BiometricEntry = {
    ...entry,
    updatedAt: new Date().toISOString(),
  };
  await database.biometrics.put(stamped);
  notifyMutation(database);
  return stamped;
}

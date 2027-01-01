import { timeToMinutes } from "./date";

export function computeSleepDurationMin(bedtime: string, wakeTime: string): number {
  if (!bedtime || !wakeTime) return 0;
  const bed = timeToMinutes(bedtime);
  const wake = timeToMinutes(wakeTime);
  if (wake >= bed) {
    return wake - bed;
  }
  return 24 * 60 - bed + wake;
}

export function formatSleepDuration(durationMin: number): string {
  if (!durationMin || durationMin <= 0) return "—";
  const hrs = Math.floor(durationMin / 60);
  const mins = durationMin % 60;
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

export function suggestStudioEnergyFromSleep(
  durationMin: number
): "Low" | "Medium" | "High" | null {
  if (!durationMin || durationMin <= 0) return null;
  if (durationMin < 420) return "Low"; // < 7h
  if (durationMin < 450) return "Medium"; // 7h–7.5h
  return "High"; // >= 7.5h
}

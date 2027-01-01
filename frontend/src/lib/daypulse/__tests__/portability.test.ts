import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { DayPulseDB, patchDailyLog, saveBiometricEntry, saveWorkoutSession } from "../db";
import { createWorkoutSession } from "../defaults";
import {
  clearAllDayPulseData,
  exportBackupJson,
  importBackupJson,
  parseGoogleFitCsv,
} from "../portability";

describe("JSON export/import round-trip & Google Fit CSV parser", () => {
  it("preserves settings, daily logs, workouts, and biometrics across export/import", async () => {
    const testDb = new DayPulseDB(`DayPulseTest_${Date.now()}`);

    await patchDailyLog(
      "2027-01-04",
      (cur) => ({
        ...cur,
        waterMl: 3000,
        steps: 9120,
        play: { ...cur.play, poolDone: true, poolMinutes: 45, poolDrinkClean: true },
      }),
      testDb
    );
    const ws = createWorkoutSession("2027-01-04", "mon", "dumbbells");
    ws.exercises[0].sets[0].completed = true;
    await saveWorkoutSession(ws, testDb);
    await saveBiometricEntry(
      { date: "2027-01-04", weightKg: 94.8, waistCm: 95.5, notes: "Baseline" },
      testDb
    );

    const exported = await exportBackupJson(testDb);
    await clearAllDayPulseData(testDb);
    expect(await testDb.dailyLogs.count()).toBe(0);

    const restored = await importBackupJson(exported, testDb);
    expect(restored.logs).toBe(1);
    expect(restored.workouts).toBe(1);
    expect(restored.biometrics).toBe(1);

    const log = await testDb.dailyLogs.get("2027-01-04");
    expect(log?.waterMl).toBe(3000);
    expect(log?.steps).toBe(9120);
    expect(log?.play.poolDone).toBe(true);

    const bio = await testDb.biometrics.get("2027-01-04");
    expect(bio?.weightKg).toBe(94.8);

    await testDb.delete();
  });

  it("parses Google Fit Daily activity metrics CSV", () => {
    const csv = [
      "Date,Step count,Distance (m),Calories (kcal),Heart Points",
      "2027-01-04,9120,6850.5,2410,32",
      "2027-01-05,4800,3400,2100,10",
    ].join("\n");
    const rows = parseGoogleFitCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      date: "2027-01-04",
      steps: 9120,
      distanceKm: 6.85,
      caloriesKcal: 2410,
      heartPoints: 32,
    });
  });
});

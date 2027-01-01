import { describe, expect, it } from "vitest";
import {
  computeSleepDurationMin,
  formatSleepDuration,
  suggestStudioEnergyFromSleep,
} from "../sleep";

describe("sleep duration rollover across midnight", () => {
  it("handles crossing midnight (23:30 -> 07:30 = 480 min)", () => {
    expect(computeSleepDurationMin("23:30", "07:30")).toBe(480);
    expect(formatSleepDuration(480)).toBe("8h 00m");
  });

  it("handles 23:05 -> 07:30 = 505 min", () => {
    expect(computeSleepDurationMin("23:05", "07:30")).toBe(505);
    expect(formatSleepDuration(505)).toBe("8h 25m");
  });

  it("handles post-midnight bedtime (00:45 -> 07:15 = 390 min)", () => {
    expect(computeSleepDurationMin("00:45", "07:15")).toBe(390);
    expect(suggestStudioEnergyFromSleep(390)).toBe("Low");
    expect(suggestStudioEnergyFromSleep(435)).toBe("Medium");
    expect(suggestStudioEnergyFromSleep(480)).toBe("High");
  });
});

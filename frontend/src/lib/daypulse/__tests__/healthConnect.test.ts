import { describe, expect, it } from "vitest";
import {
  aggregateSleepSamplesByWakeDate,
  mapHealthWorkoutToCardioType,
} from "../healthConnect";

describe("Android Health Connect sleep & workout mappers", () => {
  it("groups overnight sleep stages into the IST wake date and ignores awake gaps", () => {
    // 2027-01-04 23:15 IST = 2027-01-04T17:45:00Z -> 2027-01-05 07:15 IST = 2027-01-05T01:45:00Z
    const summaries = aggregateSleepSamplesByWakeDate([
      {
        startDate: "2027-01-04T17:45:00Z",
        endDate: "2027-01-04T21:45:00Z",
        value: 240,
        sleepState: "deep",
      },
      {
        startDate: "2027-01-04T21:45:00Z",
        endDate: "2027-01-04T22:00:00Z",
        value: 15,
        sleepState: "awake",
      },
      {
        startDate: "2027-01-04T22:00:00Z",
        endDate: "2027-01-05T01:45:00Z",
        value: 225,
        sleepState: "rem",
      },
    ]);

    expect(summaries).toHaveLength(1);
    expect(summaries[0].wakeDate).toBe("2027-01-05");
    expect(summaries[0].bedtime).toBe("23:15");
    expect(summaries[0].wakeTime).toBe("07:15");
    expect(summaries[0].durationMin).toBe(465);
  });

  it("maps Health Connect workout types to DayPulse cardio types", () => {
    expect(mapHealthWorkoutToCardioType("stairClimbing")).toBe("stair_intervals");
    expect(mapHealthWorkoutToCardioType("running")).toBe("walk_jog");
    expect(mapHealthWorkoutToCardioType("walking")).toBe("brisk_walk");
  });
});

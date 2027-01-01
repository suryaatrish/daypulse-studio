import { describe, expect, it } from "vitest";
import { getRampPhase } from "../ramp";

describe("4-week gradual ramp calculator", () => {
  it("shows Pre-Launch / Baseline before 2027-01-04", () => {
    const pre = getRampPhase("2027-01-01", "2027-01-04");
    expect(pre.phase).toBe("pre_launch");
    expect(pre.badge).toContain("Pre-Launch");
    expect(pre.dateWindow).toContain("3d away");

    const eve = getRampPhase("2027-01-03", "2027-01-04");
    expect(eve.phase).toBe("pre_launch");
  });

  it("computes Week 1 through Week 4+ boundaries accurately", () => {
    expect(getRampPhase("2027-01-04").phase).toBe("week1");
    expect(getRampPhase("2027-01-10").phase).toBe("week1");
    expect(getRampPhase("2027-01-11").phase).toBe("week2");
    expect(getRampPhase("2027-01-17").phase).toBe("week2");
    expect(getRampPhase("2027-01-18").phase).toBe("week3");
    expect(getRampPhase("2027-01-24").phase).toBe("week3");
    expect(getRampPhase("2027-01-25").phase).toBe("week4_plus");
    expect(getRampPhase("2027-03-01").phase).toBe("week4_plus");
  });
});

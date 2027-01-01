import { describe, expect, it } from "vitest";
import { createEmptyMeal, DEFAULT_PORTION_LOOKUP } from "../defaults";
import {
  estimateCardioKcal,
  estimateMealMacros,
  evaluateDrinkTiming,
} from "../nutrition";

describe("chai/coffee meal-gap & cutoff warnings", () => {
  it("flags drinks within 60 min of lunch or dinner", () => {
    const tooCloseLunch = evaluateDrinkTiming("13:45", "13:15", "20:00");
    expect(tooCloseLunch.mealGapOk).toBe(false);
    expect(tooCloseLunch.nearMeal).toBe("lunch");
    expect(tooCloseLunch.afterCutoff).toBe(false);

    const tooCloseDinner = evaluateDrinkTiming("19:30", "13:15", "20:00");
    expect(tooCloseDinner.mealGapOk).toBe(false);
    expect(tooCloseDinner.nearMeal).toBe("dinner");
    expect(tooCloseDinner.afterCutoff).toBe(true);
  });

  it("passes clean afternoon spacing before 16:30", () => {
    const clean = evaluateDrinkTiming("16:00", "13:15", "20:00");
    expect(clean.mealGapOk).toBe(true);
    expect(clean.nearMeal).toBeNull();
    expect(clean.afterCutoff).toBe(false);

    const lateCleanGap = evaluateDrinkTiming("17:10", "13:15", "20:00");
    expect(lateCleanGap.mealGapOk).toBe(true);
    expect(lateCleanGap.afterCutoff).toBe(true);
  });
});

describe("hostel meal macro estimator & cardio burn", () => {
  it("reflects mess edits (skipping sweet/fried & bottom-scooping oil)", () => {
    const base = createEmptyMeal("dinner");
    base.items = ["Dal tadka", "Mix veg 1", "Plain rice", "Gulab jamun"];
    base.rotis = 3;
    base.riceKatori = 1.5;
    base.dalKatori = 2;
    base.sabziKatori = 1;

    const unedited = estimateMealMacros(base, "dinner", "yellow", DEFAULT_PORTION_LOOKUP);
    const edited = estimateMealMacros(
      { ...base, bottomScooped: true, skippedFried: true, skippedSweet: true, skippedPicklePapad: true },
      "dinner",
      "yellow",
      DEFAULT_PORTION_LOOKUP
    );
    expect(edited.estKcal).toBeLessThan(unedited.estKcal);
    expect(edited.estProteinG).toBeGreaterThanOrEqual(20);
  });

  it("switches to gentle sick-diet estimate when toggled", () => {
    const sick = createEmptyMeal("lunch");
    sick.isSickDiet = true;
    sick.dalKatori = 1;
    const est = estimateMealMacros(sick, "lunch", "green", DEFAULT_PORTION_LOOKUP);
    expect(est.estKcal).toBeGreaterThan(300);
    expect(est.estProteinG).toBeGreaterThanOrEqual(11);
  });

  it("scales cardio kcal with body weight", () => {
    const burn95 = estimateCardioKcal("brisk_walk", 30, "brisk", 95);
    const burn80 = estimateCardioKcal("brisk_walk", 30, "brisk", 80);
    expect(burn95).toBeGreaterThan(burn80);
  });
});

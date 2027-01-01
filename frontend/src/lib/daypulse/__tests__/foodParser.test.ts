import { describe, expect, it } from "vitest";
import { parseCustomFoodText } from "../foodParser";

describe("natural-language custom food parser", () => {
  it("parses uncapped hostel mess portions and edit checkboxes", () => {
    const res = parseCustomFoodText(
      "ate 6 rotis, 2 katori dal tadka, 1.5 katori rice, 1 sabzi, salad first and skipped gulab jamun"
    );
    expect(res.mealPatch.rotis).toBe(6);
    expect(res.mealPatch.dalKatori).toBe(2);
    expect(res.mealPatch.riceKatori).toBe(1.5);
    expect(res.mealPatch.sabziKatori).toBe(1);
    expect(res.mealPatch.saladFirst).toBe(true);
    expect(res.mealPatch.skippedSweet).toBe(true);
    expect(res.snacks.some((s) => s.label.includes("Sweet"))).toBe(false);
  });

  it("parses custom protein snacks and timed chai with sugar level", () => {
    const res = parseCustomFoodText(
      "had 3 boiled eggs, 1 scoop whey, 2 bananas and 1 cup chai less sugar at 5pm"
    );
    expect(res.snacks.some((s) => s.label.includes("3× Boiled egg") && s.estProteinG === 18)).toBe(true);
    expect(res.snacks.some((s) => s.label.includes("Whey") && s.estProteinG === 24)).toBe(true);
    expect(res.snacks.some((s) => s.label.includes("2× Banana"))).toBe(true);
    expect(res.drinks).toHaveLength(1);
    expect(res.drinks[0].type).toBe("chai");
    expect(res.drinks[0].sugar).toBe("less");
    expect(res.drinks[0].time).toBe("17:00");
    expect(res.drinks[0].afterCutoff).toBe(true);
  });
});

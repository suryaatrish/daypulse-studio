import { CARDIO_OPTIONS, DEFAULT_PORTION_LOOKUP } from "./defaults";
import { timeToMinutes } from "./date";
import type {
  CardioType,
  DailyLog,
  MealLog,
  MealSlot,
  MealTag,
  PortionLookup,
} from "./types";

export function estimateMealMacros(
  meal: MealLog,
  slot: MealSlot,
  menuTag: MealTag,
  lookup: PortionLookup = DEFAULT_PORTION_LOOKUP
): { estKcal: number; estProteinG: number } {
  if (meal.manualKcal != null && meal.manualProteinG != null) {
    return {
      estKcal: Math.max(0, Math.round(meal.manualKcal)),
      estProteinG: Math.max(0, Math.round(meal.manualProteinG)),
    };
  }

  if (meal.isSickDiet) {
    const kcal = Math.round(lookup.sickMealKcal + meal.dalKatori * 35);
    const protein = Math.round(lookup.sickMealProteinG + meal.dalKatori * 2.5);
    return {
      estKcal: meal.manualKcal != null ? Math.round(meal.manualKcal) : kcal,
      estProteinG: meal.manualProteinG != null ? Math.round(meal.manualProteinG) : protein,
    };
  }

  let kcal = 0;
  let protein = 0;

  if (slot === "breakfast") {
    kcal += lookup.breakfastBaseKcal;
    protein += lookup.breakfastBaseProteinG;
    if (meal.items.some((i) => /milk|curd|paneer/i.test(i))) {
      kcal += lookup.milkCupKcal;
      protein += lookup.milkCupProteinG;
    }
    if (meal.items.some((i) => /paneer/i.test(i))) {
      protein += 8;
      kcal += 80;
    }
    // Optional extra rotis/dal if user enters them for paratha/chole breakfast
    kcal += meal.rotis * lookup.rotiKcal + meal.dalKatori * lookup.dalKatoriKcal;
    protein += meal.rotis * lookup.rotiProteinG + meal.dalKatori * lookup.dalKatoriProteinG;
  } else {
    kcal +=
      meal.rotis * lookup.rotiKcal +
      meal.riceKatori * lookup.riceKatoriKcal +
      meal.dalKatori * lookup.dalKatoriKcal +
      meal.sabziKatori * lookup.sabziKatoriKcal;
    protein +=
      meal.rotis * lookup.rotiProteinG +
      meal.riceKatori * lookup.riceKatoriProteinG +
      meal.dalKatori * lookup.dalKatoriProteinG +
      meal.sabziKatori * lookup.sabziKatoriProteinG;

    if (meal.items.some((i) => /paneer|soya|raita/i.test(i))) {
      protein += 6;
      kcal += 65;
    }
  }

  // Account for fried items & sweets based on meal tags / edit checkboxes
  const hasFriedRisk = menuTag !== "green" || meal.items.some((i) => /vada|bhature|pakoda|fryums|parantha|paratha|biryani|salan|boondi|bhujia/i.test(i));
  const hasSweetRisk = meal.items.some((i) => /jalebi|gulab|kheer|seviyan|special dinner/i.test(i));

  if (hasFriedRisk && !meal.skippedFried) {
    kcal += lookup.friedItemKcal;
  }
  if (hasSweetRisk && !meal.skippedSweet) {
    kcal += lookup.sweetKcal;
  }
  if (!meal.skippedPicklePapad && slot !== "breakfast") {
    kcal += lookup.picklePapadKcal;
  }
  if (meal.bottomScooped) {
    kcal = Math.max(120, kcal - lookup.bottomScoopSavedKcal);
  }
  if (meal.saladFirst) {
    kcal += 25;
    protein += 1;
  }

  return {
    estKcal: meal.manualKcal != null ? Math.round(meal.manualKcal) : Math.max(0, Math.round(kcal)),
    estProteinG:
      meal.manualProteinG != null
        ? Math.round(meal.manualProteinG)
        : Math.max(0, Math.round(protein)),
  };
}

export function evaluateDrinkTiming(
  drinkTime: string,
  lunchTime = "13:15",
  dinnerTime = "20:00"
): {
  mealGapOk: boolean;
  nearMeal: "lunch" | "dinner" | null;
  afterCutoff: boolean;
} {
  const drinkMin = timeToMinutes(drinkTime);
  const lunchMin = timeToMinutes(lunchTime || "13:15");
  const dinnerMin = timeToMinutes(dinnerTime || "20:00");
  const cutoffMin = timeToMinutes("16:30");

  const nearLunch = Math.abs(drinkMin - lunchMin) < 60;
  const nearDinner = Math.abs(drinkMin - dinnerMin) < 60;

  let nearMeal: "lunch" | "dinner" | null = null;
  if (nearLunch) nearMeal = "lunch";
  else if (nearDinner) nearMeal = "dinner";

  return {
    mealGapOk: !nearLunch && !nearDinner,
    nearMeal,
    afterCutoff: drinkMin > cutoffMin,
  };
}

export function estimateCardioKcal(
  type: CardioType,
  minutes: number,
  pace: "easy" | "brisk",
  weightKg = 95
): number {
  if (minutes <= 0) return 0;
  const spec = CARDIO_OPTIONS.find((c) => c.type === type);
  const met = pace === "brisk" ? spec?.metBrisk ?? 4.5 : spec?.metEasy ?? 3.5;
  // Standard MET formula: kcal = MET * 3.5 * weightKg / 200 * minutes
  return Math.round(((met * 3.5 * weightKg) / 200) * minutes);
}

export function getDailyNutritionTotals(log: DailyLog): {
  estKcal: number;
  estProteinG: number;
  loggedMealsCount: number;
} {
  let estKcal = 0;
  let estProteinG = 0;
  let loggedMealsCount = 0;

  for (const slot of ["breakfast", "lunch", "dinner"] as MealSlot[]) {
    const m = log.meals[slot];
    if (m.logged) {
      estKcal += m.estKcal;
      estProteinG += m.estProteinG;
      loggedMealsCount += 1;
    }
  }

  for (const s of log.snacks) {
    estKcal += s.estKcal;
    estProteinG += s.estProteinG;
  }

  for (const d of log.drinks) {
    if (d.sugar === "full") estKcal += 70;
    else if (d.sugar === "less") estKcal += 45;
    else estKcal += 25;
  }

  return {
    estKcal: Math.round(estKcal),
    estProteinG: Math.round(estProteinG),
    loggedMealsCount,
  };
}

export function computeMessDisciplineScore(log: DailyLog): number | null {
  const slots: MealSlot[] = ["breakfast", "lunch", "dinner"];
  const logged = slots.map((s) => log.meals[s]).filter((m) => m.logged);
  if (logged.length === 0) return null;

  let points = 0;
  let possible = 0;

  for (const meal of logged) {
    if (meal.isSickDiet) {
      points += 4;
      possible += 4;
      continue;
    }
    possible += 5;
    if (meal.saladFirst) points += 1;
    if (meal.bottomScooped) points += 1;
    if (meal.skippedFried) points += 1;
    if (meal.skippedPicklePapad) points += 1;
    if (meal.skippedSweet) points += 1;
  }

  return Math.round((points / Math.max(1, possible)) * 100);
}

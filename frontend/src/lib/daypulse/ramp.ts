import { diffDays } from "./date";

export interface RampPhaseInfo {
  phase: "pre_launch" | "week1" | "week2" | "week3" | "week4_plus";
  badge: string;
  dateWindow: string;
  headline: string;
  guidance: string;
  dayNumber: number; // < 1 for pre-launch
}

export function getRampPhase(
  selectedDate: string,
  startDate = "2027-01-04"
): RampPhaseInfo {
  const delta = diffDays(startDate, selectedDate);

  if (delta < 0) {
    const daysAway = Math.abs(delta);
    return {
      phase: "pre_launch",
      badge: "Pre-Launch / Baseline",
      dateWindow: `Starts ${startDate} (${daysAway}d away)`,
      headline: "Baseline observation before Ramp Week 1",
      guidance:
        "Log your normal hostel meals, steps, and sleep without pressure so your Jan 4 ramp starts from honest baseline habits.",
      dayNumber: delta,
    };
  }

  if (delta <= 6) {
    return {
      phase: "week1",
      badge: "Week 1 Ramp",
      dateWindow: "Jan 4–10",
      headline: "Trim drink sugar & lighten mess snacks",
      guidance:
        "Trim drink sugar, take half mess snack + fruit/chaach, skip 1–2 dinner sweets; keep 3 rotis + 2–3 katori rice.",
      dayNumber: delta + 1,
    };
  }

  if (delta <= 13) {
    return {
      phase: "week2",
      badge: "Week 2 Ramp",
      dateWindow: "Jan 11–17",
      headline: "Swap 0.5–1 katori rice for dal & salad",
      guidance:
        "Trim 0.5–1 katori rice per meal; replace with extra dal/salad for steadier satiety and higher protein.",
      dayNumber: delta + 1,
    };
  }

  if (delta <= 20) {
    return {
      phase: "week3",
      badge: "Week 3 Ramp",
      dateWindow: "Jan 18–24",
      headline: "Upgrade evening snacks to clean room fuel",
      guidance:
        "Swap 3–4 heavy evening snacks for roasted chana + fruit/chaach/muesli.",
      dayNumber: delta + 1,
    };
  }

  return {
    phase: "week4_plus",
    badge: "Week 4+ Steady",
    dateWindow: "Jan 25 onward",
    headline: "Consolidate steady hostel rhythm",
    guidance:
      "Consolidate toward ~2 rotis + 0.5–1 katori rice, clean snacks except Sat chana masala, sweets ~1×/week.",
    dayNumber: delta + 1,
  };
}

import { getWeekdayKey, timeToMinutes } from "./date";
import { getWorkoutTemplateForWeekday } from "./defaults";
import type { DailyLog, DayPulseSettings, StudioMissionCache } from "./types";

export interface RightNowPrompt {
  badge: string;
  title: string;
  detail: string;
  ctaLabel: string;
  targetTab: "today" | "fuel" | "move" | "studio";
}

export interface AnchorProgress {
  completed: number;
  total: number;
}

export function computeDailyAnchorProgress(
  log: DailyLog,
  settings: DayPulseSettings,
  workoutCompleted = false
): AnchorProgress {
  const stepTarget =
    log.mode === "campus"
      ? settings.targets.campusStepsMin
      : settings.targets.breakStepsMin;

  const checks = [
    log.sleep.durationMin > 0 && log.sleep.morningWaterStretch,
    log.meals.breakfast.logged,
    log.meals.lunch.logged,
    log.meals.dinner.logged,
    log.waterMl >= settings.targets.waterMinMl,
    log.steps >= stepTarget || log.postLunchSunWalk || log.postDinnerWalk,
    log.work.collegeBlock1 || log.work.collegeBlock2,
    log.play.poolDone,
    workoutCompleted || log.cardio.length > 0,
    log.play.meTimeDone,
  ];
  return {
    completed: checks.filter(Boolean).length,
    total: checks.length,
  };
}

export function getRightNowPrompt(
  log: DailyLog,
  settings: DayPulseSettings,
  nowHHmm: string,
  selectedDate: string,
  workoutCompleted = false,
  studioMission?: StudioMissionCache | null
): RightNowPrompt {
  const mins = timeToMinutes(nowHHmm);
  const weekday = getWeekdayKey(selectedDate);
  const template = getWorkoutTemplateForWeekday(weekday);
  const dayMenu = settings.messMenu[weekday];

  // Morning (05:30 - 10:00)
  if (mins < timeToMinutes("10:00")) {
    if (log.sleep.durationMin === 0 || !log.sleep.morningWaterStretch) {
      return {
        badge: "Morning Recovery",
        title: "Log sleep + 500 ml water & 5-min stretch",
        detail: "Start with hydration before tea/breakfast to anchor the day.",
        ctaLabel: "Log Sleep & Morning",
        targetTab: "today",
      };
    }
    if (!log.meals.breakfast.logged) {
      return {
        badge: `${dayMenu.label} Breakfast`,
        title: dayMenu.breakfast.description,
        detail: "One-tap mess edits keep breakfast fast without calorie stress.",
        ctaLabel: "Log Breakfast",
        targetTab: "fuel",
      };
    }
  }

  // Daytime College / Research (10:00 - 17:00)
  if (mins >= timeToMinutes("10:00") && mins < timeToMinutes("17:00")) {
    if (mins >= timeToMinutes("12:30") && mins <= timeToMinutes("15:00") && !log.meals.lunch.logged) {
      return {
        badge: `${dayMenu.label} Lunch`,
        title: dayMenu.lunch.description,
        detail: "Salad first + bottom-scoop oil, then a 10–15 min Post-Lunch Sun Walk.",
        ctaLabel: "Log Lunch",
        targetTab: "fuel",
      };
    }
    if (log.meals.lunch.logged && !log.postLunchSunWalk && mins <= timeToMinutes("15:30")) {
      return {
        badge: "Post-Lunch Sun Walk",
        title: "Take a 10–15 min walk in sunlight",
        detail: "Helps glucose handling, Vitamin D, and keeps campus steps effortless.",
        ctaLabel: "Check Off Walk",
        targetTab: "move",
      };
    }
    if (studioMission && studioMission.completedSteps < studioMission.totalSteps) {
      return {
        badge: "FirstPrinciples Sprint",
        title: studioMission.currentTitle,
        detail: `${studioMission.totalSteps - studioMission.completedSteps} studio steps left today · Stand breaks logged: ${log.work.standBreaks}/6.`,
        ctaLabel: "Open Studio",
        targetTab: "studio",
      };
    }
    if (log.waterMl < 1500) {
      return {
        badge: "Hydration Check",
        title: `${log.waterMl} / ${settings.targets.waterMl} ml logged`,
        detail: "Add a +500 ml bottle before evening pool & workout.",
        ctaLabel: "Add Water",
        targetTab: "fuel",
      };
    }
  }

  // Evening Pool & Snack (17:00 - 18:10)
  if (mins >= timeToMinutes("17:00") && mins < timeToMinutes("18:10")) {
    if (!log.play.poolDone) {
      return {
        badge: `Evening Pool (${settings.schedule.eveningPool})`,
        title: "Unwind at pool — keep hangout drink unsweetened",
        detail: `Today's mess snack is ${dayMenu.eveningSnack.description}. Swap with clean room fuel if needed.`,
        ctaLabel: "Log Pool / Snack",
        targetTab: "today",
      };
    }
  }

  // Workout / Cardio Window (18:10 - 19:30)
  if (mins >= timeToMinutes("18:10") && mins < timeToMinutes("19:45") && !workoutCompleted) {
    const label =
      template === "full_body"
        ? "Full-Body Strength (3 sets)"
        : template === "core_mobility"
          ? "Core & Mobility Circuit (45s/30s)"
          : template === "cardio_day"
            ? "Cardio Day — Brisk Walk / Stairs"
            : "Rest / Sunday 6 km Market Walk";
    return {
      badge: `Move (${settings.schedule.workout})`,
      title: label,
      detail: "Previous session numbers are inline so you can progress one rep at a time.",
      ctaLabel: "Open Move",
      targetTab: "move",
    };
  }

  // Dinner Window (19:45 - 20:30)
  if (mins >= timeToMinutes("19:45") && mins < timeToMinutes("20:45") && !log.meals.dinner.logged) {
    return {
      badge: `${dayMenu.label} Dinner`,
      title: dayMenu.dinner.description,
      detail: dayMenu.dinner.isSpecialDinner
        ? "Special Dinner pre-load: water/fruit first, veg/protein first, cap grain."
        : dayMenu.dinner.noSaladFlag
          ? "No mess salad tonight — bring cucumber/muli/fruit."
          : "Keep dinner light, then take a 10–15 min Post-Dinner Walk.",
      ctaLabel: "Log Dinner",
      targetTab: "fuel",
    };
  }

  // Light Study Window (20:15 - 21:15)
  if (mins >= timeToMinutes("20:15") && mins < timeToMinutes("21:15")) {
    return {
      badge: `Light Study (${settings.schedule.lightStudy})`,
      title:
        studioMission && studioMission.completedSteps < studioMission.totalSteps
          ? studioMission.currentTitle
          : "60-min capped Light Study / Research block",
      detail: `Logged ${log.work.studyMinutes} / ${settings.schedule.lightStudyCapMin} min cap — wrap cleanly at 21:15 to protect Me Time.`,
      ctaLabel: "Start Study Timer",
      targetTab: "today",
    };
  }

  // Protected Me Time & Wind Down (21:15 onward)
  if (mins >= timeToMinutes("21:15")) {
    if (mins >= timeToMinutes("22:45") && !log.sleep.screenDimmed) {
      return {
        badge: "22:45 Wind-Down",
        title: "Dim screens & skip late-night snacks",
        detail: `Target bedtime ${settings.targets.bedtime} for ${settings.targets.sleepMinHrs}–${settings.targets.sleepMaxHrs}h recovery.`,
        ctaLabel: "Check Wind-Down",
        targetTab: "today",
      };
    }
    return {
      badge: `Protected Me Time (${settings.schedule.protectedMeTime})`,
      title: "Step away from study — honor uninterrupted downtime",
      detail: "Watch, game, call home, read, or rest guilt-free before 22:45 screen dim.",
      ctaLabel: "Log Me Time",
      targetTab: "today",
    };
  }

  // Fallback
  return {
    badge: "Daily Rhythm",
    title: "Choose any remaining anchor in any order",
    detail: `Hydration: ${log.waterMl} ml · Steps: ${log.steps.toLocaleString()} · Keep the day steady.`,
    ctaLabel: "View Today",
    targetTab: "today",
  };
}

import type {
  DailyLog,
  DayMessMenu,
  DayMode,
  DayPulseSettings,
  EquipmentPreset,
  LoadUnit,
  MealLog,
  MealSlot,
  PortionLookup,
  WeekdayKey,
  WorkoutExercise,
  WorkoutSession,
  WorkoutTemplateType,
} from "./types";

export const SICK_DIET_MEALS: Record<MealSlot, string> = {
  breakfast: "Light daliya / khichdi + milk",
  lunch: "Moong dal + khichdi",
  dinner: "Boiled rice + light moong dal",
};

export const DEFAULT_PORTION_LOOKUP: PortionLookup = {
  rotiKcal: 85,
  rotiProteinG: 3,
  riceKatoriKcal: 155,
  riceKatoriProteinG: 3,
  dalKatoriKcal: 130,
  dalKatoriProteinG: 7,
  sabziKatoriKcal: 105,
  sabziKatoriProteinG: 2.5,
  breakfastBaseKcal: 260,
  breakfastBaseProteinG: 8,
  milkCupKcal: 115,
  milkCupProteinG: 6,
  sweetKcal: 175,
  friedItemKcal: 145,
  bottomScoopSavedKcal: 45,
  picklePapadKcal: 35,
  sickMealKcal: 310,
  sickMealProteinG: 11,
};

export const DEFAULT_MESS_MENU: Record<WeekdayKey, DayMessMenu> = {
  mon: {
    weekday: "mon",
    label: "Monday",
    breakfast: {
      description: "Poha + bhujia + jalebi + fruit + 200 ml milk/tea",
      items: ["Poha", "Bhujia", "Jalebi", "Fruit", "200 ml milk/tea"],
      tag: "yellow",
    },
    lunch: {
      description: "Kala chana curry + Veg 1 + boondi raita",
      items: ["Kala chana curry", "Veg 1", "Boondi raita"],
      tag: "green",
    },
    dinner: {
      description: "Dal tadka + Mix veg 1 + plain rice + gulab jamun",
      items: ["Dal tadka", "Mix veg 1", "Plain rice", "Gulab jamun"],
      tag: "yellow",
    },
    eveningSnack: { description: "Biscuits + coffee", tag: "red" },
  },
  tue: {
    weekday: "tue",
    label: "Tuesday",
    breakfast: {
      description: "Aloo/pyaz parantha + curd + banana + milk/tea",
      items: ["Aloo/pyaz parantha", "Curd", "Banana", "Milk/tea"],
      tag: "yellow",
    },
    lunch: {
      description: "Chana dal fry + Veg 1 + raita + fryums",
      items: ["Chana dal fry", "Veg 1", "Raita", "Fryums"],
      tag: "green",
    },
    dinner: {
      description: "Kadhai paneer + Veg 1 + jeera rice + seviyan",
      items: ["Kadhai paneer", "Veg 1", "Jeera rice", "Seviyan"],
      tag: "yellow",
    },
    eveningSnack: { description: "Macaroni + tea", tag: "red" },
  },
  wed: {
    weekday: "wed",
    label: "Wednesday",
    breakfast: {
      description: "Idli sambhar + coconut/tomato chutney + fruit + milk/tea",
      items: ["Idli sambhar", "Coconut/tomato chutney", "Fruit", "Milk/tea"],
      tag: "green",
    },
    lunch: {
      description: "Chole + Veg 2 + raita",
      items: ["Chole", "Veg 2", "Raita"],
      tag: "green",
    },
    dinner: {
      description: "Arhar dal + dum aloo + plain rice + kheer",
      items: ["Arhar dal", "Dum aloo", "Plain rice", "Kheer"],
      tag: "yellow",
      noSaladFlag: true,
    },
    eveningSnack: { description: "Samosa + chutney + tea", tag: "red" },
  },
  thu: {
    weekday: "thu",
    label: "Thursday",
    breakfast: {
      description: "Plain paratha + paneer bhurji + pickle + banana + milk/tea",
      items: ["Plain paratha", "Paneer bhurji", "Pickle", "Banana", "Milk/tea"],
      tag: "green",
    },
    lunch: {
      description: "Arhar dal + Veg 1 + veg biryani + salan + raita",
      items: ["Arhar dal", "Veg 1", "Veg biryani", "Salan", "Raita"],
      tag: "yellow",
    },
    dinner: {
      description: "Special Dinner",
      items: ["Special Dinner"],
      tag: "red",
      isSpecialDinner: true,
    },
    eveningSnack: { description: "Biscuits + coffee", tag: "red" },
  },
  fri: {
    weekday: "fri",
    label: "Friday",
    breakfast: {
      description: "Mix paratha + curd + banana + milk/tea",
      items: ["Mix paratha", "Curd", "Banana", "Milk/tea"],
      tag: "yellow",
    },
    lunch: {
      description: "Kadhi pakoda + Veg 2 + plain rice + fryums",
      items: ["Kadhi pakoda", "Veg 2", "Plain rice", "Fryums"],
      tag: "yellow",
    },
    dinner: {
      description: "Dal makhni + Veg 1 + plain rice + gulab jamun",
      items: ["Dal makhni", "Veg 1", "Plain rice", "Gulab jamun"],
      tag: "red",
    },
    eveningSnack: { description: "Pasta + tea", tag: "red" },
  },
  sat: {
    weekday: "sat",
    label: "Saturday",
    breakfast: {
      description: "Vada/uttapam + chutneys + fruit + milk/tea",
      items: ["Vada/uttapam", "Chutneys", "Fruit", "Milk/tea"],
      tag: "yellow",
    },
    lunch: {
      description: "Rajma + Mix veg + raita + jeera rice",
      items: ["Rajma", "Mix veg", "Raita", "Jeera rice"],
      tag: "green",
    },
    dinner: {
      description: "Dal fry + Veg 3 + plain rice + jalebi",
      items: ["Dal fry", "Veg 3", "Plain rice", "Jalebi"],
      tag: "yellow",
    },
    eveningSnack: { description: "Chana masala + coffee", tag: "green" },
  },
  sun: {
    weekday: "sun",
    label: "Sunday",
    breakfast: {
      description: "Pindi chole bhature + mirch/pyaz salad + milk/tea",
      items: ["Pindi chole bhature", "Mirch/pyaz salad", "Milk/tea"],
      tag: "red",
    },
    lunch: {
      description: "Moong-chana dal tadka + Veg 3 + raita + plain rice",
      items: ["Moong-chana dal tadka", "Veg 3", "Raita", "Plain rice"],
      tag: "green",
    },
    dinner: {
      description: "Soya chaap + Veg 3 + lemon rice + seviyan",
      items: ["Soya chaap", "Veg 3", "Lemon rice", "Seviyan"],
      tag: "yellow",
    },
    eveningSnack: { description: "Namkeen + tea", tag: "red" },
  },
};

export interface RoomFuelChip {
  id: string;
  label: string;
  estKcal: number;
  estProteinG: number;
  isCleanSwap: boolean;
  requiresNoFridgeCheck?: boolean;
  requiresSoakAndMedGap?: boolean;
}

export const ROOM_FUEL_CHIPS: RoomFuelChip[] = [
  { id: "chana", label: "Roasted chana (35 g)", estKcal: 130, estProteinG: 7, isCleanSwap: true },
  { id: "sattu", label: "Sattu + lemon water", estKcal: 140, estProteinG: 8, isCleanSwap: true },
  { id: "protein", label: "Whey/Plant protein (1 scoop)", estKcal: 125, estProteinG: 24, isCleanSwap: true },
  { id: "muesli", label: "Kellogg's 0% Added Sugar muesli (40 g)", estKcal: 150, estProteinG: 4, isCleanSwap: true },
  { id: "fruit", label: "Whole fruit (guava/apple/orange/pear)", estKcal: 80, estProteinG: 1, isCleanSwap: true },
  {
    id: "milk_chaach",
    label: "Fresh toned/double-toned pouch milk or jeera chaach",
    estKcal: 110,
    estProteinG: 6,
    isCleanSwap: true,
    requiresNoFridgeCheck: true,
  },
  { id: "nuts_alsi", label: "Ground alsi + almonds + walnuts", estKcal: 145, estProteinG: 4, isCleanSwap: true },
  {
    id: "fiber_seeds",
    label: "Pre-soaked chia (1 tbsp) / sabja (1 tsp) / isabgol (½–1 tsp)",
    estKcal: 60,
    estProteinG: 2,
    isCleanSwap: true,
    requiresSoakAndMedGap: true,
  },
];

export const ME_TIME_TAGS = ["Watch", "Game", "Friends/Call home", "Reading", "Rest"] as const;

export const CARDIO_OPTIONS = [
  { type: "brisk_walk", label: "Brisk Walk", metEasy: 3.5, metBrisk: 4.5 },
  { type: "stair_intervals", label: "Stair Intervals", metEasy: 6.0, metBrisk: 8.0 },
  { type: "walk_jog", label: "Walk-Jog", metEasy: 5.5, metBrisk: 7.5 },
  { type: "sun_walk", label: "Post-Lunch Sun Walk", metEasy: 3.2, metBrisk: 4.2 },
  { type: "dinner_walk", label: "Post-Dinner Walk", metEasy: 3.0, metBrisk: 4.0 },
  { type: "market_walk", label: "Sunday 6 km Market Walk", metEasy: 3.8, metBrisk: 4.8 },
] as const;

export function createDefaultSettings(): DayPulseSettings {
  return {
    key: "profile",
    startDate: "2027-01-04",
    baselineWeightKg: 95,
    heightCm: 178,
    age: 24,
    weightMilestoneKg: 90.2,
    waistTargetCm: 89,
    defaultMode: "campus",
    landingPreference: "auto",
    targets: {
      kcalMin: 1850,
      kcalMax: 1950,
      proteinMinG: 80,
      proteinMaxG: 95,
      waterMl: 3250,
      waterMinMl: 3000,
      waterMaxMl: 3500,
      campusStepsMin: 8500,
      campusStepsMax: 9500,
      campusStepsStretch: 10000,
      breakStepsMin: 4500,
      breakStepsMax: 5000,
      sleepMinHrs: 7.5,
      sleepMaxHrs: 8.5,
      bedtime: "23:00",
      wakeTime: "07:30",
      oilGoalG: 15,
    },
    schedule: {
      collegeBlock1: "10:00–13:00",
      collegeBlock2: "14:00–17:00",
      eveningPool: "17:20–18:05",
      workout: "18:10–18:50",
      lightStudy: "20:15–21:15",
      lightStudyCapMin: 60,
      protectedMeTime: "21:15–22:45",
    },
    messMenu: structuredClone(DEFAULT_MESS_MENU),
    portionLookup: { ...DEFAULT_PORTION_LOOKUP },
    customHabits: [
      {
        id: "scalp_routine",
        label: "Topical scalp routine",
        kind: "scalp",
        enabled: true,
        note: "Applied / Gentle wash / Anti-dandruff wash (target 1–2×/wk)",
      },
      {
        id: "avoided_alcohol",
        label: "Avoided alcohol",
        kind: "boolean",
        enabled: true,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyMeal(slot: MealSlot): MealLog {
  const defaultTimes: Record<MealSlot, string> = {
    breakfast: "08:20",
    lunch: "13:15",
    dinner: "20:00",
  };
  return {
    logged: false,
    loggedTime: defaultTimes[slot],
    isSickDiet: false,
    items: [],
    rotis: slot === "breakfast" ? 0 : 2.5,
    riceKatori: slot === "breakfast" ? 0 : 1.5,
    dalKatori: slot === "breakfast" ? 0 : 1.5,
    sabziKatori: slot === "breakfast" ? 0 : 1,
    saladFirst: false,
    bottomScooped: false,
    skippedFried: false,
    skippedPicklePapad: false,
    skippedSweet: false,
    specialPreload: {
      waterFruitFirst: false,
      vegProteinFirst: false,
      cappedGrain: false,
      skippedStartersDessert: false,
    },
    estKcal: 0,
    estProteinG: 0,
    manualKcal: null,
    manualProteinG: null,
  };
}

export function createEmptyDailyLog(date: string, mode: DayMode = "campus"): DailyLog {
  return {
    date,
    mode,
    sleep: {
      bedtime: "23:00",
      wakeTime: "07:30",
      durationMin: 0,
      quality: null,
      screenDimmed: false,
      noLateSnack: false,
      morningWaterStretch: false,
    },
    waterMl: 0,
    waterHistory: [],
    urineColor: null,
    steps: 0,
    meals: {
      breakfast: createEmptyMeal("breakfast"),
      lunch: createEmptyMeal("lunch"),
      dinner: createEmptyMeal("dinner"),
    },
    snacks: [],
    drinks: [],
    cardio: [],
    postLunchSunWalk: false,
    postDinnerWalk: false,
    work: {
      collegeBlock1: false,
      collegeBlock2: false,
      block1Focus: "Classes",
      block2Focus: "M.Tech Thesis / QML",
      standBreaks: 0,
      studyMinutes: 0,
      studyNote: "",
    },
    play: {
      poolDone: false,
      poolMinutes: 45,
      poolDrinkClean: null,
      meTimeDone: false,
      meTimeMinutes: 90,
      meTimeTags: [],
      mood: null,
    },
    habits: {
      scalpApplied: false,
      scalpWashType: "none",
      avoidedAlcohol: false,
      customChecks: {},
    },
    updatedAt: new Date().toISOString(),
  };
}

export function getWorkoutTemplateForWeekday(weekday: WeekdayKey): WorkoutTemplateType {
  if (weekday === "mon" || weekday === "wed" || weekday === "fri") return "full_body";
  if (weekday === "sat") return "core_mobility";
  if (weekday === "tue" || weekday === "thu") return "cardio_day";
  return "rest_market";
}

function presetUnit(preset: EquipmentPreset): { unit: LoadUnit; load: string } {
  switch (preset) {
    case "dumbbells":
      return { unit: "kg", load: "7.5" };
    case "bands":
      return { unit: "band", load: "Medium" };
    case "bottles":
      return { unit: "1L/2L bottle", load: "2L" };
    default:
      return { unit: "BW", load: "BW" };
  }
}

export function buildWorkoutExercises(
  template: WorkoutTemplateType,
  preset: EquipmentPreset
): WorkoutExercise[] {
  const def = presetUnit(preset);
  if (template === "full_body") {
    const names = [
      { id: "squat", name: "Goblet / Chair Squat", reps: "12", usesLoad: true },
      { id: "pushup", name: "Incline / Floor Push-up", reps: "10", usesLoad: false },
      { id: "row", name: "One-arm DB / Towel Row", reps: "12/side", usesLoad: true },
      { id: "rdl", name: "RDL / Hip Hinge", reps: "12", usesLoad: true },
      { id: "ohp", name: "Overhead Press / Bottle Raise", reps: "12", usesLoad: true },
      { id: "bridge", name: "Glute Bridge", reps: "15", usesLoad: false },
      { id: "plank", name: "Plank", reps: "45s", usesLoad: false },
    ];
    return names.map((ex) => ({
      id: ex.id,
      name: ex.name,
      sets: [0, 1, 2].map(() => ({
        reps: ex.reps,
        load: ex.usesLoad ? def.load : "BW",
        unit: ex.usesLoad ? def.unit : "BW",
        rpe: null,
        completed: false,
      })),
    }));
  }

  if (template === "core_mobility") {
    const circuit = [
      { id: "dead_bug", name: "Dead Bug", reps: "45s" },
      { id: "step_lunge", name: "Step-Back Lunge", reps: "45s" },
      { id: "incline_pushup", name: "Incline Push-up", reps: "45s" },
      { id: "side_plank", name: "Side Plank", reps: "45s" },
      { id: "wall_sit", name: "Wall Sit", reps: "45s" },
    ];
    return circuit.map((ex) => ({
      id: ex.id,
      name: ex.name,
      sets: [0, 1, 2].map(() => ({
        reps: ex.reps,
        load: "BW",
        unit: "BW" as LoadUnit,
        rpe: null,
        completed: false,
      })),
    }));
  }

  return [];
}

export function createWorkoutSession(
  date: string,
  weekday: WeekdayKey,
  preset: EquipmentPreset = "bodyweight"
): WorkoutSession {
  const templateType = getWorkoutTemplateForWeekday(weekday);
  return {
    date,
    templateType,
    equipmentPreset: preset,
    exercises: buildWorkoutExercises(templateType, preset),
    stretch10MinDone: false,
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

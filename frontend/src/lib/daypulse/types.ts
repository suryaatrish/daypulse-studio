export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type MealSlot = "breakfast" | "lunch" | "dinner";
export type MealTag = "green" | "yellow" | "red";
export type DayMode = "campus" | "break";
export type LandingPreference = "auto" | "daypulse" | "studio";
export type LoadUnit = "BW" | "kg" | "band" | "1L/2L bottle";
export type EquipmentPreset = "bodyweight" | "dumbbells" | "bands" | "bottles";
export type WorkoutTemplateType = "full_body" | "core_mobility" | "cardio_day" | "rest_market";
export type CardioType =
  | "brisk_walk"
  | "stair_intervals"
  | "walk_jog"
  | "sun_walk"
  | "dinner_walk"
  | "market_walk";

export interface MessMealSpec {
  description: string;
  items: string[];
  tag: MealTag;
  noSaladFlag?: boolean;
  isSpecialDinner?: boolean;
}

export interface DayMessMenu {
  weekday: WeekdayKey;
  label: string;
  breakfast: MessMealSpec;
  lunch: MessMealSpec;
  dinner: MessMealSpec;
  eveningSnack: {
    description: string;
    tag: MealTag;
  };
}

export interface PortionLookup {
  rotiKcal: number;
  rotiProteinG: number;
  riceKatoriKcal: number;
  riceKatoriProteinG: number;
  dalKatoriKcal: number;
  dalKatoriProteinG: number;
  sabziKatoriKcal: number;
  sabziKatoriProteinG: number;
  breakfastBaseKcal: number;
  breakfastBaseProteinG: number;
  milkCupKcal: number;
  milkCupProteinG: number;
  sweetKcal: number;
  friedItemKcal: number;
  bottomScoopSavedKcal: number;
  picklePapadKcal: number;
  sickMealKcal: number;
  sickMealProteinG: number;
}

export interface CustomHabitDef {
  id: string;
  label: string;
  kind: "scalp" | "boolean";
  enabled: boolean;
  note?: string;
}

export interface DayPulseSettings {
  key: "profile";
  startDate: string; // YYYY-MM-DD, default 2027-01-04
  baselineWeightKg: number;
  heightCm: number;
  age: number;
  weightMilestoneKg: number;
  waistTargetCm: number;
  defaultMode: DayMode;
  landingPreference: LandingPreference;
  targets: {
    kcalMin: number;
    kcalMax: number;
    proteinMinG: number;
    proteinMaxG: number;
    waterMl: number;
    waterMinMl: number;
    waterMaxMl: number;
    campusStepsMin: number;
    campusStepsMax: number;
    campusStepsStretch: number;
    breakStepsMin: number;
    breakStepsMax: number;
    sleepMinHrs: number;
    sleepMaxHrs: number;
    bedtime: string;
    wakeTime: string;
    oilGoalG: number;
  };
  schedule: {
    collegeBlock1: string;
    collegeBlock2: string;
    eveningPool: string;
    workout: string;
    lightStudy: string;
    lightStudyCapMin: number;
    protectedMeTime: string;
  };
  messMenu: Record<WeekdayKey, DayMessMenu>;
  portionLookup: PortionLookup;
  customHabits: CustomHabitDef[];
  updatedAt: string;
}

export interface SleepLog {
  bedtime: string;
  wakeTime: string;
  durationMin: number;
  quality: number | null; // 1-5
  screenDimmed: boolean;
  noLateSnack: boolean;
  morningWaterStretch: boolean;
}

export interface SpecialDinnerChecklist {
  waterFruitFirst: boolean;
  vegProteinFirst: boolean;
  cappedGrain: boolean;
  skippedStartersDessert: boolean;
}

export interface MealLog {
  logged: boolean;
  loggedTime: string; // HH:mm
  isSickDiet: boolean;
  items: string[];
  rotis: number;
  riceKatori: number;
  dalKatori: number;
  sabziKatori: number;
  saladFirst: boolean;
  bottomScooped: boolean;
  skippedFried: boolean;
  skippedPicklePapad: boolean;
  skippedSweet: boolean;
  specialPreload?: SpecialDinnerChecklist;
  estKcal: number;
  estProteinG: number;
  manualKcal?: number | null;
  manualProteinG?: number | null;
}

export interface SnackEntry {
  id: string;
  time: string;
  label: string;
  isCleanSwap: boolean;
  estKcal: number;
  estProteinG: number;
  boiledFinishedCheck?: boolean;
  soaked300mlCheck?: boolean;
  medGapStartedAtIso?: string;
}

export interface DrinkEntry {
  id: string;
  time: string;
  type: "chai" | "coffee";
  sugar: "none" | "less" | "full";
  mealGapOk: boolean;
  afterCutoff: boolean;
  nearMeal?: "lunch" | "dinner" | null;
}

export interface CardioEntry {
  id: string;
  type: CardioType;
  minutes: number;
  distanceKm: number;
  pace: "easy" | "brisk";
  estKcal: number;
}

export interface WorkLog {
  collegeBlock1: boolean;
  collegeBlock2: boolean;
  block1Focus: "Classes" | "M.Tech Thesis / QML" | "FirstPrinciples Sprint";
  block2Focus: "Classes" | "M.Tech Thesis / QML" | "FirstPrinciples Sprint";
  standBreaks: number;
  studyMinutes: number;
  studyNote: string;
}

export interface PlayLog {
  poolDone: boolean;
  poolMinutes: number;
  poolDrinkClean: boolean | null;
  meTimeDone: boolean;
  meTimeMinutes: number;
  meTimeTags: string[];
  mood: number | null; // 1-5
}

export interface DailyHabitLog {
  scalpApplied: boolean;
  scalpWashType: "none" | "gentle" | "anti_dandruff";
  avoidedAlcohol: boolean;
  customChecks: Record<string, boolean>;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  mode: DayMode;
  sleep: SleepLog;
  waterMl: number;
  waterHistory: number[];
  urineColor: "pale" | "dark" | null;
  steps: number;
  meals: Record<MealSlot, MealLog>;
  snacks: SnackEntry[];
  drinks: DrinkEntry[];
  cardio: CardioEntry[];
  postLunchSunWalk: boolean;
  postDinnerWalk: boolean;
  work: WorkLog;
  play: PlayLog;
  habits: DailyHabitLog;
  updatedAt: string;
}

export interface ExerciseSet {
  reps: string;
  load: string;
  unit: LoadUnit;
  rpe?: number | null;
  completed: boolean;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  sets: ExerciseSet[];
}

export interface WorkoutSession {
  date: string; // YYYY-MM-DD
  templateType: WorkoutTemplateType;
  equipmentPreset: EquipmentPreset;
  exercises: WorkoutExercise[];
  stretch10MinDone: boolean;
  notes: string;
  updatedAt: string;
}

export interface BiometricEntry {
  date: string; // YYYY-MM-DD
  weightKg?: number | null;
  waistCm?: number | null;
  notes: string;
  updatedAt: string;
}

export interface StudioMissionCache {
  key: "today";
  date: string;
  completedSteps: number;
  totalSteps: number;
  currentTitle: string;
  currentHref: string;
  currentMinutes: number;
  updatedAt: string;
}

export interface DayPulseBackupPayload {
  version: 1;
  app: "DayPulse";
  exportedAt: string;
  settings: DayPulseSettings;
  dailyLogs: DailyLog[];
  workoutSessions: WorkoutSession[];
  biometrics: BiometricEntry[];
}

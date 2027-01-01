import { getCurrentTimeHHmm } from "./date";
import { evaluateDrinkTiming } from "./nutrition";
import type { DrinkEntry, MealLog, SnackEntry } from "./types";

export interface ParsedFoodResult {
  mealPatch: Partial<MealLog>;
  extraItems: string[];
  snacks: SnackEntry[];
  drinks: DrinkEntry[];
  summary: string;
}

function normalizeFractions(text: string): string {
  return text
    .replace(/½/g, "0.5")
    .replace(/¼/g, "0.25")
    .replace(/¾/g, "0.75")
    .replace(/\bhalf\b/gi, "0.5")
    .replace(/\bquarter\b/gi, "0.25")
    .replace(/\bone\b/gi, "1")
    .replace(/\btwo\b/gi, "2")
    .replace(/\bthree\b/gi, "3")
    .replace(/\bfour\b/gi, "4")
    .replace(/\bfive\b/gi, "5")
    .replace(/\bsix\b/gi, "6");
}

function extractQtyBefore(text: string, pattern: RegExp): number | null {
  const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:katori|katoris|bowl|bowls|cup|cups|scoop|scoops|piece|pieces|pc|pcs|plate|plates|glass|glasses|tbsp|tsp)?\\s*(?:of\\s+)?(?:${pattern.source})`, "i");
  const m = text.match(re);
  if (m) return Number(m[1]);
  if (pattern.test(text)) return 1;
  return null;
}

function extractTimeHHmm(text: string): string | null {
  const m24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  }
  const m12 = text.match(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = m12[2] || "00";
    const ap = m12[3].toLowerCase();
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${min}`;
  }
  return null;
}

const CUSTOM_SNACK_DICT: Array<{
  pattern: RegExp;
  label: string;
  kcalPerUnit: number;
  proteinPerUnit: number;
  isCleanSwap: boolean;
}> = [
  { pattern: /boiled\s+eggs?|eggs?|anda/i, label: "Boiled egg", kcalPerUnit: 72, proteinPerUnit: 6, isCleanSwap: true },
  { pattern: /omelette|omlette/i, label: "Omelette", kcalPerUnit: 170, proteinPerUnit: 12, isCleanSwap: true },
  { pattern: /whey|plant\s+protein|protein\s+shake|protein\s+scoop/i, label: "Whey/Plant protein (1 scoop)", kcalPerUnit: 125, proteinPerUnit: 24, isCleanSwap: true },
  { pattern: /roasted\s+chana|bhuna\s+chana/i, label: "Roasted chana (35 g)", kcalPerUnit: 130, proteinPerUnit: 7, isCleanSwap: true },
  { pattern: /sattu/i, label: "Sattu + lemon water", kcalPerUnit: 140, proteinPerUnit: 8, isCleanSwap: true },
  { pattern: /muesli|oats/i, label: "Muesli / Oats (40 g)", kcalPerUnit: 150, proteinPerUnit: 4, isCleanSwap: true },
  { pattern: /banana|kela/i, label: "Banana", kcalPerUnit: 95, proteinPerUnit: 1, isCleanSwap: true },
  { pattern: /apple|guava|orange|pear|papaya|fruit/i, label: "Whole fruit", kcalPerUnit: 80, proteinPerUnit: 1, isCleanSwap: true },
  { pattern: /chaach|buttermilk|lassi|milk|doodh/i, label: "Milk / Jeera chaach", kcalPerUnit: 110, proteinPerUnit: 6, isCleanSwap: true },
  { pattern: /curd|dahi/i, label: "Curd / Dahi (katori)", kcalPerUnit: 95, proteinPerUnit: 5, isCleanSwap: true },
  { pattern: /almonds?|walnuts?|alsi|flax|nuts?|peanuts?|moongfali/i, label: "Alsi + nuts", kcalPerUnit: 145, proteinPerUnit: 4, isCleanSwap: true },
  { pattern: /chia|sabja|isabgol/i, label: "Pre-soaked chia / sabja / isabgol", kcalPerUnit: 60, proteinPerUnit: 2, isCleanSwap: true },
  { pattern: /samosa/i, label: "Samosa", kcalPerUnit: 240, proteinPerUnit: 4, isCleanSwap: false },
  { pattern: /maggi|noodles|chowmein/i, label: "Maggi / Noodles", kcalPerUnit: 310, proteinPerUnit: 7, isCleanSwap: false },
  { pattern: /pasta|macaroni/i, label: "Pasta / Macaroni", kcalPerUnit: 260, proteinPerUnit: 7, isCleanSwap: false },
  { pattern: /biscuits?|cookies?/i, label: "Biscuits", kcalPerUnit: 140, proteinPerUnit: 2, isCleanSwap: false },
  { pattern: /namkeen|bhujia|chips|kurkure/i, label: "Namkeen / Chips", kcalPerUnit: 180, proteinPerUnit: 3, isCleanSwap: false },
  { pattern: /jalebi|gulab\s+jamun|kheer|seviyan|ladoo|barfi|sweet|mithai|ice\s+cream/i, label: "Sweet / Dessert", kcalPerUnit: 185, proteinPerUnit: 3, isCleanSwap: false },
  { pattern: /paneer\s+tikka|paneer/i, label: "Paneer serving", kcalPerUnit: 180, proteinPerUnit: 12, isCleanSwap: true },
  { pattern: /soya\s+chunks|soya\s+chaap/i, label: "Soya serving", kcalPerUnit: 170, proteinPerUnit: 16, isCleanSwap: true },
  { pattern: /chicken/i, label: "Chicken serving", kcalPerUnit: 210, proteinPerUnit: 25, isCleanSwap: true },
  { pattern: /momos?/i, label: "Momos (plate)", kcalPerUnit: 280, proteinPerUnit: 9, isCleanSwap: false },
  { pattern: /burger|pizza|sandwich|roll|patty|patties/i, label: "Fast food / Canteen item", kcalPerUnit: 320, proteinPerUnit: 9, isCleanSwap: false },
  { pattern: /cold\s+drink|coke|pepsi|sprite|frooti|maaza|soda/i, label: "Sugary cold drink", kcalPerUnit: 140, proteinPerUnit: 0, isCleanSwap: false },
];

export function parseCustomFoodText(
  rawText: string,
  lunchTime = "13:15",
  dinnerTime = "20:00"
): ParsedFoodResult {
  const cleaned = normalizeFractions(rawText.trim());
  const lower = cleaned.toLowerCase();
  const mealPatch: Partial<MealLog> = {};
  const extraItems: string[] = [];
  const snacks: SnackEntry[] = [];
  const drinks: DrinkEntry[] = [];
  const summaryParts: string[] = [];
  const time = extractTimeHHmm(cleaned) || getCurrentTimeHHmm();

  // 1. Meal portion counters (uncapped!)
  const rotis = extractQtyBefore(cleaned, /rotis?|chapatis?|phulkas?|parathas?|paranthas?|naans?/i);
  if (rotis !== null && !/skip(?:ped)?\s+(?:roti|paratha|parantha)/i.test(lower)) {
    mealPatch.rotis = rotis;
    summaryParts.push(`${rotis} roti/paratha`);
  }

  const rice = extractQtyBefore(cleaned, /(?:plain\s+|jeera\s+|lemon\s+)?rice|chawal|biryani|pulao/i);
  if (rice !== null && !/skip(?:ped)?\s+(?:rice|biryani)/i.test(lower)) {
    mealPatch.riceKatori = rice;
    summaryParts.push(`${rice} rice`);
  }

  const dal = extractQtyBefore(cleaned, /dal(?:\s+tadka|\s+fry|\s+makhni)?|chana(?:\s+curry|\s+masala)?|rajma|chole|sambhar|kadhi/i);
  if (dal !== null && !/roasted\s+chana/i.test(lower)) {
    mealPatch.dalKatori = dal;
    summaryParts.push(`${dal} dal/legume`);
  }

  const sabzi = extractQtyBefore(cleaned, /sabzi|sabji|veg\s*\d?|mix\s+veg|dum\s+aloo|bhindi|aloo\s+gobi|paneer\s+bhurji|kadhai\s+paneer/i);
  if (sabzi !== null) {
    mealPatch.sabziKatori = sabzi;
    summaryParts.push(`${sabzi} sabzi`);
  }

  // 2. Mess Edit flags
  if (/salad\s*first|ate\s+salad|with\s+salad|cucumber|muli/i.test(lower)) {
    mealPatch.saladFirst = true;
    summaryParts.push("salad first");
  }
  if (/bottom[\s-]*scoop|drained\s+oil|less\s+oil/i.test(lower)) {
    mealPatch.bottomScooped = true;
    summaryParts.push("bottom-scooped oil");
  }
  if (/blot(?:ted)?|skip(?:ped)?\s+(?:fried|vada|bhature|pakoda|boondi|salan|fryums|papad)/i.test(lower)) {
    mealPatch.skippedFried = true;
    summaryParts.push("skipped/blotted fried");
  }
  if (/skip(?:ped)?\s+(?:pickle|achaar|papad)|no\s+(?:pickle|papad)/i.test(lower)) {
    mealPatch.skippedPicklePapad = true;
    summaryParts.push("skipped pickle/papad");
  }
  const skippedSweet = /skip(?:ped)?\s+(?:sweet|dessert|gulab\s+jamun|jalebi|kheer|seviyan)|no\s+sweet/i.test(lower);
  if (skippedSweet) {
    mealPatch.skippedSweet = true;
    summaryParts.push("skipped sweet");
  }
  if (/sick\s+diet|khichdi|daliya/i.test(lower)) {
    mealPatch.isSickDiet = true;
    summaryParts.push("sick diet");
  }

  // 3. Chai / Coffee detection
  const drinkMatch = cleaned.match(/(\d+)?\s*(?:cups?\s+(?:of\s+)?)?(chai|tea|coffee)/i);
  if (drinkMatch && !/skip(?:ped)?\s+(?:chai|tea|coffee)|no\s+(?:chai|tea|coffee)/i.test(lower)) {
    const cups = Math.max(1, Math.min(6, Number(drinkMatch[1]) || 1));
    const type = drinkMatch[2].toLowerCase() === "coffee" ? "coffee" : "chai";
    const sugar: "none" | "less" | "full" =
      /no\s+sugar|unsweetened|without\s+sugar|sugar[\s-]*free|zero\s+sugar/i.test(lower)
        ? "none"
        : /less\s+sugar|half\s+sugar|light\s+sugar/i.test(lower)
          ? "less"
          : /full\s+sugar|sweet\s+chai|with\s+sugar/i.test(lower)
            ? "full"
            : "less";
    const timing = evaluateDrinkTiming(time, lunchTime, dinnerTime);
    for (let i = 0; i < cups; i++) {
      drinks.push({
        id: `dr-${Date.now()}-${i}`,
        time,
        type,
        sugar,
        mealGapOk: timing.mealGapOk,
        afterCutoff: timing.afterCutoff,
        nearMeal: timing.nearMeal,
      });
    }
    summaryParts.push(`${cups} ${type} (${sugar} sugar)`);
  }

  // 4. Custom Snacks & Room Fuel items
  for (const item of CUSTOM_SNACK_DICT) {
    if (!item.pattern.test(cleaned)) continue;
    // Skip sweet entry if user explicitly said "skipped gulab jamun / sweet"
    if (skippedSweet && item.label === "Sweet / Dessert") continue;
    const qty = extractQtyBefore(cleaned, item.pattern) ?? 1;
    const estKcal = Math.round(item.kcalPerUnit * qty);
    const estProteinG = Math.round(item.proteinPerUnit * qty);
    const label = qty !== 1 ? `${qty}× ${item.label}` : item.label;
    snacks.push({
      id: `sn-${Date.now()}-${snacks.length}`,
      time,
      label,
      isCleanSwap: item.isCleanSwap,
      estKcal,
      estProteinG,
    });
    extraItems.push(label);
    summaryParts.push(label);
  }

  // 5. Fallback: if user typed a completely custom dish name not in dict & no counters matched, log it as a custom dish/snack
  if (summaryParts.length === 0 && cleaned.length > 1) {
    extraItems.push(rawText.trim());
    snacks.push({
      id: `sn-${Date.now()}-custom`,
      time,
      label: rawText.trim(),
      isCleanSwap: true,
      estKcal: 200,
      estProteinG: 6,
    });
    summaryParts.push(`Custom: ${rawText.trim()} (~200 kcal, edit sliders if needed)`);
  }

  return {
    mealPatch,
    extraItems,
    snacks,
    drinks,
    summary: `Parsed: ${summaryParts.join(" · ")}`,
  };
}

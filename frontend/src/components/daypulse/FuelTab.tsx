"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Coffee,
  Droplets,
  Info,
  Loader2,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Utensils,
} from "lucide-react";
import ProgressRing from "./ProgressRing";
import RangeSlider from "./RangeSlider";
import { apiFetch } from "@/lib/api";
import { getCurrentTimeHHmm, getWeekdayKey } from "@/lib/daypulse/date";
import { createEmptyMeal, ROOM_FUEL_CHIPS, SICK_DIET_MEALS } from "@/lib/daypulse/defaults";
import { parseCustomFoodText } from "@/lib/daypulse/foodParser";
import {
  estimateMealMacros,
  evaluateDrinkTiming,
  getDailyNutritionTotals,
} from "@/lib/daypulse/nutrition";
import type {
  DailyLog,
  DayPulseSettings,
  MealLog,
  MealSlot,
  MealTag,
} from "@/lib/daypulse/types";

interface FuelTabProps {
  selectedDate: string;
  log: DailyLog;
  settings: DayPulseSettings;
  onPatch: (updater: (cur: DailyLog) => DailyLog) => Promise<void>;
}

const TAG_STYLE: Record<MealTag, { bg: string; color: string; label: string }> = {
  green: { bg: "var(--accent-sage-soft)", color: "var(--accent-sage)", label: "Green" },
  yellow: { bg: "var(--accent-ochre-soft)", color: "var(--accent-ochre)", label: "Yellow" },
  red: { bg: "var(--accent-rose-soft)", color: "var(--accent-rose)", label: "Red" },
};

export default function FuelTab({
  selectedDate,
  log,
  settings,
  onPatch,
}: FuelTabProps) {
  const weekday = getWeekdayKey(selectedDate);
  const dayMenu = settings.messMenu[weekday];
  const [activeSlot, setActiveSlot] = useState<MealSlot>("breakfast");
  const [customDish, setCustomDish] = useState<string>("");
  const [smartFoodText, setSmartFoodText] = useState<string>("");
  const [smartFoodStatus, setSmartFoodStatus] = useState<string>("");
  const [voiceListening, setVoiceListening] = useState<boolean>(false);
  const [analyzingPhoto, setAnalyzingPhoto] = useState<boolean>(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const applySmartFoodText = (rawText: string) => {
    if (!rawText.trim()) return;
    const parsed = parseCustomFoodText(
      rawText,
      log.meals.lunch.loggedTime,
      log.meals.dinner.loggedTime
    );
    onPatch((cur) => {
      const prevMeal = cur.meals[activeSlot];
      const hasMealUpdates =
        Object.keys(parsed.mealPatch).length > 0 || parsed.extraItems.length > 0;
      let nextMeals = cur.meals;
      if (hasMealUpdates) {
        const mergedMeal: MealLog = {
          ...prevMeal,
          ...parsed.mealPatch,
          items: Array.from(
            new Set([
              ...(prevMeal.items.length ? prevMeal.items : mealSpec.items),
              ...parsed.extraItems,
            ])
          ),
          logged: true,
        };
        const macros = estimateMealMacros(
          mergedMeal,
          activeSlot,
          mealSpec.tag,
          settings.portionLookup
        );
        nextMeals = {
          ...cur.meals,
          [activeSlot]: {
            ...mergedMeal,
            estKcal: macros.estKcal,
            estProteinG: macros.estProteinG,
          },
        };
      }
      return {
        ...cur,
        meals: nextMeals,
        snacks: [...cur.snacks, ...parsed.snacks],
        drinks: [...cur.drinks, ...parsed.drinks],
      };
    });
    setSmartFoodStatus(parsed.summary);
    setSmartFoodText("");
    setTimeout(() => setSmartFoodStatus(""), 6000);
  };

  const toggleVoiceFoodDictation = () => {
    if (voiceListening) {
      speechRecRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setSmartFoodStatus("Voice dictation not supported in this browser — type or snap a plate photo instead.");
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    let finalSpoken = "";
    rec.onresult = (ev) => {
      let combined = "";
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i][0].transcript + " ";
      }
      finalSpoken = combined.trim();
      setSmartFoodText(finalSpoken);
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => {
      setVoiceListening(false);
      if (finalSpoken.trim()) {
        applySmartFoodText(finalSpoken);
      }
    };
    speechRecRef.current = rec;
    setVoiceListening(true);
    rec.start();
  };

  const handleMealPhotoSelected = async (file: File) => {
    setAnalyzingPhoto(true);
    setSmartFoodStatus("Analyzing plate photo with Gemini Vision...");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read image"));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("Invalid image"));
          img.onload = () => {
            const maxDim = 960;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) return reject(new Error("Canvas unavailable"));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{
        description: string;
        items: string[];
        rotis: number;
        riceKatori: number;
        dalKatori: number;
        sabziKatori: number;
        saladFirst: boolean;
        skippedFried: boolean;
        skippedSweet: boolean;
        estKcal: number;
        estProteinG: number;
      }>("/api/daypulse/analyze-meal-photo", {
        method: "POST",
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: "image/jpeg",
          mealSlot: activeSlot,
        }),
      });

      await onPatch((cur) => {
        const prevMeal = cur.meals[activeSlot];
        const nextMeal: MealLog = {
          ...prevMeal,
          logged: true,
          items: res.items.length > 0 ? res.items : prevMeal.items,
          rotis: Math.round(res.rotis * 2) / 2,
          riceKatori: Math.round(res.riceKatori * 2) / 2,
          dalKatori: Math.round(res.dalKatori * 2) / 2,
          sabziKatori: Math.round(res.sabziKatori * 2) / 2,
          saladFirst: res.saladFirst,
          skippedFried: res.skippedFried,
          skippedSweet: res.skippedSweet,
          estKcal: res.estKcal,
          estProteinG: res.estProteinG,
        };
        return {
          ...cur,
          meals: { ...cur.meals, [activeSlot]: nextMeal },
        };
      });
      setSmartFoodStatus(`Photo logged: ${res.description} (~${res.estKcal} kcal · ~${res.estProteinG}g P)`);
      setTimeout(() => setSmartFoodStatus(""), 7000);
    } catch (err) {
      setSmartFoodStatus(
        err instanceof Error ? err.message : "Could not analyze plate photo (check internet / Gemini API key)."
      );
    } finally {
      setAnalyzingPhoto(false);
    }
  };

  // Custom snack builder + inline snack edit
  const [showCustomSnack, setShowCustomSnack] = useState<boolean>(false);
  const [customSnackLabel, setCustomSnackLabel] = useState<string>("");
  const [customSnackKcal, setCustomSnackKcal] = useState<number>(150);
  const [customSnackProt, setCustomSnackProt] = useState<number>(6);
  const [customSnackClean, setCustomSnackClean] = useState<boolean>(true);
  const [editingSnackId, setEditingSnackId] = useState<string | null>(null);

  // Chai/coffee state
  const [drinkType, setDrinkType] = useState<"chai" | "coffee">("chai");
  const [drinkSugar, setDrinkSugar] = useState<"none" | "less" | "full">("none");
  const [drinkTime, setDrinkTime] = useState<string>("16:00");
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    setDrinkTime(getCurrentTimeHHmm());
    setNowMs(Date.now());
    const iv = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(iv);
  }, []);

  const mealSpec = dayMenu[activeSlot];
  const meal = log.meals[activeSlot];
  const activeItems = meal.items.length > 0 ? meal.items : mealSpec.items;
  const totals = getDailyNutritionTotals(log);

  const patchMeal = (updater: (m: MealLog) => MealLog) => {
    onPatch((cur) => {
      const prev = cur.meals[activeSlot];
      const next = updater({
        ...prev,
        items: prev.items.length ? prev.items : [...mealSpec.items],
      });
      const macros = estimateMealMacros(next, activeSlot, mealSpec.tag, settings.portionLookup);
      return {
        ...cur,
        meals: {
          ...cur.meals,
          [activeSlot]: {
            ...next,
            logged: true,
            estKcal: macros.estKcal,
            estProteinG: macros.estProteinG,
          },
        },
      };
    });
  };

  const toggleDishItem = (dish: string) => {
    patchMeal((m) => {
      const has = m.items.includes(dish);
      const nextItems = has ? m.items.filter((x) => x !== dish) : [...m.items, dish];
      return { ...m, items: nextItems };
    });
  };

  const addWater = (ml: number) =>
    onPatch((cur) => ({
      ...cur,
      waterMl: cur.waterMl + ml,
      waterHistory: [...cur.waterHistory, ml],
    }));

  const undoWater = () =>
    onPatch((cur) => {
      if (cur.waterHistory.length === 0) return cur;
      const last = cur.waterHistory[cur.waterHistory.length - 1];
      return {
        ...cur,
        waterMl: Math.max(0, cur.waterMl - last),
        waterHistory: cur.waterHistory.slice(0, -1),
      };
    });

  const addSnack = (chip: (typeof ROOM_FUEL_CHIPS)[number]) => {
    onPatch((cur) => ({
      ...cur,
      snacks: [
        ...cur.snacks,
        {
          id: `sn-${Date.now()}`,
          time: getCurrentTimeHHmm(),
          label: chip.label,
          isCleanSwap: chip.isCleanSwap,
          estKcal: chip.estKcal,
          estProteinG: chip.estProteinG,
          boiledFinishedCheck: chip.requiresNoFridgeCheck ? false : undefined,
          soaked300mlCheck: chip.requiresSoakAndMedGap ? false : undefined,
          medGapStartedAtIso: chip.requiresSoakAndMedGap
            ? new Date().toISOString()
            : undefined,
        },
      ],
    }));
  };

  const addCustomSnack = () => {
    if (!customSnackLabel.trim()) return;
    onPatch((cur) => ({
      ...cur,
      snacks: [
        ...cur.snacks,
        {
          id: `sn-${Date.now()}`,
          time: getCurrentTimeHHmm(),
          label: customSnackLabel.trim(),
          isCleanSwap: customSnackClean,
          estKcal: customSnackKcal,
          estProteinG: customSnackProt,
        },
      ],
    }));
    setCustomSnackLabel("");
    setShowCustomSnack(false);
  };

  const addMessSnack = () => {
    const isGreen = dayMenu.eveningSnack.tag === "green";
    onPatch((cur) => ({
      ...cur,
      snacks: [
        ...cur.snacks,
        {
          id: `sn-${Date.now()}`,
          time: getCurrentTimeHHmm(),
          label: `Mess: ${dayMenu.eveningSnack.description}`,
          isCleanSwap: isGreen,
          estKcal: isGreen ? 170 : 250,
          estProteinG: isGreen ? 8 : 4,
        },
      ],
    }));
  };

  const logDrink = () => {
    const timing = evaluateDrinkTiming(
      drinkTime,
      log.meals.lunch.loggedTime,
      log.meals.dinner.loggedTime
    );
    onPatch((cur) => ({
      ...cur,
      drinks: [
        ...cur.drinks,
        {
          id: `dr-${Date.now()}`,
          time: drinkTime,
          type: drinkType,
          sugar: drinkSugar,
          mealGapOk: timing.mealGapOk,
          afterCutoff: timing.afterCutoff,
          nearMeal: timing.nearMeal,
        },
      ],
    }));
  };

  const updateDrink = (
    id: string,
    patch: Partial<{ time: string; sugar: "none" | "less" | "full"; type: "chai" | "coffee" }>
  ) => {
    onPatch((cur) => ({
      ...cur,
      drinks: cur.drinks.map((d) => {
        if (d.id !== id) return d;
        const nextTime = patch.time ?? d.time;
        const timing = evaluateDrinkTiming(
          nextTime,
          cur.meals.lunch.loggedTime,
          cur.meals.dinner.loggedTime
        );
        return {
          ...d,
          ...patch,
          time: nextTime,
          mealGapOk: timing.mealGapOk,
          afterCutoff: timing.afterCutoff,
          nearMeal: timing.nearMeal,
        };
      }),
    }));
  };

  const tagStyle = TAG_STYLE[mealSpec.tag];
  const allMenuDishChoices = Array.from(new Set([...mealSpec.items, ...meal.items]));

  return (
    <div className="space-y-6">
      {/* 1. Hydration Bar + Direct Slider */}
      <section className="indie-card rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <ProgressRing
              value={log.waterMl}
              max={settings.targets.waterMl}
              size={68}
              color="var(--accent-cerulean)"
              label={`${log.waterMl}`}
              sublabel="ml"
            />
            <div className="space-y-1">
              <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
                <Droplets className="w-4 h-4" style={{ color: "var(--accent-cerulean)" }} />
                Hydration Target: {settings.targets.waterMl.toLocaleString()} ml
              </div>
              <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Range {settings.targets.waterMinMl.toLocaleString()}–{settings.targets.waterMaxMl.toLocaleString()} ml · Daily fuel ~{totals.estKcal} kcal · ~{totals.estProteinG} g protein
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                  Urine check:
                </span>
                {(["pale", "dark"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() =>
                      onPatch((cur) => ({ ...cur, urineColor: cur.urineColor === u ? null : u }))
                    }
                    className="px-2.5 py-1 rounded-md border text-[11px] font-medium capitalize"
                    style={
                      log.urineColor === u
                        ? {
                            backgroundColor:
                              u === "pale" ? "var(--accent-sage-soft)" : "var(--accent-ochre-soft)",
                            borderColor: u === "pale" ? "var(--accent-sage)" : "var(--accent-ochre)",
                            color: u === "pale" ? "var(--accent-sage)" : "var(--accent-ochre)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface-alt)",
                            borderColor: "var(--border-hairline)",
                            color: "var(--ink-muted)",
                          }
                    }
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { ml: 250, label: "+250 ml" },
              { ml: 500, label: "+500 ml" },
              { ml: 1000, label: "+1000 ml (bottle)" },
            ].map((btn) => (
              <button
                key={btn.ml}
                type="button"
                onClick={() => addWater(btn.ml)}
                className="min-h-[44px] px-3.5 rounded-lg border font-mono text-xs font-semibold transition active:scale-95"
                style={{
                  backgroundColor: "var(--accent-cerulean-soft)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--accent-cerulean)",
                }}
              >
                {btn.label}
              </button>
            ))}
            <button
              type="button"
              onClick={undoWater}
              disabled={log.waterHistory.length === 0}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1 disabled:opacity-35"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Undo
            </button>
          </div>
        </div>

        <RangeSlider
          label="Fine-Tune Water Intake (tap value to type any exact ml)"
          value={log.waterMl}
          min={0}
          max={7000}
          step={50}
          unit=" ml"
          displayValue={`${log.waterMl} ml`}
          accentColor="var(--accent-cerulean)"
          recommendedRange={[settings.targets.waterMinMl, settings.targets.waterMaxMl]}
          recommendedLabel={`Rec ${(settings.targets.waterMinMl / 1000).toFixed(1)}–${(settings.targets.waterMaxMl / 1000).toFixed(1)}L`}
          onChange={(ml) => onPatch((cur) => ({ ...cur, waterMl: ml }))}
          presets={[
            { label: "0", value: 0 },
            { label: "2L", value: 2000 },
            { label: "3.25L", value: 3250 },
            { label: "4.5L", value: 4500 },
          ]}
        />
      </section>

      {/* 1.5 Smart Natural-Language Food Parser */}
      <section
        className="indie-card rounded-xl p-4 space-y-2.5"
        style={{ borderLeftWidth: "3px", borderLeftColor: "var(--accent-sage)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
            <Sparkles className="w-4 h-4" style={{ color: "var(--accent-sage)" }} />
            Describe What You Ate — Auto-Fill Sliders &amp; Logs
          </div>
          <span className="text-[11px] font-mono capitalize" style={{ color: "var(--ink-muted)" }}>
            Target: {activeSlot}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            name="smart_food_input"
            value={smartFoodText}
            onChange={(e) => setSmartFoodText(e.target.value)}
            placeholder='Speak, snap a thali photo, or type: "4 rotis, 2 dal, salad first, 2 eggs & chai at 5pm"'
            className="flex-1 min-h-[44px] rounded-lg border px-3 text-xs"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && smartFoodText.trim()) {
                e.preventDefault();
                applySmartFoodText(smartFoodText);
              }
            }}
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleVoiceFoodDictation}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition"
              style={
                voiceListening
                  ? {
                      backgroundColor: "var(--accent-terracotta)",
                      borderColor: "var(--accent-terracotta)",
                      color: "#ffffff",
                    }
                  : {
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }
              }
              title="Dictate meal by voice (offline speech-to-text)"
            >
              {voiceListening ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{voiceListening ? "Stop" : "Voice"}</span>
            </button>

            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleMealPhotoSelected(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={analyzingPhoto}
              onClick={() => photoInputRef.current?.click()}
              className="min-h-[44px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              title="Snap or upload a plate/thali photo (Gemini Vision)"
            >
              {analyzingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{analyzingPhoto ? "Scanning..." : "Photo"}</span>
            </button>

            <button
              type="button"
              onClick={() => applySmartFoodText(smartFoodText)}
              className="min-h-[44px] px-4 rounded-lg text-xs font-semibold text-white shrink-0"
              style={{ backgroundColor: "var(--accent-sage)" }}
            >
              Smart Fill
            </button>
          </div>
        </div>
        {smartFoodStatus && (
          <div className="text-xs font-medium" style={{ color: "var(--accent-sage)" }}>
            {smartFoodStatus}
          </div>
        )}
      </section>

      {/* 2. Fixed Hostel Mess Menu Card */}
      <section className="indie-card rounded-xl p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold flex items-center gap-2" style={{ color: "var(--ink-primary)" }}>
              <Utensils className="w-4 h-4" style={{ color: "var(--accent-sage)" }} />
              {dayMenu.label} Hostel Mess Menu
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Slide portions, tap dishes on/off, or apply 1-tap edits (~{settings.targets.oilGoalG} g oil goal)
            </p>
          </div>

          <button
            type="button"
            onClick={() => patchMeal((m) => ({ ...m, isSickDiet: !m.isSickDiet }))}
            className="min-h-[40px] px-3 rounded-lg border text-xs font-semibold"
            style={
              meal.isSickDiet
                ? {
                    backgroundColor: "var(--accent-cerulean-soft)",
                    borderColor: "var(--accent-cerulean)",
                    color: "var(--accent-cerulean)",
                  }
                : {
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-secondary)",
                  }
            }
          >
            Sick Diet: {meal.isSickDiet ? "ON" : "Off"}
          </button>
        </div>

        {/* Slot Tabs */}
        <div className="grid grid-cols-3 gap-2">
          {(["breakfast", "lunch", "dinner"] as MealSlot[]).map((slot) => {
            const spec = dayMenu[slot];
            const mLog = log.meals[slot];
            const active = activeSlot === slot;
            const st = TAG_STYLE[spec.tag];
            return (
              <button
                key={slot}
                type="button"
                onClick={() => setActiveSlot(slot)}
                className="min-h-[50px] rounded-lg border px-3 py-2 text-left transition"
                style={
                  active
                    ? {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--accent-terracotta)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                      }
                }
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold capitalize" style={{ color: "var(--ink-primary)" }}>
                    {slot}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: st.color }}
                    title={st.label}
                  />
                </div>
                <div className="text-[11px] font-mono mt-0.5" style={{ color: "var(--ink-muted)" }}>
                  {mLog.logged ? `✓ ~${mLog.estKcal} kcal` : "Not logged"}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Meal Banner & Selectable Dishes */}
        <div
          className="rounded-lg border p-3.5 space-y-2.5"
          style={{
            backgroundColor: "var(--bg-surface-alt)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="px-2 py-0.5 rounded-md text-[11px] font-semibold"
                style={{ backgroundColor: tagStyle.bg, color: tagStyle.color }}
              >
                {meal.isSickDiet ? "Gentle Sick Diet" : `${tagStyle.label} Tag`}
              </span>
              <span className="text-xs font-mono" style={{ color: "var(--ink-muted)" }}>
                Time:
              </span>
              <input
                type="time"
                value={meal.loggedTime}
                onChange={(e) => patchMeal((m) => ({ ...m, loggedTime: e.target.value }))}
                className="rounded border px-2 py-0.5 font-mono text-xs"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <div className="font-mono text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
              ~{meal.logged ? meal.estKcal : estimateMealMacros(meal, activeSlot, mealSpec.tag, settings.portionLookup).estKcal} kcal · ~
              {meal.logged ? meal.estProteinG : estimateMealMacros(meal, activeSlot, mealSpec.tag, settings.portionLookup).estProteinG} g P
            </div>
          </div>

          <div className="text-sm font-medium" style={{ color: "var(--ink-primary)" }}>
            {meal.isSickDiet ? SICK_DIET_MEALS[activeSlot] : mealSpec.description}
          </div>

          {/* Toggleable Dish Chips + Custom Dish Adder */}
          {!meal.isSickDiet && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {allMenuDishChoices.map((dish) => {
                  const selected = activeItems.includes(dish);
                  return (
                    <button
                      key={dish}
                      type="button"
                      onClick={() => toggleDishItem(dish)}
                      className="px-2.5 py-1 rounded-md border text-[11px] font-medium transition"
                      style={
                        selected
                          ? {
                              backgroundColor: "var(--accent-sage-soft)",
                              borderColor: "var(--accent-sage)",
                              color: "var(--accent-sage)",
                            }
                          : {
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-muted)",
                              textDecoration: "line-through",
                            }
                      }
                    >
                      {selected ? "✓ " : ""}{dish}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Add extra dish (e.g. Curd, Boiled egg, Salad)..."
                  value={customDish}
                  onChange={(e) => setCustomDish(e.target.value)}
                  className="flex-1 min-h-[36px] rounded-md border px-2.5 text-xs"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!customDish.trim()) return;
                    patchMeal((m) => ({
                      ...m,
                      items: Array.from(new Set([...m.items, customDish.trim()])),
                    }));
                    setCustomDish("");
                  }}
                  className="min-h-[36px] px-3 rounded-md border text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  + Dish
                </button>
              </div>
            </div>
          )}

          {/* Wednesday No-Salad Flag */}
          {!meal.isSickDiet && mealSpec.noSaladFlag && (
            <div
              className="rounded-md px-3 py-2 text-xs font-medium flex items-center gap-2"
              style={{
                backgroundColor: "var(--accent-ochre-soft)",
                color: "var(--accent-ochre)",
              }}
            >
              <Info className="w-4 h-4 shrink-0" />
              No mess salad listed tonight — Bring cucumber / muli / fruit.
            </div>
          )}

          {/* Thursday Special Dinner Pre-load Checklist */}
          {!meal.isSickDiet && mealSpec.isSpecialDinner && (
            <div className="pt-1 space-y-1.5">
              <div className="text-xs font-semibold" style={{ color: "var(--accent-rose)" }}>
                Special Dinner Pre-Load Checklist
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {(
                  [
                    { key: "waterFruitFirst", label: "Water / fruit first" },
                    { key: "vegProteinFirst", label: "Veg / protein first" },
                    { key: "cappedGrain", label: "Cap grain portion" },
                    { key: "skippedStartersDessert", label: "Skip starters / dessert" },
                  ] as const
                ).map((item) => {
                  const checked = Boolean(meal.specialPreload?.[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        patchMeal((m) => ({
                          ...m,
                          specialPreload: {
                            waterFruitFirst: Boolean(m.specialPreload?.waterFruitFirst),
                            vegProteinFirst: Boolean(m.specialPreload?.vegProteinFirst),
                            cappedGrain: Boolean(m.specialPreload?.cappedGrain),
                            skippedStartersDessert: Boolean(m.specialPreload?.skippedStartersDessert),
                            [item.key]: !checked,
                          },
                        }))
                      }
                      className="min-h-[40px] px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-2 text-left"
                      style={
                        checked
                          ? {
                              backgroundColor: "var(--accent-sage-soft)",
                              borderColor: "var(--accent-sage)",
                              color: "var(--accent-sage)",
                            }
                          : {
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-secondary)",
                            }
                      }
                    >
                      <Check className={`w-3.5 h-3.5 ${checked ? "opacity-100" : "opacity-25"}`} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Portion Sliders (Uncapped with Recommended Zone Markers + Tap Value to Type Any Number) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <RangeSlider
            label="Rotis"
            value={meal.rotis}
            min={0}
            max={10}
            step={0.5}
            displayValue={`${meal.rotis}`}
            accentColor="var(--accent-terracotta)"
            recommendedRange={[2, 3]}
            recommendedLabel="Rec 2–3"
            onChange={(v) => patchMeal((m) => ({ ...m, rotis: v }))}
            presets={[
              { label: "0", value: 0 },
              { label: "2", value: 2 },
              { label: "3", value: 3 },
              { label: "5", value: 5 },
            ]}
          />
          <RangeSlider
            label="Rice (katoris)"
            value={meal.riceKatori}
            min={0}
            max={8}
            step={0.5}
            displayValue={`${meal.riceKatori}`}
            accentColor="var(--accent-ochre)"
            recommendedRange={[0.5, 1.5]}
            recommendedLabel="Rec 0.5–1.5"
            onChange={(v) => patchMeal((m) => ({ ...m, riceKatori: v }))}
            presets={[
              { label: "0", value: 0 },
              { label: "1", value: 1 },
              { label: "2", value: 2 },
              { label: "4", value: 4 },
            ]}
          />
          <RangeSlider
            label="Dal / Chana / Rajma (katoris)"
            value={meal.dalKatori}
            min={0}
            max={8}
            step={0.5}
            displayValue={`${meal.dalKatori}`}
            accentColor="var(--accent-sage)"
            recommendedRange={[1.5, 2.5]}
            recommendedLabel="Rec 1.5–2.5"
            onChange={(v) => patchMeal((m) => ({ ...m, dalKatori: v }))}
            presets={[
              { label: "0", value: 0 },
              { label: "1.5", value: 1.5 },
              { label: "2.5", value: 2.5 },
              { label: "4", value: 4 },
            ]}
          />
          <RangeSlider
            label="Sabzi (katoris)"
            value={meal.sabziKatori}
            min={0}
            max={6}
            step={0.5}
            displayValue={`${meal.sabziKatori}`}
            accentColor="var(--accent-sage)"
            recommendedRange={[1, 2]}
            recommendedLabel="Rec 1–2"
            onChange={(v) => patchMeal((m) => ({ ...m, sabziKatori: v }))}
            presets={[
              { label: "0", value: 0 },
              { label: "1", value: 1 },
              { label: "2", value: 2 },
              { label: "3", value: 3 },
            ]}
          />
        </div>

        {/* One-Tap Mess Edit Checkboxes */}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
            One-Tap Mess Edits
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                { key: "saladFirst", label: "Salad first (cucumber/muli/onion + lemon)" },
                { key: "bottomScooped", label: "Bottom-scooped oil" },
                {
                  key: "skippedFried",
                  label: "Blotted parantha / skipped fried (vada/bhature/pakoda/boondi/salan/fryums)",
                },
                { key: "skippedPicklePapad", label: "Skipped pickle / papad" },
                { key: "skippedSweet", label: "Skipped sweet" },
              ] as const
            ).map((edit) => {
              const checked = meal[edit.key];
              return (
                <button
                  key={edit.key}
                  type="button"
                  onClick={() => patchMeal((m) => ({ ...m, [edit.key]: !checked }))}
                  className="min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2.5 text-left transition"
                  style={
                    checked
                      ? {
                          backgroundColor: "var(--accent-sage-soft)",
                          borderColor: "var(--accent-sage)",
                          color: "var(--accent-sage)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-secondary)",
                        }
                  }
                >
                  <span
                    className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
                    style={{
                      borderColor: checked ? "var(--accent-sage)" : "var(--border-strong)",
                      backgroundColor: checked ? "var(--accent-sage)" : "transparent",
                      color: "#fff",
                    }}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span>{edit.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Override + Save / Reset */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: "var(--ink-muted)" }}>Override:</span>
            <input
              type="number"
              placeholder={`~${meal.estKcal}`}
              value={meal.manualKcal ?? ""}
              onChange={(e) =>
                patchMeal((m) => ({
                  ...m,
                  manualKcal: e.target.value ? Number(e.target.value) : null,
                }))
              }
              className="w-20 rounded-md border px-2 py-1 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Manual kcal override"
            />
            <span style={{ color: "var(--ink-muted)" }}>kcal</span>
            <input
              type="number"
              placeholder={`~${meal.estProteinG}`}
              value={meal.manualProteinG ?? ""}
              onChange={(e) =>
                patchMeal((m) => ({
                  ...m,
                  manualProteinG: e.target.value ? Number(e.target.value) : null,
                }))
              }
              className="w-16 rounded-md border px-2 py-1 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Manual protein override"
            />
            <span style={{ color: "var(--ink-muted)" }}>g P</span>
          </div>

          <div className="flex items-center gap-2">
            {meal.logged && (
              <button
                type="button"
                onClick={() =>
                  onPatch((cur) => ({
                    ...cur,
                    meals: {
                      ...cur.meals,
                      [activeSlot]: createEmptyMeal(activeSlot),
                    },
                  }))
                }
                className="min-h-[42px] px-3 rounded-lg border text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-muted)",
                }}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => patchMeal((m) => ({ ...m, logged: true }))}
              className="min-h-[42px] px-4 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-sage)" }}
            >
              {meal.logged ? `Saved ${activeSlot} ✓` : `Log ${activeSlot}`}
            </button>
          </div>
        </div>
      </section>

      {/* 3. Snacks, Room Fuel & Chai/Coffee Spacing */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Room Fuel & Evening Mess Snack */}
        <section className="lg:col-span-7 indie-card rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                Evening Snack &amp; Room Fuel
              </h3>
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                {dayMenu.label} mess snack:{" "}
                <span
                  className="font-semibold"
                  style={{ color: TAG_STYLE[dayMenu.eveningSnack.tag].color }}
                >
                  {dayMenu.eveningSnack.description}
                </span>
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={addMessSnack}
                className="min-h-[38px] px-2.5 rounded-lg border text-xs font-medium"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-secondary)",
                }}
              >
                + Mess Snack
              </button>
              <button
                type="button"
                onClick={() => setShowCustomSnack((v) => !v)}
                className="min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                style={{
                  backgroundColor: "var(--accent-terracotta-soft)",
                  borderColor: "var(--accent-terracotta)",
                  color: "var(--accent-terracotta)",
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Custom
              </button>
            </div>
          </div>

          {showCustomSnack && (
            <div
              className="rounded-lg border p-3 space-y-2.5"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-strong)" }}
            >
              <input
                type="text"
                placeholder="Custom snack / canteen item (e.g. Boiled eggs x2, Sprouts)"
                value={customSnackLabel}
                onChange={(e) => setCustomSnackLabel(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border px-3 text-xs"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <RangeSlider
                  label="~kcal"
                  value={customSnackKcal}
                  min={0}
                  max={1500}
                  step={10}
                  displayValue={`~${customSnackKcal} kcal`}
                  accentColor="var(--accent-ochre)"
                  recommendedRange={[100, 220]}
                  recommendedLabel="Rec 100–220"
                  onChange={setCustomSnackKcal}
                />
                <RangeSlider
                  label="~Protein (g)"
                  value={customSnackProt}
                  min={0}
                  max={100}
                  step={1}
                  displayValue={`~${customSnackProt} g`}
                  accentColor="var(--accent-sage)"
                  recommendedRange={[8, 25]}
                  recommendedLabel="Rec 8–25g"
                  onChange={setCustomSnackProt}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setCustomSnackClean((v) => !v)}
                  className="min-h-[38px] px-3 rounded-lg border text-xs font-medium"
                  style={
                    customSnackClean
                      ? { backgroundColor: "var(--accent-sage-soft)", borderColor: "var(--accent-sage)", color: "var(--accent-sage)" }
                      : { backgroundColor: "var(--accent-ochre-soft)", borderColor: "var(--accent-ochre)", color: "var(--accent-ochre)" }
                  }
                >
                  {customSnackClean ? "Clean Swap ✓" : "Mess / Treat Snack"}
                </button>
                <button
                  type="button"
                  onClick={addCustomSnack}
                  className="min-h-[38px] px-4 rounded-lg text-xs font-semibold text-white"
                  style={{ backgroundColor: "var(--accent-terracotta)" }}
                >
                  Add Snack
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {ROOM_FUEL_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => addSnack(chip)}
                className="min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium text-left transition active:scale-95"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                <span>+ {chip.label}</span>
                <span className="ml-1.5 font-mono text-[11px]" style={{ color: "var(--ink-muted)" }}>
                  ~{chip.estKcal} · ~{chip.estProteinG}g P
                </span>
              </button>
            ))}
          </div>

          {/* Logged Snacks (with Inline Edit!) */}
          {log.snacks.length > 0 && (
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              {log.snacks.map((sn) => {
                const isEditing = editingSnackId === sn.id;
                const gapLeftMin =
                  sn.medGapStartedAtIso && nowMs > 0
                    ? Math.max(
                        0,
                        120 - Math.floor((nowMs - new Date(sn.medGapStartedAtIso).getTime()) / 60_000)
                      )
                    : null;
                return (
                  <div
                    key={sn.id}
                    className="rounded-lg border p-3 space-y-2"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {sn.label}
                        </div>
                        <div className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
                          {sn.time} · ~{sn.estKcal} kcal · ~{sn.estProteinG} g P ·{" "}
                          {sn.isCleanSwap ? "Clean fuel" : "Mess snack"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingSnackId(isEditing ? null : sn.id)}
                          className="p-1.5 rounded hover:opacity-75"
                          style={{ color: isEditing ? "var(--accent-terracotta)" : "var(--ink-muted)" }}
                          aria-label="Edit snack"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onPatch((cur) => ({
                              ...cur,
                              snacks: cur.snacks.filter((x) => x.id !== sn.id),
                            }))
                          }
                          className="p-1.5 rounded hover:opacity-75"
                          style={{ color: "var(--ink-muted)" }}
                          aria-label="Remove snack"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
                        <div className="grid grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={sn.label}
                            onChange={(e) =>
                              onPatch((cur) => ({
                                ...cur,
                                snacks: cur.snacks.map((x) =>
                                  x.id === sn.id ? { ...x, label: e.target.value } : x
                                ),
                              }))
                            }
                            className="col-span-8 min-h-[36px] rounded-md border px-2 text-xs"
                            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
                          />
                          <input
                            type="time"
                            value={sn.time}
                            onChange={(e) =>
                              onPatch((cur) => ({
                                ...cur,
                                snacks: cur.snacks.map((x) =>
                                  x.id === sn.id ? { ...x, time: e.target.value } : x
                                ),
                              }))
                            }
                            className="col-span-4 min-h-[36px] rounded-md border px-2 font-mono text-xs"
                            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-primary)" }}
                          />
                        </div>
                        <RangeSlider
                          label="~kcal"
                          value={sn.estKcal}
                          min={0}
                          max={700}
                          step={10}
                          displayValue={`~${sn.estKcal}`}
                          accentColor="var(--accent-ochre)"
                          onChange={(val) =>
                            onPatch((cur) => ({
                              ...cur,
                              snacks: cur.snacks.map((x) =>
                                x.id === sn.id ? { ...x, estKcal: val } : x
                              ),
                            }))
                          }
                        />
                        <RangeSlider
                          label="~Protein (g)"
                          value={sn.estProteinG}
                          min={0}
                          max={50}
                          step={1}
                          displayValue={`~${sn.estProteinG}g`}
                          accentColor="var(--accent-sage)"
                          onChange={(val) =>
                            onPatch((cur) => ({
                              ...cur,
                              snacks: cur.snacks.map((x) =>
                                x.id === sn.id ? { ...x, estProteinG: val } : x
                              ),
                            }))
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onPatch((cur) => ({
                              ...cur,
                              snacks: cur.snacks.map((x) =>
                                x.id === sn.id ? { ...x, isCleanSwap: !x.isCleanSwap } : x
                              ),
                            }))
                          }
                          className="px-2.5 py-1 rounded-md border text-[11px] font-medium"
                          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
                        >
                          Tag: {sn.isCleanSwap ? "Clean fuel (tap to switch)" : "Mess snack (tap to switch)"}
                        </button>
                      </div>
                    )}

                    {/* No-fridge milk/chaach safety check */}
                    {sn.boiledFinishedCheck !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          onPatch((cur) => ({
                            ...cur,
                            snacks: cur.snacks.map((x) =>
                              x.id === sn.id
                                ? { ...x, boiledFinishedCheck: !x.boiledFinishedCheck }
                                : x
                            ),
                          }))
                        }
                        className="min-h-[36px] px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5"
                        style={
                          sn.boiledFinishedCheck
                            ? {
                                backgroundColor: "var(--accent-sage-soft)",
                                borderColor: "var(--accent-sage)",
                                color: "var(--accent-sage)",
                              }
                            : {
                                backgroundColor: "var(--accent-ochre-soft)",
                                borderColor: "var(--accent-ochre)",
                                color: "var(--accent-ochre)",
                              }
                        }
                      >
                        <Check className="w-3 h-3" />
                        Boiled / finished immediately — no fridge
                      </button>
                    )}

                    {/* Chia / sabja / isabgol safety note + 2-hr med gap timer */}
                    {sn.soaked300mlCheck !== undefined && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onPatch((cur) => ({
                              ...cur,
                              snacks: cur.snacks.map((x) =>
                                x.id === sn.id
                                  ? { ...x, soaked300mlCheck: !x.soaked300mlCheck }
                                  : x
                              ),
                            }))
                          }
                          className="min-h-[36px] px-2.5 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5"
                          style={
                            sn.soaked300mlCheck
                              ? {
                                  backgroundColor: "var(--accent-sage-soft)",
                                  borderColor: "var(--accent-sage)",
                                  color: "var(--accent-sage)",
                                }
                              : {
                                  backgroundColor: "var(--accent-ochre-soft)",
                                  borderColor: "var(--accent-ochre)",
                                  color: "var(--accent-ochre)",
                                }
                          }
                        >
                          <Check className="w-3 h-3" />
                          Always soaked / in 300 ml water
                        </button>
                        {gapLeftMin !== null && (
                          <span
                            className="px-2 py-1 rounded-md font-mono text-[11px]"
                            style={{
                              backgroundColor:
                                gapLeftMin > 0
                                  ? "var(--accent-cerulean-soft)"
                                  : "var(--accent-sage-soft)",
                              color:
                                gapLeftMin > 0
                                  ? "var(--accent-cerulean)"
                                  : "var(--accent-sage)",
                            }}
                          >
                            {gapLeftMin > 0
                              ? `Med/supplement 2h gap: ${gapLeftMin}m left`
                              : "2h med/supplement gap clear ✓"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Chai / Coffee Tracker (Inline Editable!) */}
        <section className="lg:col-span-5 indie-card rounded-xl p-4 space-y-3.5">
          <div>
            <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
              <Coffee className="w-4 h-4" style={{ color: "var(--accent-ochre)" }} />
              Chai / Coffee Tracker
            </h3>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Checks ±60 min iron-absorption spacing around meals &amp; 16:30 sleep cutoff
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["chai", "coffee"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDrinkType(t)}
                className="min-h-[42px] rounded-lg border text-xs font-semibold capitalize"
                style={
                  drinkType === t
                    ? {
                        backgroundColor: "var(--accent-ochre-soft)",
                        borderColor: "var(--accent-ochre)",
                        color: "var(--accent-ochre)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }
                }
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["none", "less", "full"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setDrinkSugar(s)}
                className="min-h-[40px] rounded-lg border text-xs font-medium capitalize"
                style={
                  drinkSugar === s
                    ? {
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--accent-terracotta)",
                        color: "var(--ink-primary)",
                      }
                    : {
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-muted)",
                      }
                }
              >
                {s === "none" ? "No sugar" : `${s} sugar`}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="time"
              value={drinkTime}
              onChange={(e) => setDrinkTime(e.target.value)}
              className="flex-1 min-h-[44px] rounded-lg border px-3 font-mono text-sm"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="button"
              onClick={logDrink}
              className="min-h-[44px] px-4 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-ochre)" }}
            >
              + Add Cup
            </button>
          </div>

          {/* Logged Drink List (Inline Sugar & Time Editing!) */}
          {log.drinks.length > 0 && (
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-hairline)" }}>
              {log.drinks.map((d) => (
                <div
                  key={d.id}
                  className="rounded-lg border p-2.5 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold capitalize" style={{ color: "var(--ink-primary)" }}>
                        {d.type}
                      </span>
                      <input
                        type="time"
                        value={d.time}
                        onChange={(e) => updateDrink(d.id, { time: e.target.value })}
                        className="rounded border px-1.5 py-0.5 font-mono text-[11px]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }}
                        aria-label="Edit drink time"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPatch((cur) => ({
                          ...cur,
                          drinks: cur.drinks.filter((x) => x.id !== d.id),
                        }))
                      }
                      style={{ color: "var(--ink-muted)" }}
                      aria-label="Remove drink"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex gap-1">
                    {(["none", "less", "full"] as const).map((sg) => (
                      <button
                        key={sg}
                        type="button"
                        onClick={() => updateDrink(d.id, { sugar: sg })}
                        className="px-2 py-0.5 rounded border text-[10px] font-medium capitalize"
                        style={
                          d.sugar === sg
                            ? {
                                backgroundColor: "var(--accent-ochre-soft)",
                                borderColor: "var(--accent-ochre)",
                                color: "var(--accent-ochre)",
                              }
                            : {
                                backgroundColor: "var(--bg-surface)",
                                borderColor: "var(--border-hairline)",
                                color: "var(--ink-muted)",
                              }
                        }
                      >
                        {sg === "none" ? "No sugar" : `${sg} sugar`}
                      </button>
                    ))}
                  </div>

                  {!d.mealGapOk && (
                    <div className="text-[11px] flex items-center gap-1" style={{ color: "var(--accent-ochre)" }}>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Within 60 min of {d.nearMeal ?? "meal"} — space for iron absorption.
                    </div>
                  )}
                  {d.afterCutoff && (
                    <div className="text-[11px] flex items-center gap-1" style={{ color: "var(--accent-plum)" }}>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      After 16:30 cutoff — watch 23:00 sleep quality.
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { Coffee, Droplets, Footprints, Utensils, X } from "lucide-react";
import { getCurrentTimeHHmm } from "@/lib/daypulse/date";
import { ROOM_FUEL_CHIPS } from "@/lib/daypulse/defaults";
import { evaluateDrinkTiming } from "@/lib/daypulse/nutrition";
import type { DailyLog } from "@/lib/daypulse/types";

interface QuickAddSheetProps {
  open: boolean;
  onClose: () => void;
  log: DailyLog;
  onPatch: (updater: (cur: DailyLog) => DailyLog) => Promise<void>;
  onNavigateTab: (tab: "today" | "fuel" | "move" | "trends" | "settings") => void;
}

export default function QuickAddSheet({
  open,
  onClose,
  log,
  onPatch,
  onNavigateTab,
}: QuickAddSheetProps) {
  const [stepDelta, setStepDelta] = useState("1500");
  const [toast, setToast] = useState("");

  if (!open) return null;

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 1600);
  };

  const addWater = async (ml: number) => {
    await onPatch((cur) => ({
      ...cur,
      waterMl: cur.waterMl + ml,
      waterHistory: [...cur.waterHistory, ml],
    }));
    flash(`+${ml} ml logged`);
  };

  const addCleanSnack = async (chipId: string) => {
    const chip = ROOM_FUEL_CHIPS.find((c) => c.id === chipId);
    if (!chip) return;
    await onPatch((cur) => ({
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
        },
      ],
    }));
    flash(`Added ${chip.label.split("(")[0].trim()}`);
  };

  const addChai = async (sugar: "none" | "less" | "full") => {
    const now = getCurrentTimeHHmm();
    const timing = evaluateDrinkTiming(
      now,
      log.meals.lunch.loggedTime,
      log.meals.dinner.loggedTime
    );
    await onPatch((cur) => ({
      ...cur,
      drinks: [
        ...cur.drinks,
        {
          id: `dr-${Date.now()}`,
          time: now,
          type: "chai",
          sugar,
          mealGapOk: timing.mealGapOk,
          afterCutoff: timing.afterCutoff,
          nearMeal: timing.nearMeal,
        },
      ],
    }));
    flash(
      !timing.mealGapOk
        ? `Chai logged (${timing.nearMeal} iron gap <60m)`
        : timing.afterCutoff
          ? "Chai logged (after 16:30 sleep cutoff)"
          : "Chai logged"
    );
  };

  const addSteps = async () => {
    const n = Math.max(0, Math.round(Number(stepDelta) || 0));
    if (!n) return;
    await onPatch((cur) => ({ ...cur, steps: cur.steps + n }));
    flash(`+${n.toLocaleString()} steps`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-md rounded-t-2xl md:rounded-2xl border p-5 space-y-4 pb-safe"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-lg font-semibold" style={{ color: "var(--ink-primary)" }}>
              Quick Log
            </h3>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Fast thumb actions for hostel mess or gym
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border flex items-center justify-center"
            style={{ borderColor: "var(--border-hairline)", color: "var(--ink-secondary)" }}
            aria-label="Close quick log"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {toast && (
          <div
            className="rounded-lg px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--accent-sage-soft)",
              color: "var(--accent-sage)",
            }}
          >
            {toast}
          </div>
        )}

        {/* Water */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--accent-cerulean)" }}>
            <Droplets className="w-3.5 h-3.5" /> Water ({log.waterMl} ml today)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[250, 500, 1000].map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => addWater(ml)}
                className="min-h-[44px] rounded-lg border font-mono text-xs font-semibold transition active:scale-95"
                style={{
                  backgroundColor: "var(--accent-cerulean-soft)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--accent-cerulean)",
                }}
              >
                +{ml} ml
              </button>
            ))}
          </div>
        </div>

        {/* Clean Room Fuel */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--accent-sage)" }}>
            <Utensils className="w-3.5 h-3.5" /> Quick Clean Fuel
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["chana", "protein", "fruit", "sattu", "milk_chaach"].map((id) => {
              const chip = ROOM_FUEL_CHIPS.find((c) => c.id === id)!;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => addCleanSnack(id)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition active:scale-95"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {chip.label.split("(")[0].trim()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chai */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--accent-ochre)" }}>
            <Coffee className="w-3.5 h-3.5" /> Log Chai Now
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(["none", "less", "full"] as const).map((sugar) => (
              <button
                key={sugar}
                type="button"
                onClick={() => addChai(sugar)}
                className="min-h-[42px] rounded-lg border text-xs font-medium capitalize transition active:scale-95"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                {sugar === "none" ? "No sugar" : `${sugar} sugar`}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Steps */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--accent-terracotta)" }}>
            <Footprints className="w-3.5 h-3.5" /> Add Steps ({log.steps.toLocaleString()} today)
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              value={stepDelta}
              onChange={(e) => setStepDelta(e.target.value)}
              className="flex-1 min-h-[44px] rounded-lg border px-3 font-mono text-sm"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="button"
              onClick={addSteps}
              className="min-h-[44px] px-4 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              + Add
            </button>
          </div>
        </div>

        {/* Direct jumps */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t" style={{ borderColor: "var(--border-hairline)" }}>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigateTab("fuel");
            }}
            className="min-h-[42px] rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          >
            Open Mess Menu →
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigateTab("move");
            }}
            className="min-h-[42px] rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          >
            Open Workout →
          </button>
        </div>
      </div>
    </div>
  );
}

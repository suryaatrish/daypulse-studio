"use client";

import React, { useEffect, useState } from "react";

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  displayValue?: string;
  accentColor?: string;
  recommendedRange?: [number, number];
  recommendedValue?: number;
  recommendedLabel?: string;
  allowCustomInput?: boolean;
  onChange: (next: number) => void;
  presets?: Array<{ label: string; value: number }>;
}

export default function RangeSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  displayValue,
  accentColor = "var(--accent-terracotta)",
  recommendedRange,
  recommendedValue,
  recommendedLabel,
  allowCustomInput = true,
  onChange,
  presets,
}: RangeSliderProps) {
  const [editing, setEditing] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    if (!editing) setDraft(String(value));
  }, [value, editing]);

  // Slider automatically extends past `max` if user enters an even higher custom value
  const effectiveMax = Math.max(max, value > max ? Math.ceil(value * 1.15) : max);
  const span = Math.max(0.0001, effectiveMax - min);
  const sliderVal = Math.max(min, Math.min(effectiveMax, value));

  const recStart = recommendedRange ? recommendedRange[0] : recommendedValue;
  const recEnd = recommendedRange ? recommendedRange[1] : recommendedValue;
  const recLeftPct =
    recStart !== undefined
      ? Math.max(0, Math.min(100, ((recStart - min) / span) * 100))
      : null;
  const recWidthPct =
    recStart !== undefined && recEnd !== undefined
      ? Math.max(1.5, Math.min(100 - (recLeftPct ?? 0), ((recEnd - recStart) / span) * 100))
      : null;

  const commitDraft = () => {
    setEditing(false);
    const num = Number(draft);
    if (!Number.isNaN(num) && Number.isFinite(num)) {
      onChange(Math.max(min, num));
    } else {
      setDraft(String(value));
    }
  };

  return (
    <div
      className="rounded-lg border px-3 py-2.5 space-y-2"
      style={{
        backgroundColor: "var(--bg-surface-alt)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="font-medium" style={{ color: "var(--ink-secondary)" }}>
            {label}
          </span>
          {(recommendedLabel || recStart !== undefined) && (
            <span
              className="px-1.5 py-0.5 rounded font-mono text-[10px]"
              style={{
                backgroundColor: "var(--accent-sage-soft)",
                color: "var(--accent-sage)",
              }}
            >
              {recommendedLabel ??
                (recommendedRange
                  ? `Rec ${recommendedRange[0]}–${recommendedRange[1]}${unit}`
                  : `Rec ${recommendedValue}${unit}`)}
            </span>
          )}
        </div>

        {allowCustomInput && editing ? (
          <input
            type="number"
            step="any"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitDraft();
              if (e.key === "Escape") {
                setEditing(false);
                setDraft(String(value));
              }
            }}
            className="w-24 rounded border px-2 py-0.5 font-mono text-xs text-right"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: accentColor,
              color: "var(--ink-primary)",
            }}
            aria-label={`Custom ${label}`}
          />
        ) : (
          <button
            type="button"
            onClick={() => allowCustomInput && setEditing(true)}
            className="font-mono font-semibold tabular-nums px-2 py-0.5 rounded border transition hover:opacity-85 shrink-0"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
            title={allowCustomInput ? "Tap to type any exact custom value" : undefined}
          >
            {displayValue ?? `${value}${unit}`}
          </button>
        )}
      </div>

      {/* Track with visual Recommended Zone / Marker */}
      <div className="relative pt-1 pb-1">
        {recLeftPct !== null && recWidthPct !== null && (
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-3 rounded-sm"
            style={{
              left: `${recLeftPct}%`,
              width: `${recWidthPct}%`,
              backgroundColor: "var(--accent-sage)",
              opacity: 0.28,
              borderLeft: "2px solid var(--accent-sage)",
              borderRight: recommendedRange ? "2px solid var(--accent-sage)" : undefined,
            }}
            title="Recommended target zone"
          />
        )}
        <input
          type="range"
          min={min}
          max={effectiveMax}
          step={step}
          value={sliderVal}
          onChange={(e) => onChange(Number(e.target.value))}
          className="relative z-10 w-full h-2.5 rounded-lg cursor-pointer bg-transparent"
          style={{ accentColor }}
          aria-label={label}
        />
      </div>

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {presets.map((p) => {
            const active = Math.abs(value - p.value) < 0.001;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onChange(p.value)}
                className="px-2 py-1 rounded-md border font-mono text-[11px] transition active:scale-95"
                style={
                  active
                    ? {
                        backgroundColor: accentColor,
                        borderColor: accentColor,
                        color: "#ffffff",
                      }
                    : {
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-muted)",
                      }
                }
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

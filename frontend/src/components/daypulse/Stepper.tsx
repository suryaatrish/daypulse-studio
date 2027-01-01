"use client";

import React from "react";
import { Minus, Plus } from "lucide-react";

interface StepperProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (next: number) => void;
}

export default function Stepper({
  label,
  value,
  min = 0,
  max = 10,
  step = 0.5,
  unit = "",
  onChange,
}: StepperProps) {
  const dec = () => {
    const next = Math.max(min, Number((value - step).toFixed(2)));
    onChange(next);
  };
  const inc = () => {
    const next = Math.min(max, Number((value + step).toFixed(2)));
    onChange(next);
  };

  return (
    <div
      className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 border"
      style={{
        backgroundColor: "var(--bg-surface-alt)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={dec}
          disabled={value <= min}
          className="w-9 h-9 rounded-md border flex items-center justify-center transition active:scale-95 disabled:opacity-35"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
            color: "var(--ink-primary)",
          }}
          aria-label={`Decrease ${label}`}
        >
          <Minus className="w-4 h-4" />
        </button>
        <span
          className="min-w-[44px] text-center font-mono text-sm font-semibold tabular-nums"
          style={{ color: "var(--ink-primary)" }}
        >
          {value}
          {unit ? <span className="text-[11px] font-normal opacity-70 ml-0.5">{unit}</span> : null}
        </span>
        <button
          type="button"
          onClick={inc}
          disabled={value >= max}
          className="w-9 h-9 rounded-md border flex items-center justify-center transition active:scale-95 disabled:opacity-35"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
            color: "var(--ink-primary)",
          }}
          aria-label={`Increase ${label}`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

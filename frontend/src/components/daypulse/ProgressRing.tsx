"use client";

import React from "react";

interface ProgressRingProps {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  color: string;
  label: string;
  sublabel?: string;
}

export default function ProgressRing({
  value,
  max,
  size = 64,
  strokeWidth = 5,
  color,
  label,
  sublabel,
}: ProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const dashOffset = circumference * (1 - pct);

  return (
    <div className="flex flex-col items-center gap-1.5 min-w-[74px]">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border-hairline)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 260ms ease" }}
          />
        </svg>
        <div
          className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight"
          style={{ color: "var(--ink-primary)" }}
        >
          <span className="font-mono text-xs font-semibold tabular-nums">{label}</span>
        </div>
      </div>
      {sublabel && (
        <span className="text-[11px] font-medium text-center" style={{ color: "var(--ink-muted)" }}>
          {sublabel}
        </span>
      )}
    </div>
  );
}

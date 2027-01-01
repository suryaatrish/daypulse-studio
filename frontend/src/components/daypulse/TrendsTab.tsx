"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Flame, Scale, TrendingDown } from "lucide-react";
import RangeSlider from "./RangeSlider";
import { computeAnalyticsSummary } from "@/lib/daypulse/analytics";
import { computeMessDisciplineScore, getDailyNutritionTotals } from "@/lib/daypulse/nutrition";
import { formatSleepDuration } from "@/lib/daypulse/sleep";
import type { BiometricEntry, DailyLog, DayPulseSettings } from "@/lib/daypulse/types";

interface TrendsTabProps {
  selectedDate: string;
  logs: DailyLog[];
  biometrics: BiometricEntry[];
  settings: DayPulseSettings;
  onSaveBiometric: (entry: Omit<BiometricEntry, "updatedAt">) => Promise<void>;
}

export default function TrendsTab({
  selectedDate,
  logs,
  biometrics,
  settings,
  onSaveBiometric,
}: TrendsTabProps) {
  const [windowView, setWindowView] = useState<"day" | "week" | "month">("week");

  const existingBio = biometrics.find((b) => b.date === selectedDate);
  const [weightInput, setWeightInput] = useState<string>(
    existingBio?.weightKg != null ? String(existingBio.weightKg) : ""
  );
  const [waistInput, setWaistInput] = useState<string>(
    existingBio?.waistCm != null ? String(existingBio.waistCm) : ""
  );
  const [bioNotes, setBioNotes] = useState<string>(existingBio?.notes ?? "");
  const [bioSaved, setBioSaved] = useState<boolean>(false);

  useEffect(() => {
    setWeightInput(existingBio?.weightKg != null ? String(existingBio.weightKg) : "");
    setWaistInput(existingBio?.waistCm != null ? String(existingBio.waistCm) : "");
    setBioNotes(existingBio?.notes ?? "");
  }, [selectedDate, existingBio?.weightKg, existingBio?.waistCm, existingBio?.notes]);

  const days = windowView === "month" ? 30 : 7;
  const summary = useMemo(
    () => computeAnalyticsSummary(logs, biometrics, selectedDate, days),
    [logs, biometrics, selectedDate, days]
  );

  const selectedLog = logs.find((l) => l.date === selectedDate);
  const selectedTotals = selectedLog
    ? getDailyNutritionTotals(selectedLog)
    : { estKcal: 0, estProteinG: 0, loggedMealsCount: 0 };

  const bioSeries = useMemo(
    () =>
      [...biometrics]
        .sort((a, b) => (a.date < b.date ? -1 : 1))
        .slice(-16)
        .map((b) => ({
          date: b.date.slice(5),
          weightKg: b.weightKg ?? null,
          waistCm: b.waistCm ?? null,
        })),
    [biometrics]
  );

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = weightInput.trim() ? Number(weightInput) : null;
    const wc = waistInput.trim() ? Number(waistInput) : null;
    if (w == null && wc == null) return;
    await onSaveBiometric({
      date: selectedDate,
      weightKg: w,
      waistCm: wc,
      notes: bioNotes.trim(),
    });
    setBioSaved(true);
    setTimeout(() => setBioSaved(false), 1800);
  };

  const tooltipStyle = {
    backgroundColor: "var(--bg-surface)",
    border: "1px solid var(--border-strong)",
    borderRadius: "8px",
    color: "var(--ink-primary)",
    fontSize: "12px",
  };

  return (
    <div className="space-y-6">
      {/* Header + Day / Week / Month Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold" style={{ color: "var(--ink-primary)" }}>
            Trends & Check-In
          </h2>
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Rolling patterns, body milestones, and sleep-vs-snacking insights
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border p-1 gap-1"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          {(
            [
              { id: "day", label: "Day" },
              { id: "week", label: "7D Week" },
              { id: "month", label: "30D Month" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setWindowView(t.id)}
              className="px-3 py-1.5 rounded-md text-xs font-semibold transition"
              style={
                windowView === t.id
                  ? { backgroundColor: "var(--accent-terracotta)", color: "#fff" }
                  : { color: "var(--ink-muted)" }
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Day Snapshot View when Day selected */}
      {windowView === "day" && (
        <section className="indie-card rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>Sleep</div>
            <div className="font-mono text-base font-semibold" style={{ color: "var(--accent-plum)" }}>
              {selectedLog ? formatSleepDuration(selectedLog.sleep.durationMin) : "—"}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>Hydration</div>
            <div className="font-mono text-base font-semibold" style={{ color: "var(--accent-cerulean)" }}>
              {selectedLog?.waterMl ?? 0} ml
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>Steps</div>
            <div className="font-mono text-base font-semibold" style={{ color: "var(--accent-terracotta)" }}>
              {(selectedLog?.steps ?? 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>Fuel & Mess Score</div>
            <div className="font-mono text-base font-semibold" style={{ color: "var(--accent-sage)" }}>
              ~{selectedTotals.estProteinG}g P ·{" "}
              {selectedLog && computeMessDisciplineScore(selectedLog) != null
                ? `${computeMessDisciplineScore(selectedLog)}%`
                : "—"}
            </div>
          </div>
        </section>
      )}

      {/* Sunday Check-In & Insights Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sunday Body Check-In */}
        <form
          onSubmit={handleSaveBio}
          className="lg:col-span-5 indie-card rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
              <Scale className="w-4 h-4" style={{ color: "var(--accent-sage)" }} />
              Sunday Body Check-In
            </h3>
            <span className="font-mono text-[11px]" style={{ color: "var(--ink-muted)" }}>
              {selectedDate}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div
              className="rounded-lg border px-3 py-2"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div style={{ color: "var(--ink-muted)" }}>Weight Target (5%)</div>
              <div className="font-mono font-semibold" style={{ color: "var(--ink-primary)" }}>
                {summary.latestWeightKg ?? settings.baselineWeightKg} → {settings.weightMilestoneKg} kg
              </div>
            </div>
            <div
              className="rounded-lg border px-3 py-2"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div style={{ color: "var(--ink-muted)" }}>Waist Target (&lt;0.5×H)</div>
              <div className="font-mono font-semibold" style={{ color: "var(--ink-primary)" }}>
                {summary.latestWaistCm ?? "—"} → &lt;{settings.waistTargetCm} cm
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <RangeSlider
              label="Empty-stomach weight (kg)"
              value={weightInput ? Number(weightInput) : summary.latestWeightKg ?? settings.baselineWeightKg}
              min={45}
              max={150}
              step={0.1}
              unit=" kg"
              displayValue={`${(weightInput ? Number(weightInput) : summary.latestWeightKg ?? settings.baselineWeightKg).toFixed(1)} kg`}
              accentColor="var(--accent-terracotta)"
              recommendedValue={settings.weightMilestoneKg}
              recommendedLabel={`Target ${settings.weightMilestoneKg} kg`}
              onChange={(val) => setWeightInput(val.toFixed(1))}
            />
            <RangeSlider
              label="Bi-weekly bare waist (cm)"
              value={waistInput ? Number(waistInput) : summary.latestWaistCm ?? 95}
              min={55}
              max={140}
              step={0.5}
              unit=" cm"
              displayValue={`${(waistInput ? Number(waistInput) : summary.latestWaistCm ?? 95).toFixed(1)} cm`}
              accentColor="var(--accent-cobalt)"
              recommendedValue={settings.waistTargetCm}
              recommendedLabel={`Target <${settings.waistTargetCm} cm`}
              onChange={(val) => setWaistInput(val.toFixed(1))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.1"
              placeholder="Exact weight (kg)"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              className="w-full min-h-[38px] rounded-lg border px-2.5 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Exact weight kg"
            />
            <input
              type="number"
              step="0.1"
              placeholder="Exact waist (cm)"
              value={waistInput}
              onChange={(e) => setWaistInput(e.target.value)}
              className="w-full min-h-[38px] rounded-lg border px-2.5 font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Exact waist cm"
            />
          </div>

          <input
            type="text"
            placeholder="Optional notes (travel, exam week, hydration)"
            value={bioNotes}
            onChange={(e) => setBioNotes(e.target.value)}
            className="w-full min-h-[40px] rounded-lg border px-3 text-xs"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          />

          <button
            type="submit"
            className="w-full min-h-[42px] rounded-lg text-xs font-semibold text-white"
            style={{ backgroundColor: "var(--accent-sage)" }}
          >
            {bioSaved ? "Check-In Saved ✓" : "Save Check-In"}
          </button>
        </form>

        {/* Insights & Streaks */}
        <section className="lg:col-span-7 indie-card rounded-xl p-4 space-y-3">
          <h3 className="font-serif text-base font-semibold flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
            <TrendingDown className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
            Streaks & Behavioral Insights ({days}D)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div
              className="rounded-lg border p-3 space-y-1"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                Weekday vs. Weekend
              </div>
              <div className="font-mono" style={{ color: "var(--ink-secondary)" }}>
                Steps: {summary.weekdayAvgSteps.toLocaleString()} wkday ·{" "}
                {summary.weekendAvgSteps.toLocaleString()} wknd
              </div>
              <div className="font-mono" style={{ color: "var(--ink-muted)" }}>
                Mess discipline: {summary.weekdayAvgMess ?? "—"}% wkday ·{" "}
                {summary.weekendAvgMess ?? "—"}% wknd
              </div>
            </div>

            <div
              className="rounded-lg border p-3 space-y-1"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                Sleep vs. Evening Snacks / Sugar
              </div>
              <div className="font-mono" style={{ color: "var(--ink-secondary)" }}>
                &lt;7h nights: {summary.shortSleepSnackAvg ?? "—"} treats/day
              </div>
              <div className="font-mono" style={{ color: "var(--accent-sage)" }}>
                ≥7.5h nights: {summary.goodSleepSnackAvg ?? "—"} treats/day
              </div>
            </div>

            <div
              className="rounded-lg border p-3 space-y-1"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div className="font-semibold flex items-center gap-1" style={{ color: "var(--ink-primary)" }}>
                <Flame className="w-3.5 h-3.5" style={{ color: "var(--accent-plum)" }} />
                Active Streaks
              </div>
              <div className="font-mono" style={{ color: "var(--ink-secondary)" }}>
                Protected Me Time: {summary.meTimeStreak}d · Morning routine: {summary.morningStreak}d
              </div>
              <div className="font-mono" style={{ color: "var(--ink-muted)" }}>
                Anti-dandruff wash: {summary.antiDandruffThisWeek}× in last 7d (target 1–2×)
              </div>
            </div>

            <div
              className="rounded-lg border p-3 space-y-1"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                Low-Step Dip Awareness (&lt;5,000)
              </div>
              <div style={{ color: "var(--ink-secondary)" }}>
                {summary.lowStepDays.length === 0
                  ? "No logged days dipped below the 5,000 Break floor."
                  : `${summary.lowStepDays.length} day(s) below 5,000 steps (${summary.lowStepDays
                      .slice(-3)
                      .map((d) => d.slice(5))
                      .join(", ")}) — toggle Break Mode on exam/travel days.`}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Steps */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              Steps vs. Campus &amp; Break Floors
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              {settings.targets.campusStepsMin.toLocaleString()} / {settings.targets.breakStepsMin.toLocaleString()}
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="shortLabel" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={40} />
                <Tooltip contentStyle={tooltipStyle} />
                <ReferenceLine y={settings.targets.campusStepsMin} stroke="var(--accent-sage)" strokeDasharray="4 4" />
                <ReferenceLine y={settings.targets.breakStepsMin} stroke="var(--accent-ochre)" strokeDasharray="3 3" />
                <Bar dataKey="steps" name="Steps" fill="var(--accent-terracotta)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 2. Sleep Duration vs 7.5-8.5h Band */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              Sleep Duration vs. {settings.targets.sleepMinHrs}–{settings.targets.sleepMaxHrs}h Band
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              hours
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={summary.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="shortLabel" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                <YAxis domain={[4, 10]} tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={30} />
                <Tooltip contentStyle={tooltipStyle} />
                <ReferenceArea
                  y1={settings.targets.sleepMinHrs}
                  y2={settings.targets.sleepMaxHrs}
                  fill="var(--accent-plum)"
                  fillOpacity={0.14}
                />
                <Line
                  type="monotone"
                  dataKey="sleepHrs"
                  name="Sleep (h)"
                  stroke="var(--accent-plum)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 3. Hydration */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              Hydration Trend
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              Goal {settings.targets.waterMl} ml
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="shortLabel" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={40} />
                <Tooltip contentStyle={tooltipStyle} />
                <ReferenceLine y={settings.targets.waterMl} stroke="var(--accent-cerulean)" strokeDasharray="4 4" />
                <Bar dataKey="waterMl" name="Water (ml)" fill="var(--accent-cerulean)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 4. Protein vs kcal Trend */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              ~Protein (g) vs. ~kcal Guide
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              {settings.targets.proteinMinG}–{settings.targets.proteinMaxG}g P
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={summary.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="shortLabel" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={35} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={42} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar yAxisId="left" dataKey="proteinG" name="~Protein (g)" fill="var(--accent-sage)" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="kcal" name="~kcal" stroke="var(--accent-ochre)" strokeWidth={2} dot={{ r: 2.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 5. Weight & Waist Trend */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              Weight (kg) &amp; Waist (cm)
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              Targets: {settings.weightMilestoneKg} kg · &lt;{settings.waistTargetCm} cm
            </span>
          </div>
          <div className="h-52 w-full">
            {bioSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={bioSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis dataKey="date" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                  <YAxis domain={["auto", "auto"]} tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={36} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <ReferenceLine y={settings.weightMilestoneKg} stroke="var(--accent-sage)" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="var(--accent-terracotta)" strokeWidth={2.5} connectNulls />
                  <Line type="monotone" dataKey="waistCm" name="Waist (cm)" stroke="var(--accent-cobalt)" strokeWidth={2} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs" style={{ color: "var(--ink-muted)" }}>
                Log your first Sunday check-in above to plot weight &amp; waist trends.
              </div>
            )}
          </div>
        </section>

        {/* 6. Mess Discipline Score */}
        <section className="indie-card rounded-xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <h4 className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              Mess Discipline Score (%)
            </h4>
            <span className="text-[11px] font-mono" style={{ color: "var(--ink-muted)" }}>
              % green edits &amp; sweets skipped
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={summary.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis dataKey="shortLabel" tick={{ fill: "var(--ink-muted)", fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: "var(--ink-muted)", fontSize: 11 }} width={34} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="messScore"
                  name="Mess Score (%)"
                  stroke="var(--accent-sage)"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}

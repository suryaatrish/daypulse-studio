"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Bell, Check, Moon, Play } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import { db } from "@/lib/daypulse/db";
import { getTodayIso } from "@/lib/daypulse/date";
import { formatSleepDuration, suggestStudioEnergyFromSleep } from "@/lib/daypulse/sleep";

interface ReadinessData {
  fresher_interviews_pct: number;
  thesis_defense_pct: number;
  exam_readiness_pct: number;
  overall_critical_path_pct: number;
  days_until_deadline: number;
  remaining_available_hours: number;
  remaining_required_critical_hours: number;
  deadline_risk_level: "on_track" | "caution" | "at_risk";
}

interface ReplanItem {
  id: number;
  triggered_by: string;
  summary_diff_text: string;
}

interface MissionStep {
  step_number: number;
  step_kind: string;
  badge: string;
  title: string;
  why_now: string;
  estimated_minutes: number;
  completed: boolean;
  cta_label: string;
  href: string;
  concept_id?: number;
  problem_id?: number;
}

interface TodayCopilotData {
  today_ist: string;
  current_time_ist: string;
  weekday_name: string;
  readiness: ReadinessData;
  latest_replan: ReplanItem | null;
  mission?: {
    completed_steps: number;
    total_steps: number;
    current_step: MissionStep | null;
    mission_steps: MissionStep[];
  };
}

export default function TodayWorkbenchPage() {
  const router = useRouter();
  const { setPageContext, startBlockTimer } = useStudio();

  const [data, setData] = useState<TodayCopilotData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [liveIstTime, setLiveIstTime] = useState<string>("");

  // Daily prompt time (IST) & manual completion overrides for today
  const [promptTime, setPromptTime] = useState<string>("18:00");
  const [manualDone, setManualDone] = useState<Record<number, boolean>>({});
  const [notifEnabled, setNotifEnabled] = useState<boolean>(false);
  const [promptFiredToday, setPromptFiredToday] = useState<boolean>(false);

  // Compact daily check-in state
  const [availHours, setAvailHours] = useState<string>("3.0");
  const [energy, setEnergy] = useState<"Low" | "Medium" | "High">("Medium");
  const [submittingCheckin, setSubmittingCheckin] = useState<boolean>(false);
  const [dayPulseSleepMin, setDayPulseSleepMin] = useState<number>(0);

  // DayPulse -> Studio recovery bridge (reads local IndexedDB sleep)
  useEffect(() => {
    const today = getTodayIso();
    db.dailyLogs
      .get(today)
      .then((dpLog) => {
        if (dpLog && dpLog.sleep.durationMin > 0) {
          setDayPulseSleepMin(dpLog.sleep.durationMin);
          const suggested = suggestStudioEnergyFromSleep(dpLog.sleep.durationMin);
          if (suggested) setEnergy(suggested);
        }
      })
      .catch(() => {});
  }, []);

  const loadCopilot = useCallback(async () => {
    setLoading(true);
    try {
      const [res, prof] = await Promise.all([
        apiFetch<TodayCopilotData>("/api/copilot/today"),
        apiFetch<{ weekday_start_time: string; weekend_start_time: string }>("/api/profile").catch(
          () => ({ weekday_start_time: "18:00", weekend_start_time: "10:00" })
        ),
      ]);
      setData(res);
      const isWknd = res.weekday_name === "Saturday" || res.weekday_name === "Sunday";
      setAvailHours(isWknd ? "6.0" : "3.0");

      const savedPrompt = window.localStorage.getItem("fps_daily_prompt_time");
      setPromptTime(savedPrompt || (isWknd ? prof.weekend_start_time : prof.weekday_start_time));

      const doneKey = `fps_done_${res.today_ist}`;
      try {
        const raw = window.localStorage.getItem(doneKey);
        if (raw) setManualDone(JSON.parse(raw));
      } catch {
        // ignore
      }

      setPageContext({
        route: "/",
        concept_title: res.mission?.current_step?.title || "Today",
      });

      // Mirror active Studio mission into Dexie so DayPulse Today displays it even offline
      if (res.mission) {
        db.studioCache
          .put({
            key: "today",
            date: res.today_ist,
            completedSteps: res.mission.completed_steps,
            totalSteps: res.mission.total_steps,
            currentTitle: res.mission.current_step?.title || "All Studio steps complete",
            currentHref: res.mission.current_step?.href || "/",
            currentMinutes: res.mission.current_step?.estimated_minutes || 0,
            updatedAt: new Date().toISOString(),
          })
          .catch(() => {});
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [setPageContext]);

  useEffect(() => {
    loadCopilot();
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifEnabled(Notification.permission === "granted");
    }
  }, [loadCopilot]);

  useEffect(() => {
    const tick = () => {
      const hhmm = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
      setLiveIstTime(hhmm);
    };
    tick();
    const iv = setInterval(tick, 15000);
    return () => clearInterval(iv);
  }, []);

  const steps: MissionStep[] = (data?.mission?.mission_steps || []).map((st) => ({
    ...st,
    completed: st.completed || Boolean(manualDone[st.step_number]),
  }));

  const remainingSteps = steps.filter((s) => !s.completed);
  const completedCount = steps.length - remainingSteps.length;
  const remainingMins = remainingSteps.reduce((acc, s) => acc + s.estimated_minutes, 0);
  const suggestedStep = remainingSteps[0] || null;
  const allDoneToday = steps.length > 0 && remainingSteps.length === 0;

  // Fire optional browser notification when current IST reaches promptTime & tasks remain
  useEffect(() => {
    if (
      !liveIstTime ||
      !promptTime ||
      promptFiredToday ||
      remainingSteps.length === 0 ||
      !notifEnabled
    ) {
      return;
    }
    if (liveIstTime >= promptTime && typeof window !== "undefined" && "Notification" in window) {
      new Notification("FirstPrinciples — Daily Study Prompt", {
        body: `You have ${remainingSteps.length} task(s) (${remainingMins}m) left today. Suggested next: ${remainingSteps[0].title}`,
      });
      setPromptFiredToday(true);
    }
  }, [liveIstTime, promptTime, promptFiredToday, remainingSteps, remainingMins, notifEnabled]);

  const toggleManualDone = (stepNum: number) => {
    if (!data) return;
    setManualDone((prev) => {
      const next = { ...prev, [stepNum]: !prev[stepNum] };
      window.localStorage.setItem(`fps_done_${data.today_ist}`, JSON.stringify(next));
      return next;
    });
  };

  const handleSavePromptTime = async (val: string) => {
    setPromptTime(val);
    setPromptFiredToday(false);
    window.localStorage.setItem("fps_daily_prompt_time", val);
    try {
      const isWknd = data?.weekday_name === "Saturday" || data?.weekday_name === "Sunday";
      await apiFetch("/api/profile", {
        method: "PUT",
        body: JSON.stringify(isWknd ? { weekend_start_time: val } : { weekday_start_time: val }),
      });
    } catch {
      // ignore
    }
  };

  const requestNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setNotifEnabled(perm === "granted");
  };

  const handleLaunchTask = (step: MissionStep) => {
    startBlockTimer({
      id: step.step_number,
      title: step.title,
      block_type: step.step_kind,
      duration_minutes: step.estimated_minutes,
      start_time: liveIstTime || "Now",
      end_time: `+${step.estimated_minutes}m`,
      concept_id: step.concept_id ?? null,
      href: step.href,
    });
    router.push(step.href);
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCheckin(true);
    try {
      await apiFetch("/api/copilot/checkin", {
        method: "POST",
        body: JSON.stringify({
          available_hours: parseFloat(availHours) || 3.0,
          energy_level: energy,
          notes: "",
        }),
      });
      await loadCopilot();
    } finally {
      setSubmittingCheckin(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-16 text-sm" style={{ color: "var(--ink-muted)" }}>
        Loading today&apos;s tasks...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="py-12 max-w-lg mx-auto indie-card rounded-xl p-6 space-y-4">
        <h2 className="font-serif text-2xl font-semibold" style={{ color: "var(--ink-primary)" }}>
          MacBook Studio Backend Offline
        </h2>
        <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
          FirstPrinciples Studio&apos;s Python/SQL sandbox and AI Tutor run on your MacBook Air
          (start with <code>./start.sh --prod</code> or <code>DayPulse Studio.app</code>).
          Your <strong>DayPulse</strong> daily tracker works 100% offline right now.
        </p>
        <Link
          href="/daypulse"
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg text-xs font-semibold text-white"
          style={{ backgroundColor: "var(--accent-sage)" }}
        >
          Open DayPulse (Offline Ready) <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  const isPastPromptTime = Boolean(liveIstTime && promptTime && liveIstTime >= promptTime);
  const suggestedEnergy = suggestStudioEnergyFromSleep(dayPulseSleepMin);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
      {/* LEFT MAIN COLUMN (8 cols — Flexible Daily Checklist, Zero Rigid Time Slots) */}
      <div className="lg:col-span-8 space-y-9">
        {/* Greeting + Live IST Clock */}
        <section className="space-y-1">
          <div className="text-xs font-mono tracking-wide" style={{ color: "var(--ink-muted)" }}>
            {data.weekday_name}, {data.today_ist} · {liveIstTime || data.current_time_ist.slice(0, 5)} IST · {data.readiness.days_until_deadline}d to May 2027
          </div>
          <h1 className="font-serif text-4xl font-semibold tracking-tight" style={{ color: "var(--ink-primary)" }}>
            {allDoneToday ? "All tasks done for today." : "Today's Tasks"}
          </h1>
          <p className="text-sm pt-1" style={{ color: "var(--ink-secondary)" }}>
            {allDoneToday
              ? "Every daily milestone is checked off. Rest up or browse extra problems in Practice."
              : "Pick any task below in any order throughout the day — just finish all of them before tonight."}
          </p>
          {dayPulseSleepMin > 0 && (
            <div className="pt-2 flex flex-wrap items-center gap-2 text-xs">
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono"
                style={{
                  backgroundColor: "var(--accent-plum-soft)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--accent-plum)",
                }}
              >
                <Moon className="w-3.5 h-3.5" />
                DayPulse Sleep: {formatSleepDuration(dayPulseSleepMin)}
                {suggestedEnergy ? ` → Suggested Energy: ${suggestedEnergy}` : ""}
              </span>
              <Link
                href="/daypulse"
                className="underline font-medium"
                style={{ color: "var(--accent-sage)" }}
              >
                Open DayPulse →
              </Link>
            </div>
          )}
        </section>

        {/* Time-Aware Prompt Banner (Fires cleanly once daily prompt time arrives) */}
        {!allDoneToday && isPastPromptTime && suggestedStep && (
          <div
            className="pl-4 py-2 border-l-2 flex flex-wrap items-center justify-between gap-3 text-xs"
            style={{ borderColor: "var(--accent-ochre)" }}
          >
            <div>
              <span className="font-mono font-bold uppercase" style={{ color: "var(--accent-ochre)" }}>
                Daily Prompt ({promptTime} IST reached)
              </span>
              <p className="mt-0.5" style={{ color: "var(--ink-primary)" }}>
                {remainingSteps.length} task{remainingSteps.length > 1 ? "s" : ""} ({remainingMins} min) remaining today.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLaunchTask(suggestedStep)}
              className="px-3.5 py-1.5 rounded-md text-white font-semibold"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              Start next ({suggestedStep.estimated_minutes}m) →
            </button>
          </div>
        )}

        {/* Suggested Next Task (Optional Nudge — User Can Still Pick Any Task Below) */}
        {suggestedStep && (
          <section
            className="pl-5 border-l-2 space-y-2.5"
            style={{ borderColor: "var(--accent-terracotta)" }}
          >
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider">
              <span className="font-bold" style={{ color: "var(--accent-terracotta)" }}>
                Suggested Next · {suggestedStep.badge}
              </span>
              <span style={{ color: "var(--ink-muted)" }}>· ~{suggestedStep.estimated_minutes} min</span>
            </div>

            <h2
              className="font-serif text-2xl font-medium leading-snug"
              style={{ color: "var(--ink-primary)" }}
            >
              {suggestedStep.title}
            </h2>

            <p className="text-sm leading-relaxed max-w-2xl" style={{ color: "var(--ink-secondary)" }}>
              {suggestedStep.why_now}
            </p>

            <div className="pt-1 flex items-center gap-4">
              <button
                type="button"
                onClick={() => handleLaunchTask(suggestedStep)}
                className="px-4 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-2 transition hover:opacity-90"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {suggestedStep.cta_label}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
                or pick any task below
              </span>
            </div>
          </section>
        )}

        {/* FLEXIBLE DAILY CHECKLIST — Pick Any Order, Finish All Today */}
        <section className="space-y-3">
          <div className="space-y-2 pb-2 border-b" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-mono uppercase tracking-wider font-semibold" style={{ color: "var(--ink-muted)" }}>
                Finish All {steps.length} Today
              </h3>
              <span className="text-xs font-mono" style={{ color: "var(--ink-primary)" }}>
                {completedCount}/{steps.length} done · {remainingMins}m left
              </span>
            </div>
            <div className="h-[3px] w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--border-hairline)" }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${steps.length ? Math.round((100 * completedCount) / steps.length) : 0}%`,
                  backgroundColor: "var(--accent-sage)",
                }}
              />
            </div>
          </div>

          <div className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
            {steps.map((st) => (
              <div
                key={st.step_number}
                className="py-3.5 flex items-center justify-between gap-4 group"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  {/* Click circle to manually toggle done */}
                  <button
                    type="button"
                    onClick={() => toggleManualDone(st.step_number)}
                    title={st.completed ? "Mark incomplete" : "Mark done for today"}
                    className="w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition"
                    style={
                      st.completed
                        ? {
                            backgroundColor: "var(--accent-sage)",
                            borderColor: "var(--accent-sage)",
                            color: "#ffffff",
                          }
                        : {
                            borderColor: "var(--border-strong)",
                          }
                    }
                  >
                    {st.completed && <Check className="w-3 h-3" />}
                  </button>

                  {/* Click title to open and start that task anytime */}
                  <button
                    type="button"
                    onClick={() => handleLaunchTask(st)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div
                      className={`text-sm font-medium truncate group-hover:underline ${
                        st.completed ? "line-through opacity-50" : ""
                      }`}
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {st.title}
                    </div>
                    <div className="text-[11px] font-mono mt-0.5" style={{ color: "var(--ink-muted)" }}>
                      {st.badge.toLowerCase()} · ~{st.estimated_minutes} min
                    </div>
                  </button>
                </div>

                {!st.completed && (
                  <button
                    type="button"
                    onClick={() => handleLaunchTask(st)}
                    className="text-xs font-mono px-2.5 py-1 rounded-md border transition hover:opacity-80 shrink-0"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    Start →
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* RIGHT QUIET MARGIN (4 cols — Daily Prompt Time + Readiness + Energy) */}
      <aside
        className="lg:col-span-4 space-y-8 lg:pl-8 lg:border-l"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {/* Daily Prompt Time Setting */}
        <section className="space-y-3">
          <h3 className="text-xs font-mono uppercase tracking-wider font-semibold" style={{ color: "var(--ink-muted)" }}>
            Daily Prompt Time (IST)
          </h3>
          <p className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
            Prompt me if tasks are still unfinished after this time. Until then, pick any task whenever you&apos;re free.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={promptTime}
              onChange={(e) => handleSavePromptTime(e.target.value)}
              className="rounded-md px-2.5 py-1.5 text-xs font-mono border focus:outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="button"
              onClick={requestNotifications}
              className="px-2.5 py-1.5 rounded-md border text-xs flex items-center gap-1.5 transition hover:opacity-80"
              style={{
                backgroundColor: notifEnabled ? "var(--accent-sage-soft)" : "var(--bg-surface)",
                borderColor: notifEnabled ? "var(--accent-sage)" : "var(--border-hairline)",
                color: notifEnabled ? "var(--accent-sage)" : "var(--ink-secondary)",
              }}
            >
              <Bell className="w-3.5 h-3.5" />
              {notifEnabled ? "Alerts On" : "Enable Alert"}
            </button>
          </div>
        </section>

        {/* Typographic Readiness Ledger */}
        <section className="space-y-4 pt-6 border-t" style={{ borderColor: "var(--border-hairline)" }}>
          <h3 className="text-xs font-mono uppercase tracking-wider font-semibold" style={{ color: "var(--ink-muted)" }}>
            May 2027 Readiness
          </h3>

          <div className="space-y-3.5">
            {[
              { label: "Fresher Interviews", val: data.readiness.fresher_interviews_pct, color: "var(--accent-terracotta)" },
              { label: "QML Thesis & Viva", val: data.readiness.thesis_defense_pct, color: "var(--accent-sage)" },
              { label: "Govt & Tech Exams", val: data.readiness.exam_readiness_pct, color: "var(--accent-cobalt)" },
              { label: "Critical Path", val: data.readiness.overall_critical_path_pct, color: "var(--accent-ochre)" },
            ].map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span style={{ color: "var(--ink-secondary)" }}>{row.label}</span>
                  <span className="font-mono font-semibold" style={{ color: "var(--ink-primary)" }}>
                    {row.val}%
                  </span>
                </div>
                <div className="h-[3px] w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--border-hairline)" }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(3, row.val)}%`, backgroundColor: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Compact Energy / Hours Check-In */}
        <form
          onSubmit={handleCheckIn}
          className="space-y-3 pt-6 border-t"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <h3 className="text-xs font-mono uppercase tracking-wider font-semibold" style={{ color: "var(--ink-muted)" }}>
            Today&apos;s Capacity
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="14"
              value={availHours}
              onChange={(e) => setAvailHours(e.target.value)}
              className="rounded-md px-2.5 py-1.5 text-xs font-mono border focus:outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
              aria-label="Hours available today"
            />
            <select
              value={energy}
              onChange={(e) => setEnergy(e.target.value as "Low" | "Medium" | "High")}
              className="rounded-md px-2.5 py-1.5 text-xs border focus:outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              <option value="Low">Low energy</option>
              <option value="Medium">Medium energy</option>
              <option value="High">High energy</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submittingCheckin}
            className="w-full py-1.5 rounded-md border text-xs font-medium transition hover:opacity-80 disabled:opacity-50"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
              color: "var(--ink-primary)",
            }}
          >
            {submittingCheckin ? "Adjusting..." : "Adjust load"}
          </button>
        </form>

        {data.latest_replan && (
          <section className="pt-6 border-t space-y-1 text-xs" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="font-mono text-[10px] uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
              Latest Note ({data.latest_replan.triggered_by})
            </div>
            <p className="leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              {data.latest_replan.summary_diff_text}
            </p>
          </section>
        )}
      </aside>
    </div>
  );
}

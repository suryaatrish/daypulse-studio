"use client";

import React, { useState } from "react";
import {
  CheckCircle,
  Clock,
  FastForward,
  HelpCircle,
  Pause,
  Play,
  PlusCircle,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useStudio } from "@/lib/context";
import { patchDailyLog } from "@/lib/daypulse/db";
import { getCurrentTimeHHmm, getTodayIso } from "@/lib/daypulse/date";

export default function SessionTimerBar() {
  const {
    activeBlock,
    stopBlockTimer,
    elapsedSeconds,
    timerRunning,
    setTimerRunning,
    extendActiveBlockMinutes,
    triggerTutorPrompt,
  } = useStudio();

  const [statusToast, setStatusToast] = useState<string>("");

  if (!activeBlock) return null;

  const totalPlannedSec = activeBlock.duration_minutes * 60;
  const remainingSec = Math.max(0, totalPlannedSec - elapsedSeconds);
  const minsRem = Math.floor(remainingSec / 60);
  const secsRem = remainingSec % 60;
  const actualMins = Math.max(1, Math.round(elapsedSeconds / 60));

  const sendAction = async (
    action: "complete_early" | "extend_20m" | "stuck" | "short_on_time"
  ) => {
    try {
      await apiFetch(`/api/copilot/blocks/${activeBlock.id}/action`, {
        method: "POST",
        body: JSON.stringify({
          action,
          actual_minutes: actualMins,
        }),
      });

      if (action === "extend_20m") {
        extendActiveBlockMinutes(20);
        setStatusToast("+20m added & downstream IST blocks shifted.");
      } else if (action === "stuck") {
        triggerTutorPrompt(
          `I'm stuck on study block "${activeBlock.title}". Break down the exact prerequisite invariant I need in 15 minutes with a small numerical example.`
        );
        setStatusToast("Opened Tutor with 15-min prerequisite breakdown.");
      } else if (action === "complete_early") {
        patchDailyLog(getTodayIso(), (cur) => ({
          ...cur,
          work: {
            ...cur.work,
            studyMinutes: cur.work.studyMinutes + actualMins,
            studyNote: cur.work.studyNote || activeBlock.title,
          },
        })).catch(() => {});
        const nowHHmm = getCurrentTimeHHmm();
        setStatusToast(
          nowHHmm >= "21:15"
            ? `Logged +${actualMins}m to DayPulse. Past 21:15 — protect Me Time!`
            : `Logged +${actualMins}m to DayPulse & ready for next block.`
        );
        setTimeout(() => stopBlockTimer(), 1400);
      } else if (action === "short_on_time") {
        patchDailyLog(getTodayIso(), (cur) => ({
          ...cur,
          work: {
            ...cur.work,
            studyMinutes: cur.work.studyMinutes + actualMins,
            studyNote: cur.work.studyNote || activeBlock.title,
          },
        })).catch(() => {});
        setStatusToast(`Saved +${actualMins}m to DayPulse & carried remainder.`);
        setTimeout(() => stopBlockTimer(), 1400);
      }
    } catch {
      setStatusToast("Action recorded locally.");
    }
  };

  return (
    <div className="sticky top-0 z-30 bg-indigo-950/95 backdrop-blur border-b border-indigo-500/40 px-4 py-2.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="px-2.5 py-1 rounded-md bg-indigo-500/25 border border-indigo-400/40 font-mono text-sm font-bold text-indigo-200 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-indigo-300" />
            {String(minsRem).padStart(2, "0")}:{String(secsRem).padStart(2, "0")}
          </div>
          <div>
            <div className="text-xs font-semibold text-white">
              Active Session: {activeBlock.title}
            </div>
            <div className="text-[11px] text-indigo-300">
              {activeBlock.start_time}–{activeBlock.end_time} IST ({activeBlock.duration_minutes}m budget)
              {statusToast && <span className="ml-2 text-emerald-300 font-medium">• {statusToast}</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTimerRunning(!timerRunning)}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1"
          >
            {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {timerRunning ? "Pause" : "Resume"}
          </button>

          <button
            type="button"
            onClick={() => sendAction("complete_early")}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1"
          >
            <CheckCircle className="w-3.5 h-3.5" /> Done Early
          </button>

          <button
            type="button"
            onClick={() => sendAction("extend_20m")}
            className="px-2.5 py-1 rounded bg-sky-600/80 hover:bg-sky-500 text-xs font-medium text-white flex items-center gap-1"
          >
            <PlusCircle className="w-3.5 h-3.5" /> +20m
          </button>

          <button
            type="button"
            onClick={() => sendAction("stuck")}
            className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white flex items-center gap-1"
          >
            <HelpCircle className="w-3.5 h-3.5" /> I&apos;m Stuck
          </button>

          <button
            type="button"
            onClick={() => sendAction("short_on_time")}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-amber-200 flex items-center gap-1"
          >
            <FastForward className="w-3.5 h-3.5" /> Short on Time
          </button>

          <button
            type="button"
            onClick={stopBlockTimer}
            className="p-1 rounded hover:bg-indigo-900 text-indigo-300"
            title="Dismiss timer bar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

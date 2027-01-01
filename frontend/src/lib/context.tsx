"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface PageTutorContext {
  route: string;
  concept_id?: number | null;
  concept_title?: string;
  code?: string;
  error?: string;
  notes?: string;
}

export interface ActiveTimerBlock {
  id: number;
  title: string;
  block_type: string;
  duration_minutes: number;
  start_time: string;
  end_time: string;
  concept_id?: number | null;
  href?: string;
}

export interface ApiSettingsStatus {
  api_key_configured: boolean;
  api_key_masked: string;
  api_key_source: string;
  reasoning_model: string;
  fast_model: string;
  enable_live_web_default: boolean;
}

interface StudioContextValue {
  pageContext: PageTutorContext;
  setPageContext: React.Dispatch<React.SetStateAction<PageTutorContext>>;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  queuedTutorPrompt: string | null;
  triggerTutorPrompt: (prompt: string) => void;
  clearQueuedTutorPrompt: () => void;
  activeBlock: ActiveTimerBlock | null;
  startBlockTimer: (blk: ActiveTimerBlock) => void;
  stopBlockTimer: () => void;
  elapsedSeconds: number;
  timerRunning: boolean;
  setTimerRunning: (r: boolean) => void;
  extendActiveBlockMinutes: (extraMins: number) => void;
  settingsStatus: ApiSettingsStatus | null;
  refreshSettingsStatus: () => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [pageContext, setPageContext] = useState<PageTutorContext>({ route: "/" });
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [queuedTutorPrompt, setQueuedTutorPrompt] = useState<string | null>(null);

  const [activeBlock, setActiveBlock] = useState<ActiveTimerBlock | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [settingsStatus, setSettingsStatus] = useState<ApiSettingsStatus | null>(null);

  const refreshSettingsStatus = useCallback(async () => {
    try {
      const s = await apiFetch<ApiSettingsStatus>("/api/settings");
      setSettingsStatus(s);
    } catch {
      // backend still booting
    }
  }, []);

  useEffect(() => {
    refreshSettingsStatus();
  }, [refreshSettingsStatus]);

  useEffect(() => {
    if (!timerRunning || !activeBlock) return;
    const iv = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(iv);
  }, [timerRunning, activeBlock]);

  const startBlockTimer = useCallback((blk: ActiveTimerBlock) => {
    setActiveBlock(blk);
    setElapsedSeconds(0);
    setTimerRunning(true);
  }, []);

  const stopBlockTimer = useCallback(() => {
    setTimerRunning(false);
    setActiveBlock(null);
    setElapsedSeconds(0);
  }, []);

  const extendActiveBlockMinutes = useCallback((extraMins: number) => {
    setActiveBlock((prev) =>
      prev ? { ...prev, duration_minutes: prev.duration_minutes + extraMins } : null
    );
  }, []);

  const triggerTutorPrompt = useCallback((prompt: string) => {
    setChatOpen(true);
    setQueuedTutorPrompt(prompt);
  }, []);

  const clearQueuedTutorPrompt = useCallback(() => {
    setQueuedTutorPrompt(null);
  }, []);

  return (
    <StudioContext.Provider
      value={{
        pageContext,
        setPageContext,
        chatOpen,
        setChatOpen,
        queuedTutorPrompt,
        triggerTutorPrompt,
        clearQueuedTutorPrompt,
        activeBlock,
        startBlockTimer,
        stopBlockTimer,
        elapsedSeconds,
        timerRunning,
        setTimerRunning,
        extendActiveBlockMinutes,
        settingsStatus,
        refreshSettingsStatus,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used inside StudioProvider");
  }
  return ctx;
}

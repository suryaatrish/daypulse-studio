"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Calendar,
  Compass,
  Dumbbell,
  LayoutGrid,
  LineChart,
  MessageSquare,
  Moon,
  MoreHorizontal,
  Search,
  Settings,
  Sparkles,
  Sun,
  Utensils,
  Wand2,
  X,
} from "lucide-react";
import { StudioProvider, useStudio } from "@/lib/context";
import SessionTimerBar from "@/components/SessionTimerBar";
import TutorChatSidebar from "@/components/TutorChatSidebar";
import CommandPalette from "@/components/CommandPalette";
import LearningPreferencesModal from "@/components/LearningPreferencesModal";
import PasscodeLockGate from "@/components/PasscodeLockGate";
import NotificationBell from "@/components/daypulse/NotificationBell";
import { useVisualViewportFix } from "@/lib/useVisualViewportFix";

const DAYPULSE_DESKTOP_NAV = [
  { href: "/daypulse", label: "Today", icon: Activity },
  { href: "/daypulse/calendar", label: "Calendar", icon: Calendar },
  { href: "/daypulse/fuel", label: "Fuel", icon: Utensils },
  { href: "/daypulse/move", label: "Move", icon: Dumbbell },
  { href: "/daypulse/trends", label: "Trends", icon: LineChart },
  { href: "/daypulse/settings", label: "Settings", icon: Settings },
];

const DAYPULSE_MOBILE_NAV = [
  { href: "/daypulse", label: "Today", icon: Activity },
  { href: "/daypulse/fuel", label: "Fuel", icon: Utensils },
  { href: "/daypulse/move", label: "Move", icon: Dumbbell },
  { href: "/daypulse/trends", label: "Trends", icon: LineChart },
  { href: "/daypulse/settings", label: "Settings", icon: Settings },
];

const STUDIO_MOBILE_MORE = [
  { href: "/exams", label: "Course Maker & Exams" },
  { href: "/portfolio", label: "Projects" },
  { href: "/thesis", label: "Viva Defense" },
  { href: "/career", label: "Career Pipeline" },
  { href: "/ingest", label: "Library" },
  { href: "/settings", label: "Studio Settings" },
];

function ShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { settingsStatus, chatOpen, setChatOpen } = useStudio();
  const [theme, setTheme] = useState<"paper" | "ink">("ink");
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [prefsOpen, setPrefsOpen] = useState<boolean>(false);
  const [moreOpen, setMoreOpen] = useState<boolean>(false);
  const [lastDayPulseHref, setLastDayPulseHref] = useState<string>("/daypulse");
  const [lastStudioHref, setLastStudioHref] = useState<string>("/");
  const [lastLearnHref, setLastLearnHref] = useState<string>("/learn/1");
  const { bottomBarStyle } = useVisualViewportFix();

  const isDayPulse = pathname.startsWith("/daypulse");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedDp = window.sessionStorage.getItem("dp_last_href");
    const savedSt = window.sessionStorage.getItem("studio_last_href");
    const savedLn = window.localStorage.getItem("studio_last_learn_href");
    if (savedDp) setLastDayPulseHref(savedDp);
    if (savedSt) setLastStudioHref(savedSt);
    if (savedLn) setLastLearnHref(savedLn);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname.startsWith("/daypulse")) {
      setLastDayPulseHref(pathname);
      window.sessionStorage.setItem("dp_last_href", pathname);
    } else {
      setLastStudioHref(pathname);
      window.sessionStorage.setItem("studio_last_href", pathname);
      if (pathname.startsWith("/learn/")) {
        setLastLearnHref(pathname);
        window.localStorage.setItem("studio_last_learn_href", pathname);
      }
    }
  }, [pathname]);

  const studioNav = [
    { href: "/", label: "Today" },
    { href: "/roadmap", label: "Roadmap" },
    { href: lastLearnHref, label: "Notebook" },
    { href: "/exams", label: "Courses & Exams" },
    { href: "/arena", label: "Practice" },
    { href: "/portfolio", label: "Projects" },
    { href: "/thesis", label: "Viva" },
    { href: "/career", label: "Career" },
    { href: "/ingest", label: "Library" },
    { href: "/settings", label: "Settings" },
  ];

  const studioMobilePrimary = [
    { href: "/", label: "Today", icon: LayoutGrid },
    { href: "/roadmap", label: "Roadmap", icon: Compass },
    { href: "/exams", label: "Courses", icon: Wand2 },
    { href: lastLearnHref, label: "Notebook", icon: BookOpen },
  ];

  // Dark-mode-first default (Warm Charcoal "ink"), respecting any saved preference
  useEffect(() => {
    const saved = window.localStorage.getItem("fps_theme");
    const initial: "paper" | "ink" = saved === "paper" ? "paper" : "ink";
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  // Smart default landing view on initial app open (Mobile -> DayPulse, Desktop -> Studio, or user override)
  useEffect(() => {
    if (pathname !== "/") return;
    if (window.sessionStorage.getItem("dp_initial_routed")) return;
    window.sessionStorage.setItem("dp_initial_routed", "1");
    const pref = window.localStorage.getItem("dp_landing_pref") || "auto";
    if (pref === "daypulse" || (pref === "auto" && window.innerWidth < 768)) {
      router.replace("/daypulse");
    }
  }, [pathname, router]);

  // Register offline Service Worker safely without blocking dev startup
  useEffect(() => {
    if (
      process.env.NODE_ENV === "production" &&
      typeof window !== "undefined" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: "paper" | "ink" = prev === "paper" ? "ink" : "paper";
      document.documentElement.setAttribute("data-theme", next);
      window.localStorage.setItem("fps_theme", next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setChatOpen(!chatOpen);
      } else if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        router.push(isDayPulse ? lastStudioHref : lastDayPulseHref);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chatOpen, setChatOpen, isDayPulse, lastStudioHref, lastDayPulseHref, router]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimal Single-Row Editorial Top Navigation Bar */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          paddingTop: "env(safe-area-inset-top)",
          backgroundColor:
            theme === "paper" ? "rgba(250, 247, 242, 0.9)" : "rgba(20, 18, 16, 0.9)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="max-w-7xl mx-auto px-3 md:px-6 h-14 flex items-center justify-between gap-2 md:gap-3">
          {/* Brand + Unified DayPulse | Studio Mode Switcher */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href={isDayPulse ? "/daypulse" : "/"}
              className="flex items-center gap-2 shrink-0"
            >
              <span
                className="w-7 h-7 rounded-md flex items-center justify-center font-serif italic font-bold text-sm text-white"
                style={{
                  backgroundColor: isDayPulse
                    ? "var(--accent-sage)"
                    : "var(--accent-terracotta)",
                }}
              >
                {isDayPulse ? "d" : "f"}
              </span>
              <span
                className="hidden sm:inline font-serif text-base font-semibold tracking-tight"
                style={{ color: "var(--ink-primary)" }}
              >
                {isDayPulse ? "DayPulse" : "FirstPrinciples"}
              </span>
            </Link>

            <div
              className="inline-flex rounded-lg border p-0.5 gap-0.5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <Link
                href={isDayPulse ? "/daypulse" : lastDayPulseHref}
                title="Switch to DayPulse (Alt+S)"
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition"
                style={
                  isDayPulse
                    ? { backgroundColor: "var(--accent-sage)", color: "#ffffff" }
                    : { color: "var(--ink-muted)" }
                }
              >
                DayPulse
              </Link>
              <Link
                href={!isDayPulse ? "/" : lastStudioHref}
                title="Switch to FirstPrinciples Studio (Alt+S)"
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold transition"
                style={
                  !isDayPulse
                    ? { backgroundColor: "var(--accent-terracotta)", color: "#ffffff" }
                    : { color: "var(--ink-muted)" }
                }
              >
                Studio
              </Link>
            </div>
          </div>

          {/* Desktop Inline Text Nav */}
          <nav className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar">
            {isDayPulse
              ? DAYPULSE_DESKTOP_NAV.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition"
                      style={
                        active
                          ? {
                              color: "var(--ink-primary)",
                              backgroundColor: "var(--bg-surface-alt)",
                              fontWeight: 600,
                            }
                          : { color: "var(--ink-muted)" }
                      }
                    >
                      {item.label}
                    </Link>
                  );
                })
              : studioNav.map((item) => {
                  const isLearn = item.href.startsWith("/learn") && pathname.startsWith("/learn");
                  const active = pathname === item.href || isLearn;
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      className="px-2 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition"
                      style={
                        active
                          ? {
                              color: "var(--ink-primary)",
                              backgroundColor: "var(--bg-surface-alt)",
                              fontWeight: 600,
                            }
                          : { color: "var(--ink-muted)" }
                      }
                    >
                      {item.label}
                    </Link>
                  );
                })}
          </nav>

          {/* Right Utilities: Goals & Skills, Bell, ⌘K, Tutor Drawer (Studio), Theme */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPrefsOpen(true)}
              className="px-2.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition hover:opacity-85"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--accent-terracotta)",
              }}
              title="Goals, Skills to Learn, Exams & Job Preferences"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Goals &amp; Skills</span>
            </button>

            <NotificationBell />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="px-2.5 py-1.5 rounded-md border text-xs font-mono flex items-center gap-1.5 transition hover:opacity-80"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-muted)",
              }}
              title="Quick Jump (⌘K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">⌘K</span>
            </button>

            {!isDayPulse && (
              <button
                type="button"
                onClick={() => setChatOpen(!chatOpen)}
                className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition hover:opacity-85"
                style={
                  chatOpen
                    ? {
                        backgroundColor: "var(--accent-terracotta)",
                        borderColor: "var(--accent-terracotta)",
                        color: "#ffffff",
                      }
                    : {
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--ink-secondary)",
                      }
                }
                title="Toggle Margin Tutor (⌘J)"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tutor</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-md border transition hover:opacity-80"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-secondary)",
              }}
              title={theme === "paper" ? "Switch to Warm Charcoal" : "Switch to Warm Paper"}
              aria-label="Toggle theme"
            >
              {theme === "paper" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Subtle API Key Notice (Studio routes only, never nags offline DayPulse) */}
      {!isDayPulse && settingsStatus && !settingsStatus.api_key_configured && (
        <div
          className="border-b px-4 py-1.5 text-xs flex items-center justify-center gap-3"
          style={{
            backgroundColor: "var(--accent-ochre-soft)",
            borderColor: "var(--border-hairline)",
            color: "var(--accent-ochre)",
          }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Offline mode — add a Gemini API key in Settings for live web grounding.</span>
          <Link href="/settings" className="underline font-semibold">
            Settings
          </Link>
        </div>
      )}

      <SessionTimerBar />

      {/* Open Full-Width Reading Canvas */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 md:px-6 py-5 md:py-8 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile Sticky Bottom Tab Bar (<768px) — Zoom-invariant via VisualViewport */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-md pb-safe"
        style={{
          backgroundColor:
            theme === "paper" ? "rgba(250, 247, 242, 0.96)" : "rgba(20, 18, 16, 0.96)",
          borderColor: "var(--border-hairline)",
          ...bottomBarStyle,
        }}
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {isDayPulse ? (
            DAYPULSE_MOBILE_NAV.map((item) => {
              const Icon = item.icon;
              const isTodayGroup =
                item.href === "/daypulse" &&
                (pathname === "/daypulse" || pathname === "/daypulse/calendar");
              const active = pathname === item.href || isTodayGroup;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium"
                  style={{
                    color: active ? "var(--accent-terracotta)" : "var(--ink-muted)",
                  }}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })
          ) : (
            <>
              {studioMobilePrimary.map((item) => {
                const Icon = item.icon;
                const isLearn = item.href.startsWith("/learn") && pathname.startsWith("/learn");
                const active = pathname === item.href || isLearn;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium"
                    style={{
                      color: active ? "var(--accent-terracotta)" : "var(--ink-muted)",
                    }}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium"
                style={{ color: moreOpen ? "var(--accent-terracotta)" : "var(--ink-muted)" }}
              >
                <MoreHorizontal className="w-5 h-5" />
                <span>More</span>
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Studio Mobile "More" Drawer */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-[2px]"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t p-5 space-y-3 pb-safe"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-strong)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-serif text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                FirstPrinciples Studio
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-lg border"
                style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {STUDIO_MOBILE_MORE.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className="min-h-[44px] px-3 rounded-lg border flex items-center text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/arena"
                onClick={() => setMoreOpen(false)}
                className="min-h-[44px] px-3 rounded-lg border flex items-center text-xs font-semibold"
                style={{
                  backgroundColor: "var(--bg-surface-alt)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                Practice Arena
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setPrefsOpen(true);
                }}
                className="min-h-[44px] px-3 rounded-lg border flex items-center gap-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--accent-cobalt-soft)",
                  borderColor: "var(--accent-cobalt)",
                  color: "var(--accent-cobalt)",
                }}
              >
                <Sparkles className="w-3.5 h-3.5" /> Goals &amp; Skills
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setChatOpen(true);
                }}
                className="col-span-2 min-h-[44px] px-3 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-2"
                style={{ backgroundColor: "var(--accent-terracotta)" }}
              >
                <MessageSquare className="w-4 h-4" /> Open Margin Tutor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Personal Passcode Unlock Overlay (when cloud lock is active) */}
      <PasscodeLockGate />

      {/* Always-On Global Goals, Skills, Exams & Job Preferences Drawer */}
      <LearningPreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />

      {/* Slide-Over Tutor Drawer (Zero Layout Crowding) */}
      <TutorChatSidebar />

      {/* ⌘K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPreferences={() => setPrefsOpen(true)}
      />
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <StudioProvider>
      <ShellInner>{children}</ShellInner>
    </StudioProvider>
  );
}

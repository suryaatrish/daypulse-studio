"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Code, Compass, Moon, Search, Sun, X } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface PaletteItem {
  id: string;
  group: "Pages" | "Concepts" | "Practice Problems" | "Actions";
  title: string;
  subtitle?: string;
  href?: string;
  action?: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  theme: "paper" | "ink";
  onToggleTheme: () => void;
  onOpenPreferences?: () => void;
}

const STATIC_PAGES: PaletteItem[] = [
  { id: "dp-today", group: "Pages", title: "DayPulse — Today", subtitle: "Ramp banner, daily rings, sleep, pool, study & me time", href: "/daypulse" },
  { id: "dp-calendar", group: "Pages", title: "DayPulse — Calendar Journal", subtitle: "Google Fit-style monthly activity rings, wins, watchouts & all-day logs", href: "/daypulse/calendar" },
  { id: "dp-fuel", group: "Pages", title: "DayPulse — Fuel", subtitle: "Hostel mess menu, Smart Food Fill, chai spacing & hydration", href: "/daypulse/fuel" },
  { id: "dp-move", group: "Pages", title: "DayPulse — Move", subtitle: "Strength workouts, rest timer, steps & cardio", href: "/daypulse/move" },
  { id: "dp-trends", group: "Pages", title: "DayPulse — Trends", subtitle: "Rolling charts, Sunday check-in & insights", href: "/daypulse/trends" },
  { id: "dp-settings", group: "Pages", title: "DayPulse — Settings", subtitle: "Targets, mess menu editor, Google Fit & JSON backup", href: "/daypulse/settings" },
  { id: "pg-today", group: "Pages", title: "Studio — Today", subtitle: "Daily workbench & guided queue", href: "/" },
  { id: "pg-roadmap", group: "Pages", title: "Studio — Roadmap", subtitle: "Critical-path roadmap & interactive dependency graph", href: "/roadmap" },
  { id: "pg-exams", group: "Pages", title: "Studio — Course Maker & Exams", subtitle: "Build Video/Audio/Text courses for any skill, job, or exam", href: "/exams" },
  { id: "pg-arena", group: "Pages", title: "Studio — Practice", subtitle: "1,762 Python, DSA & SQL problems", href: "/arena" },
  { id: "pg-portfolio", group: "Pages", title: "Studio — Projects", subtitle: "GitHub portfolio milestones", href: "/portfolio" },
  { id: "pg-thesis", group: "Pages", title: "Studio — Viva", subtitle: "MTech QML & SCES 2027 defense", href: "/thesis" },
  { id: "pg-career", group: "Pages", title: "Studio — Career", subtitle: "84 roles, JD analyzer & referral templates", href: "/career" },
  { id: "pg-ingest", group: "Pages", title: "Studio — Library", subtitle: "Ingest PDFs, URLs, syllabi & notes", href: "/ingest" },
  { id: "pg-settings", group: "Pages", title: "Studio — Settings", subtitle: "Gemini API key, IST hours & JSON backup", href: "/settings" },
];

export default function CommandPalette({
  open,
  onClose,
  theme,
  onToggleTheme,
  onOpenPreferences,
}: CommandPaletteProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState<string>("");
  const [concepts, setConcepts] = useState<PaletteItem[]>([]);
  const [problems, setProblems] = useState<PaletteItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  // Load 44 concepts once when palette opens
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIdx(0);
    setTimeout(() => inputRef.current?.focus(), 20);

    if (concepts.length === 0) {
      apiFetch<{
        tracks: Array<{
          phase: number;
          concepts: Array<{ id: number; title: string; mastery_score: number }>;
        }>;
      }>("/api/curriculum/roadmap")
        .then((res) => {
          const items: PaletteItem[] = [];
          for (const tr of res.tracks || []) {
            for (const c of tr.concepts || []) {
              items.push({
                id: `c-${c.id}`,
                group: "Concepts",
                title: c.title,
                subtitle: `Phase ${tr.phase} • ${Math.round(c.mastery_score)}% mastery`,
                href: `/learn/${c.id}`,
              });
            }
          }
          setConcepts(items);
        })
        .catch(() => {});
    }
  }, [open, concepts.length]);

  // Live search across 1,762 Arena problems when typing >= 2 chars
  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setProblems([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<Array<{ id: number; title: string; language: string; difficulty: string }>>(
        `/api/arena/problems?search=${encodeURIComponent(query.trim())}&limit=8`
      )
        .then((list) => {
          setProblems(
            list.map((p) => ({
              id: `p-${p.id}`,
              group: "Practice Problems",
              title: p.title,
              subtitle: `${p.language.toUpperCase()} • ${p.difficulty}`,
              href: `/arena?problemId=${p.id}`,
            }))
          );
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const themeAction: PaletteItem = {
      id: "act-theme",
      group: "Actions",
      title: theme === "paper" ? "Switch to Warm Charcoal (Dark)" : "Switch to Warm Paper (Light)",
      subtitle: "Toggle studio appearance",
      action: () => {
        onToggleTheme();
        onClose();
      },
    };

    const prefsAction: PaletteItem = {
      id: "act-prefs",
      group: "Actions",
      title: "Open Goals, Skills, Exams & Job Preferences",
      subtitle: "Configure technical/non-technical skills to learn & build courses on demand",
      action: () => {
        onClose();
        onOpenPreferences?.();
      },
    };

    const allBase = [prefsAction, ...STATIC_PAGES, themeAction, ...concepts];
    const filtered = q
      ? allBase.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            (i.subtitle || "").toLowerCase().includes(q)
        )
      : [prefsAction, ...STATIC_PAGES, themeAction, ...concepts.slice(0, 6)];

    return [...filtered.slice(0, 11), ...problems.slice(0, 6)];
  }, [query, concepts, problems, theme, onToggleTheme, onClose, onOpenPreferences]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const triggerItem = (item: PaletteItem) => {
    if (item.action) {
      item.action();
    } else if (item.href) {
      router.push(item.href);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl indie-card-elevated overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: "var(--ink-muted)" }} />
          <input
            ref={inputRef}
            type="text"
            name="command_palette_search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && results[selectedIdx]) {
                e.preventDefault();
                triggerItem(results[selectedIdx]);
              }
            }}
            placeholder="Jump to a concept, problem (1,762), or page..."
            className="flex-1 bg-transparent text-sm focus:outline-none"
            style={{ color: "var(--ink-primary)" }}
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:opacity-70"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
              No matching concepts or problems.
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => triggerItem(item)}
                  className="w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition"
                  style={{
                    backgroundColor: active ? "var(--bg-surface-alt)" : "transparent",
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.group === "Concepts" ? (
                      <BookOpen className="w-4 h-4 shrink-0" style={{ color: "var(--accent-cobalt)" }} />
                    ) : item.group === "Practice Problems" ? (
                      <Code className="w-4 h-4 shrink-0" style={{ color: "var(--accent-sage)" }} />
                    ) : item.group === "Actions" ? (
                      theme === "paper" ? (
                        <Moon className="w-4 h-4 shrink-0" style={{ color: "var(--accent-terracotta)" }} />
                      ) : (
                        <Sun className="w-4 h-4 shrink-0" style={{ color: "var(--accent-ochre)" }} />
                      )
                    ) : (
                      <Compass className="w-4 h-4 shrink-0" style={{ color: "var(--accent-terracotta)" }} />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate" style={{ color: "var(--ink-primary)" }}>
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] truncate" style={{ color: "var(--ink-muted)" }}>
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[11px] font-mono"
          style={{
            borderColor: "var(--border-hairline)",
            color: "var(--ink-muted)",
          }}
        >
          <span>↑↓ Navigate • ↵ Open • Esc Close</span>
          <span>⌘K Quick Jump</span>
        </div>
      </div>
    </div>
  );
}

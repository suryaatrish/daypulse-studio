"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Check,
  Code2,
  Compass,
  GraduationCap,
  HeartHandshake,
  Plus,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

export interface UserLearningPreferences {
  technical_skills: string[];
  non_technical_skills: string[];
  target_exams: string[];
  target_jobs: string[];
  learning_style: "first_principles_deep" | "practical_project_first" | "fast_crash_course";
  preferred_modality: "video_audio_interactive" | "visual_hands_on" | "text_and_quizzes";
  daily_minutes_budget: number;
  custom_notes: string;
}

const LOCAL_PREFS_KEY = "dp_learning_preferences_v1";

export const DEFAULT_USER_LEARNING_PREFS: UserLearningPreferences = {
  technical_skills: [
    "Python & Backend System Design",
    "Machine Learning & Anomaly Detection",
    "Analytical SQL & Data Engineering",
    "Quantum Machine Learning (QML)",
  ],
  non_technical_skills: [
    "Executive Communication & Storytelling",
    "Personal Finance & Index Investing",
    "Negotiation & Interview Presence",
  ],
  target_exams: [
    "BARC OCES / DGFS 2027",
    "GATE CS & Data Science (DA)",
    "ISRO Scientist-B / SEBI Grade A",
  ],
  target_jobs: [
    "AI / ML Engineer",
    "Applied Scientist / Research Engineer",
    "Backend / Data Platform Engineer",
  ],
  learning_style: "first_principles_deep",
  preferred_modality: "video_audio_interactive",
  daily_minutes_budget: 90,
  custom_notes: "",
};

export function loadLocalLearningPrefs(): UserLearningPreferences {
  if (typeof window === "undefined") return DEFAULT_USER_LEARNING_PREFS;
  try {
    const raw = window.localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_USER_LEARNING_PREFS;
    return { ...DEFAULT_USER_LEARNING_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_LEARNING_PREFS;
  }
}

export function saveLocalLearningPrefs(prefs: UserLearningPreferences): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent("dp-learning-prefs-updated", { detail: prefs }));
}

export default function LearningPreferencesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [prefs, setPrefs] = useState<UserLearningPreferences>(DEFAULT_USER_LEARNING_PREFS);
  const [savedBanner, setSavedBanner] = useState(false);

  const [newTech, setNewTech] = useState("");
  const [newNonTech, setNewNonTech] = useState("");
  const [newExam, setNewExam] = useState("");
  const [newJob, setNewJob] = useState("");

  useEffect(() => {
    if (!open) return;
    const local = loadLocalLearningPrefs();
    setPrefs(local);
    apiFetch<UserLearningPreferences>("/api/learning-preferences")
      .then((remote) => {
        const merged = { ...local, ...remote };
        setPrefs(merged);
        saveLocalLearningPrefs(merged);
      })
      .catch(() => {});
  }, [open]);

  const persistPrefs = useCallback(async (next: UserLearningPreferences) => {
    setPrefs(next);
    saveLocalLearningPrefs(next);
    try {
      await apiFetch("/api/learning-preferences", {
        method: "PUT",
        body: JSON.stringify(next),
      });
    } catch {
      // Offline local persistence already succeeded
    }
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 1800);
  }, []);

  const addItem = (
    field: "technical_skills" | "non_technical_skills" | "target_exams" | "target_jobs",
    value: string,
    clear: () => void
  ) => {
    const v = value.trim();
    if (!v) return;
    if (prefs[field].some((x) => x.toLowerCase() === v.toLowerCase())) {
      clear();
      return;
    }
    persistPrefs({ ...prefs, [field]: [...prefs[field], v] });
    clear();
  };

  const removeItem = (
    field: "technical_skills" | "non_technical_skills" | "target_exams" | "target_jobs",
    item: string
  ) => {
    persistPrefs({ ...prefs, [field]: prefs[field].filter((x) => x !== item) });
  };

  const launchCourseForTopic = (topic: string, kindLabel: string) => {
    onClose();
    const prompt = `Build a complete ${kindLabel} course for: ${topic}`;
    router.push(`/exams?build=${encodeURIComponent(prompt)}`);
  };

  if (!open) return null;

  const sections: Array<{
    key: "technical_skills" | "non_technical_skills" | "target_exams" | "target_jobs";
    title: string;
    subtitle: string;
    placeholder: string;
    inputVal: string;
    setInput: (s: string) => void;
    accent: string;
    soft: string;
    kindLabel: string;
    Icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }> = [
    {
      key: "technical_skills",
      title: "Technical Skills to Master",
      subtitle: "Programming, AI/ML, Systems, Math, Engineering, Cloud, Data",
      placeholder: "Add any technical skill (e.g. Rust, Kubernetes, System Design)...",
      inputVal: newTech,
      setInput: setNewTech,
      accent: "var(--accent-cobalt)",
      soft: "var(--accent-cobalt-soft)",
      kindLabel: "technical skill mastery",
      Icon: Code2,
    },
    {
      key: "non_technical_skills",
      title: "Non-Technical, Creative & Life Skills",
      subtitle: "Communication, Public Speaking, Finance, Languages, Music, Leadership, Writing",
      placeholder: "Add any non-technical skill (e.g. Public Speaking, Guitar, German, Investing)...",
      inputVal: newNonTech,
      setInput: setNewNonTech,
      accent: "var(--accent-sage)",
      soft: "var(--accent-sage-soft)",
      kindLabel: "practical first-principles skill",
      Icon: HeartHandshake,
    },
    {
      key: "target_exams",
      title: "Exams & Certifications to Prepare For",
      subtitle: "GATE, BARC, ISRO, UPSC, RBI, SEBI, CAT, GRE, CFA, University Exams",
      placeholder: "Add any exam or certification (e.g. GATE DA 2027, AWS Architect, CFA L1)...",
      inputVal: newExam,
      setInput: setNewExam,
      accent: "var(--accent-plum)",
      soft: "var(--accent-plum-soft)",
      kindLabel: "exam preparation",
      Icon: GraduationCap,
    },
    {
      key: "target_jobs",
      title: "Target Jobs, Roles & Interviews",
      subtitle: "Roles & companies you want tailored roadmaps and mock prep for",
      placeholder: "Add target job or role (e.g. Applied Scientist, Product Manager, Quant)...",
      inputVal: newJob,
      setInput: setNewJob,
      accent: "var(--accent-terracotta)",
      soft: "var(--accent-terracotta-soft)",
      kindLabel: "job & interview readiness",
      Icon: Briefcase,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl h-full border-l p-5 sm:p-6 flex flex-col gap-5 overflow-y-auto"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div
              className="text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5"
              style={{ color: "var(--accent-terracotta)" }}
            >
              <Compass className="w-3.5 h-3.5" />
              Always-On Goals, Skills &amp; Course Preferences
            </div>
            <h3 className="font-serif text-xl font-semibold mt-0.5" style={{ color: "var(--ink-primary)" }}>
              What Do You Want to Learn &amp; Prepare For?
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Add any technical skill, non-technical life skill, exam, or job role. Click <strong>Build Course</strong> on any item to generate a full Video + Audio + Text course on demand.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border shrink-0"
            style={{ borderColor: "var(--border-hairline)", color: "var(--ink-muted)" }}
            aria-label="Close preferences"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {savedBanner && (
          <div
            className="rounded-lg px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
            style={{ backgroundColor: "var(--accent-sage-soft)", color: "var(--accent-sage)" }}
          >
            <Check className="w-3.5 h-3.5" /> Saved to your profile &amp; synced with Course Maker
          </div>
        )}

        {/* Learning Style & Modality Controls */}
        <div
          className="rounded-xl border p-4 space-y-3"
          style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
        >
          <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--ink-primary)" }}>
            <Sliders className="w-3.5 h-3.5" style={{ color: "var(--accent-terracotta)" }} />
            Course Generation Style &amp; Study Preferences
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-[11px] font-medium" style={{ color: "var(--ink-muted)" }}>
                Teaching Depth
              </span>
              <select
                name="learning_style"
                value={prefs.learning_style}
                onChange={(e) =>
                  persistPrefs({
                    ...prefs,
                    learning_style: e.target.value as UserLearningPreferences["learning_style"],
                  })
                }
                className="w-full rounded-lg border px-2.5 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="first_principles_deep">First-Principles Deep</option>
                <option value="practical_project_first">Practical &amp; Hands-On</option>
                <option value="fast_crash_course">High-Speed Crash Course</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium" style={{ color: "var(--ink-muted)" }}>
                Primary Mode
              </span>
              <select
                name="preferred_modality"
                value={prefs.preferred_modality}
                onChange={(e) =>
                  persistPrefs({
                    ...prefs,
                    preferred_modality: e.target.value as UserLearningPreferences["preferred_modality"],
                  })
                }
                className="w-full rounded-lg border px-2.5 py-2 text-xs"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                <option value="video_audio_interactive">Interactive Video + Audio</option>
                <option value="visual_hands_on">Visuals + Practice Labs</option>
                <option value="text_and_quizzes">Notes + Active Quizzes</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium" style={{ color: "var(--ink-muted)" }}>
                Daily Study Target
              </span>
              <select
                name="daily_minutes_budget"
                value={prefs.daily_minutes_budget}
                onChange={(e) =>
                  persistPrefs({
                    ...prefs,
                    daily_minutes_budget: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-mono"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--ink-primary)",
                }}
              >
                {[30, 45, 60, 90, 120, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {m} min / day
                  </option>
                ))}
              </select>
            </label>
          </div>

          <input
            type="text"
            name="custom_learning_notes"
            value={prefs.custom_notes}
            onChange={(e) => setPrefs({ ...prefs, custom_notes: e.target.value })}
            onBlur={() => persistPrefs(prefs)}
            placeholder="Optional personal context (e.g. 'Use Indian examples, connect technical concepts to practical projects')..."
            className="w-full rounded-lg border px-3 py-2 text-xs"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* 4 Editable Goal Buckets with 1-Click Build Course Triggers */}
        {sections.map((sec) => {
          const Icon = sec.Icon;
          const items = prefs[sec.key];
          return (
            <div
              key={sec.key}
              className="rounded-xl border p-4 space-y-3"
              style={{ backgroundColor: "var(--bg-surface-alt)", borderColor: "var(--border-hairline)" }}
            >
              <div>
                <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: sec.accent }}>
                  <Icon className="w-3.5 h-3.5" />
                  {sec.title} ({items.length})
                </div>
                <p className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                  {sec.subtitle}
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addItem(sec.key, sec.inputVal, () => sec.setInput(""));
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  name={`add_${sec.key}`}
                  value={sec.inputVal}
                  onChange={(e) => sec.setInput(e.target.value)}
                  placeholder={sec.placeholder}
                  className="flex-1 min-h-[38px] rounded-lg border px-3 text-xs"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--ink-primary)",
                  }}
                />
                <button
                  type="submit"
                  className="min-h-[38px] px-3 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1 shrink-0"
                  style={{ backgroundColor: sec.accent }}
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>

              <div className="space-y-1.5">
                {items.map((item) => (
                  <div
                    key={item}
                    className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <span className="text-xs font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                      {item}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => launchCourseForTopic(item, sec.kindLabel)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition hover:opacity-90"
                        style={{ backgroundColor: sec.soft, color: sec.accent }}
                        title="Generate full Roadmap + Video/Audio/Text lessons for this topic"
                      >
                        <Sparkles className="w-3 h-3" /> Build Course
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(sec.key, item)}
                        className="p-1 rounded hover:opacity-100 opacity-60"
                        style={{ color: "var(--ink-muted)" }}
                        aria-label={`Remove ${item}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

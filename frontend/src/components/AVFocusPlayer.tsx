"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Captions,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  Film,
  Flame,
  GraduationCap,
  Headphones,
  HelpCircle,
  MessageSquare,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
  X,
} from "lucide-react";
import MathRenderer from "@/components/MathRenderer";
import InteractivePlot, { VisualSpec } from "@/components/InteractivePlot";
import ConceptVideoStage from "@/components/ConceptVideoStage";
import ScratchpadCanvas from "@/components/ScratchpadCanvas";
import { FocusAudioEngine, playFocusChime, SoundscapeMode } from "@/components/FocusAudioEngine";
import { getApiBase } from "@/lib/api";

const NEURAL_VOICES = [
  { id: "gemini:Charon", label: "Charon · Warm Mentor (Gemini Studio)" },
  { id: "gemini:Kore", label: "Kore · Crisp Tutor (Gemini Studio)" },
  { id: "gemini:Puck", label: "Puck · Engaging Explainer (Gemini Studio)" },
  { id: "gemini:Fenrir", label: "Fenrir · Deep Calm Focus (Gemini Studio)" },
  { id: "gemini:Aoede", label: "Aoede · Natural Storyteller (Gemini Studio)" },
  { id: "gemini:Zephyr", label: "Zephyr · Bright & Clear (Gemini Studio)" },
  { id: "edge:en-US-AndrewMultilingualNeural", label: "Andrew · Documentary (Edge Neural)" },
  { id: "edge:en-US-AvaMultilingualNeural", label: "Ava · Expressive (Edge Neural)" },
];

export interface AVLessonData {
  concept_title: string;
  tagline: string;
  intuition_first: string;
  prerequisites_checklist: {
    prerequisite_concepts: string[];
    readiness_questions: Array<{ question: string; quick_answer: string }>;
  };
  math_derivation: Array<{
    step_number: number;
    step_title: string;
    latex_equation: string;
    symbol_definitions: string[];
    why_this_step_works: string;
    geometric_meaning: string;
  }>;
  examples: {
    real_world_analogy: string;
    worked_numerical_hand_calc: string;
    edge_cases_and_counterexamples: string;
    scratch_python_numpy_code: string;
    domain_linked_example: string;
    interactive_visual_spec: VisualSpec;
  };
  active_checks?: {
    mcqs: Array<{
      question: string;
      options: string[];
      correct_index: number;
      explanation: string;
    }>;
  };
}

interface AVFocusPlayerProps {
  lesson: AVLessonData;
  trackTitle: string;
  phase: number;
  masteryScore: number;
  onClose: () => void;
  onJumpToTab: (tab: "sandbox" | "checks" | "adaptive_mock" | "visual") => void;
  onAskTutorFlagged?: (flaggedSummary: string) => void;
}

interface AVScene {
  id: string;
  badge: string;
  accent: string;
  title: string;
  narrationSentences: string[];
  kind:
    | "intuition"
    | "prereqs"
    | "derivation"
    | "predict_gate"
    | "analogy"
    | "hand_calc"
    | "edge_cases"
    | "visual"
    | "domain"
    | "checkpoint";
  derivationStep?: AVLessonData["math_derivation"][number];
  predictMcq?: {
    question: string;
    options: string[];
    correct_index: number;
    explanation: string;
  };
}

const SOUNDSCAPE_ORDER: SoundscapeMode[] = ["silent", "brown", "rain", "gamma40"];
const SOUNDSCAPE_LABELS: Record<SoundscapeMode, string> = {
  silent: "Audio: Off",
  brown: "Brown Noise",
  rain: "Soft Rain",
  gamma40: "40Hz Gamma",
};

function cleanForSpeech(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\$\$/g, " ")
    .replace(/\$/g, " ")
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "$1 divided by $2")
    .replace(/\\sqrt\{([^}]+)\}/g, "square root of $1")
    .replace(/\\sum/g, "sum of")
    .replace(/\\int/g, "integral of")
    .replace(/\\partial/g, "partial derivative")
    .replace(/\\nabla/g, "gradient")
    .replace(/\\theta/g, "theta")
    .replace(/\\phi/g, "phi")
    .replace(/\\alpha/g, "alpha")
    .replace(/\\beta/g, "beta")
    .replace(/\\gamma/g, "gamma")
    .replace(/\\lambda/g, "lambda")
    .replace(/\\sigma/g, "sigma")
    .replace(/\\mu/g, "mu")
    .replace(/\\epsilon/g, "epsilon")
    .replace(/\\Delta/g, "delta")
    .replace(/\\pi/g, "pi")
    .replace(/\\leq/g, "less than or equal to")
    .replace(/\\geq/g, "greater than or equal to")
    .replace(/\\neq/g, "not equal to")
    .replace(/\\approx/g, "approximately")
    .replace(/\\in/g, "in")
    .replace(/\\cdot/g, "times")
    .replace(/\\times/g, "times")
    .replace(/\\ket\{([^}]+)\}/g, "ket $1")
    .replace(/\\bra\{([^}]+)\}/g, "bra $1")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}^_`*#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSentences(text: string): string[] {
  const cleaned = cleanForSpeech(text);
  if (!cleaned) return [];
  const parts = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  return parts.length > 0 ? parts : [cleaned];
}

export default function AVFocusPlayer({
  lesson,
  trackTitle,
  phase,
  masteryScore,
  onClose,
  onJumpToTab,
  onAskTutorFlagged,
}: AVFocusPlayerProps) {
  // Build storyboard with interleaved "Pause & Predict" micro-gates (#1)
  const scenes = useMemo<AVScene[]>(() => {
    const mcqs = lesson.active_checks?.mcqs || [];
    const list: AVScene[] = [
      {
        id: "intuition",
        badge: "01 · Core Intuition",
        accent: "var(--accent-terracotta)",
        title: lesson.concept_title,
        kind: "intuition",
        narrationSentences: [
          `Welcome to Audio-Visual Focus Mode for ${lesson.concept_title}.`,
          ...splitSentences(lesson.tagline),
          ...splitSentences(lesson.intuition_first),
        ],
      },
      {
        id: "prereqs",
        badge: "02 · Readiness Check",
        accent: "var(--accent-cobalt)",
        title: "Prerequisites & Mental Warm-Up",
        kind: "prereqs",
        narrationSentences: [
          `Before deriving the math, verify these prerequisites: ${lesson.prerequisites_checklist.prerequisite_concepts.join(", ")}.`,
          ...lesson.prerequisites_checklist.readiness_questions.flatMap((q, i) => [
            `Quick check ${i + 1}: ${cleanForSpeech(q.question)}`,
            `Answer: ${cleanForSpeech(q.quick_answer)}`,
          ]),
        ],
      },
    ];

    lesson.math_derivation.forEach((step, idx) => {
      list.push({
        id: `deriv-${step.step_number}`,
        badge: `Derivation · Step ${step.step_number}/${lesson.math_derivation.length}`,
        accent: "var(--accent-plum)",
        title: step.step_title,
        kind: "derivation",
        derivationStep: step,
        narrationSentences: [
          `Derivation step ${idx + 1}: ${cleanForSpeech(step.step_title)}.`,
          `Why this step works: ${cleanForSpeech(step.why_this_step_works)}`,
          `Geometrically: ${cleanForSpeech(step.geometric_meaning)}`,
        ],
      });

      // Inject Pause & Predict Gate #1 halfway through derivations
      if (idx === Math.floor(lesson.math_derivation.length / 2) - 1 && mcqs[0]) {
        list.push({
          id: "predict-1",
          badge: "Pause & Predict · Check 1",
          accent: "var(--accent-ochre)",
          title: "Quick Mental Prediction Before Moving On",
          kind: "predict_gate",
          predictMcq: mcqs[0],
          narrationSentences: [
            "Pause and predict! Lock in your intuition before we continue.",
            cleanForSpeech(mcqs[0].question),
          ],
        });
      }
    });

    list.push(
      {
        id: "analogy",
        badge: "Example · Analogy",
        accent: "var(--accent-sage)",
        title: "Everyday Real-World Analogy",
        kind: "analogy",
        narrationSentences: [
          "Let's anchor this concept with an everyday analogy.",
          ...splitSentences(lesson.examples.real_world_analogy),
        ],
      },
      {
        id: "hand-calc",
        badge: "Example · Hand Calc",
        accent: "var(--accent-cobalt)",
        title: "Worked Numerical Hand Calculation",
        kind: "hand_calc",
        narrationSentences: [
          "Now trace the exact numbers by hand so there is zero magic.",
          ...splitSentences(lesson.examples.worked_numerical_hand_calc),
        ],
      },
      {
        id: "edge-cases",
        badge: "Interview Traps",
        accent: "var(--accent-ochre)",
        title: "Edge Cases & Counterexamples",
        kind: "edge_cases",
        narrationSentences: [
          "Watch out for these edge cases and interview traps.",
          ...splitSentences(lesson.examples.edge_cases_and_counterexamples),
        ],
      }
    );

    // Inject Pause & Predict Gate #2 after edge cases
    if (mcqs[1]) {
      list.push({
        id: "predict-2",
        badge: "Pause & Predict · Check 2",
        accent: "var(--accent-ochre)",
        title: "Edge-Case Prediction Gate",
        kind: "predict_gate",
        predictMcq: mcqs[1],
        narrationSentences: [
          "Second quick prediction gate! Test whether the trap stuck.",
          cleanForSpeech(mcqs[1].question),
        ],
      });
    }

    list.push(
      {
        id: "visual",
        badge: "Interactive Visual Lab",
        accent: "var(--accent-terracotta)",
        title: lesson.examples.interactive_visual_spec.title || "Interactive Parameter Lab",
        kind: "visual",
        narrationSentences: [
          `Explore the interactive visual lab: ${cleanForSpeech(lesson.examples.interactive_visual_spec.title)}.`,
          ...splitSentences(lesson.examples.interactive_visual_spec.caption),
          "Move the sliders on screen to see how the geometry responds in real time.",
        ],
      },
      {
        id: "domain",
        badge: "Career & Thesis Link",
        accent: "var(--accent-sage)",
        title: "Applied ML, QML Thesis & Interview Connection",
        kind: "domain",
        narrationSentences: [
          "Here is how this concept connects to production AI, anomaly detection, your QML thesis, and interviews.",
          ...splitSentences(lesson.examples.domain_linked_example),
        ],
      },
      {
        id: "checkpoint",
        badge: "Active Recall Launchpad",
        accent: "var(--accent-terracotta)",
        title: "Lock It In: Code, Voice Feynman & Adaptive Mock",
        kind: "checkpoint",
        narrationSentences: [
          `You completed the Audio-Visual Focus session for ${lesson.concept_title}.`,
          "Now convert understanding into permanent recall: run the scratch code, dictate your Feynman teach-back by voice, or launch an adaptive mock.",
        ],
      }
    );

    return list;
  }, [lesson]);

  // Core playback state
  const [stageMode, setStageMode] = useState<"video" | "slides">("video");
  const [sceneIdx, setSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sentenceIdx, setSentenceIdx] = useState(0);
  const [rate, setRate] = useState<number>(1.05);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(false);

  // Feature #1: Pause & Predict gate answers (keyed by scene.id -> option index)
  const [predictAnswers, setPredictAnswers] = useState<Record<string, number>>({});

  // Feature #2: Blur-to-Reveal toggle & manual peek overrides
  const [blurToReveal, setBlurToReveal] = useState<boolean>(true);
  const [manualRevealed, setManualRevealed] = useState<Record<string, boolean>>({});

  // Feature #3: Side-by-Side Whiteboard toggle
  const [showScratchpad, setShowScratchpad] = useState<boolean>(false);

  // Feature #5: Focus Sprint Ring (25m or 45m deep-work cycle)
  const [sprintPresetMin, setSprintPresetMin] = useState<25 | 45>(25);
  const [sprintSecLeft, setSprintSecLeft] = useState<number>(25 * 60);
  const [sprintRunning, setSprintRunning] = useState<boolean>(true);
  const [sprintFinishedBanner, setSprintFinishedBanner] = useState<boolean>(false);

  // Feature #6: Multi-Track Focus Soundscape
  const audioEngineRef = useRef<FocusAudioEngine | null>(null);
  const [soundMode, setSoundMode] = useState<SoundscapeMode>("silent");
  const [soundVol, setSoundVol] = useState<number>(0.14);

  // Feature #7: Live `?` Confusion Bookmarks
  const [flaggedScenes, setFlaggedScenes] = useState<Array<{ sceneId: string; label: string }>>([]);

  // Feature #9: Zero Tab-Switch Uninterrupted Focus Tracker
  const [uninterruptedSec, setUninterruptedSec] = useState<number>(0);
  const [dailyFocusMin, setDailyFocusMin] = useState<number>(0);
  const [tabSwitchNotice, setTabSwitchNotice] = useState<boolean>(false);
  const hiddenAtRef = useRef<number | null>(null);

  // Online Gemini Studio Voice + HTMLAudioElement whole-scene player with sequential prefetch
  const [neuralVoice, setNeuralVoice] = useState<string>("gemini:Charon");
  const [bufferingAudio, setBufferingAudio] = useState<boolean>(false);
  const [activeEngineLabel, setActiveEngineLabel] = useState<string>("Gemini Studio Voice");

  const playingRef = useRef(false);
  const autoAdvanceRef = useRef(true);
  const rateRef = useRef(1.0);
  const mutedRef = useRef(false);
  const neuralVoiceRef = useRef<string>("gemini:Charon");
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const playSessionRef = useRef<number>(0);
  const audioBlobCacheRef = useRef<Map<string, Promise<{ url: string; engine: string }>>>(
    new Map()
  );

  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);
  useEffect(() => {
    rateRef.current = rate;
    if (currentAudioRef.current) {
      currentAudioRef.current.playbackRate = rate;
    }
  }, [rate]);
  useEffect(() => {
    mutedRef.current = muted;
    if (currentAudioRef.current) {
      currentAudioRef.current.muted = muted;
    }
  }, [muted]);
  useEffect(() => {
    neuralVoiceRef.current = neuralVoice;
  }, [neuralVoice]);

  // Initialize FocusAudioEngine
  useEffect(() => {
    audioEngineRef.current = new FocusAudioEngine();
    return () => {
      audioEngineRef.current?.stop();
    };
  }, []);

  const selectSoundscape = useCallback(
    (mode: SoundscapeMode) => {
      setSoundMode(mode);
      if (mode === "silent") {
        audioEngineRef.current?.stop();
      } else {
        audioEngineRef.current?.start(mode, soundVol);
      }
    },
    [soundVol]
  );

  const cycleSoundscape = useCallback(() => {
    const nextIdx = (SOUNDSCAPE_ORDER.indexOf(soundMode) + 1) % SOUNDSCAPE_ORDER.length;
    selectSoundscape(SOUNDSCAPE_ORDER[nextIdx]);
  }, [selectSoundscape, soundMode]);

  useEffect(() => {
    audioEngineRef.current?.setVolume(soundVol);
  }, [soundVol]);

  // Fetch & cache whole-scene Studio Audio from FastAPI /api/tts/speak
  const fetchStudioAudio = useCallback(
    (text: string, voice: string): Promise<{ url: string; engine: string }> => {
      const key = `${voice}|${text}`;
      const cached = audioBlobCacheRef.current.get(key);
      if (cached) return cached;

      const req = fetch(`${getApiBase()}/api/tts/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice, rate: 1.0 }),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const engineHeader = res.headers.get("X-TTS-Engine") || "gemini-studio";
        const blob = await res.blob();
        return {
          url: URL.createObjectURL(blob),
          engine:
            engineHeader === "gemini-studio" ? "Gemini Studio Voice" : "Edge Neural Voice",
        };
      });

      req.catch(() => {
        audioBlobCacheRef.current.delete(key);
      });
      audioBlobCacheRef.current.set(key, req);
      return req;
    },
    []
  );

  // Feature #5: Focus Sprint Timer + Chime
  useEffect(() => {
    if (!sprintRunning) return;
    const iv = setInterval(() => {
      setSprintSecLeft((prev) => {
        if (prev <= 1) {
          playFocusChime();
          setSprintRunning(false);
          setSprintFinishedBanner(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [sprintRunning]);

  // Feature #9: Zero Tab-Switch Uninterrupted Focus Tracker
  useEffect(() => {
    const todayKey = `fps_focus_min_${new Date().toISOString().slice(0, 10)}`;
    try {
      const saved = Number(window.localStorage.getItem(todayKey) || "0");
      if (!Number.isNaN(saved)) setDailyFocusMin(saved);
    } catch {
      // ignore
    }

    const iv = setInterval(() => {
      if (document.visibilityState === "visible") {
        setUninterruptedSec((prev) => {
          const next = prev + 1;
          if (next % 60 === 0) {
            setDailyFocusMin((d) => {
              const updated = d + 1;
              try {
                window.localStorage.setItem(todayKey, String(updated));
              } catch {
                // ignore
              }
              return updated;
            });
          }
          return next;
        });
      }
    }, 1000);

    const onVisChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current) {
        const awaySec = (Date.now() - hiddenAtRef.current) / 1000;
        hiddenAtRef.current = null;
        if (awaySec > 5) {
          setUninterruptedSec(0);
          setTabSwitchNotice(true);
          setTimeout(() => setTabSwitchNotice(false), 5000);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, []);

  const stopSpeech = useCallback(() => {
    playSessionRef.current += 1;
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.ontimeupdate = null;
      currentAudioRef.current.onended = null;
      currentAudioRef.current.onerror = null;
      currentAudioRef.current = null;
    }
    setBufferingAudio(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Whole-scene natural studio audio playback with synchronized sentence subtitles & Blur-to-Reveal
  const speakSceneFrom = useCallback(
    (targetSceneIdx: number, _startSentenceIdx = 0) => {
      stopSpeech();
      const scene = scenes[targetSceneIdx];
      if (!scene || typeof window === "undefined") return;

      const fullScript = scene.narrationSentences.join(" ").trim();
      if (!fullScript) return;

      const sessionId = playSessionRef.current;
      playingRef.current = true;
      setIsPlaying(true);
      setSentenceIdx(0);

      // Compute cumulative character weight per sentence so subtitles & Blur-to-Reveal track audio smoothly
      const lengths = scene.narrationSentences.map((s) => Math.max(8, s.length));
      const totalChars = lengths.reduce((a, b) => a + b, 0);
      const thresholds: number[] = [];
      let acc = 0;
      for (const len of lengths) {
        acc += len;
        thresholds.push(acc / totalChars);
      }

      const activeVoice = neuralVoiceRef.current;
      setBufferingAudio(true);

      fetchStudioAudio(fullScript, activeVoice)
        .then(async ({ url, engine }) => {
          if (!playingRef.current || playSessionRef.current !== sessionId) {
            setBufferingAudio(false);
            return;
          }
          setBufferingAudio(false);
          setActiveEngineLabel(engine);

          const audio = new Audio(url);
          audio.playbackRate = rateRef.current;
          audio.muted = mutedRef.current;
          currentAudioRef.current = audio;

          // Sequentially prefetch the NEXT scene ONLY AFTER current audio has loaded!
          const nextScene = scenes[targetSceneIdx + 1];
          if (nextScene && nextScene.narrationSentences.length > 0) {
            const nextScript = nextScene.narrationSentences.join(" ").trim();
            fetchStudioAudio(nextScript, activeVoice).catch(() => {});
          }

          audio.ontimeupdate = () => {
            if (!audio.duration || Number.isNaN(audio.duration)) return;
            const frac = audio.currentTime / audio.duration;
            const idx = thresholds.findIndex((t) => frac <= t);
            setSentenceIdx(idx === -1 ? scene.narrationSentences.length - 1 : idx);
          };

          audio.onended = () => {
            if (!playingRef.current || playSessionRef.current !== sessionId) return;
            setSentenceIdx(scene.narrationSentences.length - 1);
            if (scene.kind === "predict_gate") {
              playingRef.current = false;
              setIsPlaying(false);
              return;
            }
            if (autoAdvanceRef.current && targetSceneIdx < scenes.length - 1) {
              advanceTimerRef.current = setTimeout(() => {
                if (!playingRef.current || playSessionRef.current !== sessionId) return;
                const nextIdx = targetSceneIdx + 1;
                setSceneIdx(nextIdx);
                setSentenceIdx(0);
                speakSceneFrom(nextIdx, 0);
              }, 1100);
            } else {
              playingRef.current = false;
              setIsPlaying(false);
            }
          };

          audio.onerror = () => {
            playingRef.current = false;
            setIsPlaying(false);
          };

          await audio.play();
        })
        .catch(() => {
          setBufferingAudio(false);
          if (!playingRef.current || playSessionRef.current !== sessionId) return;
          setActiveEngineLabel("Studio TTS Offline — Retry");
          playingRef.current = false;
          setIsPlaying(false);
        });
    },
    [fetchStudioAudio, scenes, stopSpeech]
  );

  const handleTogglePlay = useCallback(() => {
    if (playingRef.current) {
      playingRef.current = false;
      setIsPlaying(false);
      stopSpeech();
    } else {
      speakSceneFrom(sceneIdx, sentenceIdx);
    }
  }, [sceneIdx, sentenceIdx, speakSceneFrom, stopSpeech]);

  const goToScene = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(scenes.length - 1, idx));
      const wasPlaying = playingRef.current;
      stopSpeech();
      setSceneIdx(clamped);
      setSentenceIdx(0);
      if (wasPlaying) speakSceneFrom(clamped, 0);
    },
    [scenes.length, speakSceneFrom, stopSpeech]
  );

  const replayScene = useCallback(() => {
    setSentenceIdx(0);
    speakSceneFrom(sceneIdx, 0);
  }, [sceneIdx, speakSceneFrom]);

  // Feature #7: Toggle `?` Confusion Bookmark on current scene
  const toggleFlagCurrentScene = useCallback(() => {
    const sc = scenes[sceneIdx];
    if (!sc) return;
    setFlaggedScenes((prev) => {
      const exists = prev.some((f) => f.sceneId === sc.id);
      if (exists) return prev.filter((f) => f.sceneId !== sc.id);
      return [...prev, { sceneId: sc.id, label: `${sc.badge}: ${sc.title}` }];
    });
  }, [sceneIdx, scenes]);

  const askTutorAboutFlags = useCallback(() => {
    if (flaggedScenes.length === 0) return;
    const summary =
      `I just watched "${lesson.concept_title}" in AV Focus Mode and flagged these exact steps as confusing:\n` +
      flaggedScenes.map((f, i) => `${i + 1}. ${f.label}`).join("\n") +
      `\nPlease break these down from absolute first principles with a simple numerical example.`;
    playingRef.current = false;
    stopSpeech();
    audioEngineRef.current?.stop();
    onClose();
    if (onAskTutorFlagged) {
      onAskTutorFlagged(summary);
    }
  }, [flaggedScenes, lesson.concept_title, onAskTutorFlagged, onClose, stopSpeech]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goToScene(sceneIdx + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToScene(sceneIdx - 1);
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        replayScene();
      } else if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        cycleSoundscape();
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        setShowCaptions((v) => !v);
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        setShowScratchpad((v) => !v);
      } else if (e.key === "?") {
        e.preventDefault();
        toggleFlagCurrentScene();
      } else if (e.key === "Escape") {
        e.preventDefault();
        playingRef.current = false;
        stopSpeech();
        audioEngineRef.current?.stop();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    cycleSoundscape,
    goToScene,
    handleTogglePlay,
    onClose,
    replayScene,
    sceneIdx,
    stopSpeech,
    toggleFlagCurrentScene,
  ]);

  useEffect(() => {
    return () => {
      playingRef.current = false;
      stopSpeech();
      audioEngineRef.current?.stop();
    };
  }, [stopSpeech]);

  const currentScene = scenes[sceneIdx];
  const currentSubtitle =
    currentScene.narrationSentences[sentenceIdx] || currentScene.narrationSentences[0] || "";
  const progressPct = Math.round(((sceneIdx + 1) / scenes.length) * 100);
  const isCurrentFlagged = flaggedScenes.some((f) => f.sceneId === currentScene.id);

  // Sprint Ring SVG math
  const sprintTotalSec = sprintPresetMin * 60;
  const sprintProgress = 1 - sprintSecLeft / Math.max(1, sprintTotalSec);
  const ringRadius = 11;
  const ringCirc = 2 * Math.PI * ringRadius;
  const sprintMins = Math.floor(sprintSecLeft / 60);
  const sprintSecs = sprintSecLeft % 60;

  // Blur-to-Reveal progressive visibility on derivation steps (#2)
  const eqRevealed =
    !blurToReveal || manualRevealed[`${currentScene.id}-eq`] || sentenceIdx >= 1;
  const whyRevealed =
    !blurToReveal || manualRevealed[`${currentScene.id}-why`] || sentenceIdx >= 1;
  const geoRevealed =
    !blurToReveal || manualRevealed[`${currentScene.id}-geo`] || sentenceIdx >= 2;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
    >
      {/* Top Minimalist Focus Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3 border-b"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider shrink-0"
            style={{
              backgroundColor: "var(--accent-terracotta-soft)",
              color: "var(--accent-terracotta)",
            }}
          >
            <Headphones className="w-3.5 h-3.5" />
            AV Focus
          </span>
          <div className="truncate text-sm font-semibold">
            {lesson.concept_title}{" "}
            <span className="text-xs font-normal" style={{ color: "var(--ink-muted)" }}>
              · P{phase} {trackTitle} ({Math.round(masteryScore)}%)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Interactive Graphic Video Mode vs Slide Reader Toggle */}
          <div
            className="inline-flex items-center p-0.5 rounded-lg border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <button
              type="button"
              onClick={() => setStageMode("video")}
              className="px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition"
              style={{
                backgroundColor:
                  stageMode === "video" ? "var(--accent-terracotta)" : "transparent",
                color: stageMode === "video" ? "#ffffff" : "var(--ink-secondary)",
              }}
            >
              <Film className="w-3.5 h-3.5" />
              Video
            </button>
            <button
              type="button"
              onClick={() => setStageMode("slides")}
              className="px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 transition"
              style={{
                backgroundColor:
                  stageMode === "slides" ? "var(--accent-cobalt)" : "transparent",
                color: stageMode === "slides" ? "#ffffff" : "var(--ink-secondary)",
              }}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Slides
            </button>
          </div>

          {/* Feature #9: Zero Tab-Switch Uninterrupted Focus Pill */}
          <span
            title="Tracks uninterrupted focus without switching away from this tab"
            className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 border"
            style={{
              backgroundColor: tabSwitchNotice
                ? "var(--accent-ochre-soft)"
                : "var(--accent-sage-soft)",
              borderColor: tabSwitchNotice ? "var(--accent-ochre)" : "var(--accent-sage)",
              color: tabSwitchNotice ? "var(--accent-ochre)" : "var(--accent-sage)",
            }}
          >
            {tabSwitchNotice ? (
              <>
                <Flame className="w-3 h-3" /> Welcome back — lock reset
              </>
            ) : (
              <>
                <ShieldCheck className="w-3 h-3" />
                {Math.floor(uninterruptedSec / 60)}m locked · {dailyFocusMin}m today
              </>
            )}
          </span>

          {/* Feature #5: Circular Focus Sprint Ring (25/45m) */}
          <button
            type="button"
            onClick={() => {
              if (sprintSecLeft === 0) {
                setSprintFinishedBanner(false);
                setSprintSecLeft(sprintPresetMin * 60);
                setSprintRunning(true);
              } else if (sprintRunning) {
                setSprintRunning(false);
              } else {
                const nextPreset = sprintPresetMin === 25 ? 45 : 25;
                setSprintPresetMin(nextPreset);
                setSprintSecLeft(nextPreset * 60);
                setSprintRunning(true);
              }
            }}
            title="Click to pause or switch 25m / 45m deep-work sprint"
            className="px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold flex items-center gap-1.5"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <svg width="26" height="26" className="-rotate-90">
              <circle
                cx="13"
                cy="13"
                r={ringRadius}
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="2.5"
              />
              <circle
                cx="13"
                cy="13"
                r={ringRadius}
                fill="none"
                stroke="var(--accent-terracotta)"
                strokeWidth="2.5"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringCirc * (1 - sprintProgress)}
                strokeLinecap="round"
              />
            </svg>
            <span>
              {String(sprintMins).padStart(2, "0")}:{String(sprintSecs).padStart(2, "0")}
            </span>
          </button>

          {/* Feature #6: Multi-Track Focus Soundscape */}
          <button
            type="button"
            onClick={cycleSoundscape}
            title="Cycle Offline Focus Soundscape: Off → Brown Noise → Soft Rain → 40Hz Gamma (Shortcut: B)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition"
            style={{
              backgroundColor:
                soundMode !== "silent" ? "var(--accent-cobalt-soft)" : "var(--bg-surface-alt)",
              borderColor:
                soundMode !== "silent" ? "var(--accent-cobalt)" : "var(--border-hairline)",
              color: soundMode !== "silent" ? "var(--accent-cobalt)" : "var(--ink-secondary)",
            }}
          >
            <Waves className="w-3.5 h-3.5" />
            {SOUNDSCAPE_LABELS[soundMode]}
          </button>

          {soundMode !== "silent" && (
            <input
              type="range"
              min={0.02}
              max={0.35}
              step={0.01}
              value={soundVol}
              onChange={(e) => setSoundVol(Number(e.target.value))}
              aria-label="Soundscape volume"
              className="w-14 accent-blue-600"
            />
          )}

          {/* Feature #3: Side-by-Side Whiteboard Toggle */}
          <button
            type="button"
            onClick={() => setShowScratchpad((v) => !v)}
            title="Toggle Side-by-Side Scratchpad Whiteboard (Shortcut: D)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition"
            style={{
              backgroundColor: showScratchpad
                ? "var(--accent-terracotta-soft)"
                : "var(--bg-surface-alt)",
              borderColor: showScratchpad
                ? "var(--accent-terracotta)"
                : "var(--border-hairline)",
              color: showScratchpad ? "var(--accent-terracotta)" : "var(--ink-secondary)",
            }}
          >
            <PenTool className="w-3.5 h-3.5" />
            Sketchpad
          </button>

          {/* Feature #7: Live `?` Confusion Bookmark */}
          <button
            type="button"
            onClick={toggleFlagCurrentScene}
            title="Flag this step as confusing without breaking flow (Shortcut: ?)"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition"
            style={{
              backgroundColor: isCurrentFlagged
                ? "var(--accent-ochre-soft)"
                : "var(--bg-surface-alt)",
              borderColor: isCurrentFlagged ? "var(--accent-ochre)" : "var(--border-hairline)",
              color: isCurrentFlagged ? "var(--accent-ochre)" : "var(--ink-secondary)",
            }}
          >
            <Bookmark className="w-3.5 h-3.5" />
            {isCurrentFlagged ? "Flagged (?)" : "Flag (?)"}
            {flaggedScenes.length > 0 && (
              <span className="font-mono text-[10px]">({flaggedScenes.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              playingRef.current = false;
              stopSpeech();
              audioEngineRef.current?.stop();
              onClose();
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-strong)",
            }}
          >
            <X className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {/* Slim Continuous Progress Bar */}
      <div className="h-1 w-full" style={{ backgroundColor: "var(--border-hairline)" }}>
        <div
          className="h-full transition-all duration-500"
          style={{
            width: `${progressPct}%`,
            backgroundColor: currentScene.accent,
          }}
        />
      </div>

      {/* Sprint Complete Eye-Rest Banner */}
      {sprintFinishedBanner && (
        <div
          className="px-6 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
          style={{
            backgroundColor: "var(--accent-sage-soft)",
            borderColor: "var(--accent-sage)",
            color: "var(--accent-sage)",
          }}
        >
          <span>
            🔔 {sprintPresetMin}-minute Deep-Work Sprint complete! Rest your eyes for 3 minutes and recall 1 key equation from memory before starting the next sprint.
          </span>
          <button
            type="button"
            onClick={() => {
              setSprintFinishedBanner(false);
              setSprintSecLeft(sprintPresetMin * 60);
              setSprintRunning(true);
            }}
            className="px-3 py-1 rounded-md text-white font-bold"
            style={{ backgroundColor: "var(--accent-sage)" }}
          >
            Start Next Sprint
          </button>
        </div>
      )}

      {/* Main Centered Cinema Stage (Optional 2-Column Split with Whiteboard) */}
      <div className="flex-1 overflow-y-auto px-5 py-6 flex items-center justify-center">
        <div
          className={`w-full ${
            showScratchpad ? "max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" : "max-w-4xl"
          }`}
        >
          {/* Left / Main Visual Slide Column */}
          <div className={`${showScratchpad ? "lg:col-span-7" : ""} space-y-5`}>
            {/* Scene Badge + Title + Blur-to-Reveal Toggle */}
            <div className="space-y-2 text-center">
              <div className="inline-flex flex-wrap items-center justify-center gap-2">
                <span
                  className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    border: `1px solid ${currentScene.accent}`,
                    color: currentScene.accent,
                  }}
                >
                  {currentScene.badge}
                </span>
                {isPlaying && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold animate-pulse"
                    style={{
                      backgroundColor: "var(--accent-sage-soft)",
                      color: "var(--accent-sage)",
                    }}
                  >
                    <Sparkles className="w-3 h-3" />{" "}
                    {bufferingAudio ? "Generating Gemini Studio Audio..." : activeEngineLabel}
                  </span>
                )}
                {currentScene.kind === "derivation" && (
                  <button
                    type="button"
                    onClick={() => setBlurToReveal((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                    style={{
                      backgroundColor: blurToReveal
                        ? "var(--accent-plum-soft)"
                        : "var(--bg-surface-alt)",
                      borderColor: blurToReveal ? "var(--accent-plum)" : "var(--border-hairline)",
                      color: blurToReveal ? "var(--accent-plum)" : "var(--ink-muted)",
                    }}
                  >
                    {blurToReveal ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    Blur-to-Reveal: {blurToReveal ? "On" : "Off"}
                  </button>
                )}
              </div>
              <h1 className="font-serif text-2xl sm:text-4xl font-semibold tracking-tight leading-tight">
                {currentScene.title}
              </h1>
            </div>

            {/* Interactive Graphic Video Theater (Default in AV Mode) */}
            {stageMode === "video" && (
              <ConceptVideoStage
                lesson={lesson}
                trackTitle={trackTitle}
                scenes={scenes}
                sceneIdx={sceneIdx}
                sentenceIdx={sentenceIdx}
                isPlaying={isPlaying}
                speechRate={rate}
                showCaptions={showCaptions}
                currentSubtitle={currentSubtitle}
                onTogglePlay={handleTogglePlay}
                onSelectScene={goToScene}
              />
            )}

            {/* Scene Card (Always shown in Slides mode, and shown below Video for interactive Prediction Gates & Checkpoint) */}
            {(stageMode === "slides" ||
              currentScene.kind === "predict_gate" ||
              currentScene.kind === "checkpoint") && (
            <div className="indie-card-elevated rounded-2xl p-6 sm:p-7 space-y-5">
              {currentScene.kind === "intuition" && (
                <div className="space-y-5">
                  <p
                    className="text-base sm:text-lg font-medium leading-relaxed"
                    style={{ color: "var(--accent-terracotta)" }}
                  >
                    {lesson.tagline}
                  </p>
                  <div
                    className="p-5 rounded-xl text-base sm:text-lg leading-relaxed"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderLeft: "4px solid var(--accent-terracotta)",
                    }}
                  >
                    {lesson.intuition_first}
                  </div>
                </div>
              )}

              {currentScene.kind === "prereqs" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    {lesson.prerequisites_checklist.prerequisite_concepts.map((p, i) => (
                      <span
                        key={i}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border"
                        style={{
                          backgroundColor: "var(--accent-cobalt-soft)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--accent-cobalt)",
                        }}
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                  <div className="space-y-2.5">
                    {lesson.prerequisites_checklist.readiness_questions.map((rq, idx) => (
                      <details
                        key={idx}
                        open={idx === 0}
                        className="rounded-xl p-4 border"
                        style={{
                          backgroundColor: "var(--bg-surface-alt)",
                          borderColor: "var(--border-hairline)",
                        }}
                      >
                        <summary className="cursor-pointer text-sm font-semibold">
                          Check {idx + 1}: {rq.question}
                        </summary>
                        <p
                          className="mt-2 text-sm pl-3 border-l-2"
                          style={{
                            color: "var(--accent-sage)",
                            borderColor: "var(--accent-sage)",
                          }}
                        >
                          {rq.quick_answer}
                        </p>
                      </details>
                    ))}
                  </div>
                </div>
              )}

              {/* Feature #2: Progressive Blur-to-Reveal Derivation Step */}
              {currentScene.kind === "derivation" && currentScene.derivationStep && (
                <div className="space-y-5">
                  <div
                    onClick={() =>
                      setManualRevealed((p) => ({ ...p, [`${currentScene.id}-eq`]: true }))
                    }
                    className="relative p-6 rounded-xl border overflow-x-auto text-center text-lg cursor-pointer transition"
                    style={{
                      backgroundColor: "var(--bg-surface-alt)",
                      borderColor: "var(--border-strong)",
                    }}
                  >
                    <div
                      className={`transition-all duration-500 ${
                        eqRevealed ? "blur-0 opacity-100" : "blur-md opacity-40 select-none"
                      }`}
                    >
                      <MathRenderer
                        latex={currentScene.derivationStep.latex_equation}
                        displayMode={true}
                      />
                    </div>
                    {!eqRevealed && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span
                          className="px-3 py-1.5 rounded-full text-xs font-bold shadow-sm"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            border: "1px solid var(--accent-plum)",
                            color: "var(--accent-plum)",
                          }}
                        >
                          Predict the equation mentally — click to reveal or press Play
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div
                      className="p-4 rounded-xl border space-y-2"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <div
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Symbols in This Equation
                      </div>
                      <ul className="space-y-1.5 text-sm">
                        {currentScene.derivationStep.symbol_definitions.map((s, si) => (
                          <li key={si} className="flex items-start gap-2">
                            <span style={{ color: "var(--accent-plum)" }}>•</span>
                            <span>
                              {s.includes("\\") ? <MathRenderer text={`$${s}$`} /> : s}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div
                      className="p-4 rounded-xl border space-y-3"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <div
                        onClick={() =>
                          setManualRevealed((p) => ({ ...p, [`${currentScene.id}-why`]: true }))
                        }
                        className="cursor-pointer"
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider mb-1"
                          style={{ color: "var(--accent-sage)" }}
                        >
                          Why This Step Works {!whyRevealed && "(click to reveal)"}
                        </div>
                        <p
                          className={`leading-relaxed transition-all duration-500 ${
                            whyRevealed ? "blur-0 opacity-100" : "blur-sm opacity-35 select-none"
                          }`}
                        >
                          {currentScene.derivationStep.why_this_step_works}
                        </p>
                      </div>

                      <div
                        onClick={() =>
                          setManualRevealed((p) => ({ ...p, [`${currentScene.id}-geo`]: true }))
                        }
                        className="cursor-pointer"
                      >
                        <div
                          className="text-xs font-bold uppercase tracking-wider mb-1"
                          style={{ color: "var(--accent-cobalt)" }}
                        >
                          Geometric Intuition {!geoRevealed && "(click to reveal)"}
                        </div>
                        <p
                          className={`leading-relaxed transition-all duration-500 ${
                            geoRevealed ? "blur-0 opacity-100" : "blur-sm opacity-35 select-none"
                          }`}
                        >
                          {currentScene.derivationStep.geometric_meaning}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Feature #1: Inline Pause & Predict Micro-Gate */}
              {currentScene.kind === "predict_gate" && currentScene.predictMcq && (
                <div className="space-y-4">
                  <div
                    className="p-4 rounded-xl border text-base font-semibold flex items-start gap-2.5"
                    style={{
                      backgroundColor: "var(--accent-ochre-soft)",
                      borderColor: "var(--accent-ochre)",
                    }}
                  >
                    <HelpCircle
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: "var(--accent-ochre)" }}
                    />
                    <span>{currentScene.predictMcq.question}</span>
                  </div>

                  <div className="space-y-2">
                    {currentScene.predictMcq.options.map((opt, oIdx) => {
                      const chosen = predictAnswers[currentScene.id];
                      const answered = chosen !== undefined;
                      const isRight = oIdx === currentScene.predictMcq!.correct_index;
                      const isPicked = chosen === oIdx;

                      let bg = "var(--bg-surface-alt)";
                      let border = "var(--border-hairline)";
                      if (answered && isRight) {
                        bg = "var(--accent-sage-soft)";
                        border = "var(--accent-sage)";
                      } else if (answered && isPicked && !isRight) {
                        bg = "var(--accent-terracotta-soft)";
                        border = "var(--accent-terracotta)";
                      }

                      return (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() =>
                            setPredictAnswers((prev) => ({ ...prev, [currentScene.id]: oIdx }))
                          }
                          className="w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition flex items-center justify-between gap-2"
                          style={{ backgroundColor: bg, borderColor: border }}
                        >
                          <span>
                            <strong className="mr-2 font-mono">
                              {String.fromCharCode(65 + oIdx)}.
                            </strong>
                            {opt}
                          </span>
                          {answered && isRight && (
                            <CheckCircle2
                              className="w-4 h-4 shrink-0"
                              style={{ color: "var(--accent-sage)" }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {predictAnswers[currentScene.id] !== undefined && (
                    <div
                      className="p-4 rounded-xl border space-y-2"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--accent-sage)",
                      }}
                    >
                      <div
                        className="text-xs font-bold uppercase"
                        style={{
                          color:
                            predictAnswers[currentScene.id] ===
                            currentScene.predictMcq.correct_index
                              ? "var(--accent-sage)"
                              : "var(--accent-terracotta)",
                        }}
                      >
                        {predictAnswers[currentScene.id] === currentScene.predictMcq.correct_index
                          ? "✓ Spot On!"
                          : "Good Guess — Here's the First-Principles Reason:"}
                      </div>
                      <p className="text-sm leading-relaxed">
                        {currentScene.predictMcq.explanation}
                      </p>
                      <button
                        type="button"
                        onClick={() => goToScene(sceneIdx + 1)}
                        className="mt-1 px-4 py-2 rounded-lg text-xs font-bold text-white"
                        style={{ backgroundColor: "var(--accent-terracotta)" }}
                      >
                        Continue to Next Scene →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {currentScene.kind === "analogy" && (
                <div
                  className="p-6 rounded-xl text-base leading-relaxed whitespace-pre-line"
                  style={{
                    backgroundColor: "var(--accent-sage-soft)",
                    borderLeft: "4px solid var(--accent-sage)",
                  }}
                >
                  {lesson.examples.real_world_analogy}
                </div>
              )}

              {currentScene.kind === "hand_calc" && (
                <div
                  className="p-5 rounded-xl font-mono text-sm leading-relaxed whitespace-pre-line overflow-x-auto border"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderColor: "var(--border-strong)",
                  }}
                >
                  {lesson.examples.worked_numerical_hand_calc}
                </div>
              )}

              {currentScene.kind === "edge_cases" && (
                <div
                  className="p-6 rounded-xl text-base leading-relaxed whitespace-pre-line border"
                  style={{
                    backgroundColor: "var(--accent-ochre-soft)",
                    borderColor: "var(--accent-ochre)",
                  }}
                >
                  {lesson.examples.edge_cases_and_counterexamples}
                </div>
              )}

              {currentScene.kind === "visual" && (
                <InteractivePlot spec={lesson.examples.interactive_visual_spec} />
              )}

              {currentScene.kind === "domain" && (
                <div
                  className="p-6 rounded-xl text-base leading-relaxed whitespace-pre-line border"
                  style={{
                    backgroundColor: "var(--bg-surface-alt)",
                    borderLeft: "4px solid var(--accent-sage)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  {lesson.examples.domain_linked_example}
                </div>
              )}

              {currentScene.kind === "checkpoint" && (
                <div className="space-y-4 text-center">
                  {flaggedScenes.length > 0 && (
                    <div
                      className="p-4 rounded-xl border text-left flex flex-wrap items-center justify-between gap-3"
                      style={{
                        backgroundColor: "var(--accent-ochre-soft)",
                        borderColor: "var(--accent-ochre)",
                      }}
                    >
                      <div className="space-y-1">
                        <div
                          className="text-xs font-bold uppercase"
                          style={{ color: "var(--accent-ochre)" }}
                        >
                          You flagged {flaggedScenes.length} confusing step
                          {flaggedScenes.length > 1 ? "s" : ""} during this session
                        </div>
                        <div className="text-xs">
                          {flaggedScenes.map((f) => f.label).join(" · ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={askTutorAboutFlags}
                        className="px-3.5 py-2 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 shrink-0"
                        style={{ backgroundColor: "var(--accent-ochre)" }}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Ask Margin Tutor Now →
                      </button>
                    </div>
                  )}

                  <p className="text-sm sm:text-base" style={{ color: "var(--ink-secondary)" }}>
                    Lock in permanent recall now — choose your hands-on step:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeech();
                        audioEngineRef.current?.stop();
                        onClose();
                        onJumpToTab("sandbox");
                      }}
                      className="p-4 rounded-xl border text-left space-y-1.5 transition hover:scale-[1.01]"
                      style={{
                        backgroundColor: "var(--bg-surface-alt)",
                        borderColor: "var(--accent-sage)",
                      }}
                    >
                      <Code2 className="w-5 h-5" style={{ color: "var(--accent-sage)" }} />
                      <div className="text-sm font-bold">1. Parsons + Scratch Code</div>
                      <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                        Warm-up puzzle + NumPy execution
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        stopSpeech();
                        audioEngineRef.current?.stop();
                        onClose();
                        onJumpToTab("checks");
                      }}
                      className="p-4 rounded-xl border text-left space-y-1.5 transition hover:scale-[1.01]"
                      style={{
                        backgroundColor: "var(--accent-terracotta-soft)",
                        borderColor: "var(--accent-terracotta)",
                      }}
                    >
                      <GraduationCap
                        className="w-5 h-5"
                        style={{ color: "var(--accent-terracotta)" }}
                      />
                      <div className="text-sm font-bold">2. Quiz &amp; Voice Feynman</div>
                      <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                        Speak your explanation out loud
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        stopSpeech();
                        audioEngineRef.current?.stop();
                        onClose();
                        onJumpToTab("adaptive_mock");
                      }}
                      className="p-4 rounded-xl border text-left space-y-1.5 transition hover:scale-[1.01]"
                      style={{
                        backgroundColor: "var(--accent-cobalt-soft)",
                        borderColor: "var(--accent-cobalt)",
                      }}
                    >
                      <RefreshCw className="w-5 h-5" style={{ color: "var(--accent-cobalt)" }} />
                      <div className="text-sm font-bold">3. Adaptive Mock</div>
                      <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                        Escalating non-repeating test
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Synchronized Live Captions (Shown below card in Slides mode; Video mode renders kinetic captions inside the 16:9 canvas) */}
            {stageMode === "slides" && showCaptions && currentSubtitle && (
              <div
                className="rounded-xl px-5 py-3 border text-center"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div
                  className="text-[10px] font-bold uppercase tracking-widest mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Live Subtitle ({sentenceIdx + 1}/{currentScene.narrationSentences.length})
                </div>
                <p className="text-sm sm:text-base font-medium leading-snug">
                  “{currentSubtitle}”
                </p>
              </div>
            )}
          </div>

          {/* Right Column: Feature #3 Side-by-Side Whiteboard */}
          {showScratchpad && (
            <div className="lg:col-span-5 h-full">
              <ScratchpadCanvas title={`Sketchpad · ${currentScene.badge}`} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Cinema Transport & Chapter Scrubber */}
      <div
        className="border-t px-5 py-3 space-y-2.5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {scenes.map((s, idx) => {
            const active = idx === sceneIdx;
            const visited = idx < sceneIdx;
            const flagged = flaggedScenes.some((f) => f.sceneId === s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToScene(idx)}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap border transition shrink-0"
                style={{
                  backgroundColor: active
                    ? "var(--accent-terracotta)"
                    : flagged
                    ? "var(--accent-ochre-soft)"
                    : visited
                    ? "var(--accent-sage-soft)"
                    : "var(--bg-surface-alt)",
                  borderColor: active
                    ? "var(--accent-terracotta)"
                    : flagged
                    ? "var(--accent-ochre)"
                    : visited
                    ? "var(--accent-sage)"
                    : "var(--border-hairline)",
                  color: active ? "#ffffff" : "var(--ink-primary)",
                }}
              >
                {idx + 1}. {s.badge.split("·").pop()?.trim()} {flagged ? "?" : ""}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goToScene(sceneIdx - 1)}
              disabled={sceneIdx === 0}
              className="p-2 rounded-lg border disabled:opacity-35"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
              title="Previous Scene (←)"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              className="px-4 py-2 rounded-xl font-bold text-xs text-white flex items-center gap-2 shadow-sm transition hover:opacity-95"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
              title="Play / Pause Narration (Space)"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {isPlaying ? "Pause Narration" : "Play Guided AV"}
            </button>

            <button
              type="button"
              onClick={() => goToScene(sceneIdx + 1)}
              disabled={sceneIdx === scenes.length - 1}
              className="p-2 rounded-lg border disabled:opacity-35"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
              title="Next Scene (→)"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={replayScene}
              className="p-2 rounded-lg border"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
              title="Replay Scene (R)"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {flaggedScenes.length > 0 && (
              <button
                type="button"
                onClick={askTutorAboutFlags}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-white flex items-center gap-1"
                style={{ backgroundColor: "var(--accent-ochre)" }}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Review {flaggedScenes.length} Flagged
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              aria-label="Narration speed"
              className="px-2 py-1.5 rounded-lg border font-mono text-xs"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              {[0.85, 1.0, 1.05, 1.15, 1.3, 1.5].map((r) => (
                <option key={r} value={r}>
                  {r.toFixed(2)}×
                </option>
              ))}
            </select>

            <select
              value={neuralVoice}
              onChange={(e) => setNeuralVoice(e.target.value)}
              aria-label="Online Neural Narrator Voice"
              className="max-w-[210px] px-2.5 py-1.5 rounded-lg border text-xs font-medium truncate"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-primary)",
              }}
            >
              {NEURAL_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAutoAdvance((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border font-semibold"
              style={{
                backgroundColor: autoAdvance
                  ? "var(--accent-sage-soft)"
                  : "var(--bg-surface-alt)",
                borderColor: autoAdvance ? "var(--accent-sage)" : "var(--border-hairline)",
                color: autoAdvance ? "var(--accent-sage)" : "var(--ink-secondary)",
              }}
            >
              Auto-Next: {autoAdvance ? "On" : "Off"}
            </button>

            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              title="Toggle Live Subtitles (C)"
              className="p-2 rounded-lg border"
              style={{
                backgroundColor: showCaptions
                  ? "var(--accent-cobalt-soft)"
                  : "var(--bg-surface-alt)",
                borderColor: showCaptions ? "var(--accent-cobalt)" : "var(--border-hairline)",
                color: showCaptions ? "var(--accent-cobalt)" : "var(--ink-secondary)",
              }}
            >
              <Captions className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMuted((v) => !v)}
              title="Mute / Unmute Narration"
              className="p-2 rounded-lg border"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div
          className="hidden md:flex items-center justify-center gap-3.5 text-[11px]"
          style={{ color: "var(--ink-muted)" }}
        >
          <span>Space: Play/Pause</span>
          <span>·</span>
          <span>← / →: Scene</span>
          <span>·</span>
          <span>D: Sketchpad</span>
          <span>·</span>
          <span>?: Flag Confusion</span>
          <span>·</span>
          <span>B: Soundscape</span>
          <span>·</span>
          <span>C: Subtitles</span>
          <span>·</span>
          <span>Esc: Exit</span>
        </div>
      </div>
    </div>
  );
}

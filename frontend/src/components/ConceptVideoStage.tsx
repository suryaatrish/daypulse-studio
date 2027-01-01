"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  Download,
  Film,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Wand2,
} from "lucide-react";
import MathRenderer from "@/components/MathRenderer";
import InteractivePlot from "@/components/InteractivePlot";
import type { AVLessonData } from "@/components/AVFocusPlayer";

export type VideoDomain =
  | "optimization"
  | "quantum"
  | "linalg"
  | "ml"
  | "algorithms"
  | "calculus"
  | "framework";

export interface VideoSceneInfo {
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
}

interface ConceptVideoStageProps {
  lesson: AVLessonData;
  trackTitle: string;
  scenes: VideoSceneInfo[];
  sceneIdx: number;
  sentenceIdx: number;
  isPlaying: boolean;
  speechRate: number;
  showCaptions: boolean;
  currentSubtitle: string;
  onTogglePlay: () => void;
  onSelectScene: (idx: number) => void;
}

const DOMAIN_META: Record<
  VideoDomain,
  {
    label: string;
    p1: { name: string; min: number; max: number; step: number; defaultVal: number; unit?: string };
    p2: { name: string; min: number; max: number; step: number; defaultVal: number; unit?: string };
    p3: { name: string; min: number; max: number; step: number; defaultVal: number; unit?: string };
  }
> = {
  optimization: {
    label: "Gradient & Loss",
    p1: { name: "Learning Rate η", min: 0.05, max: 1.25, step: 0.05, defaultVal: 0.25 },
    p2: { name: "Momentum β", min: 0.0, max: 0.95, step: 0.05, defaultVal: 0.55 },
    p3: { name: "Curvature κ", min: 0.4, max: 2.2, step: 0.1, defaultVal: 1.0 },
  },
  quantum: {
    label: "Quantum / Bloch",
    p1: { name: "Polar θ (rad)", min: 0, max: 3.14, step: 0.05, defaultVal: 1.1 },
    p2: { name: "Phase φ (rad)", min: 0, max: 6.28, step: 0.1, defaultVal: 0.8 },
    p3: { name: "Noise σ", min: 0, max: 0.6, step: 0.02, defaultVal: 0.08 },
  },
  linalg: {
    label: "Linear Transform",
    p1: { name: "Stretch X", min: 0.4, max: 2.2, step: 0.05, defaultVal: 1.45 },
    p2: { name: "Shear k", min: -1.2, max: 1.2, step: 0.05, defaultVal: 0.45 },
    p3: { name: "Rotation (°)", min: -90, max: 90, step: 3, defaultVal: 18, unit: "°" },
  },
  ml: {
    label: "ML & Probability",
    p1: { name: "Margin / Threshold", min: -1.5, max: 1.5, step: 0.05, defaultVal: 0.0 },
    p2: { name: "Cluster Separation", min: 0.5, max: 2.5, step: 0.05, defaultVal: 1.45 },
    p3: { name: "Spread σ", min: 0.25, max: 1.4, step: 0.05, defaultVal: 0.55 },
  },
  algorithms: {
    label: "Algorithms & Graph",
    p1: { name: "Input Size N", min: 6, max: 20, step: 1, defaultVal: 12 },
    p2: { name: "Window / Step k", min: 2, max: 6, step: 1, defaultVal: 3 },
    p3: { name: "Trace Speed", min: 0.4, max: 2.4, step: 0.1, defaultVal: 1.1, unit: "×" },
  },
  calculus: {
    label: "Calculus & Curves",
    p1: { name: "Point x₀", min: -2.4, max: 2.4, step: 0.05, defaultVal: 0.65 },
    p2: { name: "Secant Δx", min: 0.05, max: 1.6, step: 0.05, defaultVal: 0.45 },
    p3: { name: "Frequency ω", min: 0.6, max: 2.4, step: 0.1, defaultVal: 1.2 },
  },
  framework: {
    label: "Systems & Skills",
    p1: { name: "Practice Intensity", min: 0.3, max: 2.0, step: 0.05, defaultVal: 1.15, unit: "×" },
    p2: { name: "Feedback Gain", min: 0.2, max: 1.8, step: 0.05, defaultVal: 1.05, unit: "×" },
    p3: { name: "Friction / Noise", min: 0.05, max: 1.2, step: 0.05, defaultVal: 0.25 },
  },
};

function detectDomain(lesson: AVLessonData, trackTitle: string): VideoDomain {
  const hay = `${lesson.concept_title} ${lesson.tagline} ${trackTitle} ${
    lesson.examples.interactive_visual_spec?.title || ""
  }`.toLowerCase();

  if (
    /(skill studio|communication|speaking|storytelling|negotiation|leadership|management|product|writing|language|music|guitar|psychology|personal finance|investing|behavioral|habit|design|ux)/.test(
      hay
    )
  ) {
    return "framework";
  }

  if (/(quantum|qubit|bloch|qml|hilbert|entangl|superpos|variational|circuit|pauli|fourier|wave)/.test(hay)) {
    return "quantum";
  }
  if (/(gradient|descent|backprop|optim|adam|convex|loss|lagrang|sgd|hessian|regulariz)/.test(hay)) {
    return "optimization";
  }
  if (/(matrix|eigen|svd|pca|vector|linear|orthogonal|norm|projection|determinant|dot product|tensor|rank)/.test(hay)) {
    return "linalg";
  }
  if (/(algorithm|graph|tree|sort|search|dynamic programming|dp|sql|index|hash|sliding|complexity|big-o|array|linked|stack|queue|bfs|dfs|dijkstra)/.test(hay)) {
    return "algorithms";
  }
  if (/(derivative|integral|calculus|limit|taylor|chain rule|differential|series|jacobian)/.test(hay)) {
    return "calculus";
  }
  return "ml";
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 3): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function ConceptVideoStage({
  lesson,
  trackTitle,
  scenes,
  sceneIdx,
  sentenceIdx,
  isPlaying,
  speechRate,
  showCaptions,
  currentSubtitle,
  onTogglePlay,
  onSelectScene,
}: ConceptVideoStageProps) {
  const detectedDomain = useMemo(() => detectDomain(lesson, trackTitle), [lesson, trackTitle]);
  const [domain, setDomain] = useState<VideoDomain>(detectedDomain);
  const [autoDemo, setAutoDemo] = useState<boolean>(true);
  const [showPlotlyOverlay, setShowPlotlyOverlay] = useState<boolean>(false);

  const meta = DOMAIN_META[domain];
  const [p1, setP1] = useState<number>(meta.p1.defaultVal);
  const [p2, setP2] = useState<number>(meta.p2.defaultVal);
  const [p3, setP3] = useState<number>(meta.p3.defaultVal);

  // Sync defaults when concept or visual lens changes
  useEffect(() => {
    setDomain(detectedDomain);
  }, [detectedDomain]);

  useEffect(() => {
    const m = DOMAIN_META[domain];
    setP1(m.p1.defaultVal);
    setP2(m.p2.defaultVal);
    setP3(m.p3.defaultVal);
  }, [domain]);

  const currentScene = scenes[sceneIdx] || scenes[0];

  // Recording state (.webm export via Canvas captureStream)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const startOrStopRecording = useCallback(() => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined" || !canvas.captureStream) return;
    try {
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
        setRecordedUrl(null);
      }
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
      };
      rec.start(250);
      recorderRef.current = rec;
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  }, [isRecording, recordedUrl]);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
    };
  }, [recordedUrl]);

  // Keep live animation parameters in a ref for 60fps requestAnimationFrame loop
  const stateRef = useRef({
    domain,
    p1,
    p2,
    p3,
    autoDemo,
    isPlaying,
    speechRate,
    sceneIdx,
    sentenceIdx,
    currentScene,
    lesson,
    showCaptions,
    currentSubtitle,
  });

  useEffect(() => {
    stateRef.current = {
      domain,
      p1,
      p2,
      p3,
      autoDemo,
      isPlaying,
      speechRate,
      sceneIdx,
      sentenceIdx,
      currentScene,
      lesson,
      showCaptions,
      currentSubtitle,
    };
  }, [
    domain,
    p1,
    p2,
    p3,
    autoDemo,
    isPlaying,
    speechRate,
    sceneIdx,
    sentenceIdx,
    currentScene,
    lesson,
    showCaptions,
    currentSubtitle,
  ]);

  // Deterministic pseudo-random scatter points for ML domain
  const mlPoints = useMemo(() => {
    const pts: Array<{ dx: number; dy: number; cls: 0 | 1 | 2 }> = [];
    for (let i = 0; i < 42; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.cos(i * 78.233) * 19341.123;
      const r1 = (a - Math.floor(a)) * 2 - 1;
      const r2 = (b - Math.floor(b)) * 2 - 1;
      const cls: 0 | 1 | 2 = i >= 38 ? 2 : i % 2 === 0 ? 0 : 1;
      pts.push({ dx: r1, dy: r2, cls });
    }
    return pts;
  }, []);

  // Main 60fps Video Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let simTime = 0;
    let lastTs = performance.now();

    // Optimization ball state
    let optX = -2.2;
    let optV = 0;
    const optTrail: Array<{ x: number; y: number }> = [];

    const W = 960;
    const H = 540;
    canvas.width = W;
    canvas.height = H;

    const palette = {
      bg: "#141210",
      bgPanel: "#1c1916",
      grid: "rgba(244, 238, 228, 0.065)",
      axis: "rgba(244, 238, 228, 0.28)",
      ink: "#f4eee4",
      muted: "#a69c8e",
      terracotta: "#e07a52",
      sage: "#6fb385",
      cobalt: "#6b9be0",
      ochre: "#e5a94c",
      plum: "#b482cc",
    };

    const render = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const st = stateRef.current;
      const speedMult = st.isPlaying ? st.speechRate : 0.22;
      simTime += dt * speedMult;

      // Subtle auto-demo breathing when playing + autoDemo enabled
      const effP1 =
        st.autoDemo && st.isPlaying
          ? st.p1 + Math.sin(simTime * 0.7) * (DOMAIN_META[st.domain].p1.max - DOMAIN_META[st.domain].p1.min) * 0.08
          : st.p1;
      const effP2 =
        st.autoDemo && st.isPlaying
          ? st.p2 + Math.cos(simTime * 0.55) * (DOMAIN_META[st.domain].p2.max - DOMAIN_META[st.domain].p2.min) * 0.08
          : st.p2;
      const effP3 = st.p3;

      // 1. Background Studio Frame
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle editorial blueprint grid
      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy <= H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // Warm radial vignette accent
      const rad = ctx.createRadialGradient(W * 0.52, H * 0.45, 40, W * 0.52, H * 0.45, W * 0.6);
      rad.addColorStop(0, "rgba(224, 122, 82, 0.08)");
      rad.addColorStop(1, "rgba(20, 18, 16, 0)");
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, W, H);

      // Scene-specific special graphic modes for prereqs & hand_calc, otherwise full domain visual
      if (st.currentScene.kind === "prereqs") {
        // Animated Concept Dependency Graph
        const prereqs = st.lesson.prerequisites_checklist.prerequisite_concepts.slice(0, 6);
        const cx = W * 0.62;
        const cy = H * 0.5;
        const radius = 155;

        // Draw animated signal pulses from prereq nodes -> target concept
        prereqs.forEach((label, idx) => {
          const angle = Math.PI * 0.68 + (idx / Math.max(1, prereqs.length - 1)) * Math.PI * 0.64;
          const nx = cx + Math.cos(angle) * (radius + 130);
          const ny = cy + Math.sin(angle) * radius;

          ctx.strokeStyle = "rgba(107, 155, 224, 0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.quadraticCurveTo((nx + cx) * 0.5, (ny + cy) * 0.5 - 22, cx, cy);
          ctx.stroke();

          // Traveling pulse dot
          const prog = (simTime * 0.55 + idx * 0.22) % 1;
          const px = nx + (cx - nx) * prog;
          const py = ny + (cy - ny) * prog - Math.sin(prog * Math.PI) * 11;
          ctx.fillStyle = palette.cobalt;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();

          // Prereq pill box
          const pillW = Math.min(240, Math.max(130, label.length * 8 + 28));
          const pillH = 38;
          drawRoundedRect(ctx, nx - pillW / 2, ny - pillH / 2, pillW, pillH, 10);
          ctx.fillStyle = palette.bgPanel;
          ctx.fill();
          ctx.strokeStyle = palette.cobalt;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = palette.ink;
          ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label.slice(0, 26), nx, ny);
        });

        // Target Concept Core Node
        const pulse = 1 + Math.sin(simTime * 3) * 0.05;
        ctx.beginPath();
        ctx.arc(cx, cy, 66 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(224, 122, 82, 0.16)";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, 52, 0, Math.PI * 2);
        ctx.fillStyle = palette.bgPanel;
        ctx.fill();
        ctx.strokeStyle = palette.terracotta;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = palette.ink;
        ctx.font = "700 14px Georgia, serif";
        ctx.textAlign = "center";
        const titleLines = wrapTextLines(ctx, st.lesson.concept_title, 92, 3);
        titleLines.forEach((ln, li) => {
          ctx.fillText(ln, cx, cy - (titleLines.length - 1) * 8 + li * 17);
        });

        // Left info panel
        ctx.textAlign = "left";
        ctx.fillStyle = palette.muted;
        ctx.font = "600 12px ui-monospace, monospace";
        ctx.fillText("MENTAL PREREQUISITE MAP", 38, 100);
        ctx.fillStyle = palette.ink;
        ctx.font = "400 15px ui-sans-serif, system-ui, sans-serif";
        const qs = st.lesson.prerequisites_checklist.readiness_questions.slice(0, 2);
        qs.forEach((q, qi) => {
          const yBase = 135 + qi * 115;
          drawRoundedRect(ctx, 36, yBase, 310, 96, 12);
          ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
          ctx.fill();
          ctx.strokeStyle = "rgba(244,238,228,0.12)";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = palette.ochre;
          ctx.font = "700 11px ui-monospace, monospace";
          ctx.fillText(`WARM-UP CHECK ${qi + 1}`, 50, yBase + 22);
          ctx.fillStyle = palette.ink;
          ctx.font = "500 13px ui-sans-serif, system-ui, sans-serif";
          wrapTextLines(ctx, q.question, 282, 3).forEach((ln, lIdx) => {
            ctx.fillText(ln, 50, yBase + 44 + lIdx * 17);
          });
        });
      } else if (st.domain === "optimization") {
        // --- OPTIMIZATION / GRADIENT DESCENT ENGINE ---
        const ox = 80;
        const oy = 86;
        const pw = 560;
        const ph = 335;

        // Curve panel
        drawRoundedRect(ctx, ox, oy, pw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.88)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.lineWidth = 1;
        ctx.stroke();

        const curv = Math.max(0.35, effP3);
        const lossFn = (x: number) => 0.32 * curv * x * x + 0.18 * Math.cos(2.4 * x) + 0.25;
        const gradFn = (x: number) => 0.64 * curv * x - 0.18 * 2.4 * Math.sin(2.4 * x);

        const toPxX = (x: number) => ox + ((x + 3) / 6) * pw;
        const toPxY = (y: number) => oy + ph - 32 - Math.min(2.8, Math.max(0, y)) * ((ph - 60) / 2.8);

        // Contour bands behind curve
        for (let b = 0; b < 5; b++) {
          ctx.fillStyle = `rgba(224, 122, 82, ${0.025 + b * 0.012})`;
          ctx.fillRect(ox + 1, oy + ph - 32 - (b + 1) * 52, pw - 2, 52);
        }

        // Axes
        ctx.strokeStyle = palette.axis;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ox + 20, oy + ph - 32);
        ctx.lineTo(ox + pw - 20, oy + ph - 32);
        ctx.moveTo(toPxX(0), oy + 20);
        ctx.lineTo(toPxX(0), oy + ph - 20);
        ctx.stroke();

        // Loss Landscape Curve
        ctx.strokeStyle = palette.cobalt;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const x = -3 + (i / 180) * 6;
          const px = toPxX(x);
          const py = toPxY(lossFn(x));
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Update gradient descent particle continuously
        const eta = Math.max(0.04, effP1);
        const beta = Math.max(0, Math.min(0.95, effP2));
        if (Math.floor(simTime * 3.5) !== Math.floor((simTime - dt * speedMult) * 3.5)) {
          const g = gradFn(optX);
          optV = beta * optV - eta * g;
          optX += optV * 0.45;
          if (Math.abs(optX) > 2.85 || (Math.abs(optV) < 0.01 && Math.abs(g) < 0.03)) {
            optX = -2.35 + ((simTime * 0.37) % 1.2);
            optV = 0;
            optTrail.length = 0;
          } else {
            optTrail.push({ x: optX, y: lossFn(optX) });
            if (optTrail.length > 26) optTrail.shift();
          }
        }

        // Trail
        if (optTrail.length > 1) {
          ctx.strokeStyle = palette.ochre;
          ctx.lineWidth = 2;
          ctx.beginPath();
          optTrail.forEach((pt, idx) => {
            const px = toPxX(pt.x);
            const py = toPxY(pt.y);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        }

        // Tangent vector & ball
        const curY = lossFn(optX);
        const curG = gradFn(optX);
        const bx = toPxX(optX);
        const by = toPxY(curY);

        // Tangent line
        ctx.strokeStyle = palette.sage;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(toPxX(optX - 0.7), toPxY(curY - curG * 0.7));
        ctx.lineTo(toPxX(optX + 0.7), toPxY(curY + curG * 0.7));
        ctx.stroke();
        ctx.setLineDash([]);

        // Step arrow
        const stepDx = Math.max(-90, Math.min(90, -curG * eta * 55));
        ctx.strokeStyle = palette.terracotta;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + stepDx, by);
        ctx.stroke();

        // Glow ball
        ctx.beginPath();
        ctx.arc(bx, by, 13, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(224, 122, 82, 0.28)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fillStyle = palette.terracotta;
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Right Telemetry Panel
        const rx = ox + pw + 22;
        const rw = W - rx - 42;
        drawRoundedRect(ctx, rx, oy, rw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.terracotta;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("LIVE OPTIMIZER TELEMETRY", rx + 18, oy + 28);

        const rows = [
          { k: "Parameter θ", v: optX.toFixed(3), c: palette.ink },
          { k: "Loss L(θ)", v: curY.toFixed(3), c: palette.cobalt },
          { k: "Gradient ∇L", v: curG.toFixed(3), c: palette.sage },
          { k: "Learning Rate η", v: eta.toFixed(2), c: palette.terracotta },
          { k: "Momentum β", v: beta.toFixed(2), c: palette.ochre },
          {
            k: "Regime",
            v: eta > 0.95 ? "Overshoot / Oscillating" : Math.abs(curG) < 0.15 ? "Converging Minimum" : "Steep Descent",
            c: eta > 0.95 ? palette.terracotta : palette.sage,
          },
        ];
        rows.forEach((r, ri) => {
          const ry = oy + 62 + ri * 42;
          ctx.fillStyle = palette.muted;
          ctx.font = "500 11px ui-monospace, monospace";
          ctx.fillText(r.k, rx + 18, ry);
          ctx.fillStyle = r.c;
          ctx.font = "700 15px ui-monospace, monospace";
          ctx.fillText(r.v, rx + 18, ry + 18);
        });
      } else if (st.domain === "quantum") {
        // --- QUANTUM / BLOCH SPHERE + INTERFERENCE ENGINE ---
        const cx = 290;
        const cy = 258;
        const R = 148;
        const theta = Math.max(0, Math.min(Math.PI, effP1));
        const phi = effP2 + simTime * 0.45;
        const noise = effP3;

        // Sphere outline
        ctx.strokeStyle = "rgba(107, 155, 224, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.stroke();

        // Equator ellipse
        ctx.strokeStyle = "rgba(244, 238, 228, 0.22)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.ellipse(cx, cy, R, R * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Z / X / Y axes
        ctx.strokeStyle = palette.axis;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - R - 18);
        ctx.lineTo(cx, cy + R + 18);
        ctx.moveTo(cx - R - 18, cy);
        ctx.lineTo(cx + R + 18, cy);
        ctx.stroke();

        ctx.fillStyle = palette.ink;
        ctx.font = "700 13px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillText("|0⟩", cx, cy - R - 26);
        ctx.fillText("|1⟩", cx, cy + R + 32);
        ctx.fillText("|+⟩", cx + R + 28, cy + 4);
        ctx.fillText("|-⟩", cx - R - 28, cy + 4);

        // Bloch vector projection with decoherence shrinking radius
        const purity = Math.max(0.25, 1 - noise);
        const vx = Math.sin(theta) * Math.cos(phi) * R * purity;
        const vy = -Math.cos(theta) * R * purity;
        const vz = Math.sin(theta) * Math.sin(phi) * R * 0.34 * purity;
        const tx = cx + vx;
        const ty = cy + vy + vz;

        // Dashed projection to equator
        ctx.strokeStyle = "rgba(229, 169, 76, 0.45)";
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx, cy + vz);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        // State vector arrow
        ctx.strokeStyle = palette.terracotta;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(tx, ty, 11, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(224, 122, 82, 0.3)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tx, ty, 6, 0, Math.PI * 2);
        ctx.fillStyle = palette.terracotta;
        ctx.fill();

        // Right Wave Interference & Measurement Probabilities Panel
        const rx = 500;
        const ry = 88;
        const rw = 415;
        const rh = 335;
        drawRoundedRect(ctx, rx, ry, rw, rh, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.cobalt;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("AMPLITUDE INTERFERENCE & BORN PROBABILITIES", rx + 18, ry + 26);

        // Two interfering waves
        const waveMid = ry + 115;
        const drawWave = (color: string, phaseShift: number, amp: number, width: number) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          for (let i = 0; i <= 140; i++) {
            const x = rx + 20 + (i / 140) * (rw - 40);
            const y = waveMid + Math.sin(i * 0.14 - simTime * 3 + phaseShift) * amp;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        };
        drawWave("rgba(107, 155, 224, 0.65)", 0, 34 * Math.cos(theta / 2), 2);
        drawWave("rgba(180, 130, 204, 0.65)", phi, 34 * Math.sin(theta / 2), 2);
        // Combined interference wave
        ctx.strokeStyle = palette.sage;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i <= 140; i++) {
          const x = rx + 20 + (i / 140) * (rw - 40);
          const y1 = Math.sin(i * 0.14 - simTime * 3) * 34 * Math.cos(theta / 2);
          const y2 = Math.sin(i * 0.14 - simTime * 3 + phi) * 34 * Math.sin(theta / 2);
          const y = waveMid + (y1 + y2) * 0.72;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Measurement Probability Bars
        const p0 = (1 + purity * Math.cos(theta)) / 2;
        const p1Prob = 1 - p0;
        const barY = ry + 205;
        const barMaxW = rw - 110;

        ctx.fillStyle = palette.ink;
        ctx.font = "600 12px ui-monospace, monospace";
        ctx.fillText(`P(|0⟩) = ${(p0 * 100).toFixed(1)}%`, rx + 20, barY);
        drawRoundedRect(ctx, rx + 20, barY + 10, barMaxW, 18, 6);
        ctx.fillStyle = "rgba(244,238,228,0.08)";
        ctx.fill();
        drawRoundedRect(ctx, rx + 20, barY + 10, Math.max(8, barMaxW * p0), 18, 6);
        ctx.fillStyle = palette.cobalt;
        ctx.fill();

        ctx.fillStyle = palette.ink;
        ctx.fillText(`P(|1⟩) = ${(p1Prob * 100).toFixed(1)}%`, rx + 20, barY + 56);
        drawRoundedRect(ctx, rx + 20, barY + 66, barMaxW, 18, 6);
        ctx.fillStyle = "rgba(244,238,228,0.08)";
        ctx.fill();
        drawRoundedRect(ctx, rx + 20, barY + 66, Math.max(8, barMaxW * p1Prob), 18, 6);
        ctx.fillStyle = palette.terracotta;
        ctx.fill();

        ctx.fillStyle = palette.muted;
        ctx.font = "500 11px ui-monospace, monospace";
        ctx.fillText(`Bloch Purity r = ${purity.toFixed(2)}  ·  Phase φ = ${(phi % 6.28).toFixed(2)} rad`, rx + 20, barY + 110);
      } else if (st.domain === "linalg") {
        // --- LINEAR ALGEBRA / MATRIX TRANSFORMATION ENGINE ---
        const cx = 360;
        const cy = 256;
        const scale = 58;
        const radRot = (effP3 * Math.PI) / 180;
        const cosR = Math.cos(radRot);
        const sinR = Math.sin(radRot);
        const sx = effP1;
        const sh = effP2;

        // Transformation matrix A = R * [[sx, sh], [0, 1]]
        const a = cosR * sx;
        const b = cosR * sh - sinR;
        const c = sinR * sx;
        const d = sinR * sh + cosR;
        const det = a * d - b * c;

        // Interpolate morph smoothly
        const morph = 0.5 + 0.5 * Math.sin(simTime * 0.9);
        const tA = 1 + (a - 1) * morph;
        const tB = b * morph;
        const tC = c * morph;
        const tD = 1 + (d - 1) * morph;

        const xf = (x: number, y: number): [number, number] => [
          cx + (tA * x + tB * y) * scale,
          cy - (tC * x + tD * y) * scale,
        ];

        // Transformed grid lines
        ctx.strokeStyle = "rgba(107, 155, 224, 0.24)";
        ctx.lineWidth = 1.2;
        for (let k = -3; k <= 3; k++) {
          const [x1, y1] = xf(k, -3);
          const [x2, y2] = xf(k, 3);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const [h1, v1] = xf(-3, k);
          const [h2, v2] = xf(3, k);
          ctx.beginPath();
          ctx.moveTo(h1, v1);
          ctx.lineTo(h2, v2);
          ctx.stroke();
        }

        // Unit square area polygon (visualizes det(A))
        const [p00x, p00y] = xf(0, 0);
        const [p10x, p10y] = xf(1, 0);
        const [p11x, p11y] = xf(1, 1);
        const [p01x, p01y] = xf(0, 1);
        ctx.fillStyle = "rgba(229, 169, 76, 0.22)";
        ctx.strokeStyle = palette.ochre;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(p00x, p00y);
        ctx.lineTo(p10x, p10y);
        ctx.lineTo(p11x, p11y);
        ctx.lineTo(p01x, p01y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Unit circle -> SVD ellipse
        ctx.strokeStyle = palette.plum;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i <= 72; i++) {
          const ang = (i / 72) * Math.PI * 2;
          const [ex, ey] = xf(Math.cos(ang), Math.sin(ang));
          if (i === 0) ctx.moveTo(ex, ey);
          else ctx.lineTo(ex, ey);
        }
        ctx.stroke();

        // Basis vectors i-hat & j-hat
        const drawVec = (x: number, y: number, color: string, lbl: string) => {
          const [vx, vy] = xf(x, y);
          ctx.strokeStyle = color;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(vx, vy);
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(vx, vy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = "700 13px ui-monospace, monospace";
          ctx.fillText(lbl, vx + 10, vy - 6);
        };
        drawVec(1, 0, palette.terracotta, "A·î");
        drawVec(0, 1, palette.sage, "A·ĵ");

        // Matrix Card on Right
        const rx = 655;
        const ry = 95;
        drawRoundedRect(ctx, rx, ry, 265, 315, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.ochre;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("LIVE MATRIX OPERATOR A", rx + 18, ry + 28);

        ctx.fillStyle = palette.ink;
        ctx.font = "700 20px ui-monospace, monospace";
        ctx.fillText(`[ ${a.toFixed(2)}   ${b.toFixed(2)} ]`, rx + 24, ry + 78);
        ctx.fillText(`[ ${c.toFixed(2)}   ${d.toFixed(2)} ]`, rx + 24, ry + 112);

        ctx.fillStyle = palette.muted;
        ctx.font = "600 12px ui-monospace, monospace";
        ctx.fillText("Area Scaling |det(A)|", rx + 18, ry + 165);
        ctx.fillStyle = palette.ochre;
        ctx.font = "700 22px ui-monospace, monospace";
        ctx.fillText(Math.abs(det).toFixed(2) + "×", rx + 18, ry + 195);

        ctx.fillStyle = palette.muted;
        ctx.font = "600 12px ui-monospace, monospace";
        ctx.fillText("Trace tr(A) = λ₁ + λ₂", rx + 18, ry + 240);
        ctx.fillStyle = palette.cobalt;
        ctx.font = "700 18px ui-monospace, monospace";
        ctx.fillText((a + d).toFixed(2), rx + 18, ry + 266);
      } else if (st.domain === "algorithms") {
        // --- ALGORITHMS / SLIDING WINDOW + BIG-O ENGINE ---
        const N = Math.max(6, Math.min(20, Math.round(effP1)));
        const k = Math.max(2, Math.min(N - 1, Math.round(effP2)));
        const stepIdx = Math.floor(simTime * 1.6 * effP3) % (N - k + 1);

        // Left: Array & Active Window
        const ox = 54;
        const oy = 96;
        const aw = 530;
        const ah = 315;
        drawRoundedRect(ctx, ox, oy, aw, ah, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.sage;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText(`ALGORITHMIC STATE TRACE · N=${N}, WINDOW k=${k}`, ox + 18, oy + 26);

        const barGap = 6;
        const barW = Math.floor((aw - 48 - barGap * (N - 1)) / N);
        let winSum = 0;
        for (let i = 0; i < N; i++) {
          const val = 18 + ((i * 37 + 19) % 72);
          const inWin = i >= stepIdx && i < stepIdx + k;
          if (inWin) winSum += val;
          const bx = ox + 24 + i * (barW + barGap);
          const bh = (val / 95) * 185;
          const by = oy + ah - 55 - bh;

          drawRoundedRect(ctx, bx, by, barW, bh, 5);
          ctx.fillStyle = inWin ? palette.terracotta : i < stepIdx ? "rgba(111, 179, 133, 0.45)" : "rgba(107, 155, 224, 0.35)";
          ctx.fill();

          ctx.fillStyle = inWin ? palette.ink : palette.muted;
          ctx.font = "600 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.fillText(String(val), bx + barW / 2, by - 7);
          ctx.fillText(String(i), bx + barW / 2, oy + ah - 36);
        }

        // Highlight active sliding window frame
        const wx = ox + 20 + stepIdx * (barW + barGap);
        const ww = k * barW + (k - 1) * barGap + 8;
        drawRoundedRect(ctx, wx, oy + 52, ww, ah - 74, 8);
        ctx.strokeStyle = palette.ochre;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.ochre;
        ctx.font = "700 12px ui-monospace, monospace";
        ctx.fillText(`Window [${stepIdx}..${stepIdx + k - 1}] Sum = ${winSum}`, ox + 22, oy + ah - 12);

        // Right: Complexity Growth Curves
        const rx = ox + aw + 22;
        const rw = W - rx - 42;
        drawRoundedRect(ctx, rx, oy, rw, ah, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.fillStyle = palette.cobalt;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("ASYMPTOTIC SCALING CURVES", rx + 18, oy + 26);

        const plotCurve = (fn: (n: number) => number, color: string, label: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          let lastX = 0;
          let lastY = 0;
          for (let i = 1; i <= 40; i++) {
            const nNorm = i / 40;
            const px = rx + 24 + nNorm * (rw - 60);
            const py = oy + ah - 40 - Math.min(1, fn(nNorm)) * (ah - 96);
            if (i === 1) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
            lastX = px;
            lastY = py;
          }
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.font = "700 11px ui-monospace, monospace";
          ctx.fillText(label, Math.min(rx + rw - 64, lastX - 16), lastY - 8);
        };
        plotCurve((n) => n * n, palette.terracotta, "O(n²)");
        plotCurve((n) => n * 0.65, palette.ochre, "O(n)");
        plotCurve((n) => Math.log2(1 + n * 15) / 14, palette.sage, "O(log n)");
      } else if (st.domain === "calculus") {
        // --- CALCULUS / TANGENT + INTEGRAL ENGINE ---
        const ox = 72;
        const oy = 90;
        const pw = 570;
        const ph = 330;
        drawRoundedRect(ctx, ox, oy, pw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        const x0 = effP1;
        const dx = Math.max(0.05, effP2);
        const omega = effP3;
        const f = (x: number) => Math.sin(omega * x) + 0.16 * x * x + 0.7;
        const df = (x: number) => omega * Math.cos(omega * x) + 0.32 * x;

        const px = (x: number) => ox + ((x + 3) / 6) * pw;
        const py = (y: number) => oy + ph - 36 - (y / 3.2) * (ph - 68);

        // Shaded Riemann Integral rectangles from -2.5 to x0
        const startX = -2.5;
        const bars = 18;
        if (x0 > startX) {
          const wStep = (x0 - startX) / bars;
          for (let i = 0; i < bars; i++) {
            const xi = startX + i * wStep;
            const yi = Math.max(0, f(xi + wStep * 0.5));
            const rx1 = px(xi);
            const rx2 = px(xi + wStep);
            const ry1 = py(yi);
            const ry0 = py(0);
            ctx.fillStyle = "rgba(111, 179, 133, 0.22)";
            ctx.strokeStyle = "rgba(111, 179, 133, 0.5)";
            ctx.lineWidth = 1;
            ctx.fillRect(rx1, ry1, Math.max(1, rx2 - rx1 - 1), ry0 - ry1);
            ctx.strokeRect(rx1, ry1, Math.max(1, rx2 - rx1 - 1), ry0 - ry1);
          }
        }

        // Main smooth curve f(x)
        ctx.strokeStyle = palette.cobalt;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const x = -3 + (i / 180) * 6;
          if (i === 0) ctx.moveTo(px(x), py(f(x)));
          else ctx.lineTo(px(x), py(f(x)));
        }
        ctx.stroke();

        // Secant line & True Tangent line at x0
        const y0 = f(x0);
        const y1 = f(x0 + dx);
        const secSlope = (y1 - y0) / dx;
        const trueSlope = df(x0);

        ctx.strokeStyle = palette.ochre;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(px(x0 - 1.1), py(y0 - secSlope * 1.1));
        ctx.lineTo(px(x0 + 1.1), py(y0 + secSlope * 1.1));
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = palette.terracotta;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px(x0 - 1.0), py(y0 - trueSlope * 1.0));
        ctx.lineTo(px(x0 + 1.0), py(y0 + trueSlope * 1.0));
        ctx.stroke();

        // Points (x0, f(x0)) and (x0+dx, f(x0+dx))
        ctx.fillStyle = palette.terracotta;
        ctx.beginPath();
        ctx.arc(px(x0), py(y0), 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.ochre;
        ctx.beginPath();
        ctx.arc(px(x0 + dx), py(y1), 5.5, 0, Math.PI * 2);
        ctx.fill();

        // Telemetry panel
        const rx = ox + pw + 22;
        const rw = W - rx - 42;
        drawRoundedRect(ctx, rx, oy, rw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.terracotta;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("LIMIT & AREA READOUT", rx + 18, oy + 28);

        const cRows = [
          { k: "Position x₀", v: x0.toFixed(2), c: palette.ink },
          { k: "Value f(x₀)", v: y0.toFixed(3), c: palette.cobalt },
          { k: "Secant Δy/Δx", v: secSlope.toFixed(3), c: palette.ochre },
          { k: "Exact f'(x₀)", v: trueSlope.toFixed(3), c: palette.terracotta },
          { k: "Approx Error", v: Math.abs(secSlope - trueSlope).toFixed(4), c: palette.sage },
        ];
        cRows.forEach((r, ri) => {
          const ry = oy + 66 + ri * 48;
          ctx.fillStyle = palette.muted;
          ctx.font = "500 11px ui-monospace, monospace";
          ctx.fillText(r.k, rx + 18, ry);
          ctx.fillStyle = r.c;
          ctx.font = "700 16px ui-monospace, monospace";
          ctx.fillText(r.v, rx + 18, ry + 20);
        });
      } else if (st.domain === "framework") {
        // --- SYSTEMS, MENTAL MODELS & SKILL FLYWHEEL ENGINE (For Non-Technical, Business, Finance & Career Skills) ---
        const ox = 56;
        const oy = 90;
        const lw = 430;
        const lh = 330;
        drawRoundedRect(ctx, ox, oy, lw, lh, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.ochre;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("FIRST-PRINCIPLES SKILL FLYWHEEL", ox + 18, oy + 26);

        const cx = ox + lw * 0.5;
        const cy = oy + lh * 0.54;
        const ringR = 104;
        const intensity = effP1;
        const fbGain = effP2;
        const friction = effP3;
        const netRate = Math.max(0.15, intensity * fbGain - friction * 0.65);

        // Orbit ring
        ctx.strokeStyle = "rgba(229, 169, 76, 0.28)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting energy pulses
        for (let k = 0; k < 3; k++) {
          const ang = simTime * 1.15 * netRate + (k * Math.PI * 2) / 3;
          const px = cx + Math.cos(ang) * ringR;
          const py = cy + Math.sin(ang) * ringR;
          ctx.fillStyle = palette.terracotta;
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.fill();
        }

        const stages = [
          { lbl: "1. Principle", ang: -Math.PI / 2, col: palette.cobalt },
          { lbl: "2. Deliberate Act", ang: 0, col: palette.terracotta },
          { lbl: "3. Tight Feedback", ang: Math.PI / 2, col: palette.sage },
          { lbl: "4. Habit Lock", ang: Math.PI, col: palette.plum },
        ];
        stages.forEach((sg, idx) => {
          const nx = cx + Math.cos(sg.ang) * ringR;
          const ny = cy + Math.sin(sg.ang) * ringR;
          const activeStage = Math.floor((simTime * netRate) % 4) === idx;
          drawRoundedRect(ctx, nx - 58, ny - 18, 116, 36, 10);
          ctx.fillStyle = activeStage ? sg.col : palette.bgPanel;
          ctx.fill();
          ctx.strokeStyle = sg.col;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.fillStyle = activeStage ? "#141210" : palette.ink;
          ctx.font = "700 11px ui-sans-serif, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(sg.lbl, nx, ny);
        });

        // Right: Compounding Mastery S-Curve vs Naive Plateau
        const rx = ox + lw + 22;
        const rw = W - rx - 44;
        drawRoundedRect(ctx, rx, oy, rw, lh, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.sage;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("COMPOUNDING MASTERY TRAJECTORY", rx + 18, oy + 26);

        // Naive plateau curve (dashed)
        ctx.strokeStyle = "rgba(166, 156, 142, 0.5)";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const t = i / 80;
          const yVal = 0.42 * (1 - Math.exp(-3.5 * t));
          const px = rx + 24 + t * (rw - 48);
          const py = oy + lh - 58 - yVal * (lh - 115);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // First-principles compounding S-curve
        ctx.strokeStyle = palette.sage;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const t = i / 80;
          const sVal = 1 / (1 + Math.exp(-7.5 * netRate * (t - 0.42)));
          const px = rx + 24 + t * (rw - 48);
          const py = oy + lh - 58 - sVal * (lh - 115);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        const masteryEst = Math.min(99, Math.round((1 / (1 + Math.exp(-4.2 * (netRate - 0.7)))) * 100));
        ctx.fillStyle = palette.ink;
        ctx.font = "700 14px ui-monospace, monospace";
        ctx.fillText(
          `Projected Mastery Yield: ${masteryEst}%  (Net Gain ${netRate.toFixed(2)}×)`,
          rx + 22,
          oy + lh - 22
        );
      } else {
        // --- ML / DECISION BOUNDARY / PROBABILITY ENGINE ---
        const ox = 68;
        const oy = 90;
        const pw = 560;
        const ph = 330;
        drawRoundedRect(ctx, ox, oy, pw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        const thresh = effP1;
        const sep = effP2;
        const spread = effP3;

        const mapX = (v: number) => ox + pw * 0.5 + v * 78;
        const mapY = (v: number) => oy + ph * 0.5 - v * 68;

        // Decision boundary & margin corridor
        const bx = mapX(thresh);
        ctx.fillStyle = "rgba(229, 169, 76, 0.08)";
        ctx.fillRect(Math.max(ox, bx - 32), oy + 2, 64, ph - 4);
        ctx.strokeStyle = palette.ochre;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(bx, oy + 14);
        ctx.lineTo(bx, oy + ph - 14);
        ctx.stroke();

        // Scatter points
        let correct = 0;
        let total = 0;
        mlPoints.forEach((pt, idx) => {
          const wobble = Math.sin(simTime * 1.4 + idx) * 0.06;
          if (pt.cls === 2) {
            // Anomaly points
            const ax = mapX(pt.dx * 2.4);
            const ay = mapY(pt.dy * 1.85);
            ctx.strokeStyle = palette.terracotta;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ax, ay, 8 + Math.sin(simTime * 4 + idx) * 2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = palette.terracotta;
            ctx.beginPath();
            ctx.arc(ax, ay, 3.5, 0, Math.PI * 2);
            ctx.fill();
            return;
          }
          const centerX = pt.cls === 0 ? -sep * 0.72 : sep * 0.72;
          const vx = centerX + pt.dx * spread + wobble;
          const vy = pt.dy * spread * 1.25;
          const predCls = vx < thresh ? 0 : 1;
          total += 1;
          if (predCls === pt.cls) correct += 1;

          ctx.fillStyle = pt.cls === 0 ? palette.cobalt : palette.sage;
          ctx.beginPath();
          ctx.arc(mapX(vx), mapY(vy), 5.5, 0, Math.PI * 2);
          ctx.fill();
        });

        // Right: Live Gaussian PDF + Metrics
        const rx = ox + pw + 22;
        const rw = W - rx - 42;
        drawRoundedRect(ctx, rx, oy, rw, ph, 14);
        ctx.fillStyle = "rgba(28, 25, 22, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244,238,228,0.12)";
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.sage;
        ctx.font = "700 11px ui-monospace, monospace";
        ctx.fillText("CLASS DENSITIES & ACCURACY", rx + 18, oy + 28);

        const drawGauss = (mean: number, color: string) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          for (let i = 0; i <= 80; i++) {
            const x = -3 + (i / 80) * 6;
            const g = Math.exp(-0.5 * Math.pow((x - mean) / Math.max(0.25, spread), 2));
            const gx = rx + 20 + (i / 80) * (rw - 40);
            const gy = oy + 165 - g * 95;
            if (i === 0) ctx.moveTo(gx, gy);
            else ctx.lineTo(gx, gy);
          }
          ctx.stroke();
        };
        drawGauss(-sep * 0.72, palette.cobalt);
        drawGauss(sep * 0.72, palette.sage);

        const acc = total > 0 ? (correct / total) * 100 : 100;
        ctx.fillStyle = palette.muted;
        ctx.font = "600 11px ui-monospace, monospace";
        ctx.fillText("Classification Accuracy", rx + 18, oy + 215);
        ctx.fillStyle = acc >= 85 ? palette.sage : palette.ochre;
        ctx.font = "700 26px ui-monospace, monospace";
        ctx.fillText(`${acc.toFixed(1)}%`, rx + 18, oy + 248);

        ctx.fillStyle = palette.muted;
        ctx.font = "500 11px ui-monospace, monospace";
        ctx.fillText(`Outliers flagged: 4 (red rings)`, rx + 18, oy + 286);
        ctx.fillText(`Boundary x = ${thresh.toFixed(2)}`, rx + 18, oy + 306);
      }

      // 2. Top-Left Scene Pill + Concept Header inside the Video Frame
      drawRoundedRect(ctx, 26, 20, 235, 30, 15);
      ctx.fillStyle = "rgba(28, 25, 22, 0.92)";
      ctx.fill();
      ctx.strokeStyle = palette.terracotta;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = palette.terracotta;
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(st.currentScene.badge.toUpperCase().slice(0, 28), 40, 35);

      ctx.fillStyle = palette.ink;
      ctx.font = "600 15px Georgia, serif";
      ctx.fillText(st.currentScene.title.slice(0, 56), 274, 35);

      // Top-Right Playing / Recording status chip
      ctx.textAlign = "right";
      ctx.fillStyle = st.isPlaying ? palette.sage : palette.muted;
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.fillText(
        st.isPlaying ? `● PLAYING ${st.speechRate.toFixed(2)}×` : "❚❚ PAUSED · INTERACTIVE",
        W - 28,
        35
      );

      // 3. Hand-Calc Progressive Blackboard Strip (if hand_calc scene)
      if (st.currentScene.kind === "hand_calc") {
        const calcLines = st.lesson.examples.worked_numerical_hand_calc
          .split("\n")
          .filter((l) => l.trim().length > 0)
          .slice(0, 4);
        drawRoundedRect(ctx, 42, H - 182, W - 84, 96, 12);
        ctx.fillStyle = "rgba(18, 16, 14, 0.93)";
        ctx.fill();
        ctx.strokeStyle = palette.cobalt;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.fillStyle = palette.cobalt;
        ctx.font = "700 10px ui-monospace, monospace";
        ctx.fillText("WORKED NUMERICAL TRACE", 58, H - 166);
        ctx.fillStyle = palette.ink;
        ctx.font = "500 12px ui-monospace, monospace";
        calcLines.forEach((ln, idx) => {
          ctx.fillText(ln.slice(0, 96), 58, H - 146 + idx * 17);
        });
      }

      // 4. Bottom Kinetic Subtitle Bar inside Video Frame (also captured in .webm recording!)
      if (st.showCaptions && st.currentSubtitle) {
        drawRoundedRect(ctx, 42, H - 76, W - 84, 58, 12);
        ctx.fillStyle = "rgba(14, 12, 10, 0.88)";
        ctx.fill();
        ctx.strokeStyle = "rgba(244, 238, 228, 0.14)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.fillStyle = palette.ink;
        ctx.font = "500 15px ui-sans-serif, system-ui, sans-serif";
        const subLines = wrapTextLines(ctx, `“${st.currentSubtitle}”`, W - 130, 2);
        subLines.forEach((ln, li) => {
          ctx.fillText(ln, W / 2, H - 54 + li * 20);
        });
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [mlPoints]);

  // Estimate timeline clock
  const totalSentences = useMemo(
    () => scenes.reduce((acc, s) => acc + Math.max(1, s.narrationSentences.length), 0),
    [scenes]
  );
  const completedSentences = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < sceneIdx; i++) {
      sum += Math.max(1, scenes[i]?.narrationSentences.length || 1);
    }
    return sum + sentenceIdx;
  }, [scenes, sceneIdx, sentenceIdx]);

  const estTotalSec = Math.round((totalSentences * 6.5) / speechRate);
  const estElapsedSec = Math.round((completedSentences * 6.5) / speechRate);
  const fmtClock = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  return (
    <div className="space-y-3.5">
      {/* Main 16:9 Interactive Video Theater */}
      <div
        className="relative rounded-2xl overflow-hidden border shadow-lg"
        style={{
          backgroundColor: "#141210",
          borderColor: "var(--border-strong)",
        }}
      >
        {showPlotlyOverlay && currentScene.kind === "visual" ? (
          <div className="p-4 bg-[var(--bg-surface)]">
            <InteractivePlot spec={lesson.examples.interactive_visual_spec} />
          </div>
        ) : (
          <div className="relative aspect-video w-full">
            <canvas
              ref={canvasRef}
              onClick={onTogglePlay}
              className="w-full h-full block cursor-pointer"
              aria-label={`Interactive animated teaching video for ${lesson.concept_title}`}
            />

            {/* Floating KaTeX Equation Theatre Overlay during Derivation Scenes */}
            {currentScene.kind === "derivation" && currentScene.derivationStep && (
              <div
                className="absolute left-1/2 -translate-x-1/2 bottom-[16%] max-w-[90%] px-5 py-3 rounded-xl border backdrop-blur-md shadow-xl"
                style={{
                  backgroundColor: "rgba(20, 18, 16, 0.90)",
                  borderColor: "var(--accent-plum)",
                }}
              >
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-center mb-1 text-[#b482cc]">
                  Step {currentScene.derivationStep.step_number} · {currentScene.derivationStep.step_title}
                </div>
                <div className="text-[#f4eee4] text-sm sm:text-base overflow-x-auto">
                  <MathRenderer
                    latex={currentScene.derivationStep.latex_equation}
                    displayMode={true}
                  />
                </div>
              </div>
            )}

            {/* Center Play Button Overlay when paused */}
            {!isPlaying && (
              <button
                type="button"
                onClick={onTogglePlay}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full flex items-center justify-center shadow-xl border transition hover:scale-105"
                style={{
                  backgroundColor: "rgba(224, 122, 82, 0.92)",
                  borderColor: "rgba(255,255,255,0.35)",
                  color: "#ffffff",
                }}
                title="Play Guided Interactive Video (Space)"
              >
                <Play className="w-6 h-6 ml-0.5" />
              </button>
            )}
          </div>
        )}

        {/* Scrubbable Video Timeline & Quick Video Toolbar */}
        <div
          className="px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-2.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1.5"
              style={{ backgroundColor: "var(--accent-terracotta)" }}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? "Pause" : "Play Video"}
            </button>
            <span className="font-mono text-[11px] font-semibold" style={{ color: "var(--ink-secondary)" }}>
              {fmtClock(estElapsedSec)} / {fmtClock(estTotalSec)}
            </span>
          </div>

          {/* Chapter Scrubber Segments */}
          <div className="flex-1 min-w-[160px] flex items-center gap-1">
            {scenes.map((s, idx) => {
              const active = idx === sceneIdx;
              const done = idx < sceneIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectScene(idx)}
                  title={`${idx + 1}. ${s.title}`}
                  className="h-2.5 flex-1 rounded-full transition-all hover:opacity-100"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-terracotta)"
                      : done
                      ? "var(--accent-sage)"
                      : "var(--border-strong)",
                    opacity: active ? 1 : done ? 0.8 : 0.45,
                  }}
                />
              );
            })}
          </div>

          {/* Lens Switcher + Record .webm */}
          <div className="flex items-center gap-1.5">
            {currentScene.kind === "visual" && (
              <button
                type="button"
                onClick={() => setShowPlotlyOverlay((v) => !v)}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold"
                style={{
                  backgroundColor: showPlotlyOverlay ? "var(--accent-cobalt-soft)" : "var(--bg-surface-alt)",
                  borderColor: showPlotlyOverlay ? "var(--accent-cobalt)" : "var(--border-hairline)",
                  color: showPlotlyOverlay ? "var(--accent-cobalt)" : "var(--ink-secondary)",
                }}
              >
                {showPlotlyOverlay ? "Back to Video Canvas" : "Open Plotly Graph"}
              </button>
            )}

            <button
              type="button"
              onClick={startOrStopRecording}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1"
              style={{
                backgroundColor: isRecording ? "var(--accent-terracotta-soft)" : "var(--bg-surface-alt)",
                borderColor: isRecording ? "var(--accent-terracotta)" : "var(--border-hairline)",
                color: isRecording ? "var(--accent-terracotta)" : "var(--ink-secondary)",
              }}
              title="Record animated teaching video clip as .webm"
            >
              {isRecording ? (
                <>
                  <Square className="w-3 h-3 fill-current" /> Stop Rec
                </>
              ) : (
                <>
                  <Circle className="w-3 h-3 fill-current text-[var(--accent-terracotta)]" /> Record Clip
                </>
              )}
            </button>

            {recordedUrl && (
              <a
                href={recordedUrl}
                download={`${lesson.concept_title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-lesson.webm`}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white inline-flex items-center gap-1"
                style={{ backgroundColor: "var(--accent-sage)" }}
              >
                <Download className="w-3 h-3" /> Save .webm
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Live Parameter Lab Bar (Controls the Video Graphics in Real Time!) */}
      <div
        className="indie-card rounded-2xl p-4 space-y-3"
        style={{ backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" style={{ color: "var(--accent-terracotta)" }} />
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--ink-primary)" }}>
              Interactive Video Parameters
            </span>
            <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
              Drag any slider live while watching to test cause &amp; effect
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(DOMAIN_META) as VideoDomain[]).map((dKey) => (
              <button
                key={dKey}
                type="button"
                onClick={() => setDomain(dKey)}
                className="px-2 py-1 rounded-md text-[10px] font-semibold border transition"
                style={{
                  backgroundColor: domain === dKey ? "var(--accent-cobalt-soft)" : "var(--bg-surface-alt)",
                  borderColor: domain === dKey ? "var(--accent-cobalt)" : "var(--border-hairline)",
                  color: domain === dKey ? "var(--accent-cobalt)" : "var(--ink-muted)",
                }}
              >
                {DOMAIN_META[dKey].label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAutoDemo((v) => !v)}
              className="px-2 py-1 rounded-md text-[10px] font-semibold border inline-flex items-center gap-1"
              style={{
                backgroundColor: autoDemo ? "var(--accent-sage-soft)" : "var(--bg-surface-alt)",
                borderColor: autoDemo ? "var(--accent-sage)" : "var(--border-hairline)",
                color: autoDemo ? "var(--accent-sage)" : "var(--ink-muted)",
              }}
              title="Automatically sweep parameters smoothly while video plays"
            >
              <Wand2 className="w-3 h-3" />
              Auto-Animate: {autoDemo ? "On" : "Off"}
            </button>

            <button
              type="button"
              onClick={() => {
                setP1(meta.p1.defaultVal);
                setP2(meta.p2.defaultVal);
                setP3(meta.p3.defaultVal);
                setAutoDemo(true);
              }}
              className="p-1.5 rounded-md border"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
                color: "var(--ink-muted)",
              }}
              title="Reset visual parameters"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { cfg: meta.p1, val: p1, set: setP1, accent: "var(--accent-terracotta)" },
            { cfg: meta.p2, val: p2, set: setP2, accent: "var(--accent-cobalt)" },
            { cfg: meta.p3, val: p3, set: setP3, accent: "var(--accent-sage)" },
          ].map(({ cfg, val, set, accent }) => (
            <div
              key={cfg.name}
              className="px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: "var(--bg-surface-alt)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
                <span style={{ color: "var(--ink-secondary)" }}>{cfg.name}</span>
                <span className="font-mono font-bold" style={{ color: accent }}>
                  {Number.isInteger(cfg.step) ? val : val.toFixed(2)}
                  {cfg.unit || ""}
                </span>
              </div>
              <input
                type="range"
                min={cfg.min}
                max={cfg.max}
                step={cfg.step}
                value={val}
                onChange={(e) => {
                  setAutoDemo(false);
                  set(Number(e.target.value));
                }}
                className="w-full h-1.5 rounded-lg cursor-pointer"
                style={{ accentColor: accent }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Concise Visual Key Takeaway Strip */}
      <div
        className="rounded-xl px-4 py-3 border flex items-start gap-2.5 text-xs leading-relaxed"
        style={{
          backgroundColor: "var(--bg-surface-alt)",
          borderColor: "var(--border-hairline)",
          color: "var(--ink-secondary)",
        }}
      >
        <Film className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "var(--accent-plum)" }} />
        <div>
          <strong style={{ color: "var(--ink-primary)" }}>
            <Sparkles className="w-3 h-3 inline mr-1" style={{ color: "var(--accent-terracotta)" }} />
            {currentScene.title}:
          </strong>{" "}
          {currentScene.kind === "derivation" && currentScene.derivationStep
            ? currentScene.derivationStep.geometric_meaning
            : currentScene.kind === "intuition"
            ? lesson.tagline
            : currentScene.kind === "analogy"
            ? lesson.examples.real_world_analogy.slice(0, 240)
            : currentScene.kind === "edge_cases"
            ? lesson.examples.edge_cases_and_counterexamples.slice(0, 240)
            : currentScene.kind === "domain"
            ? lesson.examples.domain_linked_example.slice(0, 240)
            : lesson.examples.interactive_visual_spec.caption || lesson.tagline}
        </div>
      </div>
    </div>
  );
}

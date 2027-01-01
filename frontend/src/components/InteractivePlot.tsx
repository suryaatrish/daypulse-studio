"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, RefreshCw, Sliders } from "lucide-react";
import { apiFetch } from "@/lib/api";

export interface SliderSpec {
  key: string;
  label: string;
  min_val: number;
  max_val: number;
  step: number;
  default_val: number;
}

export interface VisualSpec {
  title: string;
  caption: string;
  plot_family: string;
  sliders: SliderSpec[];
  matplotlib_script: string;
}

interface InteractivePlotProps {
  spec: VisualSpec;
}

function buildTracesForFamily(
  family: string,
  params: Record<string, number>
): { traces: Record<string, unknown>[]; layout: Record<string, unknown> } {
  const baseAxis = { gridcolor: "#1e293b", zerolinecolor: "#334155" };
  const baseLayout: Record<string, unknown> = {
    paper_bgcolor: "rgba(15,23,42,0)",
    plot_bgcolor: "rgba(15,23,42,0.55)",
    font: { color: "#e2e8f0", size: 12 },
    margin: { t: 36, r: 20, b: 44, l: 50 },
    height: 340,
    legend: { orientation: "h", y: 1.12 },
    xaxis: baseAxis,
    yaxis: baseAxis,
  };

  if (family === "isolation_anomaly") {
    const tau = params.contamination ?? 0.6;
    const sigma = params.spread ?? 0.75;
    const psi = params.subsample ?? 256;
    const xs: number[] = [];
    const scores: number[] = [];
    const threshLine: number[] = [];
    const cPsi = 2 * (Math.log(Math.max(2, psi - 1)) + 0.5772) - (2 * (psi - 1)) / psi;
    for (let i = 0; i <= 120; i++) {
      const r = -4.5 + (9.0 * i) / 120;
      xs.push(Number(r.toFixed(2)));
      const expectedDepth = Math.max(1.0, cPsi * Math.exp(-0.5 * Math.pow(r / sigma, 2)));
      const s = Math.pow(2, -expectedDepth / cPsi);
      scores.push(Number(s.toFixed(4)));
      threshLine.push(tau);
    }
    return {
      traces: [
        {
          x: xs,
          y: scores,
          type: "scatter",
          mode: "lines",
          name: "iForest Score s(x, psi)",
          line: { color: "#38bdf8", width: 3 },
        },
        {
          x: xs,
          y: threshLine,
          type: "scatter",
          mode: "lines",
          name: `Alert Threshold tau = ${tau.toFixed(2)}`,
          line: { color: "#f43f5e", width: 2, dash: "dash" },
        },
      ],
      layout: {
        ...baseLayout,
        xaxis: { ...baseAxis, title: "Radial Feature Distance from Manifold Center" },
        yaxis: { ...baseAxis, title: "Anomaly Score s(x)", range: [0.3, 1.02] },
      },
    };
  }

  if (family === "bloch_sphere_qubit") {
    const theta = params.theta ?? 1.05;
    const phi = params.phi ?? 0.78;
    const alpha = params.ry_angle ?? 0.52;
    const steps: number[] = [];
    const ex: number[] = [];
    const ey: number[] = [];
    const ez: number[] = [];
    for (let i = 0; i <= 100; i++) {
      const t = (2 * Math.PI * i) / 100;
      steps.push(Number(t.toFixed(2)));
      const effTheta = theta + alpha * Math.sin(t);
      const effPhi = phi + t;
      ex.push(Math.sin(effTheta) * Math.cos(effPhi));
      ey.push(Math.sin(effTheta) * Math.sin(effPhi));
      ez.push(Math.cos(effTheta));
    }
    return {
      traces: [
        { x: steps, y: ex, type: "scatter", mode: "lines", name: "<X> = sin(theta)cos(phi)", line: { color: "#60a5fa", width: 2.5 } },
        { x: steps, y: ey, type: "scatter", mode: "lines", name: "<Y> = sin(theta)sin(phi)", line: { color: "#34d399", width: 2.5 } },
        { x: steps, y: ez, type: "scatter", mode: "lines", name: "<Z> = cos(theta)", line: { color: "#f472b6", width: 2.5 } },
      ],
      layout: {
        ...baseLayout,
        xaxis: { ...baseAxis, title: "Unitary Drive Phase (rad)" },
        yaxis: { ...baseAxis, title: "Pauli Expectation", range: [-1.1, 1.1] },
      },
    };
  }

  if (family === "hypothesis_pvalue") {
    const zObs = params.effect_z ?? 2.15;
    const alpha = params.alpha ?? 0.05;
    const xs: number[] = [];
    const pdf: number[] = [];
    const tailX: number[] = [];
    const tailY: number[] = [];
    // Approximate two-sided z critical from alpha
    const zCrit = Math.sqrt(-2 * Math.log(alpha / 2)) * 0.92 + 0.22;
    for (let i = 0; i <= 140; i++) {
      const z = -4.0 + (8.0 * i) / 140;
      const d = (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * z * z);
      xs.push(z);
      pdf.push(d);
      if (Math.abs(z) >= zCrit) {
        tailX.push(z);
        tailY.push(d);
      } else {
        tailX.push(z);
        tailY.push(0);
      }
    }
    return {
      traces: [
        { x: xs, y: pdf, type: "scatter", mode: "lines", name: "Null N(0,1) Density", line: { color: "#818cf8", width: 2.5 } },
        { x: tailX, y: tailY, type: "scatter", mode: "lines", fill: "tozeroy", name: `Rejection Region (alpha=${alpha})`, line: { color: "#fb7185", width: 1 } },
        { x: [zObs, zObs], y: [0, 0.42], type: "scatter", mode: "lines", name: `Observed z = ${zObs}`, line: { color: "#fbbf24", width: 3, dash: "dot" } },
      ],
      layout: {
        ...baseLayout,
        xaxis: { ...baseAxis, title: "Standardized Test Statistic Z" },
        yaxis: { ...baseAxis, title: "Probability Density" },
      },
    };
  }

  if (family === "fourier_wave_packet") {
    const gamma = params.gamma ?? 0.35;
    const J = params.coupling ?? 0.9;
    const lam = Math.pow(10, params.ridge ?? -2.0);
    const lags: number[] = [];
    const memKernel: number[] = [];
    const snrCurve: number[] = [];
    for (let k = 0; k <= 30; k++) {
      lags.push(k);
      const decay = Math.pow(1 - gamma, k) * Math.cos(J * k * 0.45);
      memKernel.push(decay);
      snrCurve.push(Math.pow(1 - gamma, k) / (1 + 8 * lam));
    }
    return {
      traces: [
        { x: lags, y: memKernel, type: "scatter", mode: "lines+markers", name: "CPTP Fading Memory Kernel", line: { color: "#34d399", width: 2.5 } },
        { x: lags, y: snrCurve, type: "scatter", mode: "lines", name: "Ridge-Damped Envelope", line: { color: "#fbbf24", width: 2, dash: "dash" } },
      ],
      layout: {
        ...baseLayout,
        xaxis: { ...baseAxis, title: "Temporal Lag tau (steps)" },
        yaxis: { ...baseAxis, title: "Reservoir Memory Amplitude" },
      },
    };
  }

  if (family === "gradient_descent_quadratic") {
    const nScale = params.n_scale ?? 15;
    const c = params.cache_factor ?? 1.0;
    const k = params.window_k ?? 8;
    const ns: number[] = [];
    const quadCost: number[] = [];
    const linCost: number[] = [];
    for (let s = 1; s <= Math.max(5, nScale); s += Math.max(1, Math.floor(nScale / 20))) {
      ns.push(s);
      quadCost.push(0.5 * s * k * c);
      linCost.push(1.8 * s * c);
    }
    return {
      traces: [
        { x: ns, y: quadCost, type: "scatter", mode: "lines+markers", name: "Naive Recompute O(N*k)", line: { color: "#f87171", width: 2.5 } },
        { x: ns, y: linCost, type: "scatter", mode: "lines+markers", name: "Invariant / Sliding O(N)", line: { color: "#34d399", width: 2.5 } },
      ],
      layout: {
        ...baseLayout,
        xaxis: { ...baseAxis, title: "Input Size (x10^3 elements)" },
        yaxis: { ...baseAxis, title: "Relative Operations (x10^3)" },
      },
    };
  }

  // Default: logistic_boundary / svm_rbf_kernel
  const w = params.lr ?? 1.5;
  const b = params.bias ?? -0.2;
  const reg = params.reg ?? 0.15;
  const xs: number[] = [];
  const sig: number[] = [];
  const regSig: number[] = [];
  const effW = w / (1 + reg);
  for (let i = 0; i <= 100; i++) {
    const x = -5 + (10 * i) / 100;
    xs.push(x);
    sig.push(1 / (1 + Math.exp(-(w * x + b))));
    regSig.push(1 / (1 + Math.exp(-(effW * x + b))));
  }
  return {
    traces: [
      { x: xs, y: sig, type: "scatter", mode: "lines", name: `Unregularized sigma(wx+b)`, line: { color: "#60a5fa", width: 2.5 } },
      { x: xs, y: regSig, type: "scatter", mode: "lines", name: `L2-Shrinkage (lambda=${reg.toFixed(2)})`, line: { color: "#a78bfa", width: 2.5, dash: "dash" } },
    ],
    layout: {
      ...baseLayout,
      xaxis: { ...baseAxis, title: "Linear Projection z / Feature x" },
      yaxis: { ...baseAxis, title: "Posterior P(y=1 | x)", range: [-0.05, 1.05] },
    },
  };
}

export default function InteractivePlot({ spec }: InteractivePlotProps) {
  const initialValues = useMemo(() => {
    const map: Record<string, number> = {};
    (spec.sliders || []).forEach((s) => {
      map[s.key] = s.default_val;
    });
    return map;
  }, [spec]);

  const [sliderVals, setSliderVals] = useState<Record<string, number>>(initialValues);
  const plotDivRef = useRef<HTMLDivElement | null>(null);

  const [mplImageB64, setMplImageB64] = useState<string | null>(null);
  const [mplStdout, setMplStdout] = useState<string>("");
  const [mplLoading, setMplLoading] = useState<boolean>(false);
  const [mplErr, setMplErr] = useState<string>("");

  useEffect(() => {
    setSliderVals(initialValues);
    setMplImageB64(null);
    setMplStdout("");
    setMplErr("");
  }, [initialValues]);

  useEffect(() => {
    let active = true;
    async function draw() {
      if (!plotDivRef.current) return;
      const Plotly = (await import("plotly.js-dist-min")).default;
      if (!active || !plotDivRef.current) return;
      const { traces, layout } = buildTracesForFamily(spec.plot_family, sliderVals);
      await Plotly.react(plotDivRef.current, traces, layout, {
        responsive: true,
        displaylogo: false,
      });
    }
    draw();
    return () => {
      active = false;
    };
  }, [spec.plot_family, sliderVals]);

  const runMatplotlibLab = async () => {
    setMplLoading(true);
    setMplErr("");
    try {
      const res = await apiFetch<{
        plot_base64: string | null;
        stdout: string;
        stderr: string;
      }>("/api/arena/run?submit_grade=false", {
        method: "POST",
        body: JSON.stringify({
          language: "python",
          code: spec.matplotlib_script,
        }),
      });
      setMplImageB64(res.plot_base64);
      setMplStdout(res.stdout || "");
      if (res.stderr) setMplErr(res.stderr);
    } catch (e) {
      setMplErr(e instanceof Error ? e.message : "Sandbox execution failed");
    } finally {
      setMplLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              {spec.title}
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">{spec.caption}</p>
          </div>
          <button
            type="button"
            onClick={() => setSliderVals(initialValues)}
            className="text-xs px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" /> Reset Sliders
          </button>
        </div>

        {spec.sliders?.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4 p-3 rounded-lg bg-slate-950/70 border border-slate-800/80">
            {spec.sliders.map((s) => {
              const val = sliderVals[s.key] ?? s.default_val;
              return (
                <label key={s.key} className="block">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300 font-medium">{s.label}</span>
                    <span className="font-mono text-indigo-300">{val}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min_val}
                    max={s.max_val}
                    step={s.step}
                    value={val}
                    onChange={(e) =>
                      setSliderVals((prev) => ({
                        ...prev,
                        [s.key]: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-500 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
        )}

        <div ref={plotDivRef} className="w-full min-h-[340px]" />
      </div>

      {/* Headless Matplotlib Python Runner Card */}
      <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-100">
              Live Python + Matplotlib Verification Figure
            </h4>
            <p className="text-xs text-slate-400">
              Executes the lesson&apos;s NumPy/Matplotlib simulation inside the isolated Python subprocess sandbox.
            </p>
          </div>
          <button
            type="button"
            onClick={runMatplotlibLab}
            disabled={mplLoading}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            {mplLoading ? "Rendering in Sandbox..." : "Render Matplotlib Figure"}
          </button>
        </div>

        {mplErr && (
          <pre className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-200 overflow-x-auto mb-3">
            {mplErr}
          </pre>
        )}
        {mplStdout && (
          <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-emerald-300 font-mono overflow-x-auto mb-3">
            {mplStdout}
          </pre>
        )}
        {mplImageB64 && (
          <div className="flex justify-center p-3 bg-white rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`data:image/png;base64,${mplImageB64}`}
              alt="Matplotlib Sandbox Render"
              className="max-h-[380px] w-auto rounded"
            />
          </div>
        )}
      </div>
    </div>
  );
}

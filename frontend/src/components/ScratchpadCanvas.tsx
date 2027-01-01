"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Eraser, PenTool, RotateCcw, Trash2 } from "lucide-react";

interface ScratchpadCanvasProps {
  title?: string;
}

const INK_COLORS = [
  { label: "Charcoal", value: "#1c1917" },
  { label: "Terracotta", value: "#c2410c" },
  { label: "Cobalt", value: "#1d4ed8" },
  { label: "Sage", value: "#2d6a4f" },
];

export default function ScratchpadCanvas({ title = "Scratchpad Whiteboard" }: ScratchpadCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [color, setColor] = useState("#c2410c");
  const [lineWidth, setLineWidth] = useState(2.5);
  const [eraser, setEraser] = useState(false);
  const historyRef = useRef<ImageData[]>([]);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#faf7f2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle notebook dot grid
    ctx.fillStyle = "rgba(28, 25, 23, 0.12)";
    for (let x = 20; x < canvas.width; x += 24) {
      for (let y = 20; y < canvas.height; y += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
    historyRef.current = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  };

  useEffect(() => {
    initCanvas();
  }, []);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = eraser ? "#faf7f2" : color;
    ctx.lineWidth = eraser ? 18 : lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    setDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawing) return;
    setDrawing(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.closePath();
    historyRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    if (historyRef.current.length > 25) {
      historyRef.current.shift();
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.length <= 1) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    historyRef.current.pop();
    const prev = historyRef.current[historyRef.current.length - 1];
    if (prev) ctx.putImageData(prev, 0, 0);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `firstprinciples-sketch-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  return (
    <div
      className="indie-card rounded-2xl p-3.5 flex flex-col gap-2.5 h-full"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-strong)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5" style={{ color: "var(--accent-terracotta)" }} />
          {title}
        </div>
        <div className="flex items-center gap-1.5">
          {INK_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={c.label}
              onClick={() => {
                setEraser(false);
                setColor(c.value);
              }}
              className="w-4 h-4 rounded-full border transition"
              style={{
                backgroundColor: c.value,
                borderColor: !eraser && color === c.value ? "#000000" : "transparent",
                transform: !eraser && color === c.value ? "scale(1.18)" : "scale(1)",
              }}
            />
          ))}

          <select
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            aria-label="Pen size"
            className="text-[11px] rounded px-1 py-0.5 border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <option value={2}>Fine</option>
            <option value={3.5}>Med</option>
            <option value={6}>Bold</option>
          </select>

          <button
            type="button"
            onClick={() => setEraser((v) => !v)}
            title="Eraser"
            className="p-1.5 rounded border text-xs"
            style={{
              backgroundColor: eraser ? "var(--accent-ochre-soft)" : "var(--bg-surface-alt)",
              borderColor: eraser ? "var(--accent-ochre)" : "var(--border-hairline)",
            }}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleUndo}
            title="Undo stroke"
            className="p-1.5 rounded border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={initCanvas}
            title="Clear canvas"
            className="p-1.5 rounded border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Save sketch as PNG"
            className="p-1.5 rounded border"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={640}
        height={460}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full flex-1 min-h-[280px] rounded-xl border cursor-crosshair touch-none"
        style={{ borderColor: "var(--border-hairline)" }}
      />
      <div className="text-[10px]" style={{ color: "var(--ink-muted)" }}>
        Sketch vectors, matrices, Bloch spheres, or recursion trees while listening.
      </div>
    </div>
  );
}

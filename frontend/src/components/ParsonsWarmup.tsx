"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Puzzle, RotateCcw, Sparkles } from "lucide-react";

interface ParsonsWarmupProps {
  sourceCode: string;
  language: "python" | "sql";
  title?: string;
  onComplete?: () => void;
}

interface LineBlock {
  id: number;
  text: string;
}

/** Deterministic-feeling shuffle that guarantees the puzzle isn't already solved */
function shuffleBlocks(blocks: LineBlock[]): LineBlock[] {
  const arr = [...blocks];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const same = arr.every((b, idx) => b.id === blocks[idx].id);
  if (same && arr.length > 1) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export default function ParsonsWarmup({
  sourceCode,
  language,
  title = "60-Second Logic Warm-Up (Parsons Puzzle)",
  onComplete,
}: ParsonsWarmupProps) {
  const targetBlocks = useMemo<LineBlock[]>(() => {
    const rawLines = sourceCode
      .split("\n")
      .map((l) => l.replace(/\r/g, ""))
      .filter((l) => {
        const t = l.trim();
        if (!t) return false;
        if (language === "python" && t.startsWith("#")) return false;
        if (language === "sql" && t.startsWith("--")) return false;
        return true;
      });
    // Cap at 8 core logical lines so it stays a crisp 60-second warm-up
    const picked = rawLines.slice(0, 8);
    return picked.map((text, idx) => ({ id: idx, text }));
  }, [sourceCode, language]);

  const [blocks, setBlocks] = useState<LineBlock[]>([]);
  const [checked, setChecked] = useState<boolean>(false);
  const [solved, setSolved] = useState<boolean>(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    if (targetBlocks.length >= 2) {
      setBlocks(shuffleBlocks(targetBlocks));
      setChecked(false);
      setSolved(false);
    }
  }, [targetBlocks]);

  if (targetBlocks.length < 3) {
    return null;
  }

  const moveBlock = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setChecked(false);
  };

  const checkOrder = () => {
    setChecked(true);
    const ok = blocks.every((b, idx) => b.id === targetBlocks[idx].id);
    setSolved(ok);
    if (ok && onComplete) {
      onComplete();
    }
  };

  return (
    <div
      className="indie-card rounded-xl p-4 space-y-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: solved ? "var(--accent-sage)" : "var(--border-strong)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Puzzle className="w-4 h-4" style={{ color: "var(--accent-cobalt)" }} />
          <div>
            <div className="text-xs font-bold">{title}</div>
            <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
              Drag or use arrows to put these {targetBlocks.length} {language.toUpperCase()} lines into the right execution order before coding from scratch.
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBlocks(shuffleBlocks(targetBlocks));
              setChecked(false);
              setSolved(false);
            }}
            className="px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1"
            style={{
              backgroundColor: "var(--bg-surface-alt)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <RotateCcw className="w-3 h-3" /> Shuffle
          </button>

          <button
            type="button"
            onClick={checkOrder}
            className="px-3 py-1 rounded-lg text-xs font-bold text-white flex items-center gap-1"
            style={{ backgroundColor: "var(--accent-cobalt)" }}
          >
            <Sparkles className="w-3 h-3" /> Check Order
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {blocks.map((block, idx) => {
          const isCorrectSlot = checked && block.id === targetBlocks[idx].id;
          const isWrongSlot = checked && block.id !== targetBlocks[idx].id;
          return (
            <div
              key={block.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null && dragIdx !== idx) {
                  moveBlock(dragIdx, idx);
                }
                setDragIdx(null);
              }}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border font-mono text-xs cursor-grab active:cursor-grabbing transition"
              style={{
                backgroundColor: isCorrectSlot
                  ? "var(--accent-sage-soft)"
                  : isWrongSlot
                  ? "var(--accent-terracotta-soft)"
                  : "var(--bg-surface-alt)",
                borderColor: isCorrectSlot
                  ? "var(--accent-sage)"
                  : isWrongSlot
                  ? "var(--accent-terracotta)"
                  : "var(--border-hairline)",
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="text-[10px] font-bold w-4 text-center shrink-0"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {idx + 1}
                </span>
                <pre className="whitespace-pre-wrap break-all m-0">{block.text}</pre>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => moveBlock(idx, idx - 1)}
                  disabled={idx === 0}
                  className="p-1 rounded border disabled:opacity-30"
                  style={{ borderColor: "var(--border-hairline)" }}
                  aria-label="Move line up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => moveBlock(idx, idx + 1)}
                  disabled={idx === blocks.length - 1}
                  className="p-1 rounded border disabled:opacity-30"
                  style={{ borderColor: "var(--border-hairline)" }}
                  aria-label="Move line down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {solved && (
        <div
          className="p-2.5 rounded-lg text-xs font-bold flex items-center gap-2"
          style={{
            backgroundColor: "var(--accent-sage-soft)",
            color: "var(--accent-sage)",
          }}
        >
          <CheckCircle2 className="w-4 h-4" />
          Exact execution order locked in! Now code it from memory in the blank editor below.
        </div>
      )}
    </div>
  );
}

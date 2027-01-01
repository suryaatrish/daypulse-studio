"use client";

import React, { useMemo } from "react";
import katex from "katex";

interface MathRendererProps {
  latex?: string;
  text?: string;
  displayMode?: boolean;
  className?: string;
}

function renderLatexSafe(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: "ignore",
    });
  } catch {
    return expr;
  }
}

/**
 * Renders either a pure LaTeX equation (`latex` prop) or mixed markdown/prose
 * containing `$$...$$` display math and `$...$` inline math (`text` prop).
 */
export default function MathRenderer({
  latex,
  text,
  displayMode = true,
  className = "",
}: MathRendererProps) {
  const renderedHtml = useMemo(() => {
    if (typeof latex === "string") {
      return renderLatexSafe(latex, displayMode);
    }
    if (!text) return "";

    // Split mixed text on $$...$$ and $...$ tokens
    const escaped = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    const withBlocks = escaped.replace(/\$\$([\s\S]+?)\$\$/g, (_m, inner) => {
      const raw = inner.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      return renderLatexSafe(raw, true);
    });

    const withInline = withBlocks.replace(/\$([^$\n]+?)\$/g, (_m, inner) => {
      const raw = inner.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      return renderLatexSafe(raw, false);
    });

    return withInline
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-800 text-indigo-300 font-mono text-xs">$1</code>')
      .replace(/\n/g, "<br/>");
  }, [latex, text, displayMode]);

  if (typeof latex === "string") {
    return (
      <div
        className={className}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <div
      className={`leading-relaxed ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}

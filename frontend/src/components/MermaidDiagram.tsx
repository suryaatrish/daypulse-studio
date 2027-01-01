"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import mermaid from "mermaid";

interface MermaidDiagramProps {
  chart: string;
  onNodeClick?: (conceptId: number) => void;
  className?: string;
}

let mermaidInitialized = false;

export default function MermaidDiagram({
  chart,
  onNodeClick,
  className = "",
}: MermaidDiagramProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [svgContent, setSvgContent] = useState<string>("");
  const [renderErr, setRenderErr] = useState<string | null>(null);

  useEffect(() => {
    if (!mermaidInitialized) {
      mermaid.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "loose",
        flowchart: { curve: "basis", htmlLabels: true },
      });
      mermaidInitialized = true;
    }

    let cancelled = false;
    async function renderGraph() {
      if (!chart?.trim()) return;
      try {
        setRenderErr(null);
        const uniqueId = `mmd_${reactId}_${Date.now()}`;
        const { svg } = await mermaid.render(uniqueId, chart);
        if (!cancelled) {
          setSvgContent(svg);
        }
      } catch (err) {
        if (!cancelled) {
          setRenderErr(err instanceof Error ? err.message : "Diagram render error");
        }
      }
    }
    renderGraph();
    return () => {
      cancelled = true;
    };
  }, [chart, reactId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onNodeClick || !svgContent) return;

    const nodes = el.querySelectorAll(".node");
    const handlers: Array<{ node: Element; fn: () => void }> = [];

    nodes.forEach((nodeEl) => {
      const idAttr = nodeEl.getAttribute("id") || "";
      // Mermaid node IDs look like "flowchart-N22-0"
      const match = idAttr.match(/N(\d+)/);
      if (match) {
        const cid = parseInt(match[1], 10);
        (nodeEl as HTMLElement).style.cursor = "pointer";
        const fn = () => onNodeClick(cid);
        nodeEl.addEventListener("click", fn);
        handlers.push({ node: nodeEl, fn });
      }
    });

    return () => {
      handlers.forEach(({ node, fn }) => node.removeEventListener("click", fn));
    };
  }, [svgContent, onNodeClick]);

  if (renderErr) {
    return (
      <pre className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-amber-300 overflow-x-auto">
        {chart}
      </pre>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-x-auto rounded-xl bg-slate-900/70 border border-slate-800 p-4 ${className}`}
      dangerouslySetInnerHTML={{ __html: svgContent }}
    />
  );
}

"use client";

import { useEffect, useState } from "react";
import type React from "react";

interface ViewportPinState {
  scale: number;
  bottomBarStyle: React.CSSProperties;
  fabStyle: React.CSSProperties;
}

/**
 * Keeps mobile fixed bottom navigation & floating action buttons at 1:1 physical
 * screen size and pinned to the true visible viewport even when the user pinch-zooms
 * into equations, charts, or diagrams on mobile browsers / WebViews.
 */
export function useVisualViewportFix(): ViewportPinState {
  const [state, setState] = useState<ViewportPinState>({
    scale: 1,
    bottomBarStyle: {},
    fabStyle: {},
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;

    let rafId = 0;
    const update = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const scale = vv.scale || 1;
        if (Math.abs(scale - 1) < 0.02) {
          setState({ scale: 1, bottomBarStyle: {}, fabStyle: {} });
          return;
        }

        const inv = 1 / scale;
        const layoutH = document.documentElement.clientHeight || window.innerHeight;
        // Distance from layout viewport bottom to visual viewport bottom
        const bottomOffset = Math.max(0, layoutH - (vv.offsetTop + vv.height));

        setState({
          scale,
          bottomBarStyle: {
            transform: `scale(${inv})`,
            transformOrigin: "bottom left",
            width: `${vv.width * scale}px`,
            left: `${vv.offsetLeft}px`,
            right: "auto",
            bottom: `${bottomOffset}px`,
          },
          fabStyle: {
            transform: `scale(${inv})`,
            transformOrigin: "bottom right",
            left: `${vv.offsetLeft + vv.width - 64}px`,
            right: "auto",
            bottom: `${bottomOffset + 72 * inv}px`,
          },
        });
      });
    };

    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("orientationchange", update);
    update();

    return () => {
      cancelAnimationFrame(rafId);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return state;
}

import { useEffect } from "react";

/** Exposes the visible screen area as CSS vars so the chat stays above phone keyboards and below browser bars:
 * --vvh (visible height), --vvt (top offset) and --kb (space the keyboard covers at the bottom). */
export function useVisualViewportVars() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty("--vvh", `${vv.height}px`);
      root.style.setProperty("--vvt", `${vv.offsetTop}px`);
      const bar = document.querySelector('aside[aria-label="Veterans Crisis Line"]');
      root.style.setProperty("--safety-h", `${bar?.getBoundingClientRect().height ?? 0}px`);
      root.style.setProperty("--kb", `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
      vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update);
      ["--vvh", "--vvt", "--kb", "--safety-h"].forEach((k) => root.style.removeProperty(k));
    };
  }, []);
}

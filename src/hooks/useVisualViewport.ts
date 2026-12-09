import { useEffect } from "react";

/** Phones whose visible area is short (keyboard open, browser bars showing) get a compact layout. */
export function isCompactViewport(visibleHeight: number, width: number): boolean {
  return width < 1024 && visibleHeight < 420;
}

/** Exposes the visible screen area as CSS vars so the chat stays above phone keyboards and below browser bars:
 * --vvh (visible height), --vvt (top offset) and --kb (space the keyboard covers at the bottom). */
export function useVisualViewportVars() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let frame = 0;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(apply); };
    const apply = () => {
      root.style.setProperty("--vvh", `${vv.height}px`);
      root.style.setProperty("--vvt", `${vv.offsetTop}px`);
      const bar = document.querySelector('aside[aria-label="Veterans Crisis Line"]');
      root.style.setProperty("--safety-h", `${bar?.getBoundingClientRect().height ?? 0}px`);
      // Only a real on-screen keyboard (something editable focused, big gap) lifts the chat. Browser toolbars
      // sliding in and out while scrolling also change the gap briefly, which showed as a gap under the message bar.
      const covered = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const a = document.activeElement as HTMLElement | null;
      const typing = !!a && (a.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !(a as HTMLInputElement).readOnly));
      root.style.setProperty("--kb", `${typing && covered > 120 ? covered : 0}px`);
      root.toggleAttribute("data-compact", isCompactViewport(vv.height, window.innerWidth));
      window.dispatchEvent(new Event("vv-change"));
    };
    apply();
    // The crisis bar can change height after load (fonts, wrapping, compact mode); re-measure so the tab strip stays flush.
    const barEl = document.querySelector('aside[aria-label="Veterans Crisis Line"]');
    const ro = barEl && "ResizeObserver" in window ? new ResizeObserver(update) : null;
    if (barEl) ro?.observe(barEl);
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("focusin", update);
    window.addEventListener("focusout", update);
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("focusin", update);
      window.removeEventListener("focusout", update);
      root.removeAttribute("data-compact");
      vv.removeEventListener("resize", update); vv.removeEventListener("scroll", update);
      ["--vvh", "--vvt", "--kb", "--safety-h"].forEach((k) => root.style.removeProperty(k));
    };
  }, []);
}

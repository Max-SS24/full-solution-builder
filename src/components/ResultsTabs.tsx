import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

export type TabDef<T extends string> = { id: T; label: string; panel: ReactNode };

/** Accessible tabs (arrow keys, Home/End). Inactive panels stay mounted but hidden. */
export function ResultsTabs<T extends string>({ tabs, active, onChange, label, panelsOnly = false }: {
  tabs: TabDef<T>[]; active: T; onChange: (id: T) => void; label: string; panelsOnly?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    const t = tabs[next];
    if (!t) return;
    onChange(t.id);
    refs.current[next]?.focus();
  };
  if (panelsOnly) {
    // The section rail beside the chat picks the section; only the active one is shown here.
    const t = tabs.find((x) => x.id === active);
    return t ? <section aria-label={t.label}>{t.panel}</section> : null;
  }
  return (
    <div>
      <div role="tablist" aria-label={label} className="grid grid-cols-3 gap-1 rounded-[18px] border-[3px] border-ink bg-paper p-1 shadow-hard">
        {tabs.map((t, i) => (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`tab-${t.id}`} aria-controls={`panel-${t.id}`}
            aria-selected={active === t.id} tabIndex={active === t.id ? 0 : -1} onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}
            className={`min-h-11 min-w-0 rounded-[12px] px-2 py-2 text-xs font-bold leading-tight sm:text-sm ${active === t.id ? "bg-ink text-paper" : "text-ink hover:bg-soft"} focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-sky`}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={active !== t.id} tabIndex={0} className="mt-5 focus-visible:outline-hidden">
          {t.panel}
        </div>
      ))}
    </div>
  );
}

/** Section picker beside the chat (left column on wide screens, a sticky strip on phones). */
export function SectionRail<T extends string>({ tabs, active, onChange, onExplain, busy, viewing }: {
  tabs: { id: T; label: string }[]; active: T; onChange: (id: T) => void; onExplain: () => void; busy: boolean; viewing: string;
}) {
  const navRef = useRef<HTMLElement>(null);
  // Phones: once the chat's message bar scrolls up to the pinned tabs, push the tabs up with it instead of overlapping.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let frame = 0;
    const apply = () => {
      nav.style.transform = "";
      if (window.innerWidth >= 1024) return;
      const bar = document.querySelector("[data-chat-bar]");
      if (!bar) return;
      const overlap = nav.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      if (overlap > 0) nav.style.transform = `translateY(${-overlap}px)`;
    };
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(apply); };
    apply();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("vv-change", update);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", update); window.removeEventListener("resize", update); window.removeEventListener("vv-change", update); };
  }, []);
  return (
    <nav ref={navRef} aria-label="Results sections" className="sticky z-[35] -mx-4 compact:hidden lg:compact:block border-y-[3px] border-ink bg-cream px-4 pt-1 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-[22px] lg:border-[3px] lg:bg-paper lg:p-3 lg:shadow-hard" style={{ top: "calc(var(--safety-h, 0px) - 4px)" }}>
      <p className="sr-only lg:not-sr-only lg:mb-2 lg:block lg:text-xs lg:font-bold lg:uppercase lg:tracking-wide lg:text-ink/60">Show in chat</p>
      <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
        {tabs.map((t) => (
          <li key={t.id} className="shrink-0">
            <button type="button" aria-current={active === t.id ? "true" : undefined} onClick={() => onChange(t.id)}
              className={`min-h-11 w-full whitespace-nowrap rounded-full border-2 border-ink px-3 py-2 text-left text-xs font-bold sm:text-sm lg:whitespace-normal lg:rounded-[14px] ${active === t.id ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-soft"} focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-sky`}>
              {t.label}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 hidden border-t-2 border-ink/20 pt-3 lg:block">
        <p className="text-xs font-semibold" aria-live="polite">Viewing: {viewing}</p>
        <button type="button" disabled={busy} onClick={onExplain}
          className="mt-2 min-h-11 w-full rounded-full border-2 border-ink bg-sun px-3 py-2 text-sm font-bold disabled:opacity-60 focus-visible:outline-hidden focus-visible:ring-4 focus-visible:ring-sky">What am I looking at?</button>
      </div>
    </nav>
  );
}

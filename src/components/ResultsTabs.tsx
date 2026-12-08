import { useRef, type KeyboardEvent, type ReactNode } from "react";

export type TabDef<T extends string> = { id: T; label: string; panel: ReactNode };

/** Accessible tabs (arrow keys, Home/End). Inactive panels stay mounted but hidden. */
export function ResultsTabs<T extends string>({ tabs, active, onChange, label }: {
  tabs: TabDef<T>[]; active: T; onChange: (id: T) => void; label: string;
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

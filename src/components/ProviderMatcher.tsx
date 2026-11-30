import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { matchProviders, type ProviderMatch } from "@/lib/match.functions";
import type { CareResult } from "@/lib/navigator.functions";
import { guestId, guestNotice, resetText } from "@/lib/guest-limit";
import { useAccount } from "@/hooks/useAccount";
import { GuestSearchCounter } from "@/components/GuestSearchCounter";
import { updateGuestCounter } from "@/lib/guest-counter";

const FIT: Record<string, string> = { strong: "bg-minttint", good: "bg-skytint", partial: "bg-soft" };

export function ProviderMatcher({ candidates, payment }: { candidates: CareResult[]; payment: string | null }) {
  const run = useServerFn(matchProviders);
  const { user } = useAccount();
  const [notice, setNotice] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ summary: string; matches: ProviderMatch[]; error: string | null } | null>(null);

  // New search results → clear the old comparison.
  const key = candidates.map((c) => c.id).join("|");
  useEffect(() => { setOut(null); }, [key]);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3 || busy) return;
    setBusy(true);
    try { const r = await run({ data: { guestId: user ? undefined : guestId(), priorities: text, payment, candidates: candidates.slice(0, 12).map((c) => ({ id: c.id, name: c.name, kind: c.kind, payment: c.payment ?? [], bio: c.bio ?? null, needs: c.needs ?? [], care_types: c.care_types ?? [], formats: c.formats ?? [], veteran_focus: !!c.veteran_focus })) } }); if (!user) updateGuestCounter(r.guestRemaining, r.guestResetAt); const when = "limitReached" in r && r.limitReached ? resetText(r.guestResetAt) : null; setOut(when ? { ...r, error: `${r.error} Your free searches come back ${when}.` } : r); setNotice(r.error ? null : guestNotice(r.guestRemaining, r.guestResetAt)); }
    catch (err) { console.error("[matcher]", err); setOut({ summary: "", matches: [], error: err instanceof Response && err.status === 401 ? "Please sign in to compare providers." : "We couldn't compare providers just now. Please try again in a moment." }); }
    finally { setBusy(false); }
  }

  return (
    <div className="mt-10 rounded-[26px] border-[3px] border-ink bg-paper p-5 shadow-hard-lg sm:p-6">
      <h3 className="font-display text-2xl font-bold">What matters most in a provider?</h3>
      {!user && <GuestSearchCounter />}
      <p className="mt-1 text-sm text-ink/60">For example: "a veteran who gets it, evenings, takes TRICARE, not too pushy." We'll compare your words to each provider's bio and insurance.</p>
      <form onSubmit={go} className="mt-4 grid gap-3">
        <label htmlFor="prio" className="sr-only">What matters most to you</label>
        <textarea id="prio" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={1500}
          className="w-full resize-none rounded-[18px] border-[3px] border-ink bg-cream p-4 text-base focus:outline-none focus-visible:ring-4 focus-visible:ring-sky focus-visible:ring-offset-2" />
        <button disabled={busy || text.trim().length < 3} className="justify-self-end rounded-full border-[3px] border-ink bg-mint px-6 py-2.5 text-sm font-bold text-paper shadow-hard disabled:opacity-60">
          {busy ? "Comparing listings… (up to 30 seconds)" : "Find my best matches →"}
        </button>
      </form>
      {notice && <p role="status" className="mt-4 rounded-[14px] border-[3px] border-ink bg-skytint p-3 text-sm font-semibold">{notice} <a href="/auth" className="underline">Sign in or create an account</a></p>}
      {out?.error && <p className="mt-4 text-sm font-semibold text-coral">{out.error}</p>}
      {out && !out.error && (
        <div className="mt-5 space-y-3">
          {out.summary && <p className="font-medium">{out.summary}</p>}
          <p className="text-xs font-semibold text-ink/60">Compared all {Math.min(candidates.length, 12)} listing{candidates.length === 1 ? "" : "s"} shown{candidates.length > 12 ? " (the first 12)" : ""}, showing up to 3 closest fits. Listings left out had nothing in their official information that matched your words.</p>
          {out.matches.length === 0 && <p className="text-sm text-ink/60">No listed provider clearly fits yet.</p>}
          {out.matches.map((m, i) => (
            <div key={i} className="rounded-2xl border-2 border-ink bg-cream p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{m.name}{m.credentials ? `, ${m.credentials}` : ""} · <span className="font-semibold text-ink/60">{m.facility}</span></span>
                <span className={`rounded-full border-2 border-ink px-2 py-0.5 text-[10px] font-bold uppercase ${FIT[m.fit]}`}>{m.fit} fit</span>
              </div>
              <p className="mt-2 text-ink/80">{m.why}</p>
              <p className="mt-1 text-xs font-semibold text-ink/60">💳 {m.insurance.length ? m.insurance.join(", ") : "Insurance not listed, call to confirm"}</p>
            </div>
          ))}
          <p className="text-[11px] font-semibold text-ink/50">AI-generated comparison of verified public listings. Always confirm details with the provider.</p>
        </div>
      )}
    </div>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/SiteHeader";
import { checkPassword, emailSchema } from "@/lib/password-rules";
import { EmailCodeStep } from "@/components/EmailCodeStep";
import { beginMfa, completeMfa, redeemRecoveryCode } from "@/lib/mfa.functions";

export const Route = createFileRoute("/auth")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { step?: "code" } => (s["step"] === "code" ? { step: "code" } : {}),
  head: () => ({
    meta: [
      { title: "Sign in | VA Navigator" },
      { name: "description", content: "Sign in to save your care search preferences." },
      { property: "og:title", content: "Sign in | VA Navigator" },
      { property: "og:description", content: "Sign in or create a VA Navigator account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [wantMfa, setWantMfa] = useState(false);
  const { step } = Route.useSearch();
  const [codeFor, setCodeFor] = useState<string | null>(null);
  useEffect(() => {
    if (step !== "code") return;
    // Arriving from the emailed link: finish straight away; otherwise ask for the code.
    completeMfa().then(() => nav({ to: "/" })).catch(() =>
      supabase.auth.getUser().then(({ data }) => data.user?.email && setCodeFor(data.user.email)));
  }, [step]);

  const pw = checkPassword(password, email);
  const canSubmit = mode === "in" || pw.valid;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Enter a valid email address"); return; }
    const cleanEmail = parsed.data;
    if (mode === "up" && !checkPassword(password, cleanEmail).valid) { toast.error("Your password doesn't meet all the rules yet."); return; }
    setBusy(true);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      setBusy(false);
      if (error) { toast.error(error.message); return; }
      try {
        const r = await beginMfa();
        if (r.needed) { setCodeFor(cleanEmail); return; }
      } catch (err) { toast.error(err instanceof Error ? err.message : "Sign-in check failed."); return; }
      nav({ to: "/" });
    } else {
      const { error } = await supabase.auth.signUp({ email: cleanEmail, password, options: { emailRedirectTo: window.location.origin, data: { email_mfa: wantMfa } } });
      setBusy(false);
      if (error) { toast.error(error.message); return; }
      toast.success("Check your email to confirm your account, then sign in.");
      setMode("in");
    }
  }

  return (
    <div className="min-h-screen bg-cream">
      <SiteHeader />
      <main id="main" className="mx-auto max-w-md px-4 py-10 sm:px-6 sm:py-16">
        {codeFor ? (
          <div className="rounded-[22px] border-[3px] border-ink bg-paper p-5 shadow-hard-lg sm:rounded-[30px] sm:p-8">
            <h1 className="mb-4 font-display text-3xl font-bold">Check your email</h1>
            <EmailCodeStep email={codeFor} onVerified={async () => { await completeMfa(); nav({ to: "/" }); }}
              onRecovery={async (c) => { const r = await redeemRecoveryCode({ data: { code: c } }); window.__lovableEvents?.track?.("project.recovery_code_sign_in", { codes_left: r.remaining }); toast.success(`Signed in. You have ${r.remaining} recovery codes left.`); nav({ to: "/" }); }}
              onCancel={async () => { await supabase.auth.signOut(); setCodeFor(null); nav({ to: "/auth", search: {} }); }} />
          </div>
        ) : (
        <form onSubmit={submit} className="rounded-[22px] border-[3px] border-ink bg-paper p-5 shadow-hard-lg sm:rounded-[30px] sm:p-8 sm:shadow-[8px_8px_0_var(--ink)]">
          <h1 className="font-display text-3xl font-bold">{mode === "in" ? "Sign in" : "Create your account"}</h1>
          <p className="mt-2 text-sm text-ink/60">Save your search preferences for next time. Admins sign in here too.</p>
          <label className="mt-6 block text-sm font-bold" htmlFor="email">Email</label>
          <input id="email" type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-full border-[3px] border-ink bg-cream px-4 py-2.5" />
          <label className="mt-4 block text-sm font-bold" htmlFor="pw">Password</label>
          <input id="pw" type="password" required maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-full border-[3px] border-ink bg-cream px-4 py-2.5" />
          {mode === "up" && (
            <ul className="mt-3 space-y-1 text-sm" aria-label="Password rules">
              {pw.results.map((r) => (
                <li key={r.id} className={r.ok ? "font-semibold text-navy" : "text-ink/60"}>
                  {r.ok ? "✓" : "○"} {r.label}
                </li>
              ))}
            </ul>
          )}
          {mode === "up" && (
            <label className="mt-4 flex items-start gap-2 text-sm">
              <input type="checkbox" checked={wantMfa} onChange={(e) => setWantMfa(e.target.checked)} className="mt-1 size-4" />
              <span>Also email me a sign-in code each time I log in (extra security)</span>
            </label>
          )}
          {mode === "up" && wantMfa && (
            <p className="mt-1 pl-6 text-xs text-ink/60">Make sure to check your spam folder for the code email.</p>
          )}
          <button disabled={busy || !canSubmit} className="mt-6 w-full rounded-full border-[3px] border-ink bg-navy py-3 font-bold text-cream shadow-hard disabled:opacity-60">
            {mode === "in" ? "Sign in" : "Sign up"}
          </button>
          <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="mt-4 w-full text-sm font-semibold underline">
            {mode === "in" ? "Need an account? Sign up" : "Have an account? Sign in"}
          </button>
          {mode === "in" && (
            <button type="button" onClick={async () => {
              const p = emailSchema.safeParse(email);
              if (!p.success) { toast.error("Type your email above first."); return; }
              const { error } = await supabase.auth.resetPasswordForEmail(p.data, { redirectTo: `${window.location.origin}/reset-password` });
              if (error) { toast.error(error.message); return; }
              toast.success("If that account exists, a reset link is on its way.");
            }} className="mt-2 w-full text-sm font-semibold underline">Forgot password?</button>
          )}
        </form>
        )}
      </main>
    </div>
  );
}

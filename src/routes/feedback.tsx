import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { SiteHeader, CrisisBar } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { submitFeedback, getQuestionAllowance } from "@/lib/feedback.functions";
import { FEEDBACK_KINDS, FEEDBACK_MAX, feedbackSchema, isQuestionKind, type FeedbackKind } from "@/lib/feedback";

export const Route = createFileRoute("/feedback")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Contact & feedback | VA Navigator" },
      { name: "description", content: "Ask VA Navigator a general or care question, send feedback, or report a problem." },
      { property: "og:title", content: "Contact & feedback | VA Navigator" },
      { property: "og:description", content: "Send a general or care question to the VA Navigator owner, or report feedback for admin review." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: "https://va-navigator.lovable.app/feedback" },
    ],
    links: [{ rel: "canonical", href: "https://va-navigator.lovable.app/feedback" }],
  }),
  validateSearch: (s: Record<string, unknown>): { page?: string } => (typeof s["page"] === "string" ? { page: String(s["page"]).slice(0, 300) } : {}),
  component: FeedbackPage,
});

function FeedbackPage() {
  const search = Route.useSearch();
  const [kind, setKind] = useState<FeedbackKind>("question");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(search.page ?? "");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [err, setErr] = useState("");
  const send = useServerFn(submitFeedback);
  const qc = useQueryClient();
  const fetchAllowance = useServerFn(getQuestionAllowance);
  const allowance = useQuery({ queryKey: ["question-allowance"], queryFn: () => fetchAllowance() });
  const m = useMutation({ mutationFn: send, onSettled: () => qc.invalidateQueries({ queryKey: ["question-allowance"] }) });
  const asking = isQuestionKind(kind);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { kind, message, page, displayName: asking ? displayName : "", email: asking ? email : "", trap };
    const parsed = feedbackSchema.safeParse(input);
    if (!parsed.success) { setErr(parsed.error.issues[0]?.message ?? "Please check the form."); return; }
    setErr("");
    m.mutate({ data: input });
  };

  return (
    <div className="min-h-screen bg-cream text-ink">
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 tabIndex={-1} className="font-display text-3xl font-bold sm:text-4xl">Contact & feedback</h1>
        <p className="mt-2 text-ink/75">Ask a general or care question, tell us what's working, or report a problem. Admins read every message, and questions also go to the project owner.</p>
        <p className="mt-4 rounded-2xl border-[3px] border-ink bg-sun/40 px-4 py-3 text-sm font-semibold">
          Please don't include medical details or personal health information. This form isn't watched in real time — in a crisis, call 988 and press 1, or text 838255.
        </p>
        {m.data?.saved ? (
          <div role="status" className="mt-6 rounded-[22px] border-[3px] border-ink bg-minttint p-5 shadow-hard">
            <p className="font-display text-xl font-bold">Thank you — your {asking ? "question" : "feedback"} was sent.</p>
            <p className="mt-2 text-sm text-ink/75">It is now saved for admin review.</p>
            <Button className="mt-4 min-h-11" variant="outline" onClick={() => { m.reset(); setMessage(""); }}>Send another message</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="relative mt-6 space-y-5 rounded-[22px] border-[3px] border-ink bg-paper p-5 shadow-hard">
            <fieldset>
              <legend className="font-bold">What is this about?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {FEEDBACK_KINDS.map(([v, l]) => (
                  <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border-[3px] border-ink px-3 py-2 font-semibold ${kind === v ? "bg-sun" : "bg-paper"}`}>
                    <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} />{l}
                  </label>
                ))}
              </div>
            </fieldset>
            {asking && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="fb-name" className="font-bold">Your name (optional)</label>
                  <input id="fb-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} autoComplete="name"
                    className="mt-2 min-h-11 w-full rounded-2xl border-[3px] border-ink bg-paper px-3" />
                </div>
                <div>
                  <label htmlFor="fb-email" className="font-bold">Email for a reply (optional)</label>
                  <input id="fb-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email"
                    className="mt-2 min-h-11 w-full rounded-2xl border-[3px] border-ink bg-paper px-3" />
                </div>
              </div>
            )}
            <div>
              <label htmlFor="fb-message" className="font-bold">{asking ? "Your question" : "Your message"}</label>
              <textarea id="fb-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={FEEDBACK_MAX} rows={6}
                aria-describedby="fb-count" className="mt-2 w-full rounded-2xl border-[3px] border-ink bg-paper p-3" />
              <p id="fb-count" className="text-xs text-ink/60">{message.length} / {FEEDBACK_MAX}</p>
            </div>
            <div>
              <label htmlFor="fb-page" className="font-bold">Page it's about (optional)</label>
              <input id="fb-page" value={page} onChange={(e) => setPage(e.target.value)} maxLength={300} placeholder="e.g. Search results"
                className="mt-2 min-h-11 w-full rounded-2xl border-[3px] border-ink bg-paper px-3" />
            </div>
            <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
              <label htmlFor="fb-company">Leave this field empty</label>
              <input id="fb-company" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" />
            </div>
            {asking && (
              <div role="status" className={`rounded-2xl border-[3px] border-ink p-3 text-sm ${allowance.data?.limited ? "bg-coral/20" : allowance.data?.lastOne ? "bg-sun" : "bg-cream"}`}>
                <p className="font-semibold">Limit: 3 questions per hour and 6 per day.</p>
                {allowance.data?.known && (allowance.data.limited
                  ? <p>{limitMessage(allowance.data.window, allowance.data.retryAt)}</p>
                  : allowance.data.lastOne
                    ? <p>Warning: this is your last question for now. After it, you'll need to wait before sending another.</p>
                    : <p>You can send {allowance.data.remaining} more right now.</p>)}
              </div>
            )}
            {(err || m.error || m.data?.limited) && (
              <p role="alert" className="font-semibold text-coral">
                {err || (m.data?.limited ? limitMessage(m.data.window, m.data.retryAt) : "Your message couldn't be sent. Please try again.")}
              </p>
            )}
            <Button type="submit" className="min-h-11" disabled={m.isPending}>{m.isPending ? "Sending…" : asking ? "Send question" : "Send feedback"}</Button>
          </form>
        )}
      </main>
      <CrisisBar />
    </div>
  );
}

function limitMessage(window: "hour" | "day" | null | undefined, retryAt: string | null | undefined) {
  const when = retryAt ? ` You can send another after ${new Date(retryAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : " Please try again later.";
  if (window === "day") return "You've reached the limit of 6 questions per day." + when;
  return "You've reached the hourly message limit." + when;
}

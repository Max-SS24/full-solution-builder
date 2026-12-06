import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { SiteHeader, CrisisBar } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { submitFeedback } from "@/lib/feedback.functions";
import { FEEDBACK_KINDS, FEEDBACK_MAX, feedbackSchema, type FeedbackKind } from "@/lib/feedback";

export const Route = createFileRoute("/feedback")({
  head: () => ({
    meta: [
      { title: "Feedback | VA Navigator" },
      { name: "description", content: "Send feedback or report a problem with VA Navigator." },
      { property: "og:title", content: "Send feedback | VA Navigator" },
      { property: "og:description", content: "Tell us what works, what doesn't, or report a wrong listing." },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { page?: string } => (typeof s["page"] === "string" ? { page: String(s["page"]).slice(0, 300) } : {}),
  component: FeedbackPage,
});

function FeedbackPage() {
  const search = Route.useSearch();
  const [kind, setKind] = useState<FeedbackKind>("general");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(search.page ?? "");
  const [err, setErr] = useState("");
  const send = useServerFn(submitFeedback);
  const m = useMutation({ mutationFn: send });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = feedbackSchema.safeParse({ kind, message, page });
    if (!parsed.success) { setErr(parsed.error.issues[0]?.message ?? "Please check the form."); return; }
    setErr("");
    m.mutate({ data: { kind, message, page } });
  };

  return (
    <div className="min-h-screen bg-cream text-ink">
      <SiteHeader />
      <main id="main" className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 tabIndex={-1} className="font-display text-3xl font-bold sm:text-4xl">Send feedback</h1>
        <p className="mt-2 text-ink/75">Tell us what's working, what isn't, or report a problem. Admins read every message.</p>
        <p className="mt-4 rounded-2xl border-[3px] border-ink bg-sun/40 px-4 py-3 text-sm font-semibold">
          Please don't include medical details or personal health information. This form isn't watched in real time — in a crisis, call 988 and press 1, or text 838255.
        </p>
        {m.data?.saved ? (
          <div role="status" className="mt-6 rounded-[22px] border-[3px] border-ink bg-minttint p-5 shadow-hard">
            <p className="font-display text-xl font-bold">Thank you — your feedback was sent.</p>
            <Button className="mt-4 min-h-11" variant="outline" onClick={() => { m.reset(); setMessage(""); }}>Send more feedback</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-5 rounded-[22px] border-[3px] border-ink bg-paper p-5 shadow-hard">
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
            <div>
              <label htmlFor="fb-message" className="font-bold">Your message</label>
              <textarea id="fb-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={FEEDBACK_MAX} rows={6}
                aria-describedby="fb-count" className="mt-2 w-full rounded-2xl border-[3px] border-ink bg-paper p-3" />
              <p id="fb-count" className="text-xs text-ink/60">{message.length} / {FEEDBACK_MAX}</p>
            </div>
            <div>
              <label htmlFor="fb-page" className="font-bold">Page it's about (optional)</label>
              <input id="fb-page" value={page} onChange={(e) => setPage(e.target.value)} maxLength={300} placeholder="e.g. Search results"
                className="mt-2 min-h-11 w-full rounded-2xl border-[3px] border-ink bg-paper px-3" />
            </div>
            {(err || m.error || m.data?.limited) && (
              <p role="alert" className="font-semibold text-coral">
                {err || (m.data?.limited ? "You've sent several messages in the last hour. Please try again later." : "Your feedback couldn't be sent. Please try again.")}
              </p>
            )}
            <Button type="submit" className="min-h-11" disabled={m.isPending}>{m.isPending ? "Sending…" : "Send feedback"}</Button>
          </form>
        )}
      </main>
      <CrisisBar />
    </div>
  );
}

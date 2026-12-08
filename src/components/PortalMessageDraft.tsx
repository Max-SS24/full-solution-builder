import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { draftPortalMessage } from "@/lib/portal.functions";
import { styleProfile, templateDraft } from "@/lib/portal-message";

type Props = {
  signedIn: boolean; usePastChats: boolean; provider: string | null; website: string | null;
  need: string | null; format: string | null; payment: string | null; vaReferral: boolean; chat: string[];
};

/** Drafts an appointment request the person can edit and copy. Nothing is sent from the app. */
export function PortalMessageDraft({ signedIn, usePastChats, provider, website, need, format, payment, vaReferral, chat }: Props) {
  const draft = useServerFn(draftPortalMessage);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function write() {
    const fields = { need, format, payment, provider, vaReferral };
    if (!signedIn) { setText(templateDraft({ ...fields, style: styleProfile(chat) })); return; }
    setBusy(true);
    try {
      const out = await draft({ data: { ...fields, usePastChats, currentChat: chat.slice(-40).map((c) => c.slice(0, 2000)) } });
      setText(out.text);
    } catch {
      setText(templateDraft({ ...fields, style: styleProfile(chat) }));
    } finally { setBusy(false); }
  }
  return (
    <div className="rounded-[18px] border-2 border-ink bg-paper p-4">
      <Button type="button" disabled={busy} onClick={write} className="h-auto min-h-11 whitespace-normal rounded-full border-[3px] border-ink bg-sun px-4 py-2 text-sm font-bold text-ink shadow-hard">
        ✉️ {busy ? "Writing your message…" : text ? "Write it again" : `Write a portal message${provider ? ` to ${provider}` : ""}`}
      </Button>
      <p className="mt-2 text-xs text-ink/70">
        Drafts an appointment request {signedIn && usePastChats ? "in the way you usually write" : "in the way you write in this chat"}. Only the need, format and coverage from this search are used. The app never sends it.
      </p>
      {text !== null && <div className="mt-3">
        <label htmlFor="portal-msg" className="text-sm font-bold">Your message (edit anything before copying)</label>
        <textarea id="portal-msg" value={text} onChange={(e) => setText(e.target.value)} rows={9}
          className="mt-1 w-full rounded-[14px] border-2 border-ink bg-cream p-3 text-base focus:outline-none focus-visible:ring-4 focus-visible:ring-sky" />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-auto min-h-11 rounded-full border-2 border-ink font-bold" onClick={async () => {
            try { await navigator.clipboard.writeText(text); toast.success("Message copied."); } catch { toast.error("Couldn't copy. Select the text and copy it."); }
          }}>Copy message</Button>
          {website && <Button asChild variant="link" className="h-auto min-h-11 whitespace-normal font-bold">
            <a href={website} target="_blank" rel="noreferrer">Open {provider ?? "the provider"}'s website<span className="sr-only"> (opens in a new tab)</span></a>
          </Button>}
        </div>
      </div>}
    </div>
  );
}

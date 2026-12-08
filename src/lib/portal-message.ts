// Drafts an appointment-request message. Style traits only (never message content) are used to match
// how the person writes; the app never sends the message.
export type WritingStyle = { length: "short" | "detailed"; tone: "casual" | "formal" };
export type DraftInput = {
  need: string | null; format: string | null; payment: string | null;
  provider: string | null; vaReferral: boolean; style: WritingStyle;
};

const CASUAL_RE = /\b(hey|hi|yeah|gonna|wanna|kinda|thanks|thx|lol|ok|okay)\b|!/i;

/** Reduce someone's own messages to two tone traits. Returns no text from the messages. */
export function styleProfile(texts: string[]): WritingStyle {
  const t = texts.map((s) => s.trim()).filter(Boolean);
  if (!t.length) return { length: "short", tone: "formal" };
  const avgWords = t.reduce((n, s) => n + s.split(/\s+/).length, 0) / t.length;
  const casual = t.filter((s) => CASUAL_RE.test(s) || s === s.toLowerCase()).length / t.length;
  return { length: avgWords > 25 ? "detailed" : "short", tone: casual >= 0.5 ? "casual" : "formal" };
}

/** Deterministic draft built only from the given fields. */
const ACRONYMS: Record<string, string> = { ptsd: "PTSD", tbi: "TBI", tricare: "TRICARE", va: "VA", mst: "MST", ocd: "OCD", adhd: "ADHD" };
const fix = (v: string) => v.replace(/\b[a-z]+\b/gi, (w) => ACRONYMS[w.toLowerCase()] ?? w);

export function templateDraft(input: DraftInput): string {
  const d = { ...input, need: input.need && fix(input.need), payment: input.payment && fix(input.payment) };
  const to = d.provider ? d.provider : "your office";
  const hello = d.style.tone === "casual" ? "Hi," : "Hello,";
  const ask = `I'm a veteran and I'd like to request a new patient appointment with ${to}`;
  const need = d.need ? ` for help with ${d.need}` : "";
  const fmt = d.format ? ` I'd prefer ${/tele|video|virtual|online/i.test(d.format) ? "a telehealth visit" : "an in-person visit"}.` : "";
  const pay = d.vaReferral ? " I'm using VA community care and can share my VA referral details." : d.payment ? ` My coverage is ${d.payment}.` : "";
  const extra = d.style.length === "detailed"
    ? " Could you let me know if you're taking new patients, whether you accept my coverage, and your earliest available times?"
    : " Are you taking new patients, and what's the earliest time available?";
  const bye = d.style.tone === "casual" ? "Thanks!" : "Thank you,";
  return `${hello}\n\n${ask}${need}.${fmt}${pay}${extra}\n\n${bye}\n[Your name]\n[Best phone number or way to reach you]`;
}

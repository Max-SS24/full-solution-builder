// What the person is looking at in the results workspace, so the chat can answer "what is this?".
// Built only from data already on screen; never invents details.
export type ResultsTab = "options" | "steps" | "card";
export type ResultsFilter = "all" | "va" | "community" | "telehealth";
export type ScreenFocus =
  | { type: "provider"; name: string; kind: string; place: string; distance: string | null; match: string | null; phone: string | null; payment?: string[]; verified?: boolean; website?: boolean }
  | { type: "facility"; name: string; found: boolean }
  | { type: "step"; number: number; title: string; detail: string }
  | { type: "care_card" }
  | { type: "prep" };
export type ScreenContext = {
  tab: ResultsTab;
  filter: ResultsFilter;
  focus: ScreenFocus | null;
  visible: string[]; // provider names currently listed in the active tab
  steps: string[]; // VA guide step titles, when shown
  facility: string | null;
};

const SCREEN_RE = /\b(what('?s| is| are) (this|that|these|those)( (part|one|thing|section|card|step|clinic|page|tab))?|explain (this|that|these)|tell me (about|more about) (this|that)|this (part|one|clinic|provider|step|card|section|tab|listing)|what am i looking at|what does this (mean|show))\b/i;

// A pointer plus a real question ("do I need a referral for this clinic?") goes to the assistant, not the canned summary.
const SPECIFIC_ASK_RE = /\b(referr|refer|cover|insur|tricare|medicare|medicaid|cost|pay|price|free|hours?|open|close|saturday|sunday|weekend|appointment|book|schedul|wait|eligib|accept|phone|call|address|directions|telehealth|video|walk.?in|need|do i|can i|should i|how (do|can|long)|when|why|which|does (it|this|that|they))/i;

/** Any message that points at the screen, even with a specific question attached. */
export function isScreenPointer(text: string): boolean {
  return SCREEN_RE.test(text) && text.trim().length <= 160;
}

/** A question that points at the screen rather than naming what it means. */
export function isScreenQuestion(text: string): boolean {
  return SCREEN_RE.test(text) && !SPECIFIC_ASK_RE.test(text) && text.trim().length <= 160;
}

const list = (names: string[]) => names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

/** A plain answer about what is on screen, or a clarifying question when more than one thing is shown. */
export function describeScreen(ctx: ScreenContext | null): string {
  if (!ctx) return "Right now there's just our chat on screen. Once you see your results, you can tap a listing or a step and ask me \"what is this?\".";
  const f = ctx.focus;
  if (f?.type === "provider") {
    const va = /\bVA\b|Vet Center/.test(f.kind);
    return [
      `You're looking at ${f.name}, a ${f.kind} listing in ${f.place || "your area"}.`,
      va ? "It's part of VA, so VA health care rules and your VA eligibility apply." : "It's a community (non-VA) provider. If you want VA to pay, you'd usually need an approved VA community care referral first.",
      f.match ? `Need: ${f.match}.` : null,
      f.distance ? `Distance: ${f.distance}. It's a straight-line estimate, not driving distance.` : null,
      f.phone ? `Phone: ${f.phone}, as listed by its source.` : "No phone is listed by its source.",
      f.payment?.length ? `Payment the source lists: ${f.payment.join(", ")}. Coverage still needs confirming with the office.` : "Its source doesn't list payment types, so ask about coverage when you call.",
      f.verified === false ? "This listing needs review: its latest source check didn't confirm it." : "Its source listing was checked recently, but that doesn't confirm appointments, specific services or coverage.",
      f.website ? "It has its own website, where you may find a contact form or patient portal." : null,
      "Next step: call and ask if they're taking new patients, take your coverage, and whether you need a referral.",
    ].filter(Boolean).join("\n");
  }
  if (f?.type === "facility") {
    return f.found
      ? `That's your VA facility, ${f.name}, from its official VA.gov listing. If it isn't the one you use, tap "Not my facility? Change it".`
      : `That's the facility name you gave, ${f.name}. We couldn't match it to a VA.gov listing yet, so no address or phone is shown. Try its full name or the city it's in.`;
  }
  if (f?.type === "step") return `You're looking at step ${f.number}: ${f.title}.\n${f.detail}\nWhy it matters: the steps are in the order VA uses, so finishing this one makes the next one possible.\nThis comes from an official VA.gov page, linked under the step with the date it was last checked.`;
  if (f?.type === "care_card" || (!f && ctx.tab === "card")) {
    return "You're looking at your Care Card.\nIt's a one-page summary of your care options, your VA facility and next steps, with phone numbers and source links.\nYou can print it or download it as a PDF to bring to an appointment. Its sources are checked again before printing, and anything that can't be confirmed is labeled.\nBelow it is appointment prep: facts from official VA.gov pages about what to bring and ask.";
  }
  if (f?.type === "prep") return "That links to appointment preparation: facts from official VA.gov pages on eligibility, referrals and urgent care, checked against the live pages before they're shown.";
  if (ctx.tab === "steps") {
    const parts = [ctx.facility ? `your VA facility (${ctx.facility})` : null, ...ctx.steps.map((s, i) => `step ${i + 1}, "${s}"`)].filter((p): p is string => !!p);
    if (parts.length === 1) return `This tab shows ${parts[0]}. Tap it if you'd like me to explain it.`;
    return parts.length ? `This tab shows your next steps. Which part do you mean: ${list(parts)}?` : "This tab shows next steps for your search. There aren't extra VA steps for this search.";
  }
  if (ctx.visible.length === 1) return `You're looking at one care option, ${ctx.visible[0]}. Tap it and ask again for details, or ask me something specific about it.`;
  if (ctx.visible.length) return `You're looking at your ${ctx.visible.length} care options${ctx.filter !== "all" ? ` (filtered to ${ctx.filter === "va" ? "VA" : ctx.filter})` : ""}, closest first when you gave a location.\nEach card shows whether VA or community runs it, whether its listing names your need, its phone and the source it came from. "Needs review" means its latest source check didn't confirm it.\nAre you asking about ${list(ctx.visible.slice(0, 3))}${ctx.visible.length > 3 ? ", another listing" : ""}, or how the distance and source labels work? You can also tap a listing and ask again.`;
  return "No care options match this filter. Try \"All\" to see every option.";
}

/** Short, plain text for the assistant's prompt. Treated as data on the server. */
export function screenSummary(ctx: ScreenContext | null): string | undefined {
  if (!ctx) return undefined;
  const f = ctx.focus;
  const focus = !f ? "nothing selected" : f.type === "provider" ? `provider ${f.name} (${f.kind}, ${f.place}${f.phone ? `, listed phone ${f.phone}` : ""}${f.distance ? `, ${f.distance}` : ""}; payment the source lists: ${f.payment?.length ? f.payment.join(", ") : "none listed"}; no hours or referral rules listed)` : f.type === "facility" ? `VA facility ${f.name}` : f.type === "step" ? `VA guide step ${f.number}: ${f.title}` : f.type === "care_card" ? "Care Card" : "appointment prep";
  return `tab=${ctx.tab}; filter=${ctx.filter}; selected=${focus}; listed=${ctx.visible.slice(0, 6).join(" | ") || "none"}`.slice(0, 600);
}

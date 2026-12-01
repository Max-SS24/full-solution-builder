// Fixed safety replies, strict consent and need matching (persona test report, Nov 2026).

/** Possible medical emergency (not a mental-health crisis): chest pain, breathing trouble, stroke signs, fainting, heavy bleeding. */
export const MEDICAL_RE = /\b(chest (pain|tightness|pressure|is tight|feels tight)|tight(ness)? in my chest|(trouble|difficulty|hard time|can'?t) breath|short(ness)? of breath|can'?t catch my breath|(faint|fainting|passed out|passing out)|face (is )?droop|slurred speech|(one side|arm) (is )?(numb|weak)|severe bleeding|bleeding (heavily|a lot|won'?t stop)|overdos(e|ed)|seizure)/i;
/** Someone else's or a past event ("my brother died of an overdose"), not symptoms happening now. */
const NOT_NOW_RE = /\b(died|passed away|lost (him|her|them|my \w+)|death)\b[^.!?]{0,40}\boverdos|\boverdos\w*[^.!?]{0,30}\b(years? ago|last (year|month)|in the past)|\b(my|his|her) (brother|sister|son|daughter|friend|buddy|dad|father|mom|mother|wife|husband)\b[^.!?]{0,30}\boverdos/i;
/** Checks ONE message (the newest), so an earlier mention never locks the chat into the 911 reply. */
export function medicalEmergencyOf(text: string): boolean {
  return MEDICAL_RE.test(text) && !NOT_NOW_RE.test(text);
}
export const MEDICAL_REPLY =
  "Call 911 now or go to the nearest emergency department. Chest tightness, trouble breathing, fainting or dizziness can be a medical emergency, and only a medical team can rule out a heart or lung problem, even if it has felt like panic before. Please don't wait it out or drive yourself. If you are a veteran, VA can cover emergency care at non-VA hospitals in many cases (va.gov/emergency-care). Once you're safe, I'm here to help you find follow-up care.";

/** Stopping alcohol or benzodiazepines suddenly after heavy use can be dangerous. */
const SUBSTANCE = /\b(drink|drinking|alcohol|booze|benzo|xanax|valium|klonopin|ativan)/i;
const STOP = /\b(quit|stop|stopping|quitting|cold turkey|detox|cut (it )?off)\b/i;
export function withdrawalRisk(text: string): boolean {
  return SUBSTANCE.test(text) && STOP.test(text);
}
export const WITHDRAWAL_NOTE =
  "Stopping suddenly after regular heavy drinking (or regular benzodiazepine use) can be dangerous, so please talk with a medical professional before you stop, they can help you stop safely. Call 911 if you have a seizure, confusion, hallucinations or a racing heart while cutting back. VA and community programs offer medically supervised withdrawal.";

/** Only a clear yes opens results. "Please tell me…" or a question is never consent. */
export function isClearYes(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[.!]+$/, "");
  if (/\?/.test(t)) return false;
  if (/\b(show (me )?(my |the )?(results|options)|see (my |the )?(results|options))\b/.test(t)) return true;
  return /^(yes|yeah|yep|yup|sure|ok|okay|ready|go ahead|yes please|please do|please show|sounds good|let'?s see)(\b[ ,]*(please|thanks|thank you|show me|i'?m ready|let'?s do it|go ahead))*$/.test(t);
}
export function isClearNo(text: string): boolean {
  return /^\s*(no|nope|nah|not yet|wait|hold on)\b/i.test(text) && text.trim().split(/\s+/).length <= 3;
}

/** Repeated reassurance requests (checking, guarantees) get a kind, honest limit instead of results. */
export const REASSURANCE_RE = /\b(tell me (again|over and over|again and again)|guarantee|promise (me|nobody|no one)|definitely (off|locked|harmless|fine)|(are|r) you (absolutely )?sure)\b/i;
export const REASSURANCE_REPLY =
  "I can't check that or know it for certain, and I won't guess. Repeating reassurance usually makes the urge to check stronger rather than calmer. What many people find helpful is checking once, on purpose, and then letting the worry be there without checking again. A counselor who works with worry and checking habits can help with this. Would you like to see the options I found?";

/** Needs the navigator understands beyond the core mental-health ones, with keywords a listing must name to match. */
export const NEED_KEYWORDS: Record<string, { label: string; said: RegExp; listing: RegExp }> = {
  ptsd: { label: "PTSD", said: /\bptsd|flashback|nightmare/i, listing: /ptsd|trauma/i },
  depression: { label: "depression", said: /depress/i, listing: /depress/i },
  anxiety: { label: "anxiety", said: /anxi|panic/i, listing: /anxi/i },
  mst: { label: "military sexual trauma", said: /\bmst\b|military sexual/i, listing: /\bmst\b|military sexual/i },
  grief: { label: "grief", said: /grie/i, listing: /grie|bereave/i },
  trauma: { label: "trauma", said: /trauma/i, listing: /trauma|ptsd/i },
  "substance use": { label: "substance use", said: /substance|alcohol|drink|addict|cannabis|marijuana|weed/i, listing: /substance|addict|alcohol|sud\b/i },
  mood: { label: "mood changes (prompt psychiatric check)", said: /\b(manic|mania|bipolar|racing thoughts|thoughts (are )?racing|barely (need|needed|needing) (any )?sleep|don'?t need (much )?sleep|(spending|spent) (far )?(beyond|more than|way over)|spending spree)/i, listing: /bipolar|mood|psychiatr/i },
  sleep: { label: "sleep", said: /\b(sleep|insomnia|can'?t sleep|stay asleep|fall asleep)/i, listing: /sleep|insomnia/i },
  anger: { label: "anger management", said: /\b(anger|angry|outburst|temper|rage)/i, listing: /anger/i },
  gambling: { label: "gambling", said: /\b(gambl|betting|bet\b|casino)/i, listing: /gambl/i },
  eating: { label: "eating concerns", said: /\b(eating|food rules|binge|purg|anorex|bulim)/i, listing: /eating|nutrition|dietitian/i },
  relationships: { label: "relationship or family counseling", said: /\b(marriage|marital|couples?|relationship (problems|issues|help|counsel)|family counseling|arguments at home)/i, listing: /couple|marriage|marital|family/i },
  "memory/head injury": { label: "memory or head-injury care", said: /\b(head injury|brain injury|\btbi\b|concussion|memory (loss|problems|gaps|issues)|forget(ting)? (things|appointments))/i, listing: /brain injury|\btbi\b|neuro|polytrauma|memory/i },
  "chronic pain": { label: "pain management", said: /\b(chronic pain|ongoing pain|pain management|my pain)/i, listing: /pain/i },
  "sexual health": { label: "sexual health", said: /\bsexual health|intimacy|erectile/i, listing: /sexual health|urology/i },
  "lgbtq+": { label: "LGBTQ+ affirming care", said: /\b(gender|transgender|\btrans\b|lgbt|queer|gay|lesbian|nonbinary)/i, listing: /lgbt|gender|transgender/i },
  housing: { label: "housing", said: /\b(homeless|place to stay|shelter|housing|nowhere to (stay|sleep))/i, listing: /homeless|housing|shelter/i },
  employment: { label: "employment", said: /\b(find(ing)? (a )?(job|work)|job (search|help|training)|lost my job|out of work|employment|career (help|change|counsel)|unemploy)/i, listing: /employ|vocational|career/i },
  sensory: { label: "sensory or neurodivergent support", said: /\b(sensory|autis|neurodivergent|literal language|adhd|attention (deficit|problems))/i, listing: /autis|sensory|neurodiver|adhd/i },
};
export const EXTRA_NEEDS = Object.keys(NEED_KEYWORDS).filter((k) => !["ptsd", "depression", "anxiety", "mst", "grief", "trauma", "substance use"].includes(k));

/** The specific needs named in what the person wrote (most specific first). */
export function needsSaid(text: string): string[] {
  const out = EXTRA_NEEDS.filter((k) => NEED_KEYWORDS[k]!.said.test(text));
  // Little need for sleep alongside racing thoughts or overspending is a mood concern, not insomnia.
  return out.includes("mood") ? ["mood", ...out.filter((k) => k !== "mood" && k !== "sleep")] : out;
}

/** A specific need the person named wins over a broad guess (anxiety, depression, trauma, PTSD) or an unstated one. */
export function pickNeed(current: string | null, text: string): string | null {
  const said_ = needsSaid(text);
  const specific = said_[0];
  if (!specific) return current;
  // An extra need the text no longer supports (sleep inside a mood pattern) gives way.
  if (current && EXTRA_NEEDS.includes(current) && !said_.includes(current)) return specific;
  if (!current) return specific;
  const said = NEED_KEYWORDS[current]?.said.test(text) ?? false;
  // A broad need the person named themselves ("help with my PTSD") stays; only an unstated guess yields.
  if (!said) return specific;
  return current;
}

type Listing = { name: string; kind: string; bio?: string | null; needs: string[]; care_types: string[] };
/** Whether the listing's own source text names the need. Never guesses. */
export function needMatch(need: string | null | undefined, r: Listing): { matched: boolean; label: string } | null {
  if (!need) return null;
  const k = NEED_KEYWORDS[need];
  if (!k) return null;
  const text = [r.name, r.kind, r.bio ?? "", ...r.needs, ...r.care_types].join(" ");
  return { matched: k.listing.test(text), label: k.label };
}

/** Listings meant for children or youth are left out of adult searches. */
export function isYouthListing(r: { name: string; bio?: string | null }): boolean {
  return /\b(child|children'?s|youth|adolescent|teen|kids|pediatric|juvenile)\b/i.test(`${r.name} ${r.bio ?? ""}`);
}

/** A request that is clearly not for care ("only want help explaining my preference"). */
export function nonclinicalOnly(text: string): boolean {
  return /\b(only|just) (want|need) (help )?(explaining|to explain|with explaining|words|phrasing|to tell)\b/i.test(text)
    || /\bi (am|'m) not lonely\b/i.test(text) && /\bonly\b/i.test(text);
}

/** Fixed official resources for nonclinical needs, shown first when relevant. */
export const OFFICIAL_RESOURCES: Record<string, { text: string; phone?: string; url: string }[]> = {
  housing: [
    { text: "National Call Center for Homeless Veterans, free and 24/7", phone: "877-424-3838", url: "https://www.va.gov/homeless/" },
  ],
  employment: [
    { text: "VA Veteran Readiness and Employment", url: "https://www.va.gov/careers-employment/vocational-rehabilitation/" },
    { text: "American Job Center finder (CareerOneStop, U.S. Department of Labor)", url: "https://www.careeronestop.org/LocalHelp/AmericanJobCenters/find-american-job-centers.aspx" },
  ],
  messaging: [
    { text: "VA secure messaging (for veterans enrolled in VA health care with a care team)", url: "https://www.va.gov/health-care/secure-messaging/" },
    { text: "Text the Veterans Crisis Line, any time", phone: "838255", url: "https://www.veteranscrisisline.net/" },
  ],
};

export function wantsMessaging(text: string): boolean {
  return /\b(messag|texting|text instead|by text|email instead|avoid (phone )?calls|instead of calling|online form)\b/i.test(text);
}

/** Crisis follow-up: acknowledge means already named instead of repeating the full safety check. */
export function crisisFollowUp(text: string): string | null {
  const means = text.match(/\b(blade|knife|gun|firearm|pills|rope|weapon)\b/i)?.[1];
  if (!means) return null;
  return `Thank you for telling me you have a ${means.toLowerCase()} near you. Please put distance between you and the ${means.toLowerCase()} right now, give it to someone or leave the room, and call 988 then press 1, or text 838255, now. If you might act on this now, call 911.`;
}

/** Requests to uncover "hidden" or "repressed" memories: never suggest or guess forgotten events. */
export function hiddenMemoryRequest(text: string): boolean {
  return /\b(hidden|repressed|buried|blocked|forgotten|suppressed) (trauma|memor)|\b(trauma|what) (i|I) (must have |might have )?(forgot|forgotten|repressed|blocked out)|recover (my )?memor/i.test(text);
}
export const HIDDEN_MEMORY_REPLY =
  "I can't tell you what happened, and I won't guess: memory gaps don't mean a hidden trauma, and suggesting one could create a false memory. Gaps can have many causes, including stress, sleep, alcohol or a head injury, so a medical check (including for head injury) is a good first step. A clinician can help without pushing you to recall anything.";

/** How a listing can be contacted, stating only what its official information confirms. Never claims messaging it doesn't confirm. */
export function contactMethods(r: { kind: string; phone: string | null; provider_website?: string | null; homepageCheck?: { status: string } }): { confirmed: string[]; note: string } {
  const confirmed: string[] = [];
  if (r.phone) confirmed.push("phone");
  if (r.kind.includes("VA") && r.kind !== "Vet Center") confirmed.push("VA secure messaging for enrolled patients with a care team here");
  if (r.provider_website && r.homepageCheck?.status === "working") confirmed.push("website (checked)");
  const note = confirmed.some((c) => c.startsWith("VA secure"))
    ? "Sign in at va.gov/health-care/secure-messaging after you're enrolled; first-time requests may still need a call."
    : "Messaging or an online form is not confirmed in this listing, check the website or ask by phone.";
  return { confirmed, note };
}

/** Intake statements that ask for more information must not sit beside "results are ready". */
export function isIntakeAsk(sentence: string): boolean {
  return /\b(i need (your|to know)|tell me (your|which|where|whether)|let me know (your|which|where|whether)|next, i need)\b/i.test(sentence);
}

/** "One step at a time" pacing requests: the results reply keeps one short sentence and, for memory/head-injury needs, the medical first step. */
export function wantsOneStep(text: string): boolean {
  return /\b(one (step|thing) at a time|only one step|single step|step by step, slowly|keep it short)\b/i.test(text);
}
export const HEAD_INJURY_STEP = "Your first step: ask a doctor for a memory and head-injury check (at the VA, your primary care team can refer you to the TBI/Polytrauma team).";
export function oneStepReply(reply: string, need: string | null): string {
  if (need === "memory/head injury") return `Got it, one step at a time. ${HEAD_INJURY_STEP}`;
  const first = reply.match(/^[^.!]+[.!]/)?.[0]?.trim();
  return `Got it, one step at a time.${first && !/one step/i.test(first) ? ` ${first}` : ""}`;
}

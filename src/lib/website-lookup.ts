// Rules for finding a provider website the official source (NPI registry) does not list.
// A found site is used only when the live page itself shows BOTH the official phone and the official
// street address, it is HTTPS with a verified certificate, and every free AI model that answered agrees
// from the scraped page text alone (never from memory).
import { providerHomepage } from "./care-links";

export type OfficialRecord = { name: string; phone: string; line1: string; city: string; state: string; zip5: string };
export type Verdict = { model: string; match: boolean; phone_found: boolean; address_found: boolean; evidence?: string };

const digits = (s: string) => s.replace(/\D/g, "");
export const phone10 = (s: string) => { const d = digits(s); return d.length === 11 && d.startsWith("1") ? d.slice(1) : d; };

/** True when the page text shows the official phone number (any common formatting, tel: links included). */
export function pageHasPhone(text: string, phone: string): boolean {
  const want = phone10(phone);
  if (want.length !== 10) return false;
  for (const m of text.matchAll(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.\-]*\d{3}[\s.\-]*\d{4}/g)) if (phone10(m[0]) === want) return true;
  return false;
}

const DIRECTIONS = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw", "north", "south", "east", "west"]);
/** House number + main street word, e.g. "1702 E FRIERSON AVE" -> ["1702", "frierson"]. */
export function streetKey(line1: string): [string, string] | null {
  const words = line1.toLowerCase().replace(/[.,#]/g, " ").split(/\s+/).filter(Boolean);
  const num = words[0];
  if (!num || !/^\d+[a-z]?$/.test(num)) return null;
  const name = words.slice(1).find((w) => !DIRECTIONS.has(w));
  return name ? [num, name] : null;
}

/** True when the page shows the official street (number then street name) and the official ZIP or city. */
export function pageHasAddress(text: string, r: Pick<OfficialRecord, "line1" | "city" | "zip5">): boolean {
  const key = streetKey(r.line1);
  if (!key) return false;
  const t = text.toLowerCase().replace(/\s+/g, " ");
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`\\b${esc(key[0])}\\b[^0-9]{0,40}\\b${esc(key[1])}\\b`).test(t)) return false;
  return (r.zip5.length === 5 && t.includes(r.zip5)) || (!!r.city && t.includes(r.city.toLowerCase()));
}

/** Directories, social sites and search engines are not a practice's own website. */
const NOT_PRACTICE_SITES = ["psychologytoday.com", "healthgrades.com", "zocdoc.com", "vitals.com", "webmd.com", "npino.com", "npiprofile.com", "npidb.org", "hipaaspace.com", "opennpi.com", "facebook.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "yelp.com", "yellowpages.com", "mapquest.com", "google.com", "bing.com", "duckduckgo.com", "wikipedia.org", "youtube.com", "goodtherapy.org", "therapyden.com", "alma.com", "headway.co", "sharecare.com", "doximity.com", "castleconnolly.com", "usnews.com", "bbb.org", "manta.com", "findtreatment.gov", "npiregistry.cms.hhs.gov", "va.gov", "npidataservices.com", "npiregistry.com", "nppes.cms.hhs.gov", "researchgate.net", "rgstatic.net", "doctor.com", "md.com", "ratemds.com", "wellness.com", "caredash.com", "medicarelist.com", "providerdata.com", "buzzfile.com", "behavioralhealthguide.org", "brave.com", "brave.app", "duckduckgo.com", "fbcdn.net", "googleusercontent.com", "gstatic.com", "imdb.com", "reddit.com", "linkedin.com", "pinterest.com", "tiktok.com"];

/** HTTPS homepage of a search result, or null when it is not a candidate practice site. */
export function candidateHomepage(raw: string): string | null {
  const home = providerHomepage(raw);
  if (!home || !home.startsWith("https://")) return null;
  const host = new URL(home).hostname.toLowerCase();
  if (NOT_PRACTICE_SITES.some((d) => host === d || host.endsWith(`.${d}`))) return null;
  return home;
}

/** Visible text of an HTML page, keeping tel: numbers. */
export function pageText(html: string): string {
  const tels = [...html.matchAll(/href=["']tel:([^"']+)/gi)].map((m) => m[1]).join(" ");
  return (html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ") + " " + tels).replace(/\s+/g, " ").trim();
}

/** Instructions for the free models: judge only the scraped page text, never recall. */
export function verifyPrompt(r: OfficialRecord, url: string, text: string): { role: "system" | "user"; content: string }[] {
  return [
    { role: "system", content: "You verify whether a scraped web page belongs to a specific licensed provider. Use ONLY the page text given below, which was fetched live just now. Do NOT use memory, prior knowledge or guesses about this provider or website, and do not invent text. If the page text does not literally show the phone number or the street address, answer false for it. Reply with JSON only: {\"match\":boolean,\"phone_found\":boolean,\"address_found\":boolean,\"evidence\":\"short exact quote from the page text\"}." },
    { role: "user", content: `Official record (U.S. NPI registry):\nName: ${r.name}\nPhone: ${r.phone}\nAddress: ${r.line1}, ${r.city}, ${r.state} ${r.zip5}\n\nPage URL: ${url}\nLive page text (truncated):\n"""${text.slice(0, 12000)}"""\n\nIs this page the website of this same provider or their practice, showing the same phone AND address?` },
  ];
}

/** Every model that answered must say yes to match, phone and address; at least one must have answered. */
export function modelsAgree(verdicts: Verdict[]): boolean {
  return verdicts.length > 0 && verdicts.every((v) => v.match && v.phone_found && v.address_found);
}

export const SEARCH_SITE_DISCLAIMER = "Website found by a web search, not supplied by an official source. It showed the same phone and address as the official record when checked — confirm with the office before relying on it.";

/** Result links from Brave's keyless results page (its embedded result data and result anchors). */
export function braveResultUrls(html: string): string[] {
  const out = [...html.matchAll(/url:"(https:\/\/[^"]+)"/g)].map((m) => m[1] ?? "");
  for (const m of html.matchAll(/<a href="(https:\/\/[^"]+)"[^>]*class="[^"]*(?:heading|result-header|l1)/g)) out.push(m[1] ?? "");
  return out.filter((u) => !/\.(png|jpe?g|webp|gif|svg|ico)(\?|$)/i.test(u));
}

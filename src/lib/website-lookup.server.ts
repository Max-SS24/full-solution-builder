// Live website lookup for listings whose official source lists no website (NPI registry).
// Search (keyless) -> scrape the candidate's own pages -> deterministic phone+address check -> free OpenRouter
// models judge the scraped text only. Nothing is ever taken from model memory.
import { braveResultUrls, candidateHomepage, modelsAgree, pageHasAddress, pageHasPhone, pageText, phone10, verifyPrompt, type OfficialRecord, type Verdict } from "./website-lookup";
import { expectedHomepageRedirect, fetchSite, certificateUnverified } from "./homepage-check";
import { checkHomepage, publicHost } from "./homepage-check.server";
import { findAppointmentLink } from "./appointment-link";

type Fetcher = typeof fetch;
const DEFAULT_MODELS = ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "meta-llama/llama-3.3-70b-instruct:free", "deepseek/deepseek-chat-v3-0324:free", "qwen/qwen3-235b-a22b:free"];

/** Official practice location from the NPI registry (never the mailing address). */
export async function npiRecord(npi: string, request: Fetcher = fetch): Promise<OfficialRecord | null> {
  const res = await request(`https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${encodeURIComponent(npi)}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const data = await res.json() as { results?: { basic?: Record<string, string>; addresses?: Record<string, string>[] }[] };
  const r = data.results?.[0];
  const loc = r?.addresses?.find((a) => a["address_purpose"] === "LOCATION");
  if (!r || !loc?.["address_1"] || !loc["telephone_number"]) return null;
  const b = r.basic ?? {};
  const name = b["organization_name"] ?? [b["first_name"], b["last_name"]].filter(Boolean).join(" ");
  return { name, phone: loc["telephone_number"], line1: loc["address_1"], city: loc["city"] ?? "", state: loc["state"] ?? "", zip5: (loc["postal_code"] ?? "").slice(0, 5) };
}

/** Keyless web search: DuckDuckGo HTML first, Bing RSS as a fallback. Returns candidate homepages only. */
export async function searchCandidates(r: OfficialRecord, request: Fetcher = fetch): Promise<string[]> {
  const p = phone10(r.phone);
  const fmt = `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
  const queries = [`"${r.name}" ${r.city} ${r.state}`, `"${fmt}" ${r.city} ${r.state}`, `"${r.line1}" ${r.city} ${r.state}`];
  const brave: string[] = [];
  const others: string[] = [];
  const headers = { "User-Agent": "Mozilla/5.0 (compatible; VA-Navigator-WebsiteLookup/1.0; +https://va-navigator.lovable.app)", "Accept-Language": "en-US" };
  for (const [i, q] of queries.entries()) {
    // Pace keyless searches so the free search page doesn't rate-limit the batch.
    if (i > 0 && request === fetch) await new Promise((r) => setTimeout(r, 4000));
    // Brave's results page honours quoted phrases and returns relevant U.S. results without a key.
    try {
      const res = await request(`https://search.brave.com/search?q=${encodeURIComponent(q)}&source=web`, { headers, signal: AbortSignal.timeout(10000) });
      if (res.status === 429) break; // rate-limited: stop now, retry next Sunday
      if (res.ok) brave.push(...braveResultUrls(await res.text()));
    } catch { /* fall back to the other engines */ }
    try {
      const ddg = await request(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=us-en`, { headers, signal: AbortSignal.timeout(10000) });
      if (ddg.status === 200) for (const m of (await ddg.text()).matchAll(/uddg=([^&"]+)/g)) others.push(decodeURIComponent(m[1] ?? ""));
    } catch { /* blocked or offline */ }
  }
  // Bing's keyless feed ignores quotes and returns unrelated sites, so it is no longer used.
  const urls = [...brave, ...others];
  return [...new Set(urls.map(candidateHomepage).filter((u): u is string => !!u))].slice(0, 6);
}

/** Fetch an HTML page on public addresses only, following same-site redirects; HTTPS stays HTTPS. */
async function fetchHtml(raw: string, request: Fetcher): Promise<{ url: string; html: string } | null> {
  const signal = AbortSignal.timeout(10000);
  const start = new URL(raw);
  let url = start;
  for (let hop = 0; hop < 6; hop++) {
    if (!expectedHomepageRedirect(start, url) || url.protocol !== "https:" || !await publicHost(url.hostname, request, signal)) return null;
    const res = await fetchSite(request, url.href, { redirect: "manual", signal });
    if (res.status >= 300 && res.status < 400) { await res.body?.cancel(); const loc = res.headers.get("location"); if (!loc) return null; url = new URL(loc, url); continue; }
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) { await res.body?.cancel(); return null; }
    return { url: url.href, html: (await res.text()).slice(0, 600_000) };
  }
  return null;
}

/** Homepage text plus its own contact/appointment page, where phones and addresses usually are. */
export async function scrapeSite(home: string, request: Fetcher = fetch): Promise<string | null> {
  const page = await fetchHtml(home, request);
  if (!page) return null;
  let text = pageText(page.html);
  const contact = findAppointmentLink(page.html, page.url);
  if (contact) { const more = await fetchHtml(contact, request).catch(() => null); if (more) text += " " + pageText(more.html); }
  return text;
}

/** Ask up to two free OpenRouter models; models that are busy or unavailable are skipped. */
export async function askModels(r: OfficialRecord, url: string, text: string, request: Fetcher = fetch): Promise<Verdict[]> {
  const key = process.env["OPENROUTER_API_KEY"];
  if (!key) return [];
  const models = (process.env["WEBSITE_LOOKUP_MODELS"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const verdicts: Verdict[] = [];
  for (const model of models.length ? models : DEFAULT_MODELS) {
    if (verdicts.length >= 2) break;
    try {
      const res = await request("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "HTTP-Referer": "https://va-navigator.lovable.app", "X-Title": "VA Navigator" },
        body: JSON.stringify({ model, temperature: 0, messages: verifyPrompt(r, url, text) }),
      });
      if (!res.ok) { await res.body?.cancel(); continue; }
      const json = await res.json() as { choices?: { message?: { content?: string } }[] };
      const raw = json.choices?.[0]?.message?.content ?? "";
      const obj = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? "null") as Partial<Verdict> | null;
      if (!obj || typeof obj.match !== "boolean") continue;
      verdicts.push({ model, match: obj.match, phone_found: obj.phone_found === true, address_found: obj.address_found === true, ...(typeof obj.evidence === "string" ? { evidence: obj.evidence.slice(0, 200) } : {}) });
    } catch { /* model busy or timed out: try the next */ }
  }
  return verdicts;
}

export type LookupOutcome =
  | { status: "found"; url: string; verdicts: Verdict[]; official: OfficialRecord }
  | { status: "not_found" | "no_record"; official?: OfficialRecord }
  | { status: "deferred"; reason: string; official?: OfficialRecord };

/** Full lookup for one NPI provider. "deferred" means a matching page was found but no free model could answer. */
export async function lookupWebsite(npi: string, request: Fetcher = fetch): Promise<LookupOutcome> {
  const official = await npiRecord(npi, request);
  if (!official) return { status: "no_record" };
  let deferred = false;
  for (const home of await searchCandidates(official, request)) {
    const text = await scrapeSite(home, request).catch(() => null);
    if (!text || !pageHasPhone(text, official.phone) || !pageHasAddress(text, official)) continue;
    const check = await checkHomepage(home, request);
    if (check.status !== "working" || certificateUnverified(check)) continue; // must be HTTPS with a verified certificate
    const verdicts = await askModels(official, home, text, request);
    if (!verdicts.length) { deferred = true; continue; }
    if (modelsAgree(verdicts)) return { status: "found", url: home, verdicts, official };
  }
  return deferred ? { status: "deferred", reason: "Free AI models were busy", official } : { status: "not_found", official };
}

/** Weekly recheck of a search-found site: still HTTPS/verified and still shows the official phone and address. */
export async function stillMatches(home: string, official: OfficialRecord, request: Fetcher = fetch): Promise<boolean | null> {
  const text = await scrapeSite(home, request).catch(() => null);
  if (text == null) return null; // couldn't read it this week; keep it and try again next Sunday
  return pageHasPhone(text, official.phone) && pageHasAddress(text, official);
}

const DAY = 86_400_000;
/** One Sunday batch: look up websites for NPI listings that have none and are due. */
export async function lookupWebsiteBatch(limit = 5) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const { data, error } = await supabaseAdmin.from("care_options")
    .select("id, external_id, data_sources!inner(enabled)")
    .eq("va_vs_community", "community").eq("data_sources.enabled", true).in("status", ["active", "needs_review"])
    .is("provider_website", null).like("external_id", "npi-%")
    .or(`website_lookup_next.is.null,website_lookup_next.lt.${now.toISOString()}`)
    .order("website_lookup_next", { nullsFirst: true }).order("id").limit(limit);
  if (error) throw new Error(error.message);
  const counts = { looked_up: 0, found: 0, not_found: 0, deferred: 0, no_record: 0 };
  for (const row of data ?? []) {
    const outcome = await lookupWebsite(row.external_id.slice(4)).catch((e): LookupOutcome => ({ status: "deferred", reason: e instanceof Error ? e.message : "error" }));
    counts.looked_up++; counts[outcome.status]++;
    const at = new Date().toISOString();
    // Not found: try again in 4 weeks. Models busy: next Sunday.
    const next = new Date(Date.now() + (outcome.status === "deferred" ? 6 : 28) * DAY).toISOString();
    const { error: e } = await supabaseAdmin.from("care_options").update({
      website_lookup: { ...outcome, checkedAt: at }, website_lookup_at: at, website_lookup_next: next,
      ...(outcome.status === "found" ? { provider_website: outcome.url, provider_website_source: "search", homepage_checked_at: null } : {}),
    }).eq("id", row.id);
    if (e) throw new Error(e.message);
  }
  if (data?.length) await supabaseAdmin.rpc("log_validation_run", { _details: { website_lookup_batch: data.length, ...counts } });
  return { processed: data?.length ?? 0, ...counts };
}

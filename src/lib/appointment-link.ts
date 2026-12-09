/** Finds a provider's own "make an appointment" page among the links on its homepage.
 * Only links on the same site are accepted; nothing is guessed or invented. */
const STRONG = /\b(request|make|book|schedul\w*|new[- ]patient|appointment)s?\b/i;
const SCORE: [RegExp, number][] = [
  [/request[- ]an?[- ]appointment|book[- ](an?[- ])?appointment|make[- ]an?[- ]appointment|schedule[- ](an?[- ])?appointment/i, 10],
  [/appointment/i, 8], [/schedul/i, 6], [/new[- ]patient/i, 5], [/\bbook\b/i, 4], [/intake|get[- ]started|referral/i, 3], [/contact/i, 1],
];

const sameSite = (a: string, b: string) => a.replace(/^www\./, "") === b.replace(/^www\./, "");

export function findAppointmentLink(html: string, base: string): string | null {
  const baseUrl = new URL(base);
  let best: { url: string; score: number } | null = null;
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1]!.trim();
    if (/^(mailto|tel|javascript|sms):/i.test(href) || href.startsWith("#")) continue;
    let url: URL;
    try { url = new URL(href, baseUrl); } catch { continue; }
    if (!["https:", "http:"].includes(url.protocol) || !sameSite(url.hostname, baseUrl.hostname) || url.username || url.password) continue;
    url.hash = "";
    if (url.pathname === "/" && !url.search) continue;
    const text = `${m[2]!.replace(/<[^>]+>/g, " ")} ${decodeURIComponent(url.pathname).replace(/[-_/]/g, " ")}`;
    const score = SCORE.find(([re]) => re.test(text))?.[1] ?? 0;
    if (score && (score > 1 || STRONG.test(text) || /contact/i.test(text)) && (!best || score > best.score)) best = { url: url.href, score };
  }
  return best?.url ?? null;
}

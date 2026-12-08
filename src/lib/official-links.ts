// Turns official government/crisis URLs in assistant text into links; any other URL stays plain text.
const OFFICIAL_HOSTS = /(^|\.)(va\.gov|tricare\.mil|veteranscrisisline\.net|988lifeline\.org|medicare\.gov|samhsa\.gov)$/i;
const URL_RE = /https:\/\/[^\s)<>"]+/g;

export type TextPart = { text: string; href?: string };
export function splitOfficialLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    let url = m[0].replace(/[.,;:!?]+$/, "");
    const start = m.index ?? 0;
    let host = "";
    try { host = new URL(url).hostname; } catch { url = ""; }
    if (!url || !OFFICIAL_HOSTS.test(host)) continue;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, href: url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

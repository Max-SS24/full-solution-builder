import { NEED_KEYWORDS, pickNeed } from "./persona-safety";

/** Re-derive the need from user evidence, never assistant guesses in saved transcripts. */
export function recalculateNeed(current: string | null, messages: unknown): string | null {
  if (!Array.isArray(messages)) return current;
  for (const message of [...messages].reverse()) {
    if (!message || message.role !== "user" || typeof message.content !== "string") continue;
    const text: string = message.content;
    const named = Object.keys(NEED_KEYWORDS).filter((key) => NEED_KEYWORDS[key]?.said.test(text));
    if (!named.length) continue;
    const supported = current && named.includes(current) ? current : named[0] ?? null;
    return pickNeed(supported, text);
  }
  // Saved questionnaire preferences may be the only evidence of a need.
  return current;
}

export function wantsDifferentOptions(text: string): boolean {
  return /\b(different|other|alternative|new|more)\s+(care\s+)?(options|results|providers|listings)|\b(show|find|try)\s+(me\s+)?(something|someone)\s+(else|different)\b/i.test(text);
}

/** Filter before ranking/limiting, including the separately matched VA facility. */
export function excludeShown<T extends { id: string }>(rows: T[], ids: readonly string[]): T[] {
  const excluded = new Set(ids);
  return rows.filter((row) => !excluded.has(row.id));
}

/** History keeps cumulative shown IDs, so reopening cannot undo an exclusion. */
export function savedShownIds(variables: unknown, rows: { id: string }[]): string[] {
  const saved = variables && typeof variables === "object" && "shown_listing_ids" in variables
    ? variables.shown_listing_ids : null;
  const ids = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 300).slice(0, 5000) : [];
  return [...new Set([...ids, ...rows.map((row) => row.id)])];
}
/** Presentation-only contact parsing. Never send extension text to a mobile dialer. */
export function phoneContact(raw: string | null | undefined): { href: string; extension: string | null } | null {
  if (!raw) return null;
  const text = raw.trim();
  const match = /(?:[,;\s]*(?:ext(?:ension)?\.?|x|#)\s*[:.]?\s*(\d+))\s*$/i.exec(text);
  const base = (match ? text.slice(0, match.index) : text).trim();
  if (!/^\+?[\d\s().-]+$/.test(base)) return null;
  const number = base.replace(/[^\d+]/g, "");
  const digits = number.replace(/^\+/, "");
  if (digits.length < 7 || digits.length > 15) return null;
  const normalized = digits.length === 10 && !number.startsWith("+") ? `+1${digits}` : number;
  return { href: `tel:${normalized}`, extension: match?.[1] ?? null };
}

/** Structured facts keep numeric/origin rules separate from their display wording. */
export function careDistanceFacts(miles: number | null | undefined, location: string | null | undefined, estimated = false) {
  if (miles == null || !Number.isFinite(miles) || miles < 0 || !location?.trim()) return null;
  return { miles: Number(miles.toFixed(1)), origin: location.trim(), basis: "area-center" as const, method: "straight-line" as const, estimated };
}

/** All search distances are area-center estimates, never road miles from a user's address. */
export function careDistance(miles: number | null | undefined, location: string | null | undefined, estimated = false): string | null {
  const facts = careDistanceFacts(miles, location, estimated);
  if (!facts) return null;
  return `About ${facts.miles.toFixed(1)} straight-line miles from the center of ${facts.origin}${facts.estimated ? " (ZIP-center estimate)" : ""} — not driving distance`;
}

const CRITERIA = ["location", "distance_miles", "care_format", "care_type", "need", "payment", "va_vs_community", "va_applied", "va_registered", "va_facility"] as const;
type Criteria = Partial<Record<(typeof CRITERIA)[number], string | number | null>>;
const normalize = (value: string | number | null | undefined) => typeof value === "string" ? value.trim().toLowerCase() : value ?? null;

/** Compare against the last search, not display copy or assistant words. */
export function careCriteriaChanged(before: Criteria | null, after: Criteria, ignoreFacility = false): boolean {
  if (!before) return false;
  return CRITERIA.some((key) => (!ignoreFacility || key !== "va_facility") && normalize(before[key]) !== normalize(after[key]));
}
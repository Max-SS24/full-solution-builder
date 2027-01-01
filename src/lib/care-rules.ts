// Pure business rules shared by analytics and the weekly care-option check.
import type { CareResult } from "./navigator.functions";
import { communityHomepage } from "./care-links";

export const ACTIVE_WINDOW_DAYS = 30;

/** A user is "active" when they signed in within the last 30 days. */
export function isActiveUser(lastSignIn: string | Date | null, now: Date = new Date()): boolean {
  if (!lastSignIn) return false;
  const t = new Date(lastSignIn).getTime();
  return now.getTime() - t <= ACTIVE_WINDOW_DAYS * 86_400_000;
}

export type OptionStatus = "active" | "needs_review" | "removed";

/** Weekly check: found → active; first miss → needs_review; second miss in a row → removed. */
export function nextStatus(found: boolean, current: OptionStatus): OptionStatus {
  if (found) return "active";
  return current === "active" ? "needs_review" : "removed";
}

export const isVaKind = (kind: string) => kind.includes("VA") || kind === "Vet Center";

export type CareOptionRow = {
  source_id: string; external_id: string; name: string; kind: string; city: string | null; state: string | null;
  va_vs_community: "va" | "community"; insurance: string[]; formats: string[]; needs: string[]; care_types: string[];
  veteran_focus: boolean; phone: string | null; website: string; provider_website: string | null; bio: string | null;
  lat?: number; lon?: number; geo_estimated?: boolean;
};

export function toOptionRow(r: CareResult, sourceId: string): CareOptionRow {
  return {
    source_id: sourceId, external_id: r.id, name: r.name, kind: r.kind, city: r.city, state: r.state,
    va_vs_community: isVaKind(r.kind) ? "va" : "community", insurance: r.payment, formats: r.formats, needs: r.needs,
    care_types: r.care_types, veteran_focus: r.veteran_focus, phone: r.phone, website: r.source_url, provider_website: communityHomepage(r), bio: r.bio ?? null,
    ...(r.lat != null && r.lon != null ? { lat: r.lat, lon: r.lon, geo_estimated: !!r.geo_estimated } : {}),
  };
}

/** No location from the person: the search falls back to a default area, so never show miles from a place they didn't name. */
export function hideUnaskedDistances<T extends { distance_miles?: number | null }>(rows: T[], locationGiven: boolean): T[] {
  return locationGiven ? rows : rows.map((r) => ({ ...r, distance_miles: null }));
}

/** Distances are shown for in-person care when the person gave a location. */
export function wantsDistance(v: { location: string | null; care_format: string | null }): boolean {
  return !!v.location && v.care_format === "in-person";
}

/** Adds rounded straight-line miles from the origin to every listing that has a map position. */
export function withDistances<T extends { lat?: number | null; lon?: number | null; distance_miles?: number | null }>(rows: T[], origin: { lat: number; lon: number }): T[] {
  return rows.map((r) => r.lat != null && r.lon != null ? { ...r, distance_miles: Math.round(milesBetween(origin, { lat: r.lat, lon: r.lon }) * 10) / 10 } : r);
}

/** Straight-line miles between two points (haversine). */
export function milesBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 3958.8, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * ZIP-center estimates come from a public map service that occasionally misplaces a ZIP code.
 * Keep one only when it is plausible: within 75 miles for a listing in the searched city,
 * within 300 miles for a listing in the searched territory. Otherwise no miles are shown.
 */
export function plausibleZipEstimate(listing: { city?: string | null; state?: string | null }, location: string | null, miles: number): boolean {
  if (!Number.isFinite(miles)) return false;
  const [city = "", state = ""] = (location ?? "").split(",").map((x) => x.trim().toLowerCase());
  const sameState = !!state && (listing.state ?? "").trim().toLowerCase() === state;
  if (sameState && !!city && (listing.city ?? "").trim().toLowerCase() === city) return miles <= 75;
  if (sameState && ["pr", "gu", "vi", "as", "mp"].includes(state)) return miles <= 300;
  return true;
}

/** Nearest first; listings without a known distance go last. */
export function sortByDistance<T extends { distance_miles?: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.distance_miles ?? Infinity) - (b.distance_miles ?? Infinity));
}

export type ReviewReason = "page_missing" | "contact_changed" | null;
export const CONTACT_FLAG_DAYS = 7;

/** Why a VA listing needs review: page missing wins; changed contact details stay flagged for a week. */
export function reviewReason(status: string, contactChangedAt: string | null, now: Date = new Date()): ReviewReason {
  if (status === "needs_review") return "page_missing";
  if (contactChangedAt && now.getTime() - new Date(contactChangedAt).getTime() <= CONTACT_FLAG_DAYS * 86_400_000) return "contact_changed";
  return null;
}

/** VA.gov facility / Vet Center page URLs in a sitemap that aren't saved yet. */
export function newFacilityUrls(sitemapXml: string, known: Set<string>): string[] {
  const urls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim().replace(/\/?$/, "/"));
  return [...new Set(urls)].filter((u) => /^https:\/\/www\.va\.gov\/([^/]+\/locations\/[^/]+|[^/]+-vet-center)\/$/.test(u) && !known.has(u));
}

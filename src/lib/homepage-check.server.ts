import { communityHomepage } from "./care-links";
import { BLOCKED_REASON, BROWSER_HEADERS, blockedStatus, checkerSideReason, expectedHomepageRedirect, fetchSite, finalHomepageSafe, isCertificateStatus, publicIpv4, type HomepageCheck } from "./homepage-check";
import type { CareResult } from "./navigator.functions";

type Fetcher = typeof fetch;
export { BROWSER_HEADERS };

/** Resolve through a fixed public service; refuse nonpublic addresses before any provider request. */
export async function publicHost(host: string, request: Fetcher, signal: AbortSignal): Promise<boolean> {
  const response = await request(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`, { signal });
  if (!response.ok) return false;
  const data = await response.json() as { Answer?: { type: number; data: string }[] };
  const ips = data.Answer?.filter((a) => a.type === 1).map((a) => a.data) ?? [];
  return ips.length > 0 && ips.every(publicIpv4);
}

/** Check only source-supplied links. Do not follow an unfamiliar domain or interpret page contents. */
export async function checkHomepage(raw: string, request: Fetcher = fetch): Promise<HomepageCheck> {
  const checkedAt = new Date().toISOString();
  const result = (status: HomepageCheck["status"], redirectedTo?: string, reason?: string, blocked?: boolean): HomepageCheck => ({ status, checkedAt, ...(redirectedTo ? { redirectedTo } : {}), ...(reason ? { reason } : {}), ...(blocked ? { blocked } : {}) });
  const signal = AbortSignal.timeout(10000);
  try {
    let url = new URL(raw);
    const original = url;
    const visited = new Set<string>();
    for (let hop = 0; hop < 6; hop++) {
      if (visited.has(url.href)) return result("unexpected_redirect");
      visited.add(url.href);
      if (!expectedHomepageRedirect(original, url)) return result("unexpected_redirect", url.hostname);
      if (!await publicHost(url.hostname, request, signal)) return result("unconfirmed", undefined, "Website address could not be found on the public internet");
      const response = await fetchSite(request, url.href, { redirect: "manual", signal });
      await response.body?.cancel();
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return result("unexpected_redirect");
        const next = new URL(location, url);
        if (!expectedHomepageRedirect(original, next)) return result("unexpected_redirect", `${next.hostname}`);
        url = next;
        continue;
      }
      if (!finalHomepageSafe(original, url)) return result("unexpected_redirect", url.hostname, "Secure link ends on an insecure page");
      if (response.ok) return result("working");
      const checkerSide = checkerSideReason(response.status);
      if (checkerSide) return { ...result("unconfirmed", undefined, checkerSide, response.status === 520), ...(isCertificateStatus(response.status) ? { certificate: "unverified" as const } : {}) };
      if ([404, 410].includes(response.status) || response.status >= 500) return result("unavailable");
      if (blockedStatus(response.status, response.headers)) return result("unconfirmed", undefined, BLOCKED_REASON, true);
      return result("unconfirmed", undefined, `Site refused the check (${response.status})`); // Does not prove the site is down.
    }
    return result("unexpected_redirect");
  } catch { return result("unconfirmed", undefined, "Site did not respond in time"); }
}

export async function checkCommunityHomepages<T extends CareResult>(rows: T[]): Promise<(T & { homepageCheck?: HomepageCheck })[]> {
  const checks = new Map<string, Promise<HomepageCheck>>();
  return Promise.all(rows.map(async (row) => {
    const homepage = communityHomepage(row);
    if (!homepage) return row;
    let check = checks.get(homepage);
    if (!check) { check = checkHomepage(homepage); checks.set(homepage, check); }
    return { ...row, homepageCheck: await check };
  }));
}

/** Save live search checks on the provider so admin alerts can clear when a newer check passes. */
export async function saveLiveHomepageChecks(rows: (CareResult & { homepageCheck?: HomepageCheck | undefined })[]) {
  const checked = rows.flatMap((r) => { const url = communityHomepage(r); return url && r.homepageCheck ? [{ id: r.id, url, check: r.homepageCheck }] : []; });
  if (!checked.length) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await Promise.all(checked.map(async ({ id, url, check }) => {
    const { error } = await supabaseAdmin.from("care_options")
      .update({ homepage_check: { url, ...check }, homepage_checked_at: check.checkedAt })
      .eq("external_id", id).eq("va_vs_community", "community");
    if (error) console.error("[homepage] save live check", error.message);
  }));
}

/** Read the provider's homepage (public addresses only, same site) and find its own appointment or contact page,
 * then check that page the same way as the homepage. Returns null when the homepage links none. */
export async function discoverAppointmentPage(homepage: string, request: Fetcher = fetch): Promise<{ url: string; check: HomepageCheck } | null> {
  const { findAppointmentLink } = await import("./appointment-link");
  const signal = AbortSignal.timeout(10000);
  try {
    let url = new URL(homepage);
    for (let hop = 0; hop < 6; hop++) {
      if (!expectedHomepageRedirect(new URL(homepage), url) || !await publicHost(url.hostname, request, signal)) return null;
      const response = await fetchSite(request, url.href, { redirect: "manual", signal });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        const location = response.headers.get("location");
        if (!location) return null;
        url = new URL(location, url);
        continue;
      }
      if (!response.ok || !(response.headers.get("content-type") ?? "").includes("html")) { await response.body?.cancel(); return null; }
      const html = (await response.text()).slice(0, 600_000);
      const link = findAppointmentLink(html, url.href);
      return link ? { url: link, check: await checkHomepage(link, request) } : null;
    }
    return null;
  } catch (e) { console.error("[appointment] discover", e instanceof Error ? e.message : e); return null; }
}

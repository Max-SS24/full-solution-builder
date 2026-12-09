import { communityHomepage } from "./care-links";
import { checkHomepage, discoverAppointmentPage } from "./homepage-check.server";
import { checkCommunityCare } from "./community-care-check.server";
import { certificateUnverified } from "./homepage-check";
import { stillMatches } from "./website-lookup.server";

/** Each Sunday, attempt every saved community homepage once, in bounded batches.
 * Website failures never change the care listing's status or last_validated date.
 */
export async function validateCommunityHomepageBatch(limit = 40) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const week = new Date();
  week.setUTCDate(week.getUTCDate() - week.getUTCDay());
  week.setUTCHours(0, 0, 0, 0);
  const { data, error } = await supabaseAdmin.from("care_options")
    .select("id, external_id, name, city, state, kind, website, provider_website, provider_website_source, website_lookup, data_sources!inner(enabled, name, connector)")
    .eq("va_vs_community", "community").eq("data_sources.enabled", true)
    .in("status", ["active", "needs_review"])
    .or(`homepage_checked_at.is.null,homepage_checked_at.lt.${week.toISOString()},care_checked_at.is.null,care_checked_at.lt.${week.toISOString()}`)
    .order("homepage_checked_at", { nullsFirst: true }).order("id").limit(limit);
  if (error) throw new Error(error.message);

  const checks = new Map<string, ReturnType<typeof checkHomepage>>();
  const counts = { homepages_checked: 0, working: 0, unavailable: 0, unexpected_redirect: 0, unconfirmed: 0, no_homepage: 0, appointment_pages: 0, found_sites_dropped: 0 };
  const rows = data ?? [];
  for (let start = 0; start < rows.length; start += 3) await Promise.all(rows.slice(start, start + 3).map(async (row) => {
    const url = communityHomepage({ ...row, source_url: row.website });
    let outcome: (import("./homepage-check").HomepageCheck & { url: string }) | null = null;
    if (url) {
      let pending = checks.get(url);
      if (!pending) { pending = checkHomepage(url); checks.set(url, pending); }
      const check = await pending;
      counts.homepages_checked++;
      counts[check.status]++;
      outcome = { url, ...check };
    } else counts.no_homepage++;
    // Sites found by web search (not an official source) must still show the official phone + address and keep a verified certificate.
    let dropFound = false;
    if (url && row.provider_website_source === "search") {
      const official = (row.website_lookup as { official?: import("./website-lookup").OfficialRecord } | null)?.official;
      if (outcome && certificateUnverified(outcome)) dropFound = true;
      else if (outcome?.status === "working" && official) dropFound = (await stillMatches(url, official)) === false;
      else if (!official) dropFound = true;
      if (dropFound) counts.found_sites_dropped++;
    }
    // Re-find the appointment page on the provider's own site each week; it can move or disappear.
    const appointment = url && outcome?.status === "working" ? await discoverAppointmentPage(url) : null;
    if (appointment) counts.appointment_pages++;
    const care = await checkCommunityCare(row);
    const { error: historyError } = await supabaseAdmin.from("community_check_history").upsert({
      care_option_id: row.id, week_start: week.toISOString().slice(0, 10), checked_at: care.checkedAt,
      provider_name: row.name, city: row.city, state: row.state, homepage_url: url,
      homepage_status: outcome?.status ?? "no_homepage", redirected_to: outcome?.redirectedTo ?? null,
      appointment_url: appointment?.url ?? null, appointment_status: appointment?.check.status ?? null,
      care_status: care.status, care_reason: care.reason, source_url: row.website,
    }, { onConflict: "care_option_id,week_start" });
    if (historyError) throw new Error(historyError.message);
    const { error: writeError } = await supabaseAdmin.from("care_options").update({
      homepage_check: outcome,
      // Keep the last appointment link when the site couldn't be read this week; drop it only when the homepage now works without one.
      ...(appointment ? { appointment_url: appointment.url, appointment_check: { url: appointment.url, ...appointment.check } } : outcome?.status === "working" || !url ? { appointment_url: null, appointment_check: null } : {}),
      ...(dropFound ? { provider_website: null, provider_website_source: null, appointment_url: null, appointment_check: null, website_lookup_next: null } : {}),
      homepage_checked_at: outcome?.checkedAt ?? new Date().toISOString(),
      care_check: care, care_checked_at: care.checkedAt,
      ...(care.status === "listed" ? { last_validated: care.checkedAt.slice(0, 10) } : {}),
      ...(care.status === "inactive_registration" ? { status: "needs_review", review_reason: "inactive_registration" } : {}),
    }).eq("id", row.id);
    if (writeError) throw new Error(writeError.message);
  }));
  if (data?.length) {
    const { error: logError } = await supabaseAdmin.rpc("log_validation_run", { _details: { community_homepage_batch: data.length, ...counts } });
    if (logError) throw new Error(logError.message);
  }
  return { processed: data?.length ?? 0, ...counts };
}
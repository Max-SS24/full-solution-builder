import { SEARCH_SITE_DISCLAIMER } from "@/lib/website-lookup";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CallLink } from "@/components/CallLink";
import { careDistance } from "@/lib/care-display";
import { communityHomepage } from "@/lib/care-links";
import { isVaKind } from "@/lib/care-rules";
import { needMatch, contactMethods } from "@/lib/persona-safety";
import { sourceLinkFor, verifiedSourceLabel } from "@/lib/result-source";
import { HOURS_NOTICE } from "@/lib/va-hours";
import type { RecheckedCareResult } from "@/lib/reopened-care";

const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export function CareResultCard({ result: r, need, location, messaging, observe, compact = false, selected = false, onSelect }: {
  result: RecheckedCareResult; need: string | null; location: string | null; messaging: boolean;
  observe: (element: HTMLElement) => void;
  compact?: boolean; selected?: boolean; onSelect?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const match = needMatch(need, r);
  const distance = careDistance(r.distance_miles, location, r.geo_estimated);
  const homepage = communityHomepage(r);
  const source = sourceLinkFor(r);
  const unavailable = r.reopenCheck?.status === "unavailable";
  const unconfirmed = r.reopenCheck?.status === "unconfirmed" || r.review === "page_missing";
  const contacts = messaging ? contactMethods(r) : null;
  const old = Math.floor((Date.now() - new Date(r.last_checked).getTime()) / 86400000) > 7;
  const status = unavailable ? "Saved listing unavailable" : unconfirmed || !r.verified ? "Source not confirmed" : "Source listing checked";
  const ring = selected ? " ring-4 ring-sky ring-offset-2" : "";
  if (compact && !expanded) return (
    <article ref={(element) => { if (element) observe(element); }} data-care-option-key={`${r.source_name}|${r.id}`} onClickCapture={onSelect} onFocusCapture={onSelect}
      aria-label={r.name} className={`grid min-w-0 gap-2 rounded-[20px] border-[3px] border-ink bg-paper p-4 shadow-hard${ring}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <span className={`rounded-full px-2.5 py-0.5 uppercase ${isVaKind(r.kind) ? "bg-minttint" : "bg-plumtint"}`}>{r.kind}</span>
        <span className="rounded-full border-2 border-ink bg-soft px-2 py-0.5">{status}</span>
      </div>
      <h3 className="font-display text-lg font-bold leading-tight">{r.name}</h3>
      <p className="text-sm">📍 {[r.city, r.state].filter(Boolean).join(", ")} · {r.formats.join(" & ")}</p>
      {distance && <p className="text-xs font-semibold text-ink/75">{distance}</p>}
      {match && <p className={`border-l-4 border-ink px-2 py-1 text-xs font-semibold ${match.matched ? "bg-minttint" : "bg-soft"}`}>
        {match.matched ? `Matches your need: ${match.label}` : `Not listed for ${match.label} — call to ask`}
      </p>}
      <p className="text-xs text-ink/75">Appointments and coverage not confirmed. Check with the facility.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {!unavailable && r.phone && <CallLink phone={r.phone} />}
        <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal border-2 border-ink" aria-expanded={false} onClick={() => setExpanded(true)}>Show full details</Button>
      </div>
    </article>
  );
  return (
    <article ref={(element) => { if (element) observe(element); }} data-care-option-key={`${r.source_name}|${r.id}`} onClickCapture={onSelect} onFocusCapture={onSelect} className={`flex min-w-0 flex-col rounded-[26px] border-[3px] border-ink bg-paper shadow-hard-lg${ring}`}>
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className={`rounded-full px-3 py-1 uppercase ${isVaKind(r.kind) ? "bg-minttint" : "bg-plumtint"}`}>{r.kind}</span>
          <span className={`rounded-full border-2 border-ink px-2 py-1 ${r.verified && !unavailable && !unconfirmed ? "bg-minttint" : "bg-soft"}`}>
            {status}
          </span>
        </div>
        {compact && <Button type="button" variant="link" className="h-auto min-h-11 p-0" aria-expanded onClick={() => setExpanded(false)}>Show less</Button>}
        <h3 className="font-display text-xl font-bold leading-tight">{r.name}</h3>
        <p className="text-sm font-medium">📍 {[r.city, r.state].filter(Boolean).join(", ")} · {r.formats.join(" & ")}</p>
        {distance && <p className="text-xs font-semibold text-ink/75">{distance}</p>}
        {match && <p className={`border-l-4 border-ink px-3 py-2 text-sm font-semibold ${match.matched ? "bg-minttint" : "bg-soft"}`}>
          {match.matched ? `Matches your need: ${match.label} (named in this listing)` : `Not listed for ${match.label} — call or check the official page to ask`}
        </p>}
        {r.reopenCheck && <p className="text-xs font-semibold">
          {r.reopenCheck.status === "confirmed" ? "Listing confirmed in its official source" : r.reopenCheck.reason === "certificate" ? "Removed: this provider's website security certificate couldn't be verified. Search again for current options." : unavailable ? "No longer available in the enabled directory, or its official page is missing. Search again for current options." : "Could not confirm this listing right now. Call before relying on it."}
          {" · "}{r.reopenCheck.link === "working" ? "Official link works" : r.reopenCheck.link === "broken" ? "Official link is broken" : "Link not confirmed"}
          {" · Checked "}{day(r.reopenCheck.checkedAt)}
        </p>}
        {!r.reopenCheck && r.review && <p className="border-l-4 border-ink bg-sun p-2 text-xs font-semibold">
          {r.review === "page_missing" ? "VA.gov page needs review — call to confirm." : "Contact details recently changed on VA.gov — review before using them."}
        </p>}
        {contacts && <p className="text-xs font-semibold">Ways to reach them (confirmed): {contacts.confirmed.length ? contacts.confirmed.join(" · ") : "none on file"}. {contacts.note}</p>}
        <p className="text-xs font-semibold text-ink/75">Appointments, specific services and coverage are not confirmed. Check with the facility; VA community care may need authorization.</p>
        {!unavailable ? <div className="grid gap-2">
          {r.phone && <CallLink phone={r.phone} />}
          {!isVaKind(r.kind) && homepage && r.appointment_url && <Button asChild className="h-auto min-h-11 whitespace-normal border-2 border-ink bg-sun text-ink hover:bg-sun/80">
            <a href={r.appointment_url} target="_blank" rel="noopener noreferrer">{/contact/i.test(r.appointment_url) ? "Contact page" : "Appointment page"} on provider's site<ExternalLink aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
          </Button>}
          {!isVaKind(r.kind) && (homepage ? <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal border-2 border-ink">
            <a href={homepage} target="_blank" rel="noopener noreferrer">Visit provider website<ExternalLink aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
          </Button> : <p className="text-xs text-ink/75">Provider website not listed by the source.{r.phone ? " Call the office for its website." : ""}</p>)}
          {!isVaKind(r.kind) && homepage && r.provider_website_source === "search" && <p className="border-l-4 border-ink bg-sun p-2 text-xs font-semibold">{SEARCH_SITE_DISCLAIMER}</p>}
          {!isVaKind(r.kind) && r.homepageCheck && <p className={`border-l-4 border-ink p-2 text-xs font-semibold ${r.homepageCheck.status === "working" ? "bg-minttint" : "bg-sun"}`}>
            {r.homepageCheck.status === "working" ? "Provider website works" : r.homepageCheck.status === "unavailable" ? "Provider website unavailable. Call the office; this does not mean care is unavailable." : r.homepageCheck.status === "unexpected_redirect" ? `Unexpected website redirect${r.homepageCheck.redirectedTo ? ` to ${r.homepageCheck.redirectedTo}` : ""}. Confirm the website with the office before using it.` : "Website could not be confirmed (it may block automated checks). Call the office to confirm."}
            <span className="mt-1 block">Website checked: {new Date(r.homepageCheck.checkedAt).toLocaleString()}</span>
          </p>}
          {source ? <Button asChild className="h-auto min-h-11 whitespace-normal">
            <a href={source} target="_blank" rel="noopener noreferrer">View original source<ExternalLink aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
          </Button> : <p className="text-xs font-semibold text-ink/75">No source link available for this listing.</p>}
        </div> : <p className="text-sm font-bold">This saved option is unavailable. Ask the chat for fresh matches.</p>}
        <p className="text-xs text-ink/75">
          {r.freshness === "live" ? "Source checked today" : `${old ? "May be out of date" : "Saved source check"} · ${day(r.last_checked)}`}
        </p>
      </div>
      <details className="mt-auto border-t-[3px] border-ink p-5 text-sm">
        <summary className="min-h-11 cursor-pointer font-bold">Services, hours & source details</summary>
        <div className="mt-3 space-y-3 text-ink/75">
          <p>🩺 {r.needs.join(", ")} · {r.care_types.join(", ")}</p>
          <p>💳 {r.payment.length ? r.payment.join(", ") : "Insurance not listed by the source"}</p>
          {r.veteran_focus && <p>🎖️ Veteran-experienced (per source)</p>}
          {r.bio && <p>{r.bio}</p>}
          {r.hours && <p>🕒 {r.hours}<span className="mt-1 block text-xs">{HOURS_NOTICE}</span></p>}
          {!r.hours && <p>Hours not supplied — contact the facility before you go.</p>}
          {r.payment.length === 0 && <div>
            <p className="font-bold">How to confirm your insurance</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Call the office and ask: “Are you in-network for my plan?” Have your member ID ready.</li>
              <li>Call member services on your insurance card or use your plan's provider search.</li>
              <li>TRICARE: check <a href="https://tricare.mil/FindDoctor" target="_blank" rel="noreferrer" className="underline">tricare.mil/FindDoctor</a>. For VA community care, ask VA to confirm authorization and network participation.</li>
            </ol>
            {r.source_url.includes("npiregistry") && <a className="mt-3 block underline" target="_blank" rel="noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(`${r.name} ${r.city ?? ""} ${r.state ?? ""} insurance accepted`)}`}>Look up this clinician’s practice<span className="sr-only"> (opens in a new tab)</span></a>}
          </div>}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
            <dt>Source:</dt><dd>{verifiedSourceLabel(r)}</dd>
            {r.care_checked_at && r.care_checked_at.slice(0, 10) > r.last_checked ? <>
              <dt>Last checked:</dt><dd>{day(r.care_checked_at)}{r.care_check_status !== "listed" && " (not confirmed, call to confirm)"}</dd>
              <dt>Last confirmed:</dt><dd>{day(r.last_checked)}</dd>
            </> : <><dt>Last checked:</dt><dd>{day(r.last_checked)}</dd></>}
          </dl>
        </div>
      </details>
    </article>
  );
}
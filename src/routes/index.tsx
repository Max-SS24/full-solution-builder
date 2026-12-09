import { HOURS_NOTICE } from "@/lib/va-hours";
import { mergeSearchPrefs } from "@/lib/result-source";
import type { TerritoryHelp } from "@/lib/territory-guidance";
import { OfficialLinkText } from "@/components/OfficialLinkText";
import { createFileRoute } from "@tanstack/react-router";
import { guestId, guestNotice, guestLimitReply } from "@/lib/guest-limit";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, useEffect } from "react";
import { chatTriggerKey, handleDialogKeys } from "@/lib/dialog-keys";
import { supabase } from "@/integrations/supabase/client";
import { navigate, dangerOf, type VaStatus, type CareResult, type Variables } from "@/lib/navigator.functions";
import { SiteHeader, CrisisBar } from "@/components/SiteHeader";
import { useAccount } from "@/hooks/useAccount";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { ProviderMatcher } from "@/components/ProviderMatcher";
import { isClearYes, isClearNo, needMatch, medicalEmergencyOf } from "@/lib/persona-safety";
import { wantsDifferentOptions } from "@/lib/chat-continuity";
import { VA_GUIDE_CHECKED, guideFor, type VaStage } from "@/lib/va-guide";
import { reopenCareSearch, replaceSavedCare } from "@/lib/reopened-care.functions";
import { unavailableOptions } from "@/lib/reopened-care";
import { Button } from "@/components/ui/button";
import type { RecheckedCareResult } from "@/lib/reopened-care";
import { CareCard } from "@/components/CareCard";
import { useCareCard } from "@/components/CareCardContext";
import { GuestSearchCounter } from "@/components/GuestSearchCounter";
import { updateGuestCounter } from "@/lib/guest-counter";
import { careCriteriaChanged } from "@/lib/care-display";
import { CareResultCard } from "@/components/CareResultCard";
import { CallLink } from "@/components/CallLink";
import { ResultsTabs, SectionRail } from "@/components/ResultsTabs";
import { communitySteps, onlineContacts } from "@/lib/community-steps";
import { PortalMessageDraft } from "@/components/PortalMessageDraft";
import { useVisualViewportVars } from "@/hooks/useVisualViewport";
import { isVaKind } from "@/lib/care-rules";
import { careDistance } from "@/lib/care-display";
import { describeScreen, isScreenQuestion, isScreenPointer, screenSummary, type ResultsFilter, type ResultsTab, type ScreenContext, type ScreenFocus } from "@/lib/screen-context";

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: "Veteran Mental Health Care Finder | VA & Community Options" },
      { name: "description", content: "Find nearby VA clinics, Vet Centers and community providers for PTSD, depression, anxiety and substance use. Free and source-linked, no sign-in needed." },
      { property: "og:title", content: "Veteran Mental Health Care Finder | VA Navigator" },
      { property: "og:description", content: "Plain-language search for VA and community mental-health care, with sources shown." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: "https://va-navigator.lovable.app/" },
    ],
    links: [{ rel: "canonical", href: "https://va-navigator.lovable.app/" }],
  }),
  validateSearch: (s: Record<string, unknown>): { h?: string } => (typeof s["h"] === "string" ? { h: s["h"] } : {}),
  component: Home,
});

type Msg = { role: "user" | "assistant"; content: string; section?: ResultsTab };
const SECTION_INTRO: Record<ResultsTab, string> = {
  options: "Here are your care options.",
  steps: "Here are your next steps.",
  card: "Here's your Care Card and appointment prep.",
};

const VAR_LABELS: { key: keyof Variables; icon: string; label: string }[] = [
  { key: "location", icon: "📍", label: "Location" },
  { key: "distance_miles", icon: "📏", label: "Distance" },
  { key: "care_format", icon: "📡", label: "Format" },
  { key: "care_type", icon: "🗂️", label: "Care type" },
  { key: "need", icon: "🩺", label: "Need" },
  { key: "payment", icon: "💳", label: "Payment" },
  { key: "va_vs_community", icon: "🏥", label: "VA / community" },
];
const VA_LABELS: { key: keyof Variables; label: string }[] = [
  { key: "va_applied", label: "Applied for VA care" },
  { key: "va_registered", label: "Registered VA patient" },
  { key: "va_facility", label: "VA facility" },
];
type NavOut = Awaited<ReturnType<typeof navigate>>;
const FILTERS: { id: ResultsFilter; label: string }[] = [
  { id: "all", label: "All" }, { id: "va", label: "VA" }, { id: "community", label: "Community" }, { id: "telehealth", label: "Telehealth" },
];
function inFilter(r: CareResult, f: ResultsFilter) {
  if (f === "va") return isVaKind(r.kind);
  if (f === "community") return !isVaKind(r.kind);
  if (f === "telehealth") return r.formats.some((x) => /tele|video|virtual|online|phone/i.test(x));
  return true;
}

function Home() {
  const run = useServerFn(navigate);
  const { user, prefs, savePrefs } = useAccount();
  const [focused, setFocused] = useState(false);
  const sendRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const focusResults = useRef(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Return keyboard focus to the chat when the message box closes.
    if (wasOpen.current && !focused && !focusResults.current) sendRef.current?.focus();
    wasOpen.current = focused;
  }, [focused]);
  const trapDialogKeys = (e: React.KeyboardEvent<HTMLDivElement>) => handleDialogKeys(e, e.currentTarget, () => setFocused(false));
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: "Hi, I'm here to help you find care. Tell me what's going on and where you are, in your own words." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [vars, setVars] = useState<Variables | null>(null);
  const [results, setResults] = useState<RecheckedCareResult[] | null>(null);
  const shownIds = useRef(new Set<string>());
  const reopenSearch = useServerFn(reopenCareSearch);
  const replaceCare = useServerFn(replaceSavedCare);
  const [replacementOffer, setReplacementOffer] = useState<RecheckedCareResult[]>([]);
  const [replacing, setReplacing] = useState(false);
  const replacementViews = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => replacementViews.current?.disconnect(), []);
  const [checkingSaved, setCheckingSaved] = useState(false);
  const [savedCheckNote, setSavedCheckNote] = useState<string | null>(null);
  const [crisis, setCrisis] = useState(false);
  const [danger, setDanger] = useState<"self" | "others" | null>(null);
  const [vaGuide, setVaGuide] = useState(false);
  const [vaStage, setVaStage] = useState<VaStage | null>(null);
  const [facilityUnknown, setFacilityUnknown] = useState(false);
  const [myFacility, setMyFacility] = useState<NavOut["myFacility"]>(null);
  const { setCard } = useCareCard();

  const [pending, setPending] = useState<NavOut | null>(null);
  const [medical, setMedical] = useState(false);
  const [officialResources, setOfficialResources] = useState<NavOut["officialResources"]>([]);
  const [messaging, setMessaging] = useState(false);
  const [quiz, setQuiz] = useState<Record<string, string>>({});
  useEffect(() => { try { setQuiz(JSON.parse(sessionStorage.getItem("van_quiz") ?? "{}")); } catch { /* none */ } }, []);
  const [tHelp, setTHelp] = useState<TerritoryHelp | null>(null);
  const [vaStatus, setVaStatus] = useState<VaStatus>(null);
  const [vaCheckedAt, setVaCheckedAt] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [privateMode, setPrivateMode] = useState(false);
  useEffect(() => { setPrivateMode(localStorage.getItem("van_private") === "1"); }, []);
  function setPrivate(v: boolean) { setPrivateMode(v); localStorage.setItem("van_private", v ? "1" : "0"); }
  const visibleResults = busy && !replacing ? null : results;
  const unmatchedNeed = visibleResults?.[0] && vars?.need && !visibleResults.some((r) => needMatch(vars.need, r)?.matched)
    ? needMatch(vars.need, visibleResults[0]) : null;
  const [tab, setTab] = useState<ResultsTab>("options");
  const [filter, setFilter] = useState<ResultsFilter>("all");
  const [view, setView] = useState<"compact" | "detailed">("compact");
  const [focus, setFocus] = useState<ScreenFocus | null>(null);
  const workspace = !!visibleResults?.length;
  const shownResults = (visibleResults ?? []).filter((r) => inFilter(r, filter));
  const guideSteps = vaGuide ? guideFor(vaStage, facilityUnknown) : [];
  const stepCount = guideSteps.length + (myFacility ? 1 : 0);
  const screen: ScreenContext | null = workspace ? {
    tab, filter, focus,
    visible: tab === "options" ? shownResults.map((r) => r.name) : [],
    steps: tab === "steps" ? [...guideSteps.map((s) => s.title), ...communitySteps(visibleResults ?? [], false).map((s) => s.title)] : [],
    facility: tab === "steps" && myFacility ? myFacility.name : null,
  } : null;
  const viewing = !focus ? (tab === "options" ? `${shownResults.length} care options` : tab === "steps" ? "Next steps" : "Care Card & prep")
    : focus.type === "provider" || focus.type === "facility" ? focus.name : focus.type === "step" ? `Step ${focus.number}: ${focus.title}` : focus.type === "care_card" ? "Your Care Card" : "Appointment prep";
  function selectProvider(r: CareResult) {
    const m = needMatch(vars?.need ?? null, r);
    setFocus({ type: "provider", name: r.name, kind: r.kind, place: [r.city, r.state].filter(Boolean).join(", "), phone: r.phone ?? null, payment: r.payment,
      distance: careDistance(r.distance_miles, vars?.location ?? null, r.geo_estimated),
      verified: r.verified, website: !!r.provider_website && r.homepageCheck?.status === "working",
      match: m ? (m.matched ? `Its listing names your need, ${m.label}` : `Its listing doesn't name ${m.label}, so call to ask`) : null });
  }
  function askScreen() {
    setMessages((m) => [...m, { role: "user", content: `What am I looking at? (${viewing})` }, { role: "assistant", content: describeScreen(screen) }]);
  }
  useVisualViewportVars();
  const chatTopRef = useRef<HTMLDivElement>(null);
  const resultsAnchor = useRef<HTMLDivElement>(null);
  const lastSection = (() => { for (let i = messages.length - 1; i >= 0; i--) { const sec = messages[i]?.section; if (sec) return { i, sec }; } return null; })();
  // Results show once, inside the chat, right after the newest section message (or the latest reply for reopened chats).
  const resultsAt = workspace ? (lastSection?.i ?? messages.length - 1) : -1;
  function openSection(t: ResultsTab) {
    setTab(t); setFocus(t === "card" ? { type: "care_card" } : null);
    if (lastSection?.sec !== t) setMessages((m) => [...m, { role: "assistant", content: SECTION_INTRO[t], section: t }]);
    requestAnimationFrame(() => resultsAnchor.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  }
  const community = communitySteps(visibleResults ?? [], vars?.va_vs_community === "va" || /\bva\b/i.test(vars?.payment ?? ""));
  const portalProvider = focus?.type === "provider" ? focus.name : null;
  const portalWebsite = (() => { const all = onlineContacts(visibleResults ?? []); return (portalProvider ? all.find((c) => c.name === portalProvider) : all.length === 1 ? all[0] : undefined)?.url ?? null; })();
  const portal = <PortalMessageDraft signedIn={!!user} usePastChats={!privateMode} provider={portalProvider} website={portalWebsite}
    need={vars?.need ?? null} format={vars?.care_format ?? null} payment={vars?.payment ?? null}
    vaReferral={vars?.va_vs_community === "va" && focus?.type === "provider" && !/\bVA\b|Vet Center/.test(focus.kind)}
    chat={messages.filter((m) => m.role === "user").map((m) => m.content)} />;
  const savedAnswers = Object.entries(prefs ?? {}).filter(([, value]) => value != null && value !== "");
  useEffect(() => {
    setCard(visibleResults?.length ? { facility: myFacility, results: visibleResults, stage: vaStage, facilityUnknown, location: vars?.location ?? null } : null);
  }, [visibleResults, myFacility, vaStage, facilityUnknown, vars?.location, setCard]);
  useEffect(() => {
    if (!focusResults.current || focused || busy || results === null) return;
    const heading = resultsHeading.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: "start", behavior: "instant" });
    focusResults.current = false;
  }, [results, focused, busy]);
  function clearCareDisplay() {
    replacementViews.current?.disconnect();
    setResults(null); setCard(null); setMyFacility(null); setVaGuide(false);
    setTHelp(null); setOfficialResources([]); setVaStage(null); setSavedCheckNote(null);
  }
  const dialogLog = useRef<HTMLDivElement>(null);
  // The message box shows the newest reply, e.g. a "What is this?" answer.
  useEffect(() => { const box = dialogLog.current; if (box) box.scrollTop = box.scrollHeight; }, [messages, focused]);
  // Keep the newest reply in view when the keyboard or browser bars change the visible area.
  useEffect(() => {
    if (!focused) return;
    const keep = () => { const box = dialogLog.current; if (box) box.scrollTop = box.scrollHeight; };
    window.addEventListener("vv-change", keep);
    return () => window.removeEventListener("vv-change", keep);
  }, [focused]);
  const endRef = useRef<HTMLDivElement>(null);
  const hasRenderedMessages = useRef(false);
  useEffect(() => {
    if (!hasRenderedMessages.current) {
      hasRenderedMessages.current = true;
      return;
    }
    // With results in the chat the page scrolls; show the newest reply unless a section was just opened.
    if (workspace) { if (!messages.at(-1)?.section) endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" }); return; }
    const box = endRef.current?.parentElement; if (box) box.scrollTop = box.scrollHeight;
  }, [messages]);
  const { h } = Route.useSearch();
  useEffect(() => {
    if (!h || !user) return;
    let cancelled = false;
    replacementViews.current?.disconnect();
    setCheckingSaved(true);
    setResults(null); setPending(null); setMyFacility(null); setVaGuide(false);
    setCrisis(false); setMedical(false); setDanger(null);
    shownIds.current.clear();
    setSavedCheckNote(null);
    setReplacementOffer([]);
    reopenSearch({ data: { id: h } }).then((data) => {
      if (cancelled) return;
      const unavailable = unavailableOptions(data.results);
      window.__lovableEvents?.track?.("project.reopened_care_options_checked", {
        checked_count: data.results.length,
        unavailable_count: unavailable.length,
      });
      const offer = unavailable.length ? `The saved care ${unavailable.length === 1 ? "option" : "options"} ${unavailable.map((r) => r.name).join(", ")} ${unavailable.length === 1 ? "is" : "are"} no longer available. Would you like me to find ${unavailable.length === 1 ? "a replacement option" : "replacement options"}?` : null;
      setMessages([...(data.messages as Msg[]), ...(offer ? [{ role: "assistant" as const, content: offer }] : [])]);
      setReplacementOffer(unavailable);
      setVars(data.variables as Variables);
      setResults(data.results);
      data.shownIds.forEach((id) => shownIds.current.add(id));
      setSavedCheckNote("Saved care options checked again. Availability, insurance and appointments still need confirmation with the provider.");
    }).catch(() => {
      if (!cancelled) setSavedCheckNote("We couldn't check this saved chat. Please reopen it to try again; old options haven't been shown as verified.");
    }).finally(() => { if (!cancelled) setCheckingSaved(false); });
    return () => { cancelled = true; };
  }, [h, user?.id, reopenSearch]);

  function showResults(out: NavOut) {
    focusResults.current = !out.crisis;
    replacementViews.current?.disconnect();
    setReplacementOffer([]);
    setSavedCheckNote(null);
    setResults(out.results);
    if (out.results.length) setMessages((m) => m.map((x, i) => (i === m.length - 1 && x.role === "assistant" ? { ...x, section: "options" as const } : x)));
    setTab("options"); setFilter("all"); setFocus(null);
    out.results.forEach((r) => shownIds.current.add(r.id));
    setOfficialResources(out.officialResources ?? []);
    setMessaging(!!out.messaging);
    setCrisis(out.crisis);
    setMedical(!!out.medical);
    setDanger(out.danger);
    setVaGuide(out.vaGuide);
    setVaStage((out.vaStage ?? null) as VaStage | null);
    setFacilityUnknown(!!out.facilityUnknown);
    setMyFacility(out.myFacility ?? null);
    setVaStatus(out.vaStatus);
    setTHelp(out.territoryHelp ?? null);
    setVaCheckedAt(out.vaCheckedAt);
    setPending(null);
    setFocused(false);
  }

  function reveal() {
    if (!pending) return;
    setMessages((m) => [...m, { role: "assistant", content: "Here are your results. You can keep chatting anytime to change your search." }]);
    showResults(pending);
  }

  async function findReplacements(next: Msg[] = messages, method: "button" | "chat" = "button") {
    if (!h || !replacementOffer.length || replacing) return;
    window.__lovableEvents?.track?.("project.care_replacement_consent", {
      accepted: true, method, unavailable_count: replacementOffer.length,
    });
    setReplacing(true);
    setBusy(true);
    try {
      const out = await replaceCare({ data: { id: h, count: replacementOffer.length } });
      const replaced = replacementOffer.slice(0, out.replacements.length);
      out.replacements.forEach((r) => shownIds.current.add(r.id));
      const removed = new Set(replaced.map((r) => `${r.source_name}|${r.id}`));
      setResults((current) => [...(current ?? []).filter((r) => !removed.has(`${r.source_name}|${r.id}`)), ...out.replacements]);
      setFocused(false);
      replacementViews.current?.disconnect();
      if (out.replacements.length) {
        const unseen = new Set(out.replacements.map((r) => `${r.source_name}|${r.id}`));
        const observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            const key = entry.target.getAttribute("data-care-option-key");
            if (!entry.isIntersecting || entry.intersectionRatio < 0.5 || !key || !unseen.delete(key)) continue;
            window.__lovableEvents?.track?.("project.care_replacement_viewed", { option_count: 1 });
            observer.unobserve(entry.target);
          }
          if (!unseen.size) observer.disconnect();
        }, { threshold: 0.5 });
        replacementViews.current = observer;
      }
      const reply = out.replacements.length
        ? `I've added ${out.replacements.map((r) => r.name).join(", ")} as ${out.replacements.length === 1 ? "a replacement" : "replacements"}. ${out.replacements.length < replacementOffer.length ? "I couldn't confirm a replacement for every unavailable option. " : ""}Their listings and official links were checked just now. Call to confirm appointments and insurance.`
        : "I couldn't confirm a suitable replacement with a working official link right now. Your other options are unchanged. You can tell me a different location or care preference to try a broader search.";
      const updatedMessages: Msg[] = [...next, { role: "assistant", content: reply }];
      setMessages(updatedMessages);
      setReplacementOffer([]);
      // Preserve the original chat; save the replacement conversation as a new history entry.
      if (user && !privateMode && out.replacements.length) {
        const updatedResults = [...(results ?? []).filter((r) => !removed.has(`${r.source_name}|${r.id}`)), ...out.replacements];
        const { error } = await supabase.from("search_history").insert({ user_id: user.id, question: "Find replacement care options", reply, messages: updatedMessages, variables: { ...(vars ?? {}), shown_listing_ids: [...shownIds.current] }, results: updatedResults });
        if (error) toast.error("Replacements are shown, but couldn't be saved to history.");
      }
    } catch {
      setMessages([...next, { role: "assistant", content: "I couldn't complete the replacement check. Please try again." }]);
    } finally { setReplacing(false); setBusy(false); }
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy || checkingSaved) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    // Historical safety advice stays in the transcript, not as the current alert.
    if (!medicalEmergencyOf(text) && !dangerOf(text)) {
      setCrisis(false); setMedical(false); setDanger(null);
    }
    const different = wantsDifferentOptions(text);
    if (different) { setPending(null); clearCareDisplay(); }
    if (replacementOffer.length && isClearYes(text)) { await findReplacements(next, "chat"); return; }
    if (replacementOffer.length && isClearNo(text)) {
      window.__lovableEvents?.track?.("project.care_replacement_consent", {
        accepted: false, method: "chat", unavailable_count: replacementOffer.length,
      });
      setReplacementOffer([]);
      setMessages([...next, { role: "assistant", content: "Okay, I'll leave your options as they are. The unavailable ones remain flagged." }]);
      return;
    }
    setReplacementOffer([]);
    // "What is this?" about something on screen is answered from what's shown; results stay put.
    // Guests have no assistant, so any pointer gets the on-screen summary; signed-in specific questions go to the assistant.
    if (!different && workspace && (user ? isScreenQuestion(text) : isScreenPointer(text))) {
      setMessages([...next, { role: "assistant", content: describeScreen(screen) }]);
      return;
    }
    // Answering "Would you like to see your results now?"
    if (pending && !different && isClearYes(text)) {
      const heads = guestNotice(pending.guestRemaining, pending.guestResetAt);
      setMessages([...next, { role: "assistant", content: "Here are your results. You can keep chatting anytime to change your search." + (heads ? "\n\n" + heads : "") }]);
      showResults(pending);
      return;
    }
    if (pending && isClearNo(text)) {
      setMessages([...next, { role: "assistant", content: "Okay, is there anything else I can help with? Just say \"show results\" whenever you're ready." }]);
      return;
    }
    const waiting = pending;
    setPending(null);
    setBusy(true);
    try {
      const out = await run({ data: { guestId: user ? undefined : guestId(), messages: next.slice(1).map(({ role, content }) => ({ role, content })), prefs: mergeSearchPrefs(quiz, prefs), excludeIds: different ? [...shownIds.current] : [], ...(workspace && screenSummary(screen) ? { uiContext: screenSummary(screen) } : {}) } });
      if (!user) updateGuestCounter(out.guestRemaining, out.guestResetAt);
      // Corrected their VA facility after seeing results: refresh the results right away, no extra question.
      const newFac = out.variables.va_facility;
      const facilityFixed = results !== null && !out.needsMore && !out.crisis && !!newFac && newFac !== "unknown" && newFac !== vars?.va_facility && !careCriteriaChanged(vars, out.variables, true);
      const changed = careCriteriaChanged(vars, out.variables);
      if (facilityFixed) {
        out.reply = out.reply.replace(/\s*I have some options ready\. Would you like to see your results now\?\s*$/, "").trim()
          + `\n\nI've updated your results with ${out.myFacility?.found ? out.myFacility.name : newFac} as your VA facility.`;
      }
      if (out.guestLimitReached) out.reply = guestLimitReply(out.guestResetAt);
      // A question about what's on screen leaves the shown results and search as they are.
      if (out.aboutScreen && !out.crisis) {
        setMessages([...next, { role: "assistant", content: out.reply }]);
        setPending(waiting);
        return;
      }
      setMessages([...next, { role: "assistant", content: out.reply }]);
      // A new search invalidates all old care output, including its printable card.
      if (!facilityFixed && (changed || out.readyToShow || out.needsMore || out.crisis)) clearCareDisplay();
      setVars(out.variables);
      setCrisis(out.crisis); setMedical(!!out.medical); setDanger(out.danger);
      setNote(out.connectorError ?? out.aiNote);
      if (out.crisis) { showResults(out); window.scrollTo({ top: 0, behavior: "smooth" }); }
      else if (facilityFixed) showResults(out);
      // A question or side conversation keeps the results waiting instead of dropping them.
      else setPending(out.readyToShow ? out : changed || out.needsMore ? null : waiting);
      if (user && !privateMode) {
        await supabase.from("search_history").insert({
          user_id: user.id,
          question: text,
          reply: out.reply,
          messages: [...next, { role: "assistant", content: out.reply }],
          variables: { ...out.variables, shown_listing_ids: [...shownIds.current] },
          results: out.results,
        });
      }
    } catch {
      clearCareDisplay();
      setMessages([...next, { role: "assistant", content: "Sorry, something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
    }
  }

  const resultsBody = (<>
          <div className={`grid gap-4 ${workspace ? "" : "md:grid-cols-[minmax(0,1fr)_auto] md:items-end"}`}>
            <h2 id="care-options-heading" ref={resultsHeading} tabIndex={-1} className="min-w-0 scroll-mt-40 font-display text-3xl font-bold sm:text-4xl">
              {busy ? "Updating your care options…" : visibleResults === null ? pending ? "Your updated options are ready to view" : "Your care options will appear here" : visibleResults.length ? `${visibleResults.length} source-listed care options` : "No matches yet"}
            </h2>
            <div className={`flex min-w-0 flex-wrap items-center gap-3 ${workspace ? "" : "md:justify-end"}`}>
              {note && <span className="text-sm font-semibold text-ink/50">{note}</span>}
              {vars && (user ? (
                <Button
                  disabled={busy}
                  onClick={async () => {
                    try {
                      const { urgency: _u, ...keep } = vars;
                      await savePrefs({ ...(prefs ?? {}), ...keep });
                      toast.success("Saved, we'll use these next time.");
                    } catch { toast.error("Couldn't save preferences."); }
                  }}
                  className="h-auto min-h-11 whitespace-normal rounded-full border-[3px] border-ink bg-sun px-4 py-1.5 text-sm font-bold text-ink shadow-hard"
                >⭐ Save as my preferences</Button>
              ) : (
                <Link to="/auth" className="rounded-full border-[3px] border-ink px-4 py-1.5 text-sm font-bold">Sign in to save preferences</Link>
              ))}
            </div>
          </div>
          {checkingSaved && <p role="status" className="mt-4 text-sm font-semibold">Checking saved care options and their official sources…</p>}
          {savedCheckNote && <p role="status" className="mt-4 text-sm text-ink/75">{savedCheckNote}</p>}
          {!!replacementOffer.length && <div role="alert" className="mt-4 border-l-4 border-ink bg-sun p-4 text-ink">
            <p className="font-bold">{replacementOffer.map((r) => r.name).join(", ")} {replacementOffer.length === 1 ? "is" : "are"} no longer available.</p>
            <p className="mt-1 text-sm">Would you like {replacementOffer.length === 1 ? "a replacement option" : "replacement options"}?</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => findReplacements([...messages, { role: "user", content: "Yes, find replacement options." }])}>{replacing ? "Checking replacements…" : "Yes, find replacements"}</Button>
              <Button variant="outline" disabled={busy} onClick={() => {
                window.__lovableEvents?.track?.("project.care_replacement_consent", {
                  accepted: false, method: "button", unavailable_count: replacementOffer.length,
                });
                setReplacementOffer([]); setMessages((m) => [...m, { role: "user", content: "No, not now." }, { role: "assistant", content: "Okay, your unavailable options will stay flagged." }]);
              }}>Not now</Button>
            </div>
          </div>}
          {visibleResults && visibleResults.length > 0 && <div className="mt-5"><ResultsTabs panelsOnly label="Your results" active={tab} onChange={openSection} tabs={[
            { id: "options", label: `Care options (${visibleResults.length})`, panel: <>
              <p className="text-sm text-ink/75">Source checks do not confirm an appointment, a specific service or coverage. Confirm with the facility before you go.</p>
              {unmatchedNeed && <p role="note" className="mt-4 border-l-4 border-ink bg-sun p-4 text-sm font-semibold">
                None of these listings name {unmatchedNeed.label} in their official information. These are nearby source-listed options; call to ask whether they offer it.
              </p>}
              <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
                  {FILTERS.map((f) => { const n = visibleResults.filter((r) => inFilter(r, f.id)).length; return (
                    <Button key={f.id} type="button" aria-pressed={filter === f.id} variant="outline" disabled={!n && f.id !== "all"} onClick={() => { setFilter(f.id); setFocus(null); }}
                      className={`h-auto min-h-11 rounded-full border-2 border-ink px-3 py-1 text-xs font-bold ${filter === f.id ? "bg-ink text-paper hover:bg-ink hover:text-paper" : ""}`}>{f.label} ({n})</Button>
                  ); })}
                </div>
                <div role="group" aria-label="Layout" className="flex gap-1">
                  {(["compact", "detailed"] as const).map((v) => <Button key={v} type="button" variant="outline" aria-pressed={view === v} onClick={() => setView(v)}
                    className={`h-auto min-h-11 rounded-full border-2 border-ink px-3 py-1 text-xs font-bold ${view === v ? "bg-ink text-paper hover:bg-ink hover:text-paper" : ""}`}>{v === "compact" ? "Compact" : "Detailed"}</Button>)}
                </div>
              </div>
              <div className={`mt-5 grid items-start gap-4 ${workspace ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>
                {shownResults.map((r) => <CareResultCard key={r.id} result={r} need={vars?.need ?? null} location={vars?.location ?? null} messaging={messaging} compact={view === "compact"}
                  selected={focus?.type === "provider" && focus.name === r.name} onSelect={() => selectProvider(r)} observe={(element) => replacementViews.current?.observe(element)} />)}
              </div>
              {focus?.type === "provider" && <div className="mt-4">{portal}</div>}
              <ProviderMatcher candidates={visibleResults} payment={vars?.payment ?? null} />
            </> },
            { id: "steps", label: `Next steps${stepCount ? ` (${stepCount})` : ""}`, panel: <>
              {myFacility && (
            <section aria-label="Your VA facility" onClickCapture={() => setFocus({ type: "facility", name: myFacility.name, found: myFacility.found })} className="rounded-[26px] border-[3px] border-ink bg-minttint p-5 shadow-hard-lg sm:p-7">
              <p className="text-xs font-bold uppercase tracking-wide text-ink/60">{myFacility.found ? "Your VA facility" : "Facility answer — not matched"}</p>
              <h3 className="mt-1 font-display text-2xl font-bold">{myFacility.name}</h3>
              {myFacility.found ? (
                <div className="mt-2 space-y-1 text-sm">
                  {myFacility.address && <p>📍 {myFacility.address}</p>}
                  {myFacility.phone && <CallLink phone={myFacility.phone} />}
                  {myFacility.hours && <p>🕒 {myFacility.hours} <span className="block text-xs text-ink/65">{HOURS_NOTICE}</span></p>}
                  {myFacility.url && <p><a className="font-bold underline" href={myFacility.url} target="_blank" rel="noreferrer">Official VA.gov page<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></p>}
                </div>
              ) : (
                <p className="mt-2 text-sm text-ink/75">We couldn't match this name to a VA.gov listing near you, so we can't show its address or phone yet. Try the full name, or tell us the city it's in.</p>
              )}
              <Button
                type="button"
                onClick={() => { setInput("My VA facility is actually "); setFocused(true); }}
                className="mt-4 rounded-full border-[3px] border-ink bg-paper px-4 py-1.5 text-sm font-bold shadow-hard"
              >✏️ Not my facility? Change it</Button>
            </section>
              )}
              {vaGuide && (
            <section aria-label="VA care step-by-step guide" className="mt-6 rounded-[26px] border-[3px] border-ink bg-paper p-5 shadow-hard-lg sm:p-7">
              <h3 className="font-display text-2xl font-bold">🇺🇸 Your step-by-step guide to VA care</h3>
              <p className="mt-1 text-sm text-ink/65">{vaStage === "registered" ? "Since you're already a VA patient, we skipped the application steps. " : vaStage === "applied" ? "Since you've already applied, we skipped the application step. " : ""}Every step comes from official VA.gov pages. Tap a link to read the full details.</p>
              <ol className="mt-5 space-y-4">
                {guideFor(vaStage, facilityUnknown).map((s, i) => (
                  <li key={s.title} onClickCapture={() => setFocus({ type: "step", number: i + 1, title: s.title, detail: s.detail })} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-ink bg-sun font-bold">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="font-bold">{s.title}</p>
                      <p className="mt-1 text-sm text-ink/75">{s.detail}</p>
                      <p className="mt-2 rounded-xl border-2 border-ink/20 bg-cream px-3 py-2 text-xs text-ink/70">
                        <span className="font-bold text-ink">Source:</span>{" "}
                        <a href={s.url} target="_blank" rel="noreferrer" className="break-all font-bold underline">{s.linkLabel}, {s.url.replace("https://www.", "")}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a>
                        <span className="block sm:inline sm:before:content-['_·_']">Last verified {new Date(s.checked + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <VaAvailability status={vaStatus} checkedAt={vaCheckedAt} location={vars?.location ?? null}
                vaResults={(results ?? []).filter((r) => r.kind.includes("VA") || r.kind === "Vet Center")} />
              <p className="mt-4 text-xs font-semibold text-ink/55">Source: VA.gov, checked {new Date(VA_GUIDE_CHECKED + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</p>
            </section>
              )}
              {officialResources.length > 0 && (
            <section className="mt-6 rounded-2xl border-2 border-ink bg-card p-5" aria-labelledby="official-res">
              <h2 id="official-res" className="font-display text-xl font-bold">Official resources for what you asked about</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {officialResources.map((s) => (
                  <li key={s.url + s.text} className="flex flex-wrap gap-x-2">
                    <span>• {s.text}</span>
                    {s.phone && <a className="font-semibold underline" href={`tel:${s.phone}`}>{s.phone}</a>}
                    <a className="underline text-ink/70" href={s.url} target="_blank" rel="noreferrer">Official page</a>
                  </li>
                ))}
              </ul>
            </section>
              )}
              {community.length > 0 && (
            <section aria-labelledby="community-steps" className="mt-6 rounded-[26px] border-[3px] border-ink bg-skytint p-5 shadow-hard-lg sm:p-7">
              <h3 id="community-steps" className="font-display text-2xl font-bold">Contacting a community provider</h3>
              <ol className="mt-4 space-y-4">
                {community.map((c, i) => (
                  <li key={c.title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-ink bg-paper font-bold">{i + 1}</span>
                    <div className="min-w-0">
                      <p className="font-bold">{c.title}</p>
                      <p className="mt-1 text-sm text-ink/75">{c.detail}</p>
                      {c.url && <a href={c.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-bold underline">{c.linkLabel}<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-5">{portal}</div>
            </section>
              )}
              {!stepCount && !officialResources.length && !community.length && <p className="text-sm text-ink/75">No extra steps for this search. Call the options you like to confirm appointments and coverage, or ask the Navigator what to do next.</p>}
            </> },
            { id: "card", label: "Care Card & prep", panel: <>
              <div onClickCapture={() => setFocus({ type: "care_card" })}><CareCard facility={myFacility} results={visibleResults} stage={vaStage} facilityUnknown={facilityUnknown} location={vars?.location ?? null} /></div>
              <section aria-label="Appointment preparation" onClickCapture={() => setFocus({ type: "prep" })} className="mt-8 rounded-[22px] border-[3px] border-ink bg-minttint p-5 shadow-hard">
                <p className="font-display text-xl font-bold">Would you like to see how to prepare for your appointment?</p>
                <p className="mt-1 text-sm text-ink/70">Facts from official VA.gov pages on eligibility, referrals and urgent care, checked against the live pages first.</p>
                <Link to="/appointment-prep" search={vaStage ? { stage: vaStage } : {}} className="mt-3 inline-flex rounded-full bg-navy px-5 py-2 text-sm font-semibold text-cream shadow-hard">Yes, show me</Link>
              </section>
            </> },
          ]} /></div>}
          {visibleResults && !visibleResults.length && myFacility && (
            <section aria-label="Your VA facility" onClickCapture={() => setFocus({ type: "facility", name: myFacility.name, found: myFacility.found })} className="mt-8 rounded-[26px] border-[3px] border-ink bg-minttint p-5 shadow-hard-lg sm:p-7">
              <p className="text-xs font-bold uppercase tracking-wide text-ink/60">{myFacility.found ? "Your VA facility" : "Facility answer — not matched"}</p>
              <h3 className="mt-1 font-display text-2xl font-bold">{myFacility.name}</h3>
              {myFacility.found ? (
                <div className="mt-2 space-y-1 text-sm">
                  {myFacility.address && <p>📍 {myFacility.address}</p>}
                  {myFacility.phone && <CallLink phone={myFacility.phone} />}
                  {myFacility.hours && <p>🕒 {myFacility.hours} <span className="block text-xs text-ink/65">{HOURS_NOTICE}</span></p>}
                  {myFacility.url && <p><a className="font-bold underline" href={myFacility.url} target="_blank" rel="noreferrer">Official VA.gov page<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span></a></p>}
                </div>
              ) : (
                <p className="mt-2 text-sm text-ink/75">We couldn't match this name to a VA.gov listing near you, so we can't show its address or phone yet. Try the full name, or tell us the city it's in.</p>
              )}
              <Button
                type="button"
                onClick={() => { setInput("My VA facility is actually "); setFocused(true); }}
                className="mt-4 rounded-full border-[3px] border-ink bg-paper px-4 py-1.5 text-sm font-bold shadow-hard"
              >✏️ Not my facility? Change it</Button>
            </section>
          )}
          {!busy && tHelp && (
            <section className="mt-8 rounded-2xl border-2 border-ink bg-card p-5">
              <h2 className="font-display text-xl font-bold">Next steps for {tHelp.area}</h2>
              <p className="mt-1 text-sm text-ink/70">We couldn't find listed providers here yet. These official services serve the area:</p>
              <ul className="mt-3 space-y-2 text-sm">
                {tHelp.steps.map((s) => (
                  <li key={s.text} className="flex flex-wrap gap-x-2">
                    <span>• {s.text}</span>
                    {s.phone && <a className="font-semibold underline" href={`tel:${s.phone}`}>{s.phone}</a>}
                    {s.url && <a className="underline text-ink/70" href={s.url} target="_blank" rel="noreferrer">Official page</a>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!busy && !visibleResults?.length && officialResources.length > 0 && (
            <section className="mt-8 rounded-2xl border-2 border-ink bg-card p-5" aria-labelledby="official-res">
              <h2 id="official-res" className="font-display text-xl font-bold">Official resources for what you asked about</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {officialResources.map((s) => (
                  <li key={s.url + s.text} className="flex flex-wrap gap-x-2">
                    <span>• {s.text}</span>
                    {s.phone && <a className="font-semibold underline" href={`tel:${s.phone}`}>{s.phone}</a>}
                    <a className="underline text-ink/70" href={s.url} target="_blank" rel="noreferrer">Official page</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
  </>);

  return (
    <div className="min-h-dvh bg-cream text-ink">
      <SiteHeader />
      <main id="main">

      {crisis && medical && (
        <div role="alert" className="border-b-[3px] border-ink bg-coral px-4 py-5 text-paper sm:px-6">
          <div className="mx-auto max-w-4xl">
            <p className="font-display text-xl font-bold">This could be a medical emergency. Call 911 now or go to the nearest emergency department.</p>
            <p className="mt-1 font-semibold">Chest tightness, trouble breathing, fainting or dizziness need a medical check right away, even if it has felt like panic before.</p>
            <a href="tel:911" className="mt-3 inline-block rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-sm font-bold text-ink shadow-hard"><span aria-hidden="true">🚨 </span>Call 911</a>
          </div>
        </div>
      )}
      {crisis && !medical && (
        <div role="alert" className="border-b-[3px] border-ink bg-coral px-4 py-5 text-paper sm:px-6">
          <div className="mx-auto max-w-4xl">
            <p className="font-display text-xl font-bold">
              {danger === "others"
                ? "Life is precious, and everyone's safety, including yours, is the priority right now."
                : "Your life is precious, and your safety is the priority right now."}
            </p>
            <p className="mt-1 font-semibold">You don't have to go through this alone, please reach out to one of these right now. They're free, confidential and open 24/7.</p>
            <div className="mt-3 grid gap-2 text-sm font-bold sm:grid-cols-2 lg:grid-cols-3">
              <a href="tel:988" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">📞 </span>Veterans Crisis Line<br />Call 988, then press 1</a>
              <a href="sms:838255" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">💬 </span>Text the Veterans Crisis Line<br />838255</a>
              <a href="https://www.veteranscrisisline.net/get-help-now/chat/" target="_blank" rel="noreferrer" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">🖥️ </span>Veterans Crisis Line chat<br />Chat online now</a>
              <a href="tel:988" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">☎️ </span>988 Suicide &amp; Crisis Lifeline<br />Call or text 988</a>
              <a href="sms:741741?&body=HOME" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">✉️ </span>Crisis Text Line<br />Text HOME to 741741</a>
              <a href="tel:911" className="rounded-2xl border-[3px] border-ink bg-paper px-4 py-3 text-ink shadow-hard"><span aria-hidden="true">🚨 </span>Emergency Services<br />Call 911 or go to the nearest ER{danger === "others" ? " if anyone is in danger" : ""}</a>
            </div>
          </div>
        </div>
      )}

      <section className="mx-auto max-w-7xl px-4 pt-5 pb-8 sm:px-6 lg:px-8 lg:pt-12 lg:pb-16">
        <div className={`grid items-start gap-4 ${workspace ? "lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-6" : "lg:grid-cols-[1.05fr_1fr] lg:gap-10"}`}>
          {workspace && <SectionRail active={tab} onChange={openSection} onExplain={askScreen} busy={busy} viewing={viewing} tabs={[
            { id: "options", label: `Care options (${visibleResults?.length ?? 0})` },
            { id: "steps", label: `Next steps${stepCount + community.length ? ` (${stepCount + community.length})` : ""}` },
            { id: "card", label: "Care Card & prep" },
          ]} />}
          {!workspace && (
          <div className="min-w-0">
            <span className="hidden rounded-full border-[3px] border-ink bg-skytint px-4 py-1.5 text-xs font-bold uppercase lg:inline-block">Free care navigator</span>
            <h1 className="mt-3 font-display text-3xl font-bold leading-tight lg:text-5xl">
              <span className="lg:hidden">Find veteran care</span>
              <span className="hidden lg:inline">Tell us what you need.<br /><span className="text-coral">We'll find your care.</span></span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-ink/75 lg:text-lg">
              Find VA and community care with links to the sources. Searching here is free; care costs and eligibility vary.
            </p>
            <div className="mt-7 hidden flex-wrap gap-3 lg:flex">
              <span className="rounded-full border-[3px] border-ink bg-minttint px-4 py-2 text-sm font-semibold">📍 Location &amp; distance</span>
              <span className="rounded-full border-[3px] border-ink bg-skytint px-4 py-2 text-sm font-semibold">💳 Insurance</span>
              <span className="rounded-full border-[3px] border-ink bg-plumtint px-4 py-2 text-sm font-semibold">🏥 VA vs community</span>
              <span className="rounded-full border-[3px] border-ink bg-soft px-4 py-2 text-sm font-semibold">🔗 Sources</span>
            </div>
            <p className="mt-3 max-w-md text-xs font-semibold text-ink/75">
              VA Navigator helps you find care. It does not diagnose, treat, or decide eligibility.
            </p>
          </div>
          )}
          <div id="chat" ref={chatTopRef} className={`min-w-0 rounded-[22px] border-[3px] border-ink bg-paper shadow-hard-lg sm:rounded-[30px] sm:shadow-[8px_8px_0_var(--ink)]`}>
            <div className="flex items-center gap-3 border-b-[3px] border-ink px-4 py-3 sm:px-6">
              <span className="grid h-10 w-10 place-items-center rounded-full border-[3px] border-ink bg-coral text-lg font-bold text-paper">N</span>
              <div>
                <div className="font-display text-lg font-bold leading-none">Navigator</div>
                <div className="text-xs font-semibold text-mint">● online</div>
              </div>
            </div>
            {!user && <GuestSearchCounter />}
            {savedAnswers.length > 0 && <details className="border-b-2 border-ink px-4 py-2 text-sm sm:px-6">
              <summary className="min-h-11 cursor-pointer font-semibold">Using your saved answers — review or change</summary>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                {savedAnswers.map(([key, value]) => <div key={key} className="contents">
                  <dt className="font-semibold">{VAR_LABELS.find((v) => v.key === key)?.label ?? VA_LABELS.find((v) => v.key === key)?.label ?? key}:</dt><dd>{String(value)}</dd>
                </div>)}
              </dl>
              <p className="mt-2 text-xs">These fill unanswered parts of your search. A saved facility answer is not confirmation of registration or a directory match.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => { setInput("I'd like to change my search: "); setFocused(true); }}>Change this search</Button>
                <Button asChild variant="link" className="h-auto min-h-11 whitespace-normal"><Link to="/account">Edit saved answers</Link></Button>
              </div>
            </details>}
            <div className={`space-y-4 px-4 py-4 sm:px-6 ${workspace ? "" : "max-h-[min(220px,30dvh)] overflow-y-auto lg:max-h-[min(420px,55dvh)]"}`} aria-live="polite">
              {messages.map((m, i) => <div key={i} className="contents">{
                m.role === "user" ? (
                  <div key={i} className="ml-auto max-w-[85%] rounded-[22px] rounded-br-md border-[3px] border-ink bg-sky px-4 py-3 text-[15px] font-medium text-paper shadow-hard">{m.content}</div>
                ) : (
                  <div key={i} className="max-w-[88%] whitespace-pre-line rounded-[22px] rounded-bl-md border-[3px] border-ink bg-soft px-4 py-3 text-[15px] font-medium shadow-hard">
                    <OfficialLinkText text={m.content} />
                    {i === messages.length - 1 && vars && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {VAR_LABELS.map(({ key, icon, label }) =>
                          vars[key] != null ? (
                            <span key={key} className="rounded-full border-2 border-ink bg-paper px-3 py-1 text-xs font-bold">
                              {icon} {String(vars[key])}{key === "distance_miles" ? " mi" : ""}
                            </span>
                          ) : (
                            <span key={key} className="rounded-full border-2 border-dashed border-ink/40 px-3 py-1 text-xs font-semibold text-ink/45">{label}: not set</span>
                          ),
                        )}
                        {VA_LABELS.map(({ key, label }) => vars[key] ? (
                          <span key={key} className="rounded-full border-2 border-ink bg-minttint px-3 py-1 text-xs font-bold">{key === "va_facility" && !(pending?.myFacility ?? myFacility)?.found ? "VA facility answer (not confirmed)" : label}: {String(vars[key])}</span>
                        ) : null)}
                      </div>
                    )}
                  </div>
                )}
                {i === resultsAt && <div ref={resultsAnchor} className="scroll-mt-32 lg:scroll-mt-6" role="region" aria-label="Your results in the chat">{resultsBody}</div>}
              </div>)}
              {pending && !busy && (
                <Button type="button" onClick={reveal} className="h-auto min-h-11 whitespace-normal rounded-full border-[3px] border-ink bg-sun px-4 py-2 text-sm font-bold text-ink shadow-hard"><span aria-hidden="true">👀</span>Show my results</Button>
              )}
              {busy && <div className="w-fit rounded-[22px] border-[3px] border-ink bg-soft px-4 py-3 text-sm font-semibold">Searching sources…</div>}
              <div ref={endRef} className="scroll-mb-40" />
            </div>
            <div data-chat-bar className={workspace ? "sticky z-30 rounded-b-[19px] bg-paper sm:rounded-b-[27px]" : undefined} style={workspace ? { bottom: "calc(var(--kb, 0px) + env(safe-area-inset-bottom))" } : undefined}>
            {workspace && <div className="flex flex-wrap items-center gap-2 border-t-2 border-ink bg-soft px-4 py-2 text-xs font-semibold sm:px-6 lg:hidden">
              <span className="min-w-0 grow truncate" aria-live="polite">Viewing: {viewing}</span>
              <Button type="button" variant="outline" disabled={busy} className="h-auto min-h-11 rounded-full border-2 border-ink px-3 py-1 text-xs font-bold" onClick={askScreen}>What am I looking at?</Button>
            </div>}
            <form onSubmit={send} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t-[3px] border-ink px-4 py-4 sm:gap-3 sm:px-6">
              <label htmlFor="msg" className="sr-only">Describe your situation</label>
              <input
                id="msg"
                value={input}
                readOnly
                onClick={() => setFocused(true)}
                onKeyDown={(e) => {
                  // Open on purpose (Enter, Space or typing), never just on focus (WCAG 3.2.1).
                  const k = chatTriggerKey(e);
                  if (k.open) { e.preventDefault(); if (k.append) setInput((v) => v + k.append); setFocused(true); }
                }}
                aria-haspopup="dialog"
                aria-description="Press Enter or start typing to open the message box"
                placeholder="Type your situation…"
                className="min-w-0 cursor-text rounded-full border-[3px] border-ink bg-cream px-4 py-2.5 text-sm placeholder:text-ink/45 focus:outline-none focus-visible:ring-4 focus-visible:ring-sky focus-visible:ring-offset-2"
              />
               <Button ref={sendRef} disabled={busy} className="h-auto min-h-11 shrink-0 rounded-full border-[3px] border-ink bg-mint px-4 py-2.5 text-sm font-bold text-paper shadow-hard disabled:opacity-60 sm:px-5">Send →</Button>
            </form>
            </div>
            {user && (
              <label className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-semibold sm:px-6">
                <input type="checkbox" checked={privateMode} onChange={(e) => setPrivate(e.target.checked)} className="h-4 w-4 accent-current" />
                🕶️ Private search, don't save to my history
              </label>
            )}
            <p className="px-4 pb-4 text-sm font-semibold sm:px-6">
              {Object.keys(quiz).length ? "✅ Using your quick-question answers. " : "Want fewer questions? "}
              <Link to="/questionnaire" className="underline">{Object.keys(quiz).length ? "Edit answers" : "Answer a few quick questions first"}</Link>
            </p>
          </div>
        </div>
      </section>

      {!workspace && <section className="border-t-[3px] border-ink bg-soft">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">{resultsBody}</div>
      </section>}

      {focused && (
        <div className="fixed inset-x-0 z-50 grid place-items-center overflow-y-auto bg-ink/60 p-3 backdrop-blur-sm compact:p-1 sm:p-6" style={{ top: "var(--vvt, 0px)", height: "var(--vvh, 100dvh)" }} role="dialog" aria-modal="true" aria-labelledby="msg-big-title" onKeyDown={trapDialogKeys} onClick={() => setFocused(false)}>
          <form
            onSubmit={send}
            onClick={(e) => e.stopPropagation()}
            className="my-auto flex max-h-[calc(var(--vvh,100dvh)-1.5rem)] w-full max-w-3xl flex-col overflow-y-auto rounded-[22px] compact:max-h-[calc(var(--vvh,100dvh)-0.5rem)] compact:p-3 border-[3px] border-ink bg-paper p-4 shadow-hard-lg animate-in zoom-in-95 fade-in duration-200 sm:max-h-[calc(var(--vvh,100dvh)-3rem)] sm:rounded-[30px] sm:p-6 sm:shadow-[10px_10px_0_var(--ink)]"
          >
            <label id="msg-big-title" htmlFor="msg-big" className="font-display text-xl font-bold compact:sr-only sm:text-2xl">Tell us what's going on</label>
            {!user && <GuestSearchCounter />}
            <p className="mt-1 text-sm text-ink/60 compact:hidden">Where you are, what you need, and how you'd like to be seen.</p>
            <div ref={dialogLog} className="mt-4 max-h-64 min-h-0 shrink space-y-2 overflow-y-auto compact:mt-2" aria-live="polite">
              {messages.slice(-6).map((m, i) => (
                <p key={i} className={m.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-2xl bg-ink px-4 py-2 text-sm text-paper" : "w-fit max-w-[85%] text-sm text-ink"}>{m.role === "user" ? m.content : <OfficialLinkText text={m.content} />}</p>
              ))}
              {busy && <p className="text-sm text-ink/50">Thinking…</p>}
            </div>
            <textarea
              id="msg-big"
              key={messages.length}
              autoFocus
              rows={5}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
              }}
              placeholder="e.g. I'm a veteran in Atlanta, GA dealing with PTSD. I'd prefer telehealth and have Tricare."
              className="mt-4 w-full shrink-0 resize-none rounded-[18px] compact:mt-2 compact:h-[3.75rem] compact:p-2 compact:text-sm border-[3px] border-ink bg-cream p-4 text-base leading-relaxed placeholder:text-ink/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-sky focus-visible:ring-offset-2 sm:rounded-[22px] sm:p-5 sm:text-lg"
            />
            <div className="mt-4 grid shrink-0 grid-cols-2 gap-3 compact:mt-2 compact:grid-cols-[auto_1fr_1fr] compact:gap-2 sm:flex sm:justify-end">
              <a href="tel:988" aria-label="In crisis? Dial 988, press 1" className="hidden min-h-11 items-center rounded-full bg-navy px-3 text-xs font-bold text-cream compact:inline-flex"><span aria-hidden="true">📞 988</span></a>
              {pending && !busy && (
                <Button type="button" onClick={reveal} className="col-span-2 compact:order-first compact:col-span-3 h-auto min-h-11 whitespace-normal rounded-full border-[3px] border-ink bg-sun px-5 py-2.5 text-sm font-bold text-ink shadow-hard"><span aria-hidden="true">👀</span>Show my results</Button>
              )}
              <Button type="button" variant="outline" onClick={() => setFocused(false)} className="h-auto min-h-11 rounded-full border-[3px] border-ink px-5 py-2.5 text-sm font-bold">Close</Button>
              <Button disabled={busy || !input.trim()} className="h-auto min-h-11 rounded-full border-[3px] border-ink bg-mint px-6 py-2.5 text-sm font-bold text-paper shadow-hard disabled:opacity-60">Send →</Button>
            </div>
          </form>
        </div>
      )}

      </main>
      <CrisisBar />
       <footer className="mx-auto max-w-7xl px-4 py-8 text-center text-xs font-semibold text-ink/40 sm:px-6">
        Every option links to its source and verification date. Nothing here is a substitute for emergency care. <Link to="/security" className="underline">How we store and protect your data</Link>
      </footer>
    </div>
  );
}

const fmtDay = (d: string) => new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
function VaAvailability({ status, checkedAt, location, vaResults }: { status: VaStatus; checkedAt: string | null; location: string | null; vaResults: CareResult[] }) {
  const live = vaResults.filter((r) => r.freshness === "live").length;
  const saved = vaResults.filter((r) => r.freshness === "saved");
  const oldest = saved.map((r) => r.last_checked).sort()[0];
  const locator = `https://www.va.gov/find-locations/?address=${encodeURIComponent(location ?? "")}&facilityType=health`;
  const time = checkedAt ? new Date(checkedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const ok = status === "live" || (status === "directory" && saved.length > 0);
  const msg = status === "live"
    ? live ? `Live VA facility data: ${live} result${live === 1 ? "" : "s"} confirmed with VA just now (${time}).` : `VA's facility service answered at ${time} but found no VA locations near ${location ?? "you"}.`
    : status === "unavailable" ? "The live VA facility service isn't responding right now, so we couldn't confirm nearby VA locations."
    : saved.length ? `Official VA.gov directory active: ${saved.length} VA location${saved.length === 1 ? "" : "s"} near ${location ?? "you"}, each checked against its VA.gov page every Sunday.`
    : `Official VA.gov directory active. We don't have verified VA locations saved for ${location ?? "your area"} yet, so use VA.gov's locator below.`;
  return (
    <div role="status" aria-label="VA facility availability" className={`mt-6 rounded-2xl border-[3px] border-ink p-4 text-sm ${ok ? "bg-minttint" : "bg-sun/30"}`}>
      <p className="font-bold">{ok ? "🟢" : "🟠"} {msg}</p>
      {saved.length > 0 && <p className="mt-1 text-ink/75">{saved.length} VA listing{saved.length === 1 ? "" : "s"} from VA.gov, last verified {oldest ? fmtDay(oldest) : "recently"}. Call before you go to confirm hours and services.</p>}
      {(status !== "live" || live === 0) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <a href={locator} target="_blank" rel="noreferrer" className="rounded-full border-[3px] border-ink bg-navy px-4 py-2.5 text-center font-bold text-cream shadow-hard">
            Find VA locations near {location ?? "you"} on VA.gov<span aria-hidden="true"> ↗</span><span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a href="tel:8772228387" className="rounded-full border-[3px] border-ink bg-paper px-4 py-2.5 text-center font-bold shadow-hard"><span aria-hidden="true">📞 </span>Call VA: 877-222-8387</a>
        </div>
      )}
    </div>
  );
}

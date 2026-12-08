// Fixed next steps for contacting community providers. Never invents contact details:
// the online option is shown only for providers whose own website passed its latest check.
import type { CareResult } from "./navigator.functions";
import { isVaKind } from "./care-rules";

export type CommunityStep = { title: string; detail: string; url?: string; linkLabel?: string };
export type OnlineContact = { name: string; url: string };

export const COMMUNITY_REFERRAL_URL = "https://www.va.gov/communitycare/programs/veterans/index.asp";

/** Providers with a working, separately listed homepage where a contact form or portal may be found. */
export function onlineContacts(results: CareResult[]): OnlineContact[] {
  return results
    .filter((r) => !isVaKind(r.kind) && !!r.provider_website && r.homepageCheck?.status === "working")
    .map((r) => ({ name: r.name, url: r.provider_website as string }));
}

export function communitySteps(results: CareResult[], usingVaCommunityCare: boolean): CommunityStep[] {
  if (!results.some((r) => !isVaKind(r.kind))) return [];
  const steps: CommunityStep[] = [];
  if (usingVaCommunityCare) steps.push({
    title: "Confirm your VA referral first",
    detail: "If VA is paying through community care, VA usually needs to approve a referral before your first visit. Ask your VA care team, then give the provider your referral details.",
    url: COMMUNITY_REFERRAL_URL, linkLabel: "VA community care",
  });
  steps.push({
    title: "Call the office to set up an appointment",
    detail: "Say you're a new patient and what you'd like help with. Mention your VA referral or insurance. Ask: Are you taking new patients? Do you accept my coverage? How long is the wait? Do you offer telehealth?",
  });
  if (onlineContacts(results).length) steps.push({
    title: "Or send a message online",
    detail: "Some offices take appointment requests through a contact form or patient portal on their website. Use the \"Write a portal message\" button to draft one, then paste it there. Don't send private health details by plain email.",
  });
  return steps;
}

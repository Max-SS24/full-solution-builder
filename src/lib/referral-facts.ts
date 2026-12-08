// Fixed referral facts from official TRICARE and VA pages, given to the assistant only when someone asks about referrals.
// Checked against the live pages on 2026-12-08 (re-reviewed same day). Never AI-generated.
export const REFERRAL_FACTS = [
  "VA community care: VA says you must get a referral before scheduling with a community provider, and VA's review can take up to 14 days; if you schedule the appointment yourself, tell your VA health care team within 14 days (https://www.va.gov/resources/how-to-get-community-care-referrals-and-schedule-appointments/).",
  "TRICARE Prime (not active duty): no referral or pre-authorization for outpatient mental health visits with a TRICARE network provider in your region, except psychoanalysis and outpatient substance use therapy; a non-network provider without a referral means point-of-service fees; hospital stays need a referral and pre-authorization (https://www.tricare.mil/GettingCare/Appointments/MH_Appointments).",
  "Active duty and Guard/Reserve on TRICARE: get mental health care at a military hospital or clinic if possible; a referral and pre-authorization are needed to see a civilian provider, even on TRICARE Prime Remote (https://www.tricare.mil/GettingCare/Appointments/MH_Appointments).",
  "TRICARE Select, Reserve Select, Retired Reserve, Young Adult-Select and TRICARE For Life: no referral for most mental health visits with any TRICARE-authorized provider, except psychoanalysis and outpatient substance use therapy at a substance use rehabilitation facility; hospital stays need pre-authorization; TRICARE For Life follows Medicare rules first (https://www.tricare.mil/GettingCare/Appointments/MH_Appointments, https://tricare.mil/FAQs/General/GEN_Referral).",
  "Whether a specific clinic is in the TRICARE network: tricare.mil/FindDoctor or the regional contractor; whether it's in VA's community care network: VA must confirm.",
];
const REFERRAL_RE = /\b(referr|refer\b|refer me|pre-?auth|authori[sz])/i;

/** Data-only prompt note with the official referral rules, when the message asks about referrals. */
export function referralFacts(lastUser: string): string {
  if (!REFERRAL_RE.test(lastUser)) return "";
  return ` Official referral facts (use only these for referral rules, name which plan or program each applies to, include the link, and don't guess the person's plan): ${REFERRAL_FACTS.join(" ")}`;
}

import { expect, test } from "vitest";
import { referralFacts } from "@/lib/referral-facts";
test("referral questions get the official TRICARE and VA rules with links", () => {
  const f = referralFacts("Do I need a referral to go to this clinic?");
  expect(f).toContain("tricare.mil/GettingCare/Appointments/MH_Appointments");
  expect(f).toContain("va.gov/resources/how-to-get-community-care-referrals");
  expect(f).toContain("except psychoanalysis and outpatient substance use therapy");
});
test("other questions don't get referral facts", () => {
  expect(referralFacts("What's their phone number?")).toBe("");
});

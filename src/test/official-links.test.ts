import { describe, expect, it } from "vitest";
import { splitOfficialLinks } from "@/lib/official-links";
describe("official links in replies", () => {
  it("links TRICARE and VA URLs without trailing punctuation", () => {
    const p = splitOfficialLinks("See https://www.tricare.mil/GettingCare/Appointments/MH_Appointments. Or https://www.va.gov/x/");
    expect(p.filter((x) => x.href).map((x) => x.href)).toEqual(["https://www.tricare.mil/GettingCare/Appointments/MH_Appointments", "https://www.va.gov/x/"]);
  });
  it("leaves non-official and lookalike URLs as plain text", () => {
    expect(splitOfficialLinks("https://evil.com/va.gov and https://notva.gov.evil.io").some((x) => x.href)).toBe(false);
  });
});

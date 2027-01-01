import { describe, expect, test } from "vitest";
import { fallbackExtract, namedFacility, wantsBothIn } from "@/lib/navigator.functions";
import { plausibleZipEstimate } from "@/lib/care-rules";
import { reofferList } from "@/lib/facility-place";

describe("answering 'both' to the VA or community question", () => {
  test.each(["Both VA and community care", "both the VA and a civilian therapist", "VA and community", "community and VA please"])("%s means both", (answer) => {
    expect(fallbackExtract(answer).va_vs_community).toBe("both");
  });
  test("community-only answers stay community", () => {
    expect(fallbackExtract("I want community care, both in person and by video").va_vs_community).toBe("community");
    expect(fallbackExtract("Not the VA, community only").va_vs_community).toBe("community");
    expect(wantsBothIn("I don't want the VA, both a community therapist and a group are fine")).toBe(false);
  });
  test("a VA-only answer stays VA", () => {
    expect(fallbackExtract("I want VA care").va_vs_community).toBe("va");
  });
});

describe("'registered at the VA' is not a facility name", () => {
  test("the VA system alone names no facility", () => {
    expect(fallbackExtract("I have applied and I'm registered at the VA.").va_facility).toBeNull();
    expect(namedFacility("VA.")).toBeNull();
    expect(fallbackExtract("I'm registered at the VA.").va_registered).toBe("yes");
  });
  test("a real facility name is kept", () => {
    expect(fallbackExtract("I'm registered at Atlanta VA Medical Center").va_facility).toBe("Atlanta VA Medical Center");
  });
});

describe("ZIP-center distance estimates must be plausible", () => {
  const saipan = { city: "Saipan", state: "MP" };
  test("a Saipan listing placed 1,052 miles from Saipan gets no estimate", () => {
    expect(plausibleZipEstimate(saipan, "Saipan, MP", 1052.8)).toBe(false);
  });
  test("a nearby estimate in the same city is kept", () => {
    expect(plausibleZipEstimate(saipan, "Saipan, MP", 2.2)).toBe(true);
    expect(plausibleZipEstimate({ city: "Decatur", state: "GA" }, "Decatur, GA", 6)).toBe(true);
  });
  test("territory listings over 300 miles away get no estimate; state listings in another city are kept", () => {
    expect(plausibleZipEstimate({ city: "Tinian", state: "MP" }, "Saipan, MP", 900)).toBe(false);
    expect(plausibleZipEstimate({ city: "El Paso", state: "TX" }, "Houston, TX", 670)).toBe(true);
  });
});

describe("repeating the facility list after an unclear answer", () => {
  const list = "1. Atlanta VA Clinic — 250 North Arcadia Avenue, Decatur, GA (1.2 mi)\n2. Tucker VA Clinic — 2309 Parklake Drive, Atlanta, GA (6.1 mi)";
  test("the location-based list is repeated in full, not cut to a stray period", () => {
    const prev = `Which VA facility are you registered at? Here are 2 VA locations near Atlanta, GA. Which one is yours?\n${list}\nReply with the number, say "none of these", or type a different ZIP code.`;
    const again = reofferList(prev);
    expect(again.startsWith("Here are 2 VA locations near Atlanta, GA.")).toBe(true);
    expect(again).toContain("2. Tucker VA Clinic");
  });
  test("the place-lookup list is repeated in full", () => {
    expect(reofferList(`Got it. I found these VA locations near 30303. Which one is yours?\n${list}`)).toContain("1. Atlanta VA Clinic");
  });
});

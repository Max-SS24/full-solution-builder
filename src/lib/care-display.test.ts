import { describe, expect, it } from "vitest";
import { careCriteriaChanged, careDistanceFacts, phoneContact } from "./care-display";

describe("mobile care display rules", () => {
  it("keeps extensions separate from the main number", () => {
    expect(phoneContact("404-297-1540, ext. 313737")).toEqual({ href: "tel:+14042971540", extension: "313737" });
    expect(phoneContact("(404) 297-1540 x313737")).toEqual({ href: "tel:+14042971540", extension: "313737" });
  });
  it("accepts international and short local numbers but refuses ambiguous text", () => {
    expect(phoneContact("+1 (877) 222-8387")).toEqual({ href: "tel:+18772228387", extension: null });
    expect(phoneContact("555-0100")).toEqual({ href: "tel:5550100", extension: null });
    expect(phoneContact("Call the clinic")).toBeNull();
    expect(phoneContact("404-297-1540 or 404-297-1000")).toBeNull();
  });
  it("does not invent a distance when the search has no location or miles", () => {
    expect(careDistanceFacts(1.2, null)).toBeNull();
    expect(careDistanceFacts(null, "Decatur, GA")).toBeNull();
    expect(careDistanceFacts(Number.NaN, "Decatur, GA")).toBeNull();
  });
  it("keeps the actual distance and origin while identifying ZIP estimates", () => {
    expect(careDistanceFacts(1.24, "Decatur, GA", true)).toEqual({ miles: 1.2, origin: "Decatur, GA", basis: "area-center", method: "straight-line", estimated: true });
  });
  it.each(["location", "distance_miles", "care_format", "care_type", "need", "payment", "va_vs_community", "va_applied", "va_registered", "va_facility"] as const)("invalidates old care data when %s changes", (key) => {
    expect(careCriteriaChanged({ [key]: "old" }, { [key]: "new" })).toBe(true);
  });
  it("keeps unchanged searches through side questions, and only exempts a facility-only correction", () => {
    expect(careCriteriaChanged({ need: "PTSD", location: "Decatur, GA" }, { need: "ptsd", location: "Decatur, GA" })).toBe(false);
    expect(careCriteriaChanged({ va_facility: "Old" }, { va_facility: "New" }, true)).toBe(false);
    expect(careCriteriaChanged({ va_facility: "Old", care_format: "in-person" }, { va_facility: "New", care_format: "phone" }, true)).toBe(true);
  });
});
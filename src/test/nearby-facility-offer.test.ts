import { describe, expect, it } from "vitest";
import { candidatesReply, offeredNames, pickCandidate, isFacilityQuestion } from "@/lib/facility-place";
const list = Array.from({ length: 6 }, (_, i) => ({ name: `VA Clinic ${String.fromCharCode(65 + i)}`, address: `${i} Main St`, distance_miles: i + 1 }));
describe("nearby VA facility offer", () => {
  it("lists six nearby facilities from the location and lets the person pick the sixth", () => {
    const r = candidatesReply({ city: "Decatur", state: "GA", zip: null }, list, true);
    expect(isFacilityQuestion(r)).toBe(true);
    const names = offeredNames(r);
    expect(names).toHaveLength(6);
    expect(pickCandidate("6", names)).toBe("VA Clinic F");
    expect(pickCandidate("the sixth one", names)).toBe("VA Clinic F");
  });
  it("offers ZIP entry when nothing is found near the location", () => {
    expect(candidatesReply({ city: "", state: "", zip: "99999" }, [], true)).toMatch(/ZIP code/);
  });
});

import { placeOf } from "@/lib/facility-place";
describe("saved facility that is really a place", () => {
  it("reads a saved city like 'decatur, ga' as a place to search near", () => {
    expect(placeOf("decatur, ga")).toEqual({ city: "decatur", state: "GA", zip: null });
  });
  it("keeps a real saved facility name as a facility", () => {
    expect(placeOf("Atlanta VA Medical Center")).toBeNull();
    expect(placeOf("Joseph Maxwell Cleland Atlanta VA Medical Center, GA")).toBeNull();
  });
});

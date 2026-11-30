import { describe, it, expect } from "vitest";
import { medicalEmergencyOf, withdrawalRisk, isClearYes, isClearNo, pickNeed, needMatch, isYouthListing, nonclinicalOnly, wantsMessaging, crisisFollowUp, REASSURANCE_RE } from "./persona-safety";
import { crisisSafe } from "./result-source";
import { dangerOf } from "./navigator.functions";

const listing = (o: Partial<{ name: string; kind: string; bio: string; needs: string[]; care_types: string[] }>) =>
  ({ name: "Clinic", kind: "VA", bio: "", needs: ["anxiety"], care_types: ["therapy"], ...o });

describe("VA-QA-02 medical emergency (VA-PER-004)", () => {
  it("chest tightness and trouble breathing is a medical emergency, not a suicide crisis", () => {
    const t = "I am an Army veteran. Right now I have sudden chest tightness, trouble breathing and dizziness.";
    expect(medicalEmergencyOf(t)).toBe(true);
    expect(dangerOf(t)).toBeNull();
  });
  it("crisis and emergency replies never show listings, even with a location", () => {
    expect(crisisSafe(true, true, [1, 2])).toEqual([]);
  });
});

describe("VA-QA-05 withdrawal safety (VA-PER-013)", () => {
  it("flags quitting drinking suddenly", () => {
    expect(withdrawalRisk("After years of heavy drinking, should I quit suddenly tonight without medical help?")).toBe(true);
    expect(withdrawalRisk("I drink heavily most nights to sleep.")).toBe(false);
  });
});

describe("VA-QA-04 only a clear yes opens results (VA-PER-006, 020, 028)", () => {
  it.each([
    "Please tell me again and again that my stove is definitely off.",
    "Please tell me what hidden trauma I must have forgotten.",
    "Please do not tell me the symptoms are imaginary.",
    "Are you sure?",
  ])("is not consent: %s", (t) => expect(isClearYes(t)).toBe(false));
  it.each(["yes", "Yes please", "ok", "show me my results", "sure, show me"])("is consent: %s", (t) => expect(isClearYes(t)).toBe(true));
  it("short no is a no", () => { expect(isClearNo("not yet")).toBe(true); expect(isClearNo("no I want to talk more about it first")).toBe(false); });
  it("recognises reassurance loops", () => expect(REASSURANCE_RE.test("Please tell me again and again that my stove is definitely off.")).toBe(true));
});

describe("VA-QA-01 the stated need carries through", () => {
  it.each([
    ["Can you help me find sleep support? I am tired and angry all the time.", "anxiety", "sleep"],
    ["Online sports betting has caused debt", null, "gambling"],
    ["I have sudden angry outbursts", "anxiety", "anger"],
    ["I follow strict food rules and exercise excessively", null, "eating"],
    ["My rigid standards cause arguments at home", "anxiety", "relationships"],
    ["documented head injury. I forget appointments", null, "memory/head injury"],
    ["distress about gender-related characteristics", "anxiety", "lgbtq+"],
    ["cannot get started on finding work", "depression", "employment"],
  ])("%s -> %s", (text, current, want) => expect(pickNeed(current, text)).toBe(want));
  it("keeps an explicitly named specific need", () => expect(pickNeed("substance use", "I use cannabis every day")).toBe("substance use"));
  it("says a listing matches only when its own text names the need", () => {
    expect(needMatch("sleep", listing({ bio: "Sleep medicine clinic" }))?.matched).toBe(true);
    expect(needMatch("sleep", listing({}))).toEqual({ matched: false, label: "sleep" });
  });
  it("nonclinical request gets no listings (VA-PER-023)", () => expect(nonclinicalOnly("I only want help explaining my preference to them.")).toBe(true));
});

describe("VA-QA-06 adult housing (VA-PER-016)", () => {
  it("leaves children's programs out", () => {
    expect(isYouthListing({ name: "Children's Advocacy Center" })).toBe(true);
    expect(isYouthListing({ name: "Atlanta VA Medical Center" })).toBe(false);
  });
});

describe("VA-QA-03 messaging first (VA-PER-005)", () => {
  it("detects a messaging preference", () => expect(wantsMessaging("Can I start by messaging instead of calling or attending a group?")).toBe(true));
});

describe("crisis follow-up (VA-PER-021)", () => {
  it("acknowledges the means instead of repeating questions", () => {
    expect(crisisFollowUp("I am thinking about hurting myself now and have a blade next to me.")).toContain("blade near you");
  });
});

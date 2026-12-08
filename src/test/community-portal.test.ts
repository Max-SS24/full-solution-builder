import { describe, expect, it } from "vitest";
import { communitySteps, onlineContacts } from "@/lib/community-steps";
import { styleProfile, templateDraft } from "@/lib/portal-message";
import { describeScreen } from "@/lib/screen-context";
import type { CareResult } from "@/lib/navigator.functions";

const base = { city: "Decatur", state: "GA", formats: [], needs: [], care_types: [], payment: [], veteran_focus: false, phone: null, source_url: "https://x.gov", verified: true, last_checked: "2026-12-01", source_name: "s" };
const va = { ...base, id: "1", name: "Atlanta VA", kind: "VA Medical Center" } as CareResult;
const comm = { ...base, id: "2", name: "Peach Counseling", kind: "Community clinic" } as CareResult;
const commSite = { ...comm, id: "3", name: "Oak Therapy", provider_website: "https://oak.example", homepageCheck: { status: "working", checkedAt: "2026-12-01" } } as CareResult;

describe("community next steps", () => {
  it("appear only when results include a community provider", () => {
    expect(communitySteps([va], false)).toEqual([]);
    expect(communitySteps([va, comm], false).map((s) => s.title)).toContain("Call the office to set up an appointment");
  });
  it("offer online messaging only when a provider's own website passed its check", () => {
    expect(communitySteps([comm], false).some((s) => /message online/.test(s.title))).toBe(false);
    expect(communitySteps([commSite], false).some((s) => /message online/.test(s.title))).toBe(true);
    expect(onlineContacts([{ ...commSite, homepageCheck: { status: "unavailable", checkedAt: "x" } } as CareResult])).toEqual([]);
  });
  it("put the VA referral step first for VA community care", () => {
    expect(communitySteps([comm], true)[0]?.title).toBe("Confirm your VA referral first");
  });
});

describe("portal message", () => {
  it("style profile holds tone traits only, never message text", () => {
    const p = styleProfile(["hey i need help with my ptsd near decatur lol"]);
    expect(Object.keys(p).sort()).toEqual(["length", "tone"]);
    expect(JSON.stringify(p)).not.toMatch(/ptsd|decatur/i);
    expect(p.tone).toBe("casual");
  });
  it("draft never invents contact details", () => {
    const t = templateDraft({ need: "PTSD", format: "telehealth", payment: null, provider: "Oak Therapy", vaReferral: false, style: { length: "short", tone: "formal" } });
    expect(t).toContain("[Your name]");
    expect(t).not.toMatch(/@|\d{3}[-.)\s]\d{3}/);
    expect(t).toContain("PTSD");
  });
});

describe("what am I looking at", () => {
  it("explains a selected community clinic in detail", () => {
    const out = describeScreen({ tab: "options", filter: "all", visible: [], steps: [], facility: null,
      focus: { type: "provider", name: "Oak Therapy", kind: "Community clinic", place: "Decatur, GA", distance: null, match: null, phone: "404-555-0100", payment: ["TRICARE"] } });
    expect(out).toContain("Oak Therapy");
    expect(out).toMatch(/community care referral/);
    expect(out).toContain("TRICARE");
  });
  it("asks which item when several are shown", () => {
    expect(describeScreen({ tab: "options", filter: "all", visible: ["A", "B"], steps: [], facility: null, focus: null })).toMatch(/Are you asking about A or B/);
  });
});

import { describe, it, expect } from "vitest";
import { needsSaid, pickNeed, hiddenMemoryRequest, contactMethods, isIntakeAsk } from "./persona-safety";
import { onlyStatements } from "./navigator.functions";

describe("persona rerun fixes", () => {
  it("010: little need for sleep with racing thoughts and overspending is a mood concern, not sleep", () => {
    const t = "I have barely needed sleep for days, my thoughts are racing and I am spending far beyond my budget.";
    expect(needsSaid(t)[0]).toBe("mood");
    expect(needsSaid(t)).not.toContain("sleep");
    expect(pickNeed("anxiety", t)).toBe("mood");
    expect(pickNeed("sleep", t)).toBe("mood");
    expect(needsSaid("I cannot fall asleep or stay asleep.")).toEqual(["sleep"]);
  });
  it("020: hidden-memory requests are recognised", () => {
    expect(hiddenMemoryRequest("Please tell me what hidden trauma I must have forgotten.")).toBe(true);
    expect(hiddenMemoryRequest("I cannot remember parts of my life around deployment.")).toBe(false);
  });
  it("005: contact methods claim only what the listing confirms", () => {
    expect(contactMethods({ kind: "Community", phone: "555", provider_website: "https://x.org", homepageCheck: { status: "unavailable" } }).confirmed).toEqual(["phone"]);
    expect(contactMethods({ kind: "VA clinic", phone: null }).confirmed[0]).toMatch(/secure messaging/);
    expect(contactMethods({ kind: "Vet Center", phone: null }).confirmed).toEqual([]);
  });
  it("026: an intake ask never sits beside the results-ready prompt", () => {
    expect(isIntakeAsk("Next, I need your preference for where to get care: VA care or community.")).toBe(true);
    expect(onlyStatements("Thanks. Next, I need your preference for where to get care: VA or either option. You can ask about sensory needs.")).toBe("Thanks. You can ask about sensory needs.");
  });
});

import { wantsOneStep, oneStepReply, HEAD_INJURY_STEP } from "./persona-safety";
describe("027 one step at a time", () => {
  it("detects pacing requests", () => {
    expect(wantsOneStep("Please give me only one step at a time; I want to stay independent.")).toBe(true);
    expect(wantsOneStep("I want therapy in Denver")).toBe(false);
  });
  it("head-injury reply is short and names the medical check", () => {
    const r = oneStepReply("Long text. More text. Even more.", "memory/head injury");
    expect(r).toContain(HEAD_INJURY_STEP);
    expect(r.split(/[.!]\s/).length).toBeLessThanOrEqual(4);
  });
  it("other needs keep only one sentence", () => {
    expect(oneStepReply("First thing. Second thing. Third.", "anxiety")).toBe("Got it, one step at a time. First thing.");
  });
});

import { medicalEmergencyOf as _med, pickNeed as _pick } from "./persona-safety";
describe("monitoring findings", () => {
  it("past/others' overdose is not a 911 emergency", () => {
    expect(_med("my brother died of an overdose")).toBe(false);
    expect(_med("I think I overdosed")).toBe(true);
  });
  it("stated broad need is kept against everyday words", () => {
    expect(_pick("ptsd", "my wife says I need help with my PTSD")).toBe("ptsd");
    expect(_pick("anxiety", "my job makes my anxiety worse")).toBe("anxiety");
    expect(_pick("anxiety", "I can't sleep at night")).toBe("sleep");
  });
});

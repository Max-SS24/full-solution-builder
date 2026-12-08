import { describe, expect, test } from "vitest";
import { isScreenQuestion, isScreenPointer } from "@/lib/screen-context";
import { isAboutScreen } from "@/lib/navigator.functions";

describe("questions about a selected clinic", () => {
  test("a referral question about 'this clinic' goes to the assistant, not the canned summary", () => {
    expect(isScreenQuestion("Do I need a referral to go to this clinic?")).toBe(false);
    expect(isScreenPointer("Do I need a referral to go to this clinic?")).toBe(true);
    expect(isScreenQuestion("What is this?")).toBe(true);
  });
  test("a question about on-screen results keeps the shown search", () => {
    expect(isAboutScreen(true, true, "question", "Will Tricare cover that one?")).toBe(true);
    expect(isAboutScreen(true, true, "question", "How do I get VA to refer me to this provider?")).toBe(true);
  });
  test("a real change of search is still a new search", () => {
    expect(isAboutScreen(true, true, "question", "Actually, telehealth only")).toBe(false);
    expect(isAboutScreen(true, true, "search", "Will Tricare cover that one?")).toBe(false);
    expect(isAboutScreen(false, true, "question", "Will Tricare cover that one?")).toBe(false);
  });
});

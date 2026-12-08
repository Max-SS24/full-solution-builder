import { describe, expect, it } from "vitest";
import { describeScreen, isScreenQuestion, type ScreenContext } from "./screen-context";

const base: ScreenContext = { tab: "options", filter: "all", focus: null, visible: ["Atlanta VA Clinic", "DeKalb Counseling"], steps: [], facility: null };

describe("screen questions", () => {
  it("recognises pointing questions only", () => {
    expect(isScreenQuestion("what is this?")).toBe(true);
    expect(isScreenQuestion("explain this part")).toBe(true);
    expect(isScreenQuestion("I need PTSD care in Atlanta")).toBe(false);
  });
  it("asks which item when several are shown and nothing is selected", () => {
    const reply = describeScreen(base);
    expect(reply).toMatch(/Are you asking about Atlanta VA Clinic or DeKalb Counseling/);
  });
  it("answers about the selected listing without claiming appointments", () => {
    const reply = describeScreen({ ...base, focus: { type: "provider", name: "DeKalb Counseling", kind: "Community", place: "Decatur, GA", distance: null, match: null, phone: "404-555-0100" } });
    expect(reply).toMatch(/DeKalb Counseling/);
    expect(reply).toMatch(/doesn't confirm appointments/);
  });
  it("asks which step on the next-steps tab", () => {
    expect(describeScreen({ ...base, tab: "steps", steps: ["Apply", "Register"] })).toMatch(/Which part do you mean/);
  });
});

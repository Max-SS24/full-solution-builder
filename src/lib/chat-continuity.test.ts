import { describe, expect, it } from "vitest";
import { excludeShown, recalculateNeed, savedShownIds, wantsDifferentOptions } from "./chat-continuity";
import { medicalEmergencyOf } from "./persona-safety";

const user = (content: string) => ({ role: "user", content });
describe("chat continuity", () => {
  it("different options exclude all six already shown before taking the next six", () => {
    const rows = Array.from({ length: 18 }, (_, i) => ({ id: String(i) }));
    const first = rows.slice(0, 6);
    const second = excludeShown(rows, first.map((r) => r.id)).slice(0, 6);
    expect(second.map((r) => r.id)).toEqual(["6", "7", "8", "9", "10", "11"]);
    expect(excludeShown(rows, [...first, ...second].map((r) => r.id)).slice(0, 6).map((r) => r.id)).toEqual(["12", "13", "14", "15", "16", "17"]);
    expect(excludeShown(first, first.map((r) => r.id))).toEqual([]);
    expect(wantsDifferentOptions("Show me different options for PTSD")).toBe(true);
    expect(wantsDifferentOptions("Show my results")).toBe(false);
  });
  it("reopened PTSD searches discard a stale relationship need and assistant guesses", () => {
    expect(recalculateNeed("relationships", [user("My wife says I need help with my PTSD"), { role: "assistant", content: "relationship counseling" }])).toBe("ptsd");
  });
  it("reopened anxiety searches discard a stale employment need", () => {
    expect(recalculateNeed("employment", [user("My job makes my anxiety worse")])).toBe("anxiety");
  });
  it("reopening preserves exclusions from earlier result sets, not only the newest six", () => {
    const ids = savedShownIds({ shown_listing_ids: ["first", "second", null] }, [{ id: "third" }]);
    expect(ids).toEqual(["first", "second", "third"]);
    expect(excludeShown([{ id: "first" }, { id: "third" }, { id: "new" }], ids)).toEqual([{ id: "new" }]);
  });
  it("the newest explicitly stated need wins while ordinary followups preserve it", () => {
    expect(recalculateNeed("ptsd", [user("I need PTSD care"), user("Instead I want grief counseling"), user("Atlanta, GA")])).toBe("grief");
    expect(recalculateNeed("sleep", [user("Barely needed sleep with racing thoughts")])).toBe("mood");
    expect(recalculateNeed("ptsd", [user("Atlanta, GA")])).toBe("ptsd");
  });
  it("911 is active for the emergency turn but not a safe recovery followup", () => {
    expect(medicalEmergencyOf("Right now I have chest tightness and can hardly breathe")).toBe(true);
    expect(medicalEmergencyOf("The paramedics checked me. I am okay now and want anxiety counseling.")).toBe(false);
    expect(medicalEmergencyOf("I still have chest tightness")).toBe(true);
  });
});
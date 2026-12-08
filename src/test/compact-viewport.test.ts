import { describe, expect, it } from "vitest";
import { isCompactViewport } from "@/hooks/useVisualViewport";

describe("compact phone layout", () => {
  it("turns on when the keyboard and URL bar leave ~30-40% of a phone screen", () => {
    expect(isCompactViewport(300, 411)).toBe(true);
    expect(isCompactViewport(230, 360)).toBe(true);
  });
  it("stays off on a full phone screen and on desktops", () => {
    expect(isCompactViewport(740, 411)).toBe(false);
    expect(isCompactViewport(300, 1280)).toBe(false);
  });
});

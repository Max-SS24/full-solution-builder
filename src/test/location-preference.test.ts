import { describe, expect, test } from "vitest";
import { fallbackExtract } from "@/lib/navigator.functions";

describe("guided search keeps care preferences out of the location", () => {
  test("Decatur, GA then 'I want community care' stays Decatur, GA", () => {
    const v = fallbackExtract("Decatur, GA\nI want community care\nIN person");
    expect(v.location).toBe("Decatur, GA");
    expect(v.va_vs_community).toBe("community");
  });
  test("'I want community care. IN person' is not a place in Indiana", () => {
    expect(fallbackExtract("I want community care. IN person please").location).toBeNull();
  });
  test("real Indiana and abbreviated cities still parse", () => {
    expect(fallbackExtract("Fort Wayne, IN").location).toBe("Fort Wayne, IN");
    expect(fallbackExtract("St. Louis, MO").location).toBe("St. Louis, MO");
  });
});

describe("one-on-one VA care is not a place", () => {
  it("keeps Decatur, GA when the message says one-on-one VA care", async () => {
    const { fallbackExtract } = await import("@/lib/navigator.functions");
    expect(fallbackExtract("I'm in Decatur, GA and want one-on-one VA care for PTSD in person").location).toBe("Decatur, GA");
  });
  it("still reads Richmond, VA", async () => {
    const { fallbackExtract } = await import("@/lib/navigator.functions");
    expect(fallbackExtract("I live in Richmond, VA").location).toBe("Richmond, VA");
  });
});

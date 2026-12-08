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

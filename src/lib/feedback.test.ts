import { describe, expect, it } from "vitest";
import { feedbackSchema, overLimit, FEEDBACK_HOURLY_LIMIT } from "./feedback";

describe("feedback rules", () => {
  it("requires a message and caps it at 2,000 characters", () => {
    expect(feedbackSchema.safeParse({ kind: "general", message: "   " }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "general", message: "x".repeat(2001) }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "problem", message: "Map broke" }).success).toBe(true);
  });
  it("only accepts the four feedback types", () => {
    expect(feedbackSchema.safeParse({ kind: "spam", message: "hi" }).success).toBe(false);
  });
  it("limits senders to 5 per hour", () => {
    expect(FEEDBACK_HOURLY_LIMIT).toBe(5);
    expect(overLimit(4)).toBe(false);
    expect(overLimit(5)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { feedbackSchema, overLimit, isQuestionKind, FEEDBACK_HOURLY_LIMIT } from "./feedback";

describe("feedback and contact-question rules", () => {
  it("requires a message and caps it at 2,000 characters", () => {
    expect(feedbackSchema.safeParse({ kind: "general", message: "   " }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "general", message: "x".repeat(2001) }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "problem", message: "Map broke" }).success).toBe(true);
  });
  it("accepts only the six supported categories", () => {
    for (const kind of ["question", "care", "general", "problem", "listing", "accessibility"]) {
      expect(feedbackSchema.safeParse({ kind, message: "Hello" }).success).toBe(true);
    }
    expect(feedbackSchema.safeParse({ kind: "spam", message: "hi" }).success).toBe(false);
  });
  it("emails the owner only for general and care questions", () => {
    expect(isQuestionKind("question")).toBe(true);
    expect(isQuestionKind("care")).toBe(true);
    expect(isQuestionKind("general")).toBe(false);
    expect(isQuestionKind("problem")).toBe(false);
    expect(isQuestionKind("listing")).toBe(false);
    expect(isQuestionKind("accessibility")).toBe(false);
  });
  it("accepts an optional valid reply email and rejects a malformed one", () => {
    expect(feedbackSchema.safeParse({ kind: "care", message: "How do I ask VA about a referral?", email: "vet@example.org" }).success).toBe(true);
    expect(feedbackSchema.safeParse({ kind: "care", message: "Question", email: "" }).success).toBe(true);
    expect(feedbackSchema.safeParse({ kind: "care", message: "Question", email: "not-an-email" }).success).toBe(false);
  });
  it("limits senders to 5 per hour", () => {
    expect(FEEDBACK_HOURLY_LIMIT).toBe(5);
    expect(overLimit(4)).toBe(false);
    expect(overLimit(5)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { questionAllowance, questionLimitResult, feedbackSchema, overLimit, isQuestionKind, FEEDBACK_HOURLY_LIMIT } from "./feedback";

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

describe("question contact limits", () => {
  const t = "2026-12-08T10:00:00.000Z";
  it("allows a 3rd question in an hour and blocks the 4th", () => {
    expect(questionLimitResult(2, 2, t, t).limited).toBe(false);
    const r = questionLimitResult(3, 3, t, t);
    expect(r.limited && r.window).toBe("hour");
    expect(r.retryAt).toBe("2026-12-08T11:00:00.000Z");
  });
  it("allows a 6th question in a day and blocks the 7th", () => {
    expect(questionLimitResult(0, 5, null, t).limited).toBe(false);
    const r = questionLimitResult(0, 6, null, t);
    expect(r.window).toBe("day");
    expect(r.retryAt).toBe("2026-12-09T10:00:00.000Z");
  });
});

describe("question allowance warning", () => {
  it("warns on the last hourly or daily question", () => {
    expect(questionAllowance(2, 2)).toEqual({ remaining: 1, lastOne: true });
    expect(questionAllowance(0, 5)).toEqual({ remaining: 1, lastOne: true });
    expect(questionAllowance(1, 1)).toEqual({ remaining: 2, lastOne: false });
    expect(questionAllowance(3, 3).remaining).toBe(0);
  });
});

describe("retry time shown to signed-out visitors", () => {
  it("rounds up to the next quarter hour and never earlier than the real time", async () => {
    const { coarseRetry } = await import("./feedback");
    expect(coarseRetry("2026-12-23T02:07:31.000Z")).toBe("2026-12-23T02:15:00.000Z");
    expect(coarseRetry("2026-12-23T02:15:00.000Z")).toBe("2026-12-23T02:15:00.000Z");
    expect(coarseRetry(null)).toBeNull();
  });
});

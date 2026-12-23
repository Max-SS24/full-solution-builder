import { z } from "zod";

export const FEEDBACK_KINDS = [
  ["question", "General question"],
  ["care", "Care question"],
  ["general", "General feedback"],
  ["problem", "Report a problem"],
  ["listing", "Wrong or outdated listing"],
  ["accessibility", "Accessibility issue"],
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number][0];
export const FEEDBACK_STATUSES = ["new", "reviewing", "resolved"] as const;
export const FEEDBACK_MAX = 2000;
/** Submissions allowed per sender (account or network) in a rolling hour. */
export const FEEDBACK_HOURLY_LIMIT = 5;

const optionalName = z.string().trim().max(100, "Keep your name under 100 characters.").optional()
  .transform((value) => value || undefined);
const optionalEmail = z.union([
  z.literal(""),
  z.string().trim().email("Enter a valid email address.").max(254, "Keep your email under 254 characters."),
]).optional().transform((value) => value || undefined);

export const feedbackSchema = z.object({
  kind: z.enum(["question", "care", "general", "problem", "listing", "accessibility"]),
  message: z.string().trim().min(1, "Please write a message.").max(FEEDBACK_MAX, `Keep it under ${FEEDBACK_MAX} characters.`),
  page: z.string().trim().max(300).optional().transform((p) => (p ? p : undefined)),
  displayName: optionalName,
  email: optionalEmail,
  trap: z.string().max(200).optional(),
});
export type FeedbackInput = z.input<typeof feedbackSchema>;

export const kindLabel = (k: string) => FEEDBACK_KINDS.find(([v]) => v === k)?.[1] ?? k;
export const isQuestionKind = (kind: string): kind is "question" | "care" => kind === "question" || kind === "care";
export const QUESTION_LIMITS = { hour: 3, day: 6 } as const;
/** Questions email the owner, so they get a stricter per-sender cap: 3/hour and 6/rolling day. */
export function questionLimitResult(hourCount: number, dayCount: number, oldestHour: string | null, oldestDay: string | null) {
  if (dayCount >= QUESTION_LIMITS.day) return { limited: true as const, window: "day" as const, retryAt: oldestDay ? new Date(Date.parse(oldestDay) + 86400_000).toISOString() : null };
  if (hourCount >= QUESTION_LIMITS.hour) return { limited: true as const, window: "hour" as const, retryAt: oldestHour ? new Date(Date.parse(oldestHour) + 3600_000).toISOString() : null };
  return { limited: false as const, window: null, retryAt: null };
}
/** Remaining questions; warn when the next one is the last allowed in either window. */
export function questionAllowance(hourCount: number, dayCount: number) {
  const remaining = Math.max(0, Math.min(QUESTION_LIMITS.hour - hourCount, QUESTION_LIMITS.day - dayCount));
  return { remaining, lastOne: remaining === 1 };
}
export const overLimit = (recent: number) => recent >= FEEDBACK_HOURLY_LIMIT;
/** Retry time rounded up to the next quarter hour, so a shared network never reveals exactly when someone else wrote. */
export function coarseRetry(retryAt: string | null) {
  if (!retryAt) return null;
  const step = 15 * 60_000;
  return new Date(Math.ceil(Date.parse(retryAt) / step) * step).toISOString();
}

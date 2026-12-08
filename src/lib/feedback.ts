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
export const overLimit = (recent: number) => recent >= FEEDBACK_HOURLY_LIMIT;

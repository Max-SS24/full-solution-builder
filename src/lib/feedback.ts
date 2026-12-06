import { z } from "zod";

export const FEEDBACK_KINDS = [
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

export const feedbackSchema = z.object({
  kind: z.enum(["general", "problem", "listing", "accessibility"]),
  message: z.string().trim().min(1, "Please write a message.").max(FEEDBACK_MAX, `Keep it under ${FEEDBACK_MAX} characters.`),
  page: z.string().trim().max(300).optional().transform((p) => (p ? p : undefined)),
});
export type FeedbackInput = z.input<typeof feedbackSchema>;

export const kindLabel = (k: string) => FEEDBACK_KINDS.find(([v]) => v === k)?.[1] ?? k;
export const overLimit = (recent: number) => recent >= FEEDBACK_HOURLY_LIMIT;

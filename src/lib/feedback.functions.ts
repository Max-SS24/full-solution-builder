import { createServerFn } from "@tanstack/react-start";
import { feedbackSchema, isQuestionKind, overLimit, questionLimitResult, questionAllowance, coarseRetry } from "./feedback";

async function senderHash() {
  const { getRequest } = await import("@tanstack/react-start/server");
  const { viewerId } = await import("./guest-limit.server");
  const userId = await viewerId();
  const h = getRequest()?.headers;
  const ip = h?.get("cf-connecting-ip") ?? h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "none";
  const raw = new TextEncoder().encode("feedback|" + (userId ?? ip));
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", raw))].map((x) => x.toString(16).padStart(2, "0")).join("");
  return { userId, hash };
}

async function questionUsage(hash: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const since = new Date(Date.now() - 3600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const { data: rows } = await supabaseAdmin.from("feedback").select("created_at").eq("sender_hash", hash).in("kind", ["question", "care"]).gte("created_at", dayAgo).order("created_at", { ascending: true });
  const list = rows ?? [];
  const hourRows = list.filter((r) => r.created_at >= since);
  return { hourCount: hourRows.length, dayCount: list.length, oldestHour: hourRows[0]?.created_at ?? null, oldestDay: list[0]?.created_at ?? null };
}

/**
 * How many questions a signed-in account has left; counts only, no message data.
 * Signed-out visitors are identified by network only, so nothing stored is read for them:
 * otherwise anyone on the same network could see when others wrote. Their limit is enforced on send.
 */
export const getQuestionAllowance = createServerFn({ method: "GET" }).handler(async () => {
  const { userId, hash } = await senderHash();
  if (!userId) return { known: false as const, remaining: null, lastOne: false, limited: false as const, window: null, retryAt: null };
  const u = await questionUsage(hash);
  return { known: true as const, ...questionAllowance(u.hourCount, u.dayCount), ...questionLimitResult(u.hourCount, u.dayCount, u.oldestHour, u.oldestDay) };
});

// Public endpoint: anyone may send feedback or a question; only admins can read it (RLS).
export const submitFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => feedbackSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userId, hash } = await senderHash();
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supabaseAdmin.from("feedback").select("id", { count: "exact", head: true }).eq("sender_hash", hash).gte("created_at", since);
    if (overLimit(count ?? 0)) return { saved: false, limited: true, window: "hour" as const, retryAt: null };
    if (isQuestionKind(data.kind)) {
      const u = await questionUsage(hash);
      const check = questionLimitResult(u.hourCount, u.dayCount, u.oldestHour, u.oldestDay);
      if (check.limited) return { saved: false, limited: true, window: check.window, retryAt: userId ? check.retryAt : coarseRetry(check.retryAt) };
    }
    const { data: saved, error } = await supabaseAdmin.from("feedback").insert({
      kind: data.kind,
      message: data.message,
      page: data.page ?? null,
      display_name: data.displayName ?? null,
      email: data.email ?? null,
      user_id: userId,
      sender_hash: hash,
    }).select("id").single();
    if (error) { console.error("[feedback]", error.message); throw new Error("Your message couldn't be saved. Please try again."); }

    // Bots that fill the hidden field remain stored for review but do not consume owner-email allowance.
    if (data.trap || !isQuestionKind(data.kind)) return { saved: true, limited: false, notified: false };
    const { notifyOwner } = await import("@lovable.dev/email-js");
    const subject = data.kind === "care" ? "New VA Navigator care question" : "New VA Navigator general question";
    const text = [
      `Type: ${data.kind === "care" ? "Care question" : "General question"}`,
      data.displayName ? `Name: ${data.displayName}` : "Name: Not provided",
      data.email ? `Reply email: ${data.email}` : "Reply email: Not provided",
      data.page ? `Page: ${data.page}` : null,
      "",
      data.message,
    ].filter((line) => line !== null).join("\n");
    const notification = await notifyOwner(
      { subject, text, ...(data.email ? { replyTo: data.email } : {}) },
      { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `question-${saved.id}` },
    );
    return { saved: true, limited: false, notified: notification.sent };
  });

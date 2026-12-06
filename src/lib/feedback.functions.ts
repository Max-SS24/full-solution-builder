import { createServerFn } from "@tanstack/react-start";
import { feedbackSchema, overLimit } from "./feedback";

// Public endpoint: anyone may send feedback; only admins can read it (RLS).
export const submitFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => feedbackSchema.parse(input))
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { viewerId } = await import("./guest-limit.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = await viewerId();
    const h = getRequest()?.headers;
    const ip = h?.get("cf-connecting-ip") ?? h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "none";
    const raw = new TextEncoder().encode("feedback|" + (userId ?? ip));
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", raw))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supabaseAdmin.from("feedback").select("id", { count: "exact", head: true }).eq("sender_hash", hash).gte("created_at", since);
    if (overLimit(count ?? 0)) return { saved: false, limited: true };
    const { error } = await supabaseAdmin.from("feedback").insert({ kind: data.kind, message: data.message, page: data.page ?? null, user_id: userId, sender_hash: hash });
    if (error) { console.error("[feedback]", error.message); throw new Error("Your feedback couldn't be saved. Please try again."); }
    return { saved: true, limited: false };
  });

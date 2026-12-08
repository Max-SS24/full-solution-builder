import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { styleProfile, templateDraft } from "./portal-message";

const Input = z.object({
  need: z.string().max(120).nullable(), format: z.string().max(60).nullable(), payment: z.string().max(80).nullable(),
  provider: z.string().max(160).nullable(), vaReferral: z.boolean(), usePastChats: z.boolean(),
  currentChat: z.array(z.string().max(2000)).max(40),
});

/** Signed-in draft: tone learned from the owner's own saved chats (traits only), wording by the AI. */
export const draftPortalMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data, context }) => {
    let texts = data.currentChat;
    if (data.usePastChats) {
      const { data: rows } = await context.supabase.from("search_history").select("messages").order("created_at", { ascending: false }).limit(20);
      for (const row of rows ?? []) {
        const msgs = Array.isArray(row.messages) ? row.messages as { role?: string; content?: string }[] : [];
        for (const m of msgs) if (m?.role === "user" && typeof m.content === "string") texts = [...texts, m.content];
      }
    }
    const style = styleProfile(texts.slice(0, 200));
    const fields = { ...data, style };
    const fallback = templateDraft(fields);
    try {
      const { draftWithAi } = await import("./portal.server");
      const text = await draftWithAi(fields, fallback);
      return { text: text || fallback, style };
    } catch (e) {
      console.error("[portal-draft]", e);
      return { text: fallback, style };
    }
  });

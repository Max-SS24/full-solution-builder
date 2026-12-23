import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Permanently erases the signed-in user's account and all their data.
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    // The page redirect is not enough: a password-only session must not erase a code-protected account.
    const { requireCodeCleared } = await import("./mfa-gate.server");
    await requireCodeCleared(supabase);
    await supabase.from("search_history").delete().eq("user_id", userId);
    await supabase.from("user_preferences").delete().eq("user_id", userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // These security tables have no cascade from auth users, so erase them explicitly.
    for (const t of ["mfa_recovery_codes", "mfa_recovery_events", "mfa_recovery_attempts", "mfa_proofs", "mfa_sessions", "user_security"] as const) {
      const { error: e } = await supabaseAdmin.from(t).delete().eq("user_id", userId);
      if (e) throw new Error("Could not delete account data");
    }
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw new Error("Could not delete account");
    return { ok: true };
  });

// Everything we store about the signed-in user, for "Download my data" (no secrets or code hashes).
export const exportMyData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId, claims } = context;
    const [history, prefs, security, recovery] = await Promise.all([
      supabase.from("search_history").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("user_security").select("email_mfa, updated_at").eq("user_id", userId).maybeSingle(),
      supabase.from("mfa_recovery_events").select("*").eq("user_id", userId),
    ]);
    if (history.error || prefs.error) throw new Error("Could not export your data");
    const { buildDataExport } = await import("./data-export");
    return { json: buildDataExport({ userId, email: (claims as { email?: string }).email ?? null, prefs: (prefs.data as { prefs?: unknown } | null)?.prefs ?? null, history: history.data ?? [], security: security.data, recovery: recovery.data ?? [] }) };
  });

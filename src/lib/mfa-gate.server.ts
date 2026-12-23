type RpcClient = { rpc: (fn: "has_mfa_cleared") => PromiseLike<{ data: unknown; error: unknown }> };

/** Stops a sensitive action unless this session has passed the account's sign-in code (when one is on). */
export async function requireCodeCleared(supabase: RpcClient) {
  const { data, error } = await supabase.rpc("has_mfa_cleared");
  if (error || data !== true) throw new Error("Enter your sign-in code before doing this.");
}

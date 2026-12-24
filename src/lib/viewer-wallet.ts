import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

// React's cache is scoped to one server render. Never persist a balance across
// requests or reuse this display value for an authorization or payment decision.
export const viewerWallet = cache(async (userId: string) => {
  const db = await createClient();
  return await db.from("wallets").select("balance, reserved_balance")
    .eq("user_id", userId).maybeSingle();
});

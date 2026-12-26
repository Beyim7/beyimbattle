import { invalidatePush } from "@/lib/player-push-browser";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database";

const watched = new WeakSet<object>();

export function createClient() {
  const client = createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
  if (typeof window !== "undefined" && !watched.has(client)) {
    watched.add(client);
    client.auth.onAuthStateChange(event => {
      if (event !== "INITIAL_SESSION" && event !== "TOKEN_REFRESHED") invalidatePush();
    });
  }
  return client;
}

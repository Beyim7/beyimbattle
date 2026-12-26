import { combineChunks, createServerClient, stringFromBase64URL } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";

// A background response may arrive after another player has signed in.
// Read the SDK's chunked cookie without giving the SDK a refresh token or
// a cookie writer. The route must authenticate this untrusted JWT remotely.
export async function createPushClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token";
  const snapshot = (await cookies()).getAll();
  const raw = await combineChunks(key, name => snapshot.find(c => c.name === name)?.value);
  if (!raw) return null;
  let jwt: unknown;
  try {
    jwt = JSON.parse(raw.startsWith("base64-") ? stringFromBase64URL(raw.slice(7)) : raw)?.access_token;
  } catch { return null; }
  if (typeof jwt !== "string" || !jwt) return null;
  const client = createSupabaseClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return { client, jwt };
}

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component; middleware handles cookie refresh.
          }
        },
      },
    }
  );
}

/**
 * Server-only privileged client using SUPABASE_SECRET_KEY.
 * Returns null if SUPABASE_SECRET_KEY is not configured in local environment.
 */
export function createServiceRoleClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secretKey) return null;

  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    secretKey,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

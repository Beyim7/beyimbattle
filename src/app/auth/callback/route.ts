import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function sanitizeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) {
    return "/dashboard";
  }
  return raw;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = sanitizeNext(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { data: exchangedSession, error } =
      await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      // The PKCE code exchange is authoritative. Fail closed if the active
      // cookie session does not match the user returned for that code instead
      // of continuing under a stale browser identity.
      if (
        userError ||
        !user ||
        !exchangedSession.user ||
        user.id !== exchangedSession.user.id
      ) {
        await supabase.auth.signOut({ scope: "local" });
        return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
      }

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("profile_complete")
          .eq("id", user.id)
          .maybeSingle();

        if (!profile || !profile.profile_complete) {
          return NextResponse.redirect(`${origin}/onboarding`);
        }

        const { data: roles } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id);
        const isAdmin = (roles ?? []).some(
          (r) => r.role === "admin" || r.role === "super_admin"
        );
        if (isAdmin && next.startsWith("/admin")) {
          const { data: aal } =
            await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aal?.currentLevel !== "aal2") {
            return NextResponse.redirect(`${origin}/admin/mfa`);
          }
        }
      }

      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}

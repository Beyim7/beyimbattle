import { navigationRead } from "../navigation-read";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

export function finalizeSessionResponse(
  request: NextRequest,
  supabaseResponse: NextResponse,
  hasClaims: boolean,
  supabaseHeaders: Record<string, string> = {}
): NextResponse {
  const pathname = request.nextUrl.pathname;
  const isProtected =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/onboarding");

  if (!hasClaims && isProtected) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("next");
    const destination = pathname + url.search;
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", destination);

    const redirectResponse = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    Object.entries(supabaseHeaders).forEach(([key, value]) => {
      redirectResponse.headers.set(key, value);
    });
    return redirectResponse;
  }

  return supabaseResponse;
}

export async function updateSession(request: NextRequest) {
  // Push POSTs authenticate independently. Keep the maintenance gate,
  // but never let a delayed background response rotate browser cookies.
  const backgroundPush = /^\/api\/player-push(?:\/deliver)?\/?$/.test(request.nextUrl.pathname);
  let supabaseResponse = NextResponse.next({ request });
  const supabaseHeaders: Record<string, string> = {};

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return backgroundPush ? [] : request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          if (headers) {
            Object.assign(supabaseHeaders, headers);
            Object.entries(headers).forEach(([key, value]) =>
              supabaseResponse.headers.set(key, value)
            );
          }
        },
      },
    }
  );

  const path = request.nextUrl.pathname;
  const [{ data }, maintenance] = await Promise.all([
    supabase.auth.getClaims(),
    maintenanceExempt(path) ? null : navigationRead(signal => supabase.from("platform_settings")
      .select("maintenance_mode").eq("id", true).abortSignal(signal).single()),
  ]);
  const claims = data?.claims;

  if (maintenance) {
    const { data: settings, error } = maintenance;
    if (error) console.error("Maintenance setting unavailable", error.code);
    if (error || settings?.maintenance_mode) {
      const roles = claims?.sub
        ? await supabase.from("user_roles").select("role").eq("user_id", claims.sub)
        : null;
      const admin = roles?.data?.some(({ role }) => role === "admin" || role === "super_admin");
      const api = path.startsWith("/api/");
      if (!admin || claims?.aal !== "aal2") {
        const message = error ? "Service temporarily unavailable" : "Maintenance in progress";
        const response = admin && !api
          ? NextResponse.redirect(new URL("/admin/mfa?next=" + encodeURIComponent(path + request.nextUrl.search), request.url))
          : api
            ? NextResponse.json({ error: message }, { status: 503 })
            : new NextResponse('<!doctype html><meta name="viewport" content="width=device-width"><title>BEYIM BATTLE ZONE</title><main style="background:#050806;color:#f4f7f4;font:18px system-ui;text-align:center;padding:25vh 1rem;min-height:50vh"><b style="color:#a3ff12">BEYIM BATTLE ZONE</b><h1>' + message + '</h1><p>Please try again later.</p><a style="color:#a3ff12" href="/login?next=/admin">Administrator login</a></main>', { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
        response.headers.set("Cache-Control", "private, no-store");
        for (const cookie of supabaseResponse.cookies.getAll()) response.cookies.set(cookie);
        return response;
      }
    }
  }

  return finalizeSessionResponse(
    request,
    supabaseResponse,
    Boolean(claims),
    supabaseHeaders
  );
}

export function maintenanceExempt(path: string) {
  return ["/login", "/auth/confirm", "/auth/callback", "/forgot-password", "/reset-password", "/admin/mfa", "/api/admin/mfa/audit", "/api/health"].includes(path.replace(/\/$/, ""));
}

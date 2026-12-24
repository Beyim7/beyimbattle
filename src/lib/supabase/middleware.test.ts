import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest, NextResponse } from "next/server";
import { finalizeSessionResponse, maintenanceExempt } from "./middleware";

function responseWithRefreshedSession() {
  const response = NextResponse.next();
  response.cookies.set("sb-auth-token.0", "access-token-part", {
    path: "/",
    maxAge: 3600,
    sameSite: "lax",
    secure: true,
    httpOnly: false,
  });
  response.cookies.set("sb-auth-token.1", "refresh-token-part", {
    path: "/account",
    domain: "auth.example.test",
    expires: new Date("2030-01-02T03:04:05.000Z"),
    sameSite: "strict",
    secure: true,
    httpOnly: true,
  });
  response.headers.set(
    "cache-control",
    "private, no-cache, no-store, must-revalidate, max-age=0"
  );
  response.headers.set("expires", "0");
  response.headers.set("pragma", "no-cache");
  return response;
}

function cookieDetails(response: NextResponse) {
  return response.cookies.getAll().map((cookie) => ({
    name: cookie.name,
    value: cookie.value,
    path: cookie.path,
    domain: cookie.domain,
    maxAge: cookie.maxAge,
    // ResponseCookies derives Expires from Max-Age using the current response
    // time; compare explicit Expires only when Max-Age is not present.
    expires: cookie.maxAge
      ? undefined
      : cookie.expires instanceof Date
        ? cookie.expires.toISOString()
        : cookie.expires === undefined
          ? undefined
          : new Date(cookie.expires).toISOString(),
    sameSite: cookie.sameSite,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
  }));
}

test("unauthenticated dashboard redirect preserves refreshed cookies and next URL", () => {
  const request = new NextRequest(
    "https://beyimbattle.vercel.app/dashboard?tab=profile&next=%2Fold-route"
  );
  const response = responseWithRefreshedSession();
  const expectedCookies = cookieDetails(response);

  const result = finalizeSessionResponse(request, response, false, {
    "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0",
    expires: "0",
    pragma: "no-cache",
  });

  assert.equal(result.status, 307);
  const location = new URL(result.headers.get("location")!);
  assert.equal(location.origin, "https://beyimbattle.vercel.app");
  assert.equal(location.pathname, "/login");
  assert.equal(location.searchParams.get("next"), "/dashboard?tab=profile");
  assert.equal(location.searchParams.get("tab"), null);
  assert.deepEqual(cookieDetails(result), expectedCookies);
  assert.equal(
    result.headers.get("cache-control"),
    "private, no-cache, no-store, must-revalidate, max-age=0"
  );
  assert.equal(result.headers.get("expires"), "0");
  assert.equal(result.headers.get("pragma"), "no-cache");
});

test("unauthenticated admin requests retain the existing login protection", () => {
  const request = new NextRequest("https://beyimbattle.vercel.app/admin/users");
  const response = responseWithRefreshedSession();

  const result = finalizeSessionResponse(request, response, false);

  assert.equal(result.status, 307);
  const location = new URL(result.headers.get("location")!);
  assert.equal(location.pathname, "/login");
  assert.equal(location.searchParams.get("next"), "/admin/users");
  assert.deepEqual(cookieDetails(result), cookieDetails(response));
});

test("authenticated requests keep the normal response and its refreshed cookies", () => {
  const request = new NextRequest("https://beyimbattle.vercel.app/dashboard");
  const response = responseWithRefreshedSession();
  const expectedCookies = cookieDetails(response);

  const result = finalizeSessionResponse(request, response, true, {
    "cache-control": "private, no-cache, no-store, must-revalidate, max-age=0",
    expires: "0",
    pragma: "no-cache",
  });

  assert.strictEqual(result, response);
  assert.deepEqual(cookieDetails(result), expectedCookies);
  assert.equal(
    result.headers.get("cache-control"),
    "private, no-cache, no-store, must-revalidate, max-age=0"
  );
});

test("unauthenticated public routes keep the normal response", () => {
  const request = new NextRequest("https://beyimbattle.vercel.app/tournaments");
  const response = responseWithRefreshedSession();

  const result = finalizeSessionResponse(request, response, false);

  assert.strictEqual(result, response);
  assert.deepEqual(cookieDetails(result), cookieDetails(response));
});

test("maintenance keeps authentication reachable and blocks ordinary routes", () => {
  for (const path of ["/login", "/auth/callback", "/admin/mfa", "/api/admin/mfa/audit"]) assert.ok(maintenanceExempt(path));
  for (const path of ["/", "/dashboard", "/admin", "/admin/mfa/other", "/api/upload", "/api/contact"]) assert.equal(maintenanceExempt(path), false);
});

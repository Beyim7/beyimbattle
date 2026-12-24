import { cache } from "react";
import { failed } from "./query-status";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";

export type AppRole = "player" | "moderator" | "admin" | "super_admin";

export interface ViewerContext {
  user: {
    id: string;
    email: string | null;
    emailConfirmedAt: string | null;
  } | null;
  profile: Tables<"profiles"> | null;
  roles: AppRole[];
  highestRole: AppRole;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isStaff: boolean;
  aal: {
    currentLevel: "aal1" | "aal2" | null;
    nextLevel: "aal1" | "aal2" | null;
    verifiedTotpCount: number;
  };
}

export const getViewerContext = cache(async function getViewerContext(): Promise<ViewerContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      user: null,
      profile: null,
      roles: [],
      highestRole: "player",
      isAdmin: false,
      isSuperAdmin: false,
      isStaff: false,
      aal: { currentLevel: null, nextLevel: null, verifiedTotpCount: 0 },
    };
  }

  const [{ data: profile, error: profileError }, { data: roleRows, error: roleError }, { data: aalData, error: aalError }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);

  if (failed("viewer context", profileError || roleError)) throw new Error("Account unavailable");
  const roles = (roleRows ?? []).map((r) => r.role as AppRole);
  const highestRole: AppRole = roles.includes("super_admin")
    ? "super_admin"
    : roles.includes("admin")
      ? "admin"
      : roles.includes("moderator")
        ? "moderator"
        : "player";

  if ((roles.includes("admin") || roles.includes("super_admin")) && (aalError || !aalData)) {
    throw new Error("Could not verify administrator MFA. Please retry.");
  }
  // listFactors() calls getUser() again. Use the same server-verified user
  // snapshot as the identity check above. The separate AAL check stays mandatory.
  const verifiedTotpCount = (user.factors ?? []).filter(
    (f) => f.factor_type === "totp" && f.status === "verified"
  ).length;

  return {
    user: {
      id: user.id,
      email: user.email ?? null,
      emailConfirmedAt: user.email_confirmed_at ?? null,
    },
    profile: profile ?? null,
    roles,
    highestRole,
    isAdmin: roles.includes("admin") || roles.includes("super_admin"),
    isSuperAdmin: roles.includes("super_admin"),
    isStaff:
      roles.includes("moderator") ||
      roles.includes("admin") ||
      roles.includes("super_admin"),
    aal: {
      currentLevel: (aalData?.currentLevel as "aal1" | "aal2" | null) ?? "aal1",
      nextLevel: (aalData?.nextLevel as "aal1" | "aal2" | null) ?? "aal1",
      verifiedTotpCount,
    },
  };
});

export async function requirePlayerContext(): Promise<
  ViewerContext & { user: NonNullable<ViewerContext["user"]>; profile: Tables<"profiles"> }
> {
  const ctx = await getViewerContext();
  if (!ctx.user) {
    redirect("/login");
  }
  if (!ctx.profile || !ctx.profile.profile_complete) {
    redirect("/onboarding");
  }
  return ctx as ViewerContext & {
    user: NonNullable<ViewerContext["user"]>;
    profile: Tables<"profiles">;
  };
}

export async function requireAdminContext(): Promise<
  ViewerContext & { user: NonNullable<ViewerContext["user"]>; profile: Tables<"profiles"> }
> {
  const ctx = await requirePlayerContext();
  if (!ctx.isAdmin) {
    redirect("/dashboard?error=unauthorized");
  }
  if (ctx.aal.currentLevel !== "aal2") {
    redirect("/admin/mfa");
  }
  return ctx;
}

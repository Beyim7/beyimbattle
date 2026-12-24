import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";

const auditSchema = z.object({
  event: z.enum([
    "enrollment_started",
    "enrollment_confirmed",
    "enrollment_failed",
    "admin_mfa_challenge_succeeded",
    "admin_access_denied",
  ]),
  result: z.enum(["success", "failure", "pending"]).optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [roles, assurance] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);
  if (assurance.data?.currentLevel !== "aal2" ||
      !roles.data?.some(({ role }) => role === "admin" || role === "super_admin")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = auditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid audit payload" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ error: "Audit unavailable" }, { status: 503 });
  const { error } = await service.rpc("write_admin_mfa_audit_event", {
    p_actor_id: user.id,
    p_event: parsed.data.event,
    p_result: parsed.data.result ?? "success",
  });
  if (error) {
    console.error("MFA audit failed", error.code);
    return NextResponse.json({ error: "Audit unavailable" }, { status: 503 });
  }

  return NextResponse.json({ ok: true });
}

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

  const body = await request.json().catch(() => null);
  const parsed = auditSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid audit payload" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (service) {
    await service.rpc("write_admin_mfa_audit_event", {
      p_actor_id: user.id,
      p_event: parsed.data.event,
      p_result: parsed.data.result ?? "success",
    });
  }

  return NextResponse.json({ ok: true });
}

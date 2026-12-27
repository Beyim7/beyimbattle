import { createPushClient, createServiceRoleClient } from "@/lib/supabase/server";
import { deviceRequest, display, pushMessage } from "@/lib/player-push";
import { sendPlayerPush, vapid } from "@/lib/send-player-push";
import { confirmAtEdge, edgeConfigured } from "@/lib/player-push-edge";
import { z } from "zod";
import { noticeDestination } from "@/lib/manual-notice";

// Enrollment uses Node crypto and web-push. The scheduled dispatcher stays on Supabase.
export const runtime = "nodejs";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("content-type") !== "application/json") return new Response(null, { status: 403 });
  const input = deviceRequest.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  if (process.env.PLAYER_PUSH_PAUSED === "1" && ["enable", "confirm", "display", "verify"].includes(input.data.action))
    return new Response(null, { status: 503 });

  const snapshot = await createPushClient();
  if (!snapshot) return new Response(null, { status: 401 });
  // Pin both verifications to the same access token. Cookie storage alone
  // is never trusted for identity. No JWT is persisted in the push database.
  const { client, jwt } = snapshot;
  const { data: { user } } = await client.auth.getUser(jwt);
  if (!user || user.is_anonymous) return new Response(null, { status: 401 });
  const { data } = await client.auth.getClaims(jwt);
  const sid = z.string().uuid().safeParse(data?.claims.session_id);
  const exp = data?.claims.exp;
  if (!exp || !Number.isSafeInteger(exp) || exp * 1000 <= Date.now() + 5000)
    return new Response(null, { status: 401 });
  if (input.data.action === "revoke" && input.data.session !== data?.claims.session_id)
    return new Response(null, { status: 409 });
  if (!sid.success || data?.claims.sub !== user.id) return new Response(null, { status: 403 });

  const db = createServiceRoleClient();
  if (!db) return new Response(null, { status: 503 });
  const { action, ...device } = input.data;
  if (action !== "confirm" && action !== "display" && action !== "verify" &&
      request.headers.get("x-push-actor") !== user.id) return new Response(null, { status: 409 });
  const result = await db.rpc("player_push_manage", {
    uid: user.id, sid: sid.data, action, device: { ...device, verifiedExp: exp }
  });
  if (result.error) return new Response(null, { status: 503 });
  if (action === "verify" && result.data) {
    const binding = display.extend({ tag: z.string().regex(/^[a-f0-9]{64}$/) }).safeParse(result.data);
    const open = input.data.action === "verify" && input.data.open;
    const [latest, route] = await Promise.all([
      client.auth.getUser(jwt),
      open ? db.rpc("manual_notice_destination", { p_job: open, p_user: user.id, p_session: sid.data }) : null
    ]);
    if (!binding.success || latest.error || latest.data.user?.id !== user.id ||
        latest.data.user.is_anonymous || exp * 1000 <= Date.now() + 5000)
      return new Response(null, { status: 403 });
    // A promotion, release or logout can commit during the Auth round trip.
    // Repeat only the read-only decision, never the single-use redemption.
    const final = await db.rpc("player_push_manage", {
      uid: user.id, sid: sid.data, action: "verify", device
    });
    const checked = display.extend({ tag: z.string().regex(/^[a-f0-9]{64}$/) }).safeParse(final.data);
    if (final.error || !checked.success || checked.data.generation !== binding.data.generation ||
        checked.data.tag !== binding.data.tag || exp * 1000 <= Date.now() + 5000)
      return new Response(null, { status: 403 });
    const destination = route?.data && noticeDestination(route.data);
    return Response.json(destination ? { ...checked.data, destination } : checked.data, { headers: { "Cache-Control": "no-store" } });
  }
  if (action === "inspect" && result.data) {
    return Response.json(result.data, { headers: { "Cache-Control": "no-store" } });
  }
  if (action !== "status" && !result.data) return new Response(null, { status: 403 });
  if (input.data.action === "enable") {
    const credentials = vapid();
    const token = z.string().uuid().safeParse(result.data);
    if (!token.success || (!credentials && !edgeConfigured())) return new Response(null, { status: 503 });
    const { endpoint, keys } = input.data;
    const latest = await client.auth.getUser(jwt);
    if (latest.error || latest.data.user?.id !== user.id || latest.data.user.is_anonymous)
      return new Response(null, { status: 403 });
    const permit = await db.rpc("player_push_manage", {
      uid: user.id, sid: sid.data, action: "dispatch", device: { endpoint, token: token.data }
    });
    if (permit.error || permit.data !== true || exp * 1000 <= Date.now() + 5000) return new Response(null, { status: 403 });
    const accepted = credentials
      ? (await sendPlayerPush({ endpoint, keys }, "confirm", token.data, credentials)).outcome === "accepted"
      : await confirmAtEdge({ uid: user.id, sid: sid.data, exp, endpoint, keys, token: token.data });
    if (!accepted) {
      await db.rpc("player_push_manage", { uid: user.id, sid: sid.data, action: "cancel", device: { endpoint, token: token.data } });
      return new Response(null, { status: 503 });
    }
    return Response.json({ pending: true }, { status: 202 });
  }
  if (input.data.action === "display") {
    const content = display.safeParse(result.data);
    if (!content.success) return new Response(null, { status: 403 });
    return Response.json({ ...pushMessage(input.data.token), generation: content.data.generation },
      { headers: { "Cache-Control": "no-store" } });
  }
  if (input.data.action === "confirm" && result.data === true) {
    const binding = await db.rpc("player_push_manage", {
      uid: user.id, sid: sid.data, action: "verify", device: { endpoint: input.data.endpoint }
    });
    if (binding.error || !binding.data || typeof binding.data !== "object") return new Response(null, { status: 403 });
    return Response.json({ ...binding.data, enabled: true }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ enabled: action === "status" && result.data === true });
}

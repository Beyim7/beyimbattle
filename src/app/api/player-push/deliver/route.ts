import { drain } from "@/lib/player-push-drain";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { authorized } from "@/lib/player-push";
import { sendPlayerPush, vapid } from "@/lib/send-player-push";

export const runtime = "nodejs";
export async function POST(request: Request) {
  if (process.env.PLAYER_PUSH_PAUSED === "1") return new Response(null, { status: 503 });
  const event = authorized(request.headers.get("x-push-signature"), await request.text(),
    process.env.PLAYER_PUSH_WEBHOOK_SECRET);
  if (!event) return new Response(null, { status: 401 });
  const db = createServiceRoleClient();
  const credentials = vapid();
  const unavailable = () => new Response(null, { status: 503 });
  if (!credentials || !db) return unavailable();

  return drain(db, event, credentials, sendPlayerPush);
}

import { z } from "zod";
import type { createServiceRoleClient } from "@/lib/supabase/server";
import { delivery } from "@/lib/player-push";
import type { sendPlayerPush, vapid } from "@/lib/send-player-push";

const batch = z.object({
  items: z.array(z.object({ job: z.string().uuid(), ticket: z.string().uuid() })).max(8),
  more: z.boolean()
});

// Node and Supabase Edge use the same fenced queue state machine.
export async function drain(db: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  { nonce, issued }: { nonce: string; issued: number },
  credentials: NonNullable<ReturnType<typeof vapid>>, send: typeof sendPlayerPush,
  validate = (raw: unknown) => delivery.safeParseAsync(raw)) {
  const unavailable = () => new Response(null, { status: 503 });
  const claimed = await db.rpc("player_push_batch", { nonce, issued });
  if (claimed.error) return unavailable();
  if (!claimed.data) return new Response(null, { status: 409 });
  const result = batch.safeParse(claimed.data);
  if (!result.success) return unavailable();

  const counts = { claimed: result.data.items.length, authorized: 0, accepted: 0, retried: 0,
    rejected: 0, expired: 0, ambiguous: 0, skipped: 0 };
  const finished = await Promise.all(result.data.items.map(async lease => {
    const target = await db.rpc("player_push_authorize", lease);
    if (target.error) return false;
    if (!target.data) {
      counts.skipped++;
      return true;
    }
    counts.authorized++;
    const device = await validate(target.data);
    const outcome = device.success
      ? await send(device.data, "display", lease.job, credentials)
      : { outcome: "failed", wait_seconds: 0 };
    const saved = await db.rpc("player_push_finish", { ...lease, ...outcome });
    if (saved.error) return false;
    // A display can redeem the token before finish. Provider acceptance
    // remains real even when that conditional update no longer matches.
    if (outcome.outcome === "accepted") counts.accepted++;
    else if (outcome.outcome === "unknown") counts.ambiguous++;
    else if (outcome.outcome === "expired") counts.expired++;
    else if (saved.data === "pending") counts.retried++;
    else counts.rejected++;
    return true;
  }));
  return finished.every(Boolean)
    ? Response.json({ more: result.data.more, counts })
    : unavailable();
}

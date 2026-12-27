import { Buffer } from "node:buffer";
import { createHmac, ECDH, timingSafeEqual } from "node:crypto";
import { z } from "zod";

// Never let a supplied endpoint turn the delivery worker into an HTTP proxy.
const endpoint = z.string().max(2048).regex(
  /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm|wp)\/|(?:[a-z0-9-]+\.)*push\.apple\.com\/|updates\.push\.services\.mozilla\.com\/wpush\/|[a-z0-9-]+\.notify\.windows\.com\/)[a-zA-Z0-9_:.~%?=&/-]+$/
);
const wireKeys = z.object({
  auth: z.string().regex(/^[\w-]{22}$/),
  p256dh: z.string().regex(/^B[\w-]{86}$/)
}).strict();
const keys = wireKeys.extend({
  p256dh: wireKeys.shape.p256dh.refine(key => {
    try {
      const bytes = Buffer.from(key, "base64url");
      return bytes.length === 65 && bytes[0] === 4 && !!ECDH.convertKey(bytes, "prime256v1");
    } catch { return false; }
  })
}).strict();

export const deviceRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("revoke"), scope: z.enum(["local", "global"]), session: z.string().uuid() }).strict(),
  z.object({ action: z.literal("enable"), endpoint, keys, installation: z.string().uuid().optional(),
    expirationTime: z.number().int().positive().max(8640000000000000).nullable().optional() }).strict(),
  z.object({ action: z.literal("status"), endpoint }).strict(),
  z.object({ action: z.literal("verify"), endpoint, job: z.string().uuid().optional(),
    open: z.string().uuid().optional() }).strict(),
  z.object({ action: z.literal("inspect"), fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    renew: z.boolean().optional() }).strict(),
  z.object({ action: z.literal("release"), fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    generation: z.string().regex(/^(absent|[a-f0-9]{64})$/) }).strict(),
  z.object({ action: z.enum(["confirm", "display"]), endpoint, token: z.string().uuid() }).strict()
]);
export const wireDelivery = z.object({ endpoint, keys: wireKeys });
export const delivery = wireDelivery.extend({ keys });
export const display = z.object({ generation: z.string().regex(/^[a-f0-9]{64}$/) });
export const hook = z.object({ action: z.literal("drain"), issued: z.number().int(),
  nonce: z.string().uuid() }).strict();

export function authorized(header: string | null, raw: string, secret?: string) {
  if (!secret || secret.length < 32 || !header || !/^[0-9a-f]{64}$/.test(header) || raw.length > 512) return null;
  const expected = createHmac("sha256", secret).update("player-push-v1\n" + raw).digest();
  if (!timingSafeEqual(Buffer.from(header, "hex"), expected)) return null;
  const parsed = hook.safeParse(parseBody(raw));
  if (!parsed.success || Math.abs(Date.now()/1000 - parsed.data.issued) > 60) return null;
  return parsed.data;
}

function parseBody(raw: string) {
  try { return JSON.parse(raw); } catch { return null; }
}

// No user-controlled text, categories, room fragments or notification details.
export function pushMessage(job: string) {
  return { job, body: "You have a new notification.", path: "/dashboard/notifications" };
}

import webpush from "web-push";
import type { PushSubscription } from "web-push";

export function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { subject, publicKey, privateKey } : null;
}

// Send only a random capability. The service worker must exchange it using
// the current player's cookies and browser endpoint before displaying anything.
export async function sendPlayerPush(target: PushSubscription, action: "confirm" | "display",
  token: string, credentials: NonNullable<ReturnType<typeof vapid>>) {
  try {
    await webpush.sendNotification(target, JSON.stringify({ action, token }), {
      vapidDetails: credentials, TTL: action === "confirm" ? 90 : 300,
      timeout: 8000, topic: token.replaceAll("-", "")
    });
    return { outcome: "accepted", wait_seconds: 0 };
  } catch (error) {
    return providerFailure(error);
  }
}

export function providerFailure(error: unknown) {
  const { statusCode: status, headers } = (error ?? {}) as {
    statusCode?: number; headers?: Record<string, string>
  };
  const retry = status === 429 || (status !== undefined && status >= 500 && status <= 599);
  const after = headers?.["retry-after"] ?? "0";
  const seconds = /^\d+$/.test(after) ? Number(after) : (Date.parse(after) - Date.now()) / 1000;
  return {
    outcome: status === 404 || status === 410 ? "expired" : retry ? "retry" : status ? "failed" : "unknown",
    wait_seconds: retry ? Math.min(3600, Math.max(0, Math.ceil(seconds || 0))) : 0
  };
}

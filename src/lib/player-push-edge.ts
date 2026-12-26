// Server-only. Pin privileged requests to this project, including during preview builds.
// The browser receives only the public VAPID key. No secret follows a redirect.
const origin = "https://pldekzlyoqceifuuksyf.supabase.co";

export function edgeConfigured() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL === origin && !!process.env.SUPABASE_SECRET_KEY &&
    !process.env.VAPID_PUBLIC_KEY && process.env.PLAYER_PUSH_PAUSED !== "1";
}

async function edge(path: "public-key" | "confirm", body?: string) {
  if (!edgeConfigured()) return null;
  try {
    return await fetch(origin + "/functions/v1/player-push-deliver/" + path, {
      method: body ? "POST" : "GET", body, cache: "no-store", redirect: "error",
      headers: { apikey: process.env.SUPABASE_SECRET_KEY!.trim(), "Content-Type": "application/json" },
      signal: AbortSignal.timeout(body ? 15000 : 4000)
    });
  } catch { return null; }
}

export async function pushPublicKey() {
  if (process.env.PLAYER_PUSH_PAUSED === "1") return null;
  if (process.env.VAPID_PUBLIC_KEY) return process.env.VAPID_PUBLIC_KEY;
  const response = await edge("public-key");
  if (!response?.ok) return null;
  const key = (await response.json().catch(() => null))?.publicKey;
  return typeof key === "string" && /^B[\w-]{86}$/.test(key) ? key : null;
}

export async function confirmAtEdge(device: {
  uid: string; sid: string; exp: number; token: string; endpoint: string;
  keys: { auth: string; p256dh: string }
}) {
  return (await edge("confirm", JSON.stringify(device)))?.status === 202;
}

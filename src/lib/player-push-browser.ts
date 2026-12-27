const ownerKey = "bbz.push.owner";
const pendingKey = "bbz.push.pending";
const installationKey = "bbz.push.installation";

// Never persist subscription endpoints or keys. Keep a memory fallback when
// browser storage is disabled. An installation ID cannot authorize delivery.
const memory = new Map<string, string>();
const unsaved = new Set<string>();
function read(key: string) {
  if (unsaved.has(key)) return memory.get(key);
  try { return localStorage.getItem(key) ?? undefined; }
  catch {
    try { return sessionStorage.getItem(key) ?? memory.get(key); }
    catch { return memory.get(key); }
  }
}
function remember(key: string, value?: string) {
  if (value) memory.set(key, value);
  else memory.delete(key);
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    unsaved.delete(key);
  } catch {
    unsaved.add(key);
    try {
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
    } catch { /* Memory only. */ }
  }
}


const lockName = "bbz.push.binding";
const priority = "bbz.push.logout";
const observed = new Map<string, string>();

export function invalidatePush() {
  const message = { type: "clear-player-push" };
  try {
    const sw = navigator.serviceWorker;
    if (sw?.controller) sw.controller.postMessage(message);
    else void sw?.getRegistration("/")?.then(reg => reg?.active?.postMessage(message)).catch(() => {});
  } catch { /* Fresh server verification is mandatory even without messaging. */ }
}

export async function authTransition<T>(operation: () => Promise<T>): Promise<T> {
  invalidatePush();
  const run = async () => {
    invalidatePush();
    try { return await operation(); } finally { invalidatePush(); }
  };
  return await (navigator.locks?.request("bbz.auth.transition", run) ?? run());
}

type Snapshot = { user: { id: string }; access_token: string; refresh_token: string };
type BrowserAuth = {
  getSession(): Promise<{ data: { session: Snapshot | null }; error?: unknown }>;
  getUser(jwt: string): Promise<{ data: { user: { id: string } | null } }>;
  admin: { signOut(jwt: string, scope: "global" | "local"): Promise<{ error: unknown }> };
};

// The default @supabase/ssr browser store may split a session across cookies.
// Compare the original chunks synchronously before removing only that session.
function captureCookies() {
  const key = "sb-" + new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0] + "-auth-token";
  const chunks = () => document.cookie.split(/;\s*/).filter(part => {
    const name = part.split("=", 1)[0];
    return name === key || (name.startsWith(key + ".") && /^\d+$/.test(name.slice(key.length + 1)));
  }).sort();
  const snapshot = chunks();
  return () => {
    if (!snapshot.length || snapshot.join(";") !== chunks().join(";")) return false;
    for (const part of snapshot) document.cookie = part.split("=", 1)[0] + "=; Max-Age=0; Path=/; SameSite=Lax";
    if (chunks().length) return false;
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event: "SIGNED_OUT", session: null });
      channel.close();
    }
    return true;
  };
}

// SDK signOut() selects the current session again. Its JWT-specific transport
// revokes only the captured principal, without clearing a replacement locally.
export async function logoutWithPush(actor: string | undefined, auth: BrowserAuth,
  scope: "global" | "local" = "global", capture = captureCookies) {
  if (!actor) return "changed";
  const { data: { session } } = await auth.getSession();
  if (!session || session.user.id !== actor) return "changed";
  const { access_token: jwt, refresh_token: refresh } = session;
  const matches = async () => {
    const { data, error } = await auth.getSession();
    return !error && data.session?.user.id === actor && data.session.access_token === jwt &&
      data.session.refresh_token === refresh;
  };
  return authTransition(async () => {
    // getSession may refresh the JWT and replace all SSR chunks. Snapshot
    // after that refresh, then verify both tokens again before revocation.
    const clear = capture();
    if ((await auth.getUser(jwt)).data.user?.id !== actor) return "failed";
    if (!await matches()) return "changed";
    // The decoded session is only a mismatch guard. The server verifies
    // its own cookie, identity and signed session before recording a denial.
    // Never depend on push availability to complete a real Auth sign-out.
    try {
      const payload = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const session = JSON.parse(atob(payload)).session_id;
      if (typeof session === "string") await fetch("/api/player-push", {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Push-Actor": actor },
        body: JSON.stringify({ action: "revoke", scope, session }), signal: AbortSignal.timeout(1500)
      });
    } catch { /* Auth revocation and independent server checks still apply. */ }
    if (!await matches()) return "changed";
    // Inspect, release and re-inspect each need the original session. Give
    // mobile round trips time to finish, but never block sign-out indefinitely.
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        reconcilePush(actor, true),
        new Promise<void>(resolve => { timeout = setTimeout(resolve, 6000); })
      ]);
    } finally {
      clearTimeout(timeout);
    }
    if (!await matches()) return "changed";
    if ((await auth.admin.signOut(jwt, scope)).error) return "failed";
    if (!await matches()) return "changed";
    return clear() ? "signed-out" : "failed";
  });
}

export async function prepareOAuth(auth: BrowserAuth) {
  const { data, error } = await auth.getSession();
  if (error) return false;
  return !data.session || await logoutWithPush(data.session.user.id, auth, "local") === "signed-out";
}

// These locks span all tabs in the origin. Forced work announces intent before
// joining the binding lock. Ordinary waiters yield without touching a device.
async function exclusive<T>(force: boolean, task: () => Promise<T>): Promise<T> {
  const locks = navigator.locks;
  if (!locks?.request || !locks.query) throw new Error("Coordination unavailable");
  if (force) return locks.request(priority, () => locks.request(lockName, task));
  return locks.request(lockName, async () => {
    const state = await locks.query();
    if ([...(state.held ?? []), ...(state.pending ?? [])].some(lock => lock.name === priority))
      throw new Error("Logout pending");
    return task();
  });
}

export async function pushRequest(actor: string, body: object) {
  const response = await fetch("/api/player-push", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Push-Actor": actor },
    credentials: "same-origin", cache: "no-store", redirect: "error",
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("Push verification unavailable");
  return response.json();
}

async function fingerprint(sub: PushSubscription) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function inspect(actor: string, sub: PushSubscription, renew = false) {
  const hash = await fingerprint(sub);
  const result = await pushRequest(actor, { action: "inspect", fingerprint: hash, renew });
  if (result.kind === "absent") return { hash, generation: "absent", tag: undefined, owned: false, enabled: false };
  if (!["owned", "foreign"].includes(result.kind) || !/^[a-f0-9]{64}$/.test(result.generation) ||
      !/^[a-f0-9]{64}$/.test(result.tag) || typeof result.enabled !== "boolean") throw new Error("Unknown binding");
  return { hash, generation: String(result.generation), tag: String(result.tag), owned: result.kind === "owned", enabled: result.enabled };
}

function record(actor: string, generation: string) {
  observed.set(actor, generation);
  remember(ownerKey, actor);
  remember(installationKey, generation);
  remember(pendingKey);
}

async function dismiss(worker: ServiceWorkerRegistration, tag: string) {
  const alerts = await worker.getNotifications();
  let ok = true;
  for (const alert of alerts) {
    if (alert.tag.startsWith("player-") && alert.data?.binding === tag) {
      try { alert.close(); } catch { ok = false; }
    }
  }
  if (!ok) throw new Error("Dismissal pending");
}

// Server verification is mandatory even when no storage marker survived.
// A foreign generation authorizes local rotation only, never server deletion.
async function release(actor: string, worker: ServiceWorkerRegistration, sub: PushSubscription,
  binding: Awaited<ReturnType<typeof inspect>>) {
  const latest = await worker.pushManager.getSubscription();
  if (latest?.endpoint !== sub.endpoint) throw new Error("Subscription changed");
  const pending = read(pendingKey)?.split(".");
  const tag = binding.tag ?? (pending?.[0] === binding.hash ? pending[2] : undefined);
  const marker = [binding.hash, binding.generation, tag].join(".");
  if (binding.owned) remember(pendingKey, marker);
  const result = await pushRequest(actor, { action: "release", generation: binding.generation,
    fingerprint: binding.hash });
  if (result.enabled !== false) throw new Error("Release denied");
  if ((await worker.pushManager.getSubscription())?.endpoint !== sub.endpoint) throw new Error("Rotated");
  const after = await inspect(actor, sub);
  if (after.generation !== "absent" && (binding.owned || after.generation !== binding.generation))
    throw new Error("Replacement binding");
  remember(pendingKey, marker);
  if (tag) await dismiss(worker, tag);
  if ((await worker.pushManager.getSubscription())?.endpoint !== sub.endpoint) throw new Error("Rotated");
  if (!await sub.unsubscribe()) throw new Error("Unsubscribe pending");
  observed.delete(actor);
  remember(ownerKey);
  remember(installationKey);
  remember(pendingKey);
}

export async function reconcilePush(actor?: string, force = false, player = true) {
  if (!actor || !navigator.serviceWorker) return false;
  const expected = observed.get(actor) ?? (read(ownerKey) === actor ? read(installationKey) : undefined);
  try {
    const initial = await navigator.serviceWorker.getRegistration("/");
    if (!initial) return false;
    const snapshot = await initial.pushManager.getSubscription();
    return await exclusive(force, async () => {
      const worker = await navigator.serviceWorker.getRegistration("/");
      if (!worker) return false;
      const sub = await worker.pushManager.getSubscription();
      if (!sub) return true;
      if (sub.endpoint !== snapshot?.endpoint) return false;
      const pending = read(pendingKey);
      // Logout, disable and a retry of failed cleanup must never renew consent.
      const binding = await inspect(actor, sub, !force && player && !pending);
      const retry = pending?.startsWith(binding.hash + "." + binding.generation + ".");
      if (force && (!binding.owned || (expected && expected !== binding.generation))) return false;
      if (!force && binding.owned && binding.enabled && !retry) {
        record(actor, binding.generation);
        return true;
      }
      if (!force && binding.owned && !binding.enabled && player && !retry) return false;
      if (!force && binding.generation === "absent" && !pending?.startsWith(binding.hash + "."))
        return false;
      await release(actor, worker, sub, binding);
      return true;
    });
  } catch { return false; }
}

// Hold the same lock through subscription creation, challenge and final status.
// A missing DB row is recoverable only on explicit user opt-in.
export async function changePush(actor: string, enable: boolean, worker: ServiceWorkerRegistration,
  subscribe: () => Promise<PushSubscription>, confirm: (sub: PushSubscription) => Promise<void>) {
  const expected = observed.get(actor) ?? (read(ownerKey) === actor ? read(installationKey) : undefined);
  const snapshot = await worker.pushManager.getSubscription();
  return exclusive(!enable, async () => {
    const old = await worker.pushManager.getSubscription();
    if (snapshot?.endpoint !== old?.endpoint) throw new Error("Subscription changed");
    if (old) {
      const binding = await inspect(actor, old, enable);
      if (!enable && (!binding.owned || expected !== binding.generation)) throw new Error("Stale enrollment");
      if (enable && binding.owned && binding.enabled) {
        record(actor, binding.generation);
        return;
      }
      await release(actor, worker, old, binding);
    }
    if (!enable) return;
    const sub = await subscribe();
    try {
      await confirm(sub);
      const binding = await inspect(actor, sub);
      if (!binding.owned || !binding.enabled) throw new Error("Enrollment unconfirmed");
      record(actor, binding.generation);
    } catch (error) {
      // Release only the exact attempted subscription under the original actor.
      const binding = await inspect(actor, sub);
      if (!binding.enabled && (binding.owned || binding.generation === "absent"))
        await release(actor, worker, sub, binding);
      throw error;
    }
  });
}

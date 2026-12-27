/* Network-only service worker: enables installability without caching private app data. */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  if (["/auth/callback", "/auth/confirm"].includes(requestUrl.pathname)) {
    generation++;
    const exchange = async () => {
      try { return await fetch(event.request); } finally { generation++; }
    };
    event.respondWith(self.navigator.locks?.request("bbz.auth.transition", exchange) ?? exchange());
    return;
  }
  event.respondWith(fetch(event.request));
});

const inbox = "/dashboard/notifications";
const destination = path => ["/dashboard", "/dashboard/tournaments", "/dashboard/teams",
  "/dashboard/wallet", "/dashboard/settings"].includes(path) ? path : inbox;

let generation = 0;
self.addEventListener("message", (event) => {
  if (event.data?.type !== "clear-player-push") return;
  generation++;
  // Stale messages may only cancel an in-flight response. Dismissal runs
  // exclusively in the page after a fenced server release.
});

self.addEventListener("push", (event) => {
  let payload;
  try { payload = event.data.json(); } catch { return; }
  if (!payload || !["confirm", "display"].includes(payload.action) ||
      !/^[a-f0-9-]{36}$/.test(payload.token)) return;
  const current = generation;
  const redeem = async () => {
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub || current !== generation) return;
    const response = await fetch("/api/player-push", {
      method: "POST", headers: { "Content-Type": "application/json" },
      credentials: "same-origin", cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ action: payload.action, token: payload.token, endpoint: sub.endpoint }),
    });
    if (!response.ok) return;
    const message = await response.json();
    const confirm = payload.action === "confirm";
    if (confirm ? message.enabled !== true : message.job !== payload.token || typeof message.body !== "string") return;

    if (current !== generation || !/^[a-f0-9]{64}$/.test(message.generation)) return;
    // Never hold the transition lock across initial redemption. A queued or
    // active account change wins over display. Check fresh cookies even when
    // the page was uncontrolled or a worker message was lost.
    const verifyAndShow = () => self.navigator.locks.request("bbz.auth.transition",
      { mode: "shared", ifAvailable: true }, async lock => {
        if (!lock || current !== generation) return false;
        const started = Date.now();
        const check = await fetch("/api/player-push", {
          method: "POST", headers: { "Content-Type": "application/json" },
          credentials: "same-origin", cache: "no-store", redirect: "error",
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({ action: "verify", endpoint: sub.endpoint,
            job: confirm ? undefined : payload.token }),
        });
        if (!check.ok) return false;
        const binding = await check.json();
        const active = await self.registration.pushManager.getSubscription();
        if (Date.now() < started || Date.now() - started >= 4000 ||
            binding.generation !== message.generation || !/^[a-f0-9]{64}$/.test(binding.tag) ||
            current !== generation || active?.endpoint !== sub.endpoint) return false;
        await self.registration.showNotification("BEYIM BATTLE ZONE", {
          body: confirm ? "Device notifications enabled." : "You have a new notification.",
          tag: "player-" + payload.token,
          icon: "/icons/app-v2-192.png",
          badge: "/icons/push-badge.png",
          data: { path: inbox, binding: binding.tag },
        });
        if (current === generation) return true;
        const alerts = await self.registration.getNotifications({ tag: "player-" + payload.token });
        for (const alert of alerts) if (alert.data?.binding === binding.tag) alert.close();
        return false;
      });
    // Enrollment already owns the binding lock. Ordinary alerts may not
    // race a release or a rotation during final verification and display.
    const shown = confirm ? await verifyAndShow() :
      await self.navigator.locks.request("bbz.push.binding", { mode: "shared", ifAvailable: true },
        lock => lock ? verifyAndShow() : false);
    if (shown && confirm) {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      windows.forEach(client => client.postMessage({ type: "player-push-confirmed" }));
    }
  };
  if (self.navigator?.locks) event.waitUntil(redeem().catch(() => {}));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const current = generation;
  const tag = event.notification.data?.binding;
  if (!self.navigator?.locks) return;
  const verifyAndOpen = async () => {
    if (!/^[a-f0-9]{64}$/.test(tag)) return;
    const started = Date.now();
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub) return;
    const open = /^player-[a-f0-9-]{36}$/.test(event.notification.tag) ? event.notification.tag.slice(7) : undefined;
    const check = await fetch("/api/player-push", {
      method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ action: "verify", endpoint: sub.endpoint, open }),
    });
    if (!check.ok) return;
    const checked = await check.json();
    if (checked.tag !== tag || current !== generation) return;
    const url = new URL(destination(checked.destination), self.location.origin);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const active = await self.registration.pushManager.getSubscription();
    if (active?.endpoint !== sub.endpoint || current !== generation ||
        Date.now() < started || Date.now() - started >= 4000) return;
    // Never focus a stale account's already-rendered private inbox.
    const existing = windows.find(client => client.url === url.href && client.navigate);
    // Start navigation under the locks, but never hold up logout waiting
    // for a page load. A failed navigation must not open a second window.
    return { navigation: existing ? existing.navigate(url.href).then(fresh =>
      current === generation && fresh ? fresh.focus() : undefined) : self.clients.openWindow(url.href) };
  };
  const shared = { mode: "shared", ifAvailable: true };
  event.waitUntil(self.navigator.locks.request("bbz.push.binding", shared, binding =>
    binding ? self.navigator.locks.request("bbz.auth.transition", shared, auth =>
      auth ? verifyAndOpen() : undefined) : undefined
  ).then(result => result?.navigation).catch(() => {}));
});

// Subscription rotation requires explicit fresh enrollment. Never issue
// endpoint-only deletion from a delayed pushsubscriptionchange event.

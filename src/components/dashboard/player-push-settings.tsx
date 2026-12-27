"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { changePush, pushRequest, reconcilePush } from "@/lib/player-push-browser";

async function registration() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Worker unavailable")), 10000))
  ]);
}

async function enroll(player: string, sub: PushSubscription) {
  let resolveProof!: () => void;
  const proof = new Promise<void>(resolve => { resolveProof = resolve; });
  const verified = (event: MessageEvent) => {
    if (event.data?.type === "player-push-confirmed") resolveProof();
  };
  navigator.serviceWorker.addEventListener("message", verified);
  try {
    await pushRequest(player, { action: "enable", ...sub.toJSON(), installation: crypto.randomUUID() });
    await Promise.race([proof, new Promise(resolve => setTimeout(resolve, 30000))]);

  } finally {
    navigator.serviceWorker.removeEventListener("message", verified);
  }
}

export function PlayerPushSettings({ publicKey, player }: { publicKey: string; player: string }) {
  const [permission, setPermission] = useState<NotificationPermission>();
  const [enabled, setEnabled] = useState<boolean>();
  const changing = useRef(false);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let revision = 0;
    async function check(id: number) {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (ios && !matchMedia("(display-mode: standalone)").matches) {
        setNotice("On iOS 16.4 or later, add this site to your Home Screen and open it from there.");
        return;
      }
      if (!window.isSecureContext || !("Notification" in window) ||
          !("PushManager" in window) || !("serviceWorker" in navigator) ||
          !navigator.locks?.request || !navigator.locks.query || !AbortSignal.timeout || !crypto.randomUUID) {
        setNotice("This browser does not support Web Push here.");
        return;
      }
      setPermission(Notification.permission);
      if (Notification.permission !== "granted") {
        setEnabled(false);
        return;
      }
      const worker = await registration();
      if (revision !== id) return;
      if (!await reconcilePush(player)) throw new Error("Cleanup pending");
      const sub = await worker.pushManager.getSubscription();
      const active = sub && (await pushRequest(player, { action: "status", endpoint: sub.endpoint })).enabled;
      if (revision === id) {
        setEnabled(Notification.permission === "granted" && active === true);
        setPermission(Notification.permission);
      }
    }
    function refresh() {
      if (changing.current) return;
      const id = ++revision;
      setBusy(true);
      setEnabled(undefined);
      setNotice("");
      check(id).catch(() => {
        if (revision === id) setNotice("Could not check this device. Reload to retry.");
      }).finally(() => { if (revision === id) setBusy(false); });
    }
    const resume = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", refresh);
    return () => {
      revision++;
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", refresh);
    };
  }, [player]);

  async function toggle() {
    if (busy || changing.current) return;
    changing.current = true;
    setBusy(true);
    setNotice("");
    try {
      const enable = enabled !== true;
      if (enable) {
        const result = Notification.permission === "default"
          ? await Notification.requestPermission() : Notification.permission;
        setPermission(result);
        if (result !== "granted") { setEnabled(false); return; }
      }
      const worker = await registration();
      await changePush(player, enable, worker, () => {
        const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }, async sub => {
        setNotice("Verifying this device with a test notification…");
        await enroll(player, sub);
      });
      setNotice("");
      setPermission(Notification.permission);
      setEnabled(enable && Notification.permission === "granted");
    } catch {
      setPermission(Notification.permission);
      setEnabled(undefined);
      setNotice("Could not complete the change. Reload to check your device and try again.");
    } finally { changing.current = false; setBusy(false); }
  }

  return (
    <section className="arena-panel space-y-3 rounded p-5" aria-label="Device notifications">
      <h2 className="font-display text-xl font-bold uppercase">Device notifications</h2>
      <p className="text-sm text-arena-muted">
        Get match reminders, tournament news and account updates even when the site is closed.
        Enable only on your own device. After signing out, enable again when you return.
      </p>
      <div className="text-sm" role="status">
        {permission && <p>Browser permission: {permission} · Subscription: {enabled === undefined ? "Unverified" : enabled ? "On" : "Off"}</p>}
        {permission === "denied" && <p>Notifications are blocked. Change your browser or device settings and reload to enable them.</p>}
        {notice || (busy && "Checking device…")}
      </div>
      {permission && (enabled || permission !== "denied") && (
        <Button loading={busy} variant={enabled ? "secondary" : "primary"} onClick={toggle}>
          {enabled ? "Disable Notifications" : "Enable Notifications"}
        </Button>
      )}
    </section>
  );
}

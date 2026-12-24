"use client";

import { useSyncExternalStore } from "react";
import { deviceZone, formatInstant } from "@/lib/timezone";

let current: string | undefined;
const listeners = new Set<() => void>();
function refresh() {
  current = deviceZone();
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      current = undefined;
    }
  };
}

export function useDeviceZone() {
  return useSyncExternalStore(subscribe, () => current ??= deviceZone(), () => null);
}

export function LocalTime({ value }: { value: string | null | undefined }) {
  const zone = useDeviceZone() ?? "UTC";
  return <span title={zone}>{formatInstant(value, zone)}</span>;
}

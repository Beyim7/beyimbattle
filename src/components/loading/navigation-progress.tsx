"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { shouldTrackNavigation } from "@/lib/loading/navigation";

const SHOW_DELAY_MS = 110;
const RECOVERY_TIMEOUT_MS = 12_000;
const FINISH_DELAY_MS = 220;

type ProgressState = "idle" | "loading" | "finishing";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [state, setState] = useState<ProgressState>("idle");
  const stateRef = useRef<ProgressState>("idle");
  const previousPathRef = useRef(routeKey);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    if (finishTimer.current) clearTimeout(finishTimer.current);
    showTimer.current = null;
    recoveryTimer.current = null;
    finishTimer.current = null;
  }, []);

  const finish = useCallback(() => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    showTimer.current = null;
    recoveryTimer.current = null;
    if (stateRef.current === "idle") return;
    stateRef.current = "finishing";
    setState("finishing");
    finishTimer.current = setTimeout(() => {
      stateRef.current = "idle";
      setState("idle");
      finishTimer.current = null;
    }, FINISH_DELAY_MS);
  }, []);

  const start = useCallback(() => {
    if (stateRef.current === "loading" || showTimer.current) return;
    if (stateRef.current === "finishing") {
      if (finishTimer.current) clearTimeout(finishTimer.current);
      finishTimer.current = null;
      stateRef.current = "idle";
      setState("idle");
    }
    showTimer.current = setTimeout(() => {
      showTimer.current = null;
      stateRef.current = "loading";
      setState("loading");
      recoveryTimer.current = setTimeout(finish, RECOVERY_TIMEOUT_MS);
    }, SHOW_DELAY_MS);
  }, [finish]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!shouldTrackNavigation(event, window.location.href)) return;
      // Next.js intercepts Link clicks with preventDefault before this microtask runs.
      // Track the eligible same-origin intent regardless; a changed route key finishes it.
      queueMicrotask(start);
    };
    const onPopState = () => start();
    const onPageHide = () => finish();
    const onNavigationError = () => finish();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beyim:navigation-error", onNavigationError);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beyim:navigation-error", onNavigationError);
      clearTimers();
    };
  }, [clearTimers, finish, start]);

  useEffect(() => {
    if (previousPathRef.current !== routeKey) {
      previousPathRef.current = routeKey;
      finish();
    }
  }, [finish, routeKey]);

  if (state === "idle") return null;
  return (
    <div className="navigation-progress-track" role="progressbar" aria-label="Loading page" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state === "finishing" ? 100 : undefined}>
      <div className={`navigation-progress-bar ${state === "finishing" ? "is-finishing" : "is-loading"}`} />
      <span className="sr-only" aria-live="polite">{state === "finishing" ? "Page ready" : "Loading page"}</span>
    </div>
  );
}

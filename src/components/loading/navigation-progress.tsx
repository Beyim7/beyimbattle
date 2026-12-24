"use client";

import { useCallback, useEffect, useRef } from "react";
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
  // Do not schedule React updates on the shared route tree during a transition.
  // This persistent indicator has no children depending on the current route.
  const track = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLSpanElement>(null);
  const announce = useCallback((message: string) => {
    if (live.current && live.current.textContent !== message) live.current.textContent = message;
  }, []);
  const stateRef = useRef<ProgressState>("idle");
  const previousPathRef = useRef(routeKey);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const paint = useCallback((state: ProgressState) => {
    stateRef.current = state;
    const node = track.current;
    if (!node) return;
    node.hidden = state === "idle";
    node.firstElementChild?.setAttribute("class", "navigation-progress-bar is-" + state);
    if (state === "finishing") node.setAttribute("aria-valuenow", "100");
    else node.removeAttribute("aria-valuenow");
  }, []);

  const clearTimers = useCallback(() => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    if (finishTimer.current) clearTimeout(finishTimer.current);
    showTimer.current = null;
    recoveryTimer.current = null;
    finishTimer.current = null;
  }, []);

  // Recovery, errors and leaving the page are not successful commits.
  const cancel = useCallback(() => {
    clearTimers();
    paint("idle");
    announce("");
  }, [announce, clearTimers, paint]);

  const finish = useCallback(() => {
    if (showTimer.current) clearTimeout(showTimer.current);
    if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    showTimer.current = null;
    recoveryTimer.current = null;
    if (stateRef.current !== "loading") return;
    paint("finishing");
    finishTimer.current = setTimeout(() => {
      // Only announce a settled route. A subsequent click cancels this timer.
      paint("idle");
      announce("Page ready");
      finishTimer.current = null;
    }, FINISH_DELAY_MS);
  }, [announce, paint]);

  const start = useCallback(() => {
    // Overlapping intents share one loading announcement. Restart the
    // watchdog for the latest intent without restarting the animation.
    if (stateRef.current === "loading") {
      if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
      recoveryTimer.current = setTimeout(cancel, RECOVERY_TIMEOUT_MS);
      return;
    }
    if (stateRef.current === "finishing") {
      clearTimers();
      paint("loading");
      recoveryTimer.current = setTimeout(cancel, RECOVERY_TIMEOUT_MS);
      return;
    }
    if (showTimer.current) return;
    announce("");
    showTimer.current = setTimeout(() => {
      showTimer.current = null;
      paint("loading");
      announce("Loading page");
      recoveryTimer.current = setTimeout(cancel, RECOVERY_TIMEOUT_MS);
    }, SHOW_DELAY_MS);
  }, [announce, cancel, clearTimers, paint]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!shouldTrackNavigation(event, window.location.href)) return;
      // Next.js intercepts Link clicks with preventDefault before this microtask runs.
      // Track the eligible same-origin intent regardless; a changed route key finishes it.
      queueMicrotask(start);
    };
    const onPopState = () => start();
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", cancel);
    window.addEventListener("beyim:navigation-error", cancel);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", cancel);
      window.removeEventListener("beyim:navigation-error", cancel);
      clearTimers();
    };
  }, [cancel, clearTimers, start]);

  useEffect(() => {
    if (previousPathRef.current !== routeKey) {
      previousPathRef.current = routeKey;
      finish();
    }
  }, [finish, routeKey]);

  return (
    <>
      <div ref={track} hidden className="navigation-progress-track" role="progressbar" aria-label="Loading page" aria-valuemin={0} aria-valuemax={100}>
        <div className="navigation-progress-bar" />
      </div>
      <span ref={live} className="sr-only" role="status" aria-live="polite" aria-atomic="true" />
    </>
  );
}

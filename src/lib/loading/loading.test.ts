import { navigationRead } from "../navigation-read";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { isEligibleInternalNavigation } from "@/lib/loading/navigation";

test("internal route changes are eligible; external, modified, same-route, and download links are ignored", () => {
  const current = "https://beyimbattle.vercel.app/dashboard";
  assert.equal(isEligibleInternalNavigation(current, "/tournaments"), true);
  assert.equal(isEligibleInternalNavigation(current, "/dashboard?tab=wallet"), true);
  assert.equal(isEligibleInternalNavigation(current, "https://outside.example/path"), false);
  assert.equal(isEligibleInternalNavigation(current, "/dashboard#top"), false);
  assert.equal(isEligibleInternalNavigation(current, "/tournaments", { target: "_blank" }), false);
  assert.equal(isEligibleInternalNavigation(current, "/file.pdf", { download: true }), false);
  assert.equal(isEligibleInternalNavigation(current, "/tournaments", { ctrlKey: true }), false);
});

test("submission lock blocks duplicate requests and can be retried after completion", () => {
  const lock = createSubmissionLock();
  assert.equal(lock.acquire(), true);
  assert.equal(lock.pending, true);
  assert.equal(lock.acquire(), false);
  lock.release();
  assert.equal(lock.pending, false);
  assert.equal(lock.acquire(), true);
  lock.release();
});

test("route transitions keep the current page instead of replacing it with page-wide skeletons", () => {
  const routeFallbacks = [
    "src/app/loading.tsx",
    "src/app/tournaments/loading.tsx",
    "src/app/tournaments/[slug]/loading.tsx",
    "src/app/dashboard/loading.tsx",
    "src/app/dashboard/wallet/loading.tsx",
    "src/app/players/loading.tsx",
    "src/app/players/[username]/loading.tsx",
    "src/app/leaderboard/loading.tsx",
    "src/app/admin/(protected)/loading.tsx",
    "src/app/teams/loading.tsx",
    "src/app/coins/loading.tsx",
  ];
  for (const route of routeFallbacks) {
    assert.equal(existsSync(join(process.cwd(), route)), false, `${route} must not replace the current page during navigation`);
  }
  for (const boundary of ["src/app/error.tsx", "src/app/dashboard/error.tsx", "src/app/admin/(protected)/error.tsx"]) {
    assert.equal(existsSync(join(process.cwd(), boundary)), true, `${boundary} should preserve retryable error handling`);
  }
});

test("global navigation progress starts for intercepted Next.js Link clicks", () => {
  const source = readFileSync(join(process.cwd(), "src/components/loading/navigation-progress.tsx"), "utf8");
  assert.match(source, /queueMicrotask\(start\)/);
  assert.doesNotMatch(source, /if \(!event\.defaultPrevented\) start\(\)/);
});

test("navigation progress is indeterminate and respects reduced motion", () => {
  const styles = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  assert.match(styles, /animation: beyim-nav-indeterminate/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.navigation-progress-bar\.is-loading[\s\S]*?animation: none/);
  assert.doesNotMatch(styles, /beyim-nav-progress 9s|width: 88%/);
});

test("shared buttons expose an accessible, duplicate-safe pending state", () => {
  const source = readFileSync(join(process.cwd(), "src/components/ui/button.tsx"), "utf8");
  assert.match(source, /aria-busy=\{buttonBusy/);
  assert.match(source, /disabled=\{disabled \|\| buttonBusy\}/);
  assert.match(source, /<Spinner/);
});


test("navigation and route errors include bounded recovery paths", () => {
  const nav = readFileSync(join(process.cwd(), "src/components/loading/navigation-progress.tsx"), "utf8");
  const routeError = readFileSync(join(process.cwd(), "src/components/loading/route-error.tsx"), "utf8");
  assert.match(nav, /RECOVERY_TIMEOUT_MS/);
  // Recovery must clear the live region, never announce a successful commit.
  assert.match(nav, /setTimeout\(cancel, RECOVERY_TIMEOUT_MS\)/);
  assert.doesNotMatch(nav, /setTimeout\(finish, RECOVERY_TIMEOUT_MS\)/);
  assert.match(nav, /window\.addEventListener\("beyim:navigation-error", cancel\)/);
  assert.match(nav, /window\.addEventListener\("pagehide", cancel\)/);
  assert.match(nav, /beyim:navigation-error/);
  assert.match(routeError, /beyim:navigation-error/);
  assert.match(routeError, /<Button onClick=\{reset\}>Try again<\/Button>/);
});

test("navigation reads abort a stalled request before a single recovery attempt", async () => {
  const signals: AbortSignal[] = [];
  const result = await navigationRead(async signal => {
    signals.push(signal);
    if (signals.length === 1) {
      await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
      return { error: "aborted" };
    }
    assert.equal(signals[0].aborted, true);
    assert.equal(signal.aborted, false);
    return { error: null };
  }, 10);
  assert.equal(result.error, null);
  assert.equal(signals.length, 2);
});

test("navigation reads preserve real errors and stop after a second timeout", async () => {
  let calls = 0;
  const denied = await navigationRead(async () => {
    calls++;
    return { error: "42501" };
  });
  assert.equal(denied.error, "42501");
  assert.equal(calls, 1);

  await assert.rejects(navigationRead(async signal => {
    calls++;
    await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
    throw new Error("aborted");
  }, 10), /aborted/);
  assert.equal(calls, 3);
});

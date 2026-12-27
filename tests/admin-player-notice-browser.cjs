// Run with node --test tests/admin-player-notice-browser.cjs and the browser QA dependencies.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");
const { build } = require("esbuild");

test("manual notification search, review, safe retries and responsive layout", async t => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { SendPlayerNotification } from "./src/components/admin/send-player-notification";
      createRoot(document.querySelector("#form")).render(<SendPlayerNotification />);
    ` },
    bundle: true, write: false, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "isolated", setup(b) {
      b.onResolve({ filter: /lib\/supabase\/client$/ }, () => ({ path: "fixture", namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
        contents: "export const createClient=()=>({rpc:(name,args)=>({abortSignal:()=>window.rpc(name,args)})})"
      }));
    } }]
  });
  const css = await require("postcss")([require("tailwindcss")("./tailwind.config.ts")])
    .process(fs.readFileSync("src/app/globals.css", "utf8"), { from: undefined });
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", error => errors.push(error.message));
  await p.route("**/*", route => route.request().url() === "https://fixture.invalid/"
    ? route.fulfill({ contentType: "text/html", body: `<main class="admin-shell mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div class="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8"><aside class="hidden lg:block"></aside>
      <div class="min-w-0" id="form"></div></div></main>` }) : route.abort());
  const sends = [];
  let outcome = "lost";
  await p.exposeFunction("rpc", async (name, args) => {
    assert.equal(name, "admin_player_notice");
    await new Promise(resolve => setTimeout(resolve, 100));
    if (!args.p_request) {
      if (args.p_username === "unknown") return { data: "unavailable" };
      if (args.p_username === "blocked") return { error: { code: "42501" } };
      return { data: { username: args.p_username, binding: "a".repeat(64), active: args.p_username !== "inactive" } };
    }
    sends.push(args);
    return outcome === "lost" ? { error: { code: "503" } } : { data: outcome };
  });
  await p.goto("https://fixture.invalid/");
  await p.addStyleTag({ content: css.css + fs.readFileSync("src/app/mobile.css", "utf8") });
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  const button = name => p.getByRole("button", { name, exact: true });
  const find = button("Find player"), review = button("Review notification");
  const search = p.getByLabel("Player username"), title = p.getByLabel("Notification title");
  const message = p.getByLabel("Message", { exact: true }), dialog = p.getByRole("dialog");
  const searchFor = async value => { await search.fill(value); await find.click(); };
  const fits = async () => assert.ok(await p.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("details,dialog[open]")].every(el => el.scrollWidth <= el.clientWidth + 1)
    && [...document.querySelectorAll("button,input,select,textarea")].every(el => !el.offsetWidth ||
      (el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth + 1))));
  await p.locator("summary").click();
  await search.fill("a?");
  assert.ok(await find.isDisabled());
  await searchFor("blocked");
  await p.getByText(/complete MFA/).waitFor();
  await searchFor("unknown");
  await p.getByText(/No eligible player/).waitFor();
  await searchFor("inactive");
  await p.getByText("Push inactive").waitFor();
  assert.equal(await title.count(), 0);
  await button("Change player").click();
  await p.setViewportSize({ width: 320, height: 568 });
  await searchFor("a".repeat(24));
  await p.getByText("Push active", { exact: true }).first().waitFor();
  await fits();
  await button("Change player").click();
  await searchFor(" @Nova_7 ");
  await p.getByRole("status").getByText("@nova_7").waitFor();
  await title.fill("   ");
  await message.fill("Check your team roster before the next match.");
  assert.ok(await review.isDisabled());
  await title.fill("Your next match starts soon");
  assert.equal(await p.locator("select").inputValue(), "notifications");
  await p.getByLabel("Open on tap").selectOption("teams");
  for (const width of [1440, 1024, 768, 390, 320]) {
    await p.setViewportSize({ width, height: width === 320 ? 568 : 860 });
    await fits();
    await review.click();
    await dialog.getByText("My teams").waitFor();
    await dialog.getByText("@nova_7").waitFor();
    await dialog.getByText("You have a new notification.").waitFor();
    await fits();
    assert.ok(await button("Send notification").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    await p.keyboard.press("Escape");
    assert.equal(sends.length, 0);
  }
  await message.fill("x".repeat(1000));
  await review.click();
  await fits();
  await button("Edit").click();
  assert.equal((await message.inputValue()).length, 1000);
  await review.click();
  await button("Send notification").evaluate(el => { el.click(); el.click(); });
  await p.getByText(/Send status unknown/).waitFor();
  assert.equal(sends.length, 1);
  outcome = "already_sent";
  await review.click();
  await button("Send notification").click();
  await p.getByText(/No second alert/).waitFor();
  assert.deepEqual(sends[0], sends[1]);
  assert.equal(sends[0].p_page, "teams");
  await searchFor("nova_7");
  await title.fill("Schedule");
  await message.fill("Updated");
  for (const [result, expected] of [["duplicate", /five minutes/], ["paused", /temporarily paused/],
    ["limited", /limit reached/], ["inactive", /no longer active/], ["queued", /Push queued/]]) {
    outcome = result;
    await review.click();
    await button("Send notification").click();
    await p.getByText(expected).waitFor();
    if (result === "inactive") await find.click();
  }
  assert.equal(await search.inputValue(), "");
  assert.deepEqual(errors, []);
});

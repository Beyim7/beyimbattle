const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
const { fixture, migration } = require("./single-matches-fixture.cjs");
const fs = require("node:fs");
const { chromium } = require("playwright-core");

test("Chrome · Single Match Admin and Player through disposable PostgreSQL", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  await db.exec(migration("20261228120000_single_matches"));
  const bundle = await require("esbuild").build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
 import {createRoot} from "react-dom/client";
 import {createClient as sdk} from "@supabase/supabase-js";
 import {SingleMatches} from "./src/components/single-matches/board";
 const root=createRoot(document.querySelector("main"));
 let generation=0;
 window.mount=admin=>root.render(<SingleMatches key={++generation} admin={admin}/>);
 window.restore=()=>{
   const stored=JSON.stringify({...window.fixtureSession("fixture"),expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:"local"});
   window.events=[];
   const client=sdk("https://fixture.invalid","local",{auth:{
     storageKey:"fixture",autoRefreshToken:false,detectSessionInUrl:false,
     storage:{getItem:async k=>k==="fixture"?stored:null,setItem(){},removeItem(){}}
   }});
   client.auth.onAuthStateChange(event=>window.events.push(event));
   return client.auth;
 };
 `,
    },
    write: false,
    bundle: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "isolated",
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/supabase\/client$/ }, (a) => ({
            path: a.path,
            namespace: "rpc",
          }));
          b.onLoad({ filter: /.*/, namespace: "rpc" }, () => ({
            contents: `
 const listeners=new Set();
 window.fixtureSession=(id,sid="one",aal="aal2")=>id?{user:{id},access_token:"local."+btoa(JSON.stringify({session_id:sid,aal}))+".local"}:null;
 window.account=(event,...args)=>listeners.forEach(fn=>fn(event,window.fixtureSession(...args)));
 window.calls=0;
 export const createClient=()=>({rpc:async(...args)=>{
   window.calls++;
   const response=await window.localRPC(...args);
   if(window.hold) await new Promise(resolve=>window.release=resolve);
   return response;
 },auth:{onAuthStateChange:fn=>{
  if(window.useSdk) return window.restore().onAuthStateChange(fn);
  listeners.add(fn);
  window.subscriptions=(window.subscriptions||0)+1;
  if(!window.defer) fn("INITIAL_SESSION",window.fixtureSession("fixture"));
  return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}
 }}})
 `,
          }));
        },
      },
    ],
  });
  const css = await require("postcss")([
    require("tailwindcss")("./tailwind.config.ts"),
  ]).process(
    ["globals", "mobile"]
      .map((f) => fs.readFileSync("src/app/" + f + ".css", "utf8"))
      .join("\n"),
    { from: undefined },
  );
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (dialog) => dialog.accept());
  let payouts = 0;
  await p.route("**/*", (r) => r.abort());
  await p.exposeFunction("localRPC", async (name, x) => {
    if (x.p_action === "pay") payouts++;
    const [sql, params] = {
      single_match_list: [
        "single_match_list($1,$2,$3,$4)",
        [x.p_admin, x.p_history, x.p_offset, x.p_detail ?? null],
      ],
      single_match_manage: [
        "single_match_manage($1,$2,$3,$4)",
        [x.p_action, x.p_event, x.p_revision, JSON.stringify(x.p_data)],
      ],
      single_match_join: [
        "single_match_join($1,$2,$3)",
        [x.p_event, x.p_revision, x.p_team ?? null],
      ],
      single_match_withdraw: [
        "single_match_withdraw($1,$2)",
        [x.p_event, x.p_entry],
      ],
      single_match_room: [
        "single_match_room($1,$2,$3)",
        [x.p_event, x.p_revision, x.p_check ?? false],
      ],
    }[name];
    try {
      return {
        data: (await db.query("select " + sql + " v", params)).rows[0].v,
        error: null,
      };
    } catch (e) {
      if (!(name === "single_match_room" && x.p_check && e.code === "42501"))
        errors.push(e.message);
      return { error: { code: e.code, message: e.message } };
    }
  });
  await p.setContent(
    '<main class="mx-auto min-w-0 max-w-[944px] px-3"></main>',
  );
  await p.addStyleTag({ content: css.css });
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  const mount = async (admin) => {
    await db.exec(
      `reset role;select set_config('test.viewer',md5('${admin ? 1 : 3}')::uuid::text,false);set test.aal='aal2';set role authenticated`,
    );
    await p.evaluate((a) => window.mount(a), admin);
  };
  const click = (name) =>
    p.getByRole("button", { name, exact: typeof name === "string" }).click();
  const fill = (name, v) => p.locator('[name="' + name + '"]').fill(v);
  const layout = async (label) => {
    for (const width of [360, 375, 390, 430, 768, 1280, 1440]) {
      await p.setViewportSize({ width, height: 840 });
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        label + " " + width,
      );
    }
  };
  await p.evaluate(() => (window.useSdk = true));
  await mount(true);
  await p.waitForFunction(() => window.events?.includes("INITIAL_SESSION"));
  const events = await p.evaluate(() => window.events);
  console.log("Supabase restored session events", events);
  assert.ok(
    events.indexOf("SIGNED_IN") >= 0 &&
      events.indexOf("SIGNED_IN") < events.indexOf("INITIAL_SESSION"),
  );
  await p
    .getByText(/No active matches|Session changed/)
    .first()
    .waitFor();
  assert.equal(await p.getByText(/Session changed/).count(), 0);
  await click("History");
  await p.getByText(/No past matches/).waitFor();
  // Reload the document with the same restored SDK session.
  await p.reload();
  await p.setContent(
    '<main class="mx-auto min-w-0 max-w-[944px] px-3"></main>',
  );
  await p.addStyleTag({ content: css.css });
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  await p.evaluate(() => (window.useSdk = true));
  await mount(true);
  await p.getByText(/No active matches/).waitFor();
  assert.equal(await p.evaluate(() => window.calls), 1);
  await p.evaluate(() => (window.useSdk = false));
  const staged = async () => {
    const n = await p.evaluate(() => {
      window.defer = true;
      window.hold = true;
      window.calls = 0;
      window.release = null;
      return window.subscriptions || 0;
    });
    await mount(true);
    await p.waitForFunction((n) => window.subscriptions > n, n);
  };
  await staged();
  await p.evaluate(() => {
    window.account("TOKEN_REFRESHED", "fixture");
    window.account("SIGNED_IN", "fixture");
  });
  assert.equal(await p.evaluate(() => window.calls), 0);
  await p.evaluate(() => window.account("INITIAL_SESSION", "fixture"));
  await p.waitForFunction(() => !!window.release);
  await p.evaluate(() => {
    window.account("TOKEN_REFRESHED", "fixture");
    window.account("SIGNED_IN", "fixture");
    window.release();
  });
  await p.getByText(/No active matches/).waitFor();
  assert.equal(await p.evaluate(() => window.calls), 1);
  for (const args of [
    ["SIGNED_IN", "other"],
    ["SIGNED_IN", "fixture", "replacement"],
    ["TOKEN_REFRESHED", "fixture", "one", "aal1"],
    ["SIGNED_OUT"],
  ]) {
    await staged();
    await p.evaluate(() => window.account("INITIAL_SESSION", "fixture"));
    await p.waitForFunction(() => !!window.release);
    await p.evaluate((args) => {
      window.account(...args);
      window.release();
    }, args);
    await p.getByRole("alert").waitFor();
    assert.equal(await p.getByText(/No active matches/).count(), 0);
    assert.equal(await p.getByText("Create match").count(), 0);
  }
  await staged();
  await p.evaluate(() => {
    window.account("SIGNED_OUT");
    window.account("INITIAL_SESSION", "fixture");
    window.hold = false;
    window.defer = false;
  });
  await p.getByText(/Sign in again/).waitFor();
  assert.equal(await p.evaluate(() => window.calls), 0);
  await mount(false);
  await p.getByText(/No active matches/).waitFor();
  await click("History");
  await p.getByText(/No past matches/).waitFor();
  await mount(true);
  await p.getByText(/No active matches/).waitFor();
  await click("Create match");
  await fill("title", "Chrome scrim");
  await p.evaluate(() => window.account("SIGNED_IN", "fixture"));
  assert.equal(await p.locator('[name="title"]').inputValue(), "Chrome scrim");
  await fill("capacity", "4");
  await fill("budget", "250");
  await fill("rules", "Free entry");
  await fill(
    "starts",
    new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16),
  );
  await layout("create");
  await click("Save draft");
  await click(/Chrome scrim/);
  await click("Publish match");
  await p.getByText("Upcoming", { exact: false }).first().waitFor();
  await mount(false);
  await layout("listing");
  await click(/Chrome scrim/);
  await click("Register");
  await p.getByText("Registration confirmed", { exact: true }).waitFor();
  await layout("registration");
  await mount(true);
  await click(/Chrome scrim/);
  await click("Close registration");
  await fill("code", "qa123");
  await fill("secret", "sensitive");
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await p.locator('[name="secret"]').inputValue(), "");
  await fill("code", "qa123");
  await fill("secret", "private456");
  await layout("room");
  await click("Save room");
  await click("Publish credentials");
  await p.getByRole("button", { name: "Hide room" }).waitFor();
  await mount(false);
  await click(/Chrome scrim/);
  assert.ok(!(await p.content()).includes("private456"));
  await click("View credentials");
  await p.getByText("private456").waitFor();
  await p.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await p.getByText("private456").waitFor({ state: "detached" });
  await p.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await click("View credentials");
  await p.getByText("private456").waitFor();
  await click("Refresh");
  await p.getByText("private456").waitFor({ state: "detached" });
  await click(/Chrome scrim/);
  await click("View credentials");
  await p.getByText("private456").waitFor();
  await db.exec(
    "reset role;update auth.sessions set not_after=now() where id=md5('3')::uuid;set role authenticated",
  );
  await p.getByText("private456").waitFor({ state: "detached", timeout: 7500 });
  await db.exec(
    "reset role;update auth.sessions set not_after=null;update single_match.events set starts=now(),deadline=now()",
  );
  await mount(true);
  await click(/Chrome scrim/);
  await click("Go live");
  await p.locator("[name^=pos]").fill("1");
  await p.locator("[name^=coins]").fill("251");
  await click("Review results");
  await p.getByText(/within the authorized budget/).waitFor();
  await p.locator("[name^=coins]").fill("250");
  await layout("placements");
  await click("Review results");
  await layout("review");
  await click(/Confirm & publish results/);
  await p.getByText(/Results published/).waitFor();
  await click("History");
  await click(/Chrome scrim/);
  await p.getByRole("button", { name: "Confirm payout" }).evaluate((b) => {
    b.click();
    b.click();
  });
  await p.getByText(/250 Coins · Paid/).waitFor();
  assert.equal(payouts, 1);
  await p
    .getByText(/Committed 250 of 250 Coins · Credited 250 Coins/)
    .waitFor();
  await mount(false);
  await click("History");
  await click(/Chrome scrim/);
  await p.getByText(/250 Coins · Paid/).waitFor();
  await p.getByText(/@p3 \(you\)/).waitFor();
  await layout("standings");
  // Start a separate paid-entry scenario.
  await mount(true);
  await click("Create match");
  await fill("title", "Paid scrim");
  await fill(
    "starts",
    new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16),
  );
  await fill("fee", "125");
  await fill("budget", "0");
  await fill("capacity", "1");
  await fill("rules", "Manual verification");
  await click("Save draft");
  await click(/Paid scrim/);
  await click("Publish match");
  await p
    .getByText(/Upcoming/)
    .first()
    .waitFor();
  await mount(false);
  await click(/Paid scrim/);
  await click("Register");
  await p.getByText(/Awaiting manual fee verification/).waitFor();
  await click("Withdraw entry");
  await p.getByText(/· withdrawn/).waitFor();
  await mount(true);
  await click(/Paid scrim/);
  await p.getByText(/Registration history prevents/).waitFor();
  assert.equal(await p.getByRole("button", { name: "Unpublish" }).count(), 0);
  await click("Edit details");
  assert.equal(await p.locator('[name="fee"]').isEditable(), false);
  assert.equal(await p.locator("select").first().isDisabled(), true);
  await click("Back");
  await mount(false);
  await click(/Paid scrim/);
  await click("Register");
  await p.getByText(/Awaiting manual fee verification/).waitFor();
  await mount(true);
  await click(/Paid scrim/);
  await fill("amount", "125");
  await p.locator('[name="provider"]').selectOption("easypaisa");
  await fill("evidence", "PAY-4567");
  await p.getByRole("checkbox").check();
  await layout("payment review");
  await click("Confirm fee");
  await p.getByText(/Manual fee · verified/).waitFor();
  await click("Cancel match");
  await p.getByText("Match cancelled.").waitFor();
  await click("History");
  await click(/Paid scrim/);
  await p.getByText(/Manual fee · pending review/).waitFor();
  await p.locator('[name="decision"]').selectOption("refunded_externally");
  await fill("evidence", "SETTLE-123");
  await p.getByRole("checkbox").check();
  await layout("settlement");
  await click("Record settlement");
  await p.getByText(/Manual fee · refunded externally/).waitFor();
  await p.evaluate(() => window.account("SIGNED_OUT"));
  await p.getByText(/Sign in again/).waitFor();
  assert.doesNotMatch(await p.content(), /SETTLE-123|pay-4567/i);
  await mount(false);
  await click("History");
  await click(/Paid scrim/);
  await p.getByText(/Payment refunded externally/).waitFor();
  assert.doesNotMatch(await p.content(), /SETTLE-123|pay-4567/i);
  await layout("player history");
  assert.deepEqual(errors, []);
});

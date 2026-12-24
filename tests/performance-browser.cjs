// Run after next build. Uses a temporary loopback listener and a clean anonymous
// Chrome context. Record counts/timings only, never headers or query strings.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { channel } = require("node:diagnostics_channel");
const port = 3476;
const origin = "http://127.0.0.1:" + port;
// --stress repeats the original filter sequence and exercises overlapping requests.
const stress = process.argv.includes("--stress");
let upstream = 0;
let stage = "initial load";
const pending = new Set();
const recent = [];
function record(event) {
  recent.push([Math.round(performance.now()), event]);
  if (recent.length > 15) recent.shift();
}
for (const operation of ["headers", "error"]) {
  channel("undici:request:" + operation).subscribe(({request}) => pending.delete(request));
}
channel("undici:request:create").subscribe(({ request }) => {
  if (request.origin.endsWith(".supabase.co")) { upstream++; pending.add(request); }
});

function navigation(width) {
  return width < 1024 ? ".mobile-dock" : 'header nav[aria-label="Primary"]';
}

// Hold external scripts until the chosen navigation phase. No sleep can
// guarantee that the server HTML is visible while React is still unavailable.
async function checkNavigation(browser, width, path, mode) {
  stage = [width, path, mode].join(" ");
  const mobile = width < 1024;
  const page = await browser.newPage({
    viewport: { width, height: 850 }, isMobile: mobile, hasTouch: mobile,
    serviceWorkers: "block", javaScriptEnabled: mode !== "disabled",
  });
  const documents = [], flights = [], failures = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const native = mode === "early" || mode === "disabled";
  let held = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (request.resourceType() === "document" && request.frame() === page.mainFrame()) {
      documents.push(url.pathname);
    }
    if (request.headers().rsc === "1") flights.push(url.pathname);
  });
  page.on("pageerror", e => failures.push(e.name));
  page.on("console", m => { if (m.type() === "error") failures.push("console"); });
  page.on("response", r => { if (r.status() >= 400) failures.push(r.status()); });
  page.on("requestfailed", r => {
    // Chrome blocks Next's script preload in a JS-disabled context by design.
    if (mode === "disabled" && r.resourceType() === "script" &&
        r.failure()?.errorText === "csp" && r.url().startsWith(origin + "/_next/static/")) return;
    if (r.failure()?.errorText !== "net::ERR_ABORTED") failures.push([r.failure()?.errorText,r.resourceType(),new URL(r.url()).pathname]);
  });
  await page.route("**/*", async route => {
    const req = route.request();
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method())) return route.abort();
    if (mode !== "disabled" && req.resourceType() === "script") {
      held++;
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto(origin, { waitUntil: "commit" });
    const nav = page.locator(navigation(width));
    const link = nav.locator('a[href="' + path + '"]');
    await link.waitFor();
    assert.equal(await nav.getAttribute("data-navigation-ready"), null);
    assert.equal(await link.getAttribute("href"), path);
    if (!native) {
      release();
      await page.locator(navigation(width) + '[data-navigation-ready="true"]').waitFor();
    }
    if (mode !== "disabled") assert.ok(held > 0);
    const initial = await page.evaluate(() => performance.timeOrigin);
    const started = performance.now();
    if (mobile) await link.tap();
    else if (path === "/leaderboard") await link.press("Enter");
    else await link.click();
    await page.waitForURL(origin + path, { waitUntil: "commit" });
    // A document request starts while the old page can still run scripts.
    // Keep its truncated Flight stream from hydrating during native navigation.
    // Release the destination's scripts only once it owns the main frame.
    if (mode === "early") {
      release();
      await page.locator(navigation(width) + '[data-navigation-ready="true"]').waitFor();
    }
    if (mode === "disabled") {
      await page.waitForLoadState("domcontentloaded");
    } else {
      await page.locator(path === "/tournaments" ? "input[type=search]" : "select[name=season]").first().waitFor({ state: "attached" });
    }
    const elapsed = Math.round(performance.now() - started);
    if (failures.length) console.log({documents,flights,failures});
    assert.deepEqual(documents, native ? ["/", path] : ["/"]);
    assert.deepEqual(flights, native ? [] : [path]);
    assert.equal(await page.evaluate(() => performance.timeOrigin) !== initial, native);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(failures, []);
    console.log(stage, "PASS", documents.length, "documents", elapsed, "ms");
  } finally {
    release();
    await page.close();
  }
}

async function measure(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: "block" });
  const failures = [];
  let documents = 0, rsc = 0;
  await page.route("**/*", route => ["GET","HEAD","OPTIONS"].includes(route.request().method())
    ? route.continue() : route.abort());
  page.on("framenavigated", frame => record("commit " + new URL(frame.url()).pathname));
  page.on("response", res => {
    if (res.request().headers().rsc) record("response " + res.status() + " " + new URL(res.url()).pathname);
  });
  page.on("request", req => {
    if (req.resourceType() === "document") documents++;
    if (req.headers().rsc === "1") { rsc++; record("request " + new URL(req.url()).pathname); }
  });
  page.on("requestfailed", req => {
    const code = req.failure()?.errorText;
    if (code !== "net::ERR_ABORTED") failures.push(code || "network");
  });
  page.on("pageerror", err => failures.push(err.name));
  page.on("console", msg => { if (msg.type() === "error") failures.push("console"); });
  page.on("response", res => { if (res.status() >= 400) failures.push(res.status()); });
  page.setDefaultTimeout(30000);
  upstream = 0;
  const started = performance.now();
  await page.goto(origin, {waitUntil:"domcontentloaded"});
  await page.locator(".arena-headline").waitFor();
  const heroMs = Math.round(performance.now() - started);
  const nav = navigation(width);
  await page.locator(nav + '[data-navigation-ready="true"]').waitFor();
  await page.locator(".arena-stats").waitFor();
  const js = await page.evaluate(()=>performance.getEntriesByType("resource")
    .filter(e=>new URL(e.name).pathname.endsWith(".js")).reduce((sum,e)=>sum+e.decodedBodySize,0));
  console.log({width,heroMs,js,rsc,upstream});
  assert.equal(rsc, 0, "idle links must not fetch other routes");
  const liveFeed = [];
  const samples = { events:[], ranks:[], home:[] };

  for (let i=0;i<3;i++) {
    for(const [key,path,selector] of [
      ["events","/tournaments","input[type=search]"],
      ["ranks","/leaderboard","select[name=season]"],
      ["home","/",".arena-headline"],
    ]) {
      const link=page.locator(path==="/" && width>=1024 ? 'header a[href="/"]' : nav+' a[href="'+path+'"]').first();
      stage = key + " cycle " + i;
      await link.waitFor();
      const t=performance.now();
      await link.click();
      await page.waitForURL(origin+path);
      await page.locator(selector).first().waitFor({state:"attached"});
      samples[key].push(Math.round(performance.now()-t));
      // The shell alone is insufficient. Also wait for the server-rendered feed.
      if (key === "home") {
        await page.locator(".arena-stats").waitFor();
        liveFeed.push(Math.round(performance.now()-t));
      }
      await page.waitForTimeout(350);
    }
  }
  console.log({width,samples,liveFeed,upstream,rsc,documents});
  assert.equal(documents, 1);
  assert.ok(samples.home.every(ms => ms < 10000), "stalled home navigation");
  const cycles = stress ? (width >= 1024 ? 10 : 3) : 1;
  for (let i = 1; i <= cycles; i++) {
    const from = rsc;
    stage = "open tournaments";
    const submit = page.locator(".hero-actions a").first();
    await submit.click();
    await page.getByRole("searchbox").fill("bbz-missing-fixture-7293181246");
    stage = "search tournaments";
    const before = documents;
    await page.getByRole("button",{name:"Apply"}).click();
    await page.getByText("No matching tournaments",{exact:true}).waitFor();
    console.log({width,filterReloads:documents-before,failures});
    assert.equal(documents, before, "filtering should preserve the current document");
    stage = "reset tournament filters";
    await page.getByRole("link",{name:"Clear all filters"}).click();
    await page.waitForURL(origin+"/tournaments");
    assert.equal(await page.getByRole("searchbox").inputValue(), "");
    stage = "open leaderboard after reset";
    await page.locator(nav+' a[href="/leaderboard"]').first().click();
    await page.waitForURL(origin+"/leaderboard");
    stage = "apply leaderboard mode";
    if (width < 768) await page.getByRole("button",{name:"Filters",exact:true}).click();
    await page.locator('select[name=mode]').selectOption("solo");
    await page.getByRole("button",{name:"Filter",exact:true}).click();
    await page.waitForURL(url=>url.pathname==="/leaderboard" && url.searchParams.get("mode")==="solo");
    assert.equal(documents, 1, "both filter forms must use client navigation");
    stage = "return home after filters";
    await page.locator(width >= 1024 ? 'header a[href="/"]' : '.mobile-dock a[href="/"]').first().click();
    await page.waitForURL(origin+"/");
    await page.locator(".arena-stats").waitFor();
    assert.equal(rsc - from, 6, "one request for each navigation or filter");
    console.log(width, "filter cycle", i, "passed");
  }
  if (stress) await overlap(page, width);
  assert.equal(documents, 1);
  assert.deepEqual(failures,[]);
  await page.close();
}

async function overlap(page, width) {
  const live = page.locator('.navigation-progress-track + [role="status"][aria-live="polite"][aria-atomic="true"]');
  await live.waitFor({state:"attached"});
  await page.locator(".navigation-progress-track").waitFor({state:"hidden"});
  await live.evaluate(node => {
    window.announcements = [];
    new MutationObserver(() => {
      if (node.textContent) window.announcements.push(node.textContent);
    }).observe(node, {childList:true, characterData:true, subtree:true});
  });
  const click = path => page.locator('footer a[href="'+path+'"]').first().click();
  const ready = async () => {
    await page.waitForFunction(() => window.announcements.includes("Page ready"));
    assert.deepEqual(await page.evaluate(() => window.announcements), ["Loading page","Page ready"]);
    await page.evaluate(() => { window.announcements = []; });
  };
  stage = "live announcements and public routes";
  for (const path of ["/rules","/coins","/halal","/about","/contact","/terms","/privacy","/tournaments"]) {
    await click(path);
    await page.waitForURL(origin+path);
    await ready();
  }
  stage = "delayed search superseded by home";
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const delayed = url => url.pathname === "/tournaments" && url.searchParams.has("q");
  await page.route(delayed, async route => {
    await gate;
    await route.fallback();
  });
  await page.getByRole("searchbox").fill("bbz-missing-fixture-7293181246");
  const request = page.waitForRequest(r => delayed(new URL(r.url())));
  await page.getByRole("button",{name:"Apply"}).click();
  await request;
  try {
    await click("/");
    await page.waitForURL(origin+"/");
    await ready();
  } finally { release(); }
  await page.locator(".arena-stats").waitFor();
  await page.waitForTimeout(800);
  assert.equal(page.url(), origin+"/");
  assert.deepEqual(await page.evaluate(() => window.announcements), []);
  await page.unroute(delayed);
  stage = "superseded route announcements";
  await click("/rules");
  await page.waitForFunction(() => window.announcements.includes("Loading page"));
  await click("/coins");
  await page.waitForURL(origin+"/coins");
  await ready();
  console.log(width, "PASS live announcements, rapid routes and delayed filter");
}

async function main() {
  process.env.NODE_ENV="production";
  await require("next/dist/cli/next-start").nextStart({hostname:"127.0.0.1",port});
  const browser = await chromium.launch({channel:"chrome"});
  try {
    if (process.argv.includes("--hydration")) {
      for (const width of [1280, 390, 375, 430, 768]) {
        for (const mode of [1280, 390].includes(width) ? ["early", "disabled", "hydrated"] : ["hydrated"]) {
          for (const path of ["/tournaments", "/leaderboard"]) {
            await checkNavigation(browser, width, path, mode);
          }
        }
      }
    } else {
      for (const width of [390,1280]) await measure(browser,width);
    }
  } finally { await browser.close(); }
}
main().then(()=>process.exit(0),err=>{console.error({stage,pending:pending.size,recent},err.name,err.message.slice(0,260));process.exit(1)});

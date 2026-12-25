// Read-only checks on the existing local server. No account or database fixtures needed.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");

async function check() {
  const browser = await chromium.launch({channel:"chrome", headless:true});
  try {
    const failures = [];
    const baseURL = "http://127.0.0.1:" + (Number(process.env.BBZ_TEST_PORT) || 3000);
    const page = await browser.newPage({baseURL, serviceWorkers:"block"});
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => failures.push([new URL(page.url()).pathname, e.name]));
    page.on("console", msg => {
      if (msg.type() === "error") failures.push([new URL(page.url()).pathname,
        /hydration|#418/i.test(msg.text()) ? "hydration" : "console error"]);
    });
    await page.route("**/*",route => ["GET","HEAD","OPTIONS"].includes(route.request().method()) ?
      route.continue() : route.abort());
    const widths = [375,390,430,768,1280];
    const privateSections = /registered players|competing squads|completed matches|support tickets?|submit a ticket/i;
    async function visit(path) {
      const response = await page.goto(path, {timeout:45000});
      assert.equal(response.status(),200,path);
      assert.doesNotMatch(await response.text(), privateSections, path);
      await page.locator("h1").first().waitFor();
      await page.locator("nav[data-navigation-ready=true]").first().waitFor({state:"attached"});
      assert.doesNotMatch(await page.locator("body").textContent(), privateSections, path);
      for (const area of path === "/contact" ? ["main", "footer"] : ["footer"]) {
        const links = page.locator(area);
        assert.equal(await links.locator('a[href="https://wa.me/923359390698"]').innerText(), "03359390698");
        assert.equal(await links.locator('a[href="mailto:beyimsupport@gmail.com"]').innerText(), "beyimsupport@gmail.com");
      }
      for(const width of widths) {
        await page.setViewportSize({width,height:850});
        await page.evaluate(()=>document.fonts.ready);
        if (process.argv.includes("--capture") && width !== 768 && ["/","/tournaments"].includes(path)) {
          await page.locator("main").waitFor();
          await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
          await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.animationName==="arena-enter").map(a=>a.finished)));
          await page.screenshot({path:`deliverables/mobile-${path === "/" ? "home" : "tournaments"}-${width}.png`});
        }
        const overflow = await page.evaluate(()=>Array.from(document.querySelectorAll("main,main h1,main h2,header,footer,main form,.event-grid>a")).filter(el=>{
          const rect = el.getBoundingClientRect();
          return rect.left < -1 || rect.right > innerWidth+1 || el.scrollWidth > el.clientWidth+1;
        }).map(el=>el.tagName));
        if (overflow.length) failures.push([path,width,overflow]);
      }
      console.log(path, response.status(), "checked", widths.join("/"));
    }
    await visit("/");
    const dock = page.getByRole("navigation",{name:"Quick access",exact:true});
    assert.equal(await dock.isVisible(),false);
    for (const width of widths.filter(w=>w<1024)) {
      await page.setViewportSize({width,height:830});
      await dock.waitFor();
      assert.equal(await dock.locator("a").count(),5);
      assert.equal(await dock.locator("[aria-current]").getAttribute("href"),"/");
      await dock.getByRole("link",{name:"Events"}).click();
      await page.waitForURL(baseURL+"/tournaments");
      await page.getByRole("searchbox").waitFor();
      if (width<768) {
        const toggle = page.getByRole("button",{name:"Filters",exact:true});
        await toggle.click();
        const mode = page.getByLabel("Filter by mode");
        await mode.selectOption("duo");
        await mode.press("Escape");
        assert.equal(await toggle.getAttribute("aria-expanded"),"false");
        await toggle.click();
        assert.equal(await mode.inputValue(),"duo");
        await page.getByRole("searchbox").focus();
        await dock.waitFor({state:"hidden"});
        await toggle.focus();
      }
      await dock.getByRole("link",{name:"Home"}).click();
      await page.waitForURL(baseURL+"/");
      await page.locator(".arena-home").waitFor();
      console.log(width,"PASS bottom navigation and filter layout");
    }
    await page.setViewportSize({width:375,height:850});
    await dock.getByRole("link",{name:"Wallet"}).click();
    await page.waitForURL(url=>url.pathname==="/login" && url.searchParams.get("next")==="/dashboard/wallet");
    await page.getByRole("heading",{name:/sign in to the zone/i}).waitFor();
    await dock.getByRole("link",{name:"Home"}).click();
    await page.waitForURL(baseURL+"/");
    const menu = page.getByRole("button",{name:/navigation menu/});
    await menu.click();
    const mobile = page.getByRole("navigation",{name:"Mobile"});
    await mobile.waitFor();
    await page.keyboard.press("Escape");
    await mobile.waitFor({state:"hidden"});
    assert.ok(await menu.evaluate(el=>el===document.activeElement));
    await menu.click();
    await mobile.getByRole("link",{name:"Tournaments",exact:true}).click();
    await page.waitForURL(baseURL+"/tournaments");
    await mobile.waitFor({state:"hidden"});
    await visit("/tournaments");
    const card = page.locator(".event-grid a").first();
    if (await card.count()) {
      const target = await card.getAttribute("href");
      assert.match(target,/^\/tournaments\//);
      await visit(target);
      await page.locator("#registration").waitFor();
      await page.goto("/tournaments");
    }
    await page.getByRole("searchbox").fill("bbz-missing-fixture-7293181246");
    await page.getByRole("button",{name:"Apply"}).click();
    await page.getByText("No matching tournaments",{exact:true}).waitFor();
    await page.getByRole("link",{name:"Clear all filters"}).click();
    await page.waitForURL(baseURL+"/tournaments");
    assert.equal(await page.getByRole("searchbox").inputValue(),"");
    for(const path of ["/leaderboard","/rules","/coins","/halal","/about","/contact","/privacy","/terms","/forgot-password","/register","/login"]){
      await visit(path);
      if(path==="/register" || path==="/login") {
        const field=page.locator('input[autocomplete$="-password"]').first();
        assert.equal(await field.getAttribute("type"),"password");
        await page.getByRole("button",{name:"Show password"}).click();
        assert.equal(await field.getAttribute("type"),"text");
        await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
        await page.getByRole("button",{name:"Show password"}).waitFor();
        assert.equal(await field.getAttribute("type"),"password");
      }
    }
    assert.deepEqual(failures,[]);
    for (const path of ["/teams","/players"]) {
      await page.goto(path);
      await page.getByRole("heading",{name:"Page unavailable",exact:true}).waitFor();
    }
    console.log("PASS public layouts, keyboard, navigation, filters, password masking, console");
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error);process.exitCode=1});

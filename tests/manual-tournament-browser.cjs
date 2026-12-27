// Run with node --test tests/manual-tournament-browser.cjs and the browser QA dependencies.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const fs = require("node:fs");

test("manual and ranked tournaments round-trip without financial calls", async t => {
  const bundle = await require("esbuild").build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { TournamentsAdminClient } from "./src/components/admin/tournaments-admin-client";
      const root = createRoot(document.querySelector("main"));
      window.calls = [];
      window.draw = () => root.render(<TournamentsAdminClient
        tournaments={window.calls.slice(-1).map(c=>({...c.args.p_data,id:"cup",registered_slots:0}))}
        confirmedByTournament={{}} slotRegistrationsByTournament={{}} registrationsByTournament={{}}
        playersByTournament={{}} manualCreditsByTournament={{}} walletBalancesByUser={{}} />);
      window.draw();
    ` },
    write: false, bundle: true, jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "fixture", setup(b) {
      b.onResolve({ filter: /^(next\/navigation|@\/components\/ui\/app-link|@\/lib\/supabase\/client|\.\/inbox-provider)$/ },
        a => ({ path: a.path, namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: `
        export default "a";
        export const InboxTarget=()=>null;
        export const useRouter=()=>({refresh:window.draw});
        export const createClient=()=>({rpc:async(name,args)=>{
          window.calls.push({name,args});
          return {error:null};
        }});
      ` }));
    }}],
  });
  const css = await require("postcss")([require("tailwindcss")("./tailwind.config.ts")])
    .process(["globals","mobile"].map(f => fs.readFileSync("src/app/"+f+".css","utf8")).join("\n"), { from: undefined });
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 800 } });
  p.setDefaultTimeout(4000);
  await p.route("**/*", r => r.abort());
  await p.setContent('<main class="admin-shell p-4"></main>');
  await p.addStyleTag({ content: css.css });
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  await p.getByText("+ Create Tournament").click();
  const setup = p.locator("#t-setup");
  const save = p.locator("form button[type=submit]");
  assert.equal(await setup.inputValue(), "manual");
  assert.equal(await p.locator("#t-prizedist").count(), 0);
  const rules = "Giveaway Room\nFree Entry\n1 Kill = 50 Coins\n2 Kills = 100 Coins\n3 Kills = 150 Coins\nVerify: results first";
  await p.fill("#t-title", "Free Cup");
  await p.fill("#t-desc", "Play together");
  await p.fill("#t-slug", "");
  await p.fill("#t-rules", rules);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  for (const [field, value] of [["fee","-1"],["prize","1.5"],["slots","0"]]) {
    await p.fill("#t-"+field, value);
    await save.click();
    assert.equal(await p.evaluate(() => window.calls.length), 0);
    await p.fill("#t-"+field, field === "slots" ? "64" : "0");
  }
  await save.click();
  await p.getByText("Edit Tournament").click();
  assert.equal(await setup.inputValue(), "manual");
  assert.equal(await p.inputValue("#t-rules"), rules);
  await p.setViewportSize({ width: 1280, height: 900 });
  await setup.selectOption("ranked");
  await p.fill("#t-prize","500");
  await p.fill("#t-prizedist","Winner:500");
  await save.click();
  await p.getByText("Edit Tournament").click();
  assert.equal(await setup.inputValue(), "ranked");
  assert.equal(await p.inputValue("#t-prizedist"), "Winner:500");
  await setup.selectOption("manual");
  await save.click();
  await p.getByText("Tournament updated.").first().waitFor();
  const calls = await p.evaluate(() => window.calls);
  assert.deepEqual(calls.map(c=>c.name), Array(3).fill("admin_save_tournament"));
  const [manual, ranked, converted] = calls.map(c=>c.args.p_data);
  assert.equal(manual.slug, "free-cup");
  assert.equal(manual.entry_fee, 0);
  assert.equal(manual.prize_pool, 0);
  assert.equal(manual.rules, rules);
  assert.deepEqual(manual.prize_distribution, []);
  assert.deepEqual(ranked.prize_distribution, [{ rank: "Winner", amount: 500 }]);
  assert.equal(converted.prize_pool, 500);
  assert.deepEqual(converted.prize_distribution, []);
  assert.equal(converted.rules, rules);
});

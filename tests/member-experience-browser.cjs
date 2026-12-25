// Synthetic member pages only. Never send requests or use a real session.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {chromium} = require("playwright-core");

async function run() {
  const bundle = await require("esbuild").build({
    stdin: {resolveDir:process.cwd(),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {DashboardNav} from "./src/components/dashboard/dashboard-nav";
      import {AdminNav} from "./src/components/admin/admin-nav";
      import {JoinTournamentPanel} from "./src/components/tournaments/join-tournament-panel";
      import {ListingRefresh} from "./src/components/tournaments/listing-refresh";
      const root=createRoot(document.getElementById('root'));
      const now=Date.now();
      window.calls=[];
      window.refreshes=0;
      const slots=Array.from({length:20},(_,i)=>({slot_number:i+1,is_available:i!==0}));
      window.draw=(registered=false)=>root.render(<main className="p-4">
        <DashboardNav isAdmin={false}/><AdminNav/>
        <ListingRefresh at={now+250} rendered={now}/>
        <JoinTournamentPanel key={String(registered)} canManage isAuthenticated hasPubgUid walletBalance={500}
          tournament={{id:'cup',title:'Demo cup',tournament_type:'solo',entry_fee:100,status:'registration_open',
            registration_status:'open',registration_opens_at:'2020-01-01T00:00Z',registration_closes_at:'2099-01-01T00:00Z',
            tournament_starts_at:'2099-01-01T00:30Z',slotsRemaining:19}}
          lobbySlots={slots} lobbySlotsError={null} eligibleTeams={[]}
          existingReg={registered?{id:'existing',registration_status:'pending',slot_number:3,paid_amount:100}:null}/>
      </main>);
      window.draw();
    `},
    write:false,bundle:true,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"fixture",setup(b){
      b.onResolve({filter:/^(next\/navigation|next\/link|@\/lib\/supabase\/client)$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        export default "a";
        const router={refresh(){window.refreshes++}};
        export const useRouter=()=>router;
        export const usePathname=()=>"/dashboard/tournaments";
        export const useSearchParams=()=>new URLSearchParams();
        export const createClient=()=>({rpc:async(name,args)=>{
          window.calls.push({name,args});
          return {data:{slot_number:args.p_slot_number,registration_status:"pending"},error:null};
        }});
      `}));
    }}]
  });
  const css=await require("postcss")([require("tailwindcss")]).process(fs.readFileSync("src/app/globals.css","utf8")+"\n"+fs.readFileSync("src/app/mobile.css","utf8"),{from:"src/app/globals.css"});
  const browser=await chromium.launch({channel:"chrome"});
  try {
    for (const width of [375,390,430,768,1280]) {
      const page=await browser.newPage({viewport:{width,height:850}});
      await page.route("**/*",route=>route.abort());
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.setContent('<div id="root"></div>');
      await page.addStyleTag({content:css.css});
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.waitForFunction(()=>window.refreshes===1);
      for (const name of ["Player dashboard","Admin panel"]) {
        const nav=page.getByRole("navigation",{name});
        const toggle=nav.getByRole("button");
        if (width<1024) await toggle.click();
        await nav.getByRole("link").first().waitFor();
        if (name==="Player dashboard") {
          assert.equal(await nav.locator('[aria-current="page"]').getAttribute("href"),"/dashboard/tournaments");
          assert.equal(await nav.locator('[href="/admin"]').count(),0);
        }
        if (width<1024) {
          await page.keyboard.press("Escape");
          assert.equal(await toggle.getAttribute("aria-expanded"),"false");
        }
      }
      assert.ok(await page.getByRole("button",{name:"#1",exact:true}).isDisabled());
      await page.getByRole("button",{name:"#3",exact:true}).click();
      const join=page.getByRole("button",{name:/Join Tournament/});
      page.once("dialog",d=>d.dismiss());
      await join.click();
      assert.equal(await page.evaluate(()=>window.calls.length),0);
      page.once("dialog",d=>d.accept());
      await join.click();
      await page.getByText(/Registration submitted for review/).waitFor();
      assert.equal(await page.evaluate(()=>window.calls[0].args.p_slot_number),3);
      await page.evaluate(()=>window.draw(true));
      await page.getByText("Awaiting review").waitFor();
      const cancel=page.getByRole("button",{name:"Cancel Registration"});
      page.once("dialog",d=>d.dismiss());
      await cancel.click();
      assert.equal(await page.evaluate(()=>window.calls.length),1);
      page.once("dialog",d=>d.accept());
      await cancel.click();
      assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.name)),["register_tournament_with_slot","cancel_tournament_registration"]);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log(width,"PASS menus, refresh, slot, entry, pending review, cancellation");
      await page.close();
    }
  } finally {await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});

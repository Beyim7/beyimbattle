// Exercise the actual React views in Chrome without accounts or network access.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright-core");

async function run() {
  const bundle = await require("esbuild").build({
    stdin: {resolveDir:process.cwd(),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {WalletManager} from "./src/components/dashboard/wallet-manager";
      import {ProfileSettingsForm} from "./src/components/dashboard/profile-settings-form";
      import {NotificationsClient} from "./src/components/dashboard/notifications-client";
      import {MobileDock} from "./src/components/layout/mobile-dock";
      import Ranks from "./src/app/leaderboard/page";
      import Overview from "./src/app/dashboard/page";
      import Dashboard from "./src/app/dashboard/layout";
      const root=createRoot(document.getElementById("root"));
      const created_at="2030-08-01T12:00:00Z";
      const config={deposits_enabled:true,withdrawals_enabled:true,min_deposit:100,max_deposit:100000,
        min_withdrawal:100,max_withdrawal:100000,easypaisa_title:"Fixture",easypaisa_account:"Sample"};
      window.draw=async path=>{
        window.path=path;
        const views={
          "/dashboard":await Overview({searchParams:Promise.resolve({})}),
          "/dashboard/wallet":<WalletManager balance={1000} reservedBalance={100} paymentConfig={config}
            deposits={[]} withdrawals={[]} transactions={[{id:"1",created_at,transaction_type:"deposit",
              amount:300,balance_after:1000,status:"approved",description:"Sample credit"}]}/>,
          "/dashboard/settings":<ProfileSettingsForm profile={{username:"fixture"}} email="fixture@example.invalid"
            userId="one" role="player" avatarSignedUrl={null}/>,
          "/dashboard/notifications":<NotificationsClient userId="one" initialItems={[true,false].map(is_read=>({
            id:String(is_read),title:is_read?"Read item":"New item",message:"Welcome",created_at,
            notification_type:"system",room_match_id:null,is_read
          }))}/>,
          "/leaderboard":await Ranks({searchParams:Promise.resolve({})}),
        };
        const content=path.startsWith("/dashboard")?await Dashboard({children:views[path]}):views[path];
        root.render(<><MobileDock signedIn admin={path.startsWith("/admin")} unread={1}/>
          <div id="main-content">{content}</div></>);
      };
    `},
    write:false,bundle:true,jsx:"automatic",define:{
      "process.env.NODE_ENV":'"production"',
      "process.env.NEXT_PUBLIC_SITE_URL":JSON.stringify("https://beyimbattle.vercel.app")
    },
    plugins:[{name:"fixture",setup(b){
      b.onResolve({filter:/^(next\/navigation|next\/link|@\/lib\/(auth|storage|supabase\/(client|server)))$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        export default "a";
        export const requirePlayerContext=async()=>({user:{id:"one"},profile:{username:"SamplePlayer",pubg_uid:"123456789"}});
        export const getSignedStorageUrl=async()=>null;
        export const redirect=()=>{throw Error("Unexpected redirect")};
        export const useRouter=()=>({refresh(){},push(href){window.filterHref=href}});
        export const useLinkStatus=()=>({pending:false});
        export const usePathname=()=>window.path;
        export const createClient=()=>({rpc(name){
          if(name!=="prize_leaderboard") throw Error("Unexpected RPC");
          return {abortSignal(){return {data:{entries:[{username:"LongPlayerNameWithoutSpaces",rank:1,tournaments_won:2,coins:"1500"}],
            mine:{username:"fixture",rank:105,tournaments_won:1,coins:"100"}}}}};
        },from(table) {
          const cup={id:"1",season:"Winter",slug:"fixture",title:"Synthetic Cup"};
          const data={tournaments:[cup],wallets:{balance:1000,reserved_balance:100},team_members:[],
            tournament_registrations:[{id:"entry",registration_status:"confirmed",
              tournaments:{...cup,status:"published",tournament_starts_at:"2030-08-01T12:00:00Z"}}],
            match_results:[],notifications:[],wallet_transactions:[]};
          if(!(table in data)) throw Error("unexpected request");
          return {range(){return this},abortSignal(){return this},select(){return this},neq(){return this},order(){return this},limit(){return this},
            eq(){return this},or(){return this},in(){return this},single(){return this},maybeSingle(){return this},data:data[table],count:1};
        }});
      `}));
    }}]
  });
  const css = await require("postcss")([require("tailwindcss")]).process(
    ["globals","mobile"].map(name=>fs.readFileSync("src/app/"+name+".css","utf8")).join("\n"),{from:"src/app/globals.css"});
  const browser=await chromium.launch({channel:"chrome"});
  try {
    for(const width of [375,390,430,768,1280]){
      const page=await browser.newPage({viewport:{width,height:845},hasTouch:width<1024});
      page.setDefaultTimeout(5000);
      await page.route("**/*",route=>route.abort());
      const errors=[];
      page.on("pageerror",err=>errors.push(err.message));
      await page.setContent('<div id="root"></div>');
      await page.addStyleTag({content:css.css});
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      const draw=async path=>{
        await page.evaluate(p=>window.draw(p),path);
        await page.locator(".mobile-dock [aria-current][href='"+path+"']").waitFor({state:"attached"});
        if(process.argv.includes("--capture") && width===390 && path.startsWith("/dashboard")) {
          await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
          await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.animationName==="arena-enter").map(a=>a.finished)));
          await page.screenshot({path:"deliverables/mobile-"+path.split("/").pop()+"-390.png"});
        }
        assert.equal(await page.locator(".mobile-dock").isVisible(),width<1024);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path+" overflow");
      };
      const tap=name=>page.getByRole("button",{name,exact:true}).tap();
      await draw("/dashboard");
      assert.equal(await page.locator(".hub-stats > a").getAttribute("href"),"/dashboard/wallet");
      await page.locator("a[href='/tournaments/fixture']").waitFor();
      assert.ok(await page.getByText("confirmed",{exact:true}).evaluate(el=>el.clientHeight<30));
      await draw("/dashboard/wallet");
      await page.locator("#dep-amount").fill("400");
      if(width<768) await tap("Withdraw");
      await page.locator("#wd-amount").fill("901");
      assert.ok(await page.locator("#wd-amount").evaluate(el=>el.validity.rangeOverflow));
      if(width<768) await tap("History");
      assert.equal(await page.getByText("Sample credit").filter({visible:true}).count(),1);
      if(width<768) await tap("Deposit");
      assert.equal(await page.locator("#dep-amount").inputValue(),"400");
      await draw("/dashboard/settings");
      await page.locator("#p-ign").fill("NewName");
      assert.equal(await page.locator("#t-subj, #t-prio, #t-desc").count(),0);
      assert.equal(await page.getByText(/support tickets?|submit a ticket/i).count(),0);
      assert.equal(await page.locator(".profile-screen form").count(),1);
      assert.equal(await page.locator("#p-ign").inputValue(),"NewName");
      await draw("/dashboard/notifications");
      if(width<768){
        await tap("Unread (1)");
        assert.equal(await page.locator(".inbox-item").count(),1);
        await tap("All");
      }
      assert.equal(await page.locator(".inbox-item").count(),2);
      await draw("/leaderboard");
      assert.equal(await page.locator('[data-label="Total Prize Won"]').textContent(),"1,500 Coins");
      assert.match(await page.locator('[aria-label="Your standing"]').innerText(), /#105/);
      assert.ok(await page.locator(".rankings").evaluate(el=>el.scrollWidth<=el.clientWidth));
      assert.equal(await page.locator(".rankings tbody svg").count(),1);
      assert.equal(await page.locator("select[name=mode]").count(),0);
      await page.fill("input[name=q]", "player_105");
      if(width<768) await page.getByRole("button",{name:"Filters",exact:true}).click();
      await page.selectOption("select[name=season]", "Winter");
      await page.selectOption("select[name=tournament]", "1");
      await page.getByRole("button",{name:"Filter",exact:true}).click();
      assert.equal(await page.evaluate(()=>window.filterHref),"/leaderboard?q=player_105&tournament=1&season=Winter");
      await draw("/admin/tournaments");
      assert.equal(await page.locator(".mobile-dock a[href='/admin/matches']").count(),1);
      if(width<1024){
        for(const path of ["/admin/tournaments","/dashboard/wallet","/leaderboard"]){
          await draw(path);
          const tabs=page.locator(".mobile-dock a");
          assert.equal(await tabs.count(),5);
          for(const tab of await tabs.all()) await tab.tap({trial:true});
        }
      }
      assert.deepEqual(errors,[]);
      console.log(width,"PASS account navigation, wallet limits, history, form retention, inbox, rankings");
      await page.close();
    }
  } finally {await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1});

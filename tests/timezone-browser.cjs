// node --import tsx tests/timezone-browser.cjs (uses existing Chrome test tooling)
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
global.React = require("react");
const { renderToString } = require("react-dom/server");
const { LocalTime } = require("../src/components/ui/local-time");
const { LocalDateTimeInput } = require("../src/components/ui/local-date-time-input");
const stored = "2030-07-15T12:00:42.123456Z";
const props = { id:"edit", label:"Edit", value:stored };
const html = renderToString(React.createElement(React.Fragment, null,
  React.createElement(LocalTime,{value:stored}),
  React.createElement(LocalDateTimeInput,{...props,onChange:()=>{}})));
assert.match(html,/12:00 UTC/);

async function run() {
  const bundle = await require("esbuild").build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
      import {hydrateRoot,createRoot} from "react-dom/client"
      import {useState} from "react"
      import {LocalTime} from "./src/components/ui/local-time"
      import {LocalDateTimeInput} from "./src/components/ui/local-date-time-input"
      import {MatchesAdminClient} from "./src/components/admin/matches-admin-client"
      function Fixture(){
        const [value,change]=useState(window.original)
        window.saved=value
        return <><LocalTime value={value}/><LocalDateTimeInput id="edit" label="Edit" value={value} onChange={change}/></>
      }
      hydrateRoot(document.getElementById('app'),<Fixture/>,{onRecoverableError:e=>console.error(e)})
      createRoot(document.getElementById('match')).render(<MatchesAdminClient tournaments={[{id:"test",title:"Fixture",map_name:"Erangel",status:"published"}]} matches={[]} regsByTournament={{}} existingResults={[]}/>)
    `},write:false,bundle:true,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"fixture",setup(b){
      b.onResolve({filter:/^(next\/navigation|next\/link|@\/lib\/supabase\/client)$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        export const useRouter=()=>({refresh(){}})
        export const usePathname=()=>"/admin/matches"
        export const useSearchParams=()=>new URLSearchParams()
        export default "a"
        export const createClient=()=>({rpc:async(name,args)=>{window.request={name,args};return {error:null}}})
      `}));
    }}]
  });
  const css = await require("postcss")([require("tailwindcss")]).process(fs.readFileSync("src/app/globals.css","utf8")+"\n"+fs.readFileSync("src/app/mobile.css","utf8"),{from:"src/app/globals.css"});
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try {
    for (const width of [375,390,430,768,1280]) for (const [timezoneId,hour,utc] of [
      ["Asia/Karachi","05","07"],["Asia/Dubai","04","08"],["Europe/London","01","11"],["America/New_York","08","16"]
    ]) {
      const page=await browser.newPage({timezoneId,viewport:{width,height:900}});
      page.setDefaultTimeout(5000);
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
      await page.route("**/*",route=>route.abort());
      await page.setContent('<div id="app">'+html+'</div><div id="match"></div>');
      await page.addStyleTag({content:css.css});
      await page.evaluate(v=>window.original=v,stored);
      await page.addScriptTag({content:bundle.outputFiles[0].text});
      await page.locator('#app span[title="'+timezoneId+'"]').waitFor();
      assert.equal(await page.getByLabel("Edit hour").inputValue(),hour);
      assert.equal(await page.evaluate(()=>window.saved),stored);
      await page.getByLabel("Edit minute").selectOption("15");
      assert.equal(await page.evaluate(()=>window.saved),"2030-07-15T12:15:00.000Z");
      for(const id of ["m-sched","m-rel"]){
        await page.fill("#"+id+"-date","2030-07-15");
        const fields=page.locator("fieldset").filter({has:page.locator("#"+id+"-date")}).locator("select");
        await fields.nth(0).selectOption("12");
        await fields.nth(1).selectOption(id==="m-sched"?"30":"15");
        await fields.nth(2).selectOption("PM");
      }
      await page.getByRole("button",{name:"Schedule Match",exact:true}).click();
      const request=await page.evaluate(()=>window.request);
      assert.equal(request.name,"admin_save_match");
      assert.equal(request.args.p_scheduled_at,"2030-07-15T"+utc+":30:00.000Z");
      assert.equal(request.args.p_credentials_release_at,"2030-07-15T"+utc+":15:00.000Z");
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log(width,timezoneId,"PASS hydration, edit, match, release, width");
      await page.close();
    }
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

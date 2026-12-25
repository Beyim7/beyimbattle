// Chrome + installed Supabase client + real PGlite RPCs. Only Next navigation and the
// HTTP/Realtime servers are simulated; no live credentials or external requests.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { fixture, id } = require("./admin-inbox-fixture.cjs");

async function run() {
  const bundle = await require("esbuild").build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
      import {createRoot} from "react-dom/client";
      import {InboxProvider, InboxTarget} from "./src/components/admin/inbox-provider";
      import {AdminInbox} from "./src/components/admin/admin-inbox";
      import {AdminNav} from "./src/components/admin/admin-nav";
      import {usePathname} from "next/navigation";
      function App() {
        const path=usePathname();
        return <InboxProvider adminId={window.admin}>
          <div className="admin-shell mx-auto grid max-w-7xl gap-5 p-4 lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside><AdminNav /></aside>
            {path==="/admin/inbox" ? <AdminInbox/> :
              <main><h1>{path}</h1><InboxTarget kind="deposit" id="${id(11)}" /></main>}
          </div>
        </InboxProvider>
      }
      const root=createRoot(document.getElementById("root"));
      window.unmount=()=>root.unmount();
      root.render(<App/>);
    `},
    write:false, bundle:true, jsx:"automatic", define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"fixtures",setup(b){
      b.onResolve({filter:/^(next\/navigation|next\/link|@\/lib\/supabase\/client)$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({resolveDir:process.cwd(),contents:`
        import {createClient as makeClient} from "@supabase/supabase-js";
        import {useSyncExternalStore} from "react";
        const db=makeClient("https://inbox.invalid","fixture",{auth:{persistSession:false}});
        export const createClient=()=>db;
        const listen=fn=>{addEventListener("popstate",fn);return ()=>removeEventListener("popstate",fn)};
        const route=()=>useSyncExternalStore(listen,()=>location.href);
        export const usePathname=()=>new URL(route()).pathname;
        export const useSearchParams=()=>new URL(route()).searchParams;
        export const useRouter=()=>({
          push(url){history.pushState(null,"",url);dispatchEvent(new Event("popstate"))},
          replace(url){history.replaceState(null,"",url);dispatchEvent(new Event("popstate"))}
        });
        export default "a";
      `}));
    }}]
  });
  const css = await require("postcss")([require("tailwindcss")]).process(
    ["globals","mobile"].map(n=>fs.readFileSync("src/app/"+n+".css","utf8")).join("\n"),{from:"src/app/globals.css"});
  const db=await fixture();
  const browser=await chromium.launch({channel:"chrome"});
  const clients=new Set(), errors=[];
  function wake(table,user) {
    for(const client of clients) {
      if (user && user!==client.user) continue;
      const binding=client.bindings.find(b=>b.table===table);
      if(!binding || client.paused)continue;
      client.send("postgres_changes",{ids:[binding.id],data:{type:"INSERT",schema:"public",table,columns:[],record:{}}});
    }
  }
  async function session(user,width) {
    const p=await browser.newPage({viewport:{width,height:880}});
    p.setDefaultTimeout(8000);
    p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(uid=>{window.admin=uid},id(user));
    await p.routeWebSocket("**/*",socket=>{
      let client;
      socket.onClose(()=>clients.delete(client));
      socket.onMessage(message=>{
        const frame=JSON.parse(message);
        const v2=Array.isArray(frame);
        const [join,ref,topic,event,payload]=v2?frame:[frame.join_ref,frame.ref,frame.topic,frame.event,frame.payload];
        const send=(name,data,reply=null)=>socket.send(JSON.stringify(v2?[join,reply,topic,name,data]:
          {join_ref:join,ref:reply,topic,event:name,payload:data}));
        if(event==="phx_join"){
          const bindings=payload.config.postgres_changes.map((filter,i)=>({...filter,id:i+1}));
          assert.equal(payload.config.postgres_changes_options.wait,true);
          assert.deepEqual(bindings.map(b=>b.table),["admin_inbox_events","admin_inbox_receipts"]);
          assert.equal(bindings[1].filter,"admin_id=eq."+id(user));
          client={send,user,bindings,socket,page:p};
          clients.add(client);
          send("phx_reply",{status:"ok",response:{postgres_changes:bindings}},ref);
        }else if(event==="heartbeat"||event==="phx_leave"){
          if(event==="phx_leave")clients.delete(client);
          send("phx_reply",{status:"ok",response:{}},ref);
        }
      });
    });
    await p.route("**/*",async route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.hostname!=="inbox.invalid")return route.abort();
      if(req.isNavigationRequest())return route.fulfill({contentType:"text/html",body:'<div id="root"></div><script src="/app.js"></script>'});
      if(url.pathname==="/app.js")return route.fulfill({contentType:"text/javascript",body:bundle.outputFiles[0].text});
      if(!url.pathname.startsWith("/rest/v1/rpc/admin_inbox_"))return route.abort();
      const args=req.postDataJSON(), read=url.pathname.endsWith("_snapshot");
      let result;
      try { result=await db.transaction(async tx=>{
        await tx.exec(`set local test.uid='${id(user)}';set local test.aal='aal2';set local role authenticated`);
        return read ? (await tx.query("select admin_inbox_snapshot($1,$2,$3) as feed",
          [args.p_section,args.p_view,args.p_page])).rows[0].feed :
          await tx.query("select admin_inbox_mark($1,$2,$3)",[args.p_action,args.p_id??null,args.p_revision??null]);
      }); } catch(e) {
        if(e.code!=="42501")throw e;
        return route.fulfill({status:403,json:{code:e.code,message:e.message}});
      }
      if(!read)wake("admin_inbox_receipts",user);
      await route.fulfill(read?{json:result}:{status:204});
    });
    await p.goto("https://inbox.invalid/admin/inbox");
    await p.addStyleTag({content:css.css});
    await p.locator("main,ul h2").first().waitFor();
    return p;
  }
  try {
    const a=await session(1,1280), b=await session(1,390), c=await session(2,1280);
    const count=(p,n)=>p.getByRole("status").filter({hasText:new RegExp("^"+n+" unread")}).waitFor();
    await count(a,1);
    assert.equal(clients.size,3);
    await db.exec(`
      insert into contact_messages values ('${id(10)}','new');
      insert into deposit_requests values ('${id(11)}','pending');
      insert into withdrawal_requests values ('${id(12)}','pending');
      insert into tournament_registrations values ('${id(13)}','pending');
      insert into teams values ('${id(14)}');
    `);
    wake("admin_inbox_events");
    wake("admin_inbox_events");
    await Promise.all([a,b,c].map(p=>count(p,6)));
    for(const p of [a,b,c]){
      assert.equal(await p.locator("ul h2").count(),6);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    for(const [section,n] of [["notifications",2],["finance",2],["registrations",1],["tournaments",1],["users",1]]){
      assert.match(await a.locator('aside a[href="/admin/'+section+'"]').textContent(),new RegExp(n+" unread"));
    }
    await b.getByRole("button",{name:/Menu/}).click();
    assert.ok(await b.locator('aside a[href="/admin/finance"]').isVisible());
    await b.keyboard.press("Escape");
    await a.getByRole("combobox").selectOption("finance");
    await a.getByText("2 notifications",{exact:true}).waitFor();
    await a.locator("li").filter({hasText:"Withdrawal request"}).getByText("Mark as read").click();
    await count(b,5);
    await count(c,6);
    await a.locator("li").filter({hasText:"Deposit request"}).getByRole("link").click();
    await a.locator("main").waitFor();
    assert.ok(a.url().endsWith("/admin/finance#inbox-deposit-"+id(11)));
    await count(b,4);
    await b.getByRole("button",{name:"Mark all as read"}).click();
    await count(b,0);
    assert.match(await b.getByRole("status").innerText(),/5 pending/);
    await count(c,6);
    await b.locator("li").filter({hasText:"New team"}).getByText("Archive").click();
    await b.getByText("5 notifications",{exact:true}).waitFor();
    await b.getByRole("link",{name:"Archived",exact:true}).click();
    await b.getByText("Restore",{exact:true}).waitFor();
    await b.getByText("Restore",{exact:true}).click();
    await b.getByText("No notifications in this view.").waitFor();
    await b.reload();
    await count(b,0);
    await db.exec("update deposit_requests set status='approved'");
    await b.evaluate(()=>window.dispatchEvent(new Event("online")));
    await count(b,1);
    await b.getByRole("link",{name:"Unread",exact:true}).click();
    await b.getByText("Deposit request",{exact:true}).waitFor();
    // A separate browser profile must recover the same receipts from PostgreSQL.
    await b.close();
    const fresh=await session(1,390);
    await count(fresh,1);
    await fresh.goto("https://inbox.invalid/admin");
    await fresh.locator('aside a[href="/admin/inbox"] .sr-only').waitFor({state:"attached"});
    await fresh.goto("https://inbox.invalid/admin/finance#inbox-deposit-"+id(11));
    await fresh.getByText("Mark read",{exact:true}).click();
    await fresh.getByText("Mark read",{exact:true}).waitFor({state:"detached"});
    await fresh.goto("https://inbox.invalid/admin/inbox");
    await count(fresh,0);
    await count(c,6);
    // Drop the simulated connection and make a change with no push while offline.
    const disconnected=[...clients].find(client=>client.user===2);
    clients.delete(disconnected);
    await disconnected.socket.close({code:1011,reason:"connection dropped"});
    await db.query("insert into teams values ($1)",[id(70)]);
    await count(c,7);
    assert.equal([...clients].filter(client=>client.user===2).length,1);
    // A terminal channel close can occur without the WebSocket going offline.
    const closed=[...clients].find(client=>client.user===2);
    clients.delete(closed);
    closed.send("phx_close",{});
    await db.query("insert into teams values ($1)",[id(71)]);
    await count(c,8);
    assert.equal([...clients].filter(client=>client.user===2).length,1);
    // A denied action must immediately clear cached content and navigation counts.
    await db.query("delete from user_roles where user_id=$1",[id(2)]);
    await c.getByRole("button",{name:"Mark all as read"}).click();
    await c.getByRole("alert").waitFor();
    assert.equal(await c.locator("ul h2").count(),0);
    assert.equal(await c.locator('aside a[href="/admin/inbox"] .sr-only').count(),0);
    await fresh.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    await fresh.locator('ul h2').first().waitFor({state:"detached"});
    assert.equal(await fresh.locator('aside a[href="/admin/inbox"] .sr-only').count(),0);
    await fresh.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await count(fresh,2);
    await fresh.getByRole("link",{name:"Pending",exact:true}).click();
    await fresh.getByText("4 notifications",{exact:true}).waitFor();
    await db.exec("insert into teams select gen_random_uuid() from generate_series(1,24)");
    await fresh.goto("https://inbox.invalid/admin/inbox?view=all&page=1");
    await fresh.getByText("32 notifications",{exact:true}).waitFor();
    await fresh.locator('li').filter({hasText:"Pending"}).first().waitFor();
    await fresh.getByRole("combobox").selectOption("users");
    await fresh.getByText("27 notifications",{exact:true}).waitFor();
    await fresh.goto("https://inbox.invalid/admin/inbox?view=all&section=users&page=1");
    await fresh.waitForURL("**/admin/inbox?view=all&section=users");
    await fresh.getByText("27 notifications",{exact:true}).waitFor();
    await db.exec("insert into teams select gen_random_uuid() from generate_series(1,4)");
    wake("admin_inbox_events");
    await fresh.getByText("31 notifications",{exact:true}).waitFor();
    await fresh.getByRole("link",{name:/Next/}).click();
    await fresh.getByText("Archive",{exact:true}).click();
    await fresh.waitForURL("**/admin/inbox?view=all&section=users");
    await fresh.getByText("30 notifications",{exact:true}).waitFor();
    // The second device must see the archived item and restore it on the first.
    await a.goto("https://inbox.invalid/admin/inbox?view=archived");
    await a.getByText("Restore",{exact:true}).click();
    await fresh.getByText("31 notifications",{exact:true}).waitFor();
    await fresh.route("**/rpc/admin_inbox_snapshot",route=>route.fulfill({
      status:500,json:{message:"PRIVATE_ERROR_DETAIL"}
    }),{times:1});
    await fresh.evaluate(()=>window.dispatchEvent(new Event("online")));
    await fresh.getByRole("alert").waitFor();
    assert.doesNotMatch(await fresh.locator("body").innerText(),/PRIVATE_ERROR_DETAIL/);
    assert.equal(await fresh.locator("ul h2").count(),0);
    await fresh.getByText("Retry",{exact:true}).click();
    await fresh.getByText("31 notifications",{exact:true}).waitFor();
    await fresh.evaluate(()=>window.unmount());
    await fresh.waitForTimeout(500);
    assert.equal([...clients].filter(client=>client.page===fresh).length,0);
    assert.deepEqual(errors,[]);
    console.log("PASS Chrome desktop/mobile, SQL + Supabase client with simulated transport, 3 sessions, badges, filters, navigation, read, archive, refresh and missed events");
  } finally {await browser.close();await db.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

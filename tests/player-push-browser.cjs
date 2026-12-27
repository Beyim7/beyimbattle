const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { build } = require("esbuild");
const {createHash} = require("node:crypto");
const hash = value => createHash("sha256").update(value).digest("hex");

// Actual registration, update, HTTP and browser restart. Inject events and
// intercept OS/provider boundaries inside the worker, never contact a provider.
test("registered Chrome worker fences clicks, survives updates and restart, fails closed offline", {timeout:90000},async t=>{
  const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),"bbz-sw-"));
  const source=fs.readFileSync("public/sw.js","utf8");
  let version=1, offline=false, authorized=true, context, destination;
  const used=new Set();
  const api=require("node:http").createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if(req.url==="/sw.js"){
      res.setHeader("Content-Type","application/javascript");
      return res.end(source+"\n// revision "+version);
    }
    if(req.method==="POST"&&req.url==="/api/player-push"){
      if(offline)return req.socket.destroy();
      let raw="";for await(const chunk of req)raw+=chunk;
      const {action,token,endpoint,open}=JSON.parse(raw);
      if(!authorized || endpoint!=="https://web.push.apple.com/mock" ||
        (action==="display" && used.has(token))){
        res.statusCode=403;return res.end();
      }
      if(action==="display")used.add(token);
      return res.end(JSON.stringify({job:token,body:"private fixture",path:"/dashboard/wallet",
        destination:action==="verify" && used.has(open) ? destination : undefined,
        tag:"b".repeat(64),generation:"a".repeat(64)}));
    }
    res.setHeader("Content-Type","text/html");res.end("<main>Test</main>");
  });
  t.after(async()=>{
    await context?.close();
    api.closeAllConnections();api.close();
    if(path.dirname(profile)===os.tmpdir()&&path.basename(profile).startsWith("bbz-sw-"))
      fs.rmSync(profile,{recursive:true,force:true,maxRetries:4});
  });
  await new Promise(resolve=>api.listen(0,"127.0.0.1",resolve));
  const origin="http://127.0.0.1:"+api.address().port;
  async function launch(first){
    context=await chromium.launchPersistentContext(profile,{channel:"chrome",headless:true,
      args:["--disable-background-networking","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
    const page=await context.newPage();
    await page.goto(origin);
    await page.evaluate(async first=>{
      if(first)await navigator.serviceWorker.register("/sw.js");
      else if(!await navigator.serviceWorker.getRegistration())throw Error("registration lost on restart");
      await navigator.serviceWorker.ready;
    },first);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    return page;
  }
  async function instrument(worker){
    await worker.evaluate(()=>{
      self.alerts=[]; self.windowsOpened=[];
      Object.defineProperty(self.registration.pushManager,"getSubscription",{value:async()=>({endpoint:"https://web.push.apple.com/mock"})});
      Object.defineProperty(self.registration,"showNotification",{value:async(title,data)=>self.alerts.push({title,...data})});
      Object.defineProperty(self.clients,"openWindow",{value:async url=>self.windowsOpened.push(url)});
      self.send=async (token,click)=>{
        const event=new Event(click?"notificationclick":"push");
        const work=[];
        event.waitUntil=p=>work.push(p);
        if(click)event.notification={data:self.alerts[0].data,tag:self.alerts[0].tag,close(){}};
        else event.data={json:()=>({action:"display",token})};
        self.dispatchEvent(event);
        await Promise.all(work);
        return [self.alerts.length,self.windowsOpened.length];
      };
    });
  }
  const page=await launch(true);
  const first=context.serviceWorkers()[0];
  await instrument(first);
  const token=require("node:crypto").randomUUID();
  const push=(worker,id=token)=>worker.evaluate(id=>self.send(id,false),id);
  const click=()=>first.evaluate(()=>self.send(null,true));
  assert.deepEqual(await push(first),[1,0]);
  assert.deepEqual(await push(first),[1,0]);
  const alert=await first.evaluate(()=>self.alerts[0]);
  assert.equal(alert.body,"You have a new notification.");
  assert.equal(alert.title,"BEYIM BATTLE ZONE");
  assert.equal(alert.icon,"/icons/app-v2-192.png");
  assert.equal(alert.badge,"/icons/push-badge.png");
  assert.ok(fs.existsSync("public"+alert.badge));
  assert.doesNotMatch(JSON.stringify(alert),/private fixture|wallet/);
  await page.evaluate(()=>new Promise(start=>navigator.locks.request("bbz.auth.transition",()=>
    new Promise(resolve=>{window.release=resolve;start()}))));
  assert.deepEqual(await click(),[1,0]);
  await page.evaluate(()=>window.release());
  authorized=false;
  assert.deepEqual(await click(),[1,0]);
  authorized=true;
  assert.deepEqual(await click(),[1,1]);
  assert.equal(await first.evaluate(()=>self.windowsOpened[0]),origin+"/dashboard/notifications");
  destination="/dashboard/teams";
  assert.deepEqual(await click(),[1,2]);
  assert.equal(await first.evaluate(()=>self.windowsOpened[1]),origin+"/dashboard/teams");
  destination="https://example.invalid/";
  assert.deepEqual(await click(),[1,3]);
  assert.equal(await first.evaluate(()=>self.windowsOpened[2]),origin+"/dashboard/notifications");
  version++;
  const next=context.waitForEvent("serviceworker",{timeout:12000});
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    const change=new Promise(resolve=>navigator.serviceWorker.addEventListener("controllerchange",()=>resolve(),{once:true}));
    await registration.update();
    await change;
  });
  const second=await next;
  assert.notEqual(first,second);
  await instrument(second);
  assert.deepEqual(await push(second),[0,0]);
  await context.close();context=null;
  await launch(false);
  const restarted=context.serviceWorkers()[0];
  await instrument(restarted);
  const fresh=require("node:crypto").randomUUID();
  offline=true;
  assert.deepEqual(await push(restarted,fresh),[0,0]);
  assert.equal(used.has(fresh),false);
  offline=false;
  assert.deepEqual(await push(restarted,fresh),[1,0]);
  assert.deepEqual(await push(restarted),[1,0]);
});

// Real origin, cookies, Web Locks and pages. Only the push service and API transport are simulated.
async function fixture(t, storage="local") {
  const bundle=await build({
    stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {PlayerPushSettings} from "./src/components/dashboard/player-push-settings";
      import {reconcilePush,changePush,pushRequest,logoutWithPush} from "./src/lib/player-push-browser";
      import { createBrowserClient } from "@supabase/ssr";
      const actor=location.hash.slice(1);
      window.sdkLogout=async()=>{
        const {auth}=createBrowserClient("https://fixture.invalid","mock",{
          auth:{autoRefreshToken:false,detectSessionInUrl:false},
          global:{fetch:async(url,opts)=>{
            if(String(url).includes("/token?grant_type=refresh_token")){
              window.refreshes++;
              return Response.json({access_token:"A-access",refresh_token:"A-new",expires_in:3600,
                token_type:"bearer",user:{id:"A"}});
            }
            if(String(url).includes("/user"))return Response.json({id:"A"});
            if(!String(url).includes("/logout")||new Headers(opts.headers).get("authorization")!=="Bearer A-access")
              throw Error("wrong session");
            if(window.pauseRevocation)await new Promise(resolve=>window.resumeAuth=resolve);
            return new Response(null,{status:204});
          }}
        });
        return logoutWithPush(actor,auth);
      };
      window.logout=()=>logoutWithPush(actor,{
        getSession:async()=>({data:{session:{user:{id:document.cookie.slice(5)},access_token:document.cookie,refresh_token:document.cookie}}}),
        getUser:async()=>({data:{user:{id:actor}}}),
        admin:{signOut:async()=>({error:null})}
      },"global",()=>()=>{document.cookie="user=";return true});
      window.retry=(force=false,player=true)=>window.done=reconcilePush(actor,force,player);
      window.enable=async()=>changePush(actor,true,worker,()=>worker.pushManager.subscribe(),
        sub=>pushRequest(actor,{action:"enable",endpoint:sub.endpoint,installation:crypto.randomUUID()}));
      for(const name of ["online","pageshow"]) window.addEventListener(name,()=>retry());
      document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")retry()});
      window.mount=()=>createRoot(document.querySelector("main")).render(<PlayerPushSettings player={actor} publicKey="AQID"/>);
    `},bundle:true,write:false,jsx:"automatic",define:{"process.env.NEXT_PUBLIC_SUPABASE_URL":'"https://fixture.invalid"',"process.env.NODE_ENV":'"production"'}
  });
  const browser=await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:360,height:780}});
  const state={seq:0,active:null,rows:new Map(),calls:[],closed:0,unsubs:0};
  await ctx.route("**/*",route=>route.request().url().startsWith("https://example.invalid/")
    ? route.fulfill({contentType:"text/html",body:"<main></main>"}) : route.abort());
  await ctx.exposeFunction("service",async(action,data={})=>{
    if(action==="get")return state.active;
    if(action==="subscribe")return state.active??= "https://web.push.apple.com/mock-"+(++state.seq);
    if(action==="close"){state.closed++;return;}
    if(action==="unsubscribe"){
      if(state.offline || data.endpoint!==state.active)return false;
      state.active=null;state.unsubs++;return true;
    }
    const {actor,cookie,body}=data;
    state.calls.push([actor,body.action]);
    if(state.down || actor!==cookie)return null;
    if(body.action==="enable"){
      if(state.hold)await state.hold;
      if(!body.installation || body.endpoint!==state.active || state.rows.has(hash(body.endpoint)))return null;
      state.rows.set(hash(body.endpoint),{owner:actor,generation:hash("device-"+state.seq)});
      return {pending:true};
    }
    if(body.action==="status")return {enabled:state.rows.get(hash(body.endpoint))?.owner===actor};
    assert.match(body.fingerprint,/^[a-f0-9]{64}$/);
    assert.ok(!body.endpoint);
    const row=state.rows.get(body.fingerprint);
    if(body.action==="inspect"){
      if(body.renew)state.renewals=(state.renewals??0)+1;
      return row?{kind:row.owner===actor?"owned":"foreign",enabled:row.owner===actor&&!state.expired,tag:"c".repeat(64),generation:row.generation}:{kind:"absent"};
    }
    if(body.action==="release"){
      if(state.releaseDown || (row?.generation??"absent")!==body.generation)return null;
      if(row?.owner===actor)state.rows.delete(body.fingerprint);
      return {enabled:false};
    }
    throw Error("unexpected operation");
  });
  await ctx.addInitScript(mode=>{
    for(const name of mode==="none"?["localStorage","sessionStorage"]:mode==="session"?["localStorage"]:[])
      Object.defineProperty(window,name,{get(){throw Error("blocked")}});
    window.Notification={permission:"default",requestPermission:async()=>Notification.permission="granted"};
    window.PushManager=class {};
    const subscription=endpoint=>endpoint?{endpoint,toJSON:()=>({endpoint}),unsubscribe:()=>service("unsubscribe",{endpoint})}:null;
    window.worker={active:{postMessage(){}},getNotifications:async()=>[
      {tag:"player-test",data:{binding:"c".repeat(64)},close:()=>service("close")},{tag:"player-new",data:{binding:"d".repeat(64)},close:()=>{throw Error("replacement")}},{tag:"unrelated",close:()=>{throw Error("unrelated")}}],
      pushManager:{getSubscription:async()=>subscription(await service("get")),subscribe:async()=>subscription(await service("subscribe"))}};
    const sw=Object.assign(new EventTarget(),{ready:Promise.resolve(worker),getRegistration:async()=>worker});
    Object.defineProperty(navigator,"serviceWorker",{value:sw});
    window.fetch=async(_,opts)=>{
      const body=JSON.parse(opts.body);
      const result=await service("api",{actor:opts.headers["X-Push-Actor"],cookie:document.cookie.slice(5),body});
      if(!result)return new Response(null,{status:409});
      if(body.action==="enable")sw.dispatchEvent(new MessageEvent("message",{data:{type:"player-push-confirmed"}}));
      return Response.json(result);
    };
  },storage);
  const inject=p=>p.addScriptTag({content:bundle.outputFiles[0].text});
  async function tab(actor){
    const p=await ctx.newPage();p.setDefaultTimeout(7000);
    await p.goto("https://example.invalid/#"+actor);
    await p.evaluate(actor=>{document.cookie="user="+actor;},actor);
    await inject(p);
    return p;
  }
  return {state,tab,async reload(p){await p.reload();await inject(p)}};
}

test("Chrome retries a lapsed permit and staff tabs discard only local subscriptions",async t=>{
  const {state,tab}=await fixture(t);
  const a=await tab("A");
  await a.evaluate(()=>enable());
  const original=state.active;
  state.expired=true;
  assert.equal(await a.evaluate(()=>retry()),false);
  assert.equal(state.active,original);
  state.expired=false;
  assert.ok(await a.evaluate(()=>retry()));
  for(const staff of ["Admin","Moderator","SuperAdmin","Mixed"]){
    const saved=state.active;
    const before=state.renewals;
    const staffPage=await tab(staff);
    assert.ok(await staffPage.evaluate(()=>retry(false,false)));
    assert.equal(state.renewals,before);
    assert.equal(state.active,null);
    assert.equal(state.rows.get(hash(saved)).owner,"A");
    const player=await tab("A");
    await player.evaluate(()=>enable());
    assert.notEqual(state.active,saved);
    assert.equal(state.rows.get(hash(state.active)).owner,"A");
  }
});

test("initial worker startup, offline status, reconnect and revoked permission",async t=>{
  const {state,tab}=await fixture(t);
  const p=await tab("A");
  await p.evaluate(async()=>{
    Notification.permission="granted";
    await enable();
    const sw=navigator.serviceWorker;
    sw.getRegistration=async()=>undefined;
    sw.ready=new Promise(resolve=>window.activate=()=>{
      sw.getRegistration=async()=>worker;
      resolve(worker);
    });
    mount();
  });
  const status=text=>p.getByText(new RegExp("Subscription: "+text)).waitFor({timeout:5000});
  await status("Unverified");
  await p.evaluate(()=>activate());
  await status("On");
  state.down=true;
  await p.evaluate(()=>dispatchEvent(new Event("online")));
  await p.getByText(/Could not check/).waitFor({timeout:5000});
  await status("Unverified");
  state.down=false;
  await p.evaluate(()=>dispatchEvent(new Event("online")));
  await status("On");
  await p.evaluate(()=>{Notification.permission="denied";document.dispatchEvent(new Event("visibilitychange"))});
  await status("Off");
  assert.equal(await p.locator("button").count(),0);
  assert.equal(state.seq,1);
});

test("mobile opt-in, disable, denied permission and iOS install guidance",async t=>{
  const {state,tab}=await fixture(t);
  const p=await tab("A");
  await p.evaluate(()=>mount());
  const btn=text=>p.getByText(text+" Notifications",{exact:true});
  await btn("Enable").click();
  await btn("Disable").click();
  await btn("Enable").waitFor();
  assert.equal(state.active,null);
  assert.equal(state.rows.size,0);
  assert.equal(state.closed,1);
  await btn("Enable").click();
  await btn("Disable").waitFor();
  const admin=await tab("Admin");
  assert.ok(await admin.evaluate(()=>retry()));
  assert.equal(state.active,null);
  assert.equal(state.closed,2);
  await p.evaluate(()=>{document.body.innerHTML="<main></main>";Notification.permission="denied";mount()});
  await p.getByText(/Notifications are blocked/).waitFor();
  assert.equal(await p.locator("button").count(),0);
  await p.evaluate(()=>{document.body.innerHTML="<main></main>";Object.defineProperty(navigator,"userAgent",{value:"iPhone"});mount()});
  await p.getByText(/Home Screen/).waitFor();
});

for(const mode of ["session","none"])test("Chrome reload and verified recovery with storage "+mode,async t=>{
  const {tab,state,reload}=await fixture(t,mode);
  const a=await tab("A");
  await a.evaluate(()=>enable());
  const old=state.active;
  await reload(a);
  assert.ok(await a.evaluate(()=>retry()));
  const b=await tab("B");
  state.down=true;
  assert.equal(await b.evaluate(()=>retry()),false);
  assert.equal(state.active,old);
  await reload(b);
  state.down=false;state.releaseDown=true;
  assert.equal(await b.evaluate(()=>retry()),false);
  assert.equal(state.active,old);
  state.releaseDown=false;state.offline=true;
  assert.equal(await b.evaluate(()=>retry()),false);
  assert.equal(state.active,old);
  state.offline=false;
  assert.ok(await b.evaluate(()=>{dispatchEvent(new Event("online"));return done}));
  assert.equal(state.active,null);
  await reload(b);
  await b.evaluate(()=>enable());
  assert.notEqual(state.active,old);
  assert.equal(state.rows.get(hash(old)).owner,"A");
  assert.equal(state.rows.get(hash(state.active)).owner,"B");
  if(mode==="session")assert.equal(await b.evaluate(()=>sessionStorage["bbz.push.owner"]),"B");
  state.rows.clear();
  await reload(b);
  const unknown=state.active;
  assert.equal(await b.evaluate(()=>retry()),false);
  assert.equal(state.active,unknown);
  await b.evaluate(()=>enable());
  assert.notEqual(state.active,unknown);
  assert.equal(state.rows.get(hash(state.active)).owner,"B");
});

test("two real tabs fence stale online, pageshow, foreground, logout, repeated and overlapping work",async t=>{
  const {tab,state}=await fixture(t);
  const a=await tab("A");
  await a.evaluate(()=>enable());
  const first=state.active;
  const b=await tab("B");
  assert.ok(await b.evaluate(()=>retry()));
  let finish;
  state.hold=new Promise(r=>{finish=r});
  const inFlight=b.evaluate(()=>enable());
  await b.waitForFunction(async()=>!!await service("get"));
  const late=a.evaluate(()=>retry(true));
  await a.waitForFunction(async()=>(await navigator.locks.query()).held.some(l=>l.name==="bbz.push.logout"));
  finish();
  await inFlight;
  assert.equal(await late,false);
  const active=state.active, row=state.rows.get(hash(active));
  assert.notEqual(active,first);
  async function intact(){
    assert.equal(await b.evaluate(()=>document.cookie),"user=B");
    assert.equal(state.active,active);
    assert.equal(state.rows.get(hash(active)).owner,"B");
    assert.equal(state.rows.get(hash(first)).owner,"A");
    assert.equal(state.unsubs,1);
    assert.deepEqual(await b.evaluate(()=>[localStorage["bbz.push.owner"],localStorage["bbz.push.installation"]]),["B",row.generation]);
  }
  await intact();
  for(const event of ["online","pageshow","online"]){
    await a.evaluate(name=>{dispatchEvent(new Event(name));return done},event);
    await intact();
  }
  await b.bringToFront();await a.bringToFront();
  await a.evaluate(()=>{document.dispatchEvent(new Event("visibilitychange"));return done});
  await intact();
  assert.equal(await a.evaluate(()=>logout()),"changed");
  await intact();
  for(let i=0;i<2;i++){
    assert.equal(await a.evaluate(()=>retry(true)),false);
    await intact();
    await b.evaluate(()=>enable());
    await intact();
  }
  // No cross-tab message is an authority. Ensure stale messages actually
  // reach the newer page before checking its state.
  await b.evaluate(()=>{
    window.received=[];
    window.messages=new BroadcastChannel("bbz.push.binding");
    messages.onmessage=e=>received.push(e.data.generation);
  });
  await a.evaluate(()=>{
    const channel=new BroadcastChannel("bbz.push.binding");
    for(const generation of [2,1,2])channel.postMessage({type:"clear-player-push",generation});
    channel.close();
  });
  await b.waitForFunction(()=>received.length===3);
  assert.deepEqual(await b.evaluate(()=>received),[2,1,2]);
  await intact();
  await a.evaluate(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  assert.equal(await a.evaluate(()=>retry(true)),false);
  await intact();
  await b.evaluate(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  assert.equal(await b.evaluate(()=>retry(true)),false);
  await intact();
  assert.equal(await b.evaluate(()=>logout()),"signed-out");
  assert.equal(state.active,active);
});


test("Chrome delays A's granted response through completed logout and B login",async t=>{
  const {tab,state}=await fixture(t);
  const a=await tab("A");
  await a.evaluate(()=>enable());
  state.releaseDown=true; // endpoint survives logout
  await a.evaluate(async source=>{
    const handlers={},token=crypto.randomUUID();
    window.shown=[];window.messagesSent=0;
    worker.showNotification=async(_,alert)=>shown.push(alert);
    worker.active.postMessage=data=>{messagesSent++;handlers.message({data})};
    const sw={navigator,registration:worker,addEventListener:(event,fn)=>handlers[event]=fn};
    const grant="a".repeat(64);
    const transport=async(_,opts)=>{
      const body=JSON.parse(opts.body);
      if(body.action==="verify")return Response.json({generation:document.cookie==="user=A"?grant:"b".repeat(64),tag:"c".repeat(64)});
      const result=Response.json({job:token,body:"A only",generation:grant});
      if(window.delay)await new Promise(resolve=>window.resume=resolve);
      return result;
    };
    new Function("self","fetch",source)(sw,transport);
    window.deliver=()=>handlers.push({data:{json:()=>({action:"display",token})},waitUntil:p=>window.pending=p});
    deliver();await pending;
    window.delay=true;deliver();
  },require("node:fs").readFileSync("public/sw.js","utf8"));
  await a.waitForFunction(()=>!!window.resume);
  assert.equal(await a.evaluate(()=>shown.length),1);
  assert.equal(await a.evaluate(()=>logout()),"signed-out");
  await tab("B");
  assert.equal(await a.evaluate(()=>document.cookie),"user=B");
  await a.evaluate(async()=>{resume();await pending});
  assert.equal(await a.evaluate(()=>shown.length),1);
  assert.ok(await a.evaluate(()=>messagesSent>0));
  // Lost invalidation, same physical endpoint, mismatched fresh session.
  await a.evaluate(async()=>{window.delay=false;deliver();await pending});
  assert.equal(await a.evaluate(()=>shown.length),1);
});


test("Chrome sign-out clears the same session refreshed by SDK getSession",async t=>{
  const {tab}=await fixture(t);
  const a=await tab("A");
  const result=await a.evaluate(async()=>{
    window.refreshes=0;
    const expired={access_token:"expired",refresh_token:"A-old",user:{id:"A"},expires_at:1};
    const encoded=btoa(JSON.stringify(expired)).replace(/=/g,"").replaceAll("+","-").replaceAll("/","_");
    document.cookie="sb-fixture-auth-token=base64-"+encoded+"; path=/";
    const result=await sdkLogout();
    return [refreshes,result,document.cookie.includes("sb-fixture-auth-token")];
  });
  assert.deepEqual(result,[1,"signed-out",false]);
});

test("Chrome SSR cookie chunks survive replacement during SDK logout",async t=>{
  const {tab}=await fixture(t);
  const a=await tab("A");
  const store=(page,id)=>page.evaluate(id=>{
    const session={access_token:id+"-access",refresh_token:id+"-refresh",user:{id},expires_at:4000000000};
    const encoded="base64-"+btoa(JSON.stringify(session)).replace(/=/g,"").replaceAll("+","-").replaceAll("/","_");
    document.cookie="sb-fixture-auth-token.0="+encoded.slice(0,42)+"; path=/";
    document.cookie="sb-fixture-auth-token.1="+encoded.slice(42)+"; path=/";
    return document.cookie;
  },id);
  await store(a,"A");
  assert.equal(await a.evaluate(()=>sdkLogout()),"signed-out");
  assert.equal(await a.evaluate(()=>document.cookie),"user=A");
  await store(a,"A");
  await a.evaluate(()=>{window.pauseRevocation=true;window.outcome=sdkLogout()});
  await a.waitForFunction(()=>!!window.resumeAuth);
  const b=await tab("B");
  const before=await store(b,"B");
  assert.equal(await a.evaluate(()=>{resumeAuth();return outcome}),"changed");
  assert.equal(await b.evaluate(()=>document.cookie),before);
});

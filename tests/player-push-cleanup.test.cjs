const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const source = ts.transpileModule(fs.readFileSync("src/lib/player-push-browser.ts","utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function fixture(){
  const state=new Map(), seen=[], faults=new Set(), locks=new Map(), held=new Set();
  const check=name=>{seen.push(name);if(faults.has(name))throw Error(name)};
  const current={actor:"A",generation:"a".repeat(64),owner:"A"};
  const worker={
    getNotifications:async()=>{check("list");return ["first","second","unrelated"].map(name=>({
      data:{binding:"c".repeat(64)},tag:name==="unrelated"?name:"player-"+name,close(){check(name)}
    }))},
    pushManager:{getSubscription:async()=>{check("subscription");return current.sub}}
  };
  current.sub={endpoint:"https://example.invalid/private",unsubscribe:async()=>{
    check("unsubscribe");current.sub=null;return true;
  }};
  const api={
    navigator:{
      locks:{
        query:async()=>({held:[...held].map(name=>({name})),pending:[]}),
        request(name,task){
          const next=(locks.get(name)??Promise.resolve()).then(async()=>{
            held.add(name);
            try{return await task()}finally{held.delete(name)}
          });
          locks.set(name,next.catch(()=>{}));
          return next;
        }
      },
      serviceWorker:{getRegistration:async()=>{check("registration");return faults.has("missing")?undefined:worker}}
    },
    localStorage:{
      getItem:k=>{check("storage");return state.get(k)},
      setItem:(k,v)=>{check("storage");state.set(k,v)},
      removeItem:k=>{check("storage");state.delete(k)}
    },
    crypto:require("node:crypto"),AbortSignal,TextEncoder,setTimeout,clearTimeout,atob,
    fetch:async(_,opts)=>{
      const body=JSON.parse(opts.body);
      check(body.action);
      if(body.action==="revoke" && current.revoke) return current.revoke(body,opts.signal);
      assert.equal(body.endpoint,undefined);
      assert.match(body.fingerprint,/^[0-9a-f]{64}$/);
      if(opts.headers["X-Push-Actor"]!==current.actor)return new Response(null,{status:409});
      if(body.action==="inspect")return Response.json(!current.owner?{kind:"absent"}:{
        kind:current.owner===current.actor?"owned":"foreign",generation:current.generation,tag:"c".repeat(64),enabled:current.owner===current.actor&&!current.pending
      });
      if(body.generation!==(current.owner?current.generation:"absent"))return new Response(null,{status:403});
      if(current.actor===current.owner)current.owner=null;
      await current.delay?.();
      return Response.json({enabled:false});
    }
  };
  function init(){
    const exports={};
    vm.runInNewContext(source,{...api,exports});
    return exports;
  }
  return {init,current,seen,state,faults};
}

test("logout waits for slow mobile revocation and release before invalidating its verified session",async()=>{
  const f=fixture(), api=f.init();
  const payload=Buffer.from(JSON.stringify({session_id:"test-session"})).toString("base64url");
  const session={user:{id:"A"},access_token:"fixture."+payload+".test",refresh_token:"refresh"};
  f.current.revoke=async(body,signal)=>{
    await new Promise(resolve=>setTimeout(resolve,1800));
    if(!signal.aborted && body.session==="test-session" && body.scope==="local") f.seen.push("revoked");
    return Response.json({enabled:false});
  };
  const auth={
    getSession:async()=>({data:{session}}),
    getUser:async()=>({data:{user:session.user}}),
    admin:{signOut:async()=>{
      f.seen.push("signed-out");
      f.current.actor="signed-out";
      return {error:null};
    }}
  };
  f.current.delay=()=>new Promise(resolve=>setTimeout(resolve,1800));
  assert.equal(await api.logoutWithPush("A",auth,"local",()=>()=>true),"signed-out");
  assert.equal(f.current.sub,null);
  assert.ok(f.seen.includes("revoked"));
  assert.ok(f.seen.indexOf("revoked") < f.seen.indexOf("release"));
  assert.ok(f.seen.indexOf("unsubscribe") < f.seen.indexOf("signed-out"));
});

test("forced logout without storage verifies the binding and dismisses only player alerts",async()=>{
  const f=fixture();
  f.faults.add("storage");
  assert.ok(await f.init().reconcilePush("A",true));
  for(const op of ["inspect","release","first","second","unsubscribe"])assert.ok(f.seen.includes(op));
  assert.ok(!f.seen.includes("unrelated"));
  assert.equal(f.current.owner,null);
});

test("registration, subscription and server verification failures preserve the current binding",async()=>{
  for(const fault of ["registration","missing","subscription","inspect"]){
    const f=fixture();
    const api=f.init();
    assert.ok(await api.reconcilePush("A"));
    f.faults.add(fault);
    assert.equal(await api.reconcilePush("A",true),false);
    assert.equal(f.state.get("bbz.push.owner"),"A");
    assert.ok(!f.seen.includes("unsubscribe"));
    f.faults.clear();
    assert.ok(await f.init().reconcilePush("A",true));
    assert.equal(f.state.size,0);
  }
});

test("server release, listing, dismissal and unsubscribe failures remain retryable after reload",async()=>{
  for(const fault of ["release","list","first","unsubscribe"]){
    const f=fixture(), api=f.init();
    assert.ok(await api.reconcilePush("A"));
    f.faults.add(fault);
    assert.equal(await api.reconcilePush("A",true),false);
    assert.equal(f.state.get("bbz.push.owner"),"A");
    if(fault==="first")assert.ok(f.seen.includes("second"));
    if(fault==="release")assert.ok(!f.seen.includes("unsubscribe"));
    f.faults.clear();
    assert.ok(await f.init().reconcilePush("A"));
    assert.equal(f.state.size,0);
    assert.equal(f.current.sub,null);
  }
});

test("forced request takes priority over ordinary waiters and is never coalesced",async()=>{
  const f=fixture(),api=f.init();
  assert.ok(await api.reconcilePush("A"));
  const results=await Promise.all([api.reconcilePush("A"),api.reconcilePush("A"),api.reconcilePush("A",true)]);
  assert.equal(results[2],true);
  assert.ok(results.slice(0,2).includes(false));
  assert.equal(f.seen.filter(s=>s==="unsubscribe").length,1);
  assert.equal(f.seen.filter(s=>s==="release").length,1);
  assert.ok(await api.reconcilePush("A",true));
  assert.equal(f.state.size,0);
});

test("a failed forced operation retries on reconnection with memory only",async()=>{
  const f=fixture(),api=f.init();
  f.faults.add("storage");
  f.faults.add("unsubscribe");
  assert.equal(await api.reconcilePush("A",true),false);
  f.faults.delete("unsubscribe");
  assert.ok(await api.reconcilePush("A"));
  assert.equal(f.seen.filter(s=>s==="unsubscribe").length,2);
});

test("new actor can rotate locally, never deleting the old server binding",async()=>{
  const f=fixture(),api=f.init();
  await api.reconcilePush("A");
  f.current.actor="B";
  f.faults.add("unsubscribe");
  assert.equal(await api.reconcilePush("B"),false);
  f.faults.clear();
  assert.ok(await f.init().reconcilePush("B"));
  assert.equal(f.current.owner,"A");
  assert.equal(f.current.sub,null);
});

test("same endpoint with a replacement generation fences earlier forced cleanup",async()=>{
  const f=fixture(),api=f.init();
  await api.reconcilePush("A");
  f.current.generation="b".repeat(64);
  assert.equal(await api.reconcilePush("A",true),false);
  assert.ok(f.current.sub);
  assert.ok(!f.seen.includes("release"));
});

test("unconfirmed ownership cannot become success after memory-only reload",async()=>{
  const f=fixture();
  f.faults.add("storage");
  f.current.pending=true;
  assert.equal(await f.init().reconcilePush("A"),false);
  assert.ok(f.current.sub);
  assert.ok(!f.seen.includes("release"));
  f.current.pending=false;
  assert.equal(await f.init().reconcilePush("A"),true);
  assert.equal(f.current.owner,"A");
});


test("old release responses cannot close or unsubscribe replacement generations",async()=>{
  for(const rotate of [true,false]){
    const f=fixture(),api=f.init();
    const ready=Promise.withResolvers(),gate=Promise.withResolvers();
    f.current.delay=()=>{ready.resolve();return gate.promise};
    const work=api.reconcilePush("A",true);
    await ready.promise;
    if(rotate)f.current.sub={endpoint:"https://example.invalid/new"};
    f.current.owner="B";
    f.current.generation="b".repeat(64);
    gate.resolve();
    assert.equal(await work,false);
    assert.ok(!f.seen.includes("list")&&!f.seen.includes("unsubscribe"));
    assert.equal(f.current.owner,"B");
  }
});

test("installed Supabase auth transport never revokes or removes a replacement session",async()=>{
  const {createClient}=require("@supabase/supabase-js");
  const session=id=>({access_token:id+"-access",refresh_token:id+"-refresh",user:{id},expires_at:4000000000});
  for(const timing of ["sdk-control","initial","during","normal","local"]){
    const entries=new Map([["fixture",JSON.stringify(session("A"))]]);
    const calls=[],ready=Promise.withResolvers(),gate=Promise.withResolvers();
    const {auth}=createClient("https://example.invalid","test",{
      auth:{storageKey:"fixture",storage:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),
        removeItem:k=>entries.delete(k)},autoRefreshToken:false,detectSessionInUrl:false},
      global:{fetch:async(url,opts)=>{
        if(String(url).includes("/user"))return Response.json({id:"A"});
        assert.match(String(url),/\/logout/);
        calls.push([new Headers(opts.headers).get("authorization"),new URL(url).searchParams.get("scope")]);
        if(timing==="during"){ready.resolve();await gate.promise}
        return new Response(null,{status:204});
      }}
    });
    const replace=()=>entries.set("fixture",JSON.stringify(session("B")));
    if(timing==="sdk-control"){
      assert.equal((await auth.getSession()).data.session.user.id,"A");
      replace();
      await auth.signOut();
      assert.deepEqual(calls,[["Bearer B-access","global"]]);
      continue;
    }
    const api=fixture().init();
    if(timing==="initial"){
      const original=auth.getSession.bind(auth);
      auth.getSession=async()=>{const result=await original();ready.resolve();await gate.promise;return result};
    }
    const scope=timing==="local"?"local":"global";
    const run=api.logoutWithPush("A",auth,scope,()=>()=>entries.delete("fixture"));
    if(["initial","during"].includes(timing)){
      await ready.promise;
      replace();gate.resolve();
      assert.equal(await run,"changed");
      assert.deepEqual(JSON.parse(entries.get("fixture")),session("B"));
    }else{
      assert.equal(await run,"signed-out");
      assert.ok(!entries.has("fixture"));
    }
    assert.deepEqual(calls,timing==="initial"?[]:[["Bearer A-access",scope]]);
  }
});

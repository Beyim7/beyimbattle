const {test}=require("node:test");
const assert=require("node:assert/strict");
const {build}=require("esbuild");
const {NextRequest}=require("next/server");
const {createChunks,stringToBase64URL}=require("@supabase/ssr");
const vm=require("node:vm");

test("background push cannot rotate or clear replacement login cookies in middleware or POST",async t=>{
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  const calls=[];
  let active=false;
  const uid=require("node:crypto").randomUUID(),sid=require("node:crypto").randomUUID();
  const exp=Math.floor(Date.now()/1000)+1800;
  const encode=object=>Buffer.from(JSON.stringify(object)).toString("base64url");
  const pinned=[encode({alg:"HS256",typ:"JWT"}),encode({sub:uid,session_id:sid,exp}),encode("fixture")].join(".");
  let verified=false;
  global.fetch=async (url,opts)=>{
    const path=new URL(url).pathname;
    calls.push(path);
    if(path==="/rest/v1/platform_settings")return Response.json({maintenance_mode:false});
    if(active && path==="/auth/v1/user" && new Headers(opts.headers).get("authorization")==="Bearer "+pinned)
      return Response.json({id:uid,is_anonymous:false});
    if(active && path==="/rest/v1/rpc/player_push_manage"){
      const args=JSON.parse(opts.body);
      verified=args.uid===uid && args.sid===sid && args.device.verifiedExp===exp;
      return Response.json(true);
    }
    return Response.json({error:"expired",message:"expired"},{status:401});
  };
  const data={user:{id:"A"},access_token:"expired",refresh_token:"synthetic",expires_at:1};
  const chunks=()=>createChunks("sb-fixture-auth-token","base64-"+stringToBase64URL(JSON.stringify(data)),48);
  const writes=[];
  const result=await build({stdin:{resolveDir:process.cwd(),contents:`
    export {POST} from "./src/app/api/player-push/route";
    export {updateSession} from "./src/lib/supabase/middleware";
  `},bundle:true,platform:"node",format:"cjs",write:false,
    external:["next/headers","next/server","web-push","@supabase/ssr","@supabase/supabase-js","zod"]});
  const mod={};
  vm.runInNewContext(result.outputFiles[0].text,{module:mod,Buffer,Response,URL,AbortController,AbortSignal,
    setTimeout,clearTimeout,console,fetch:global.fetch,process:{env:{
      NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture",SUPABASE_SECRET_KEY:"fixture"}},
    require:name=>name==="next/headers"?{cookies:async()=>({getAll:chunks,set:()=>writes.push(1)})}:require(name)});
  const host="https://beyimbattle.vercel.app";
  const make=(origin=host)=>new NextRequest(host+"/api/player-push",{method:"POST",
    headers:{origin,"content-type":"application/json",
      "x-push-actor":uid,cookie:chunks().map(x=>x.name+"="+x.value).join("; ")},
    body:JSON.stringify({action:active?"status":"verify",endpoint:"https://web.push.apple.com/token"})});
  const middleware=await mod.exports.updateSession(make());
  const response=await mod.exports.POST(make());
  assert.equal(response.status,401);
  assert.deepEqual({refresh:calls.filter(x=>x==="/auth/v1/token").length,
    cookie:middleware.headers.has("set-cookie"),writes:writes.length},{refresh:0,cookie:false,writes:0});
  assert.ok(calls.includes("/rest/v1/platform_settings"));
  assert.ok(calls.includes("/auth/v1/user"));
  active=true;
  data.access_token=pinned;
  const priorCalls=calls.length;
  for(const origin of ["https://preview.invalid","http://beyimbattle.vercel.app","null"]){
    assert.equal((await mod.exports.POST(make(origin))).status,403);
  }
  assert.equal(calls.length,priorCalls,"cross-origin requests must stop before Auth or RPC");
  // Ignore stale cookie metadata. Only the verified token supplies the actor and expiry.
  const valid=await mod.exports.POST(make());
  assert.equal(valid.status,200);
  assert.equal((await valid.json()).enabled,true);
  assert.ok(verified);
  assert.equal(writes.length,0);
  assert.ok(!calls.includes("/auth/v1/token"));
});

import test from "node:test";
import assert from "node:assert/strict";
import {allRows} from "./pages";
import {registrationFilter} from "./my-registrations";
test("queues include older records across smaller API page caps",async()=>{
 const list=Array.from({length:1201},(_,i)=>i);
 assert.deepEqual((await allRows(async start=>({data:list.slice(start,start+60),count:list.length,error:null}))).data,list);
});
test("partial queues fail visibly",async()=>{
 await assert.rejects(allRows(async()=>({data:[],count:99,error:null})));
});
test("personal registration filter includes own teams and no other teams",async()=>{
 const db={from:()=>({select:()=>({eq:async()=>({data:[{team_id:"abc"}]})})})};
 assert.equal(await registrationFilter(db as never,"me"),"user_id.eq.me,team_id.in.(abc)");
});

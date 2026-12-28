// Run with node --test tests/wallet-receipt-browser.cjs and the browser QA dependencies.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const fs = require("node:fs");

test("receipt submission, historical requests, admin review and ledger layout", async t => {
  const bundle = await require("esbuild").build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { WalletManager } from "./src/components/dashboard/wallet-manager";
      import { FinanceAdminClient } from "./src/components/admin/finance-admin-client";
      const root = createRoot(document.querySelector("main"));
      const created_at="2030-08-01T12:00:00Z";
      const paymentConfig={deposits_enabled:true,withdrawals_enabled:true,min_deposit:100,max_deposit:100000,
        min_withdrawal:100,max_withdrawal:100000,easypaisa_title:"Fixture",easypaisa_account:"Sample"};
      const deposits=["Old-123",null].map((transaction_reference,i)=>({id:String(i),transaction_reference,
        created_at,amount:200,status:"pending",payment_method:"easypaisa",receiptSignedUrl:"/receipt",username:"fixture"}));
      const transactions=["Short credit","Payment verified by staff for a very long description ".repeat(4),"X".repeat(180)]
        .map((description,i)=>({id:String(i),created_at,transaction_type:i===1?"withdrawal_release":"withdrawal",
          amount:i===1?12345678:2000,balance_after:3000,status:i===1?"reserved":"completed",description}));
      window.calls=[];
      window.fetch=async (url,args)=>{
        if(url!=="/api/upload" || !args.body.get("file").size) throw Error("Unexpected upload");
        return {ok:true,json:async()=>({path:"fixture/receipt.png"})};
      };
      root.render(<WalletManager balance={1000} reservedBalance={0} paymentConfig={paymentConfig}
        deposits={deposits} withdrawals={[]} transactions={transactions} />);
      window.review=(own=false)=>root.render(<FinanceAdminClient deposits={deposits.map((d,i)=>({...d,isOwn:own && i===0}))} users={[]} transactions={[]} withdrawals={[]}/>);
    ` },
    write:false, bundle:true, jsx:"automatic", define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"fixture",setup(b){
      b.onResolve({filter:/^(next\/navigation|@\/lib\/supabase\/client|\.\/inbox-provider)$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:`
        export const InboxTarget=()=>null;
        export const useRouter=()=>({refresh(){}});
        export const createClient=()=>({rpc:async(name,args)=>{window.calls.push({name,args});return {error:null}}});
      `}));
    }}],
  });
  const css=await require("postcss")([require("tailwindcss")("./tailwind.config.ts")])
    .process(["globals","mobile"].map(f=>fs.readFileSync("src/app/"+f+".css","utf8")).join("\n"),{from:undefined});
  const browser=await chromium.launch({channel:"chrome"});
  t.after(()=>browser.close());
  const p=await browser.newPage();
  p.setDefaultTimeout(5000);
  await p.route("**/*",r=>r.abort());
  await p.setContent('<main class="mx-auto min-w-0 max-w-[944px] px-2"></main>');
  await p.addStyleTag({content:css.css});
  await p.addScriptTag({content:bundle.outputFiles[0].text});
  await p.fill("#dep-amount","200");
  await p.fill("#dep-sender","Sender");
  assert.equal(await p.locator("#dep-tx").count(),0);
  const submit=p.getByRole("button",{name:"Submit Deposit Request"});
  await submit.click();
  assert.ok(await p.locator("#dep-receipt").evaluate(e=>e.validity.valueMissing));
  assert.equal(await p.evaluate(()=>window.calls.length),0);
  await p.setInputFiles("#dep-receipt",{name:"receipt.png",mimeType:"image/png",buffer:Buffer.from("fixture")});
  await submit.click();
  await p.getByText(/Funds will be credited/).waitFor();
  assert.deepEqual(await p.evaluate(()=>window.calls),[{name:"wallet_create_deposit",args:{
    p_amount:200,p_method:"easypaisa",p_sender_reference:"Sender",p_receipt_path:"fixture/receipt.png"}}]);
  await p.getByText(/Old-123/).waitFor();
  for(const width of [1440,1024,768,430,375,320]){
    await p.setViewportSize({width,height:850});
    if(width<768) await p.getByRole("button",{name:"History",exact:true}).click();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"page overflow "+width);
    if(width<768){
      assert.equal(await p.locator(".wallet-ledger-mobile article:visible").count(),3);
      assert.ok(await p.locator(".wallet-ledger-mobile p").evaluateAll(ps=>ps.every(e=>e.scrollWidth<=e.clientWidth)));
    }else{
      const result=await p.locator(".wallet-ledger-desktop table").evaluate(table=>{
        const lines=e=>{const r=document.createRange();r.selectNodeContents(e);return new Set([...r.getClientRects()].map(x=>x.y)).size;};
        const rows=[...table.tBodies[0].rows];
        return rows.every(r=>[0,1,3,4].every(i=>lines(r.cells[i])===1) &&
          lines(r.cells[5].firstElementChild)===1 && r.cells[2].scrollWidth<=r.cells[2].clientWidth) &&
          lines(rows[2].cells[2])>1;
      });
      assert.ok(result,"ledger alignment "+width);
    }
  }
  await p.evaluate(()=>window.review());
  const approve=p.getByRole("button",{name:"Approve & Credit"});
  await approve.first().waitFor();
  assert.equal(await p.getByRole("link",{name:/View Receipt/}).count(),2);
  assert.ok(await approve.first().isDisabled());
  assert.equal(await p.inputValue("#receipt-ref-0"),"");
  assert.equal(await p.getByText(/Old-123/).count(),0);
  assert.ok(await approve.last().isDisabled());
  await p.fill("#receipt-ref-1","Verified-123");
  await approve.last().click();
  await p.getByText("Deposit approved and credited.").waitFor();
  await p.fill("#receipt-ref-0","Old-123");
  await approve.first().click();
  await p.evaluate(()=>window.review(true));
  await p.getByText("You cannot approve your own deposit request. Another authorized administrator must review it.",{exact:true}).waitFor();
  assert.ok(await approve.first().isDisabled());
  assert.equal(await p.locator("#receipt-ref-0").count(),0);
  assert.ok(await approve.last().isEnabled());
  await p.getByRole("button",{name:"Reject",exact:true}).first().click();
  assert.deepEqual(await p.evaluate(()=>window.calls.slice(1)),[
    {name:"admin_approve_deposit_receipt",args:{p_id:"1",p_reference:"Verified-123",p_note:undefined}},
    {name:"admin_approve_deposit_receipt",args:{p_id:"0",p_reference:"Old-123",p_note:undefined}},
    {name:"admin_reject_deposit",args:{p_id:"0",p_note:undefined}},
  ]);
});

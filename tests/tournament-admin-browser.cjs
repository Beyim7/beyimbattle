// Local synthetic React -> PGlite RPC bridge. No external network or production environment.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs')
const {PGlite}=require('@electric-sql/pglite')
const {fixture}=require('./room-fixture.cjs')
;(async()=>{
const bundle=await require('esbuild').build({stdin:{contents:`
import {createRoot} from 'react-dom/client'
import {TournamentsAdminClient} from './src/components/admin/tournaments-admin-client'
import Layout from './src/app/admin/(protected)/layout'
import {MobileDock} from './src/components/layout/mobile-dock'
const root=createRoot(document.getElementById('app'))
window.draw=async()=>root.render(<><MobileDock signedIn admin unread={0}/><div id="main-content">{await Layout({children:<TournamentsAdminClient tournaments={await window.bridge("list")} confirmedByTournament={{}} registrationsByTournament={{}} playersByTournament={{}} walletBalancesByUser={{}} slotRegistrationsByTournament={{}} manualCreditsByTournament={{}}/>})}</div></>)
window.draw()
`,resolveDir:process.cwd(),loader:'tsx'},write:false,bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^(@\/lib\/auth|next\/navigation|next\/link|@\/lib\/supabase\/client)$/},a=>({path:a.path,namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 export const requireAdminContext=async()=>({user:{id:"fixture"},profile:{username:"FixtureAdmin"},highestRole:"admin"})
 export const usePathname=()=>"/admin/tournaments"
 export const useSearchParams=()=>new URLSearchParams()
 export const useLinkStatus=()=>({pending:false})
 export const useRouter=()=>({refresh(){window.draw()}})
 export default 'a'
 export const createClient=()=>({
 channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){},
 auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from:()=>({select(){return this},eq(_,id){this.id=id;return this},order(){return window.bridge("matches",{id:this.id})}}),
 rpc:(name,p)=>name==='admin_inbox_snapshot'?{abortSignal:async()=>({data:{items:[],badges:{},total:0}})}:
 name!=='admin_manage_room'?window.bridge(name,p):({select(){return this},abortSignal(){return this},single(){return window.bridge(name,p)}})})
 `}))
}}]})
const css=await require('postcss')([require('tailwindcss')]).process(fs.readFileSync('src/app/globals.css','utf8')+"\n"+fs.readFileSync("src/app/mobile.css","utf8"),{from:'src/app/globals.css'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true})
try{
for(const width of [375,390,430,768,1280]){
 const db=new PGlite()
 try{
 await db.exec(fixture.baseline)
 await db.exec(fs.readFileSync('tests/tournament-admin-fixture.sql','utf8'))
 await db.exec(fixture.routines)
 const page=await browser.newPage({timezoneId:width===375?'America/New_York':'Asia/Dubai',viewport:{width,height:900}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 const list=async()=> (await db.query('select *,updated_at::text as updated_at from tournaments')).rows
 await page.exposeFunction('bridge',async(name,p)=>{
 if(name==='list')return JSON.parse(JSON.stringify(await list()))
 if(name==='matches')return {data:(await db.query('select * from matches where tournament_id=$1',[p.id])).rows}
 assert.ok(['admin_save_tournament','admin_cancel_tournament','admin_manage_room'].includes(name))
 assert.ok(Object.keys(p).every(k=>/^p_[a-z_]+$/.test(k)))
 const args=Object.keys(p).map((k,i)=>k+'=> $'+(i+1)).join(',')
 const room=name==='admin_manage_room'
 const sql=room?'select * from '+name+'('+args+')':'select '+name+'('+args+') as result'
 try{
 const row=(await db.query(sql,Object.values(p).map(x=>x&&typeof x==='object'?JSON.stringify(x):x))).rows[0]
 return JSON.parse(JSON.stringify({data:room?row:row.result}))
 }catch(e){if(e.code!=='23503')console.log(name,e.code,e.message);return {error:{code:e.code}}}
 })
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<div id="app"></div>'}):r.abort())
 await page.goto('http://127.0.0.1:45198/admin/tournaments')
 await page.addStyleTag({content:css.css})
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 page.setDefaultTimeout(5000)
 const click=name=>page.getByRole('button',{name,exact:true}).first().click()
 const accept=()=>page.once('dialog',d=>d.accept())
 const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 const create=async()=>{
 await click('+ Create Tournament')
 await page.fill('#t-title','Test Cup')
 await page.fill('#t-desc','Synthetic fixture')
 await page.selectOption('#t-status','draft')
 await page.fill('#t-start-date','2035-07-15')
 await page.getByLabel('Tournament Start Time * hour').selectOption('12')
 await page.getByLabel('Tournament Start Time * minute').selectOption('35')
 await page.getByLabel('Tournament Start Time * AM or PM').selectOption('PM')
 await fits()
 await click('Create Tournament')
 await page.getByRole('link',{name:'Test Cup'}).waitFor()
 }
 await create()
 const expected=width===375?'2035-07-15T16:35:00.000Z':'2035-07-15T08:35:00.000Z'
 assert.equal(new Date((await list())[0].tournament_starts_at).toISOString(),expected)
 await click('Edit Tournament')
 await page.fill('#t-title','Discard this')
 accept();await click('Cancel')
 assert.equal((await list())[0].title,'Test Cup')
 await click('Edit Tournament')
 await page.fill('#t-title','Edited Cup')
 await click('Save Changes')
 await page.getByRole('link',{name:'Edited Cup'}).waitFor()
 assert.equal(new Date((await list())[0].tournament_starts_at).toISOString(),expected)
 const noDeletion=async()=>{
   assert.equal(await page.getByText(/delete tournament|confirm deletion/i).count(),0)
   assert.equal(await page.locator('#delete-name').count(),0)
 }
 await noDeletion()
 const id=(await list())[0].id
 await click('Manage Rooms')
 await page.getByText(/No matches yet/).waitFor()
 await click('Manage Rooms')
 await db.query("insert into matches(id,tournament_id,match_number,title,status,scheduled_at,credentials_release_at) select gen_random_uuid(),$1,i,'Match '||i,'scheduled',now()+interval '2 hours',now()+interval '1 hour' from generate_series(1,2) i",[id])
 await click('Manage Rooms')
 await click('Create Room Schedule')
 await page.fill('input[autocomplete=off]','fake')
 await page.fill('input[type=password]','dummy')
 await click('Save Draft')
 await page.locator('strong').filter({hasText:'Draft'}).waitFor()
 assert.equal(await page.getByText('No Room Scheduled',{exact:true}).count(),1)
 await fits()
 if(process.argv.includes("--capture") && width===390){
   await page.locator(".event-tools").scrollIntoViewIfNeeded()
   await page.screenshot({path:"deliverables/mobile-rooms-390.png"})
 }
 await noDeletion()
 page.once('dialog',d=>d.dismiss());await click('Cancel Tournament')
 assert.equal((await list())[0].status,'draft')
 accept();await click('Cancel Tournament')
 await page.getByText(/Tournament cancelled and/).waitFor()
 assert.equal((await list())[0].status,'cancelled')
 await noDeletion()
 assert.equal((await list())[0].id,id)
 assert.deepEqual(errors,[])
 console.log(width,'PASS create/list, edit, discard, no deletion, retained record, empty and multiple rooms, cancel')
 await page.close()
 }finally{await db.close()}
}
}finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1})

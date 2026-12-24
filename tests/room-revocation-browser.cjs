// Optional headless Chrome component test with synthetic RPC and Realtime adapters.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
const bundle=await require('esbuild').build({stdin:{contents:`
import {createRoot} from 'react-dom/client'
import {NotificationsClient} from './src/components/dashboard/notifications-client'
import {RoomEditor} from './src/components/admin/room-management'
import {MatchCredentialsCard} from './src/components/dashboard/match-credentials-card'
import {RoomNotificationLink} from './src/components/dashboard/room-notification-link'
const match={id:'00000000-0000-0000-0000-000000000017',match_number:17,title:'Erangel fixture',map_name:'Erangel',status:'scheduled',scheduled_at:new Date(Date.now()+7200000).toISOString(),credentials_release_at:new Date(Date.now()+3600000).toISOString()}
createRoot(document.getElementById('app')).render(<main className="p-4"><RoomEditor match={match}/><RoomNotificationLink matchId={match.id}/><MatchCredentialsCard match={match} result={null}/><NotificationsClient userId="test" initialItems={[]}/></main>)
`,resolveDir:process.cwd(),loader:'tsx'},write:false,bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^(next\/navigation|next\/link|@\/lib\/supabase\/client)$/},a=>({path:a.path,namespace:'fixture'}))
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
 export const useRouter=()=>({refresh(){window.refreshes=(window.refreshes||0)+1}})
 export default 'a'
 let r={state:'Not configured',version:'1',release_at:new Date(Date.now()+3600000).toISOString(),reminder:false}
 export const createClient=()=>({
 channel(){return {on(_,filter,cb){window.emit=cb;return this},subscribe(){return this}}},
 removeChannel(){window.emit=null},
 rpc:(name,p)=>({abortSignal(){return this},select(){return this},async single(){
 if(name==='get_match_room_credentials'){
 const response={data:{match_id:p.p_match_id,released:r.state==='Published',room_id:r.state==='Published'?r.room_id:null,room_password:r.state==='Published'?r.room_password:null}}
 if(window.delay){window.delay=false;await new Promise(resolve=>window.finish=resolve)}
 return response
 }
 if(p.p_action!=='inspect'){
 if(p.p_action==='schedule')window.schedulePair=[r.release_at,p.p_release]
 if(p.p_action==='reminder')r.reminder=p.p_reminder
 else r.state={draft:'Draft',schedule:'Scheduled',revoke:'Revoked',publish:'Published'}[p.p_action]
 if(p.p_action==='revoke'&&window.realtime)window.emit()
 if(p.p_room_id){r.room_id=p.p_room_id;r.room_password=p.p_password}
 }
 return {data:{...r}}
 }})})
 `}))
}}]})
const css=await require('postcss')([require('tailwindcss')]).process(fs.readFileSync('src/app/globals.css','utf8')+"\n"+fs.readFileSync("src/app/mobile.css","utf8"),{from:'src/app/globals.css'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-background-networking']})
try{
for(const width of [375,390,430,768,1280]){
 const page=await browser.newPage({timezoneId:width===375?'Europe/London':'Asia/Karachi',viewport:{width,height:900}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:'<div id="app"></div>'}):r.abort())
 await page.goto('http://127.0.0.1:45198/dashboard/tournaments')
 await page.addStyleTag({content:css.css})
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>window.lastCopy=value}}))
 await page.addScriptTag({content:bundle.outputFiles[0].text})
 page.setDefaultTimeout(4000)
 const click=name=>page.getByRole('button',{name,exact:true}).click()
 await page.getByText('No room scheduled for this match yet.').waitFor()
 await click('Create Room Schedule')
 await page.locator('input[autocomplete=off]').fill('fixture')
 await page.locator('input[type=password]').fill('example')
 for(const [action,state,mode] of [['Save Draft','Draft','draft'],['Schedule','Scheduled','schedule'],['Reschedule','Scheduled','schedule'],['Publish Now','Published','publish'],['Publish Now','Published','publish']]){
 if(mode!=='draft')await page.getByRole('button',{name:/Edit Room/}).click()
 await page.getByLabel('Publication mode').selectOption(mode)
 if(action==='Publish Now')page.once('dialog',d=>d.accept())
 await click(action)
 if(mode==='schedule')assert.equal(await page.evaluate(()=>window.schedulePair[0]===window.schedulePair[1]),true)
 await page.getByLabel('Publication mode').waitFor({state:'hidden'})
 await page.locator('strong').filter({hasText:state}).first().waitFor()
 }
 await page.getByRole('link').click()
 await page.getByRole('button',{name:'Copy Password'}).waitFor().catch(async e=>{console.log(errors);throw e})
 await click('Copy ID');assert.equal(await page.evaluate(()=>window.lastCopy),'fixture')
 await click('Copy Password');assert.equal(await page.evaluate(()=>window.lastCopy),'example')
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 await page.evaluate(useRealtime=>{window.realtime=useRealtime},width===375)
 if(width===375){
   const visibility=hidden=>page.evaluate(value=>{
     Object.defineProperty(document,'hidden',{configurable:true,value})
     document.dispatchEvent(new Event('visibilitychange'))
   },hidden)
   const before=await page.evaluate(()=>window.refreshes)
   await visibility(true)
   assert.equal(await page.evaluate(()=>window.refreshes),before)
   await page.getByRole('button',{name:'Copy Password'}).waitFor({state:'hidden'})
   await visibility(false)
   assert.ok(await page.evaluate(()=>window.refreshes)>before)
   await page.getByRole('button',{name:'Copy Password'}).waitFor()
   await page.evaluate(()=>{window.delay=true;window.emit()})
   await page.waitForFunction(()=>!!window.finish)
   await page.getByRole('button',{name:'Copy Password'}).waitFor({state:'hidden'})
 }
 const refreshBefore=await page.evaluate(()=>window.refreshes)
 page.once('dialog',d=>d.accept());await click('Revoke Room')
 await page.getByText('Revoked',{exact:true}).waitFor()
 await page.getByText(/Credentials not available yet|Credentials revoked or unavailable/).waitFor({timeout:width===375?1500:13000})
 if(width===375){
   await page.evaluate(async()=>{window.finish();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})
   await page.getByText(/Credentials not available yet|Credentials revoked or unavailable/).waitFor()
 }
 assert.equal(await page.getByRole('button',{name:'Copy Password'}).count(),0)
 if(width===1280)await page.waitForFunction(before=>window.refreshes>=before+2,refreshBefore,{timeout:12000})
 assert.deepEqual(errors,[])
 console.log(width,'PASS draft, schedule, publish, anchor, copy controls, revoke, auto-hide, no overflow')
 await page.close()
}
}finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1})

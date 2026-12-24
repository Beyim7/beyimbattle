// Optional native integration test. Requires PostgreSQL 17 binaries and pg.
// Creates a new loopback-only cluster with a random password. No external DB URL.
const {execFileSync}=require('node:child_process')
const {randomBytes,randomUUID}=require('node:crypto')
const {join}=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const net=require('node:net')
const assert=require('node:assert/strict')
const {Client}=require('pg')
const {fixture,guard}=require('./room-fixture.cjs')
const dir=fs.mkdtempSync(join(os.tmpdir(),'room-workers-'))
const data=join(dir,'data')
const bin=process.env.PG17_BIN || 'C:/Program Files/PostgreSQL/17/bin'
const password=randomBytes(32).toString('hex')
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PG')))
function run(name,args,input){
 return execFileSync(join(bin,name),args,{windowsHide:true,stdio:name==='pg_ctl'?'ignore':'pipe',env,input,encoding:'utf8',timeout:45000})
}
async function main(){
 const server=net.createServer()
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const port=server.address().port
 await new Promise(resolve=>server.close(resolve))
 assert.match(run('postgres',['--version']),/PostgreSQL\) 17\.12\b/)
 const pwfile=join(dir,'initial-password')
 fs.writeFileSync(pwfile,password+'\n',{flag:'wx',mode:0o600})
 try{run('initdb',['-U','postgres','-D',data,'--no-locale','-E','UTF8','-A','scram-sha-256','--pwfile='+pwfile])}
 finally{fs.unlinkSync(pwfile)}
 const ctl=action=>run('pg_ctl',['-D',data,action==='start'?'-W':'-w',action,...(action==='start'?['-l',join(dir,'log'),'-o','-h 127.0.0.1 -p '+port]:['-m','fast'])])
 async function start(){
  ctl('start')
  for(let i=0;i<200;i++){
   await new Promise(resolve=>setTimeout(resolve,100))
   const pid=join(data,'postmaster.pid')
   if(fs.existsSync(pid)&&fs.readFileSync(pid,'utf8').trim().endsWith('ready'))return
  }
  throw Error('Isolated server startup timed out')
 }
 const clients=[]
 async function connect(database="postgres"){
  const c=new Client({host:'127.0.0.1',port,user:'postgres',database,password,ssl:false,statement_timeout:5000})
  await c.connect()
  clients.push(c)
  const {rows:[r]}=await c.query("select current_setting('data_directory') dir,current_setting('server_version') v")
  assert.equal(fs.realpathSync(r.dir),fs.realpathSync(data))
  console.log('Verified isolated PostgreSQL',r.v)
  return c
 }
 async function close(){for(const c of clients.splice(0))await c.end()}
 try{
  await start()
  const setup=await connect()
  await setup.query("create database workers")
  const a=await connect("workers"),b=await connect("workers")
  await a.query(fixture.baseline)
  await a.query(guard)
  await a.query(fixture.routines)
  const tid=randomUUID(),uid=randomUUID(),ids=[randomUUID(),randomUUID(),randomUUID()]
  await a.query("insert into tournaments values ($1,'solo','ongoing','test')",[tid])
  await a.query("insert into tournament_registrations values(gen_random_uuid(),$1,$2,null,1,'confirmed')",[tid,uid])
  for(const id of ids){
   await a.query("insert into matches(id,tournament_id,status,scheduled_at,credentials_release_at) values($1,$2,'scheduled',now()+interval '1 hour',now())",[id,tid])
   await a.query("insert into match_credentials(match_id,room_id,room_password,publication) values($1,'sample','sample','enabled')",[id])
  }
  const dispatch=(db,id)=>db.query('select dispatch_room_events($1)',[id])
  const count=async db=>(await db.query('select count(*)::int n from notifications')).rows[0].n
  await a.query('begin')
  await dispatch(a,ids[0])
  await b.query('begin')
  await dispatch(b,ids[0]) // must skip A's uncommitted event
  assert.equal(await count(b),0)
  await dispatch(b,ids[1])
  assert.equal(await count(b),1)
  await b.query('commit')
  await a.query('commit')
  assert.equal(await count(a),2)
  await close()
  ctl('stop')
  await start()
  const fresh=await connect("workers")
  await dispatch(fresh,null)
  await dispatch(fresh,null)
  assert.equal(await count(fresh),3)
  assert.equal((await fresh.query('select count(distinct room_event)::int n from notifications')).rows[0].n,3)

  await require('./room-install-fixture.cjs')(await connect())
  console.log('PASS: overlapping same/different match workers and restart retry')
 }finally{
  await close()
  if(fs.existsSync(join(data,'postmaster.pid')))ctl('stop')
 }
}
main().catch(e=>{console.error([e.message.slice(0,300),e.where?.slice(0,150),e.position]);process.exitCode=1})

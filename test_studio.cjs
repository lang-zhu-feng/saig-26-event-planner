'use strict'
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url'),crypto=require('node:crypto')
const {chromium}=require('playwright')
const python=process.env.PYTHON_EXE||'python',port=Number(process.env.TEST_PORT||28126)
assert(port>1024&&port!==8626&&port<65536)
const base='http://127.0.0.1:'+port+'/'
const dir=fs.mkdtempSync(path.join(__dirname,'.studio26-')),root=path.join(dir,'clean'),data=path.join(dir,'data')
for(const d of [root,data])fs.mkdirSync(d)
const env={...process.env,SAIG_DATA:data,TMP:dir,TEMP:dir,TMPDIR:dir,PORT:String(port),HOST:'127.0.0.1',PUBLIC_URL:'',SAIG_ACCEPTANCE:'0',SAIG_HEADLESS:'1',PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1'}
delete env.DEEPSEEK_API_KEY
process.env.TMP=process.env.TEMP=process.env.TMPDIR=dir
const batch='09-'+new Date().toISOString().replace(/[^0-9]/g,'')
const save=process.argv.includes('--save')
const report={at:new Date().toISOString(),port,mode:'正式配置 · Docker COPY 清单独立目录 · 临时 SQLite · Edge',checks:[],screens:[]}
const log=x=>{report.checks.push(x);console.log('通过',x)}
const pause=x=>new Promise(r=>setTimeout(r,x))
const errors=[],external=[]
const file=name=>path.join(data,name)
let browser,server,last,owner
async function start(){
 await new Promise((ok,bad)=>{const s=require('node:net').createServer();s.once('error',bad);s.listen(port,'127.0.0.1',()=>s.close(ok))})
 server=cp.spawn(python,['-u','-B','server.py'],{env,cwd:root,windowsHide:true,stdio:['ignore','inherit','inherit']})
 for(let i=0;i<100;i++){
  if(server.exitCode!==null)throw Error('服务未启动')
  try{const h=await (await fetch(base+'health')).json();if(h.edition===9&&fs.existsSync(file('owner.key')))return}catch{}
  await pause(150)
 }
 throw Error('健康检查超时')
}
async function stop(){
 if(!server||server.exitCode!==null||server.signalCode)return
 const done=new Promise(r=>server.once('exit',r));server.kill();await done
}
async function api(op,obj={},token=owner,code=200){
 const r=await fetch(base+'api/'+op,{method:'POST',headers:{'X-Session':token||'','Content-Type':'application/json'},body:JSON.stringify(obj)})
 assert.equal(r.status,code,op+' 状态码 '+r.status)
 return r.json()
}
async function page(){
 const p=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true})
 p.on('pageerror',e=>errors.push(e.name+' '+e.message))
 p.on('dialog',d=>d.accept());p.setDefaultTimeout(13000)
 await p.route('**/*',async r=>{
  const url=new URL(r.request().url())
  if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(base).origin){external.push(url.origin);await r.abort()}
  else await r.continue()
 })
 return p
}
async function screen(p,name,full=true,matrix=true){
 last=p
 await p.waitForSelector('#toast',{state:'hidden',timeout:7000})
 const combos=matrix?[[320,'light'],[320,'dark'],[390,'dark'],[390,'light'],[1440,'dark'],[1440,'light']]:[[390,'dark'],[1440,'light']]
 for(const [width,colorScheme] of combos){
  await p.setViewportSize({width,height:width<600?844:960})
  await p.emulateMedia({colorScheme})
  await p.waitForTimeout(120)
  const state=await p.evaluate(()=>{
   const over=Array.from(document.querySelectorAll('body *')).filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(n=>n.id||n.tagName)
   const doc=document.querySelector('#doc')?.contentDocument
   return {over,delta:document.documentElement.scrollWidth-innerWidth,frame:doc?.documentElement.scrollWidth-doc?.documentElement.clientWidth||0,bg:getComputedStyle(document.body).backgroundColor}
  })
  assert(state.delta<=1&&state.frame<=1,name+' '+width+JSON.stringify(state))
  assert(state.bg===(colorScheme==='dark'?'rgb(13, 28, 38)':'rgb(243, 245, 246)'),name+' '+state.bg)
  if(save&&((width===390&&colorScheme==='dark')||(width===1440&&colorScheme==='light')||(width===320&&colorScheme==='light'&&['01-新建','06-室内点位','10-客户确认'].includes(name)))){
   const out=name+'-'+width+'-'+colorScheme+'.png'
   await p.screenshot({path:path.join(dir,out),fullPage:full})
   report.screens.push(out)
  }
 }
 log(name+' · '+combos.length+' 种视口与配色组合')
}
const upload=(p,id,name,raw)=>p.setInputFiles('#'+id,{name,mimeType:'text/plain',buffer:Buffer.from(raw)})
async function download(p,sel,name){
 const [d]=await Promise.all([p.waitForEvent('download'),p.click(sel)])
 await d.saveAs(file(name));return crypto.createHash('sha256').update(fs.readFileSync(file(name))).digest('hex')
}
async function run(){
 const files=fs.readFileSync(path.join(__dirname,'Dockerfile'),'utf8').split(/\r?\n/).filter(s=>s.startsWith('COPY ')).flatMap(s=>s.split(' ').slice(1,-1))
 const allowed=fs.readFileSync(path.join(__dirname,'.dockerignore'),'utf8').split(/\r?\n/)
 for(const name of files){
  assert(allowed.includes('!'+name))
  const f=path.join(__dirname,name)
  fs.copyFileSync(f,path.join(root,name))
  assert(!/8611|saig-hub|saig-collaboration/.test(fs.readFileSync(f,'utf8')))
 }
 report.files=files
 const script=arg=>JSON.parse(cp.execFileSync(python,['-B','verify_studio.py',arg],{cwd:__dirname,env,encoding:'utf8',windowsHide:true}))
 const geo=script('inputs')
 log('两份独立简报模拟模型异常回退，通过本地规则解析，未发起在线调用')
 await start()
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
 report.browser=browser.version()
 const p=await page();last=p
 await p.goto(base)
 await p.click('#signin');await p.waitForSelector('#error-code')
 await p.fill('#code','invalid');await p.press('#code','Enter');await p.waitForFunction(()=>document.querySelector('#error-code')?.textContent.includes('无效'))
 await p.fill('#code',fs.readFileSync(file('owner.key'),'ascii'));await p.press('#code','Enter');await p.waitForSelector('#send')
 owner=await p.evaluate(()=>token());assert(owner)
 await api('home',{},'',403)
 const home=await api('home')
 assert(!home.covers&&!home.demo&&!home.acceptance&&!home.history.length)
 await api('site',{sample:1},owner,403)
 const missing=await api('site',{},owner,400);assert(Object.keys(missing.fields).length>=10)
 assert(!/演示|演练|样例|模拟|协作|口令|试做/.test(await p.innerText('body')))
 await screen(p,'01-新建')
 await p.setViewportSize({width:320,height:844});await p.emulateMedia({colorScheme:'dark'})
 await p.click('#send');assert.equal(await p.evaluate(()=>document.activeElement.id),'title')
 assert(await p.locator('[aria-invalid=true]').count()>=7)
 await screen(p,'02-逐项纠错')
 await p.fill('#title','周末阅读交流会')
 assert.equal(await p.locator('#error-title').count(),0)
 assert.equal(await p.locator('#error-basis').count(),1)
 await upload(p,'briefFile','活动.txt','阅读交流，背景宽4米，1个签到台，两块导视牌。保留右侧通道。')
 await p.setInputFiles('#photo',path.join(__dirname,'samples','1.jpg'))
 await p.setInputFiles('#plan',file('plan.png'))
 await p.waitForSelector('#photoPreview:visible');await p.waitForSelector('#planPreview:visible')
 await p.fill('#basis','自绘平面，尺寸待复核')
 await p.fill('#credit','自绘底图，Erik Drost · CC BY 2.0 · https://creativecommons.org/licenses/by/2.0/')
 await p.fill('#metres','18');await p.fill('#clearance','1')
 const csv='物料,单位,单价\n主题背景,㎡,90\n签到台,件,280\n展位,件,450\n导视牌,件,130'
 await upload(p,'priceFile','不完整.csv','物料,单位,单价\n主题背景,件,-1')
 await p.waitForSelector('#error-priceFile')
 assert.match(await p.innerText('#error-priceFile'),/单位.*单价.*缺少/)
 await upload(p,'priceFile','当期价格.csv',csv)
 await p.waitForFunction(()=>document.querySelector('#ratewall').value==='90')
 log('登录空值、错误凭据、首次导入多错、CSV 错误后修订与 TXT、JPG、PNG 上传')
 await p.click('#mapToggle')
 await p.context().grantPermissions([])
 await p.click('#geolocate')
 await p.waitForFunction(()=>document.querySelector('#geoStatus').textContent.includes('未获定位授权'))
 await p.context().setOffline(true);await p.click('#geolocate')
 await p.waitForFunction(()=>document.querySelector('#geoStatus').textContent.includes('离线'))
 await p.context().setOffline(false)
 await upload(p,'geoFile','地标.osm','<osm version="0.6"><node id="1" lon="114.3025" lat="30.5446"><tag k="name" v="黄鹤楼"/></node></osm>')
 await p.waitForFunction(()=>document.querySelector('#mapSource').textContent.includes('OpenStreetMap'))
 await p.fill('#address','黄鹤楼');await p.click('#findVenue');await p.locator('#geoHits button').last().click()
 assert.equal(+await p.inputValue('#lon'),114.3025)
 const places={type:'FeatureCollection',features:[{type:'Feature',properties:{name:'黄鹤楼'},geometry:{type:'Point',coordinates:[114.3025,30.5446]}}]}
 await upload(p,'geoFile','地标.geojson',JSON.stringify(places));await p.waitForFunction(()=>!document.querySelector('#mapSource').textContent.includes('OpenStreetMap'))
 await p.click('#outside',{position:{x:150,y:100}})
 assert.notEqual(+await p.inputValue('#lon'),114.3025)
 await p.fill('#lat','100');await p.fill('#lon','181');await p.click('#pin')
 assert.equal(await p.locator('#geoPanel [aria-invalid=true]').count(),2)
 await p.fill('#lat','30.5446');await p.fill('#lon','114.3025');await p.click('#pin')
 await p.press('#outside','ArrowRight');await p.press('#outside','ArrowLeft')
 await p.click('#zoomOut');await p.click('#zoomOut');await p.click('#zoomOut');await p.click('#zoomOut')
 await screen(p,'03-公开场地')
 log('公开地标检索、OSM XML 节点和 GeoJSON、点选、坐标改正、键盘平移、拒绝定位和断网提示')
 await p.route('**/api/site',r=>r.abort(),{times:1})
 await p.click('#send');await p.waitForSelector('#error-send')
 assert.equal(await p.inputValue('#title'),'周末阅读交流会')
 await p.click('#send');await p.waitForFunction(()=>document.querySelector('#map')?.width>800)
 const sid=await p.evaluate(()=>form.site)
 await api('parse',{site:sid,cloud:true,brief:'阅读交流'},owner,400)
 await p.click('#parse');await p.waitForSelector('#arrange')
 await p.fill('#checks','-1');await p.fill('#signs','13');await p.click('#arrange')
 await p.waitForSelector('#error-map')
 assert.equal(await p.locator('[aria-invalid=true]').count(),4)
 await p.fill('#checks','1');await p.fill('#signs','2')
 const pt=async(id,[x,y])=>{
  const c=p.locator('#'+id)
  const b=await c.boundingBox(),size=await c.evaluate(q=>[q.width,q.height])
  await c.click({position:{x:x*b.width/size[0],y:y*b.height/size[1]}})
 }
 for(const key of ['ref','border','door','blocks']){
  await p.click('[data-mode='+key+']')
  for(const a of key==='blocks'?geo.blocks.flat():geo[key])await pt('map',a)
 }
 for(const a of geo.anchors)await pt('image',a)
 await p.click('#precision summary')
 for(const key of ['ref','border','door','blocks','anchors']){
  for(const [i,point] of (key==='blocks'?geo.blocks.flat():geo[key]).entries()){
   for(const [j,axis] of ['X','Y'].entries())await p.fill('#'+key+i+axis,String(point[j]))
  }
 }
 await p.click('#applyPixels')
 assert.match(await p.innerText('#counts'),/18.000 × 10.000 m/)

 await p.waitForFunction(()=>document.querySelector('#saving').textContent==='标注已保存')
 await p.reload();await p.click('[data-resume]');await p.waitForSelector('#arrange')
 assert.match(await p.innerText('#counts'),/18.000 × 10.000 m/)
 assert.equal(await p.inputValue('#title'),'周末阅读交流会')
 await screen(p,'04-标尺与四角')
 await p.setViewportSize({width:390,height:844});await p.emulateMedia({colorScheme:'dark'})
 await p.click('#arrange');await p.waitForSelector('#calc .light')
 await p.click('[data-point="2"]');await p.fill('#x','16')
 await p.waitForSelector('#calc .danger');assert.match(await p.innerText('#calc'),/通道.*外框 X/)
 await screen(p,'05-禁区与范围')
 await p.setViewportSize({width:320,height:830});await p.click('#moveFree');await p.waitForSelector('#calc .light')
 await p.fill('#x','2.52');await p.waitForSelector('#calc .light')
 const cfg=await p.evaluate(()=>form)
 for(const [x,y,re] of [[9,9.2,/入口/],[18,3,/边界/],[7.5,.9,/重叠/]]){
  const copy=structuredClone(cfg);Object.assign(copy.items[2],{x,y})
  const bad=await api('publish',copy,owner,400);assert.match(bad.error,re)
 }
 await p.click('[data-point="0"]');await p.waitForSelector('#livePic:visible')
 await p.waitForFunction(()=>document.querySelector('#saving').innerText.includes('已保存'))
 await p.reload();await p.click('[data-resume]');await p.waitForSelector('#calc .light')
 assert.deepEqual(await p.evaluate(()=>form.venue),cfg.venue)
 await p.waitForSelector('#livePic:visible')
 await screen(p,'06-室内点位')
 await p.click('#show');await p.waitForSelector('#scene')
 await screen(p,'07-同版两图')
 await p.click('#toBill');await p.fill('#ratewall','0');await p.fill('#ratesigns','-2');await p.click('#apply')
 await p.waitForSelector('#error-ratewall');assert(await p.isDisabled('#lock'))
 await p.click('#discard');await p.waitForFunction(()=>document.querySelector('#ratewall').value==='90')
 await p.click('#publish');await p.waitForSelector('#guestOpen')
 const client=await p.evaluate(()=>discussion.access)
 await api('drafts',{},client,403);await api('clientDownload',{vid:1},client,409)
 const q=await page();await q.goto(base+'review#'+client);await q.waitForSelector('#feedback')
 await q.setViewportSize({width:320,height:830});await q.emulateMedia({colorScheme:'dark'});await q.click('#changes');await q.waitForSelector('#error-feedback')
 await q.selectOption('#target','P01');await q.fill('#feedback','请把背景加宽至 5 米');await q.click('#changes')
 await p.waitForSelector('#locate');await p.click('#locate');await p.fill('#w','5')
 await p.waitForSelector('#calc .light');assert.match(await p.innerText('#calc'),/1665.00/)
 await p.click('#show');await p.click('#toBill');await p.fill('#message','背景宽改为 5 米，单项 1125 元。');await p.click('#publish')
 await q.waitForFunction(()=>document.querySelector('#tag').textContent.includes('V002'))
 await q.waitForSelector('#confirm');await q.frameLocator('#doc').locator('#look').waitFor()
 await screen(q,'10-客户确认',false)
 assert.match(await q.frameLocator('#doc').locator('body').innerText(),/黄鹤楼.*30.54460/)
 const hash=await q.evaluate(()=>doc.sha)
 await q.check('#confirm');await q.click('#approve')
 await p.waitForFunction(()=>document.querySelector('#conversation')?.textContent.includes('已确认，待锁版'))
 const modified=await p.evaluate(()=>form);modified.venue.lat=30.55
 await api('lock',{...modified,vid:2,confirmed:true},owner,409)
 await p.check('#ok');await p.click('#lock');await q.waitForSelector('#html')
 await p.waitForSelector('#download:visible')
 await screen(p,'11-锁版交付')
 await stop();await start()
 await p.reload();await p.click('[data-tab=history]');await p.click('[data-get="2"]')
 await q.reload();await q.waitForSelector('#html')
 assert.equal(await download(q,'#html','locked.html'),hash)
 await download(p,'#download','locked.zip')
 const off=await page();await off.context().setOffline(true)
 await off.goto(pathToFileURL(file('locked.html')).href)
 assert.equal(await off.locator('table').count(),3)
 assert(await off.evaluate(()=>[...document.images].length===2&&[...document.images].every(i=>i.naturalWidth>500)))
 for(const width of [320,390,1440])for(const colorScheme of ['light','dark']){
  await off.setViewportSize({width,height:844});await off.emulateMedia({colorScheme})
  assert(await off.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 }
 await p.setViewportSize({width:390,height:844})
 await p.click('#logout');await p.waitForSelector('#code')
 await api('home',{},owner,403)
 await p.fill('#code',fs.readFileSync(file('owner.key'),'ascii'));await p.press('#code','Enter')
 await p.click('[data-tab=history]');await p.waitForSelector('[data-get="2"]')
 log('标注与布局分阶段刷新恢复，18 × 10 米、60 px/m、退出后凭据重新登录与锁版回读')
 report.db=script('inspect')
 log('客户免登录、提交意见、改稿、地点变更拒锁、锁版、重启、离线三表两图和 ZIP 复算、退出会话失效')
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 report.externalRequests=external.length
 if(save){
  const out=path.join(__dirname,'验证',batch),shots=path.join(__dirname,'截图',batch)
  fs.mkdirSync(out,{recursive:true});fs.mkdirSync(shots,{recursive:true})
  for(const n of report.screens)fs.copyFileSync(path.join(dir,n),path.join(shots,n))
  fs.writeFileSync(path.join(out,'正式工程.json'),JSON.stringify(report,null,2))
  console.log(batch)
 }
}
run().catch(async e=>{
 console.error(String(e.stack).slice(0,950),errors)
 if(last&&!last.isClosed())console.error(await last.evaluate(()=>[...document.querySelectorAll('.fieldError,#toast,.danger')].map(e=>e.textContent.slice(0,140))).catch(()=>[]))
 process.exitCode=1
}).finally(async()=>{
 try{if(browser)await browser.close()}finally{await stop()}
 const real=fs.realpathSync(dir)
 if(path.dirname(real)===fs.realpathSync(__dirname)&&path.basename(real).startsWith('.studio26-'))fs.rmSync(real,{recursive:true,force:true,maxRetries:4})
})

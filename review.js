'use strict'
const badge={waiting:'待你核对',changes:'待设计师修改',approved:'待设计师锁版',locked:'已锁版'}
const fmt=n=>'V'+String(n).padStart(3,'0')
const reviewKey='26-review:'+location.port
if(location.hash.length>1){
 sessionStorage.setItem(reviewKey,location.hash.slice(1))
 history.replaceState(null,'',location.pathname)
}
const session=()=>sessionStorage.getItem(reviewKey)||''
async function call(op,data={}){
 let r;try{r=await fetch('/api/client'+op,{method:'POST',headers:{'X-Session':session(),'Content-Type':'application/json'},body:JSON.stringify(data)})
 }catch{throw Error('连接中断，意见已保留，请重试')}
 const res=await r.json()
 if(!r.ok){let e=Error(res.error);e.code=r.status;throw e}
 return res
}
let cur=null,doc=null,busy=false,closed=false
function clearReader(message){
 cur=doc=null
 $('#reader').hidden=true;$('#doc').srcdoc=''
 $('#decision').replaceChildren();$('#thread').replaceChildren()
 $('#notice').textContent=message;$('#tag').textContent='未连接'
}
click('#exit',()=>{closed=true;sessionStorage.removeItem(reviewKey);location.replace('/review')})
click('#jump',()=>$('#answer').scrollIntoView({block:'start'}))
function showDoc(data){
 let frame=$('#doc')
 frame.onload=()=>{
  const body=frame.contentDocument?.body
  if(!body)return
  const resize=()=>frame.style.height=(body.offsetHeight+50)+'px'
  const observer=new ResizeObserver(resize);observer.observe(body)
  body.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{
   e.preventDefault();frame.contentDocument.getElementById(a.hash.slice(1))?.scrollIntoView({block:'start'})
  })
  resize()
 }
 frame.srcdoc=data.html
 $('#digest').textContent='提案校验码　'+data.sha.slice(0,16)
}
async function reply(action){
 const vid=cur.vid
 let data={action,vid,point:take('target'),body:take('feedback'),confirmed:$('#confirm').checked}
 if(action==='changes'&&(!data.body||Array.from(data.body).length>400))requireFields({feedback:'请填写 1–400 字需要修改的内容'})
 if(action==='approved'){
  const images=$('#doc').contentDocument?.images
  if(images?.length!==2||![...images].every(im=>im.complete&&im.naturalWidth>0))throw Error('两图尚未完整载入，请稍后重试或刷新页面')
  const errors={}
  if(data.body)errors.feedback='请先提交修改或清空意见'
  if(!data.confirmed)errors.confirm='请先核对两图、清单和报价'
  requireFields(errors)
 }
 await call('Reply',data)
 say('回复已保存，设计师可在工作台查看')
 await poll()
}
function render(s){
 $('#tag').textContent=fmt(s.vid)+' · '+badge[s.state]
 const last=s.events.filter(e=>e.actor==='owner'&&e.kind==='sent').at(-1)
 $('#notice').innerHTML=`<b>${E(last.body)}</b>${doc.changes.map(x=>'<p>'+E(x)+'</p>').join('')}`
 $('#thread').innerHTML=s.events.slice().reverse().map(e=>`<div class="entry"><small>${fmt(e.vid)} · ${e.actor==='client'?'我'+(e.seen?' · 对方已读':' · 已提交'):'设计师'} · ${E(e.at.slice(5,16).replace('T',' '))}</small><p>${E(e.point)} ${E(e.body)}</p></div>`).join('')
 const head=`<div class="spread"><h2>${fmt(s.vid)} · ${badge[s.state]}</h2><b class="money">¥${s.total}</b></div>`
 let content=''
 if(s.state==='waiting'){
  content=`<label>意见对应点位<select id="target"><option value="">整体方案</option>${Object.entries(doc.points).map(([id,n])=>'<option value="'+E(id)+'">'+id+' '+E(n.name)+'</option>').join('')}</select></label><div id="spec" class="light" hidden></div>
  <label>修改意见<textarea id="feedback" rows="3" maxlength="400" placeholder="如：背景改宽至 5 米，保留右侧通道"></textarea></label>
  <button id="changes" class="ghost">提交修改意见</button>
  <label class="ack"><input type="checkbox" id="confirm">已核对本版两图、规格和报价</label>
  <button id="approve">同意本版，交设计师锁定</button><small>每轮提交一次。尺寸与安全条件仍需现场确认。</small>`
 }else if(s.state==='locked'){
  content='<p>可保存到本机，断网后用浏览器打开提案。</p><button id="html">下载离线提案</button><button id="zip" class="ghost">下载完整包 ZIP</button>'
 }else content='<p>'+(s.state==='changes'?'设计师更新后，本页会自动显示新稿及差异。':'已确认本版。设计师锁版后可下载离线文件。')+'</p>'
 $('#decision').innerHTML=head+content
 if($('#target')){
  $('#target').onchange=()=>{
   const t=doc.points[take('target')],el=$('#spec')
   el.hidden=!t
   if(t)el.textContent=[t.name+' · '+t.mat,'X '+t.x+' / Y '+t.y+' m · '+t.angle+'°',t.w+' × '+t.h+' × '+t.d+' m · '+t.qty+' 件',t.amount+t.unit+' × ¥'+t.price+' = ¥'+t.cost].join('\n')
  }
 }
 click('#changes',()=>reply('changes'));click('#approve',()=>reply('approved'))
 for(const type of ['html','zip'])click('#'+type,async()=>{
  const a=await call('Download',{vid:s.vid,type})
  const bytes=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if(sha!==a.sha||(type==='html'&&sha!==doc.sha))throw Error('校验码不同，请重新载入后下载')
  blobSave(bytes,a.name,type==='html'?'text/html;charset=utf-8':'application/zip')
 })
 $('#reader').hidden=false
}
async function poll(){
 if(busy||closed)return
 if(!window.isSecureContext){closed=true;clearReader('审阅校验需要 HTTPS 或本机回环地址，请向设计师索取安全入口。');return}
 if(!session()){clearReader('审阅已退出。请使用设计师提供的专属入口重新打开。');return}
 busy=true
 try{
  const s=await call('Status')
  if(!cur||cur.vid!==s.vid){
   const next=await call('Doc',{vid:s.vid})
   const bytes=new TextEncoder().encode(next.html)
   const check=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
   if(check!==next.sha)throw Error('文件校验未通过')
   if(closed)return
   doc=next;showDoc(next);scrollTo(0,0)
  }
  if(!cur||cur.state!==s.state||cur.vid!==s.vid)render(s)
  else if(cur.events.some((e,i)=>e.seen!==s.events[i]?.seen))$('#thread').querySelectorAll('.entry small').forEach((b,i)=>{
   const e=s.events.at(-1-i)
   if(e.actor==='client'&&e.seen)b.textContent=b.textContent.replace('已提交','对方已读')
  })
  cur=s
  if(s.unread.length&&!document.hidden)await call('Seen',{vid:s.vid,through:s.unread.at(-1)})
  $('#tag').textContent=fmt(s.vid)+' · '+badge[s.state]
 }catch(e){
  if(e.code===403){closed=true;sessionStorage.removeItem(reviewKey);clearReader(e.message)}
  else $('#tag').textContent='连接中断，正在重试'
 }finally{busy=false}
}
poll();setInterval(poll,1800)


'use strict'
const version=n=>'V'+String(n).padStart(3,'0')
const phase={waiting:'待客户核对',changes:'待修改',approved:'已确认，待锁版',locked:'已锁版'}
let queue=[], discussion=null,baseVid=null,watching=false,posting=false,checkedItems=null,unsaved=false
function resetDesk(){
 discussion=null;baseVid=null;checkedItems=null;unsaved=false;draft=freshDraft()
 $('#conversation').replaceChildren()
}
function banner(){
 const prog=$('#progress')
 const title={setup:site?'标定场地，核对需求':'导入活动资料与底图',layout:'调整点位与规格',preview:'核对现场效果',bill:locked?'下载同版成品':'复算报价，送审或锁版',history:'处理客户反馈与下载'}
 const degree={setup:site?1:0,layout:2,preview:3,bill:4,history:5}
 prog.innerHTML=`<div class="row"><div class="meter">${[1,2,3,4,5].map(i=>'<i class="'+(i<=(locked||view==='history'?5:degree[view])?'done':'')+'"></i>').join('')}</div><small>${title[view]}</small><small id="saving">${E(draft.status)}</small></div><button id="alerts" class="ghost tiny"></button>`
 click('#alerts',()=>go('history'));countMessages()
}
function countMessages(){
 const count=queue.reduce((n,x)=>n+x.unread,0)
 const a=$('#alerts')
 if(a){a.textContent=count?'客户新消息 '+count:'客户审阅 · '+queue.length;a.classList.toggle('flagged',!!count)}
}
async function refreshDesk(force=false){
 if((watching&&!force)||posting||who!=='owner')return
 watching=true
 try{
  const q=(await api('inbox')).list
  const changed=JSON.stringify(q)!==JSON.stringify(queue)
  queue=q;countMessages()
  if(view==='history'&&(changed||force))renderQueue()
  const old=discussion
  if(!old)return
  const info=await api('thread',{client:old.client})
  if(old!==discussion||posting)return
  if(force||JSON.stringify(info)!==JSON.stringify(old)){
   discussion=info
   if(old.state!==info.state||old.vid!==info.vid){
    say(version(info.vid)+' · '+phase[info.state])
    if($('#ok'))$('#ok').checked=false
   }
   drawConversation()
  }
  if(info.unread.length&&!document.hidden&&view!=='history'&&$('#conversation').getBoundingClientRect().bottom>0){
   await api('ownerSeen',{client:info.client,vid:info.vid,through:info.unread.at(-1)})
  }
  $('#alerts')?.removeAttribute('title')
 }catch(e){
  if($('#alerts')){$('#alerts').textContent='重连消息中…';$('#alerts').title=e.message}
  if(force)throw e
 }finally{watching=false}
}
function renderQueue(){
 const el=$('#inbox');if(!el)return
 el.innerHTML='<div class="spread"><h2>客户审阅</h2><small>打开提案继续处理，原版文件保留</small></div>'+(queue.length?queue.map(t=>`<button class="ghost job" data-round="${t.client}"><span>${t.unread?'<span class="flag">未读 '+t.unread+'</span> ':''}${version(t.vid)}　${E(t.slug)}</span><span>¥${t.total}　·　${phase[t.state]}　›</span></button>`).join(''):'<p>报价核对后可生成本机客户入口。无需客户账号。</p>')
 for(const t of queue)click('[data-round="'+t.client+'"]',()=>openVersion(t.vid))
}
async function openVersion(id){
 if(unsaved&&!draft.seq&&!confirm('将替换当前未保存的草稿，继续吗？'))return
 const res=await api('get',{id})
 const info=res.record.client?await api('thread',{client:res.record.client}):null
 resetDesk();undoMarks=[];undoPoint=null;pending=null;site=res.images;form=res.config
 selected=0;locked=!info||res.record.state==='locked'?id:null
 discussion=info;baseVid=info?id:res.latest
 checkedItems=structuredClone(form.items)
 await go('bill')
}
function drawConversation(){
 const expanded=$('#conversation details')?.open
 const t=discussion,el=$('#conversation')
 el.replaceChildren()
 if(!t||view==='history')return
 const last=t.events.at(-1),old=t.vid!==baseVid
 const where=form.items.findIndex(i=>i.id===last.point)
 const url=(home.public||location.origin)+'/review#'+t.access
 el.innerHTML=`<div class="light discussion"><div class="spread"><div><small>客户审阅 ${String(t.client).padStart(2,'0')}　/　${version(t.vid)}　·　¥${t.total}</small><h3>${old?'本轮已更新，请打开新稿':phase[t.state]}</h3></div>
 <div class="row">${old?'<button id="latest">打开新稿</button>':''}${where>=0&&!old?'<button id="locate">调整 '+E(last.point)+'</button>':''}
 ${t.access?'<button class="ghost tiny" id="guestOpen">打开客户页 ↗</button><button class="ghost tiny" id="copyLink">复制审阅入口</button>':'<button id="restoreLink">生成新入口</button>'}</div></div>
 <p class="lastmsg">${last.actor==='client'?'客户回复':'设计师'}　${E(last.point)} ${E(last.body)}</p>
 <details><summary>查看往来与变更 · 管理入口</summary>${t.changes.map(x=>'<p>'+E(x)+'</p>').join('')}${t.events.slice().reverse().map(e=>`<div class="entry"><small>${version(e.vid)}　${e.actor==='owner'?'设计师'+(e.seen?' · 对方已读':' · 待查看'):'客户'}　${E(e.at.slice(5,16).replace('T',' '))}</small>　${E(e.point)} ${E(e.body)}</div>`).join('')}
 <p>请使用部署方指定的访问地址。持入口可查看本提案与往来消息，请勿公开。</p>
 <div class="row">${t.access?'<button id="disableLink" class="tiny ghost">停用入口</button>':''}${t.state==='waiting'?'<button id="withdraw" class="tiny ghost">收回本轮</button>':''}</div></details></div>`
 if(expanded)$('#conversation details').open=true
 click('#latest',()=>openVersion(t.vid))
 click('#locate',async()=>{selected=where;await go('layout');if(innerWidth<700)$('#editor').scrollIntoView({block:'center'})})
 click('#guestOpen',()=>window.open(url,'_blank','noopener,noreferrer'))
 click('#copyLink',async()=>{await navigator.clipboard.writeText(url);say('已复制，请交给指定审阅人')})
 for(const [id,op] of [['disableLink','access'],['restoreLink','access'],['withdraw','withdraw']]){
  click('#'+id,async()=>{
   if(id!=='restoreLink'&&!confirm(id==='withdraw'?'收回后客户无法确认本轮，需再次送审。':'旧入口将永久失效，确定停用？'))return
   await api(op,{client:t.client,vid:t.vid,enable:id==='restoreLink'});await refreshDesk(true)
  })
 }
 gate()
}
function gate(){
 if(!$('#publish'))return
 const t=discussion, active=t&&t.state!=='locked',stale=t&&baseVid!==t.vid
 const dirtyRates=$('#apply').dataset.dirty==='yes'
 $('#publish').disabled=!!(dirtyRates||stale||active&&(t.state==='waiting'||!t.access))
 $('#lock').disabled=!!(locked||dirtyRates||stale||active&&t.state!=='approved')
 $('#publish').textContent=active?'提交修订稿':'生成客户审阅入口'
 $('#lock').textContent=locked?version(locked)+' 已锁定':active?'锁定客户确认稿':'直接锁版'
 $('#sendHint').textContent=dirtyRates?'先更新报价，或放弃修改。':stale?'请打开最新稿再继续。':active?({waiting:'等待客户回复。如需先调整，可在往来记录中收回本轮。',approved:'可锁定确认稿。任何改动都需要重新送审。',changes:'请说明修改内容，再提交修订稿。客户沿用原入口核对。'})[t.state]:'可先请客户核对，或直接锁版交付离线文件。'
 $('#reviewBox').hidden=!!locked
}
async function commit(op){
 if(posting)return
 if(importIssue)requireFields({priceFile:'请完成价格表导入或放弃导入'})
 if(op==='lock'&&!$('#ok').checked)requireFields({ok:'请先勾选核对确认'})
 if(op==='publish'&&['changes','approved'].includes(discussion?.state)&&!take('message'))requireFields({message:'请填写修改说明'})

 posting=true
 const nodes=[$('header'),$('.shell')]
 nodes.forEach(n=>n.inert=true)
 say('正在生成并校验同版文件…')
 try{
  await flushDraft()
  const out=await api(op,{...form,vid:baseVid,draftKey:draft.id,draftSeq:draft.seq,message:take('message'),confirmed:$('#ok').checked})
  unsaved=false
  await openVersion(out.id)
  say(version(out.id)+(op==='lock'?' 已锁定，可下载成品':' 已送审，请打开客户页'))
  if(op==='lock')$('#handoff').scrollIntoView({block:'nearest'})
 }finally{nodes.forEach(n=>n.inert=false);posting=false;refreshDesk()}
}
function reviewControls(){
 $('#apply').insertAdjacentHTML('afterend','<button class="ghost" id="discard" hidden>放弃报价修改</button>')
 $('#lock').parentElement.insertAdjacentHTML('beforebegin','<div id="reviewBox" class="light stack"><div><h3>客户审阅</h3><p id="sendHint"></p></div><div class="bar">'+field('message','送审说明 · 仅本机客户可见','','text','maxlength="400" placeholder="如：P01 加宽 1 米，整单增加 200 元"')+'<button id="publish">生成客户审阅入口</button></div></div>')
 click('#discard',()=>{delete $('#apply').dataset.dirty;return go('bill')})
 click('#publish',()=>commit('publish'));click('#lock',()=>commit('lock'))
 gate()
}
let timer,picTimer
function recalc(){
 clearTimeout(timer);clearTimeout(picTimer)
 const el=$('#calc');if(!el)return
 const status=$('#renderState'),img=$('#livePic')
 img.hidden=true;status.textContent='正在校验…'
 el.textContent='正在复核尺寸和单价…'
 const state=JSON.stringify(form),still=()=>el.isConnected&&state===JSON.stringify(form)&&!drag
 timer=setTimeout(async()=>{
 try{
  const c=await api('check',form);if(!still())return
  all('#editor [aria-invalid=true]').forEach(clearField)
  const x=c.lines[selected],t=form.items[selected]
  checkedItems=structuredClone(form.items);queueDraft()
  el.innerHTML='<div class="light"><div class="spread"><b>'+x.id+' · '+x.name+'</b><span>合计 ¥'+c.total+'</span></div><div>'+x.amount+x.unit+' × ¥'+x.price+' = ¥'+x.cost+'</div><small>'+x.dims+' mm　·　'+(x.unit==='件'?'按件计费':'宽 × 高 × 件数')+'<br>X '+t.x+' / Y '+t.y+' m　·　'+t.angle+'°　·　移位不加价</small></div>'
  status.textContent='正在按当前规格更新…'
  picTimer=setTimeout(async()=>{
    if(!still())return
    try{const a=await api('preview',form);if(!still())return
    img.src=a.pic;img.hidden=false;status.textContent='同版 '+c.lines.length+' 点 · ¥'+c.total}
    catch(err){if(still())status.textContent='预览失败，请重新生成示意'}
  },420)
 }catch(e){
  if(!still())return
  status.textContent='校验未通过，暂停预览'
  highlight(e.fields||{},false)
  const match=e.message.match(/^P[0-9]+/),i=form.items.findIndex(x=>x.id===match?.[0])
  el.innerHTML='<div class="issue"><p class="danger">'+E(e.message)+'</p>'+(i>=0&&i!==selected?'<button id="fixIt" class="tiny ghost">定位 '+form.items[i].id+'</button>':'')+'<button id="retry" class="tiny ghost">重新校验</button></div>'
  click('#fixIt',()=>{selected=i;layout()});click('#retry',recalc)
 }},120)
}

function freshDraft(){return {id:uid(),seq:0,status:'',pending:null,last:'',chain:Promise.resolve()}}
let draft=freshDraft()
function saveStatus(d,note){
 d.status=note
 if(draft===d&&$('#saving'))$('#saving').textContent=note
}
function queueDraft(stage='layout'){
 if(!unsaved||locked||(!form.items.length&&stage!=='setup'))return
 const d=draft,cfg=JSON.stringify(form)
 if(cfg===d.last&&!d.pending&&d.status!=='保存中…')return saveStatus(d,stage==='setup'?'标注已保存':'有效布局已保存')
 d.pending={cfg,vid:baseVid,stage}
 clearTimeout(d.timer);saveStatus(d,'保存中…')
 d.timer=setTimeout(()=>flushDraft(d),280)
}
function flushDraft(d=draft){
 clearTimeout(d.timer)
 const job=d.pending
 d.pending=null
 if(job)d.chain=d.chain.then(async()=>{
  try{
   if(job.cfg!==d.last){
    const out=await api('saveDraft',{stage:job.stage,config:JSON.parse(job.cfg),id:d.id,seq:d.seq,vid:job.vid})
    d.seq=out.seq;d.last=job.cfg
   }
   if(!d.pending)saveStatus(d,job.stage==='setup'?'标注已保存':'有效布局已保存')
  }catch(e){
   saveStatus(d,'未保存 · 校验后重试')
   if(d===draft)say(e.message,true)
   if(!d.pending)d.pending=job
  }
 })
 return d.chain
}
async function showDrafts(){
 const place=$('#inbox')||$('#setup')
 if(!place)return
 const list=(await api('drafts')).list
 if(!place.isConnected||!list.length)return
 const box=document.createElement('section')
 box.className='box spaced stack'
 box.innerHTML='<div class="spread"><h2>继续上次设计</h2><small>从场地标注或有效布局继续</small></div><div class="drafts stack">'+list.map(d=>'<button class="ghost job" data-resume="'+d.id+'"><span>'+E(d.title)+'　·　'+(d.total?'¥'+d.total:'场地标注')+'</span><span>'+E(d.at.slice(5,16).replace('T',' '))+'　继续编辑 ›</span></button>').join('')+'</div>'
 place.before(box)
 for(const d of list)click('[data-resume="'+d.id+'"]',async()=>{
  const r=await api('resume',{id:d.id})
  if(r.latest!==r.vid&&r.latest!=null){
   if(confirm('已有更新的客户稿，请打开最新版本核对。'))return openVersion(r.latest)
   return
  }
  const thread=r.client?await api('thread',{client:r.client}):null
  resetDesk();undoMarks=[];undoPoint=null;pending=null;locked=null;selected=0
  site=r.images;form=r.config;if(!form.items.length)site.draftId=d.id;checkedItems=structuredClone(form.items)
  discussion=thread;baseVid=r.vid;unsaved=true
  Object.assign(draft,{id:d.id,seq:r.seq,last:JSON.stringify(form),status:'已恢复草稿'})
  view='history';await go(form.items.length?'layout':'setup')
 })
}

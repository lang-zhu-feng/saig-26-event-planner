'use strict'
let undoMarks=[],undoPoint=null,home,site,form,view='setup',tool='ref',pending=null,selected=0,drag=null,locked=null,backup=null
const main=$('#main')
function dirty(){locked=null;unsaved=true;if($('#saving'))$('#saving').textContent='待校验'
 if(view==='setup'&&site?.draftId&&!form.items.length&&!form.next&&!pending&&$('#ratio'))queueDraft('setup')
 $('#status').textContent='可编辑草稿'}
const val=(id)=>take(id)===''?null:Number(take(id))
const nf=(id,l,x)=>field(id,l,x??'','number','min="0" step="any"')
function opts(obj,id){return Object.entries(obj).map(([k,v])=>'<option value="'+E(k)+'" '+(k==id?'selected':'')+'>'+E(v)+'</option>').join('')}
function select(id,l,obj,x){return '<label>'+l+'<select id="'+id+'">'+opts(obj,x)+'</select></label>'}
function blank(){return {title:'',brief:'',note:'从入口进入，先签到后入场。按点位图保留出入口和通道，搭建前核实净空及用电。',items:[],basis:'模拟尺寸，未经现场测量',theme:'海蓝',rates:Object.fromEntries(Object.entries(home.cat).map(([k,v])=>[k,v[6]]))}}
async function init(){
 if(who!=='owner')return login()
 home=await api('home');form=blank();view='start';await go('setup');refreshDesk();setInterval(()=>refreshDesk(),2000)
}
function nav(){
 tabs({setup:'场地校准',layout:'点位设计',preview:'效果示意',bill:'清单报价',history:'审阅版本'},view,go)
 banner();drawConversation()
 $('#status').textContent=locked?'V'+String(locked).padStart(3,'0'):'可编辑草稿'
}
async function go(next){
 if(next===view&&next==='setup')return
 if(pending&&view==='setup'&&next!=='setup')throw Error('请标完禁摆区的另一个角或取消该角')
 if(next==='history')await flushDraft()
 if(view==='bill'&&($('#apply')?.dataset.dirty==='yes'||importIssue)&& !confirm('尚有未应用的报价编辑。放弃修改并离开吗？'))return
 if(!site&&!['setup','history'].includes(next))throw Error('请先导入活动资料，标定场地')
 if(next==='layout'&&!form.items.length&&!form.next)throw Error('先在场地校准页提取需求并生成点位')
 if(!site&&view==='setup'&&next==='history'&&$('#send')&&['title','brief','basis','credit','address','photo','plan'].some(k=>$('#'+k)?.value)&&!confirm('当前尚未导入，离开会清空填写内容。继续吗？'))return
 if(view==='setup'&&site&&$('#ratio')&&['preview','bill','layout'].includes(next))setupChecks()
 if(['preview','bill','layout'].includes(next)&&form.items.length&&form.plannedBrief!==form.brief)throw Error('简报已变更，请重新提取需求并生成点位')
 if(['preview','bill'].includes(next)&&!form.items.length)throw Error('请先生成点位')
 if(view==='setup'&&site&&form.items.length&&['layout','bill','preview'].includes(next)){
  await api('calibrate',{site:form.site,geo:form.geo,venue:form.venue})
 }
 if(next==='bill'){const state=JSON.stringify(form),c=await api('check',form);if(state!==JSON.stringify(form))throw Error('输入已更新，请重新核对');view=next;bill(c);queueDraft()}
 else if(next==='preview'){
   say('正在生成同版点位图与透视示意…');const state=JSON.stringify(form);let a=await api('preview',form);if(state!==JSON.stringify(form))throw Error('输入已更新，请重新预览');$('#toast').hidden=true
   view=next
   main.innerHTML='<section class="box stack"><div class="spread"><div><small>客户看样　 /　 AI 辅助合成 · 竖向比例为估算</small><h1>'+E(form.title)+' · 布置示意</h1></div><button id="toBill">查看清单与报价 →</button></div><div class="cols"><div class="stack"><img id="scene" alt="布置示意" src="'+a.pic+'"><small class="break">'+E(site.credit)+'</small></div><div class="stack"><div class="row"><button class="ghost" id="before">查看空场</button><button id="after">看布置示意</button></div><div class="light"><h2>动线建议</h2>'+(a.concept||[]).map(x=>'<p>'+E(x)+'</p>').join('')+'</div><div class="spread"><h3>物料合计 ¥'+a.summary.total+'</h3><button class="ghost" id="backEdit">调整位置</button></div>'+a.summary.lines.map((x,i)=>'<button class="pointRow ghost" data-jump="'+i+'">'+x.id+' '+x.name+'<b>¥'+x.cost+'　›</b></button>').join('')+'</div></div><h2>布置点位图</h2><img alt="场地平面与点位" src="'+a.plan+'"></section>'
   click('#before',()=>{$('#scene').src=site.photo;$('#scene').alt='空场原照片'})
   click('#after',()=>{$('#scene').src=a.pic;$('#scene').alt='布置示意'})
   all('[data-jump]').forEach(b=>b.onclick=()=>{selected=+b.dataset.jump;return go('layout')})
   click('#backEdit',()=>go('layout'));click('#toBill',()=>go('bill'))
 }else if(next==='history'){
   home=await api('home');view=next;queue=(await api('inbox')).list
   main.innerHTML='<section id="inbox" class="box stack"></section><section class="box stack spaced"><h1>已锁版本</h1><p>打开存档会替换当前草稿。编辑后可以另存版本，旧版报价保留。</p>'+ (home.history.length?table(['版本','主题','合计','锁版时间',''],home.history.map(v=>['V'+String(v.id).padStart(3,'0'),E(v.slug),'¥'+v.total,E(v.stamp.slice(0,19).replace('T',' ')),'<button class="ghost" data-get="'+v.id+'">查看</button> <button data-out="'+v.id+'">下载四类成品</button>'])):'<p>核对报价后可锁定版本。</p>')+'</section>'
   renderQueue();showDrafts()
   for(const b of all('[data-get]'))click('[data-get="'+b.dataset.get+'"]',()=>openVersion(+b.dataset.get))
   for(const b of all('[data-out]'))click('[data-out="'+b.dataset.out+'"]',()=>download(+b.dataset.out))
 }else if(next==='layout'){view=next;layout()}
 else{view=next;setup()}
 nav();scrollTo(0,0)
}
async function loadSite(data){
 if(site&&!confirm('将替换当前草稿，已锁版本保留。继续吗？'))return
 await flushDraft();const a=await api('site',data)
 resetDesk();undoMarks=[];undoPoint=null;site=a;form=blank();form.site=a.site;form.geo=a.geo;selected=0;pending=null;dirty()
 tool='ref'
 if(a.draftId)Object.assign(draft,{id:a.draftId,seq:1,status:'资料已保存'})
 if(a.sample){form.brief=home.demo[a.sample-1];form.theme=a.sample===1?'海蓝':'陶红';form.title=form.brief.split('，')[0]}
 else Object.assign(form,{title:data.title,brief:data.brief,basis:data.basis,rates:data.rates,venue:data.venue})
 setup();banner();scrollTo(0,0)
}
async function read(id){
 const f=$('#'+id).files[0];if(!f||f.size>5500000)throw Error('每张图片最大 5.5 MB，需选齐两张')
 return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('读取失败'));r.readAsDataURL(f)})
}
function setup(){
 if(view!=='setup')return
 if(!site&&!home.acceptance)return projectStart()
 main.innerHTML='<section class="hero spread"><div><small>01　 /　空间与需求</small><h1>空间校准</h1><p></p></div><div class="row"><button id="u">新建方案</button></div></section><div id="setup"></div>'
 if(home.acceptance){
  if(!site){
   $('#setup').innerHTML='<div class="pair spaced">'+home.covers.map((im,i)=>'<section class="box stack"><img class="venue" alt="场馆资料" src="'+im+'"><h2>'+(i?'市集折角厅':'读书会长厅')+'</h2><p>'+E(home.demo[i])+'</p><button id="s'+(i+1)+'">载入自绘平面</button><small class="break">'+E(home.sources[i])+'</small></section>').join('')+'</div>'
   $('.hero p').textContent='独立验收库 · 仅内置非敏感简报可选用 DeepSeek'
   showDrafts()
  }else $('#u').before(Object.assign(document.createElement('button'),{id:'s1',textContent:'长厅'}),Object.assign(document.createElement('button'),{id:'s2',textContent:'折角厅'}))
  click('#s1',()=>loadSite({sample:1}));click('#s2',()=>loadSite({sample:2}))
  click('#u',()=>{site=null;resetDesk();form=blank();projectStart();banner()})
  if(!site)return
 }
 let g=form.geo
 if(!home.acceptance){
  click('#u',async()=>{
   if(!confirm('开始新项目？请先确认当前有效布局已保存，未完成的标注不会保留。'))return
   await flushDraft();resetDesk();site=null;form=blank();pending=null;view='start';await go('setup')
  })
 }
 $('.hero h1').textContent=site.sample?['读书会长厅','市集折角厅'][site.sample-1]:form.title
 $('.hero p').textContent='客户核对简报和配色，设计师核实两张图的标注。更换场地将替换草稿。'
 const record=()=>{undoMarks.push({geo:structuredClone(g),pending:structuredClone(pending)});if(undoMarks.length>30)undoMarks.shift()}
 $('#setup').innerHTML='<div class="pair spaced"><section class="box stack"><div class="spread"><h2>平面标注</h2><button id="clear" class="tiny ghost">清除所选标注</button></div><div class="row" id="modes"></div><canvas id="map"></canvas><div class="bar">'+nf('metres','标尺长度 / 米',g.m)+field('basis','尺寸依据',form.basis)+'</div><small id="counts"></small></section><section class="box stack"><div class="spread"><h2>视角校准</h2><button id="reset" class="tiny ghost">重选照片四点</button></div><p class="fine">依次点地面对应外框的左上、右上、右下、左下。</p><canvas id="image"></canvas><div class="bar">'+nf('ratio','竖向比例 · 估算',g.ratio)+'<small class="grow break">'+E(site.credit.split('\n')[0])+'</small></div></section></div><section class="box stack spaced"><label>活动简报 · 输入需求或在原有需求后补充<textarea rows="2" id="brief">'+E(form.brief)+'</textarea></label><div class="spread"><div><label class="row"><input style="width:auto" type="checkbox" id="cloud" '+(site.sample&&form.brief===home.demo[site.sample-1]?'':'disabled')+'>用 DeepSeek 提取内置模拟需求</label><small>上传的照片、平面和自填文字不会发出。模型异常时明确回退。</small></div><button id="parse">提取需求并核对 →</button></div><div id="review"></div></section>'
 $('#setup').insertAdjacentHTML('afterbegin','<div class="light spread guide"><div><b>'+(site.sample?'样例已载入，先检查标注':'请先在两张图上完成标注')+'</b><p>'+(site.sample?'已预填模拟尺寸与简报。可调整标尺和禁摆区，再核对需求。':'标尺画两点并填写米数，沿场地外框顺序标点，再选入口、禁摆区和照片四角。')+'</p></div><div class="row"><button class="ghost" id="undoMark">撤销标注</button><button id="toBrief">去核对需求 ↓</button></div></div>')
 click('#toBrief',()=>{$('#brief').focus({preventScroll:true});$('#brief').scrollIntoView({block:'center'})})
 click('#undoMark',()=>{const last=undoMarks.pop();if(!last)return say('还没有可撤销的标注');const {ref,anchors,border,door,blocks}=last.geo;Object.assign(g,{ref,anchors,border,door,blocks});pending=last.pending;dirty();paint();say('已撤销上一次标注')})
 const modes=()=>{$('#modes').innerHTML=Object.entries({ref:'标尺两点',border:'边界顶点',blocks:'禁摆区对角',door:'入口'}).map(([k,v])=>'<button class="tiny '+(k===tool?'':'ghost')+'" data-mode="'+k+'">'+v+'</button>').join('');all('[data-mode]').forEach(b=>b.onclick=()=>{if(pending){pending=null;say('上个区域未完成，已取消首个角')}tool=b.dataset.mode;modes();paint()})}
 modes()
 $('#metres').oninput=()=>{g.m=val('metres');dirty();paint()};$('#ratio').oninput=()=>{g.ratio=val('ratio');dirty()};$('#basis').oninput=()=>{form.basis=take('basis');dirty()}
 click('#clear',()=>{record();pending=null;g[tool]=[];paint();dirty()});click('#reset',()=>{record();g.anchors=[];paint();dirty()})
 $('#image').onclick=e=>{if(g.anchors.length>=4)return say('如需修改请先重选照片四点');record();g.anchors.push(coords(e));paint();dirty()}
 $('#map').onclick=e=>{record();const p=coords(e);if(tool==='ref'&&g.ref.length>=2)g.ref=[]
 if(tool==='blocks'){if(pending){g.blocks.push([pending,p]);pending=null}else pending=p}else g[tool].push(p)
 paint();dirty()}
 setupTools();enablePrecision(record)
 $('#brief').oninput=()=>{form.brief=take('brief');if($('#cloud')){$('#cloud').checked=false;$('#cloud').disabled=!(site.sample&&form.brief===home.demo[site.sample-1])}$('#review').innerHTML='';form.analysis=null;dirty()}
 click('#parse',async()=>{const errors={};required(errors,'brief','活动简报',600);requireFields(errors);let b=$('#parse'),current=form,req=form.brief;b.textContent='正在提取…';try{let parsed=await api('parse',{site:form.site,brief:req,cloud:!!$('#cloud')?.checked});if(form!==current||req!==form.brief||!b.isConnected)throw Error('输入已更新，请重新解析');if(!site.sample)parsed.detail.purpose=form.title;form.analysis=parsed;if(!form.items.length&&site.draftId)queueDraft('setup');review();$('#review').scrollIntoView({block:'nearest'})}finally{b.textContent='提取需求并核对 →'}})
 paint();if(form.analysis)review()
}
function review(){
 const a=form.analysis,m=a.meta,v=a.values
 $('#review').innerHTML='<hr><div class="light">'+E(m.provider)+'　'+E(m.model||'')+'　'+E(m.warning||'')+'　'+E((a.detail.constraints||[]).toString())+'<p>请确认各项，未提及的留空。'+E((a.detail.unknowns||[]).toString())+'</p></div><div class="bar spaced">'+field('title','活动主题',a.detail.purpose)+nf('width','背景宽 / 米',v.width)+nf('checks','签到台 / 个',v.checks)+nf('stalls','展位 / 个',v.stalls)+nf('signs','导视牌 / 个',v.signs)+'<button id="arrange">生成点位</button></div>'
 $('#review').insertAdjacentHTML('beforeend','<div class="bar spaced">'+select('palette','视觉方向',{'海蓝':'海蓝与暖金','陶红':'陶红与米白'},form.theme)+'<div id="paletteDemo"></div></div>')
 const palette=()=>{$('#paletteDemo').className=take('palette')==='海蓝'?'cool':'warm';$('#paletteDemo').textContent=take('title')+'　 /　 主视觉'}
 palette()
 $('#palette').onchange=()=>{form.theme=take('palette');dirty();palette()}
 $('#title').addEventListener('input',palette)
 for(const key of ['title','width','checks','stalls','signs'])$('#'+key).oninput=()=>{if(key==='title'){a.detail.purpose=take(key);form.title=take(key)}else{v[key]=val(key);if(form.items.length)form.plannedBrief=null}dirty()}
 click('#arrange',async()=>{
 setupChecks()
 if(form.items.length&&!confirm('重新生成将替换当前点位，继续吗？'))return
 let values=Object.fromEntries(['width','checks','stalls','signs'].map(k=>[k,val(k)]))
 const current=form,req=form.brief,signature=JSON.stringify(form)
 const q=await api('layout',{site:form.site,geo:form.geo,values,venue:form.venue})
 if(current!==form||form.brief!==req||!$('#arrange')||JSON.stringify(form)!==signature)throw Error('输入已变更，请重新生成')
 undoPoint=null;checkedItems=structuredClone(q.items);form.plannedBrief=req;form.title=take('title');form.requested=values;form.items=q.items;form.note=(q.items.some(i=>i.k==='checks')?'入场先签到。':'从标定入口进入。')+(q.items.some(i=>i.k==='stalls')?'展位按编号排布，预留参观和排队空间。':'')+'保留出入口和通道，搭建前核实净空及用电。';form.next=q.items.length+1;selected=0;dirty();await go('layout')
 })
}
function coords(e){clearField(e.target);if(e.point)return e.point;let c=e.target,r=c.getBoundingClientRect();return [Math.round((e.clientX-r.left)*c.width/r.width),Math.round((e.clientY-r.top)*c.height/r.height)]}
function scale(){let [a,b]=form.geo.ref;return a&&b&&form.geo.m?Math.hypot(a[0]-b[0],a[1]-b[1])/form.geo.m:0}
const origin=()=>[0,1].map(i=>Math.min(...form.geo.border.map(p=>p[i])))
function paint(){
 const g=form.geo
 if($('#counts')){
 const s=scale()
 const dims=s&&g.border.length>=3?[0,1].map(i=>((Math.max(...g.border.map(p=>p[i]))-origin()[i])/s).toFixed(3)).join(' × ')+' m　·　':''
 $('#counts').textContent=dims+'比例 '+scale().toFixed(2)+' px/m　·　边界 '+g.border.length+' 点　·　入口 '+g.door.length+'　·　禁摆 '+g.blocks.length+'　·　照片 '+g.anchors.length+'/4'
 if($('#precision')?.open&&(!$('#precision').contains(document.activeElement)||document.activeElement?.id==='applyPixels'))$('#precision').refresh()
 }
 for(const [id,src] of [['map',site.plan],['image',site.photo]]){
 const c=$('#'+id);if(!c)continue
 function draw(){
 const im=c.im;c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0)
 function path(arr,col,close=false,nums=false){ctx.strokeStyle=col;ctx.lineWidth=5;ctx.beginPath();arr.forEach(p=>ctx.lineTo(...p));if(close)ctx.closePath();ctx.stroke();arr.forEach(([x,y],j)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,nums?20:9,0,7);ctx.fill();if(nums){ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 24px Arial';ctx.fillText(j+1,x,y+8)}})}
 if(id==='image'){path(g.anchors,'#ff743f',g.anchors.length===4,true);crosshair(c,ctx);return}
 path(g.border,'#2554a5',true);path(g.ref,'#ea8832')
 for(let p of g.door){
  const half=scale()*(g.clearance??.7)
  ctx.fillStyle='#13897536';ctx.fillRect(p[0]-half,p[1]-half,2*half,2*half)
  ctx.strokeStyle='#17856e';ctx.lineWidth=2;ctx.strokeRect(p[0]-half,p[1]-half,2*half,2*half)
  path([p],'#018775')
 }
 crosshair(c,ctx)
 ctx.fillStyle='#ce413941';for(let [[x,y],[u,v]] of g.blocks)ctx.fillRect(x,y,u-x,v-y)
 if(pending)path([pending],'#af2200')
 if(view!=='layout')return
 pointHints(form.items[selected]);let [x0,y0]=origin(),s=scale()
 form.items.forEach((t,i)=>{let x=x0+t.x*s,y=y0+t.y*s,w=(t.angle%180?t.d:t.w)*s,h=(t.angle%180?t.w:t.d)*s
 ctx.fillStyle=home.cat[t.k][7];ctx.fillRect(x,y,w,h);ctx.lineWidth=4;ctx.strokeStyle=i===selected?'#ff9824':'white';ctx.strokeRect(x-2,y-2,w+4,h+4)
 ctx.font='bold 18px Arial';ctx.textAlign='center';ctx.fillStyle='#fff';ctx.fillText(t.id,x+w/2,y+h/2+6,Math.max(2,w-3))})
 }
 if(!c.im){c.im=new Image();c.im.onload=draw;c.im.src=src}else if(c.im.complete)draw()
 }
}
function layout(){
 drag=null;let t=form.items[selected]
 if(!t){selected=0;t=form.items[0]}
 main.innerHTML='<div class="cols"><section class="box stack"><div class="spread"><h2>'+E(form.title)+'　/　'+form.items.length+' 个点位</h2><span class="pill">'+scale().toFixed(2)+' px/m</span></div><canvas id="map"></canvas><small>拖动色块可移位。坐标从外框左上向右、下计算，单位为米。红区禁摆，橙边为当前点位。</small><div class="bar">'+select('addKind','另加物料',Object.fromEntries(Object.entries(home.cat).map(([k,v])=>[k,v[0]])),'checks')+'<button id="add" class="ghost">＋ 新点位</button></div><div id="live" class="stack"><div class="spread"><h3>现场示意</h3><small id="renderState">等待校验</small></div><img id="livePic" alt="当前点位布置示意 · AI 辅助生成" hidden></div></section><section class="box stack"><div class="spread"><h2>规格与位置</h2><div class="row"><button class="tiny ghost" id="undoPoint">撤销删除</button><button class="tiny ghost" id="delete">移除此点</button></div></div><div id="editor"></div><div id="calc" aria-live="polite"></div><button id="show">核对并生成示意 →</button></section></div>'
 $('#map').insertAdjacentHTML('afterend','<div class="row">'+form.items.map((q,i)=>'<button class="tiny '+(selected===i?'':'ghost')+'" data-point="'+i+'">'+q.id+' '+home.cat[q.k][0]+'</button>').join('')+'</div>')
 all('[data-point]').forEach(b=>b.onclick=()=>{selected=+b.dataset.point;layout();if(innerWidth<700)$('#editor').scrollIntoView({block:'center'})})
 if(t){
 $('#editor').innerHTML=select('pick','编号',Object.fromEntries(form.items.map((q,i)=>[i,q.id+'　'+home.cat[q.k][0]])),selected)+'<div class="pair spaced fields">'+[['x','X / 米'],['y','Y / 米'],['w','宽 / 米'],['h','高 / 米'],['d','深 / 米'],['qty','件数（含备件）']].map(([k,l])=>nf(k,l,t[k])).join('')+'</div><div class="pair spaced">'+select('angle','朝向',{0:'0°',90:'90°',180:'180°',270:'270°'},t.angle)+field('mat','材质',t.mat)+'</div>'
 $('#editor').insertAdjacentHTML('beforeend','<small id="pointHint"></small>')
 $('#pick').onchange=()=>{selected=+take('pick');layout()}
 for(let k of ['x','y','w','h','d','qty','angle','mat'])$('#'+k).oninput=()=>{t[k]=k==='mat'?take(k):val(k);dirty();paint();recalc()}
 }
 $('#editor').insertAdjacentHTML('afterend','<div class="row"><button id="moveFree" class="tiny ghost">寻找可摆位置</button><button id="revert" class="tiny ghost">恢复上次有效布局</button></div>')
 $('#moveFree').disabled=!t
 click('#moveFree',async()=>{
  const state=JSON.stringify(form)
  const pos=await api('suggest',{...form,code:t.id})
  if(!$('#moveFree')||state!==JSON.stringify(form)||t!==form.items[selected])return
  if(pos.x===t.x&&pos.y===t.y)return say('当前位置已可用')
  Object.assign(t,pos);dirty();layout();say(t.id+' 已移至 X '+pos.x+'，Y '+pos.y+' 米，请复核')
 })
 click('#revert',()=>{
  if(!checkedItems)return say('尚无有效布局，请检查场地标定')
  form.items=structuredClone(checkedItems);undoPoint=null;dirty();layout()
 })
 $('#undoPoint').disabled=!undoPoint;$('#delete').disabled=!t
 click('#delete',()=>{undoPoint={item:form.items.splice(selected,1)[0],i:selected};selected=0;dirty();layout();say('已移除点位，可撤销删除。')})
 click('#undoPoint',()=>{selected=undoPoint.i;form.items.splice(selected,0,undoPoint.item);undoPoint=null;dirty();layout();say('点位已恢复。')})
 click('#add',()=>{if(form.items.length>=40)throw Error('最多 40 个点位');const k=take('addKind'),v=home.cat[k];form.items.push({id:'P'+String(form.next||1).padStart(2,'0'),k,mat:v[1],x:0,y:0,w:v[2],h:v[3],d:v[4],angle:0,qty:1});form.next=(form.next||1)+1;selected=form.items.length-1;dirty();layout()})
 click('#show',async()=>{await go('preview')});paint();recalc()
 $('#calc').insertAdjacentHTML('beforebegin','<div class="row"><small>微调 10 cm</small>'+['←','↑','↓','→'].map((x,i)=>'<button class="ghost" data-step="'+i+'">'+x+'</button>').join('')+'</div>')
 all('[data-step]').forEach((b,i)=>{b.disabled=!t;b.onclick=()=>{const key=i===0||i===3?'x':'y';t[key]=+(t[key]+(i<2?-.1:.1)).toFixed(3);$('#'+key).value=t[key];dirty();paint();recalc()}})
 let c=$('#map');c.style.touchAction='none';c.tabIndex=0;c.setAttribute('aria-label','选择编号后方向键微调 10 厘米')
 c.onkeydown=e=>{const dir=['ArrowLeft','ArrowUp','ArrowDown','ArrowRight'].indexOf(e.key);if(dir>=0){e.preventDefault();$('[data-step="'+dir+'"]').click()}}
 c.onpointerdown=e=>{const [x,y]=coords(e),[u,v]=origin(),s=scale()
 let i=form.items.findIndex(q=>{let dx=(x-u)/s-q.x,dy=(y-v)/s-q.y;return dx>=0&&dy>=0&&dx<=(q.angle%180?q.d:q.w)&&dy<=(q.angle%180?q.w:q.d)})
 if(i<0)return
 selected=i;const a=form.items[i];drag={x,y,ax:a.x,ay:a.y};c.setPointerCapture(e.pointerId);paint()}
 c.onpointermove=e=>{if(!drag)return;let [x,y]=coords(e),a=form.items[selected];a.x=+(drag.ax+(x-drag.x)/scale()).toFixed(2);a.y=+(drag.ay+(y-drag.y)/scale()).toFixed(2);dirty();paint();$('#livePic').hidden=true;$('#calc').textContent='移动中，松开后复算';$('#renderState').textContent='移动中'}
 c.onpointerup=c.onpointercancel=()=>{if(drag){drag=null;layout()}}
}
function bill(c){
 main.innerHTML='<section class="box stack"><div class="spread"><div><small>04　 /　按点位展开</small><h1>'+E(form.title)+' · 物料与报价</h1></div><div class="metric money">¥ '+c.total+'</div></div>'+table(['编号','物料','尺寸 mm · 宽 × 高 × 深','材质','件数','计价','单价 / 元','小计 / 元'],c.lines.map((x,i)=>['<button class="tiny ghost" data-spec="'+i+'">'+x.id+' ↗</button>',x.name,x.dims,E(x.mat),x.qty,x.amount+' '+x.unit,x.price,x.cost]))+'<small>报价仅含所列物料。按点位计费，含备件数量，单项金额四舍五入到分。</small></section><section class="box spaced stack"><h2>设计与参考单价</h2><div class="bar">'+Object.entries(home.cat).map(([k,v])=>nf('rate'+k,v[0]+' / '+v[5],form.rates[k])).join('')+nf('budget','预算 / 元 · 可留空',form.budget)+'</div><div class="bar">'+field('name','活动主题',form.title)+select('theme','配色',{'海蓝':'海蓝与暖金','陶红':'陶红与米白'},form.theme)+'</div><label>布置建议<textarea id="note" rows="2">'+E(form.note)+'</textarea></label><div class="row"><button id="apply" class="ghost">更新报价</button><button id="checkImg" class="ghost">复核示意</button><label class="row"><input type="checkbox" style="width:auto" id="ok">已核实点位、效果和单价</label><button id="lock">锁定为新版本</button><button id="download" '+(locked?'':'hidden')+'>下载四类成品</button></div></section>'
 $('#ratewall').closest('.bar').insertAdjacentHTML('beforebegin',priceTools())
 bindPrices()
 all('[data-spec]').forEach(b=>b.onclick=()=>{selected=+b.dataset.spec;return go('layout')})
 if(form.venue)main.querySelector('h1').insertAdjacentHTML('afterend','<p>'+E(form.venue.address)+(form.venue.lat!=null?' · WGS84 '+E(form.venue.lat)+', '+E(form.venue.lon):'')+'</p>')
 const deliver=()=>{$('#handoff').hidden=!locked}
 main.insertAdjacentHTML('beforeend','<section class="box spread spaced" id="handoff"><div><h2>客户交付</h2><p>单文件内含效果示意、点位、物料和报价，离线可读。完整包另含原尺寸图与 CSV。</p></div><button id="client">下载客户提案 HTML</button></section>')
 reviewControls();deliver()
 click('#client',async()=>{const a=await api('proposal',{id:locked});blobSave(Uint8Array.from(atob(a.data),x=>x.charCodeAt(0)),a.name,'text/html;charset=utf-8')})
 for(const z of all('main input:not([type=checkbox]),main textarea,main select'))z.oninput=()=>{if(z.id==='message'||z.id==='priceFile')return;$('#handoff').hidden=true;$('#download').hidden=true;$('#ok').checked=false;$('#apply').dataset.dirty='yes';$('#discard').hidden=false;gate();$('.metric').textContent='请更新报价'}
 async function update(){
 const errors={};checkRates(errors);required(errors,'name','活动主题',18);required(errors,'note','布置建议',500)
 bounded(errors,'budget','预算',.01,1e9,2,true)
 if(importIssue)errors.priceFile=$('#error-priceFile')?.textContent||'请完成价格导入或放弃'
 requireFields(errors)
 let draft=structuredClone(form);for(const k in home.cat)draft.rates[k]=val('rate'+k);draft.budget=val('budget');draft.title=take('name');draft.theme=take('theme');draft.note=take('note');const box=$('#apply');const fields=()=>JSON.stringify(all('main input,main textarea,main select').map(x=>x.value));const prev=fields()
 await api('check',draft);if(!box.isConnected||prev!==fields())throw Error('输入已变更，请重新核价')
 if((form.budget??null)!==draft.budget||form.note!==draft.note||form.title!==draft.title||form.theme!==draft.theme||JSON.stringify(form.rates)!==JSON.stringify(draft.rates))dirty()
 form=draft;delete box.dataset.dirty;gate();queueDraft()}
 click('#apply',async()=>{await update();await go('bill')});click('#checkImg',async()=>{await update();await go('preview')})
 click('#download',()=>download(locked))
}
async function download(id){let a=await api('zip',{id});blobSave(Uint8Array.from(atob(a.data),x=>x.charCodeAt(0)),a.name,'application/zip');say('已生成 '+a.name+' · 解压后打开布置方案')}
boot(init).catch(()=>{
 main.innerHTML='<section class="box narrow stack"><h2>工作室暂时无法连接</h2><p>请确认启动窗口仍在运行，服务地址和端口正确。</p><button id="reopen">重新连接</button></section>'
 click('#reopen',()=>location.reload())
})


'use strict'
let importIssue=false
function rateInputs(rates){
 return Object.entries(home.cat).map(([k,v])=>nf('rate'+k,v[0]+' · 元/'+v[5],rates[k])).join('')
}
function priceTools(){
 return '<div class="bar"><label>导入价格表 · UTF-8 CSV<input id="priceFile" type="file" accept=".csv,text/csv"></label><button class="ghost tiny" id="priceTemplate">下载价格模板</button></div><small role="status" id="priceStatus">可直接修改参考价，或按模板导入四行。单项金额四舍五入至分。</small>'
}
function bindPrices(){
 importIssue=false
 click('#priceTemplate',()=>blobSave('\ufeff物料,单位,单价\r\n'+Object.values(home.cat).map(v=>[v[0],v[5],v[6]].join(',')).join('\r\n'),'物料价格表.csv','text/csv;charset=utf-8'))
 const input=$('#priceFile'),label=$('#priceStatus')
 input.onchange=async()=>{
  const f=input.files[0]
  if(!f){importIssue=false;return}
  label.textContent='正在核对单价和单位…';importIssue=true
  try{
   if(f.size>16384)throw Error('价格表不得超过 16 KB')
   const data=await api('rates',{csv:await f.text()})
   if(!input.isConnected||input.files[0]!==f)return
   for(const [k,v] of Object.entries(data.rates)){
    const el=$('#rate'+k);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))
   }
   $('#resetPrice').hidden=true;label.textContent='已导入 4 项，请复核单价'+(view==='bill'?'并更新报价。':'。');importIssue=false
  }catch(err){
   if(!input.isConnected||input.files[0]!==f)return
   highlight({priceFile:err.message})
   label.textContent='原价格保留。请重新选表或点下方按钮放弃导入。'
  }
 }
 input.insertAdjacentHTML('afterend','<button type="button" id="resetPrice" class="ghost tiny" hidden>放弃导入</button>')
 input.addEventListener('change',()=>$('#resetPrice').hidden=false)
 click('#resetPrice',()=>{input.value='';clearField(input);importIssue=false;label.textContent='按输入框中的单价计算。';$('#resetPrice').hidden=true})
}
function projectStart(){
 main.innerHTML=`<section class="hero spread"><div><small>空间提案　 /　 新项目</small><h1>新建活动布置方案</h1><p>导入场地图和需求，按实际尺寸排布。核价后可交给客户独立审阅。</p></div><button id="newProject">填写活动资料 ↓</button></section>
 <div id="setup"></div>
 <div class="pair spaced startGrid">
 <section class="box stack"><div class="spread"><h2>01　活动资料</h2><small>由工作室服务处理</small></div>
 ${field('title','活动主题 · 最多 18 字','','text','placeholder="填写客户看到的活动名称"')}
 <label>活动简报 · 最多 600 字<textarea id="brief" rows="5" placeholder="请写明背景宽度、签到台、展位和导视的数量，以及动线要求"></textarea></label>
 <label>导入文字简报 · UTF-8 TXT<input type="file" id="briefFile" accept=".txt,text/plain"></label>
 <small>客户文字、场地照片和地点均不发送给模型。</small></section>
 <section class="box stack"><h2>02　室内场地</h2>
 <div class="pair compact">${[['plan','平面底图'],['photo','现场照片']].map(([id,label])=>`<label class="drop">${label}<input id="${id}" type="file" accept="image/jpeg,image/png"><img id="${id}Preview" hidden alt="${label}预览"></label>`).join('')}</div>
 <small>JPG / PNG，每张至多 5.5 MB，缩放至 1800 × 1500 以内后短边至少 300 像素，原图最多 1600 万像素。请使用已授权且无人物肖像的素材。</small>
 <div class="pair compact">${nf('metres','已知线段长度 / 米','')}${nf('clearance','入口单侧净空 / 米',.7)}</div>
 ${field('basis','尺寸依据','','text','placeholder="如实测记录或图纸版本"')}
 ${field('credit','两张图片的来源及授权依据','','text','placeholder="注明作者及使用许可"')}</section>
 </div>${venueFields(null)}
 <section class="box stack spaced"><h2>03　物料单价</h2><div class="bar">${rateInputs(blank().rates)}</div>${priceTools()}</section>
 <section class="spread spaced box"><small>下一步在底图标出已知线段、边界和入口，并校准照片四角。</small><button id="send">导入并标注场地 →</button></section>`
 showDrafts();bindPrices();bindVenue(null,()=>{})
 click('#newProject',()=>$('#title').focus())
 let textProblem=false
 $('#briefFile').onchange=async e=>{
  const f=e.target.files[0];if(!f){textProblem=false;return}
  const content=f.size>16384?'':(await f.text()).trim()
  if(!content||content.includes('�')||Array.from(content).length>600){
   textProblem=true;highlight({briefFile:'请选择含 1–600 字的 UTF-8 文本，或直接填写简报'});return
  }
  textProblem=false;$('#brief').value=content;clearField($('#brief'))
 }
 $('#brief').oninput=()=>{textProblem=false;clearField($('#briefFile'))}
 for(const id of ['plan','photo']){
  $('#'+id).onchange=async()=>{
   const input=$('#'+id),pic=$('#'+id+'Preview')
   pic.hidden=true
   if(!input.files.length)return
   try{pic.src=await read(id);await pic.decode();pic.hidden=false}
   catch{fieldError(input,'无法预览，请选择 5.5 MB 以内的 JPG 或 PNG')}
  }
 }
 click('#send',async()=>{
  const errors={}
  for(const [id,label,max] of [['title','活动主题',18],['brief','活动简报',600],['basis','尺寸依据',100],['credit','素材来源及授权依据',320]])required(errors,id,label,max)
  if(textProblem)errors.briefFile='文件无效，请重选或直接填写简报'
  if(importIssue)errors.priceFile=$('#error-priceFile')?.textContent||'请完成导入或选择放弃'
  for(const id of ['plan','photo']){
   const file=$('#'+id).files[0]
   const pic=$('#'+id+'Preview')
   if(!file||!['image/jpeg','image/png'].includes(file.type)||file.size>5500000)errors[id]='请选择 5.5 MB 以内的 JPG 或 PNG'
   else if(pic.complete&&(Math.round(Math.min(pic.naturalWidth,pic.naturalHeight)*Math.min(1,1800/pic.naturalWidth,1500/pic.naturalHeight))<300||pic.naturalWidth*pic.naturalHeight>16000000))errors[id]='缩放后短边至少 300 像素且原图不超过 1600 万像素，请裁剪或换图'
  }
  bounded(errors,'metres','已知线段长度（米）',.1,200);bounded(errors,'clearance','入口单侧净空（米）',.1,10)
  checkRates(errors)
  const venue=venueValue(errors)
  requireFields(errors)
  const data={title:take('title'),brief:take('brief'),credit:take('credit'),basis:take('basis'),metres:val('metres'),clearance:val('clearance'),venue,
    rates:Object.fromEntries(Object.keys(home.cat).map(k=>[k,val('rate'+k)]))}
  await loadSite({...data,photo:await read('photo'),plan:await read('plan')})
 })
}
function updateVenue(){
 const errors={}
 form.venue=venueValue(errors)
 dirty()
}
function setupChecks(){
 const errors={}
 required(errors,'brief','活动简报',600);required(errors,'basis','尺寸依据',100)
 bounded(errors,'metres','标尺长度（米）',.1,200);bounded(errors,'ratio','竖向比例',.3,2.5)
 bounded(errors,'clearance','入口单侧净空',.1,10)
 if($('#address'))venueValue(errors)
 if($('#title'))required(errors,'title','活动主题',18)
 if($('#arrange')){
  bounded(errors,'width','背景宽度',.2,35,3,true)
  for(const k of ['stalls','checks','signs'])bounded(errors,k,home.cat[k][0],0,12,0,true)
 }
 const g=form.geo,missing=[]
 if(g.ref.length!==2)missing.push('标尺点选两端')
 if(g.border.length<3||g.border.length>30)missing.push('标注 3–30 个边界顶点')
 if(g.door.length<1||g.door.length>10)missing.push('标记 1–10 个入口')
 if(missing.length)errors.map=missing.join('，')
 if(g.anchors.length!==4)errors.image='从左上起顺时针点选照片四角'
 if(pending)errors.map='请点第二个对角，或撤销首个角'
 requireFields(errors)
}
function setupTools(){
 const g=form.geo
 $('#ratio').closest('.bar').insertAdjacentHTML('beforeend',nf('clearance','入口单侧净空 / 米',g.clearance??.7))
 $('#clearance').oninput=()=>{g.clearance=val('clearance');dirty();paint()}
 for(const id of ['map','image'])keyboardMark($('#'+id))
 if(!site.sample){
  $('#setup').insertAdjacentHTML('beforeend',venueFields(form.venue))
  bindVenue(form.venue,updateVenue)
  $('#cloud').closest('label').nextElementSibling.textContent='由本服务提取简报。请逐项核对尺寸和数量。';$('#cloud').closest('label').remove()
 }
}
function pointHints(t){
 if(!t)return
 const el=$('#pointHint'),g=form.geo,scalePx=scale()
 if(!scalePx||!g.border.length||!el)return
 const dims=[0,1].map(i=>(Math.max(...g.border.map(p=>p[i]))-origin()[i])/scalePx)
 const span=t.angle%180?[t.d,t.w]:[t.w,t.d]
 const range=dims.map((v,i)=>Math.floor((v-span[i]+1e-8)*1000)/1000)
 el.textContent=range.some(x=>x<0)?'占地超过外框，请减小宽或深。':('外框内 X 0–'+range[0]+'，Y 0–'+range[1]+' 米。绿框为入口单侧 '+(g.clearance??.7)+' 米净空，另需避开红区、凹角和其他点位。')
}

function enablePrecision(record){
 const g=form.geo
 $('#counts').insertAdjacentHTML('afterend','<details id="precision"><summary>按底图像素精调标注</summary><p class="fine">以当前导入底图左上角为原点。修改一组坐标后应用，可撤销。</p><div id="coordsList" class="stack"></div></details>')
 const box=$('#coordsList')
 function fill(){
  const groups={ref:'标尺',border:'边界',door:'入口',blocks:'禁摆区',anchors:'照片角'}
  let fields=[]
  for(const [key,label] of Object.entries(groups)){
   const set=key==='blocks'?g[key].flat():g[key]
   const canvas=key==='anchors'?$('#image'):$('#map')
   set.forEach((point,i)=>fields.push({point,key,id:key+i,label:label+(i+1),canvas}))
  }
  box.innerHTML=fields.length?fields.map(({id,label,point})=>'<div class="pair">'+nf(id+'X',label+' · X',point[0])+nf(id+'Y',label+' · Y',point[1])+'</div>').join('')+'<button id="applyPixels">应用标注坐标</button>':'请先在图上添加标注。'
  click('#applyPixels',()=>{
   const errors={}
   for(const {canvas,id,label} of fields){
    bounded(errors,id+'X',label+' X',0,canvas.width,0)
    bounded(errors,id+'Y',label+' Y',0,canvas.height,0)
   }
   requireFields(errors);record()
   for(const {point,id} of fields){point[0]=val(id+'X');point[1]=val(id+'Y')}
   clearField($('#map'));clearField($('#image'));dirty();paint()
   $('#precision').open=false
  })
 }
 $('#precision').ontoggle=()=>{if($('#precision')?.open)fill()}
 $('#precision').refresh=fill
}


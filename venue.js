'use strict'
// Geographic coordinates never use the room's pixel-to-metre scale.
// Public landmark references are rounded; imported features stay in browser memory.
const publicPlaces=[
 ['武汉 · 黄鹤楼',114.3025,30.5446],['武汉 · 汉口站',114.255,30.619],
 ['武汉 · 武昌站',114.317,30.529],['武汉 · 武汉站',114.424,30.608],
 ['武汉 · 天河国际机场',114.208,30.784],['武汉 · 武汉大学',114.364,30.539],
 ['武汉 · 龟山电视塔',114.274,30.557],['武汉 · 湖北省博物馆',114.36,30.561],
 ['北京 · 天安门',116.3914,39.9073],['上海 · 东方明珠',121.4997,31.2397],
 ['广州 · 广州塔',113.319,23.108],['深圳 · 市民中心',114.055,22.543],
 ['成都 · 天府广场',104.065,30.658],['杭州 · 西湖',120.147,30.243],
 ['伦敦 · 大本钟',-.1246,51.5007],['巴黎 · 埃菲尔铁塔',2.2945,48.8583],
 ['多伦多 · 加拿大国家电视塔',-79.3871,43.6426]
].map(([name,x,y])=>({name,lines:[[[x,y]]],type:'Point'}))
let importedFeatures=[],streetMap=false
function readGeography(raw){
 const obj=JSON.parse(raw)
 if(obj.type!=='FeatureCollection'||!Array.isArray(obj.features)||!obj.features.length||obj.features.length>5000)throw Error()
 let count=0
 const out=obj.features.map(f=>{
  const {type,coordinates:c}=f.geometry
  const geom={Point:[[c]],LineString:[c],Polygon:c,MultiLineString:c,MultiPolygon:type==='MultiPolygon'?c.flat():[]}
  const lines=geom[type]
  if(!Array.isArray(lines)||!lines.length)throw Error()
  for(const line of lines){
   if(!Array.isArray(line)||!line.length)throw Error()
   for(const p of line)if(!Array.isArray(p)||!Number.isFinite(p[0])||Math.abs(p[0])>180||!Number.isFinite(p[1])||Math.abs(p[1])>85||++count>50000)throw Error()
  }
  const name=String(f.properties?.name||f.properties?.address||'').slice(0,100)
  return {name,type,lines,kind:f.properties?.kind}
 })
 return out
}
function venueFields(v){
 return `<section id="venueBlock" class="box spaced stack"><div class="spread"><div><small>室外 · 公开地点，可选</small><h2>活动在哪里举行？</h2></div><button class="ghost tiny" id="mapToggle" aria-expanded="${!!v}">${v?'收起地图':'打开地图'}</button></div>
 <div class="bar">${field('address','场馆名称或公开地址',v?.address||'','text','placeholder="输入公开场馆名称，或在底图上选点"')}<button class="ghost" id="findVenue">查找地点</button></div>
 <div id="geoPanel" class="stack" ${v?'':'hidden'}>
 <div class="row"><button id="geolocate" class="ghost">定位附近</button><button id="zoomIn" aria-label="放大地图" class="ghost">＋</button><button id="zoomOut" aria-label="缩小地图" class="ghost">−</button><button id="selectCenter" class="ghost">选取中心</button></div>
 <div id="geoStatus" role="status">按地标名查找或点图选取公开场地。定位仅移动视图，不保存设备位置。</div>
 <div id="geoHits" class="row"></div><canvas id="outside" tabindex="0" aria-label="地理地图，方向键平移，回车选择中心，加减键缩放"></canvas>
 <small id="mapSource"></small>
 <div class="bar">${nf('lat','纬度 · WGS84',v?.lat)}${nf('lon','经度 · WGS84',v?.lon)}<button id="pin" class="ghost">查看坐标</button><button id="clearPin" class="ghost">清除选点</button></div>
 <label>叠加授权街区底图 · GeoJSON 或 .osm XML，最多 4 MB<input type="file" id="geoFile" accept=".geojson,.json,.osm"></label>
 <small>仅在本页叠加 WGS84 地理要素，支持名称检索。内置地标仅供粗定位，不提供街道导航。只有您填写的地址和选定的公开坐标会随提案交给客户。</small>
 </div></section>`
}
function venueValue(errors){
 const address=take('address'),lat=val('lat'),lon=val('lon')
 if(!address&&lat==null&&lon==null&&!$('#lat').validity.badInput&&!$('#lon').validity.badInput)return null
 if(!address||Array.from(address).length>120)errors.address='请填写 1–120 字公开地点或清空坐标'
 if(lat!=null||lon!=null||$('#lat').validity.badInput||$('#lon').validity.badInput){
  bounded(errors,'lat','纬度',-85,85,5);bounded(errors,'lon','经度',-180,180,5)
 }
 if(errors.lat||errors.lon)openGeo(true)
 return {address,lat,lon}
}
function openGeo(on){
 $('#geoPanel').hidden=!on;$('#mapToggle').textContent=on?'收起地图':'打开地图'
 $('#mapToggle').setAttribute('aria-expanded',String(on))
}
function bindVenue(v,change){
 const c=$('#outside'),ctx=c.getContext('2d')
 let linked=!!v?.address
 let center=[v?.lon??114.31,v?.lat??30.58], zoom=v?.lat!=null?15:11
 const status=(msg)=>$('#geoStatus').textContent=msg
 const coords=()=>[val('lon'),val('lat')]
 const unit=Math.PI/180
 const project=([x,y])=>[(x+180)/360,(1-Math.asinh(Math.tan(unit*Math.min(85,Math.max(-85,y))))/Math.PI)/2]
 const unproject=([x,y])=>[Math.max(-180,Math.min(180,x*360-180)),Math.max(-85,Math.min(85,Math.atan(Math.sinh(Math.PI*(1-2*y)))/unit))]
 let w,h,scale
 const toPx=pt=>{let [x,y]=project(pt),[a,b]=project(center);return [w/2+(x-a)*scale,h/2+(y-b)*scale]}
 const offset=(x,y)=>{let [a,b]=project(center);return unproject([a+x/scale,b+y/scale])}
 function draw(){
  if(!c.isConnected||!c.clientWidth)return
  w=c.clientWidth;h=c.clientHeight;scale=256*2**zoom
  c.width=w*2;c.height=h*2;ctx.scale(2,2)
  const dark=matchMedia('(prefers-color-scheme:dark)').matches
  ctx.fillStyle=dark?'#122f3d':'#edf5f3';ctx.fillRect(0,0,w,h)
  ctx.font='12px "Microsoft YaHei",sans-serif'
  ctx.lineWidth=1
  const step=10**Math.floor(Math.log10(360*145/scale))
  const interval=step*(step*scale/360<36?5:2)
  const precision=Math.max(0,Math.round(-Math.log10(step)))
  const sw=offset(-w/2,h/2),ne=offset(w/2,-h/2)
  for(let axis=0;axis<2;axis++){
   for(let i=Math.ceil(sw[axis]/interval);i<=ne[axis]/interval;i++){
    const n=i*interval,[x,y]=toPx(axis?[center[0],n]:[n,center[1]])
    ctx.strokeStyle=dark?'#2f5360':'#c9deda';ctx.beginPath()
    if(axis){ctx.moveTo(0,y);ctx.lineTo(w,y)}else{ctx.moveTo(x,0);ctx.lineTo(x,h)}
    ctx.stroke();ctx.fillStyle=dark?'#9fc3ce':'#517477'
    ctx.fillText(n.toFixed(precision)+'°',axis?5:x+3,axis?y-3:17)
   }
  }
  let shown=0
  const labels=[]
  for(const f of [...importedFeatures,...publicPlaces]){
   const pt=f.lines[0][0],[x,y]=toPx(pt)
   if(f.type!=='Point'){
    ctx.beginPath()
    for(const path of f.lines)path.forEach((q,i)=>i?ctx.lineTo(...toPx(q)):ctx.moveTo(...toPx(q)))
    ctx.strokeStyle=f.kind==='road'?(dark?'#e3bb74':'#aa752f'):(dark?'#81b8db':'#4885a0');ctx.lineWidth=f.kind==='road'?3:1.5;ctx.stroke()
    if(f.type.includes('Polygon')){ctx.fillStyle=f.kind==='water'?'#298dd379':f.kind==='building'?'#71889358':'#2a9a7540';ctx.fill('evenodd')}
   }
   if(x<0||x>w||y<0||y>h)continue
   shown++;if(!f.name)continue
   ctx.fillStyle=dark?'#a4dcd6':'#125869';ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill()
   const name=f.name.replace('武汉 · ','')
   if(name&&labels.length<45&&!labels.some(([a,b])=>Math.abs(x-a)<80&&Math.abs(y-b)<22)){
    labels.push([x,y]);ctx.font='bold 12px "Microsoft YaHei",sans-serif'
    ctx.fillText(name,Math.max(2,Math.min(x+7,w-ctx.measureText(name).width-4)),y-6)
   }
  }
  const [lon,lat]=coords()
  if(lon!=null&&lat!=null){
   const [x,y]=toPx([lon,lat])
   ctx.fillStyle='#c23a22';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();ctx.stroke()
  }
  ctx.strokeStyle=dark?'white':'#142f40';ctx.lineWidth=1;ctx.beginPath()
  ctx.moveTo(w/2-9,h/2);ctx.lineTo(w/2+9,h/2);ctx.moveTo(w/2,h/2-9);ctx.lineTo(w/2,h/2+9);ctx.stroke()
  const m=40075016.686*Math.cos(center[1]*unit)/scale
  ctx.fillStyle=dark?'#10242e':'#fff';ctx.fillRect(5,h-31,137,27)
  ctx.fillStyle=dark?'#e5f7f6':'#19354b';ctx.fillRect(10,h-12,60,3)
  ctx.fillText('约 '+Math.round(m*60)+' m',76,h-9);ctx.fillText('北 ↑',w-33,34)
  $('#mapSource').textContent=(streetMap?'© OpenStreetMap contributors · ODbL · openstreetmap.org/copyright　':'')+'WGS84 · Web Mercator，比例尺为中心附近地表直线距离估算。'+(importedFeatures.length?'已叠加本页导入的 '+importedFeatures.length+' 个地理要素。':'内置公开地标概位，非测绘。')+(!shown&&!importedFeatures.length?'此范围无内置地标，请导入地理底图或缩小查看。':'')
 }
 function setPoint(pt,label){
  $('#lon').value=pt[0].toFixed(5);$('#lat').value=pt[1].toFixed(5)
  if(label)$('#address').value=label
  linked=!!take('address')
  for(const k of ['lon','lat','address'])clearField($('#'+k))
  change();draw();status('已选取公开地点。请核对地址、经纬度和现场入口。')
 }
 function zoomBy(n){zoom=Math.max(2,Math.min(19,zoom+n));draw()}
 function search(){
  openGeo(true);draw()
  const q=take('address').toLowerCase()
  const matches=[...importedFeatures,...publicPlaces].filter(f=>f.name&&q&&f.name.toLowerCase().includes(q)).slice(0,12)
  const results=$('#geoHits');results.replaceChildren()
  status(matches.length?'请选择地标，线和区域先定位至首个顶点，选点后请再核实。':'离线地名库未找到该地址。可保留文字地址，或导入 GeoJSON、输入经纬度后查看。')
  for(const f of matches){
   const b=document.createElement('button');b.className='tiny ghost';b.textContent=f.name
   b.onclick=()=>{center=f.lines[0][0];zoom=15;setPoint(center,f.name);results.replaceChildren()}
   results.append(b)
  }
 }
 click('#findVenue',search)
 click('#mapToggle',()=>{openGeo($('#geoPanel').hidden);draw()})
 click('#zoomIn',()=>zoomBy(1));click('#zoomOut',()=>zoomBy(-1))
 click('#selectCenter',()=>setPoint(center))
 click('#clearPin',()=>{$('#lon').value=$('#lat').value='';clearField($('#lon'));clearField($('#lat'));change();draw();status('坐标已清除，可仅保存公开地址。')})
 click('#pin',()=>{const errors={};bounded(errors,'lat','纬度',-85,85,5);bounded(errors,'lon','经度',-180,180,5);requireFields(errors);center=coords();zoom=16;draw();status('已移至所填坐标，可点击地图修正。')})
 click('#geolocate',()=>{
  const manual='可查找地标、点选地图或手填经纬度。'
  if(!window.isSecureContext)return status('浏览器定位需要 HTTPS 或本机回环地址。'+manual)
  if(!navigator.onLine)return status('设备离线，无法保证定位服务可用。'+manual)
  if(!navigator.geolocation)return status('此浏览器未提供定位功能。'+manual)
  status('正在请求定位。仅在浏览器内将视图移至附近街区。')
  navigator.geolocation.getCurrentPosition(pos=>{
   if(!c.isConnected)return
   center=[+pos.coords.longitude.toFixed(2),+pos.coords.latitude.toFixed(2)]
   zoom=13;draw();status('视图已移至附近，已舍入至约公里范围。请手动选择场馆，设备位置不会写入方案。')
  },e=>{if(c.isConnected)status(({1:'未获定位授权。',2:'无法确定位置。',3:'定位超时，请重试。'})[e.code]+manual)},{enableHighAccuracy:false,timeout:8000,maximumAge:0})
 })
 $('#geoFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  try{
   if(file.size>4000000)throw Error()
   const raw=await file.text(),osm=file.name.toLowerCase().endsWith('.osm')
   const features=osm?readStreetMap(raw):readGeography(raw)
   if(!c.isConnected)return
   importedFeatures=features;streetMap=osm
   const points=features.flatMap(f=>f.lines.flat()).map(project)
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
   const dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys)
   center=unproject([Math.min(...xs)+dx/2,Math.min(...ys)+dy/2])
   zoom=Math.max(2,Math.min(16,Math.floor(Math.log2(Math.min(w/(dx||.00005),h/(dy||.00005))/320))))
   draw();status('底图已叠加，按名称查找或点选公开场地。')
  }catch{highlight({geoFile:'请使用有效的 WGS84 GeoJSON FeatureCollection 或小范围 .osm 文件，最多 5000 要素和 5 万顶点'})}
 }
 let move=null
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);move=[e.clientX,e.clientY]}
 c.onpointerup=e=>{
  if(!move)return
  const dx=e.clientX-move[0],dy=e.clientY-move[1];move=null
  if(Math.hypot(dx,dy)>5){center=offset(-dx,-dy);draw()}
  else setPoint(offset(e.offsetX-w/2,e.offsetY-h/2))
 }
 c.onpointercancel=()=>move=null
 c.onkeydown=e=>{
  const action={ArrowLeft:[-50,0],ArrowRight:[50,0],ArrowUp:[0,-50],ArrowDown:[0,50]}[e.key]
  if(action){center=offset(...action);draw()}
  else if(e.key==='Enter')setPoint(center)
  else if(e.key==='+'||e.key==='-')zoomBy(e.key==='+'?1:-1)
  else return
  e.preventDefault()
 }
 for(const id of ['address','lat','lon'])$('#'+id).oninput=()=>{
  if(id==='address'&&linked&&val('lat')!=null&&val('lon')!=null){
   $('#lat').value='';$('#lon').value=''
   status('地址已变更，已清除旧坐标。请重新查找或选点。')
  }
  if(id!=='address')linked=!!take('address')
  change();draw()
 }
 const media=matchMedia('(prefers-color-scheme:dark)')
 media.addEventListener('change',draw)
 const ro=new ResizeObserver(()=>{if(c.isConnected)draw();else{media.removeEventListener('change',draw);ro.disconnect()}});ro.observe(c)
 draw()
}

// Read local street extracts in the browser. No tiles, search strings or GPS are sent.
function readStreetMap(raw){
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error()
 const xml=new DOMParser().parseFromString(raw,'application/xml')
 if(xml.documentElement.nodeName!=='osm'||xml.querySelector('parsererror'))throw Error()
 const nodes=new Map(),features=[]
 function tags(el){return Object.fromEntries([...el.querySelectorAll('tag')].map(t=>[t.getAttribute('k'),t.getAttribute('v')]))}
 function add(geometry,t){
  const address=[t['addr:city'],t['addr:street'],t['addr:housenumber']].filter(Boolean).join('')
  const name=[t['name:zh']||t.name,address].filter(Boolean).join(' ')
  if(geometry.type==='Point'&&!name)return
  features.push({type:'Feature',properties:{name,kind:t.natural==='water'||t.waterway?'water':t.highway?'road':t.building?'building':'area'},geometry})
 }
 for(const el of xml.querySelectorAll('node')){
  if(!el.hasAttribute('lat')||!el.hasAttribute('lon'))continue
  const pt=[Number(el.getAttribute('lon')),Number(el.getAttribute('lat'))]
  nodes.set(el.getAttribute('id'),pt)
  if(el.children.length)add({type:'Point',coordinates:pt},tags(el))
 }
 for(const el of xml.querySelectorAll('way')){
  const pts=[...el.querySelectorAll('nd')].map(n=>nodes.get(n.getAttribute('ref')))
  if(pts.length<2||pts.some(p=>!p))continue
  const t=tags(el),closed=pts.length>=4&&pts[0]===pts.at(-1)&&!t.highway
  add(closed?{type:'Polygon',coordinates:[pts]}:{type:'LineString',coordinates:pts},t)
 }
 return readGeography(JSON.stringify({type:'FeatureCollection',features}))
}


'use strict'
function clearField(el){
 if($('#toast')?.classList.contains('bad'))$('#toast').hidden=true
 if(!el)return
 const tip=document.getElementById('error-'+el.id)
 if(tip)tip.remove()
 el.removeAttribute('aria-invalid')
 el.removeAttribute('aria-describedby')
}
function fieldError(el,msg){
 if(!el)return
 clearField(el)
 const tip=document.createElement('span')
 tip.id='error-'+el.id;tip.className='fieldError';tip.textContent=msg;tip.setAttribute('role','alert')
 el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby',tip.id)
 if(el.type==='checkbox')el.closest('label').after(tip)
 else el.after(tip)
}
function highlight(errors,focus=true){
 const marked=[]
 for(const [key,msg] of Object.entries(errors)){
  const [code,k]=key.split('.')
  if(k&&(typeof form==='undefined'||form?.items?.[selected]?.id!==code))continue
  const el=document.getElementById(k||code)||document.getElementById(code==='name'?'title':'')
  if(el){fieldError(el,msg);marked.push(el)}
 }
 if(focus&&marked.length){
  const first=all('[aria-invalid=true]').find(el=>marked.includes(el))
  if(first){
   first.closest('details')?.setAttribute('open','')
   first.scrollIntoView({block:'center'})
   first.focus({preventScroll:true})
  }
 }
 return marked.length
}
function reportErrors(err,button){
 const fields=err.fields||{}
 if(!Object.keys(fields).length&&/超预算/.test(err.message)&&$('#budget'))fields.budget=err.message
 const n=highlight(fields)
 const msg=err.message||'操作未完成，请检查后重试'
 if(!n&&button?.isConnected&&button.id){
  fieldError(button,msg)
  button.scrollIntoView({block:'nearest'})
 }
 if(n){const toast=$('#toast');toast.className='bad';toast.hidden=false;toast.textContent='请修改标出的 '+n+' 项，再提交';clearTimeout(tt);tt=setTimeout(()=>toast.hidden=true,2300)}else say(msg,true)
}
function requireFields(errors){
 if(Object.keys(errors).length)throw Object.assign(Error(Object.values(errors).join('，')),{fields:errors})
}
function required(errors,id,label,max){
 if(!take(id)||Array.from(take(id)).length>max)errors[id]='请填写 1–'+max+' 字'+label
}
function bounded(errors,id,label,min,max,places=3,optional=false){
 const el=$('#'+id)
 if(!el)return
 if(optional&&el.value===''&&!el.validity.badInput)return
 const n=Number(el.value)
 if(el.validity.badInput||el.value===''||!Number.isFinite(n)||n<min||n>max||Number(n.toFixed(places))!==n)
  errors[id]=label+'应为 '+min+'–'+max+(places?'，最多 '+places+' 位小数':' 的整数')
}
document.addEventListener('input',e=>{
 if(e.target.id)clearField(e.target)
 for(const b of all('button[aria-invalid=true]'))clearField(b)
})
function checkRates(errors){
 for(const k in home.cat)bounded(errors,'rate'+k,home.cat[k][0]+'单价',.01,999999,2)
}
function keyboardMark(c){
 c.tabIndex=0
 c.setAttribute('aria-label',(c.id==='map'?'平面标注':'照片标定')+'，方向键移动，Shift 加速，回车落点')
 c.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return
  e.preventDefault()
  const step=e.shiftKey?20:1
  const pos=c.cursor||[Math.round(c.width/2),Math.round(c.height/2)]
  if(e.key==='Enter'||e.key===' '){
   c.onclick({target:c,point:pos.slice()});return
  }
  const axis=['ArrowUp','ArrowDown'].includes(e.key)?1:0
  pos[axis]=Math.min(axis?c.height:c.width,Math.max(0,pos[axis]+step*(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)))
  c.cursor=pos;paint()
 }
 c.onblur=()=>{c.cursor=null;paint()}
}
function crosshair(c,ctx){
 if(!c.cursor)return
 const [x,y]=c.cursor
 ctx.save();ctx.strokeStyle='#e45400';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x-14,y);ctx.lineTo(x+14,y);ctx.moveTo(x,y-14);ctx.lineTo(x,y+14);ctx.stroke();ctx.restore()
}

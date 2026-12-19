const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q)),E=x=>String(x??'').replace(/[&<>"']/g,i=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[i])),yuan=v=>'¥'+(Number(v)/100).toFixed(2),uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join('');
let who='guest',tt;const area=new URLSearchParams(location.search).get('view')||'home',sKey='s'+location.port+area;
const token=()=>sessionStorage.getItem(sKey)||'';
async function api(task,data={}){
 let res;try{res=await fetch('/api/'+task,{method:'POST',headers:{'Content-Type':'application/json','X-Session':token()},body:JSON.stringify(data)})}catch{throw Error('连接中断，请检查本机服务后重试。提交后断线请先查看审阅版本。')}
 let a
 try{a=await res.json()}catch{throw Error('服务响应异常，请稍后重试')}
 if(!res.ok){
  if(res.status===403&&task!=='login'&&who==='owner')reconnect()
  throw Object.assign(Error(a.error||'操作未成功'),{fields:a.fields,code:res.status})
 }
 return a
}
function say(s,error=false){let b=$('#toast');b.textContent=s;b.hidden=false;b.className=error?'bad':'';clearTimeout(tt);tt=setTimeout(()=>b.hidden=true,4500)}
function click(sel,fn){const b=$(sel);if(!b)return;b.onclick=async e=>{e.preventDefault();clearField(b);b.disabled=true;try{await fn(e)}catch(ex){reportErrors(ex,b)}finally{b.disabled=false}}}
function field(id,label,value='',type='text',attrs=''){return '<label>'+E(label)+'<input id="'+id+'" type="'+type+'" value="'+E(value)+'" '+attrs+'></label>'}
function take(id){return $('#'+id).value.trim()}
function blobSave(raw,filename,type='text/plain;charset=utf-8'){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([raw],{type}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function table(head,body){return '<div class="scroll"><table><thead><tr>'+head.map(h=>'<th>'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map((v,i)=>'<td data-label="'+E(head[i])+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
function tabs(options,sel,fn){$('#tabs').innerHTML=Object.entries(options).map(([k,v])=>'<button data-tab="'+k+'" class="'+(sel===k?'active':'')+'">'+E(v)+'</button>').join('');all('[data-tab]').forEach(b=>b.onclick=()=>Promise.resolve(fn(b.dataset.tab)).catch(e=>reportErrors(e)))}
function login(){
 $('#main').innerHTML='<section class="box narrow stack"><small>现场布置工作室 · 设计师</small><h1>登录工作台</h1><p>由工作室负责人授权，无需自行注册。首次使用请在安装电脑运行「启动.cmd」，或向负责人领取工作凭据。</p><form class="stack" id="auth">'+field('code','设计师工作凭据','','password','autocomplete="current-password"')+'<button type="submit" id="signin">登录并新建方案</button></form><div class="light">客户审阅无需登录，请打开设计师提供的专属链接。</div></section>'
 $('#auth').onsubmit=async e=>{
  e.preventDefault();const b=$('#signin');b.disabled=true
  try{await enter(take('code'));location.reload()}
  catch(err){$('#code').value='';highlight({code:err.message})}
  finally{b.disabled=false}
 }
}
function reconnect(){
 if($('#renew'))return
 const box=document.createElement('dialog')
 box.id='renew';box.innerHTML='<form class="stack"><h2>请重新登录</h2><p>内容仍在当前页。重新登录后请重试刚才的操作。</p>'+field('renewCode','工作凭据','','password','autocomplete="off"')+'<button>继续编辑</button></form>'
 document.body.append(box);box.showModal()
 box.querySelector('form').onsubmit=async e=>{
  e.preventDefault()
  try{await enter(take('renewCode'));box.remove();say('已登录，可重试上一步')}
  catch(err){$('#renewCode').value='';highlight({renewCode:err.message})}
 }
 box.onclose=()=>box.remove()
}
async function enter(code){if(!code)throw Error('请输入设计师工作凭据');const a=await api('login',{code});sessionStorage.setItem(sKey,a.token);who=a.role}
async function boot(start){
 if(location.hash.length>1){
  const t=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search)
  try{await enter(t)}catch(err){login();highlight({code:err.message});return}
 }
 who=(await api('me')).role;
 if(who!=='guest'){$('#logout').hidden=false;click('#logout',async()=>{await api('logout');sessionStorage.removeItem(sKey);location.reload()})}
 await start()
}
window.addEventListener('unhandledrejection',e=>say(e.reason?.message||'网络连接异常',true))

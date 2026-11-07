const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ===== SETTINGS: paste your keys here ===== */

const CONFIG={GEOAPIFY_KEY:'YOUR_GEOAPIFY_KEY',AI_KEY:'YOUR_ANTHROPIC_KEY',AI_MODEL:'claude-sonnet-4-6',VIDEO_URL:'',PRICE_MONTHLY:'$6.99',PRICE_YEARLY:'$59',CHECKOUT_URL:''};
const hasKey=k=>!!k&&!k.startsWith('YOUR_');

/* Note: keys placed in front-end code are visible to anyone who opens the site. Fine for testing; for launch, move the AI call to a small backend. */

async function askAI(p,img){if(!hasKey(CONFIG.AI_KEY))return null;const c=img?[{type:'image',source:{type:'base64',media_type:img.type,data:img.data}},{type:'text',text:p}]:p;const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':CONFIG.AI_KEY,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CONFIG.AI_MODEL,max_tokens:1500,messages:[{role:'user',content:c}]})});const d=await r.json();if(!r.ok)throw new Error((d.error&&d.error.message)||'AI error');return d.content.map(b=>b.text||'').join('')}
const b64=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res({type:f.type,data:r.result.split(',')[1]});r.onerror=rej;r.readAsDataURL(f)});
const unfence=t=>t.replace(/```json|```/g,'').trim();
const T=[['home','Home'],['transition','Transition'],['self','Self reliance'],['net','Networking'],['map','Map']];
$('#tabs').innerHTML=T.map(t=>`<button data-t="${t[0]}" onclick="go('${t[0]}')">${t[1]}</button>`).join('');
function go(id){document.body.dataset.page=id;if(id==='map'){rGap();initMap()}document.querySelectorAll('.page').forEach(p=>p.classList.toggle('on',p.id==='p-'+id));document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===id));scrollTo({top:0,behavior:'smooth'})}
go('home');

/* advice rail */

const A=[['Do your pre-readings and review notes weekly. High school habits won’t carry you through midterms.','Second-year'],['Start midterm review a full week early. Cramming doesn’t work with university course loads.','Second-year'],['Say hi at orientation and join a club in week one. Most of my friends came from there.','Second-year'],['Residence is great, but nobody reminds you of deadlines. Build your own routine early.','Second-year'],['Call home on a schedule. It makes the quiet first weeks feel lighter.','Second-year'],['Go to office hours. Professors remember the students who show up.','First-year'],['Don’t compare your first month to anyone else’s. Everyone is still figuring it out.','First-year'],['Plan your meals on Sunday. It saves money and a lot of stress.','First-year']];
let af='All';const rl=$('#rail');
function rAdv(){rl.innerHTML=A.filter(a=>af==='All'||a[1]===af).map(a=>`<div class="q"><span class="yr">${a[1].replace('-',' ')}</span><p>“${a[0]}”</p></div>`).join('');rl.scrollLeft=0;$('#afs').innerHTML=['All','First-year','Second-year'].map(f=>`<button class="${f===af?'on':''}" onclick="af='${f}';rAdv()">${f.replace('-',' ')}</button>`).join('')}rAdv();
function rail(d){rl.scrollBy({left:d*316,behavior:'smooth'})}
let dn=false,sx=0,sl=0;rl.onpointerdown=e=>{dn=true;sx=e.clientX;sl=rl.scrollLeft;rl.classList.add('drag')};
addEventListener('pointermove',e=>{if(dn)rl.scrollLeft=sl-(e.clientX-sx)});addEventListener('pointerup',()=>{dn=false;rl.classList.remove('drag')});

/* calendar */

const fmt=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const rm=t=>{let[h,m]=t.split(':').map(Number);m-=15;if(m<0){m+=60;h--}return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')};
const DR={class:15,assignment:1440,deadline:1440,goal:30},dr=e=>e.rem!==undefined?e.rem:DR[e.type];
const rem=e=>{const m=dr(e);if(m==null)return 'No reminder';const d=new Date(e.date+'T'+(e.all||!e.time?'09:00':e.time));d.setMinutes(d.getMinutes()-m);const hm=d.toTimeString().slice(0,5);return 'Reminder '+(fmt(d)===e.date?hm:d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+' '+hm)};
const tr=e=>e.all||!e.time?'All day':e.time+(e.end?'–'+e.end:'');
const byT=(a,b)=>(a.time||'').localeCompare(b.time||'');
let cur=new Date();cur.setDate(1);let sel=fmt(new Date());const EV=[];let uid=0;
function renderCal(){const y=cur.getFullYear(),mo=cur.getMonth(),td=fmt(new Date());$('#mt').textContent=cur.toLocaleDateString(undefined,{month:'long',year:'numeric'});
let h=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>`<div class="wd">${d}</div>`).join('');
for(let i=0;i<cur.getDay();i++)h+='<div class="cell off"></div>';
for(let d=1;d<=new Date(y,mo+1,0).getDate();d++){const ds=fmt(new Date(y,mo,d)),es=EV.filter(e=>e.date===ds).sort(byT);h+=`<div class="cell ${ds===td?'today':''} ${ds===sel?'sel':''}" ondragover="event.preventDefault();this.classList.add('dov')" ondragleave="this.classList.remove('dov')" ondrop="dp(event,'${ds}')" onclick="openEv(null,'${ds}')"><b>${d}</b>${es.slice(0,2).map(e=>`<span class="ev t-${e.type}" draggable="true" ondragstart="dg(event,${e.id})" onclick="event.stopPropagation();openEv(${e.id})">${esc(e.title)}</span>`).join('')}${es.length>2?`<span class="more">+${es.length-2} more</span>`:''}</div>`}
$('#cal').innerHTML=h;
const L=new Date(sel+'T00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});$('#dh').textContent=L;
const ds=EV.filter(e=>e.date===sel).sort(byT);$('#dl').innerHTML=ds.length?ds.map(e=>`<li class="it"><span class="ev t-${e.type}" style="margin:0;cursor:pointer" onclick="openEv(${e.id})">${esc(e.title)}</span><small>${tr(e)}${e.loc?' · '+esc(e.loc):''}<br>${rem(e)}</small><button class="chip" style="padding:2px 8px" onclick="del(${e.id})" aria-label="Delete">×</button></li>`).join(''):'<p class="muted">Nothing on this day.</p>';
const up=EV.filter(e=>e.date>=td).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''))).slice(0,5);
$('#up').innerHTML=up.length?up.map(e=>`<li class="it"><span>${esc(e.title)}</span><small>${new Date(e.date+'T00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}<br>${rem(e)}</small></li>`).join(''):'<p class="muted">Add a class or deadline to see reminders.</p>'}
function pick(d){if(!d)return;sel=d;const x=new Date(d+'T00:00');cur=new Date(x.getFullYear(),x.getMonth(),1);renderCal()}
function mon(d){cur=d?new Date(cur.getFullYear(),cur.getMonth()+d,1):new Date(new Date().getFullYear(),new Date().getMonth(),1);if(!d)sel=fmt(new Date());renderCal()}
let editId=null,etyp='class',rmT=false;const TP=[['class','Class'],['assignment','Assignment'],['deadline','Exam'],['goal','Goal']];
function setTp(t){etyp=t;$('#etp').innerHTML=TP.map(x=>`<button class="${x[0]===t?'on':''}" onclick="setTp('${x[0]}')">${x[1]}</button>`).join('');if(!rmT)$('#erm').value=DR[t]}
function eAll(){const a=$('#eal').checked;$('#et').disabled=$('#ee').disabled=a}
function openEv(id,d){editId=id;const e=id!=null?EV.find(x=>x.id===id):null;rmT=!!e;$('#ehd').textContent=e?'Edit event':'New event';$('#etl').value=e?e.title:'';$('#ed').value=e?e.date:(d||sel);$('#et').value=e?e.time||'':'09:00';$('#ee').value=e?e.end||'':'10:00';$('#eal').checked=e?!!e.all:false;$('#elc').value=e&&e.loc||'';$('#enn').value=e&&e.note||'';$('#ere').value='0';$('#ere').disabled=!!e;setTp(e?e.type:'class');if(e){const m=dr(e);$('#erm').value=m==null?'':m}eAll();$('#edel').hidden=!e;$('#eov').classList.add('on');setTimeout(()=>$('#etl').focus(),30)}
function closeEv(){$('#eov').classList.remove('on')}
function saveEv(){const all=$('#eal').checked,o={title:$('#etl').value.trim()||'(No title)',type:etyp,date:$('#ed').value||sel,time:all?'':$('#et').value,end:all?'':$('#ee').value,all,loc:$('#elc').value.trim(),note:$('#enn').value.trim(),rem:$('#erm').value===''?null:+$('#erm').value};
if(editId!=null)Object.assign(EV.find(x=>x.id===editId),o);else{const n=+$('#ere').value||1;for(let k=0;k<n;k++){const x=new Date(o.date+'T00:00');x.setDate(x.getDate()+7*k);EV.push({...o,id:uid++,date:fmt(x)})}}
closeEv();pick(o.date)}
function delEv(){if(editId!=null)del(editId);closeEv()}
function del(i){EV.splice(EV.findIndex(e=>e.id===i),1);renderCal()}
function dg(ev,i){ev.dataTransfer.setData('text/plain',i);ev.dataTransfer.effectAllowed='move'}
function dp(ev,d){ev.preventDefault();const e=EV.find(x=>x.id==ev.dataTransfer.getData('text/plain'));if(e){e.date=d;sel=d;renderCal()}}
async function importTT(f){const m=$('#imsg');if(!f)return;if(!hasKey(CONFIG.AI_KEY)){m.textContent=f.name+' received. Add your AI key in script.js to read timetables automatically.';return}if(!usePro())return;m.textContent='Reading your timetable…';try{const t=await askAI('Read this class timetable. Return ONLY a JSON array of objects like {"title":"BIO 101","day":"Mon","start":"09:00"} using Mon, Tue, Wed, Thu or Fri and 24-hour times. No other text.',await b64(f));const L=JSON.parse(unfence(t)),D=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];L.forEach(c=>{const x=new Date();x.setDate(x.getDate()+((D.indexOf(c.day)-x.getDay()+7)%7));for(let k=0;k<12;k++){const y=new Date(x);y.setDate(y.getDate()+7*k);EV.push({id:uid++,title:c.title,type:'class',date:fmt(y),time:c.start})}});renderCal();m.textContent='Added '+L.length+' classes, repeating for 12 weeks.'}catch(e){m.textContent='Couldn’t read that timetable. Try a clearer image.'}}
const dz=$('#dz');['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('over')}));['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('over')}));dz.addEventListener('drop',e=>importTT(e.dataTransfer.files[0]));
renderCal();

/* meals */

let md='cook';const MD=[['cook','Cook'],['order','Order in'],['quick','Quick bite']];
function setMd(m){md=m;$('#seg').innerHTML=MD.map(x=>`<button class="${x[0]===m?'on':''}" onclick="setMd('${x[0]}')">${x[1]}</button>`).join('');$('#mi').hidden=m!=='cook';$('#mr').hidden=true}setMd('cook');
async function meal(){const p=`Mode: ${md}. Ingredients: ${$('#mi').value||'none'}. Cuisine: ${$('#mc').value||'any'}. Diet: ${$('#mdi').value||'any'}. Budget: ${$('#mbd').value||'any'}. Time: ${$('#mtm').value||'any'}. Kitchen: ${$('#mkt').value||'any'}. Suggest 3 simple ideas for a university student.`;const r=$('#mr');r.hidden=false;r.textContent='Thinking…';try{if(hasKey(CONFIG.AI_KEY)&&!usePro()){r.hidden=true;return}const t=await askAI(p);r.textContent=t||'Add your AI key in script.js to get meal ideas.'}catch(e){r.textContent='Couldn’t reach the AI. Try again.'}}

/* review scheduler */

const R=[];
function addExam(){const t=$('#rt').value.trim(),d=$('#rd').value;if(!t||!d)return;const ex=new Date(d+'T00:00'),n=new Date();n.setHours(0,0,0,0);[14,7,3,1].forEach(k=>{const x=new Date(ex);x.setDate(x.getDate()-k);if(x>=n)R.push({t,x,k,done:false})});R.sort((a,b)=>a.x-b.x);$('#rt').value='';renderRev()}
function renderRev(){$('#rev').innerHTML=R.map((r,i)=>`<li class="it ${r.done?'d':''}"><input type="checkbox" ${r.done?'checked':''} onchange="R[${i}].done=this.checked;renderRev()"><span>${esc(r.t)}</span><small>${r.x.toLocaleDateString(undefined,{month:'short',day:'numeric'})}<br>${r.k} day${r.k>1?'s':''} before</small></li>`).join('');$('#revE').hidden=R.length>0}renderRev();

/* checklist */

const C={};
function renderCk(){$('#ck').innerHTML=Object.keys(C).map(c=>`<h3 style="margin-top:12px">${esc(c)}</h3><ul>${C[c].map((x,i)=>`<li class="it ${x.d?'d':''}"><input type="checkbox" ${x.d?'checked':''} onchange="C['${esc(c).replace(/'/g,'')}'][${i}].d=this.checked;renderCk()"><span>${esc(x.t)}</span></li>`).join('')}</ul>`).join('')||'<p class="muted">No readings yet.</p>'}
function addCk(){const c=$('#cc').value.trim().replace(/['"]/g,''),t=$('#ci').value.trim();if(!c||!t)return;(C[c]=C[c]||[]).push({t,d:false});$('#ci').value='';renderCk()}renderCk();

/* habits */

const H=[];
function renderHab(){$('#ht').innerHTML='<tr><th></th>'+['M','T','W','T','F','S','S'].map(d=>`<th>${d}</th>`).join('')+'</tr>'+H.map((h,i)=>`<tr><td>${esc(h.n)}</td>${h.d.map((v,j)=>`<td><input type="checkbox" ${v?'checked':''} aria-label="Day ${j+1}" onchange="H[${i}].d[${j}]=this.checked"></td>`).join('')}</tr>`).join('')}
function addHab(){const n=$('#hn').value.trim();if(!n)return;H.push({n,d:Array(7).fill(false)});$('#hn').value='';renderHab()}renderHab();

/* auth + profile (mock: replace with Firebase) */

let user=null,m='up';const SW=[['#dce6f6','#e6edf8'],['#e6edf8','#dce6f6'],['#dce6f6','#a8bfe4'],['#e6edf8','#c3d3ee'],['#f1f5fc','#e6edf8'],['#a8bfe4','#f4f7fc']];
const DEF='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#3a4256" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>';
function paint(el,big){const u=user,a=u&&u.av;el.style.background='';el.innerHTML=!u?DEF:a&&a.src?`<img src="${a.src}" alt="">`:(u.name[0]||'?').toUpperCase();if(u&&!(a&&a.src)){const c=SW[(a&&a.i)||0];el.style.background=`linear-gradient(135deg,${c[0]},${c[1]})`}}
let pe_=false;function renderAv(){rInfo();paint($('#av'));$('#sws').innerHTML=user?[...SW.keys()].map(i=>`<button class="sw ${user.av&&user.av.i===i&&!user.av.src?'on':''}" style="background:linear-gradient(135deg,${SW[i][0]},${SW[i][1]})" onclick="setAv({i:${i}})" aria-label="Color ${i+1}">${esc((user.name[0]||'?').toUpperCase())}</button>`).join(''):'';$('#pn').textContent=user?'Signed in as '+user.name+'. Pick a look and keep your shortcuts handy.':''}
function setAv(a){user.av=a;saveUser();renderAv()}
function photo(f){if(!f)return;const r=new FileReader();r.onload=()=>setAv({src:r.result});r.readAsDataURL(f)}
function avClick(){user?go('profile'):open_()}
function start(){user?go('transition'):open_()}
function mode(x){m=x;$('#an').hidden=x!=='up';$('#ot').textContent=x==='up'?'Get started with AZCEND':'Welcome back';$('#os').textContent=x==='up'?'Create your account to save your calendar and habits.':'Log in to pick up where you left off.';$('#ob').textContent=x==='up'?'Get started':'Log in';$('#osw').textContent=x==='up'?'I already have an account':'Create an account'}
function open_(){mode('up');$('#ov').classList.add('on')}function shut(){$('#ov').classList.remove('on')}
function auth(){const e=$('#ae').value.trim();if(!e)return;const p=LS.get('azcend_prof_'+e,{});user={name:p.name||$('#an').value.trim()||e.split('@')[0],email:e,info:p.info,av:p.av||{i:0}};const guest=SS.slice();SS=LS.get('azcend_hist_'+e,[]).concat(guest);saveSS();saveUser();shut();renderAv();rStats();go('profile')}
function logout(){LS.del('azcend_cur');user=null;SS=[];renderAv();rStats();go('home')}
renderAv();

/* networking */

const TH=['Social','Career','Sports','Arts','Wellness','Academic'];$('#ft').innerHTML='<option value="">All themes</option>'+TH.map(t=>`<option>${t}</option>`).join('');$('#nh').innerHTML=$('#kt').innerHTML=TH.map(t=>`<option>${t}</option>`).join('');
const NE=[],cs=new Set(),COM=[];let nid=0;const dOff=n=>{const d=new Date();d.setDate(d.getDate()+n);return fmt(d)};
const SG=[['Welcome Week Mixer',3,'18:00','Student Union Hall','Social','Student Union','Free'],['Career Fair Prep Night',6,'17:30','Library Room 204','Career','Career Centre','Free'],['Intramural Volleyball Signup',9,'12:00','Rec Centre','Sports','Campus Rec','$10']],SI=[['Open Mic Night',4,'19:30','Café Commons','Arts','Music Society','Free'],['Sunrise Yoga on the Quad',7,'08:00','Main Quad','Wellness','Wellness Club','Free'],['Board Game Café',11,'16:00','Residence Lounge','Social','Games Club','$3']];

/* TODO: replace conn() with real Gmail / Instagram sign-in and event parsing on your backend */

function conn(s){const b=s==='Gmail'?$('#bg'):$('#bi');if(cs.has(s)){cs.delete(s);for(let i=NE.length;i--;)if(NE[i].src===s&&NE[i].sample)NE.splice(i,1);b.textContent='Connect '+s;$('#cmsg').textContent=s+' disconnected.'}else{cs.add(s);(s==='Gmail'?SG:SI).forEach(a=>NE.push({id:nid++,title:a[0],date:dOff(a[1]),time:a[2],place:a[3],theme:a[4],comm:a[5],cost:a[6],src:s,sample:true}));b.textContent=s+' connected · Disconnect';$('#cmsg').textContent=s+' linked. Showing sample events until your real feed syncs.'}rEv()}
function rEv(){const q=$('#fs').value.toLowerCase(),t=$('#ft').value,L=NE.filter(e=>(!t||e.theme===t)&&(!q||(e.title+e.place+e.comm).toLowerCase().includes(q))).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
$('#evt').innerHTML='<tr><th>Event</th><th>When</th><th>Where</th><th>Theme</th><th>Community</th><th>Cost</th><th>Source</th><th></th></tr>'+(L.length?L.map(e=>`<tr><td><b>${esc(e.title)}</b>${e.sample?' <span class="pill" style="margin:0;font-size:.65rem">sample</span>':''}</td><td>${new Date(e.date+'T00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}${e.time?', '+e.time:''}</td><td>${esc(e.place||'TBA')}</td><td><span class="pill y" style="margin:0">${esc(e.theme)}</span></td><td>${esc(e.comm||'-')}</td><td>${esc(e.cost||'-')}</td><td>${esc(e.src)}</td><td><button class="btn s" ${e.added?'disabled':''} onclick="toCal(${e.id})">${e.added?'Added':'Add to calendar'}</button></td></tr>`).join(''):'<tr><td colspan="8" class="muted" style="padding:28px 12px">No events yet. Connect Gmail or Instagram, or add one below.</td></tr>')}
function toCal(i){const e=NE.find(x=>x.id===i);if(!e)return;e.added=true;EV.push({id:uid++,title:e.title,type:'goal',date:e.date,time:e.time});renderCal();rEv()}
function addNet(){const t=$('#nt').value.trim(),d=$('#nd').value;if(!t||!d)return;NE.push({id:nid++,title:t,date:d,time:$('#nm').value,place:$('#np').value.trim(),theme:$('#nh').value,comm:$('#nc').value.trim(),cost:'',src:'Manual'});$('#nt').value='';rEv()}
async function readNews(){const t=$('#pt').value.trim(),m=$('#nmsg');if(!t)return;if(!hasKey(CONFIG.AI_KEY)){m.textContent='Add your AI key in script.js to read newsletters. You can add events by hand for now.';return}if(!usePro())return;m.textContent='Reading…';try{const r=await askAI('Extract events as a JSON array of {title,date(YYYY-MM-DD),time(HH:MM),place,theme,comm,cost} from: '+t);JSON.parse(unfence(r)).forEach(a=>NE.push({id:nid++,src:'Newsletter',theme:'Social',...a}));m.textContent='Events added.';rEv()}catch(e){m.textContent='Couldn’t read that one. Try again.'}}
rEv();
const IN={Gaming:['Games club or esports society','Join a casual game night'],Music:['Music society or open mic','Go to one jam or concert'],Sports:['Intramurals and rec leagues','Try a drop-in session'],Art:['Art or film club','Attend a workshop'],Coding:['Hackathons and coding clubs','Go to a beginner meeting'],Fitness:['Run club or gym buddies','Join a group class'],Food:['Cooking or potluck groups','Host a small dinner'],Volunteering:['Service and charity clubs','Pick one shift to try'],Dance:['Dance crew or social','Drop in on an open class'],Study:['Study groups by course','Invite two classmates']},pk=new Set();
function rInt(){$('#ints').innerHTML=Object.keys(IN).map(k=>`<button class="btn ${pk.has(k)?'':'s'}" onclick="tg('${k}')">${k}</button>`).join('');$('#cr').innerHTML=[...pk].map(k=>`<li class="it" style="align-items:flex-start;flex-direction:column;gap:2px"><b>${k}</b><span class="muted">${IN[k][0]}. First step: ${IN[k][1]}.</span></li>`).join('')}
function tg(k){pk.has(k)?pk.delete(k):pk.add(k);rInt()}rInt();
const IC=['What’s the best thing you’ve eaten on campus so far?','Which class are you most (or least) excited about?','What would you do with a free Saturday?','What show or game are you into right now?','What’s one thing you wish you’d known before move-in?','Coffee, tea, or neither?'];
function ice(){const r=$('#ib');r.hidden=false;r.textContent=IC[Math.floor(Math.random()*IC.length)]}
function addCom(){const n=$('#kn').value.trim();if(!n)return;COM.push({n,t:$('#kt').value,b:$('#kb').value.trim()});$('#kn').value=$('#kb').value='';rCom()}
function rCom(){$('#kl').innerHTML=COM.map((c,i)=>`<li class="it" style="flex-wrap:wrap"><div><b>${esc(c.n)}</b> <span class="pill" style="margin:0 0 0 6px">${esc(c.t)}</span><div class="muted">${esc(c.b||'No description yet')}</div></div><button class="btn s" style="margin-left:auto" onclick="inv(${i},this)">Copy invite</button></li>`).join('')}
function inv(i,b){const t='Join “'+COM[i].n+'” on AZCEND';try{navigator.clipboard.writeText(t)}catch(e){}b.textContent='Copied'}
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15});document.querySelectorAll('.rv').forEach(x=>io.observe(x));

/* grocery list */

const GL=[];
function addG(){const v=$('#gi').value.trim();if(!v)return;GL.push({t:v,d:false});$('#gi').value='';rG()}
function rG(){$('#gl').innerHTML=GL.map((g,i)=>`<li class="it ${g.d?'d':''}"><input type="checkbox" ${g.d?'checked':''} onchange="GL[${i}].d=this.checked;rG()"><span>${esc(g.t)}</span><button class="chip" style="padding:2px 8px;margin-left:auto" onclick="GL.splice(${i},1);rG()" aria-label="Remove">×</button></li>`).join('')||'<p class="muted">Your list is empty.</p>'}rG();

/* map (Geoapify + Leaflet) */

const PL=[],enc=encodeURIComponent,GK=()=>CONFIG.GEOAPIFY_KEY;
const CATS={Groceries:'commercial.supermarket,commercial.convenience',Coffee:'catering.cafe',Food:'catering.restaurant,catering.fast_food',Pharmacy:'healthcare.pharmacy',Gym:'sport.fitness',Library:'education.library',Transit:'public_transport',Banks:'service.financial.bank'};
const KW={Groceries:/grocer|supermarket|food store|market/i,Coffee:/coffee|cafe|café|tea/i,Food:/food|restaurant|eat|lunch|dinner|pizza|takeout/i,Pharmacy:/pharm|drug|medicine/i,Gym:/gym|fitness|workout/i,Library:/librar|study/i,Transit:/\bbus\b|transit|train|subway|station/i,Banks:/bank|atm/i};
let MAP=null,me=null,meMk=null,layer=null,found=[],cat='',curP=null;
const dist=(a,b)=>{const R=6371e3,t=x=>x*Math.PI/180,dl=t(b.lat-a.lat),dn=t(b.lon-a.lon),h=Math.sin(dl/2)**2+Math.cos(t(a.lat))*Math.cos(t(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
const fd=m=>m<1000?Math.round(m/10)*10+' m':(m/1000).toFixed(1)+' km';
const wlk=m=>{const n=Math.max(1,Math.round(m/80));return (n<60?n+' min':Math.floor(n/60)+' h '+n%60+' min')+' walk'};
async function geo(path){if(!hasKey(GK()))throw new Error('nokey');const r=await fetch('https://api.geoapify.com/'+path+(path.includes('?')?'&':'?')+'apiKey='+GK());if(!r.ok)throw new Error('geo');return r.json()}
function initMap(){if(!window.L){$('#mmsg').textContent='The map library didn’t load. Check your connection.';return}
if(!MAP){MAP=L.map('map').setView([20,0],2);const k=GK(),ok=hasKey(k);L.tileLayer(ok?'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey='+k:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:(ok?'© Geoapify, ':'')+'© OpenStreetMap contributors'}).addTo(MAP);layer=L.layerGroup().addTo(MAP);PL.forEach(pin);if(!ok)$('#mmsg').textContent='Add your Geoapify key in script.js to turn on search and nearby places.'}
setTimeout(()=>MAP.invalidateSize(),60)}
function pin(p){if(MAP&&p.lat!=null)L.marker([p.lat,p.lon]).addTo(MAP).bindPopup('<b>'+esc(p.n)+'</b><br>'+esc(p.a))}
function locate(cb){const m=$('#mmsg');if(!navigator.geolocation){m.textContent='Location isn’t available in this browser.';return}m.textContent='Finding you…';
navigator.geolocation.getCurrentPosition(p=>{me={lat:p.coords.latitude,lon:p.coords.longitude};m.textContent='Location found.';initMap();if(MAP){MAP.setView([me.lat,me.lon],14);if(meMk)meMk.remove();meMk=L.circleMarker([me.lat,me.lon],{radius:8,color:'#fff',weight:3,fillColor:'#5681c4',fillOpacity:1}).addTo(MAP).bindPopup('You are here')}if(typeof cb==='function')cb()},()=>{m.textContent='Location is off. Allow it in your browser to see distances.'})}
async function mapSearch(){const q=$('#mq').value.trim();if(!q)return;initMap();if(!hasKey(GK())){$('#mmsg').textContent='Add your Geoapify key in script.js to turn on search.';return}
const c=Object.keys(KW).find(k=>KW[k].test(q));if(c)return nearby(c);await place(q)}
async function place(q){const m=$('#mmsg');m.textContent='Searching…';try{const d=await geo('v1/geocode/search?format=json&limit=1&text='+enc(q)+(me?'&bias=proximity:'+me.lon+','+me.lat:''));const r=d.results&&d.results[0];if(!r){m.textContent='No match found. Try a fuller address.';return}m.textContent='';showPlace({n:r.name||r.address_line1||q,a:r.formatted,lat:r.lat,lon:r.lon})}catch(e){m.textContent='Search failed. Check your Geoapify key.'}}
async function showPlace(p,keep){curP=p;if(!keep)layer.clearLayers();L.marker([p.lat,p.lon]).addTo(layer).bindPopup('<b>'+esc(p.n)+'</b><br>'+esc(p.a)).openPopup();MAP.flyTo([p.lat,p.lon],16);
let dh='Turn on location to see how far this is.';const gd='https://www.google.com/maps/dir/?api=1&'+(me?'origin='+me.lat+','+me.lon+'&':'')+'destination='+p.lat+','+p.lon+'&travelmode=walking';
const draw=()=>{$('#minfo').innerHTML=`<div class="info"><b>${esc(p.n)}</b><div class="muted">${esc(p.a)}</div><div class="dist">${dh}</div><div class="row" style="margin:12px 0 0"><button class="chip" onclick="saveCur()">Save place</button><a class="xl" href="${gd}" target="_blank" rel="noopener">Directions</a></div></div>`};
if(me){const d=dist(me,p);dh=fd(d)+' away · '+wlk(d)+' (straight line)';draw();try{const r=await geo('v1/routing?waypoints='+me.lat+','+me.lon+'|'+p.lat+','+p.lon+'&mode=walk'),q=r.features[0].properties;dh=fd(q.distance)+' · '+Math.max(1,Math.round(q.time/60))+' min walk'}catch(e){}}
draw()}
function saveCur(){if(!curP)return;PL.push({n:curP.n,c:'Other',a:curP.a,lat:curP.lat,lon:curP.lon});pin(PL[PL.length-1]);rPl()}
async function nearby(c){const m=$('#mmsg');initMap();if(!hasKey(GK())){m.textContent='Add your Geoapify key in script.js to turn on nearby search.';return}if(!me)return locate(()=>nearby(c));cat=c;m.textContent='Searching nearby…';
try{const d=await geo('v2/places?categories='+CATS[c]+'&filter=circle:'+me.lon+','+me.lat+',3000&bias=proximity:'+me.lon+','+me.lat+'&limit=30');
found=d.features.map(f=>{const q=f.properties;return{n:q.name||q.address_line1||c,a:q.formatted||q.address_line2||'',lat:q.lat,lon:q.lon,d:q.distance!=null?q.distance:dist(me,{lat:q.lat,lon:q.lon}),h:q.opening_hours||''}}).filter(x=>x.lat!=null).sort((a,b)=>a.d-b.d);m.textContent='';drawFound();openRes()}catch(e){m.textContent='Nearby search failed. Check your Geoapify key.'}}
function drawFound(){layer.clearLayers();found.forEach(p=>L.marker([p.lat,p.lon]).addTo(layer).bindPopup('<b>'+esc(p.n)+'</b><br>'+fd(p.d)));if(found.length)MAP.fitBounds(L.latLngBounds(found.map(p=>[p.lat,p.lon]).concat([[me.lat,me.lon]])),{padding:[40,40]})}
function openRes(){const n=found.length;$('#rtt').textContent=n?n+' '+cat.toLowerCase()+' spots near you':'Nothing found nearby';$('#rbd').innerHTML=n?`<p class="muted" style="margin:10px 0 4px">Want a list with distance and details?</p><div class="row"><button class="btn" onclick="listRes()">Show list</button><button class="btn g" onclick="closeRes()">Just show on map</button></div>`:'<p class="muted" style="margin-top:10px">Try another category or move the map.</p>';$('#rov').classList.add('on')}
function listRes(){$('#rbd').innerHTML='<div class="rlist">'+found.map((p,i)=>`<div class="ritem"><div><b>${esc(p.n)}</b><div class="muted">${esc(p.a)}</div>${p.h?`<div class="muted">${esc(p.h)}</div>`:''}</div><div class="rr"><div class="dist">${fd(p.d)}</div><div class="muted">${wlk(p.d)}</div><div class="row" style="margin:8px 0 0;gap:6px;justify-content:flex-end"><button class="chip" style="padding:4px 10px" onclick="goRes(${i})">Map</button><button class="chip" style="padding:4px 10px" onclick="saveRes(${i})">Save</button></div></div></div>`).join('')+'</div>'}
function goRes(i){closeRes();showPlace(found[i],true)}
function saveRes(i){const p=found[i];PL.push({n:p.n,c:'Store',a:p.a,lat:p.lat,lon:p.lon});pin(PL[PL.length-1]);rPl()}
function closeRes(){$('#rov').classList.remove('on')}
async function addPl(){const n=$('#pnm').value.trim(),a=$('#pad').value.trim();if(!n||!a)return;const p={n,c:$('#pcat').value,a};if(hasKey(GK())){try{const d=await geo('v1/geocode/search?format=json&limit=1&text='+enc(a)),r=d.results&&d.results[0];if(r){p.lat=r.lat;p.lon=r.lon}}catch(e){}}PL.push(p);pin(p);$('#pnm').value=$('#pad').value='';rPl()}
function showP(i){const p=PL[i];initMap();if(p.lat!=null&&MAP)showPlace(p);else $('#mmsg').textContent='Add your Geoapify key to place this on the map.'}
function rPl(){const o=PL.map((p,i)=>`<option value="${i}">${esc(p.n)}</option>`).join('')||'<option value="">Save a place first</option>';['#gfr','#gto'].forEach(s=>{const v=$(s).value;$(s).innerHTML=o;if(v)$(s).value=v});
$('#pls').innerHTML=PL.map((p,i)=>`<li class="it" style="flex-wrap:wrap"><div><b>${esc(p.n)}</b> <span class="pill" style="margin:0 0 0 6px">${esc(p.c)}</span><div class="muted">${esc(p.a)}</div></div><button class="chip" style="margin-left:auto;padding:5px 12px" onclick="showP(${i})">Show</button><button class="chip" style="padding:2px 8px" onclick="PL.splice(${i},1);rPl()" aria-label="Remove">×</button></li>`).join('')||'<p class="muted">No saved places yet.</p>';rLink()}
function rLink(){const f=PL[+$('#gfr').value],t=PL[+$('#gto').value];$('#grt').href=f&&t?'https://www.google.com/maps/dir/?api=1&origin='+enc(f.a)+'&destination='+enc(t.a)+'&travelmode=walking':'#'}
function rGap(){$('#gcl').innerHTML=EV.filter(e=>e.type==='class'&&e.time&&e.date>=fmt(new Date())).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).map(e=>`<option value="${e.id}">${esc(e.title)} · ${e.date} ${e.time}</option>`).join('')||'<option value="">Add a class on the calendar first</option>';rLink()}
function gap(){const e=EV.find(x=>x.id==$('#gcl').value),w=+$('#gwk').value||10,t=PL[+$('#gto').value],m=$('#gmsg');if(!e){m.textContent='Add a class with a time on your calendar first.';return}const [h,mi]=e.time.split(':').map(Number),tot=Math.max(0,h*60+mi-w-5),hh=String(Math.floor(tot/60)).padStart(2,'0')+':'+String(tot%60).padStart(2,'0');EV.push({id:uid++,title:'Leave for '+(t?t.n:e.title)+' ('+w+' min walk)',type:'goal',date:e.date,time:hh});renderCal();m.textContent='Reminder added for '+hh+' on '+e.date+'.'}
$('#mchips').innerHTML=Object.keys(CATS).map(c=>`<button class="btn s" onclick="nearby('${c}')">${c}</button>`).join('');rPl();

/* student info */

function rInfo(){if(pe_&&$('#pu'))return;const i=(user&&user.info)||{};$('#pe').textContent=pe_?'Save':'Edit';
$('#pinfo').innerHTML=pe_?`<div class="row"><input id="pu" placeholder="University" value="${esc(i.u||'')}" style="flex:1;min-width:200px"><select id="py">${['Year 1','Year 2','Year 3','Year 4','Year 5+','Graduate'].map(y=>`<option ${i.y===y?'selected':''}>${y}</option>`).join('')}</select><input id="ps" placeholder="Student ID" value="${esc(i.s||'')}"></div><div class="row"><input id="pb" placeholder="A short description about you" value="${esc(i.b||'')}" style="flex:1" maxlength="160"></div>`:`<div class="grid g3" style="gap:20px"><div><div class="muted">University</div><b>${esc(i.u||'Not set')}</b></div><div><div class="muted">Year</div><b>${esc(i.y||'Not set')}</b></div><div><div class="muted">Student ID</div><b>${i.s?'•••• '+esc(i.s.slice(-4)):'Not set'}</b></div></div><p style="margin-top:20px">${esc(i.b||'Add a short description about yourself.')}</p>`}
function pedit(){if(!user)return;if(pe_){user.info={u:$('#pu').value.trim(),y:$('#py').value,s:$('#ps').value.trim(),b:$('#pb').value.trim()};pe_=false;saveUser()}else pe_=true;rInfo()}

/* accounts, plans, saved history (local stand-in: swap for Firebase / your database) */

const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
function saveSS(){if(user)LS.set('azcend_hist_'+user.email,SS)}
function saveUser(){if(!user)return;LS.set('azcend_prof_'+user.email,{name:user.name,info:user.info,av:user.av});LS.set('azcend_cur',user.email)}
const FREE_TRIES=5;let plan=LS.get('azcend_plan','free'),used=LS.get('azcend_used',0),billing='monthly';
const triesLeft=()=>Math.max(0,FREE_TRIES-used);
function updPlan(){$('#planb').textContent=plan==='pro'?'Pro':'Free · '+triesLeft()+' left'}
function usePro(){if(plan==='pro')return true;if(used>=FREE_TRIES){openPlans('You’ve used all '+FREE_TRIES+' free tries.');return false}used++;LS.set('azcend_used',used);updPlan();return true}
function setBill(b){billing=b;$('#pbill').innerHTML=[['monthly','Monthly'],['yearly','Yearly · best value']].map(x=>`<button class="${x[0]===b?'on':''}" onclick="setBill('${x[0]}')">${x[1]}</button>`).join('');$('#pprice').innerHTML=b==='monthly'?CONFIG.PRICE_MONTHLY+'<small> / month</small>':CONFIG.PRICE_YEARLY+'<small> / year</small>'}
function openPlans(msg){$('#pmsg').textContent=msg||(plan==='pro'?'You’re on Pro.':'You have '+triesLeft()+' of '+FREE_TRIES+' free tries left.');$('#pnote').textContent='';setBill(billing);$('#pov').classList.add('on')}
function closePlans(){$('#pov').classList.remove('on')}
function upgrade(){if(CONFIG.CHECKOUT_URL){window.open(CONFIG.CHECKOUT_URL+(CONFIG.CHECKOUT_URL.includes('?')?'&':'?')+'plan='+billing,'_blank','noopener')}else $('#pnote').textContent='Checkout isn’t connected yet. Add your payment link in script.js (CONFIG.CHECKOUT_URL).'}
function welcome(){let seen=null;try{seen=sessionStorage.getItem('azcend_w')}catch(e){}if(seen||plan==='pro')return;try{sessionStorage.setItem('azcend_w','1')}catch(e){}$('#wtx').textContent='You’re on the Free plan: '+triesLeft()+' of '+FREE_TRIES+' tries left for premium features. Study sessions, AI timetable import, AI meal ideas and newsletter reading each use one try.';$('#wov').classList.add('on')}
setTimeout(welcome,700);

/* study sessions */

const SMT=[{n:'Active recall',h:'Self-test after each lecture',p:['Close your notes. Write everything you remember about your topic.','Open your notes and mark what you missed.','Turn the gaps into questions and answer them without looking.']},{n:'Spaced repetition',h:'Review notes (spaced)',p:['Review what you covered last time, without looking first.','Read today’s material actively. Highlight only the key ideas.','Write three questions to answer at your next review.']},{n:'Teach it back',h:'Explain one idea out loud',p:['Pick one concept and explain it out loud with no notes.','Note where you stumbled or fell back on jargon.','Check your notes, then explain it again, simpler.']}];
let ses=null,CUR=null,SS=[];
const fm=x=>{x=Math.round(x);const h=Math.floor(x/3600),m=Math.floor(x%3600/60),sc=x%60;return h?h+' h '+m+' min':m?m+' min'+(sc?' '+sc+' s':''):sc+' s'};
const hms=x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(Math.floor(x%60)).padStart(2,'0');
const LOCK='main,nav,footer,.cbtn,.cpan';
function beep(){try{const c=new (window.AudioContext||window.webkitAudioContext)(),o=c.createOscillator(),g=c.createGain();o.frequency.value=660;g.gain.setValueAtTime(.001,c.currentTime);g.gain.exponentialRampToValueAtTime(.15,c.currentTime+.05);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+.7);o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.7)}catch(e){}}
function openSess(i){$('#sm').textContent=SMT[i].n;$('#sst').dataset.i=i;const r=i===1?R.find(x=>!x.done):null;$('#stp').value=r?r.t:'';$('#sov').classList.add('on');setTimeout(()=>$('#stp').focus(),30)}
function startSess(){if(!usePro()){$('#sov').classList.remove('on');return}const i=+$('#sst').dataset.i,f=+$('#sfo').value*60,b=+$('#sre').value*60,n=+$('#sro').value,now=Date.now();$('#sov').classList.remove('on');
ses={i,topic:$('#stp').value.trim(),f,b,n,r:1,phase:'focus',left:0,fs:0,rs:0,away:null,added:0,last:now,end:now+f*1000};
document.querySelectorAll(LOCK).forEach(e=>e.inert=true);document.body.style.overflow='hidden';$('#cpan').hidden=true;$('#fov').hidden=false;drawF();ses.iv=setInterval(tick,250);beep();try{const d=document.documentElement;if(d.requestFullscreen)d.requestFullscreen().catch(()=>{})}catch(e){}}
function tick(){if(!ses)return;const now=Date.now();if(ses.away!=null){ses.last=now;return}const dt=(now-ses.last)/1000;ses.last=now;if(ses.phase==='focus')ses.fs+=dt;else ses.rs+=dt;const rem=Math.max(0,Math.ceil((ses.end-now)/1000));if(rem<=0)return nextPhase();updF(rem)}
function nextPhase(){if(ses.phase==='focus'){if(ses.r>=ses.n)return finish();ses.phase='rest';ses.end=Date.now()+ses.b*1000}else{ses.r++;ses.phase='focus';ses.end=Date.now()+ses.f*1000}ses.last=Date.now();beep();drawF()}
function drawF(){const m=SMT[ses.i],foc=ses.phase==='focus',done=foc?ses.r-1:ses.r;
$('#fin').innerHTML=`<div class="fl-top"><span class="yr">${m.n}</span>${ses.topic?`<span class="muted">${esc(ses.topic)}</span>`:''}</div><div class="fl-ph">${foc?'Focus':'Brain rest'}</div><div class="fl-t" id="flt">00:00</div><div class="fl-bar"><i id="flb"></i></div><div class="fl-el" id="fle"></div><p class="fl-g" id="flg"></p><div class="fl-warn" id="flw" hidden></div><div class="fl-dots" aria-label="Round ${ses.r} of ${ses.n}">${Array.from({length:ses.n},(_,k)=>`<i class="${k<done?'d':(foc&&k===done?'c':'')}"></i>`).join('')}</div><button class="fl-end" onclick="endEarly(this)">End session</button>`;
updF(Math.max(0,Math.ceil((ses.end-Date.now())/1000)))}
function updF(rem){const foc=ses.phase==='focus',tot=foc?ses.f:ses.b,mm=String(Math.floor(rem/60)).padStart(2,'0')+':'+String(rem%60).padStart(2,'0'),p=SMT[ses.i].p,k=Math.min(2,Math.floor(3*(tot-rem)/tot));
$('#flt').textContent=mm;$('#fle').textContent=foc?'Studied so far '+hms(ses.fs)+(ses.added?' · '+Math.round(ses.added)+' s added':''):'';$('#flb').style.width=(100*(tot-rem)/tot)+'%';document.title=mm+' · AZCEND';
$('#flg').innerHTML=foc?`<b>Step ${k+1} of 3</b><br>${esc(p[k])}`:'Look away from the screen. Stretch, breathe and drink some water.'}
function endEarly(b){if(b.dataset.c){finish(true);return}b.dataset.c=1;b.textContent='Click again to end and save';setTimeout(()=>{b.dataset.c='';b.textContent='End session'},3000)}
function closeF(){try{if(document.fullscreenElement)document.exitFullscreen()}catch(e){}$('#fov').hidden=true;document.querySelectorAll(LOCK).forEach(e=>e.inert=false);document.body.style.overflow='';document.title='AZCEND | Transition Smart. Step Forward.'}
function finish(early){const s=ses;clearInterval(s.iv);ses=null;if(early&&s.fs<10){closeF();return}
CUR={ts:Date.now(),m:s.i,topic:s.topic,focus:Math.round(s.fs),rest:Math.round(s.rs),rounds:early?(s.phase==='focus'?s.r-1:s.r):s.n,planned:s.n,left:s.left,added:Math.round(s.added),early:!!early};beep();
$('#fin').innerHTML=`<div class="fl-ph">${early?'Session ended':'Session complete'}</div><h2 style="font-size:2rem;margin-top:8px">${SMT[CUR.m].n}${CUR.topic?' · '+esc(CUR.topic):''}</h2><div class="kpis" style="margin:28px 0 12px;width:100%">${[['Focused',fm(CUR.focus)],['Rest',fm(CUR.rest)],['Rounds',CUR.rounds+' of '+CUR.planned],['Left the page',CUR.left+(CUR.left===1?' time':' times')],['Time added',fm(CUR.added)]].map(k=>`<div class="kpi"><div class="muted">${k[0]}</div><b>${k[1]}</b></div>`).join('')}</div><p class="muted">${CUR.left?'Try silencing notifications next time.':'No distractions. Steady work.'}</p><p style="margin-top:24px"><b>How focused did you feel?</b></p><div class="fl-rate">${[1,2,3,4,5].map(n=>`<button onclick="rate(${n})">${n}</button>`).join('')}</div><button class="btn" style="margin-top:28px;padding:14px 38px" onclick="doneSum()">Done</button>`}
function rate(n){CUR.rating=n;document.querySelectorAll('.fl-rate button').forEach((b,i)=>b.classList.toggle('on',i<n))}
function logHabit(i){const h=SMT[i].h;let x=H.find(y=>y.n===h);if(!x){x={n:h,d:Array(7).fill(false)};H.push(x)}x.d[(new Date().getDay()+6)%7]=true;renderHab()}
function doneSum(){SS.push(CUR);saveSS();logHabit(CUR.m);closeF();rStats()}
const dkey=x=>fmt(new Date(x));
function streakInfo(){const m={};SS.forEach(x=>{const k=dkey(x.ts);m[k]=(m[k]||0)+x.focus});let best=0,run=0,prev=null;Object.keys(m).sort().forEach(k=>{const d=new Date(k+'T00:00');run=prev&&Math.round((d-prev)/864e5)===1?run+1:1;best=Math.max(best,run);prev=d});
const c=new Date();c.setHours(0,0,0,0);if(!m[fmt(c)])c.setDate(c.getDate()-1);let cur=0;while(m[fmt(c)]){cur++;c.setDate(c.getDate()-1)}return{m,cur,best,days:Object.keys(m).length}}
function rStreak(){const t=streakInfo(),now=new Date(),mon=new Date(now.getFullYear(),now.getMonth(),now.getDate()-((now.getDay()+6)%7)-77);
$('#stk').innerHTML=[['Current streak',t.cur+(t.cur===1?' day':' days')],['Longest streak',t.best+(t.best===1?' day':' days')],['Active days',t.days]].map(k=>`<div class="kpi"><div class="muted">${k[0]}</div><b>${k[1]}</b></div>`).join('');
let h='';for(let i=0;i<84;i++){const d=new Date(mon);d.setDate(d.getDate()+i);const v=t.m[fmt(d)]||0,l=!v?0:v<600?1:v<1800?2:v<3600?3:4;h+=`<i class="l${l}${d>now?' fut':''}" title="${d.toLocaleDateString(undefined,{month:'short',day:'numeric'})}: ${fm(v)}"></i>`}
$('#heat').innerHTML=h;$('#stnote').textContent=user?'Saved to your account':'Log in to keep your history';return t}
function wkSums(n){const now=new Date(),mon=new Date(now.getFullYear(),now.getMonth(),now.getDate()-((now.getDay()+6)%7)),out=[];for(let i=n-1;i>=0;i--){const a=new Date(mon);a.setDate(a.getDate()-7*i);const b=new Date(a);b.setDate(b.getDate()+7);out.push({d:a,v:SS.filter(x=>x.ts>=a.getTime()&&x.ts<b.getTime()).reduce((q,x)=>q+x.focus,0)})}return out}
function drawGrow(){const W=340,H=170,p=28,w=wkSums(8),mx=Math.max(600,...w.map(x=>x.v)),X=i=>p+i*(W-2*p)/7,Y=v=>H-26-(v/mx)*(H-56),pts=w.map((x,i)=>[X(i),Y(x.v)]),line=pts.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join(' '),area=line+' L'+X(7)+' '+(H-26)+' L'+X(0)+' '+(H-26)+' Z';
$('#grow').innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Weekly focus time"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1ebe0" stop-opacity=".35"/><stop offset="1" stop-color="#f1ebe0" stop-opacity="0"/></linearGradient></defs>${[0,.5,1].map(f=>`<line x1="${p}" x2="${W-p}" y1="${Y(mx*f)}" y2="${Y(mx*f)}" stroke="#2c2636"/>`).join('')}<path d="${area}" fill="url(#gg)"/><path d="${line}" fill="none" stroke="#f1ebe0" stroke-width="2"/>${pts.map((q,i)=>`<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="#c9b6dc"><title>${fm(w[i].v)}</title></circle>`).join('')}${w.map((x,i)=>`<text x="${X(i)}" y="${H-8}" text-anchor="middle">${x.d.getMonth()+1}/${x.d.getDate()}</text>`).join('')}<text x="${p}" y="14">${fm(mx)}</text></svg>`}
function scores(){const n=SS.length;if(!n)return[0,0,0,0,0,0];const tot=SS.reduce((t,x)=>t+x.focus,0),days=new Set(SS.filter(x=>Date.now()-x.ts<14*864e5).map(x=>dkey(x.ts))).size,rt=SS.filter(x=>x.rating),ar=rt.length?rt.reduce((t,x)=>t+x.rating,0)/rt.length:0,dl=SS.reduce((t,x)=>t+x.left,0)/n;return[Math.min(100,tot/360),Math.min(100,days*10),Math.min(100,tot/n/18),ar*20,new Set(SS.map(x=>x.m)).size/3*100,Math.max(0,100-dl*25)]}
function drawRadar(){const L=['Focus time','Consistency','Session length','Focus rating','Variety','Low distraction'],sc=scores(),cx=150,cy=118,R=82,pt=(i,f)=>{const a=-Math.PI/2+i*Math.PI/3;return[cx+Math.cos(a)*R*f,cy+Math.sin(a)*R*f]},ring=f=>L.map((_,i)=>pt(i,f).map(v=>v.toFixed(1)).join(',')).join(' ');
$('#radar').innerHTML=`<svg viewBox="0 0 300 240" width="100%" role="img" aria-label="Skill profile">${[.25,.5,.75,1].map(f=>`<polygon points="${ring(f)}" fill="none" stroke="#2c2636"/>`).join('')}${L.map((_,i)=>{const q=pt(i,1);return`<line x1="${cx}" y1="${cy}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="#2c2636"/>`}).join('')}<polygon points="${sc.map((v,i)=>pt(i,Math.max(.04,v/100)).map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="rgba(241,235,224,.22)" stroke="#f1ebe0" stroke-width="2"/>${L.map((t,i)=>{const q=pt(i,1.2),a=q[0]<cx-4?'end':q[0]>cx+4?'start':'middle';return`<text x="${q[0].toFixed(1)}" y="${(q[1]+3).toFixed(1)}" text-anchor="${a}">${t}</text>`}).join('')}</svg>`}
function rStats(){const n=new Date(),mon=new Date(n.getFullYear(),n.getMonth(),n.getDate()-((n.getDay()+6)%7)),wk=Array(7).fill(0),rt=[];let tot=0;
SS.forEach(x=>{tot+=x.focus;const d=new Date(x.ts);if(d>=mon)wk[(d.getDay()+6)%7]+=x.focus;if(x.rating)rt.push(x.rating)});
const mx=Math.max(1,...wk),ws=wk.reduce((a,b)=>a+b,0),av=rt.length?(rt.reduce((a,b)=>a+b,0)/rt.length).toFixed(1)+' / 5':'–',st=rStreak();
$('#kpis').innerHTML=[['Sessions',SS.length],['Total focus',fm(tot)],['This week',fm(ws)],['Avg focus',av],['Streak',st.cur+(st.cur===1?' day':' days')]].map(k=>`<div class="kpi"><div class="muted">${k[0]}</div><b>${k[1]}</b></div>`).join('');
$('#wkb').innerHTML=['M','T','W','T','F','S','S'].map((d,i)=>`<div class="wb"><i style="height:${Math.max(4,Math.round(wk[i]/mx*100))}px" title="${fm(wk[i])}"></i><span>${d}</span></div>`).join('');
$('#srec').innerHTML=SS.slice(-5).reverse().map(x=>`<li class="it"><span><b>${SMT[x.m].n}</b>${x.topic?' · '+esc(x.topic):''}</span><small>${new Date(x.ts).toLocaleDateString(undefined,{month:'short',day:'numeric'})}<br>${fm(x.focus)}${x.rating?' · '+x.rating+'/5':''}</small></li>`).join('')||'<p class="muted">Your sessions will show up here after you finish one.</p>';
drawGrow();drawRadar();$('#snote').textContent=user?'History saved to your account':'Log in to save your history'}
const PEN=15;
function leave(){if(ses&&ses.phase==='focus'&&ses.away==null){ses.away=Date.now();ses.left++}}
function back(){if(!ses||ses.away==null)return;const gone=Date.now()-ses.away,add=gone+PEN*1000;ses.away=null;ses.last=Date.now();ses.end+=add;ses.added+=add/1000;const w=$('#flw');if(w){w.textContent='You left the page for '+Math.round(gone/1000)+' s. '+Math.round(add/1000)+' s added to your focus time.';w.hidden=false;clearTimeout(ses.wt);ses.wt=setTimeout(()=>{w.hidden=true},7000)}updF(Math.max(0,Math.ceil((ses.end-Date.now())/1000)))}
document.addEventListener('visibilitychange',()=>document.hidden?leave():back());addEventListener('blur',leave);addEventListener('focus',back);
addEventListener('beforeunload',e=>{if(ses){e.preventDefault();e.returnValue=''}});
(function(){const ce=LS.get('azcend_cur',null);if(ce){const p=LS.get('azcend_prof_'+ce,{});user={name:p.name||ce.split('@')[0],email:ce,info:p.info,av:p.av||{i:0}};SS=LS.get('azcend_hist_'+ce,[]);renderAv()}})();
updPlan();rStats();

/* intro video */

function playVid(){const u=CONFIG.VIDEO_URL,b=$('#vbox');if(!u){$('#vcap').textContent='Add your video link in script.js (CONFIG.VIDEO_URL).';return}const y=u.match(/(?:youtu\.be\/|v=)([\w-]{11})/);b.innerHTML=y?`<iframe src="https://www.youtube.com/embed/${y[1]}?autoplay=1" title="AZCEND walkthrough" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`:`<video src="${esc(u)}" controls autoplay></video>`;b.onclick=null}

/* assistant */

const CH=[],SYS='You are the AZCEND assistant inside a website that helps students move from high school to university. Sections: Home, Transition (calendar where clicking a day opens a small add-event window, timetable image upload, meal ideas, grocery list), Self reliance (review scheduler, pre-reading checklist, habit tracker), Networking (connect Gmail or Instagram for events, find your crowd, start a community), Map (search nearby places, saved places, between-classes reminders), Profile (student info, picture, shortcuts). Answer briefly, under 80 words, and say where to click.';
const FAQ=[[/timetable|import|upload/i,'On Transition, drop a photo of your timetable into the upload box. With your AI key added, it reads the classes and adds them with reminders.'],[/calendar|event|schedule|remind/i,'Open Transition and click any day on the calendar. A small window lets you add a title, time, location and reminder. You can also drag events to another day.'],[/map|near|grocer|store|coffee|distance/i,'Open Map and type something like “grocery store”. You’ll be asked if you want a list with distances and walking times. You can also search an address.'],[/meal|food|cook|recipe/i,'On Transition, scroll to Meals. Enter the ingredients you have and a cuisine, then press Get ideas. Add items to your grocery list on the right.'],[/study|review|habit|reading|exam/i,'Open Self reliance. Add an exam date to get spaced reviews, tick off pre-readings per class, and track your weekly habits.'],[/club|communit|friend|network/i,'Open Networking. Connect Gmail or Instagram to see upcoming events, find clubs that match your interests, or start your own community.'],[/profile|picture|photo|login|log in|sign/i,'Click the circle at the top right. Sign up or log in, then add your university, year, a photo and your shortcuts.']];
function cadd(r,t){CH.push({role:r,t});$('#cms').innerHTML=CH.map(m=>`<div class="cm ${m.role}">${esc(m.t)}</div>`).join('');$('#cms').scrollTop=1e9}
function chat(){const p=$('#cpan');p.hidden=!p.hidden;if(p.hidden)return;if(!CH.length){cadd('a','Hi! I can help you find your way around AZCEND. What do you need?');$('#csg').innerHTML=['How do I add an event?','How do I find nearby stores?','How do I import my timetable?'].map(q=>`<button class="chip" onclick="csend('${q}')">${q}</button>`).join('')}$('#cq').focus()}
async function csend(q){const i=$('#cq'),t=(q||i.value).trim();if(!t)return;i.value='';$('#csg').innerHTML='';cadd('u',t);
if(!hasKey(CONFIG.AI_KEY)){const f=FAQ.find(x=>x[0].test(t));cadd('a',f?f[1]:'I can answer questions about using AZCEND. Add your AI key in script.js and I can help with anything else too.');return}
cadd('a','…');try{const h=CH.filter(m=>m.t!=='…').slice(-10).map(m=>({role:m.role==='u'?'user':'assistant',content:m.t}));while(h.length&&h[0].role!=='user')h.shift();
const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':CONFIG.AI_KEY,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify({model:CONFIG.AI_MODEL,max_tokens:400,system:SYS,messages:h})});const d=await r.json();if(!r.ok)throw 0;CH.pop();cadd('a',d.content.map(b=>b.text||'').join(''))}catch(e){CH.pop();cadd('a','Sorry, I couldn’t reach the assistant. Try again.')}}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!ses){closeEv();shut();closeRes();$('#sov').classList.remove('on');closePlans();$('#wov').classList.remove('on')}});

/* swipe between tabs */

const curId=()=>document.querySelector('.page.on').id.slice(2);
function swipe(d){if(ses)return;const o=['home','transition','self','net','map'].concat(user?['profile']:[]),i=o.indexOf(curId())+d;if(i>=0&&i<o.length)go(o[i])}
let tx=0,ty=0,tk=true,wc=false;const NOSW='.rail,input,select,textarea,.ht,.ov,.cpan';
addEventListener('touchstart',e=>{tk=!e.target.closest(NOSW);tx=e.changedTouches[0].clientX;ty=e.changedTouches[0].clientY},{passive:true});
addEventListener('touchend',e=>{if(!tk)return;const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.abs(dx)>70&&Math.abs(dx)>1.6*Math.abs(dy))swipe(dx<0?1:-1)},{passive:true});
addEventListener('wheel',e=>{if(wc||e.target.closest(NOSW))return;if(Math.abs(e.deltaX)>50&&Math.abs(e.deltaX)>2*Math.abs(e.deltaY)){wc=true;swipe(e.deltaX>0?1:-1);setTimeout(()=>wc=false,700)}},{passive:true});

/* shortcuts */

const LK=[['Google Calendar','https://calendar.google.com'],['Outlook','https://outlook.office.com'],['Google Drive','https://drive.google.com'],['Discord','https://discord.com'],['Instagram','https://instagram.com']];
function renderLinks(){$('#links').innerHTML=LK.map((l,i)=>`<span class="chip"><a href="${esc(l[1])}" target="_blank" rel="noopener">${esc(l[0])}</a><button onclick="LK.splice(${i},1);renderLinks()" aria-label="Remove ${esc(l[0])}">×</button></span>`).join('')}renderLinks();
function addLink(){const n=$('#ln').value.trim();let u=$('#lu').value.trim();if(!n||!u)return;if(!/^https?:\/\//.test(u))u='https://'+u;LK.push([n,u]);$('#ln').value=$('#lu').value='';renderLinks()}
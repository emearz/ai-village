import {route} from './navigation.mjs';
import {names,active,resolve,payload} from './model.mjs';
const $=id=>document.getElementById(id), ids=Object.keys(names), G='https://grid-gateway.emearz.workers.dev', U='grid_gateway_url', T='grid_user_token';
const sectors={edward:'The Overlook',glitch:'Command Spire',gemini:'Data Forge',nova:'Signal Tower',chatgpt:'Code Studio'}, colors={edward:'#ffd166',glitch:'#64f6ef',gemini:'#76aaff',nova:'#ff66bc',chatgpt:'#9af5b6'}, homes={edward:[180,410],glitch:[180,170],gemini:[580,170],nova:[580,410],chatgpt:[380,510]};
let village=null,missions=null,token='',selected='',filter=null,busy=false,epoch=0,timer,publicTimer,detail=null,events=[],stale=false,lastSync='',publicError='',mode='comms';
const storage={get:k=>{try{return localStorage.getItem(k)||''}catch{return ''}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}},remove:k=>{try{localStorage.removeItem(k)}catch{}}};
function gateway(){const url=(storage.get(U)||G).replace(/\/+$/,'');if(url!==G)throw Error('Saved gateway differs from the approved production gateway. Unlock on the street page using '+G);return url;}
async function api(path,method='GET',data){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{const r=await fetch(gateway()+path,{method,headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});const b=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(b?.error||'Request failed'),{status:r.status});if(!b)throw Error('Invalid gateway response');return b;}finally{clearTimeout(timeout)}}
function say(s){$('notice').textContent=s}function text(tag,s){const e=document.createElement(tag);e.textContent=s;return e}function article(parent,title,body,time){const a=text('article','');a.append(text('strong',title));if(time)a.append(text('small',' · '+new Date(time).toLocaleString()));if(body)a.append(text('p',body));parent.append(a)}
function status(){ $('connection').textContent=!token?'Locked · public map':stale?'Connection lost · live activity unavailable':missions?'Private channel · '+lastSync:'Connecting…';$('snapshot').textContent=publicError|| (village?'Public snapshot: '+new Date(village.updated).toLocaleString():'Loading village data…');}
function render(){status();$('unlock').hidden=!!token||mode==='log'||filter==='chatgpt';$('private-content').hidden=!token||mode==='log'||filter==='chatgpt';const list=$('missions');list.replaceChildren();for(const m of (missions||[]).filter(m=>!filter||m.target===filter)){const b=text('button',`${m.title} · ${names[m.target]||'Unknown agent'} · ${m.status}`);b.setAttribute('aria-current',String(m.id===selected));b.onclick=()=>{selected=m.id;detail=null;events=[];render();refresh()};list.append(b)}if(!list.children.length)list.append(text('p','No missions in this channel.'));const thread=$('thread');thread.replaceChildren();if(stale)thread.append(text('p','Live data unavailable. Sync to reconnect.'));if(detail?.id===selected){for(const e of events)article(thread,e.type.replace(/^mission_/,'').replaceAll('_',' ').toUpperCase()+' · '+(e.actor==='user'?names.edward:e.actor==='agent'?names[e.target]||'Agent':e.actor),payload(e.payload),e.created_at);if(detail.result&&!events.some(e=>e.type==='mission_result'))article(thread,'RESULT',payload(detail.result));if(detail.error)article(thread,'ERROR',payload(detail.error));}$('answer').hidden=stale||!detail||detail.id!==selected||!active(detail);$('dispatch').querySelector('button').disabled=busy||stale||!missions;$('answer').querySelectorAll('button').forEach(b=>b.disabled=busy||stale);}
async function refresh(){if(!token||busy||document.hidden)return;busy=true;const version=epoch;try{const b=await api('/missions');if(version!==epoch)return;if(!Array.isArray(b.missions))throw Error('Invalid mission list');missions=b.missions;stale=false;lastSync=new Date().toLocaleTimeString();if(!missions.some(m=>m.id===selected))selected=missions.find(m=>!filter||m.target===filter)?.id||'';const id=selected;if(id){const d=await api('/missions/'+encodeURIComponent(id));if(version!==epoch)return;if(selected===id){detail=d.mission;events=Array.isArray(d.events)?d.events.slice().sort((a,b)=>a.seq-b.seq):[];}}else{detail=null;events=[];}say('Synced');}catch(e){if(version!==epoch)return;if(e.status===401){lock();say('Access key rejected.');}else{stale=true;say('Sync failed: '+e.message);}}finally{busy=false;render();schedule();}}
function schedule() {
  clearTimeout(timer);
  // Keep discovering missions submitted by other clients while this tab is idle.
  if (token && !document.hidden) timer = setTimeout(refresh, 15000);
}
function lock(){epoch++;token='';storage.remove(T);missions=null;selected='';detail=null;events=[];stale=false;clearTimeout(timer);$('dispatch').reset();$('answer').reset();$('key').value='';render();}
async function mutate(path,data,onSuccess){if(busy||!token||stale)return;busy=true;render();const version=epoch;try{const b=await api(path,'POST',data);if(version!==epoch)return;onSuccess(b);say('Accepted by gateway');}catch(e){if(version!==epoch)return;if(e.status===401)lock();say('Request not confirmed: '+e.message+' · Sync before retrying.');}finally{busy=false;render();if(version===epoch)await refresh();}}
$('unlock').onsubmit=async e=>{e.preventDefault();if(busy)return;token=$('key').value.trim();if(!token)return;await refresh();if(token&&missions&&!stale){storage.set(U,G);storage.set(T,token);$('key').value='';}else if(token){lock();say('Unlock not confirmed. Check connection and gateway configuration.');}};
$('dispatch').onsubmit=e=>{e.preventDefault();const title=$('mission-title').value.trim(),prompt=$('prompt').value.trim(),target=$('target').value;if(target==='chatgpt'){say('ChatGPT is not connected. No mission was sent.');return;}if(!title||!prompt)return;mutate('/missions',{title,prompt,target},b=>{selected=b.mission.id;filter=target;detail=null;events=[];$('mission-title').value='';$('prompt').value='';});};
$('answer').onsubmit=e=>{e.preventDefault();const value=$('reply').value.trim();if(value)mutate('/missions/'+encodeURIComponent(selected)+'/events',{type:'mission_answer',actor:'user',payload:{text:value}},()=>$('reply').value='');};$('cancel').onclick=()=>{if(confirm('Cancel this mission? External work may continue.'))mutate('/missions/'+encodeURIComponent(selected)+'/events',{type:'mission_cancelled',actor:'user',payload:{reason:'Cancelled by Chief'}},()=>{});};$('sync').onclick=refresh;$('lock').onclick=lock;
function open(id=null,log=false){mode=log?'log':'comms';filter=id&&id!=='edward'?id:null;$('panel-title').textContent=log?'Public activity log':filter?names[filter]+' / channel':'Secure comms';const p=$('public-content');p.replaceChildren();if(log){for(const e of village?.feed||[])article(p,(names[e.from]||'Unknown')+' → '+(names[e.to]||'Unknown')+' · '+e.status,e.text,e.time);}else if(id){const v=village?.villagers?.find(v=>v.id===id);if(v&&id!=='chatgpt')article(p,v.sector+' · '+v.statusLabel,v.reachable+'\n'+v.currentJob);if(id==='nova')p.append(text('p','Messages become queued missions for mailbox delivery, not a live chat.'));}if(id==='chatgpt')article(p,'ChatGPT · Development lead · Not connected','Architecture, world development and technical review. Separate from Nova, your personal assistant. A live village connection has not been verified. Continue development in The Grid project in ChatGPT; this panel does not send messages or wake that session.');if(filter&&filter!=='chatgpt')$('target').value=filter;selected=missions?.find(m=>!filter||m.target===filter)?.id||'';detail=null;events=[];say('');render();if(!$('panel').open)$('panel').showModal();if(token&&!log&&filter!=='chatgpt')refresh();}
$('close').onclick=()=>$('panel').close();$('open-comms').onclick=()=>open();$('public-log').onclick=()=>open(null,true);
async function loadVillage(){clearTimeout(publicTimer);try{const r=await fetch('../village.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const v=await r.json();if(!Array.isArray(v.villagers))throw Error('Invalid village data');village=v;publicError='';}catch(e){publicError='Public snapshot unavailable: '+e.message;}finally{status();if(!document.hidden)publicTimer=setTimeout(loadVillage,30000);}}
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);clearTimeout(publicTimer);}else{loadVillage();refresh();}});window.addEventListener('storage',e=>{if(e.key===T||e.key===U||e.key===null){epoch++;token=storage.get(T);missions=null;detail=null;events=[];selected='';stale=false;render();if(busy)setTimeout(()=>{refresh();schedule()},16000);else refresh();}});
// Canvas world: illustrative geography, never a claim of physical agent location.
const canvas=$('scene'),ctx=canvas.getContext('2d'), reduced=matchMedia('(prefers-reduced-motion: reduce)');let W=1,H=1,scale=1,ox=0,oy=0,zoom=1,player=[180,410],destination=player.slice(),arrival=null,agents={},last=0,frame=0;
for(const id of ids.slice(1))agents[id]={pos:homes[id].slice(),want:homes[id].slice()};
function resize(){const r=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);W=r.width;H=r.height;canvas.width=Math.round(W*d);canvas.height=Math.round(H*d);ctx.setTransform(d,0,0,d,0,0);}
new ResizeObserver(resize).observe(canvas);resize();
function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}function line(x,y,X,Y,c,w=1){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}function label(s,x,y,c='#dceaff',size=14){ctx.fillStyle=c;ctx.font=`600 ${size}px system-ui`;ctx.textAlign='center';ctx.fillText(s,x,y)}function circle(x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}
function building(id){
 if(id==='chatgpt'){const [x,y]=homes[id],c=colors[id];rect(x-40,y-70,80,48,'#142b2a');rect(x-36,y-66,72,4,c);rect(x-30,y-56,60,25,'#071713');label('CODE STUDIO',x,y-42,c,9);label('</>',x,y-29,c,12);return;}
 const [x,y]=homes[id],c=colors[id],h=id==='glitch'?110:id==='nova'?100:78;
 rect(x-99,y-20,204,15,'#030810');rect(x-94,y-h-28,188,h+12,'#111c2b');
 // Offset side face and a stepped roof give each tower depth.
 ctx.fillStyle='#1c3041';ctx.beginPath();ctx.moveTo(x+84,y-h-28);ctx.lineTo(x+98,y-h-40);ctx.lineTo(x+98,y-28);ctx.lineTo(x+84,y-16);ctx.fill();
 rect(x-84,y-h-37,168,10,'#284051');rect(x-84,y-h-28,168,h+12,'#0d1827');
 for(let j=0;j<Math.floor(h/18);j++)for(let i=0;i<8;i++){const lit=(i*7+j*3)%5<2;rect(x-74+i*19,y-h-20+j*16,9,5,lit?c:'#203349');}
 if(id==='glitch'){rect(x-28,y-h-55,56,18,'#193347');line(x,y-h-55,x,y-h-70,c,2);rect(x-82,y-h-28,4,h,c);}
 if(id==='gemini'){for(let i=0;i<3;i++){rect(x-62+i*50,y-h-48,30,14,'#304052');line(x-60+i*50,y-h-48,x-36+i*50,y-h-48,c,3);}rect(x+72,y-h-28,4,h,c);}
 if(id==='nova'){line(x,y-h-37,x,y-h-65,c,3);ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y-h-55,18,0,Math.PI);ctx.stroke();}
 if(id==='edward'){rect(x-65,y-h-52,130,15,'#263e43');for(let i=0;i<5;i++)rect(x-56+i*25,y-h-48,14,3,c);}
 rect(x-42,y-42,84,24,'#040b14');rect(x-38,y-39,76,3,c);rect(x-10,y-33,20,17,'#284455');
 rect(x-78,y-68,156,19,'#050b13');label(sectors[id].toUpperCase(),x,y-55,c,11);
 line(x-84,y-16,x+84,y-16,c,2);
 for(let i=0;i<5;i++)rect(x-60+i*29,y+9,18,2,c+'35');
}
function figure(p,id,state,chief=false){
 const [x,y]=p,c=colors[id],a=agents[id];const walking=chief?playerWalking:a?.walking;
 const stride=walking&&!reduced.matches?Math.sin(last/90)*5:0;
 ctx.globalAlpha=state==='dormant'?.5:1;
 ctx.fillStyle='#020611aa';ctx.beginPath();ctx.ellipse(x,y+3,12,4,0,0,Math.PI*2);ctx.fill();
 rect(x-7,y-12+stride,5,13,'#557287');rect(x+2,y-12-stride,5,13,'#557287');
 rect(x-9,y-27,18,17,'#25394d');rect(x-8,y-26,3,14,c);rect(x+6,y-24,4,10,c);
 rect(x-7,y-40,14,12,id==='nova'?'#b76352':'#b2c2c9');rect(x-7,y-35,14,4,c);rect(x-9,y-42,18,5,'#152132');
 if(state==='running'&&!walking){rect(x+12,y-25,15,10,'#163b43');rect(x+14,y-23,11,2,c);}
 // Labels remain attached to actual mission state, never decorative work.
 rect(x-48,y+10,96,28,'#07101ee8');label(names[id],x,y+21,c,10);label(chief?'YOU':state,x,y+33,'#a5b7d0',9);ctx.globalAlpha=1;
}
let playerPath=[],playerWalking=false;
function follow(p,path,dt){if(!path.length)return false;if(move(p,path[0],dt))path.shift();return path.length>0;}
function streets(){
 rect(0,0,760,560,'#080f1b');
 for(let x=0;x<760;x+=24)for(let y=0;y<560;y+=24)rect(x,y,23,23,(x+y)%48?'#101c29':'#12202c');
 rect(0,214,760,62,'#070c15');rect(330,0,100,560,'#070c15');
 line(0,215,760,215,'#305465',2);line(0,275,760,275,'#305465',2);line(330,0,330,560,'#305465',2);line(430,0,430,560,'#305465',2);
 for(let x=10;x<760;x+=48)rect(x,244,24,2,'#9a7c3b');
 for(let y=0;y<560;y+=45)rect(379,y,2,20,'#9a7c3b');
 for(let i=0;i<6;i++){rect(302,220+i*9,23,4,'#70828c');rect(435,220+i*9,23,4,'#70828c');}
 for(const x of [42,310,450,720])for(const y of [195,462]){rect(x-2,y-27,4,27,'#4a6171');rect(x-8,y-29,16,3,'#7cf5ed');ctx.fillStyle='#5bf5e909';ctx.beginPath();ctx.ellipse(x,y+4,24,9,0,0,7);ctx.fill();}
 for(const [x,y] of [[38,325],[702,90],[300,80],[455,360]]){rect(x,y,19,26,'#233846');rect(x+3,y+4,13,10,'#357e89');rect(x+4,y+6,9,2,'#79f3dd');}
 for(const [x,y] of [[75,465],[645,465],[45,90]]){rect(x,y,42,12,'#253b46');rect(x+3,y-4,36,8,'#315347');}
 label('NIGHT MARKET  /  DISTRICT 01',180,520,'#627e8e',11);label('SIGNAL WALK',580,520,'#627e8e',11);
 label('01',380,130,'#233a4a',36);label('02',380,415,'#233a4a',36);
}
function move(p,t,dt){const dx=t[0]-p[0],dy=t[1]-p[1],d=Math.hypot(dx,dy);if(d<1||reduced.matches||d<=dt*150){p[0]=t[0];p[1]=t[1];return true;}p[0]+=dx/d*dt*150;p[1]+=dy/d*dt*150;return false;}
function draw(now){
 const dt=Math.min((now-last)/1000||0,.05);last=now;
 if(!document.hidden){
  playerWalking=follow(player,playerPath,dt);
  if(!playerPath.length&&arrival){const id=arrival;arrival=null;$('location').textContent='The Chief · visiting '+names[id];open(id);}
  scale=Math.min(W/800,H/600)*zoom;ox=(W-760*scale)/2;oy=(H-560*scale)/2;
  if(zoom>1){ox=Math.min(0,Math.max(W-760*scale,W/2-player[0]*scale));oy=Math.min(0,Math.max(H-560*scale,H/2-player[1]*scale));}
  ctx.clearRect(0,0,W,H);ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);streets();
  if(playerPath.length){ctx.strokeStyle='#ffd16670';ctx.lineWidth=2;ctx.setLineDash([4,6]);ctx.beginPath();ctx.moveTo(...player);for(const p of playerPath)ctx.lineTo(...p);ctx.stroke();ctx.setLineDash([]);}
  for(const id of ids)building(id);
  for(const id of ids.slice(1)){
   const a=agents[id],s=resolve(id,village,stale?[]:missions),h=homes[s.slot],offset=s.slot==='edward'?(id==='glitch'?75:125):0;
   const want=[h[0]+offset,h[1]];
   if(a.want.join()!==want.join()){a.want=want;a.path=route(a.pos,want);}
   if(stale||!village||(!token&&missions===null)||s.status==='dormant'||s.status==='not connected'||s.status==='unknown'){a.pos=want.slice();a.path=[];a.walking=false;}else a.walking=follow(a.pos,a.path||[],dt);
   figure(a.pos,id,id==='chatgpt'?s.status:stale?'unverified':s.status);
  }
  if(playerPath.length){ctx.strokeStyle='#ffd166';ctx.lineWidth=2;ctx.beginPath();ctx.arc(...destination,9,0,Math.PI*2);ctx.stroke();}
  figure(player,'edward','',true);ctx.restore();
 }frame=requestAnimationFrame(draw);
}
function travel(p){playerPath=route(player,p);destination=playerPath.at(-1)?.slice()||player.slice();}
function go(id){const p=(id==='edward'?homes.edward:agents[id].pos).slice();p[0]+=id==='edward'?0:30;travel(p);arrival=id;$('location').textContent='Approaching '+names[id];}
for(const id of ids){const b=text('button',sectors[id]);b.append(text('small',names[id]));b.onclick=()=>go(id);$('destinations').append(b);}
canvas.addEventListener('pointerup',e=>{const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left-ox)/scale,y=(e.clientY-r.top-oy)/scale;for(const id of ids.slice(1)){const p=agents[id].pos;if(Math.hypot(x-p[0],y-p[1]+18)<36){go(id);return;}}for(const id of ids){const p=homes[id];if(Math.abs(x-p[0])<(id==='chatgpt'?44:90)&&y<p[1]+20&&y>p[1]-(id==='chatgpt'?74:170)){go(id);return;}}arrival=null;travel([Math.max(20,Math.min(740,x)),Math.max(20,Math.min(540,y))]);$('location').textContent='The Chief · exploring';});
canvas.addEventListener('keydown',e=>{const d={ArrowUp:[0,-35],ArrowDown:[0,35],ArrowLeft:[-35,0],ArrowRight:[35,0]}[e.key];if(!d)return;e.preventDefault();arrival=null;travel([Math.max(20,Math.min(740,player[0]+d[0])),Math.max(20,Math.min(540,player[1]+d[1]))]);});$('plus').onclick=()=>zoom=Math.min(2.5,zoom+.25);$('minus').onclick=()=>zoom=Math.max(1,zoom-.25);$('home').onclick=()=>zoom=1;
loadVillage();token=storage.get(T);render();if(token)refresh();frame=requestAnimationFrame(draw);

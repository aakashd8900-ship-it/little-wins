/*
 * POCKET QUEST — APPLICATION LOGIC
 *
 * Sections in this file:
 * 1. Constants and shared state
 * 2. Storage and small utilities
 * 3. Login and account handling
 * 4. Dashboard calculations and rendering
 * 5. Page templates (Home, Tasks, Budget, Goals, Reports)
 * 6. Event handlers and data updates
 * 7. Pet, sound, levels, badges, and effects
 * 8. Little Wins Assistant assistant
 *
 * The original JavaScript is kept together so its shared variables and event
 * handlers continue to work without introducing module/import complexity.
 */


const CATS={Food:'🍜',Transport:'🚌',Education:'📚',Shopping:'🛍️',Entertainment:'🎮',Rent:'🏠',Bills:'💡',Other:'🧩'};
const INC=['Salary','Pocket money','Freelance','Part-time','Other'];
const IDEAS=['Drink 2L water','Walk 20 minutes','Read 10 pages','Log today’s expenses','No-spend day','Sleep by 11 pm'];
const GOALS=[['Laptop',60000],['Emergency fund',20000],['Trip',15000],['Course fees',10000]];
const XP={Low:10,Medium:20,High:30};
const $=s=>document.querySelector(s);
const day=(d=new Date())=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const inr=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let S=load(),tab='home',sel={cat:'Food',src:'Salary',type:'expense',pri:'Medium'},q='',ft='all';
let activeEmail = "";
function storageKey(){ return activeEmail ? `pq:${activeEmail.toLowerCase()}` : "pq"; }
function load(){try{return JSON.parse(localStorage.getItem(storageKey()))||null}catch(e){return null}}
function save(){try{localStorage.setItem(storageKey(),JSON.stringify(S))}catch(e){}}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(t.h);t.h=setTimeout(()=>t.classList.remove('show'),1600)}
function lvl(){return Math.floor(S.xp/100)+1}
function award(n,why){const before=lvl();S.xp+=n;toast('+'+n+' XP '+why);if(lvl()>before)setTimeout(()=>toast('🎉 Level '+lvl()+' unlocked!'),1700)}
function bump(){const t=day();if(S.last===t)return;const y=day(new Date(Date.now()-864e5));S.streak=S.last===y?S.streak+1:1;S.last=t;S.best=Math.max(S.best||0,S.streak);toast('🔥 '+S.streak+'-day streak!')}
function fresh(n,e){return{name:n,email:e,xp:0,streak:0,best:0,last:'',tasks:[],tx:[],budgets:{},goals:[],cap:20000}}
function auth(mode){
 const isRegister = mode === "reg";
 $('#app').innerHTML = `<section class="auth-shell">
   <div class="auth-brand"><div class="brand-mark">LW</div><span>little wins<span class="brand-dot">.</span></span></div>
   <div class="auth-card">
     <div class="auth-kicker">${isRegister ? "START YOUR JOURNEY" : "WELCOME BACK"}</div>
     <h1>${isRegister ? "Create your space." : "Good to see you."}</h1>
     <p class="auth-sub">${isRegister ? "A little progress, every day. Create your account to get started." : "Sign in to pick up where you left off."}</p>
     <div id="auth-fields">
       ${isRegister ? '<label>Your name<input id="n" autocomplete="name" placeholder="e.g. Alex Morgan"></label>' : ''}
       <label>Email address<input id="e" type="email" autocomplete="email" placeholder="you@example.com"></label>
       <label>Password<input id="p" type="password" autocomplete="${isRegister?'new-password':'current-password'}" placeholder="At least 8 characters"></label>
     </div>
     <p class="auth-error" id="err" role="alert"></p>
     <button class="auth-primary" id="go">${isRegister ? "Continue with email" : "Sign in"}</button>
     <p class="auth-switch">${isRegister ? "Already have an account?" : "New to Little Wins?"} <button id="sw" type="button">${isRegister ? "Sign in" : "Create an account"}</button></p>
     <p class="auth-privacy"><span>🔒</span> Your account is protected with email verification.</p>
   </div>
   <p class="auth-footer">SMALL STEPS. BETTER LIVING.</p>
 </section>`;
 $('#sw').onclick=()=>auth(isRegister?'log':'reg');
 $('#go').onclick=async()=>{
   const email=$('#e').value.trim().toLowerCase(), password=$('#p').value, name=isRegister?$('#n').value.trim():'';
   const err=$('#err'), btn=$('#go');
   err.textContent='';
   if(!/^\S+@\S+\.\S+$/.test(email)) return err.textContent='Enter a valid email address.';
   if(password.length<8) return err.textContent='Use a password with at least 8 characters.';
   if(isRegister && !name) return err.textContent='Please enter your name.';
   btn.disabled=true; btn.textContent=isRegister?'Sending verification…':'Signing in…';
   try{
     if(isRegister){
       const response=await fetch('/api/auth/request-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,password})});
       const data=await response.json(); if(!response.ok) throw new Error(data.error||'Could not send verification code.');
       showOtpStep(name,email,password);
     }else{
       const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
       const data=await response.json(); if(!response.ok) throw new Error(data.error||'Sign-in failed.');
       activeEmail=data.user.email; S=load()||fresh(data.user.name,data.user.email); S.name=data.user.name; S.email=data.user.email; S.on=1; save(); render();
     }
   }catch(error){err.textContent=error.message||'Something went wrong. Please try again.';}
   finally{if(document.querySelector('#go')){btn.disabled=false;btn.textContent=isRegister?'Continue with email':'Sign in';}}
 };
}
function showOtpStep(name,email,password){
 $('#app').innerHTML=`<section class="auth-shell"><div class="auth-brand"><div class="brand-mark">LW</div><span>little wins<span class="brand-dot">.</span></span></div>
 <div class="auth-card"><div class="auth-kicker">EMAIL VERIFICATION</div><h1>Check your inbox.</h1>
 <p class="auth-sub">We sent a 6-digit verification code to <strong>${esc(email)}</strong>. Enter it below to activate your account.</p>
 <label>Verification code<input id="otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000"></label>
 <p class="auth-error" id="err" role="alert"></p><button class="auth-primary" id="verify">Verify email & create account</button>
 <button class="auth-link" id="resend">Resend code</button><p class="auth-switch"><button id="back">← Back to registration</button></p>
 <p class="auth-privacy">The code expires after 10 minutes.</p></div><p class="auth-footer">SMALL STEPS. BETTER LIVING.</p></section>`;
 $('#back').onclick=()=>auth('reg');
 $('#verify').onclick=async()=>{
   const otp=$('#otp').value.trim(),err=$('#err'),btn=$('#verify');
   if(!/^\d{6}$/.test(otp)) return err.textContent='Enter the 6-digit code from your email.';
   btn.disabled=true;btn.textContent='Verifying…';
   try{
     const response=await fetch('/api/auth/verify-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,otp})});
     const data=await response.json();if(!response.ok)throw new Error(data.error||'Verification failed.');
     activeEmail=email;S=fresh(name,email);S.on=1;save();render();
   }catch(error){err.textContent=error.message;}
   finally{btn.disabled=false;btn.textContent='Verify email & create account';}
 };
 $('#resend').onclick=async()=>{
   const btn=$('#resend');btn.disabled=true;
   try{const r=await fetch('/api/auth/request-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,email,password})});const d=await r.json();if(!r.ok)throw new Error(d.error);$('#err').textContent='A new code has been sent.';}
   catch(e){$('#err').textContent=e.message||'Could not resend code.';}
   finally{btn.disabled=false;}
 };
}
function totals(){const m=day().slice(0,7),tx=S.tx.filter(t=>t.date.startsWith(m));const i=tx.filter(t=>t.type=='income').reduce((a,t)=>a+t.amount,0),e=tx.filter(t=>t.type=='expense').reduce((a,t)=>a+t.amount,0);return{i,e,bal:i-e,tx}}
function spent(c){return totals().tx.filter(t=>t.type=='expense'&&t.cat==c).reduce((a,t)=>a+t.amount,0)}
function render(){
 if(!S||!S.on){return auth('reg')}
 const T=totals(),tt=S.tasks.filter(t=>t.date==day()),dn=tt.filter(t=>t.done).length,goal=Math.min(100,Math.round(dn/3*100)),hot=S.last==day();
 const tabs=[['home','🏠','Home'],['tasks','✅','Tasks'],['budget','💰','Budget'],['goals','🎯','Goals'],['reports','📊','Reports']];
 $('#app').innerHTML=`<div class="hud"><h2 class="grow">Hi ${esc(S.name)} 👋</h2><span class="pill"><span class="flame ${hot?'hot':''}">🔥</span> ${S.streak}</span><span class="pill">⭐ ${S.xp} XP</span><span class="pill">Lv ${lvl()}</span><button class="ghost sm" id="lo">Log out</button></div>
 <div class="bar" title="Progress to next level"><i style="width:${S.xp%100}%;background:var(--p)"></i></div><p class="mute" style="margin:4px 0 14px">${100-S.xp%100} XP to level ${lvl()+1}</p>
 <div id="view">${views[tab](T,tt,dn,goal)}</div>
 <nav>${tabs.map(t=>`<button class="${tab==t[0]?'on':''}" data-t="${t[0]}">${t[1]}<br>${t[2]}</button>`).join('')}</nav>`;
 document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{tab=b.dataset.t;render();scrollTo(0,0)});
 $('#lo').onclick=async()=>{S.on=0;save();try{await fetch('/api/auth/logout',{method:'POST'})}catch(e){}activeEmail='';S=null;auth('log')};
 bind[tab]&&bind[tab]();
}
const chips=(arr,key,fmt=x=>x)=>`<div class="chips">${arr.map(a=>`<button class="chip ${sel[key]==a?'on':''}" data-k="${key}" data-v="${esc(a)}">${fmt(a)}</button>`).join('')}</div>`;
function wireChips(){document.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{sel[b.dataset.k]=b.dataset.v;const y=scrollY;render();scrollTo(0,y)})}
const views={
 home:(T,tt,dn,goal)=>`<div class="grid"><div class="stat" style="background:#b8f2d8">Income this month<b>${inr(T.i)}</b></div><div class="stat" style="background:#ffc9cb">Spent<b>${inr(T.e)}</b></div><div class="stat" style="background:#ffe9a3">Left<b>${inr(T.bal)}</b></div><div class="stat" style="background:#d9ccff">Saved<b>${T.i?Math.max(0,Math.round(T.bal/T.i*100)):0}%</b></div></div>
 <div class="card row"><div class="ring" style="--v:${goal}"><span>${dn}/3</span></div><div class="grow"><h3>Daily goal</h3><p class="mute" style="margin:0">${dn>=3?'Goal smashed! See you tomorrow 🎉':'Finish 3 tasks today to keep your streak glowing.'}</p></div><button data-go="tasks">Do tasks</button></div>
 ${S.tx.length?'':`<div class="card"><h3>New here? Start with sample data</h3><p class="mute">Load a student starter budget to explore the app, or add your own income first.</p><button id="demo">Load starter budget</button></div>`}
 <div class="card row"><div class="wwrap"><div class="wheel" id="wh"></div></div><div class="grow"><h3>🎡 Daily lucky spin</h3><p class="mute" style="margin:4px 0 10px">${S.spin==day()?'Already spun today. Come back tomorrow!':'Win 5 to 100 bonus XP. One spin per day.'}</p><button id="spin" ${S.spin==day()?'disabled':''}>Spin the wheel!</button></div></div>
 <div class="card"><h3>Badges</h3><div class="chips">${BD.map(b=>`<span class="bdg ${(S.badges||[]).includes(b[1])?'':'lock'}">${b[0]} ${b[1]}</span>`).join('')}</div></div>
 <div class="card"><h3>Budget alerts</h3>${alerts()||'<p class="mute">All clear. Set category limits in Budget to get alerts.</p>'}</div>
 <div class="card"><h3>Lifestyle & money tips</h3><p class="mute" style="margin:6px 0 0">Try the 50/30/20 rule: needs 50%, wants 30%, savings 20%. Your savings so far: ${T.i?Math.round(Math.max(0,T.bal)/T.i*100):0}%.</p></div>`,
 tasks:(T,tt)=>`<div class="card"><h3>Add a daily habit or task</h3>${chips(IDEAS,'idea')}<div class="row"><input class="grow" id="tt" placeholder="Or type your own task"><select id="tp" style="width:auto">${Object.keys(XP).map(p=>`<option ${p==sel.pri?'selected':''}>${p}</option>`).join('')}</select><input id="td" type="date" value="${day()}" style="width:auto"><button id="ta">Add task</button></div><p class="mute" style="margin:6px 0 0">Low = 10 XP, Medium = 20 XP, High = 30 XP</p></div>
 <div class="card"><h3>Today</h3>${tt.length?tt.map(taskRow).join(''):'<p class="mute">No tasks yet. Tap an idea above to add one.</p>'}</div>
 ${S.tasks.filter(t=>t.date!=day()).length?`<div class="card"><h3>Other days</h3>${S.tasks.filter(t=>t.date!=day()).map(taskRow).join('')}</div>`:''}`,
 budget:(T)=>`<div class="card"><h3>Quick add</h3><div class="row"><button class="${sel.type=='expense'?'':'ghost'} sm" data-k="type" data-v="expense">Expense</button><button class="${sel.type=='income'?'ok':'ghost'} sm" data-k="type" data-v="income">Income</button></div>
 ${sel.type=='expense'?chips(Object.keys(CATS),'cat',c=>CATS[c]+' '+c):chips(INC,'src')}
 <div class="chips">${[50,100,200,500,1000,5000].map(a=>`<button class="chip" data-amt="${a}">${inr(a)}</button>`).join('')}</div>
 <div class="row"><input class="grow" id="am" type="number" min="1" inputmode="decimal" placeholder="Amount (₹)"><input class="grow" id="ds" placeholder="Note (optional)"><button id="ad">Add</button></div></div>
 <div class="card"><h3>Category limits this month</h3><p class="mute" style="margin:0 0 8px">Leave blank for no limit.</p>${Object.keys(CATS).map(c=>{const l=S.budgets[c]||0,s=spent(c),p=l?Math.min(100,s/l*100):0;return`<div class="item"><span style="width:130px">${CATS[c]} ${c}</span><div class="grow"><div class="bar"><i style="width:${p}%;background:${p>=100?'var(--bad)':p>=80?'var(--warn)':'var(--ok)'}"></i></div><small class="mute">${inr(s)} spent${l?' of '+inr(l):''}</small></div><input type="number" min="0" data-lim="${c}" value="${l||''}" placeholder="Limit" style="width:100px"></div>`}).join('')}</div>
 <div class="card"><h3>History</h3><div class="row"><input class="grow" id="sq" placeholder="Search notes or category" value="${esc(q)}"><select id="sf" style="width:auto">${['all','income','expense'].map(f=>`<option ${f==ft?'selected':''}>${f}</option>`).join('')}</select></div>${history()}</div>`,
 goals:()=>`<div class="card"><h3>New savings goal</h3>${chips(GOALS.map(g=>g[0]),'g')}<div class="row"><input class="grow" id="gn" placeholder="Goal name" value="${esc(sel.g||'')}"><input class="grow" id="gt" type="number" min="1" placeholder="Target (₹)" value="${(GOALS.find(g=>g[0]==sel.g)||[])[1]||''}"><button id="ga">Create goal</button></div></div>
 ${S.goals.length?S.goals.map((g,i)=>{const p=Math.min(100,g.saved/g.target*100);return`<div class="card"><div class="row"><h3 class="grow">🎯 ${esc(g.name)}</h3><button class="ghost sm" data-gd="${i}">Delete</button></div><div class="bar"><i style="width:${p}%"></i></div><p class="mute">${inr(g.saved)} of ${inr(g.target)} · ${Math.round(p)}%</p><div class="row">${[100,500,1000].map(a=>`<button class="sm ok" data-gs="${i}:${a}">+${inr(a)}</button>`).join('')}</div></div>`}).join(''):'<div class="card mute">No goals yet. Pick one above to start saving.</div>'}`,
 reports:(T)=>{const by={};T.tx.filter(t=>t.type=='expense').forEach(t=>by[t.cat]=(by[t.cat]||0)+t.amount);const r=Object.entries(by).sort((a,b)=>b[1]-a[1]),mx=r[0]?r[0][1]:1;
 const wk=x=>{const a=day(new Date(Date.now()-x*864e5));return S.tx.filter(t=>t.date>=a)};const sm=(l)=>{const i=l.filter(t=>t.type=='income').reduce((a,t)=>a+t.amount,0),e=l.filter(t=>t.type=='expense').reduce((a,t)=>a+t.amount,0);return`<span class="in">+${inr(i)}</span> / <span class="out">-${inr(e)}</span> / saved ${inr(i-e)}`};
 return`<div class="card"><h3>Summaries</h3><div class="item"><b class="grow">Today</b><span>${sm(S.tx.filter(t=>t.date==day()))}</span></div><div class="item"><b class="grow">Last 7 days</b><span>${sm(wk(6))}</span></div><div class="item"><b class="grow">Last 30 days</b><span>${sm(wk(29))}</span></div></div>
 <div class="card"><h3>Where your money goes</h3>${r.length?`<p class="mute">Top category: <b>${r[0][0]}</b> (${Math.round(r[0][1]/T.e*100)}% of spending)</p>`+r.map(([c,v])=>`<div class="item"><span style="width:130px">${CATS[c]||'🧩'} ${c}</span><div class="grow bar"><i style="width:${v/mx*100}%;background:var(--p)"></i></div><b>${inr(v)}</b></div>`).join(''):'<p class="mute">Add an expense to see your spending breakdown.</p>'}</div>
 <div class="card"><h3>Lifestyle progress</h3><p class="mute">Tasks done: ${S.tasks.filter(t=>t.done).length} of ${S.tasks.length} · Best streak: ${S.best} days · Level ${lvl()}</p></div>`}
};
function taskRow(t){return`<div class="item ${t.done?'done':''}"><button class="sm ${t.done?'ghost':'ok'}" data-tk="${t.id}" ${t.done?'disabled':''}>${t.done?'✔':'Done'}</button><span class="grow t">${esc(t.title)}<br><small class="mute">${t.date} · ${t.pri}</small></span><b>${XP[t.pri]} XP</b><button class="ghost sm" data-td="${t.id}" aria-label="Delete task">✕</button></div>`}
function alerts(){return Object.keys(S.budgets).filter(c=>S.budgets[c]).map(c=>{const p=spent(c)/S.budgets[c]*100;return p>=100?`<p class="out">🚨 ${c}: over budget (${inr(spent(c))} of ${inr(S.budgets[c])})</p>`:p>=80?`<p style="color:var(--warn)">⚠️ ${c}: ${Math.round(p)}% of limit used</p>`:''}).join('')}
function history(){const l=S.tx.filter(t=>(ft=='all'||t.type==ft)&&(t.cat+t.note).toLowerCase().includes(q.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);return l.length?l.slice(0,40).map(t=>`<div class="item"><span>${t.type=='income'?'💵':CATS[t.cat]||'🧩'}</span><span class="grow">${esc(t.cat)}<br><small class="mute">${t.date}${t.note?' · '+esc(t.note):''}</small></span><b class="${t.type=='income'?'in':'out'}">${t.type=='income'?'+':'-'}${inr(t.amount)}</b><button class="ghost sm" data-xd="${t.id}" aria-label="Delete">✕</button></div>`).join(''):'<p class="mute">Nothing here yet. Use Quick add above.</p>'}
const bind={
 home(){document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{tab=b.dataset.go;render()});const d=$('#demo');if(d)d.onclick=()=>{const t=day();[['income','Pocket money',8000],['income','Freelance',3000],['expense','Rent',3500],['expense','Food',900],['expense','Transport',350],['expense','Entertainment',600]].forEach(([ty,c,a],i)=>S.tx.push({id:Date.now()+i,type:ty,cat:c,amount:a,note:'Sample',date:t}));S.budgets={Food:2500,Transport:1000,Entertainment:800,Shopping:1500};save();toast('Starter budget loaded');render()}},
 tasks(){wireChips();document.querySelectorAll('[data-k=idea]').forEach(b=>b.onclick=()=>{addTask(b.dataset.v,'Medium',day())});
  $('#ta').onclick=()=>{const v=$('#tt').value.trim();if(!v)return toast('Type a task name first');addTask(v,$('#tp').value,$('#td').value||day())};
  document.querySelectorAll('[data-tk]').forEach(b=>b.onclick=()=>{const t=S.tasks.find(x=>x.id==b.dataset.tk);t.done=1;bump();award(XP[t.pri],'task done');save();setTimeout(render,50)});
  document.querySelectorAll('[data-td]').forEach(b=>b.onclick=()=>{S.tasks=S.tasks.filter(x=>x.id!=b.dataset.td);save();render()})},
 budget(){wireChips();document.querySelectorAll('[data-amt]').forEach(b=>b.onclick=()=>{$('#am').value=b.dataset.amt;$('#am').focus()});
  $('#ad').onclick=()=>{const a=+$('#am').value;if(!(a>0))return toast('Enter an amount above 0');S.tx.push({id:Date.now(),type:sel.type,cat:sel.type=='expense'?sel.cat:sel.src,amount:a,note:$('#ds').value.trim(),date:day()});bump();
   const c=sel.cat,l=S.budgets[c];save();award(5,'logged');if(sel.type=='expense'&&l&&spent(c)>=l)setTimeout(()=>toast('🚨 '+c+' is over budget'),1700);setTimeout(render,50)};
  document.querySelectorAll('[data-lim]').forEach(i=>i.onchange=()=>{S.budgets[i.dataset.lim]=+i.value||0;save();render()});
  document.querySelectorAll('[data-xd]').forEach(b=>b.onclick=()=>{S.tx=S.tx.filter(x=>x.id!=b.dataset.xd);save();render()});
  $('#sq').oninput=e=>{q=e.target.value;render();const s=$('#sq');s.focus();s.setSelectionRange(q.length,q.length)};$('#sf').onchange=e=>{ft=e.target.value;render()}},
 goals(){wireChips();$('#ga').onclick=()=>{const n=$('#gn').value.trim(),t=+$('#gt').value;if(!n||!(t>0))return toast('Add a name and a target amount');S.goals.push({name:n,target:t,saved:0});sel.g='';save();render()};
  document.querySelectorAll('[data-gs]').forEach(b=>b.onclick=()=>{const[i,a]=b.dataset.gs.split(':');const g=S.goals[i],was=g.saved>=g.target;g.saved+=+a;bump();award(10,'saved');if(!was&&g.saved>=g.target)setTimeout(()=>toast('🏆 Goal reached: '+g.name),1700);save();setTimeout(render,50)});
  document.querySelectorAll('[data-gd]').forEach(b=>b.onclick=()=>{S.goals.splice(b.dataset.gd,1);save();render()})}
};
function addTask(title,pri,date){S.tasks.push({id:Date.now()+Math.random(),title,pri,date,done:0});save();toast('Task added');render()}
const EV=['🥚','🐣','🐥','🦆','🦉','🦄','🐉'];
const BD=[['🌱','First task',()=>S.tasks.some(t=>t.done)],['🔥','3-day streak',()=>S.best>=3],['🧾','5 entries logged',()=>S.tx.length>=5],['🎯','Goal setter',()=>S.goals.length>0],['🏆','Goal crushed',()=>S.goals.some(g=>g.saved>=g.target)],['⭐','Level 3',()=>lvl()>=3],['🛡️','Budget boss',()=>Object.values(S.budgets).some(v=>v)]];
const TIPS={home:['Tap me! I evolve every level.','Spin the wheel for free XP!'],tasks:['Tiny tasks, big streaks!','High priority = 30 XP!'],budget:['Log that chai before you forget ☕','Set a limit and I’ll guard it.'],goals:['Feed me savings! 🪙','Every ₹100 counts.'],reports:['Look, a chart! Fancy.','Your top category is the one to trim.']};
let mute=false,ac;
function beep(seq){if(mute)return;try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();seq.forEach(([f,t,d])=>{const o=ac.createOscillator(),g=ac.createGain(),n=ac.currentTime+t;o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.05,n);g.gain.exponentialRampToValueAtTime(.0001,n+d);o.connect(g);g.connect(ac.destination);o.start(n);o.stop(n+d)})}catch(e){}}
const SND={pop:[[660,0,.07]],win:[[523,0,.1],[659,.1,.1],[784,.2,.2]],lvl:[[523,0,.12],[659,.12,.12],[784,.24,.12],[1046,.36,.4]]};
const cv=document.createElement('canvas');cv.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:30;width:100%;height:100%';document.body.appendChild(cv);const cx=cv.getContext('2d');let P=[],run=0;
function fit(){cv.width=innerWidth;cv.height=innerHeight}fit();addEventListener('resize',fit);
function boom(x,y,n=60,k=1){if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;for(let i=0;i<n;i++){const a=Math.random()*6.283,s=(4+Math.random()*9)*k;P.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-5,r:4+Math.random()*6,c:`hsl(${Math.random()*360} 90% 60%)`,l:90+Math.random()*40,rot:Math.random()*6,e:i%5==0?['🪙','⭐','✨'][i%3]:''})}if(!run){run=1;tick()}}
function tick(){cx.clearRect(0,0,cv.width,cv.height);P=P.filter(p=>p.l-->0);P.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=.35;p.vx*=.99;p.rot+=.2;cx.globalAlpha=Math.min(1,p.l/30);if(p.e){cx.font='22px serif';cx.fillText(p.e,p.x,p.y)}else{cx.fillStyle=p.c;cx.save();cx.translate(p.x,p.y);cx.rotate(p.rot);cx.fillRect(-p.r,-p.r/2,p.r*2,p.r);cx.restore()}});if(P.length)requestAnimationFrame(tick);else{run=0;cx.clearRect(0,0,cv.width,cv.height)}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!b.closest('nav')&&e.clientX){boom(e.clientX,e.clientY,12,.5);beep(SND.pop)}});
const ov=document.createElement('div');ov.id='ov';document.body.appendChild(ov);ov.onclick=()=>ov.classList.remove('show');
const bg=document.createElement('div');bg.id='bgfx';document.body.prepend(bg);
['🪙','⭐','💸','🔥','✨','🎯','🪙','🌈'].forEach((e,i)=>{const s=document.createElement('span');s.className='fl';s.textContent=e;s.style.left=(6+i*12)+'%';s.style.animationDuration=(12+i*2.5)+'s';s.style.animationDelay=-(i*3)+'s';document.body.appendChild(s)});
const pt=document.createElement('div');pt.id='pet';pt.tabIndex=0;pt.setAttribute('role','button');pt.setAttribute('aria-label','Pet. Tap to play');pt.innerHTML='<small id="mu" title="Sound on/off">🔊</small><div class="b"></div><span class="e"></span>';document.body.appendChild(pt);
function say(t){pt.querySelector('.b').textContent=t}
function petTap(){pt.classList.remove('jump');void pt.offsetWidth;pt.classList.add('jump');beep(SND.win);const r=pt.getBoundingClientRect();boom(r.left+30,r.top,25,.8);say(['Wheee! 🎉','Again, again!','Feed me savings! 🪙','You’re doing great!','Streak power! 🔥'][Math.random()*5|0])}
pt.onclick=e=>{if(e.target.id=='mu'){mute=!mute;e.target.textContent=mute?'🔇':'🔊';return}petTap()};pt.onkeydown=e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();petTap()}};
function levelUp(){ov.innerHTML=`<div class="pop"><div style="font-size:96px">${EV[Math.min(EV.length-1,lvl()-1)]}</div><h1>LEVEL ${lvl()}!</h1><p>Your pet evolved. Tap to keep playing.</p></div>`;ov.classList.add('show');beep(SND.lvl);[.2,.5,.8].forEach(x=>setTimeout(()=>boom(innerWidth*x,innerHeight*.5,80,1.3),x*600));clearTimeout(ov.h);ov.h=setTimeout(()=>ov.classList.remove('show'),3500)}
award=function(n,why){const b=lvl();S.xp+=n;toast('+'+n+' XP '+why);boom(innerWidth/2,innerHeight*.3,50);beep(SND.win);if(lvl()>b)setTimeout(levelUp,900)};
function spin(){const pr=[5,10,25,50,15,100],i=Math.random()*6|0,w=$('#wh');S.spin=day();save();$('#spin').disabled=true;w.style.transform=`rotate(${360*6-(i*60+30)}deg)`;[0,.4,.8,1.2,1.8,2.4,3].forEach(t=>setTimeout(()=>beep([[300+t*120,0,.05]]),t*1000));setTimeout(()=>{award(pr[i],pr[i]>=50?'JACKPOT!':'lucky spin');if(pr[i]>=50)boom(innerWidth/2,innerHeight/2,150,1.6);save();render()},3600)}
function checkBadges(){S.badges=S.badges||[];const n=BD.filter(b=>!S.badges.includes(b[1])&&b[2]());if(n.length){n.forEach(b=>S.badges.push(b[1]));toast('🏅 Badge: '+n[0][1]);boom(innerWidth/2,innerHeight/3,70);beep(SND.win);save();render()}}
const _r=render;
render=function(){_r();pt.style.display=S&&S.on?'block':'none';if(!(S&&S.on))return;pt.querySelector('.e').textContent=EV[Math.min(EV.length-1,lvl()-1)];if(pt.dataset.t!=tab){pt.dataset.t=tab;const a=alerts();say(a?'Careful! A budget is over the limit 😰':TIPS[tab][Math.random()*2|0])}if(tab=='home'){const b=$('#spin');if(b&&!b.disabled)b.onclick=spin}checkBadges()};
const AIQ=['How am I doing this month?','Where can I cut spending?','Make me a savings plan','Add a 20 min walk task for today','Suggest 3 healthy habits'];
const ab=document.createElement('button');ab.id='aib';ab.textContent='✨ Little Wins';document.body.appendChild(ab);
const ap=document.createElement('div');ap.id='aip';ap.innerHTML='<header><div class="assistant-avatar">✦</div><div class="assistant-heading"><h3>Little Wins Assistant</h3><small>Your everyday money & habits guide</small></div><button class="ghost sm" id="aix" aria-label="Close chat">✕</button></header><div id="aim" aria-live="polite"></div><div class="suggestion-label">TRY ASKING</div><div class="chips"></div><div class="row"><input class="grow" id="aiq" placeholder="Ask about your money or habits"><button id="ais">Send</button></div>';document.body.appendChild(ap);
const box=ap.querySelector('#aim'),H=[];let busy=0,hi=0;
AIQ.forEach(q=>{const c=document.createElement('button');c.className='chip';c.textContent=q;c.onclick=()=>ask(q);ap.querySelector('.chips').appendChild(c)});
function addMsg(w,t){const d=document.createElement('div');d.className='m '+w;d.textContent=t;box.appendChild(d);box.scrollTop=1e9;return d}
function ctx(){const T=totals(),by={};T.tx.filter(t=>t.type=='expense').forEach(t=>by[t.cat]=(by[t.cat]||0)+t.amount);return `You are Penny, the cheerful assistant inside Little Wins, a student budget and habit app (currency rupees). Be friendly, specific and brief: under 120 words, short paragraphs or a few bullets, light emoji. Use only the data below and never invent numbers. You can add tasks or expenses with your tools when the user asks. You are not a licensed financial advisor, so keep advice practical.\nUser: ${S.name}. Level ${lvl()}, streak ${S.streak} days, ${S.xp} XP.\nThis month: income ${T.i}, spent ${T.e}, left ${T.bal}.\nSpending by category: ${JSON.stringify(by)}. Category limits: ${JSON.stringify(S.budgets)}.\nGoals: ${JSON.stringify(S.goals)}. Today's tasks: ${JSON.stringify(S.tasks.filter(t=>t.date==day()).map(t=>[t.title,t.done?'done':'open']))}.`}
function localAssistantReply(message) {
  const text = message.toLowerCase();
  const T = totals();
  const fmt = (amount) => inr(amount);
  const categoryTotals = Object.entries(CATS)
    .map(([category]) => [category, spent(category)])
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  const top = categoryTotals[0];

  // Add an expense from a natural-language request.
  if (/\b(add|log|record)\b/.test(text) && /\b(expense|spent|spend)\b/.test(text)) {
    const amountMatch = text.match(/(?:₹|rs\.?|rupees?\s*)?\s*(\d+(?:\.\d+)?)/i);
    if (!amountMatch) {
      return "Sure! Tell me the amount and category. For example: “Add expense 150 for Food”.";
    }
    const amount = Number(amountMatch[1]);
    const category = Object.keys(CATS).find((name) => text.includes(name.toLowerCase())) || "Other";
    if (!(amount > 0)) return "Please give me an expense amount greater than zero.";
    S.tx.push({
      id: Date.now() + Math.random(),
      type: "expense",
      cat: category,
      amount,
      note: "Added with Little Wins Assistant",
      date: day()
    });
    save();
    render();
    return `Done! I logged ${fmt(amount)} under ${category}. Your spending for this month is now ${fmt(totals().e)}.`;
  }

  // Add a task or habit.
  if (/\b(add|create|make)\b/.test(text) && /\b(task|habit|todo|to-do)\b/.test(text)) {
    let title = message
      .replace(/^(please\s*)?(can you\s*)?(add|create|make)\s+(me\s+)?(a\s+)?(new\s+)?(task|habit|todo|to-do)\s*/i, "")
      .replace(/^(called|named|to)\s+/i, "")
      .trim();
    title = title.replace(/[.!?]+$/, "");
    if (!title || title.length < 2) {
      return "Of course! What should I add? For example: “Add task drink 2L water”.";
    }
    S.tasks.push({
      id: Date.now() + Math.random(),
      title: title.slice(0, 80),
      pri: "Medium",
      date: day(),
      done: 0
    });
    save();
    render();
    return `Added “${title}” to today's tasks. That's one more little win! 🌱`;
  }

  if (/\b(how am i doing|this month|monthly|month summary|my progress)\b/.test(text)) {
    const savingsRate = T.i > 0 ? Math.round((T.bal / T.i) * 100) : 0;
    return `Here's your month so far, ${S.name}:\n\n• Income: ${fmt(T.i)}\n• Expenses: ${fmt(T.e)}\n• Balance: ${fmt(T.bal)}\n• Savings rate: ${savingsRate}%\n\n${T.bal >= 0 ? "You're currently spending within your income. Keep it up!" : "Your expenses are higher than your income. Let's review a few categories and make a plan."}`;
  }

  if (/\b(cut|reduce|save|spending|spend less|overspend|where.*money)\b/.test(text)) {
    if (!top) return "You haven't logged any expenses this month yet. Add your spending in Budget and I'll help you find places to save.";
    const breakdown = categoryTotals.slice(0, 3).map(([category, amount]) => `${category}: ${fmt(amount)}`).join("\n");
    const alertsText = alerts();
    return `Your biggest spending category is ${top[0]} (${fmt(top[1])}).\n\nYour top categories:\n${breakdown}\n\n${alertsText ? "Budget check:\n" + alertsText.replace(/<[^>]*>/g, "") : "Try setting category limits in Budget so you can spot overspending early."}\n\nA good first step is to review your largest category and choose one small expense to reduce this week.`;
  }

  if (/\b(savings plan|save money|saving plan|emergency fund|budget plan)\b/.test(text)) {
    const available = Math.max(0, T.bal);
    const weekly = Math.round(available * 0.2);
    return `Let's make saving manageable:\n\n1. Start by setting aside 20% of your current positive balance (${fmt(weekly)}).\n2. Set a clear target in Goals.\n3. Log expenses daily so your plan uses real numbers.\n4. Review your progress every week.\n\nYour current monthly balance is ${fmt(T.bal)}. This is a simple starting point, not a financial guarantee.`;
  }

  if (/\b(healthy habits|suggest.*habits|habit ideas|what habits)\b/.test(text)) {
    return "Here are 3 small habits to try today:\n\n1. Drink a glass of water after waking up.\n2. Take a 20-minute walk.\n3. Spend 10 minutes planning tomorrow.\n\nI can add any of these to your Tasks tab.";
  }

  if (/\b(task|tasks|todo|to-do|habit|habits|routine)\b/.test(text)) {
    const todayTasks = S.tasks.filter((task) => task.date === day());
    const completed = todayTasks.filter((task) => task.done).length;
    return `You have ${todayTasks.length} tasks for today, and ${completed} completed.\n\n${todayTasks.length ? todayTasks.map((task) => `${task.done ? "✓" : "○"} ${task.title}`).join("\n") : "You haven't added any tasks for today yet."}\n\nYou can ask me to add a task, or open the Tasks tab to manage your routine.`;
  }

  if (/\b(goal|goals|target|saved)\b/.test(text)) {
    if (!S.goals.length) return "You haven't created a savings goal yet. Open Goals, choose a target and I'll help you keep track of your progress.";
    return "Here are your savings goals:\n\n" + S.goals.map((goal) => `• ${goal.name}: ${fmt(goal.saved)} of ${fmt(goal.target)} (${Math.min(100, Math.round(goal.saved / goal.target * 100))}%)`).join("\n");
  }

  if (/\b(hello|hi|hey|good morning|good evening)\b/.test(text)) {
    return `Hey ${S.name}! 👋 I'm your Little Wins companion. I can help you understand your spending, plan savings, review habits and add tasks or expenses. What would you like to work on?`;
  }

  return "I'm here to help you make little wins every day. 🌱\n\nTry asking:\n• How am I doing this month?\n• Where can I cut spending?\n• Make me a savings plan.\n• Add task drink 2L water.\n• Show my tasks today.\n\nI use the information saved in this browser, so keep your budget and tasks updated for more useful answers.";
}

async function ask(message) {
  const text = (message || "").trim();
  if (!text || busy) return;
  ap.querySelector("#aiq").value = "";
  addMsg("me", text);
  busy = 1;
  const reply = addMsg("bot", "One sec…");
  try {
    // This built-in assistant runs locally. It does not depend on Claude,
    // an API key, a remote server, or an internet connection.
    await Promise.resolve();
    reply.textContent = localAssistantReply(text);
    box.scrollTop = 1e9;
  } catch (error) {
    reply.textContent = "I couldn't process that just now. You can still use the Tasks and Budget sections directly.";
  } finally {
    busy = 0;
  }
}
ab.onclick=()=>{ap.classList.toggle('show');if(!hi){hi=1;addMsg('bot','Hi'+(S&&S.name?' '+S.name:'')+'! 👋 I can read your budget, suggest savings, and add tasks or expenses for you. Tap a suggestion or type below.')}};
ap.querySelector('#aix').onclick=()=>ap.classList.remove('show');ap.querySelector('#ais').onclick=()=>ask(ap.querySelector('#aiq').value);ap.querySelector('#aiq').onkeydown=e=>{if(e.key=='Enter')ask(e.target.value)};
const _r2=render;render=function(){_r2();const on=S&&S.on;ab.style.display=on?'block':'none';if(!on)ap.classList.remove('show')};
async function initialiseApp(){
 try{
   const response=await fetch('/api/auth/me');
   if(response.ok){
     const data=await response.json();
     activeEmail=data.user.email;
     S=load()||fresh(data.user.name,data.user.email);
     S.name=data.user.name;S.email=data.user.email;S.on=1;save();
   }else{S=null;}
 }catch(error){S=load(); if(S&&S.on){S.on=0;}}
 render();
}
initialiseApp();


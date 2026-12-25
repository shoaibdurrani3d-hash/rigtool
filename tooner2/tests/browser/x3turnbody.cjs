// 🔄 360 Turn › Body (2026-12-25): the body maker with real clicks on a ready-made builder character - 8 points, move by number, G / R / S,
// arrows, hide, layer order, mirror to the twin bone, what the engine draws at and between the angles, undo, preview, record, reset, the Head tab.
// Body 360 window: real clicks.  node b2.cjs
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1824,height:1080}});const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,300)));p.on('console',m=>m.type()==='error'&&errs.push('CON '+m.text().slice(0,200)));
let fails=0;const ok=(n,c,v)=>{if(!c)fails++;console.log((c?'ok  ':'BAD ')+n+(c?'':' '+JSON.stringify(v)))};
await p.goto((process.env.URL||'http://localhost:5200/'));await p.click('[role=tab][data-mode=character]');await p.waitForSelector('[data-ready=max]');await p.click('[data-ready=max]');await p.waitForFunction(()=>document.querySelectorAll('.char-again').length>0,null,{timeout:60000});await p.waitForTimeout(2000);
const fix=()=>p.evaluate(()=>{const s=window.__t2.useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return n.extra.rig.bfix??null});
const rig=()=>p.evaluate(()=>{const s=window.__t2.useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return{view:n.extra.rig.view,kids:n.children.map(c=>s.nodes[c].name)}});
await p.click('[data-step=views]');await p.waitForTimeout(2500);await p.click('[data-what=body]');await p.waitForTimeout(4000);
ok('body window is open',await p.evaluate(()=>document.querySelector('[data-turn-window]')?.dataset.turnWhat==='body'));
const pts=await p.evaluate(()=>[...document.querySelector('[data-turn-window]').shadowRoot.querySelectorAll('#fc-tpad .pt')].map(q=>q.dataset.k));ok('8 points on the pad',pts.length===8,pts);
const cards=await p.evaluate(()=>[...document.querySelector('[data-turn-window]').shadowRoot.querySelectorAll('.tcard span')].map(q=>q.textContent));ok('8 cards with names',cards.length===8&&cards.includes('Side right')&&cards.includes('Back'),cards);
await p.click('#fc-tpad .pt[data-k="1:0"]');await p.waitForTimeout(1500);
await p.click('.tly[data-n="arm_R"] span');await p.waitForTimeout(400);
await p.locator('#fc-tfix .tnum input[data-k="x"]').fill('20');await p.keyboard.press('Enter');await p.waitForTimeout(800);
let f=await fix();ok('Move X 20 on the arm at Side right is stored by name',f?.vt?.['90:0']?.uaR?.x===20,f);

// G grab on the stage
const st=await p.evaluate(()=>{const r=document.querySelector('[data-turn-window]').shadowRoot;const s=r.querySelector('#fc-tface').getBoundingClientRect();return{x:s.x,y:s.y,w:s.width,h:s.height}});
await p.mouse.move(st.x+st.w/2,st.y+st.h/2);await p.keyboard.press('g');await p.mouse.move(st.x+st.w/2+40,st.y+st.h/2+10,{steps:4});await p.mouse.down();await p.mouse.up();await p.waitForTimeout(600);
f=await fix();ok('G moves the picked part with the mouse',f?.vt?.['90:0']?.uaR?.x>20&&f.vt['90:0'].uaR.y>0,f?.vt?.['90:0']);
await p.keyboard.press('r');await p.mouse.move(st.x+st.w/2+40,st.y+st.h/2+90,{steps:4});await p.mouse.down();await p.mouse.up();await p.waitForTimeout(600);
f=await fix();ok('R turns it',Math.abs(f?.vt?.['90:0']?.uaR?.r??0)>1,f?.vt?.['90:0']);
await p.keyboard.press('s');await p.keyboard.press('y');await p.mouse.move(st.x+st.w/2+40,st.y+st.h/2+160,{steps:4});await p.mouse.down();await p.mouse.up();await p.waitForTimeout(600);
f=await fix();ok('S + Y sizes only its height',f?.vt?.['90:0']?.uaR?.sy!==1&&f.vt['90:0'].uaR.s===1,f?.vt?.['90:0']);
await p.keyboard.press('ArrowLeft');await p.waitForTimeout(300);const x1=(await fix()).vt['90:0'].uaR.x;ok('arrow nudges 1 unit',Math.abs(x1-(f.vt['90:0'].uaR.x-1))<0.01,[x1,f.vt['90:0'].uaR.x]);
// hide
await p.keyboard.press('h');await p.waitForTimeout(500);f=await fix();ok('H hides it at this angle',(f.hide?.['90:0']??[]).includes('arm_R'),f.hide);await p.keyboard.press('h');await p.waitForTimeout(400);
// order: Page Down
const o0=await p.evaluate(()=>[...document.querySelector('[data-turn-window]').shadowRoot.querySelectorAll('.tly')].map(q=>q.dataset.n));
await p.keyboard.press('PageDown');await p.waitForTimeout(700);f=await fix();const o1=await p.evaluate(()=>[...document.querySelector('[data-turn-window]').shadowRoot.querySelectorAll('.tly')].map(q=>q.dataset.n));
ok('Page Down moves the part one layer back at this angle',!!f.order?.[90]&&o1.indexOf('arm_R')===o0.indexOf('arm_R')+1,{o0,o1,ord:f.order});
// mirror
await p.click('#fc-tmirror');await p.waitForTimeout(600);f=await fix();ok('Mirror writes the left twin: the LEFT arm gets it, the other way round',f.vt['270:0']?.uaL&&Math.abs(f.vt['270:0'].uaL.x+f.vt['90:0'].uaR.x)<0.01&&!f.vt['270:0'].uaR,f.vt['270:0']);
// the engine: side right shows the move, front does not, 3/4 is between
const at=async(v,nm)=>p.evaluate(async([v,nm])=>{const S=window.__t2.useApp.getState;const s=S().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);const R=await import('/src/core/rig.ts');const t=R.setRig(s,n.id,r=>({...r,view:v,pose:{}}));const k=t.nodes[n.id].children.map(c=>t.nodes[c]).find(q=>q.name===nm);const t0=R.setRig(s,n.id,r=>({...r,view:v,pose:{},bfix:undefined}));const k0=t0.nodes[n.id].children.map(c=>t0.nodes[c]).find(q=>q.name===nm);return[k.t.x-k0.t.x,k.t.y-k0.t.y,k.t.rot-k0.t.rot]},[v,nm]);
const d90=await at(90,'arm_R'),d0=await at(0,'arm_R'),d45=await at(67.5,'arm_R'),d45b=await at(45,'arm_R'),d270=await at(270,'arm_L'),d270r=await at(270,'arm_R'),h90=await at(90,'hand_R'),t90=await at(90,'torso');
ok('engine: the arm is moved at the side, not at the front or at 3/4, part of the way in between',Math.hypot(d0[0],d0[1])<0.01&&Math.hypot(d45b[0],d45b[1])<0.01&&Math.hypot(d90[0],d90[1])>5&&Math.hypot(d45[0],d45[1])>Math.hypot(d90[0],d90[1])*0.25&&Math.hypot(d45[0],d45[1])<Math.hypot(d90[0],d90[1])*0.8,{d0,d45,d90});
ok('engine: the hand follows its arm (move and turn), the torso stays',Math.hypot(h90[0],h90[1])>5&&Math.abs(h90[2])>1&&Math.hypot(t90[0],t90[1])<0.01,{h90,d90,t90});
ok('engine: on the left side the LEFT arm has it, the right arm does not',Math.hypot(d270[0],d270[1])>5&&Math.hypot(d270r[0],d270r[1])<0.01,{d270,d270r});
// undo / as drawn
await p.keyboard.press('Control+z');await p.waitForTimeout(500);const f2=await fix();ok('Ctrl+Z takes the mirror back',!f2.vt['270:0'],f2.vt);

// preview + record
await p.keyboard.press('Space');await p.waitForTimeout(300);for(let i=0;i<=12;i++){await p.mouse.move(st.x+st.w/2+Math.cos(i/12*6.28)*st.w*0.35,st.y+st.h/2);await p.waitForTimeout(40)}await p.keyboard.press('Space');await p.waitForTimeout(500);
await p.click('#fc-trec');await p.waitForTimeout(200);for(let i=0;i<=20;i++){await p.mouse.move(st.x+st.w/2+i*12,st.y+st.h/2);await p.waitForTimeout(50)}await p.keyboard.press('Space');await p.waitForTimeout(800);
const keys=await p.evaluate(()=>{const s=window.__t2.useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);const tr=(s.anim?.tracks??{})[n.id]??s.anim?.layers;return JSON.stringify(s.anim??null).slice(0,400)});ok('Record writes Turn keys',/rig\.view/.test(keys),keys);
// As drawn
await p.click('[data-tw=reset]');await p.waitForTimeout(600);ok('↺ As drawn takes every change off',!(await fix()),await fix());
// switch to head and back
await p.click('[data-what=head]');await p.waitForTimeout(3500);ok('Head button shows the head maker',await p.evaluate(()=>document.querySelector('[data-turn-window]')?.dataset.turnWhat==='head'));
await p.click('[data-tw=close]');await p.waitForTimeout(500);ok('Done closes',!(await p.evaluate(()=>!!document.querySelector('[data-turn-window]'))));
ok('no page errors',errs.length===0,errs.slice(0,4));console.log(fails?fails+' FAILED':'all ok');await b.close();process.exit(fails?1:0)})()

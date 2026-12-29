// Animate mode on a builder character (2026-12-25): P = the Motion Key Editor poses ITS bones (hand drag = IK, the hand stays under the
// pointer, keys at the playhead + frame 0 as it was), the 2D Motion Key Editor window opens, the Sprite Editor keys a hand drawing, a tap on
// Space plays / pauses, and the Head Turn gizmo's key is what was dragged (not doubled in Setup).
const {chromium}=require('playwright');(async()=>{const URL=process.env.URL||'http://localhost:5200/';const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1824,height:1080}});let errs=0;p.on('pageerror',e=>{errs++;console.log('ERR',e.message.slice(0,300))});p.on('console',m=>{if(m.type()==='error'){errs++;console.log('CON',m.text().slice(0,200))}});
let fails=0;const ok=(n,c,v)=>{if(!c)fails++;console.log((c?'ok  ':'BAD ')+n+(c||v===undefined?'':' '+JSON.stringify(v)))};
await p.goto(URL);await p.click('[role=tab][data-mode=character]');await p.waitForSelector('[data-ready=max]');await p.click('[data-ready=max]');await p.waitForFunction(()=>document.querySelectorAll('[data-card=this]').length>0,null,{timeout:90000});await p.waitForTimeout(1500);
await p.click('[role=tab][data-mode=animate]');await p.waitForTimeout(1500);
const st=()=>p.evaluate(()=>{const st=window.__t2.useApp.getState(),s=st.doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);const tr=(s.anim?.tracks??{})[n.id]??{};const o={};for(const k in tr)o[k]=tr[k].map(q=>[q.f,typeof q.v==='number'?+q.v.toFixed(3):q.v]);return{frame:st.frame,tool:st.tool,playing:st.playing,timeline:st.timeline,hx:n.extra.rig.hx,tr:o}});
const lines=()=>p.evaluate(async()=>{const B=await import('/src/ui/boneTool.ts');const st=window.__t2.useApp.getState(),s=st.doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return B.boneLines(s,n.id).map(L=>({id:L.id,t:window.__t2.worldToClient(L.t[0],L.t[1])}))});
const setF=f=>p.evaluate(f=>window.__t2.useApp.getState().setFrame(f),f);
await setF(20);await p.keyboard.press('p');
ok('P on a builder character: its pose card',await p.waitForSelector('[data-rigpose]',{timeout:8000}).then(()=>true,()=>false));
ok('the 2D Motion Key Editor window opens',await p.waitForSelector('.mke-win[data-mke]',{timeout:8000}).then(()=>true,()=>false));
ok('its picture has a dot per joint',(await p.$$eval('[data-mkej]',e=>e.length))>=15);
ok('the timeline opens',(await st()).timeline===true);
const L=await lines(),hand=L.find(q=>q.id==='haR');
await p.mouse.move(hand.t[0],hand.t[1]);await p.mouse.down();await p.mouse.move(hand.t[0]+50,hand.t[1]-90,{steps:8});await p.mouse.up();await p.waitForTimeout(600);
let s=await st();ok('the hand drag keys the arm at frame 20 and keeps frame 0',JSON.stringify((s.tr['rig.r.uaR']||[]).map(k=>k[0]))==='[0,20]'&&(s.tr['rig.r.uaR']||[])[0][1]===0,s.tr['rig.r.uaR']);
const h2=(await lines()).find(q=>q.id==='haR'),off=Math.hypot(h2.t[0]-hand.t[0]-50,h2.t[1]-hand.t[1]+90);ok('the hand stays under the pointer (within 8 px)',off<8,Math.round(off));
await setF(0);await p.waitForTimeout(300);const h0=(await lines()).find(q=>q.id==='haR');ok('frame 0 is still the first pose',Math.hypot(h0.t[0]-hand.t[0],h0.t[1]-hand.t[1])<2);
await setF(10);await p.waitForTimeout(300);const h10=(await lines()).find(q=>q.id==='haR'),d10=Math.hypot(h10.t[0]-hand.t[0],h10.t[1]-hand.t[1]);ok('frame 10 is in between',d10>15&&d10<95,Math.round(d10));
// Part window: another hand drawing = a sprite key
await setF(30);await p.click('[data-rp=part]');await p.waitForSelector('.pp');await p.locator('.pp [data-pppart=hand_R]').first().click();await p.waitForSelector('.pp [data-pptile]');await p.locator('.pp [data-pptile^="Fist"]').first().click();await p.waitForTimeout(500);s=await st();
const sk=Object.entries(s.tr).find(([k])=>k.startsWith('rig.p.'));ok('Part window: a hand drawing key at frame 30 (frame 0 kept)',!!sk&&JSON.stringify(sk[1].map(k=>k[0]))==='[0,30]',sk);
// Space: a tap plays / pauses (also right after a button click)
await p.keyboard.press('Space');await p.waitForTimeout(500);ok('Space (tap) plays',(await st()).playing===true);await p.keyboard.press('Space');await p.waitForTimeout(300);ok('Space again pauses',(await st()).playing===false);
await p.mouse.click(700,220);await p.keyboard.down('Space');await p.mouse.move(700,300);await p.mouse.down();await p.mouse.move(760,330,{steps:4});await p.mouse.up();await p.keyboard.up('Space');await p.waitForTimeout(200);ok('Space + drag pans (no play)',(await st()).playing===false);
// Head Turn gizmo: the key is what was dragged
await setF(40);await p.evaluate(()=>window.__t2.useApp.getState().setTool('hturn'));await p.waitForTimeout(800);
const ring=await p.evaluate(async()=>{const H=await import('/src/ui/headTurn.tsx');const st=window.__t2.useApp.getState(),s=st.doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);const g=H.ringOf(s,n.id);return{c:window.__t2.worldToClient(g.cx,g.cy),e:window.__t2.worldToClient(g.cx+g.R*0.8,g.cy)}});
await p.mouse.move(ring.c[0],ring.c[1]);await p.mouse.down();await p.mouse.move(ring.c[0]+(ring.e[0]-ring.c[0])*0.25,ring.c[1],{steps:5});const during=(await st()).hx;await p.mouse.up();await p.waitForTimeout(500);
s=await st();const hk=(s.tr['rig.hx']||[]).find(k=>k[0]===40);ok('Head Turn: the key holds the dragged value (not doubled)',!!hk&&Math.abs(hk[1]-during)<0.01&&during>0.1,{during,key:hk});
ok('no page errors',!errs,errs);console.log(fails?fails+' FAILED':'all ok');await b.close();process.exit(fails?1:0)})()

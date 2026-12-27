// 🔄 360 Turn › Head (2026-12-26): the iris is its own row (Iris L / R, apart from the eye's white) - it moves alone, and goes with its eye.
// Also: the build label beside the logo, and the Head | Body switch on top of the window.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1600,height:950}});let errs=0;p.on('pageerror',e=>{errs++;console.log('ERR',e.message.slice(0,300))});p.on('console',m=>{if(m.type()==='error'){errs++;console.log('CON',m.text().slice(0,200))}});
let fails=0;const ok=(n,c,v)=>{if(!c)fails++;console.log((c?'ok  ':'BAD ')+n+(c||v===undefined?'':' '+JSON.stringify(v)))};const shot=n=>process.env.SHOTS?p.screenshot({path:process.env.SHOTS+'/x7_'+n+'.png'}):Promise.resolve();
await p.goto(process.env.URL||'http://localhost:5200/');
const lab=await p.locator('.t2-build').textContent();ok('the build label shows a date and a commit',/^\d{4}-\d\d-\d\d · \w+$/.test(lab||''),lab);
await p.click('[role=tab][data-mode=character]');await p.waitForSelector('[data-ready=theo]');await p.click('[data-ready=theo]');await p.waitForFunction(()=>document.querySelectorAll('[data-card=this]').length>0,null,{timeout:90000});await p.waitForTimeout(1500);
await p.click('[data-step=views]');await p.waitForTimeout(3500);
const click=async(sel,o)=>{await p.locator(sel).first().click(o);await p.waitForTimeout(300)};
const pt=k=>p.evaluate(k=>{const s=window.__t2.useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return n.extra.rig.h360.fix?.pts?.[k]??null},k);
ok('the window has the Head | Body switch',await p.locator('[data-what=head]').count()===1&&await p.locator('[data-what=body]').count()===1);
const rows=await p.locator('.tly').evaluateAll(e=>e.map(q=>q.dataset.n));ok('rows: Eye L, Eye R, Iris L, Iris R',['Eye L','Eye R','Iris L','Iris R'].every(n=>rows.includes(n)),rows);
ok('each iris lies right in front of its eye',rows.indexOf('Iris L')===rows.indexOf('Eye L')-1&&rows.indexOf('Iris R')===rows.indexOf('Eye R')-1,rows);
await click('#fc-tpad .pt[data-k="1:0"]');const T=n=>p.evaluate(n=>{const a=window.__tw.src.at(0.5,0).at[n];return a&&a.T?[a.T[4],a.T[5]]:[0,0]},n);
await click('.tly[data-n="Iris L"]');for(let i=0;i<5;i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(60)}await p.waitForTimeout(400);
let q=await pt('1:0');ok('arrow keys move the iris alone',Math.abs((q?.xf?.['Iris L']?.x??0)-0.05)<1e-6&&!q?.xf?.['Eye L'],q);await shot('iris');
const i0=await T('Iris L');
await click('.tly[data-n="Eye L"]');for(let i=0;i<6;i++){await p.keyboard.press('ArrowUp');await p.waitForTimeout(60)}await p.waitForTimeout(400);
q=await pt('1:0');const e1=await T('Eye L'),i1=await T('Iris L');ok('the eye moved',Math.abs((q?.xf?.['Eye L']?.y??0)+0.06)<1e-6,q);
ok('its iris went along (same way up) and kept its own move',Math.abs(i1[1]-e1[1])<0.01&&Math.abs(e1[1])>1&&Math.abs(i1[0]-i0[0])<0.01,{e1,i0,i1});await shot('eye');
ok('the other eye and iris stayed',(await T('Iris R'))[1]===0&&(await T('Eye R'))[1]===0);
await click('.tly[data-n="Iris L"] .eye');q=await pt('1:0');ok('👁 hides the iris alone at this point',q?.xf?.['Iris L']?.h===1&&!q?.xf?.['Eye L']?.h,q);
await p.keyboard.press('Control+z');await p.waitForTimeout(300);q=await pt('1:0');ok('undo brings it back',!q?.xf?.['Iris L']?.h,q);
ok('no page errors',!errs,errs);console.log(fails?fails+' FAILED':'all ok');await b.close();process.exit(fails?1:0)})()

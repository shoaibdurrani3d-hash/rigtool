// 🔄 360 Turn › Head (2026-12-25): the head maker with real clicks on a ready-made builder character (29 checks: points, layouts, move, deform,
// hide, order, masks, mirror, copy / paste, average, reset, keys G / R / S, preview, record, undo / redo).
const {chromium}=require('playwright'),fs=require('fs');(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1600,height:950}});p.on('pageerror',e=>console.log('ERR',e.message.slice(0,300)));p.on('console',m=>m.type()==='error'&&console.log('CON',m.text().slice(0,200)));await p.goto(process.env.URL||'http://localhost:5200/');await p.click('[role=tab][data-mode=character]');await p.waitForSelector('[data-ready=max]');await p.click('[data-ready=max]');await p.waitForFunction(()=>document.querySelectorAll('[data-card=this]').length>0,null,{timeout:90000});await p.waitForTimeout(1500);
await p.click('[data-step=views]');await p.waitForTimeout(1200);
const fix=()=>p.evaluate(async()=>{const{useApp}={useApp:window.__t2.useApp};const s=useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return n.extra.rig.h360.fix??null});
const pt=async k=>(await fix())?.pts?.[k];let fails=0;const ok=(n,c,v)=>{if(!c)fails++;console.log((c?'ok  ':'BAD ')+n+(c?'':' '+JSON.stringify(v)))};
const shot=n=>process.env.SHOTS?p.screenshot({path:process.env.SHOTS+'/tw_'+n+'.png'}):Promise.resolve();const click=async(sel,o)=>{await p.locator(sel).first().click(o);await p.waitForTimeout(250)};const tip=()=>p.locator('#fc-ttip').textContent();
const face=await p.locator('#fc-tface').boundingBox(),C=[face.x+face.width/2,face.y+face.height/2];
await click('#fc-tpad .pt[data-k="1:0"]');
// pick on the picture, drag to move
await p.mouse.move(C[0]+40,C[1]-20);await p.mouse.down();await p.mouse.move(C[0]+70,C[1]-20,{steps:4});await p.mouse.up();await p.waitForTimeout(300);let f=await fix();ok('click + drag on the picture moves a part',f&&Object.keys(f.pts['1:0']?.xf??{}).length===1,f);console.log('   picked',Object.keys(f?.pts['1:0']?.xf??{}));
await p.keyboard.press('Control+z');await p.waitForTimeout(250);f=await fix();ok('undo takes the drag back',!f?.pts['1:0']?.xf,f);await p.keyboard.press('Control+y');await p.waitForTimeout(250);ok('redo',!!(await pt('1:0'))?.xf,await fix());await p.keyboard.press('Control+z');await p.waitForTimeout(250);
await click('.tly[data-n="Mouth"] span');
const box=await p.locator('#fc-thand polygon').boundingBox();ok('box round the mouth is mouth size',box&&box.height<120&&box.width<220,box);await shot('a');
// numbers
await p.locator('#fc-tfix .tnum input[data-k="x"]').fill('-8');await p.keyboard.press('Enter');await p.waitForTimeout(250);ok('Move X -8',Math.abs((await pt('1:0')).xf.Mouth.x+0.08)<1e-6,await pt('1:0'));
// G / R / S
await p.locator('.tly[data-n="Mouth"] span').first().click();await p.mouse.move(C[0],C[1]);await p.keyboard.press('g');await p.mouse.move(C[0]+40,C[1]+30,{steps:3});await p.keyboard.press('x');await p.mouse.move(C[0]+60,C[1]+30,{steps:2});await p.keyboard.press('Enter');await p.waitForTimeout(250);let o=(await pt('1:0')).xf.Mouth;ok('G + X moves only sideways',o.x>-0.05&&Math.abs(o.y??0)<1e-6,o);
await p.mouse.move(C[0]+100,C[1]);await p.keyboard.press('r');await p.mouse.move(C[0]+100,C[1]+60,{steps:3});await p.mouse.down();await p.mouse.up();await p.waitForTimeout(250);o=(await pt('1:0')).xf.Mouth;ok('R turns',Math.abs(o.r)>5,o);
await p.keyboard.press('s');await p.mouse.move(C[0]+300,C[1]+60,{steps:3});await p.keyboard.press('Escape');await p.waitForTimeout(250);const o2=(await pt('1:0')).xf.Mouth;ok('S then Esc = back as it was',JSON.stringify(o)===JSON.stringify(o2),o2);
await p.keyboard.press('ArrowUp');await p.waitForTimeout(250);ok('arrow nudges',Math.abs((await pt('1:0')).xf.Mouth.y+0.01)<1e-6,await pt('1:0'));
await p.keyboard.press('PageUp');await p.waitForTimeout(250);ok('Page Up = order at this point',(await pt('1:0')).order?.head?.length>5,await pt('1:0'));
// hide
await click('.tly[data-n="Nose"] .eye');ok('hide the nose here',(await pt('1:0')).xf.Nose.h===1,await pt('1:0'));await shot('b');await click('.tly[data-n="Nose"] .eye');ok('show it again',!((await pt('1:0')).xf.Nose?.h>=.5),await pt('1:0'));
// deform
await click('.tly[data-n="Mouth"] span');await click('#fc-tfix [data-t="dv"]');for(const g of ['2','3','4','8','p']){await click(`#fc-tgrid [data-g="${g}"]`);const n=await p.locator('#fc-thand .h').count();ok('grid '+g,n===({2:4,3:9,4:16,8:64,p:8})[g],n)}
await click('#fc-tgrid [data-g="4"]');const h=await p.locator('#fc-thand .h').nth(0).boundingBox();await p.mouse.move(h.x+h.width/2,h.y+h.height/2);await p.mouse.down();await p.mouse.move(h.x-20,h.y-25,{steps:5});await p.mouse.up();await p.waitForTimeout(300);ok('a handle bends the mouth',(await pt('1:0')).dv?.Mouth?.some(v=>Math.abs(v)>.05),await pt('1:0'));await shot('c');
await click('#fc-tdvreset');ok('reset bend',!(await pt('1:0')).dv?.Mouth,await pt('1:0'));
// mirror copy paste average reset
await click('#fc-tfix [data-t="xf"]');await click('#fc-tmirror');ok('mirror to Left',Math.abs((await pt('-1:0'))?.xf?.Mouth?.x+(await pt('1:0')).xf.Mouth.x)<1e-6,await pt('-1:0'));await click('#fc-tcopy');await click('#fc-tpad .pt[data-k="0:1"]');await click('#fc-tpaste');ok('paste to Up',!!(await pt('0:1'))?.xf?.Mouth,await pt('0:1'));await click('#fc-tpad .pt[data-k="1:1"]');await click('#fc-tavg');ok('average at Up-Right',!!(await pt('1:1'))?.xf?.Mouth,await pt('1:1'));await click('#fc-tresetp');ok('reset point',!Object.keys((await pt('1:1'))?.xf??{}).length,await pt('1:1'));
// masks, onion
await click('.tly[data-n="Nose"] .mk');await click('#fc-tonion');await click('#fc-tpad .pt[data-k="0:1"]');await shot('d');await click('#fc-tonion');
// layouts keep the changes
for(const l of ['25','full','quick','9']){await click(`#fc-tlay [data-l="${l}"]`);f=await fix();ok('layout '+l+' keeps changes',Object.values(f.pts).some(q=>q.xf?.Mouth),f)}
// preview and record
await p.locator('#fc-tprev').click();await p.mouse.move(C[0]-150,C[1],{steps:5});await p.waitForTimeout(200);await shot('e');await p.keyboard.press(' ');
await p.locator('#fc-trec').click();for(let i=0;i<20;i++){await p.mouse.move(C[0]-200+i*20,C[1]+Math.sin(i/3)*60);await p.waitForTimeout(40)}await p.keyboard.press(' ');await p.waitForTimeout(500);console.log('   tip:',await tip());const keys=await p.evaluate(async()=>{const{useApp}={useApp:window.__t2.useApp};const s=useApp.getState().doc.scene,t=s.anim?.tracks??{};return Object.values(t).flatMap(q=>['rig.hx','rig.hy'].map(k=>q[k]?.length??0))});ok('record writes head keys',keys.some(v=>v>3),keys);await shot('f');
await click('[data-tw=reset]');f=await fix();ok('Generated turn = all changes off',!f||!Object.keys(f.pts).length,f);await click('[data-hl="0"]');await click('[data-tw=close]');await p.waitForTimeout(400);await shot('g');
console.log(fails?fails+' FAILED':'all ok');await b.close();process.exit(fails?1:0)})()

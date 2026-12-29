// The whole app, quickly (2026-12-25): every mode, every tool picked and dragged on the canvas, every fold of the mode panel, undo / redo.
// Fails on any page error or console error.  Run: (npx vite --port 5200 &) ; node tests/browser/x1smoke.cjs   (URL=... for another server)
// the whole app, quickly: every mode, every tool (pick it, drag on the canvas, Esc), every menu item of Windows, every fold in the mode panel.
// MODES=environment,camera,menu = only these (run a few side by side: all in one go takes long on a slow computer).
// Reports page errors and console errors with the step that caused them.  node smoke.cjs [port]
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1824,height:1080}});let step='start';const errs=[];p.on('pageerror',e=>errs.push(step+' :: PAGE '+e.message.slice(0,260)));p.on('console',m=>{if(m.type()==='error'&&!/GL Driver|ReadPixels|favicon/.test(m.text()))errs.push(step+' :: CON '+m.text().slice(0,260))});p.on('dialog',d=>d.dismiss().catch(()=>{}));
await p.goto((process.env.URL||'http://localhost:5200/'));await p.waitForSelector('.t2-top');await p.waitForTimeout(1500);
const only=(process.env.MODES||'').split(',').filter(Boolean),T0=Date.now(),modes=(await p.evaluate(()=>[...document.querySelectorAll('[role=tab][data-mode]')].map(q=>q.dataset.mode))).filter(m=>!only.length||only.includes(m));let n=0;
const cv=async()=>p.locator('.t2-viewport').first().boundingBox();
for(const m of modes){step='mode '+m;await p.click('[role=tab][data-mode='+m+']');await p.waitForTimeout(1500);
 if(m==='character'){step='character: add Max';await p.click('[data-ready=max]');await p.waitForFunction(()=>document.querySelectorAll('[data-card=this]').length>0,null,{timeout:60000});await p.waitForTimeout(2000)}
 const tools=await p.evaluate(()=>[...new Set([...document.querySelectorAll('.t2-tools [data-tool]')].map(q=>q.dataset.tool))]);
 for(const t of tools){step=m+' tool '+t;try{await p.evaluate(t=>window.__t2.useApp.getState().setTool(t),t);await p.waitForTimeout(150);const r=await cv();await p.mouse.move(r.x+r.width*0.45,r.y+r.height*0.5);await p.mouse.down();await p.mouse.move(r.x+r.width*0.55,r.y+r.height*0.62,{steps:4});await p.mouse.up();await p.waitForTimeout(150);await p.mouse.click(r.x+r.width*0.6,r.y+r.height*0.4);await p.keyboard.press('Escape');await p.keyboard.press('Escape');n++}catch(e){errs.push(step+' :: TEST '+e.message.slice(0,160))}}
 step=m+' select';await p.evaluate(()=>window.__t2.useApp.getState().setTool('select'));
 // folds / cards of the mode panel
 const heads=await p.locator('.t2-left h4, .t2-left summary, .mode-panel h4, .mode-panel summary, .char-panel h4, .char-panel summary').count().catch(()=>0);
 for(let i=0;i<Math.min(heads,40);i++){step=m+' fold '+i;try{const h=p.locator('.t2-left h4, .t2-left summary, .mode-panel h4, .mode-panel summary, .char-panel h4, .char-panel summary').nth(i);if(await h.isVisible()){await h.click({timeout:1500,position:{x:60,y:8}});await p.waitForTimeout(120);n++}}catch(e){}}
 step=m+' undo/redo';for(let i=0;i<4;i++)await p.keyboard.press('Control+z');for(let i=0;i<2;i++)await p.keyboard.press('Control+y');await p.waitForTimeout(300);
 console.log(m,'done after',Math.round((Date.now()-T0)/1000)+' s');
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/smoke_'+m+'.png'});
}
// Windows menu: every entry
if(!only.length||only.includes('menu')){step='Windows menu';await p.click('.t2-top >> text=Windows');await p.waitForTimeout(300);const wn=await p.locator('.t2-menu-pop button, .menu-pop button, .t2-top .menu button').count();console.log('windows menu entries',wn);await p.keyboard.press('Escape');await p.mouse.click(900,700);
for(let i=0;i<wn;i++){try{await p.click('.t2-top >> text=Windows');await p.waitForTimeout(150);const it=p.locator('.t2-menu-pop button, .menu-pop button, .t2-top .menu button').nth(i);const tx=(await it.textContent().catch(()=>''))||'';step='Windows › '+tx.trim().slice(0,30);if(await it.isVisible()&&await it.isEnabled()){await it.click({timeout:1500});await p.waitForTimeout(400);n++}else await p.keyboard.press('Escape')}catch(e){await p.keyboard.press('Escape').catch(()=>{})}}

}
console.log('actions done',n,'| errors',errs.length);[...new Set(errs)].slice(0,40).forEach(e=>console.log('  '+e));await b.close();console.log(errs.length?errs.length+' FAILED':'all ok');process.exit(errs.length?1:0)})()

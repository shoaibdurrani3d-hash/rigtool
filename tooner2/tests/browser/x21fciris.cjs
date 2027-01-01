// 🙂 Face Creator head: the iris is its own layer inside its eye (2027-01-01). 360 Turn on the character: rows Eye L / R and Iris L / R, the
// iris moves alone, goes with its eye, hides alone. The Face Creator's own 360 Turn has the same rows.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']}),p=await b.newPage({viewport:{width:1700,height:1000}});let errs=0;p.on('pageerror',e=>{errs++;console.log('ERR',e.message.slice(0,300))});p.on('console',m=>{if(m.type()==='error'){errs++;console.log('CON',m.text().slice(0,200))}});
let fails=0;const ok=(n,c,v)=>{if(!c)fails++;console.log((c?'ok  ':'BAD ')+n+(c||v===undefined?'':' '+JSON.stringify(v)))};const shot=n=>process.env.SHOTS?p.screenshot({path:process.env.SHOTS+'/x21_'+n+'.png'}):Promise.resolve();
await p.goto(process.env.URL||'http://localhost:5200/');await p.click('[role=tab][data-mode=character]');await p.click('[data-body-open]');await p.waitForSelector('[data-bodymaker]');
const F=p.frameLocator('iframe[title="Body Creator"]');await F.locator('[data-pst]').first().waitFor();await F.locator('[data-tab=pstyle]').click();await F.locator('[data-pst=comic]').click();await p.click('[data-bm=apply]');await p.waitForTimeout(1200);
await p.click('[data-step=create]');await p.waitForTimeout(400);await p.click('[data-body-head]');await p.waitForSelector('[data-facemaker]');const FF=p.frameLocator('iframe[title="Face Creator"]');await FF.locator('[data-fst]').first().waitFor();await p.waitForTimeout(600);await FF.locator('[data-fst=cartoon]').click();await p.waitForTimeout(700);await p.click('[data-fm=apply]');await p.waitForTimeout(3500);
const tree=await p.evaluate(()=>{const s=window.__t2.useApp.getState().doc.scene,n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig),h=n.extra.rig.h360.frame,ir=['L','R'].map(d=>s.nodes[h+'_Iris_'+d]);return{h,ir:ir.map(g=>g?{name:g.name,kids:g.children.length,up:s.nodes[g.parent].name}:null)}});
ok('each eye holds an Iris group with its shapes',tree.ir.every(g=>g&&g.kids>0&&/^Eye [LR] \(masked\)$/.test(g.up)),tree);
await p.click('[data-turn360]');await p.waitForTimeout(3500);
const click=async(sel,o)=>{await p.locator(sel).first().click(o);await p.waitForTimeout(300)};
const pt=k=>p.evaluate(k=>{const s=window.__t2.useApp.getState().doc.scene;const n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig);return n.extra.rig.h360.fix?.pts?.[k]??null},k);
const rows=await p.locator('.tly').evaluateAll(e=>e.map(q=>q.dataset.n));ok('rows: Eye L, Eye R, Iris L, Iris R',['Eye L','Eye R','Iris L','Iris R'].every(n=>rows.includes(n)),rows);
ok('each iris lies right in front of its eye',rows.indexOf('Iris L')===rows.indexOf('Eye L')-1&&rows.indexOf('Iris R')===rows.indexOf('Eye R')-1,rows);
const box=n=>p.evaluate(n=>window.__tw.src.at(0,0).S.box[n],n),eL=await box('Eye L'),eR=await box('Eye R');ok('Eye L is the eye on the left of the picture',eL&&eR&&eL[0]<eR[0],{eL,eR});
await click('#fc-tpad .pt[data-k="1:0"]');await shot('before');const T=n=>p.evaluate(n=>{const a=window.__tw.src.at(0.5,0).at[n];return a&&a.T?[a.T[4],a.T[5]]:[0,0]},n);
await click('.tly[data-n="Iris L"]');for(let i=0;i<6;i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(60)}await p.waitForTimeout(400);
let q=await pt('1:0');ok('arrow keys move the iris alone',Math.abs((q?.xf?.['Iris L']?.x??0)-0.06)<1e-6&&!q?.xf?.['Eye L'],q);await shot('iris');
const i0=await T('Iris L');ok('the iris moved on the picture, its eye did not',Math.abs(i0[0])>0.3&&(await T('Eye L'))[0]===0,i0);
await click('.tly[data-n="Eye L"]');for(let i=0;i<6;i++){await p.keyboard.press('ArrowUp');await p.waitForTimeout(60)}await p.waitForTimeout(400);
q=await pt('1:0');const e1=await T('Eye L'),i1=await T('Iris L');ok('the eye moved',Math.abs((q?.xf?.['Eye L']?.y??0)+0.06)<1e-6,q);
ok('its iris went along (same way up) and kept its own move',Math.abs(i1[1]-e1[1])<0.01&&Math.abs(e1[1])>0.3&&Math.abs(i1[0]-i0[0])<0.01,{e1,i0,i1});await shot('eye');
ok('the other eye and iris stayed',(await T('Iris R'))[1]===0&&(await T('Eye R'))[1]===0);
const px=()=>p.locator('#fc-tface canvas').first().evaluate(c=>{const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<120&&d[i+1]<80&&d[i+2]<60)n++;return n}),dark0=await px();
await click('.tly[data-n="Iris L"] .eye');q=await pt('1:0');ok('👁 hides the iris alone at this point',q?.xf?.['Iris L']?.h===1&&!q?.xf?.['Eye L']?.h,q);await p.waitForTimeout(600);await shot('hidden');const dark1=await px();ok('the picture shows the eye without its iris',dark1<dark0-40,{dark0,dark1});
await p.keyboard.press('Control+z');await p.waitForTimeout(300);q=await pt('1:0');ok('undo brings it back',!q?.xf?.['Iris L']?.h,q);
await click('[data-tw=close]');await p.waitForTimeout(500);
// a blink and a look still work on the canvas (the drawn expressions go by the shapes' ids)
const eyes=await p.evaluate(()=>{const A=window.__t2.useApp,s0=A.getState().doc.scene,n=Object.values(s0.nodes).find(q=>q.extra&&q.extra.rig),h=n.extra.rig.h360.frame,mid=s=>{const g=s.nodes[h+'_Iris_L'],xs=[];for(const c of g.children){const m=(s.nodes[c].geom.d.match(/-?\d*\.?\d+/g)||[]).map(Number);for(let i=0;i<m.length;i+=2)xs.push(m[i])}return (Math.min(...xs)+Math.max(...xs))/2};return{has:!!n.extra.rig.fx,x0:mid(s0)}});ok('the face has its expressions',eyes.has,eyes);
// the Face Creator's own 360 Turn of this face: the same rows; the iris' move goes onto the character with the face
await p.click('[data-body-head]');await p.waitForSelector('[data-facemaker]');await p.waitForTimeout(1500);await p.click('[data-fm=turn]');await p.waitForTimeout(2500);
const rows2=await p.locator('.tly').evaluateAll(e=>e.map(q=>q.dataset.n));ok('Face Creator 360 Turn: Iris L / R right in front of their eyes',rows2.indexOf('Iris L')===rows2.indexOf('Eye L')-1&&rows2.indexOf('Iris R')===rows2.indexOf('Eye R')-1,rows2);
await click('#fc-tpad .pt[data-k="1:0"]');const svg0=await p.locator('#fc-tface').first().innerHTML();await click('.tly[data-n="Iris L"]');for(let i=0;i<8;i++){await p.keyboard.press('ArrowRight');await p.waitForTimeout(60)}await p.waitForTimeout(500);const svg1=await p.locator('#fc-tface').first().innerHTML();await shot('fcturn');
const part=(v,n)=>(v.split('data-tl="'+n+'"')[1]||'').split('data-tl=')[0];ok('the iris moved in the picture, the other one did not',part(svg1,'Iris L')!==part(svg0,'Iris L')&&part(svg1,'Iris L').length>50&&part(svg1,'Iris R')===part(svg0,'Iris R'));
await click('[data-tw=put]');await p.waitForTimeout(4000);
const put=await p.evaluate(()=>{const s=window.__t2.useApp.getState().doc.scene,n=Object.values(s.nodes).find(q=>q.extra&&q.extra.rig),h=n.extra.rig.h360;return{x:h.pts['1:0']?.xf?.[h.frame+'_Iris_L']?.x,eye:Object.keys(h.pts['1:0']?.xf??{}).length,has:!!s.nodes[h.frame+'_Iris_L'],order:Object.values(h.pts).some(q=>Object.values(q.order??{}).some(l=>l.some(i=>/_Iris_/.test(i))))}});
ok('put on the character: the iris group has its own move at that point, and is in no order list',put.has&&put.x>1&&put.eye>3&&!put.order,put);
ok('no page errors',!errs,errs);console.log(fails?fails+' FAILED':'all ok');await b.close();process.exit(fails?1:0)})()

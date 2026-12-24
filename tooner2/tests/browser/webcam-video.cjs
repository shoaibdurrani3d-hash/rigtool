// a made "camera" video: a Face Creator face on Max's body, keyed expressions, filmed by the app itself
const { chromium } = require("playwright"); const SP=(process.env.OUT||require("os").tmpdir()); const which=process.argv[2]||"Realistic man";
(async()=>{ const b=await chromium.launch(), p=await b.newPage({viewport:{width:1720,height:1000}}); p.on("pageerror",e=>console.log("ERR",String(e).slice(0,300)));
await p.goto((process.env.URL||"http://localhost:5200/")); await p.waitForFunction(()=>window.__t2&&window.__t2.useApp.getState().modeReady,null,{timeout:60000});
const r=await p.evaluate(async(which)=>{ const [doc,anim,bc,cmp,fc,ft,fk,rig]=await Promise.all(["/src/core/doc.ts","/src/core/anim.ts","/src/modes/baseChars.ts","/src/core/composer.ts","/src/core/faceCreator/index.ts","/src/core/faceTrack.ts","/src/core/faceKeys.ts","/src/core/rig.ts"].map(u=>import(u)));
 let s={...doc.emptyScene(),frame:{...doc.emptyScene().frame,bg:"#8fa0ab"},anim:{...anim.newAnim(),frames:340}};
 const m=bc.addBaseChar(s,await bc.loadBaseChar("max"),960,540); s=cmp.putFace(m.scene,m.id,{...fc.HUMAN_STARTS.find(q=>q.n===which).p}); s=ft.ensureLook(s,m.id);
 const hb="rig.r."+fk.headBoneOf(s,m.id), e=(f,x)=>"rig.e."+f+"."+x, both=(k,x)=>[e(k+"L",x),e(k+"R",x)];
 const seg=[["neutral",{}],["smile",{[e("mouth","Smile")]:1}],["open",{[e("mouth","Open")]:1.4}],["browsup",Object.fromEntries(both("brow","Raise").map(q=>[q,1.2]))],["browsdown",Object.fromEntries(both("brow","Angry").map(q=>[q,1]))],["blink",Object.fromEntries(both("eye","Blink").map(q=>[q,1]))],["lookL",Object.fromEntries(both("iris","Look Left").map(q=>[q,1]))],["lookR",Object.fromEntries(both("iris","Look Right").map(q=>[q,1]))],["turnL",{"rig.hx":-0.3}],["turnR",{"rig.hx":0.3}],["up",{"rig.hy":0.7}],["down",{"rig.hy":-0.7}],["tiltPlus",{[hb]:18}],["neutral2",{}]];
 const props=[...new Set(seg.flatMap(([,v])=>Object.keys(v)))]; for(const q of props) seg.forEach(([,v],i)=>{ const f=i*24; for(const [ff,x] of [[f+6,v[q]??0],[f+20,v[q]??0]]) s=anim.setKey(s,m.id,q,ff,x); });
 const a=window.__t2.useApp.getState(); a.loadDoc({...a.doc,scene:s}); window.__t2.useApp.getState().select([]); const R=rig.rigOf(s.nodes[m.id]);
 return {id:m.id,seg:seg.map(q=>q[0]),look:Object.keys(R.fx.exp.irisL||{}),mode:R.fx.mode,q:R.h360.quick,lay:R.h360.layout};},which);
console.log(JSON.stringify(r));
await p.addStyleTag({content:".t2-overlay{display:none!important}"});
await p.evaluate(()=>{const S=window.__t2.useApp.getState(); S.setView({cx:960,cy:281,zoom:5.4}); S.setFrame(0);}); await p.waitForTimeout(700);
const fs=require("fs"); fs.mkdirSync(SP+"/f",{recursive:true}); const [k,n]=(process.argv[3]||"0/1").split("/").map(Number); const clip={x:349+223,y:38+140,width:640,height:480};
for(let i=k;i<168;i+=n){ await p.evaluate(async(f)=>{window.__t2.useApp.getState().setFrame(f); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},i*2); await p.screenshot({path:SP+"/f/"+String(i).padStart(4,"0")+".jpg",type:"jpeg",quality:92,clip}); }
await b.close(); })();

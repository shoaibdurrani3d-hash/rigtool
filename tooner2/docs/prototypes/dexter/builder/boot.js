// ------------------------------------------------------------------ start
window.__fb={get S(){return S},get G(){return G},get sel(){return sel},get view(){return view},get pen(){return pen},get tab(){return tab},get tool(){return tool},draw,PAGE};
// inside Tooner its own 🔄 360 Turn window changes the turn (one maker): the angle bar stays for looking and drawing from every side
if(window.parent!==window)for(const k in TABS)TABS[k]=TABS[k].filter(t=>t[0]!=="turn");
ui();fit();
// inside Tooner (its window holds this page in a frame): hand the character over / open a saved one. A face without a body gets one here first.
const tnBody=T=>{if(T.mode==="box")T.mode="body";if(!T.B){T.B=newBody(T.sex||"m");dress(T.B,OUTFITS[T.B.sex][0]);setBody(T)}return T},tnPack=T=>{try{const d=tnExport(T);d.state=T;d.name=T.name||(T.sex==="f"?"Dexter woman":"Dexter man");return d}finally{mCache=null;curSt=S}};
// one of the ready people with a body and clothes of its own
const tnReady=i=>{const c=CHARS[i],s=character(c),k=CHARS.slice(0,i).filter(q=>q.sex===c.sex).length,O=OUTFITS[c.sex];s.mode="body";s.B=newBody(c.sex);dress(s.B,O[k%O.length]);setBody(s);s.name=c.n;return s};
let tnBase=hi;
window.__tn={body:{open(h,s,at){profOpen(h,s,at)},get(){return pfSpec()},changed(){return hi!==0},state(){return S},view(v,p){pfGo(v);pfP=p||0;ui();paint()}},get(){return tnPack(tnBody(clone(S)))},state(){return clone(S)},changed(){return hi!==tnBase},set(d){openState(clone(d));tnBase=hi},list(){return CHARS.map(c=>({n:c.n,sex:c.sex}))},make(i){return tnPack(tnReady(i))},ready(i){openState(tnReady(i))},shot(){const T=clone(S);T.va=T.ha=0;T.fol=true;const g=bodyG(T),d=draw1(T),y0=-10,h=g.fl-y0+60,w=h*132/190;return{box:[CX-w/2,y0,w,h].map(Math.round),svg:`<defs>${FILT}</defs>`+d.out.map(o=>o[1]).join("")}}};

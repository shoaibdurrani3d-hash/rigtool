// ------------------------------------------------------------------ start
window.__fb={get S(){return S},get G(){return G},get sel(){return sel},get view(){return view},get pen(){return pen},get tab(){return tab},get tool(){return tool},draw,PAGE};
ui();fit();
// inside Tooner (its window holds this page in a frame): hand the character over / open a saved one. A face without a body gets one here first.
window.__tn={get(){const T=clone(S);if(T.mode==="box")T.mode="body";if(!T.B){T.B=newBody(T.sex||"m");dress(T.B,OUTFITS[T.B.sex][0]);setBody(T)}try{const d=tnExport(T);d.state=T;d.name=T.sex==="f"?"Dexter woman":"Dexter man";return d}finally{mCache=null;curSt=S;draw()}},set(d){openState(clone(d))}};

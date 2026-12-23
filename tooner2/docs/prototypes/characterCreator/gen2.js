// Character Creator mockup v2 generator (own art). One engine: sliders -> hidden 3D stand-in (ring stacks + tubes) -> 2D drawing per view.
(function(G){
const R=Math.PI/180,f=n=>(+n).toFixed(1),mix=(a,b,t)=>a+(b-a)*t,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
let UID=0;const uid=p=>p+(UID++);
const prj=(X,Y,Z,th)=>{const c=Math.cos(th*R),s=Math.sin(th*R);return{x:X*c+Z*s,y:Y,d:-X*s+Z*c};};
const P3=(a,th)=>prj(a[0],a[1],a[2],th);
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],nrm=v=>{const m=Math.hypot(...v)||1;return v.map(x=>x/m);},cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function smooth(P,closed=true){const n=P.length;const g=i=>closed?P[(i+n)%n]:P[cl(i,0,n-1)];let d='M'+f(P[0][0])+' '+f(P[0][1]);
  for(let i=0;i<(closed?n:n-1);i++){const p0=g(i-1),p1=g(i),p2=g(i+1),p3=g(i+2);d+='C'+f(p1[0]+(p2[0]-p0[0])/6)+' '+f(p1[1]+(p2[1]-p0[1])/6)+' '+f(p2[0]-(p3[0]-p1[0])/6)+' '+f(p2[1]-(p3[1]-p1[1])/6)+' '+f(p2[0])+' '+f(p2[1]);}return d+(closed?'Z':'');}
function hull(pts){pts=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}for(const p of pts.slice().reverse()){while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
  return lo.slice(0,-1).concat(up.slice(0,-1));}
const poly=P=>'M'+P.map(p=>f(p[0])+' '+f(p[1])).join('L')+'Z',line=P=>'M'+P.map(p=>f(p[0])+' '+f(p[1])).join('L');
function shadeHex(h,k){const v=parseInt(h.slice(1),16);let r=v>>16,g=(v>>8)&255,b=v&255;const t=k<0?0:255,a=Math.abs(k);r=Math.round(mix(r,t,a));g=Math.round(mix(g,t,a));b=Math.round(mix(b,t,a));return '#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1);}
// ---- ring stacks (torso, head, skirt): levels {y,hw,df,db,x0,z0}; n = superellipse
function lvAt(S,y){const L=S.lv;if(y<=L[0].y)return L[0];for(let i=0;i<L.length-1;i++){const a=L[i],b=L[i+1];if(y<=b.y){const t=(y-a.y)/(b.y-a.y||1);const o={};for(const k in a)o[k]=mix(a[k],b[k]??a[k],t);return o;}}return L[L.length-1];}
function ringPt(l,t,n){const c=Math.cos(t),s=Math.sin(t),e=2/n;return[(l.x0||0)+l.hw*Math.sign(c)*Math.pow(Math.abs(c),e),l.y,(l.z0||0)+(s>0?l.df:l.db)*Math.sign(s)*Math.pow(Math.abs(s),e)];}
function silhouette(S,th){const Lp=[],Rp=[];for(const l of S.lv){let a=1e9,b=-1e9;for(let i=0;i<64;i++){const p=P3(ringPt(l,i/64*2*Math.PI,S.n||2),th);a=Math.min(a,p.x);b=Math.max(b,p.x);}Lp.push([a,l.y]);Rp.push([b,l.y]);}
  return smooth(Rp.concat(Lp.reverse()));}
function surf(S,y,ph,th,out=0){const l=lvAt(S,y),s=Math.sin(ph*R),c=Math.cos(ph*R),d=c>0?l.df:l.db;const X=(l.x0||0)+(l.hw+out)*s,Z=(l.z0||0)+(d+out)*c;
  const nv=nrm([s/(l.hw||1),0,c/(d||1)]),p=P3([X,y,Z],th);p.fac=-nv[0]*Math.sin(th*R)+nv[2]*Math.cos(th*R);p.P=[X,y,Z];return p;}
function band(S,y1,y2,p1,p2,th,col,op=1){let g='';const st=4;for(let a=p1;a<p2-0.01;a+=st){const b=Math.min(p2,a+st),m=surf(S,(y1+y2)/2,(a+b)/2,th);if(m.fac<0.03)continue;
  const ys=[0,.2,.4,.6,.8,1].map(t=>mix(y1,y2,t)),A=ys.map(y=>{const p=surf(S,y,a,th);return[p.x,p.y];}),B=ys.map(y=>{const p=surf(S,y,b,th);return[p.x,p.y];}).reverse();
  g+=`<path d="${poly(A.concat(B))}" fill="${col}" stroke="${col}" stroke-width=".7" opacity="${op}"/>`;}return g;}
function curveOn(S,y,p1,p2,th,dy=()=>0){const P=[];for(let a=p1;a<=p2+0.01;a+=3){const p=surf(S,y+dy(a),a,th);if(p.fac>0.02)P.push([p.x,p.y]);}return P;}
// cel shade overlay + rim on a closed path
function cel(d,st,k=1){if(st.shade!=='cel')return'';const m=uid('m'),c=uid('c'),sx=(st.lx??-1)*7*k,sy=-3*k;
  return `<mask id="${m}"><rect x="-999" y="-999" width="2400" height="2400" fill="#fff"/><path d="${d}" transform="translate(${sx} ${sy})" fill="#000"/></mask><path d="${d}" fill="${st.shadow}" mask="url(#${m})"/>`+
   (st.rim?`<clipPath id="${c}"><path d="${d}"/></clipPath><path d="${d}" clip-path="url(#${c})" transform="translate(-2.6 0)" fill="none" stroke="${st.rim}" stroke-width="3" opacity=".6"/>`:'');}
// tapered tube through projected points; widths per point; colour per fraction
function tube(P,W,colAt,st,shade=true){const seg=[];const n=P.length-1;let tot=0;const L=[];for(let i=0;i<n;i++){const l=Math.hypot(P[i+1].x-P[i].x,P[i+1].y-P[i].y);L.push(l);tot+=l;}
  let acc=0;for(let i=0;i<n;i++){const k=Math.max(3,Math.ceil(L[i]/5));for(let s=0;s<k;s++){const t0=s/k,t1=(s+1)/k,a=P[i],b=P[i+1];const fr=(acc+L[i]*(t0+t1)/2)/(tot||1);
      seg.push({x0:mix(a.x,b.x,t0),y0:mix(a.y,b.y,t0),x1:mix(a.x,b.x,t1),y1:mix(a.y,b.y,t1),w:mix(W[i],W[i+1],(t0+t1)/2),fr,col:colAt(fr)});}acc+=L[i];}
  const sg=s=>`M${f(s.x0)} ${f(s.y0)}L${f(s.x1)} ${f(s.y1)}`;
  const ink=seg.map(s=>`<path d="${sg(s)}" stroke="${st.ink}" stroke-width="${f(s.w+2*st.ow)}" stroke-linecap="round"/>`).join('');
  let fill=seg.map(s=>`<path d="${sg(s)}" stroke="${s.col}" stroke-width="${f(s.w)}" stroke-linecap="round"/>`).join('');
  if(shade&&st.shade==='cel')fill+=seg.map(s=>{let nx=-(s.y1-s.y0),ny=s.x1-s.x0;const m=Math.hypot(nx,ny)||1;nx/=m;ny/=m;if(nx*-(st.lx??-1)+ny*0.3<0){nx=-nx;ny=-ny;}const o=s.w*0.24;
      return `<path d="M${f(s.x0+nx*o)} ${f(s.y0+ny*o)}L${f(s.x1+nx*o)} ${f(s.y1+ny*o)}" stroke="${st.shadow}" stroke-width="${f(s.w*0.5)}" stroke-linecap="butt"/>`;}).join('');
  return{ink,fill,seg};}
// ---- hands: palm + fingers in 3D
function hand(Wp,D,sd,th,H,col,st){const sz=H.size,pl=sz*0.55,pw=sz*0.5,fl=sz*0.5,fw=sz*(H.fingers===5?0.15:0.2);
  let n=nrm([-sd*Math.cos(35*R),0,-Math.sin(35*R)]),w=nrm(cross(D,n));if(w[2]<0)w=w.map(x=>-x);n=nrm(cross(w,D));if(n[0]*sd>0)n=n.map(x=>-x);
  const K=add(Wp,D,pl),c=[add(add(Wp,w,pw*0.38),D,0.04*sz),add(add(Wp,w,-pw*0.38),D,0.04*sz),add(K,w,pw*0.5),add(K,w,-pw*0.5)];const pts=[];for(const q of c)for(const k of[-1,1]){const p=P3(add(q,n,k*sz*0.11),th);pts.push([p.x,p.y]);}
  const palm=smooth(hull(pts));const m=H.fingers===5?4:3,fing=[];
  for(let i=0;i<m;i++){const b=add(K,w,pw*(0.4-0.8*i/(m-1))),l=fl*(i===0?0.9:i===m-1?0.78:1),d2=nrm(add(D.map(x=>x*0.55),n,0.85));fing.push([b,add(b,D,l*0.55),add(add(b,D,l*0.55),d2,l*0.45)]);}
  const tb=add(add(Wp,D,pl*0.3),w,pw*0.5),td=nrm(add(add(w.map(x=>x*0.7),D,0.55),n,0.25));fing.push([tb,add(tb,td,fl*0.45),add(tb,nrm(add(td,D,0.6)),fl*0.8)]);
  const fp=fing.map(F=>F.map(q=>P3(q,th)));
  let ink=`<path d="${palm}" fill="${st.ink}" stroke="${st.ink}" stroke-width="${f(2*st.ow)}" stroke-linejoin="round"/>`,fill=`<path d="${palm}" fill="${col}"/>`;
  for(const F of fp){const T=tube(F,[fw,fw*0.95,fw*0.8],()=>col,st,false);ink+=T.ink;fill+=T.fill;}
  if(st.shade==='cel')fill+=`<path d="${palm}" fill="${st.shadow}" opacity=".55" transform="translate(${f(-(st.lx??-1)*sz*0.08)} 0)" clip-path="url(#${(()=>{const id=uid('hc');fill+=`<clipPath id="${id}"><path d="${palm}"/></clipPath>`;return id;})()})"/>`;
  return{ink,fill};}
// ---- shoes: ring stack along the foot, hull
function shoe(A,sd,th,S,st){const L=S.L,F=[sd*Math.sin(12*R),0,Math.cos(12*R)],Sx=[Math.cos(12*R),0,-sd*Math.sin(12*R)];const pts=[],rings=[];
  const hw=u=>S.w*(u<0?0.8+0.2*(1+u/0.28):u>0.6?Math.sqrt(Math.max(0.02,1-((u-0.6)/0.42)**2))*1.0:1),hh=u=>{const tp=S.top||1;return S.h*(u<0.12?tp:u<0.45?mix(tp,1,Math.pow((u-0.12)/0.33,0.7)):mix(1,0.6,(u-0.45)/0.55));};
  for(const u of[-0.28,-0.2,-0.05,0.1,0.25,0.4,0.55,0.7,0.82,0.92,1.0]){const C=add(A,F,u*L),ring=[];for(let i=0;i<=12;i++){const t=i/12*Math.PI,q=add(add(C,Sx,hw(u)*Math.cos(t)),[0,-hh(u)*Math.sin(t)*(S.type==='heel'&&u<0.3?1.8:1),0]);const p=P3(q,th);pts.push([p.x,p.y]);ring.push(p);}rings.push({u,ring});}
  const d=smooth(hull(pts)),c=uid('sc');let g=`<path d="${d}" fill="${S.col}" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/><clipPath id="${c}"><path d="${d}"/></clipPath><g clip-path="url(#${c})">`;
  g+=`<rect x="-999" y="${f(-S.sole)}" width="2000" height="40" fill="${S.soleCol||'#fff'}"/><path d="M-999 ${f(-S.sole)}H999" stroke="${st.ink}" stroke-width="${f(st.ow*0.8)}"/>`;
  const fv=P3(F,th).d;if(S.cap&&fv>-0.2){const r=rings.find(q=>q.u===0.7).ring.filter((p,i)=>i>1&&i<11);g+=`<path d="${smooth(r.map(p=>[p.x,p.y]),false)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*0.7)}"/>`;}
  if(S.accent){const r=rings.find(q=>q.u===0.25).ring;g+=`<path d="${smooth(r.filter((p,i)=>i>=3&&i<=9).map(p=>[p.x,p.y]),false)}" fill="none" stroke="${S.accent}" stroke-width="${f(S.h*0.35)}" opacity=".9"/>`;}
  if(st.shade==='cel')g+=`<path d="${d}" fill="${st.shadow}" opacity=".5" transform="translate(${-(st.lx??-1)*6} 0)" />`;
  return g+`</g><path d="${d}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/>`;}
// ---- hair-like layers on the head (hair cap, beard, hat): region between top and bottom curves (fractions crown 0 .. chin 1), by angle front / side / back
function capLayer(Hs,hd,th,L,st,mode='main'){const vol=L.vol||1.06;const top=hd.top,hh=hd.chin-hd.top;
  const E={n:Hs.n,lv:Hs.lv.map(l=>({...l,y:l.y-(L.lift||0)*hh,hw:l.hw*vol*(L.wide||1),df:l.df*vol,db:l.db*vol*(L.back||1),z0:(l.z0||0)-(L.backZ||0)*hh}))};
  const sil=silhouette(E,th),pc=(F,S,B,a)=>{a=Math.abs(((a+540)%360)-180);return a<90?mix(F,S,a/90):mix(S,B,(a-90)/90);};
  const P1=[],P2=[];for(let a=-180;a<=180;a+=3){const yB=top+pc(...L.bot,a)*hh,yT=Math.min(yB,top+pc(...(L.top||[-1,-1,-1]),a)*hh);const s=surf(E,mix(E.lv[0].y,E.lv[E.lv.length-1].y,0.5),a,th);if(s.fac<-0.05)continue;P1.push([s.x,yT,a]);P2.push([s.x,yB,a]);}
  P1.sort((a,b)=>a[0]-b[0]);P2.sort((a,b)=>a[0]-b[0]);if(!P1.length)return'';
  const ext=(P,dy)=>[[P[0][0]-80,P[0][1]+dy],...P,[P[P.length-1][0]+80,P[P.length-1][1]+dy]];
  // jagged / wavy hairline edge
  const jag=(P,amp,cnt)=>P.map((p,i)=>[p[0],p[1]+(amp?amp*Math.abs(Math.sin(i/P.length*Math.PI*cnt)):0)]);
  const A=ext(jag(P1,0,0),0),B=ext(jag(P2,L.jag||0,L.jagN||6),0).reverse(),reg=smooth(A.concat(B));
  const c=uid('hc'),c2=uid('hr');let g=`<clipPath id="${c}"><path d="${sil}"/></clipPath><clipPath id="${c2}"><path d="${reg}"/></clipPath>`;
  // tufts (behind ones first)
  const C=[0,top+hh*0.45,0],rr=hh*0.5*vol;const tf=(L.tufts||[]).map(t=>{const dir=nrm([Math.sin(t.a*R)*Math.cos(t.e*R),-Math.sin(t.e*R),Math.cos(t.a*R)*Math.cos(t.e*R)]);
    const B0=P3(add(C,dir,rr*0.82),th),T0=P3(add(add(add(C,dir,rr+t.l*hh),[0,1,0],(t.b||0)*hh),[0,0,-1],(t.bz||0)*hh),th),dep=P3(dir,th).d;
    let vx=T0.x-B0.x,vy=T0.y-B0.y;const m=Math.hypot(vx,vy)||1,nx=-vy/m,ny=vx/m,w=t.w*hh*0.5,cv=(t.cv||0)*hh;
    const b1=[B0.x+nx*w,B0.y+ny*w],b2=[B0.x-nx*w,B0.y-ny*w],mA=[(b1[0]+T0.x)/2+nx*(w*0.35+cv),(b1[1]+T0.y)/2+ny*(w*0.35+cv)],mB=[(b2[0]+T0.x)/2-nx*(w*0.2-cv),(b2[1]+T0.y)/2-ny*(w*0.2-cv)];
    return{dep,d:`M${f(b1[0])} ${f(b1[1])}Q${f(mA[0])} ${f(mA[1])} ${f(T0.x)} ${f(T0.y)}Q${f(mB[0])} ${f(mB[1])} ${f(b2[0])} ${f(b2[1])}Z`};});
  const tuftSvg=T=>T.map(t=>`<path d="${t.d}" fill="${L.col}" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/>`).join('');
  if(mode==='back')return tuftSvg(tf.filter(t=>t.dep<-0.05));
  g+=tuftSvg(tf.filter(t=>t.dep>=-0.05&&t.dep<0.35));
  const capD=`<g clip-path="url(#${c})"><path d="${reg}" fill="${L.col}"/></g>`;
  g+=`<g clip-path="url(#${c2})"><path d="${sil}" fill="${L.col}" stroke="${st.ink}" stroke-width="${f(st.ow*2)}"/><path d="${sil}" fill="${L.col}"/>${cel(sil,st,0.8)}`+(false?`<path d="${sil}" fill="none" stroke="${shadeHex(L.col,0.35)}" stroke-width="${f(hh*0.05)}" stroke-dasharray="${f(hh*0.12)} ${f(hh*0.2)}" transform="scale(.8) translate(0 ${f(top*0.25)})" opacity=".8"/>`:'')+`</g>`;
  g+=`<g clip-path="url(#${c})"><path d="${reg}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*2)}" clip-path="url(#${c2})"/></g>`;
  g+=tuftSvg(tf.filter(t=>t.dep>=0.35));
  if(L.band){const yb=top+L.band*hh;const bp=[];for(let a=-180;a<=180;a+=4){const s=surf(E,yb,a,th,2);if(s.fac>-0.02)bp.push([s.x,s.y]);}bp.sort((a,b)=>a[0]-b[0]);
    g+=`<g clip-path="url(#${c})"><path d="${line(bp.map(p=>[p[0],p[1]]))}L${f(bp[bp.length-1][0])} ${f(bp[bp.length-1][1]+L.bandH*hh)}L${f(bp[0][0])} ${f(bp[0][1]+L.bandH*hh)}Z" fill="${L.bandCol}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/></g>`;}
  if(L.pom){const p=P3([0,top-hh*0.12,-hh*0.05],th);g+=`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(hh*0.13)}" fill="${L.bandCol}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;}
  return g;}
// ---- BUILD the stand-in from the sliders
G.build=function(P){const H=P.H||300,hh=H/P.heads,hw=hh*0.5*(P.head.w||0.85);const top=-H,chin=top+hh;
  // head stack
  const prof={round:t=>Math.sqrt(Math.max(0,1-(2*t-1)**2)),box:t=>Math.pow(Math.max(0,1-Math.abs(2*t-1)**5),0.2)*(1-0.12*t),egg:t=>Math.sqrt(Math.max(0,1-(2*t-1)**2))*(1.08-0.35*t*t),
    long:t=>Math.pow(Math.max(0,1-Math.abs(2*t-1)**3),1/3)*(0.95-0.1*t),pear:t=>Math.sqrt(Math.max(0,1-(2*t-1)**2))*(0.78+0.42*t),bean:t=>Math.pow(Math.max(0,1-Math.abs(2*t-1)**2.5),0.4)*(1-0.15*t)}[P.head.shape||'round'];
  const Hs={n:P.head.n||2,lv:[0,.03,.08,.15,.25,.35,.45,.55,.65,.75,.84,.91,.96,1].map(t=>{const w=hw*prof(t);return{y:mix(top,chin,t),hw:w,df:w*(P.head.df||0.95)*(t>0.7?1+(P.head.chin||0)*(t-0.7):1),db:w*(P.head.db||1),z0:0,x0:0};})};
  const neckL=(P.neck?.len??0.25)*hh,shY=chin+neckL,crY=-P.legF*H,T=crY-shY,B=P.body;
  let To;if(P.mode==='shape'){const env={ball:t=>0.25+0.75*Math.sin(Math.PI*(0.08+0.86*t)),pear:t=>Math.pow(Math.sin(Math.PI*(0.04+0.93*t)),0.4)*(0.42+0.6*t),box:t=>Math.pow(1-Math.abs(2*t-1)**6,1/6)*(0.9+0.1*t),
      bean:t=>0.3+0.7*Math.pow(Math.sin(Math.PI*(0.05+0.9*t)),0.6),vshape:t=>Math.pow(Math.sin(Math.PI*(0.04+0.93*t)),0.35)*(1-0.45*t)}[B.type];
    const y0=shY-0.06*T,y1=crY+B.drop*T;To={n:B.n||2.2,lv:[0,.04,.1,.2,.32,.45,.58,.7,.8,.88,.94,.98,1].map(t=>{const w=B.W*env(t);return{y:mix(y0,y1,t),hw:w,df:w*B.d*(1+B.belly*Math.sin(Math.PI*t)),db:w*B.d*0.9,x0:0,z0:B.belly*w*0.25*Math.sin(Math.PI*t)};})};}
  else{const L=[[-0.05,B.sh*0.45,.45,.45],[0.03,B.sh*0.85,.55,.5],[0.1,B.sh,B.chD*.9,.55],[0.28,B.ch,B.chD,.6],[0.5,B.wa,B.beD,.55],[0.7,B.hp,.55+B.beD*0.2,B.buD],[0.88,B.hp*0.98,.55,B.buD*0.95],[0.97,B.hp*0.8,.5,.55],[1.01,B.hp*0.45,.4,.4]];
    To={n:2.1,lv:L.map(([t,w,a,b])=>({y:shY+t*T,hw:w,df:w*a,db:w*b,x0:0,z0:0}))};}
  // skirt / dress continues the torso stack
  if(P.bottom?.type==='skirt'){const last=To.lv[To.lv.length-2],sl=P.bottom.len*(-crY),fl=P.bottom.flare||0.3;To.lv.pop();for(const t of[0.25,0.5,0.75,0.95,1])To.lv.push({y:crY+t*sl,hw:last.hw*(1+fl*t)*(t===1?0.97:1),df:last.df*(1+fl*t)*1.05,db:last.db*(1+fl*t),x0:0,z0:0});}
  const shL=lvAt(To,shY+0.1*T),hpL=lvAt(To,crY-0.15*T);
  return{H,hh,top,chin,shY,crY,T,Hs,To,shX:(P.mode==='shape'?lvAt(To,shY+0.12*T).hw*0.82:shL.hw*0.86),shPY:shY+(P.mode==='shape'?0.12:0.1)*T,hipX:hpL.hw*(P.leg.gap??0.5),hipY:crY-0.1*T};};
// ---- DRAW one view
G.draw=function(P,th=0,o={}){const st={ow:2,ink:'#1d1b22',shade:'flat',shadow:'#0002',lx:-1,...P.style},b=G.build(P),{H,hh,top,chin}=b,items=[];const skin=P.skin,c=Math.cos(th*R),s=Math.sin(th*R);
  // arms
  for(const sd of[-1,1]){const A=P.arm,sh=[sd*b.shX,b.shPY,0],len=(b.crY-b.shPY)*A.len,sp=(A.spread??8)*R,eb=(A.elbow??14)*R;
    const u=nrm([sd*Math.sin(sp),Math.cos(sp),Math.sin(-4*R)]),l=nrm([sd*Math.sin(sp)*0.4,Math.cos(eb),Math.sin(eb)]);const el=add(sh,u,len*0.5),wr=add(el,l,len*0.47);
    const pts=[sh,add(sh,u,len*0.22),el,add(el,l,len*0.25),wr].map(q=>P3(q,th));const sl=P.top.sleeve??0.3;
    const colAt=fr=>fr<sl?P.top.col:skin;const T=tube(pts,A.w,colAt,st);let fill=T.fill;
    if(P.top.cuff&&sl>0.05&&sl<0.98){const i=Math.floor(sl*(T.seg.length-1)),sg=T.seg[i];fill+=`<path d="M${f(sg.x0)} ${f(sg.y0)}L${f(sg.x1)} ${f(sg.y1)}" stroke="${st.ink}" stroke-width="${f(sg.w*1.18+2*st.ow)}" stroke-linecap="butt"/><path d="M${f(sg.x0)} ${f(sg.y0)}L${f(sg.x1)} ${f(sg.y1)}" stroke="${P.top.cuff}" stroke-width="${f(sg.w*1.18)}" stroke-linecap="butt"/>`;}
    const Hn=hand(wr,l,sd,th,{size:P.hand.size*hh,fingers:P.hand.fingers},skin,st);
    items.push({k:'arm',d:P3(sh,th).d,ink:T.ink+Hn.ink,fill:fill+Hn.fill});}
  // legs + shoes
  for(const sd of[-1,1]){const Lg=P.leg,hip=[sd*b.hipX,b.hipY,0],ank=[sd*(b.hipX+(Lg.spread??3)),-P.shoe.h*0.9,0.01];const v=[ank[0]-hip[0],ank[1]-hip[1],0],K=add(hip,v,0.5),kn=add(K,[0,0,Lg.knee??2],1);
    const pts=[hip,add(hip,v,0.25),kn,add(kn,v,0.16),[ank[0],ank[1],0]].map(q=>P3(q,th)),bl=P.bottom.type==='skirt'?0:P.bottom.len;
    const colAt=fr=>fr<bl?P.bottom.col:(P.socks&&fr>0.86?P.socks:skin);const loose=P.bottom.loose??(P.bottom.type==='shorts'?1.3:1.08);const W2=Lg.w.map((w,i)=>[0,.25,.5,.66,1][i]<=bl+0.02?Math.max(w*loose,Lg.w[0]*(P.bottom.type==='shorts'?0.95:0.7)):w);const T=tube(pts,W2,colAt,st);let fill=T.fill;
    if(P.bottom.cuff&&bl<0.99&&bl>0){const i=Math.min(T.seg.length-1,Math.floor(bl*(T.seg.length-1))),sg=T.seg[i];fill+=`<path d="M${f(sg.x0)} ${f(sg.y0-3)}L${f(sg.x1)} ${f(sg.y1)}" stroke="${st.ink}" stroke-width="${f(sg.w*1.25+2*st.ow)}"/><path d="M${f(sg.x0)} ${f(sg.y0-3)}L${f(sg.x1)} ${f(sg.y1)}" stroke="${P.bottom.cuff}" stroke-width="${f(sg.w*1.25)}"/>`;}
    if(P.bottom.pocket&&bl>0.2){const mid=add(hip,v,0.33),out=[sd*Math.cos(0),0,0];const pp=P3(add(mid,out,Lg.w[1]*0.5),th),fac=sd*-s*-1*0+(-out[0]*s);const fc=Math.cos((sd*90)*R+th*R)*0+(-sd*s)*-1;
      const facing=-(sd)*Math.sin(th*R)*-1;const F=(sd<0? Math.sin(th*R) : -Math.sin(th*R));const vis=Math.max(Math.abs(c)*0.35,F>0?F:0);if(vis>0.25)fill+=`<rect x="${f(pp.x-Lg.w[1]*0.22*vis)}" y="${f(pp.y-Lg.w[1]*0.3)}" width="${f(Lg.w[1]*0.44*vis)}" height="${f(Lg.w[1]*0.6)}" rx="2" fill="${shadeHex(P.bottom.col,0.08)}" stroke="${st.ink}" stroke-width="${f(st.ow*0.7)}"/>`;}
    const ap=P3(ank,th);items.push({k:'leg',d:P3(hip,th).d,ink:T.ink,fill:fill+shoe([ank[0],0,ank[2]],sd,th,{...P.shoe,L:P.shoe.L*hh,w:P.shoe.w*hh,h:P.shoe.h,sole:P.shoe.sole},st)});}
  // torso (clothes are painted on it)
  const Td=silhouette(b.To,th),tc=uid('tc'),hemY=b.shY+P.top.hem*b.T;let tor=`<clipPath id="${tc}"><path d="${Td}"/></clipPath><path d="${Td}" fill="${st.ink}" stroke="${st.ink}" stroke-width="${f(st.ow*2)}" stroke-linejoin="round"/><g clip-path="url(#${tc})">`;
  tor+=`<rect x="-999" y="-999" width="2000" height="2000" fill="${P.bottom.type==='skirt'?P.top.col:P.bottom.col}"/><rect x="-999" y="-999" width="2000" height="${f(999+hemY)}" fill="${P.top.col}"/>`;
  for(const sp of(P.top.stripes||[]))tor+=band(b.To,sp.y1!=null?b.shY+sp.y1*b.T:b.shY-10,sp.y2!=null?b.shY+sp.y2*b.T:hemY+2,sp.p1,sp.p2,th,sp.col);
  if(P.top.hband)tor+=band(b.To,b.shY+P.top.hband[0]*b.T,b.shY+P.top.hband[1]*b.T,-180,180,th,P.top.hbCol);
  if(P.top.print){const p=surf(b.To,b.shY+0.32*b.T,0,th);if(p.fac>0.15)tor+=`<g transform="translate(${f(p.x)} ${f(p.y)}) scale(${f(p.fac)} 1)">${P.top.print(st)}</g>`;}
  if(P.top.hem<0.98)tor+=`<path d="${smooth([[-200,hemY],[0,hemY+2],[200,hemY]],false)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;
  if(P.bottom.belt){const yb=hemY+2;tor+=`<path d="M-200 ${f(yb+4)}H200" stroke="${st.ink}" stroke-width="${f(st.ow*0.8)}" opacity=".6"/>`;}
  // collar / neckline
  const nk=P.top.neck||'crew';const yN=b.shY;
  if(nk==='v'||nk==='open'||nk==='henley'||nk==='scoop'){const dep=nk==='open'?0.32:nk==='v'?0.2:nk==='scoop'?0.14:0.1,wN=nk==='scoop'?40:24;const Lp=curveOn(b.To,yN-1,-wN,0,th,a=>dep*b.T*(1-Math.abs(a)/wN)**(nk==='scoop'?0.5:1)),Rp=curveOn(b.To,yN-1,0,wN,th,a=>dep*b.T*(1-Math.abs(a)/wN)**(nk==='scoop'?0.5:1));
    const all=Lp.concat(Rp);if(all.length>2)tor+=`<path d="M${f(all[0][0])} ${f(yN-20)}${all.map(p=>'L'+f(p[0])+' '+f(p[1])).join('')}L${f(all[all.length-1][0])} ${f(yN-20)}Z" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;
    if(nk==='open'||nk==='henley'&&false){for(const sg of[-1,1]){const a=surf(b.To,yN,sg*26,th),bb=surf(b.To,yN+dep*b.T*0.85,sg*4,th),cc=surf(b.To,yN+b.T*0.07,sg*44,th);if(a.fac>0.05)tor+=`<path d="M${f(a.x)} ${f(a.y-3)}L${f(bb.x)} ${f(bb.y)}L${f(cc.x)} ${f(cc.y)}Z" fill="${P.top.collar||shadeHex(P.top.col,0.15)}" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/>`;}}}
  if(nk==='henley'){const P1=curveOn(b.To,yN+0.1*b.T,-2,2,th);const a=surf(b.To,yN+0.08*b.T,0,th),e=surf(b.To,yN+0.3*b.T,0,th);if(a.fac>0.1){tor+=`<path d="M${f(a.x-3*a.fac)} ${f(a.y)}V${f(e.y)}M${f(a.x+3*a.fac)} ${f(a.y)}V${f(e.y)}" stroke="${st.ink}" stroke-width="${f(st.ow*0.7)}"/>`;for(const t of[0.4,0.7])tor+=`<circle cx="${f(a.x)}" cy="${f(mix(a.y,e.y,t))}" r="${f(2.2*a.fac+0.4)}" fill="${shadeHex(P.top.col,-0.35)}"/>`;}}
  if(nk==='crew'){const C=curveOn(b.To,yN+2,-34,34,th,a=>6*(1-(a/34)**2));if(C.length>1)tor+=`<path d="${smooth(C,false)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;}
  tor+=cel(Td,st)+`</g><path d="${Td}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/>`;
  if(P.bottom.type!=='skirt'&&P.bottom.fly&&Math.abs(c)>0.3){const a=surf(b.To,hemY+8,0,th),e=surf(b.To,b.crY-4,0,th);tor+=`<path d="M${f(a.x)} ${f(a.y)}L${f(e.x)} ${f(e.y)}" stroke="${st.ink}" stroke-width="${f(st.ow*0.7)}" opacity=".7"/>`;}
  // neck
  const nkP=[[0,chin-hh*0.18,-hh*0.08],[0,b.shY+6,-2]].map(q=>P3(q,th)),NT=tube(nkP,[P.neck.w*hh,P.neck.w*hh*1.05],()=>skin,st);
  // long hair curtain
  let curtain='',curtFront=false;if(P.hair?.curtain){const C=P.hair.curtain,w=hh*(P.head.w||0.85)*0.56*mix(1,0.62,Math.abs(s)),x0=-hh*0.22*s,y0=top+hh*0.42,y1=chin+C.len*hh;
    const d=`M${f(x0-w)} ${f(y0)}L${f(x0-w*1.08)} ${f(y1-8)}Q${f(x0-w)} ${f(y1+4)} ${f(x0-w*0.6)} ${f(y1)}L${f(x0+w*0.6)} ${f(y1)}Q${f(x0+w)} ${f(y1+4)} ${f(x0+w*1.08)} ${f(y1-8)}L${f(x0+w)} ${f(y0)}Z`;
    curtain=`<path d="${d}" fill="${P.hair.col}" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/>`+cel(d,st,0.8)+[-0.4,0.1,0.5].map(k=>`<path d="M${f(x0+w*k)} ${f(y0+hh*0.5)}L${f(x0+w*k*1.05)} ${f(y1-6)}" stroke="${shadeHex(P.hair.col,-0.35)}" stroke-width="1.2"/>`).join('');curtFront=Math.abs(th)>=135;}
  // head
  const hd={top,chin},Hs=b.Hs,hD=silhouette(Hs,th),fe=P.face;let head='';
  const ear=(sd)=>{const p=surf(Hs,top+hh*(fe.earY||0.5),sd*90,th),r=hh*0.11,fac=p.fac;const x=p.x+(fac<0.35?Math.sign(p.x||sd)*r*0.45:0);
    return{front:fac>=0.35,svg:`<ellipse cx="${f(x)}" cy="${f(p.y)}" rx="${f(r*(0.55+0.45*Math.abs(fac)))}" ry="${f(r*1.25)}" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`+(fac>0.3?`<path d="M${f(x+r*0.2)} ${f(p.y-r*0.5)}q${f(-r*0.5)} ${f(r*0.4)} 0 ${f(r*0.9)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*0.7)}"/>`:'')};};
  if(P.hair&&!P.hair.none)head+=capLayer(Hs,hd,th,P.hair,st,'back');
  const E=[ear(-1),ear(1)];head+=E.filter(e=>!e.front).map(e=>e.svg).join('');
  head+=`<path d="${hD}" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`+(st.shade==='cel'?(()=>{const id=uid('hcl');return `<clipPath id="${id}"><path d="${hD}"/></clipPath><g clip-path="url(#${id})">${cel(hD,st,0.8)}</g>`;})():'');
  head+=E.filter(e=>e.front).map(e=>e.svg).join('');
  // eyes + brows
  for(const sd of[-1,1]){const p=surf(Hs,top+hh*fe.eY,sd*fe.eA,th,-hh*0.01),fac=p.fac;if(fac<0.08)continue;const er=fe.er*hh,rx=er*(0.32+0.68*Math.pow(fac,0.8)),lk=Math.sin(th*R)*0.42;
    if(fe.eye==='big'){head+=`<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="${f(rx)}" ry="${f(er*1.08)}" fill="#fff" stroke="${st.ink}" stroke-width="${f(st.ow)}"/><ellipse cx="${f(p.x+rx*lk)}" cy="${f(p.y+er*0.05)}" rx="${f(rx*0.32)}" ry="${f(er*0.36)}" fill="${st.ink}"/>`;}
    else if(fe.eye==='small'){head+=`<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="${f(rx*0.9)}" ry="${f(er*1.15)}" fill="#fff" stroke="${st.ink}" stroke-width="${f(st.ow*0.8)}"/><circle cx="${f(p.x+rx*lk*0.8)}" cy="${f(p.y+er*0.35)}" r="${f(er*0.38)}" fill="${st.ink}"/><path d="M${f(p.x-rx*1.05)} ${f(p.y-er*0.15)}Q${f(p.x)} ${f(p.y-er*0.65)} ${f(p.x+rx*1.05)} ${f(p.y-er*0.15)}L${f(p.x+rx)} ${f(p.y-er*1.3)}L${f(p.x-rx)} ${f(p.y-er*1.3)}Z" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow*0.8)}"/>`;}
    else{const ax=sd*Math.cos(th*R)>=0?1:-1;const W=rx*1.15;head+=`<path d="M${f(p.x-W)} ${f(p.y)}Q${f(p.x)} ${f(p.y-er*1.25)} ${f(p.x+W)} ${f(p.y-er*0.1)}Q${f(p.x)} ${f(p.y+er*0.95)} ${f(p.x-W)} ${f(p.y)}Z" fill="#fff"/>`+
      `<clipPath id="ey${UID}"><path d="M${f(p.x-W)} ${f(p.y)}Q${f(p.x)} ${f(p.y-er*1.25)} ${f(p.x+W)} ${f(p.y-er*0.1)}Q${f(p.x)} ${f(p.y+er*0.95)} ${f(p.x-W)} ${f(p.y)}Z"/></clipPath><g clip-path="url(#ey${UID++})"><ellipse cx="${f(p.x+W*lk)}" cy="${f(p.y)}" rx="${f(er*0.55*Math.pow(fac,0.5))}" ry="${f(er*0.62)}" fill="${fe.iris}"/><circle cx="${f(p.x+W*lk)}" cy="${f(p.y)}" r="${f(er*0.26)}" fill="${st.ink}"/><circle cx="${f(p.x+W*lk-er*0.15)}" cy="${f(p.y-er*0.2)}" r="${f(er*0.11)}" fill="#fff"/></g>`+
      `<path d="M${f(p.x-W*1.1)} ${f(p.y+er*0.1)}Q${f(p.x)} ${f(p.y-er*1.35)} ${f(p.x+W*1.15)} ${f(p.y-er*0.15)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*1.6)}" stroke-linecap="round"/>`;}
    if(fe.brow){const bw=fe.brow.w||1,by=p.y-er*(fe.brow.y||1.7),bt=fe.brow.t||0.25;head+=`<path d="M${f(p.x-rx*1.1*bw)} ${f(by+er*0.15*sd*(fe.brow.tilt||0))}Q${f(p.x)} ${f(by-er*0.35)} ${f(p.x+rx*1.1*bw)} ${f(by-er*0.15*sd*(fe.brow.tilt||0))}" fill="none" stroke="${fe.brow.col||st.ink}" stroke-width="${f(er*bt*2)}" stroke-linecap="round"/>`;}}
  // beard / stubble behind the nose and mouth
  if(P.beard)head+=capLayer(Hs,hd,th,{...P.beard},st);
  // nose
  const N=fe.nose,nb=surf(Hs,top+hh*N.y,0,th),nt=surf(Hs,top+hh*(N.y-N.h),0,th);if(nb.fac>-0.3){const tipP=P3(add(nb.P,[0,0,N.len*hh],1),th);
    if(N.type==='bulb'){const r=N.r*hh;head+=`<ellipse cx="${f(tipP.x)}" cy="${f(tipP.y)}" rx="${f(r*1.1)}" ry="${f(r*0.92)}" fill="${N.col||shadeHex(skin,-0.06)}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;}
    else if(N.type==='button'){const r=N.r*hh;head+=`<ellipse cx="${f(tipP.x)}" cy="${f(tipP.y)}" rx="${f(r)}" ry="${f(r*0.8)}" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow)}"/>`;}
    else{const tp=P3(add(nb.P,[0,-N.h*hh*0.1,N.len*hh],1),th);if(Math.abs(s)>0.25)head+=`<path d="M${f(nt.x)} ${f(nt.y)}L${f(tp.x)} ${f(tp.y)}L${f(nb.x)} ${f(nb.y+2)}" fill="${skin}" stroke="${st.ink}" stroke-width="${f(st.ow*0.9)}" stroke-linejoin="round"/>`;else head+=`<path d="M${f(tp.x+2)} ${f(tp.y-4)}Q${f(tp.x+4)} ${f(tp.y+2)} ${f(tp.x-1)} ${f(tp.y+2)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*0.8)}" stroke-linecap="round"/>`;}}
  // mouth
  const M=fe.mouth,my=top+hh*M.y,mw=M.w;const mp=curveOn(Hs,my,-mw,mw,th,a=>(M.curve||0)*hh*(1-(a/mw)**2));
  if(mp.length>1){if(M.open){const lo=curveOn(Hs,my,-mw,mw,th,a=>(M.curve+M.open)*hh*(1-(a/mw)**2)).reverse();const d='M'+mp.concat(lo).map(p=>f(p[0])+' '+f(p[1])).join('L')+'Z';const ci=uid('mc');
      head+=`<path d="${d}" fill="#7a2230" stroke="${st.ink}" stroke-width="${f(st.ow)}" stroke-linejoin="round"/><clipPath id="${ci}"><path d="${d}"/></clipPath><path d="${smooth(mp,false)}" clip-path="url(#${ci})" stroke="#fff" stroke-width="${f(M.open*hh*0.8)}" fill="none"/>`;}
    else head+=`<path d="${smooth(mp,false)}" fill="none" stroke="${st.ink}" stroke-width="${f(st.ow*1.1)}" stroke-linecap="round"/>`;}
  if(fe.cheeks){for(const sd of[-1,1]){const p=surf(Hs,top+hh*(fe.eY+0.17),sd*(fe.eA+14),th);if(p.fac>0.2)head+=`<ellipse cx="${f(p.x)}" cy="${f(p.y)}" rx="${f(hh*0.07*p.fac)}" ry="${f(hh*0.045)}" fill="${fe.cheeks}" opacity=".6"/>`;}}
  if(P.hair&&!P.hair.none)head+=capLayer(Hs,hd,th,P.hair,st);
  if(P.hat)head+=capLayer(Hs,hd,th,P.hat,st);
  // order
  const thr=-2;const far=items.filter(q=>q.k==='arm'&&q.d<thr),near=items.filter(q=>q.k==='arm'&&q.d>=thr),legs=items.filter(q=>q.k==='leg').sort((a,b)=>a.d-b.d);
  const it=q=>q.ink+q.fill;let out='';
  if(o.standin){return standin(P,b,th,st);}
  out+=(!curtFront?curtain:'')+far.map(it).join('')+legs.map(it).join('')+NT.ink+NT.fill+tor+(curtFront?curtain:'')+near.map(it).join('')+head;
  return out;};
// the hidden 3D stand-in drawn as wire rings (for the explainer)
function standin(P,b,th,st){let g='';const col='#5fd0ff';const ring=(S,step=1)=>S.lv.filter((l,i)=>i%step===0).map(l=>{const pts=[];for(let i=0;i<=40;i++){const p=P3(ringPt(l,i/40*2*Math.PI,S.n||2),th);pts.push([p.x,p.y,p.d]);}
    return `<path d="${line(pts)}" fill="none" stroke="${col}" stroke-width="1.1" opacity=".9"/>`;}).join('');
  g+=`<path d="${silhouette(b.To,th)}" fill="#5fd0ff22" stroke="${col}" stroke-width="1.6"/>`+ring(b.To)+`<path d="${silhouette(b.Hs,th)}" fill="#5fd0ff22" stroke="${col}" stroke-width="1.6"/>`+ring(b.Hs,2);
  for(const sd of[-1,1]){const sh=[sd*b.shX,b.shPY,0],len=(b.crY-b.shPY)*P.arm.len,e=add(sh,[sd*0.14,0.99,0],len*0.5),w=add(e,[sd*0.06,0.97,0.24],len*0.47),hip=[sd*b.hipX,b.hipY,0],an=[sd*(b.hipX+3),-P.shoe.h,0],kn=[(hip[0]+an[0])/2,(hip[1]+an[1])/2,2];
    for(const[a,c2,wd]of[[sh,e,P.arm.w[0]],[e,w,P.arm.w[2]],[hip,kn,P.leg.w[0]],[kn,an,P.leg.w[3]]]){const p=P3(a,th),q=P3(c2,th);g+=`<path d="M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}" stroke="${col}" stroke-width="${f(wd)}" stroke-linecap="round" opacity=".22"/><path d="M${f(p.x)} ${f(p.y)}L${f(q.x)} ${f(q.y)}" stroke="#fff" stroke-width="1.4"/><circle cx="${f(p.x)}" cy="${f(p.y)}" r="3.4" fill="#fff" stroke="#2563eb" stroke-width="1.6"/>`;}}
  return g;}
})(typeof window!=='undefined'?window:globalThis);

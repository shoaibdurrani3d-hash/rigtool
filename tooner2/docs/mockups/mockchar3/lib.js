// ---- bodies: front drawing + bones; posed by projecting 3D bone directions
const rad=d=>d*Math.PI/180,f1=n=>(+n).toFixed(1);
const ST={
 stick:{n:'Stickman',ink:'#15161a',lw:3,sk:'#15161a',top:'#15161a',pt:'#15161a',shoe:'#15161a',sh:30,wa:12,hp:11,tl:118,nk:7,nl:22,au:62,af:60,aw:[7,7,7],th:78,sn:76,lw2:[8,8,8],leg:9,slv:0,stick:1,hs:.72,fs:.72},
 manga:{n:'Manga',ink:'#2a2430',lw:2.4,sk:'#f6cfae',top:'#f4f4f6',pt:'#2d3350',shoe:'#5b3a2e',sh:43,wa:27,hp:31,tl:122,nk:11,nl:26,au:68,af:64,aw:[13,10,7],th:100,sn:98,lw2:[21,15,11],leg:17,slv:.62,hs:.85,fs:.9,tie:'#b8323f'},
 shapes:{n:'Shapes',ink:'#2b1a14',lw:2.6,sk:'#7c4b2d',top:'#ebe4d6',pt:'#5c6d49',shoe:'#3a2a22',sh:58,wa:36,hp:36,tl:134,nk:21,nl:30,au:70,af:70,aw:[17,13,11],th:86,sn:84,lw2:[23,17,13],leg:18,slv:0,hs:1.1,fs:1.15,sharp:1},
 comic:{n:'Comic',ink:'#111',lw:5,sk:'#e9a878',top:'#c8343a',pt:'#26272e',shoe:'#f2f2f2',sh:68,wa:33,hp:34,tl:128,nk:19,nl:24,au:72,af:70,aw:[23,16,12],th:90,sn:92,lw2:[27,18,12],leg:21,slv:.7,hs:1.2,fs:1.25},
 real:{n:'Realistic',ink:'#3a2418',lw:1.8,sk:'#c98d63',top:'#3f5876',pt:'#6a5c4a',shoe:'#2d2a2a',sh:55,wa:37,hp:39,tl:130,nk:17,nl:25,au:74,af:66,aw:[18,14,9],th:102,sn:98,lw2:[27,19,12],leg:20,slv:.5,hs:1,fs:1.05}};
function tube(pts,ws,flat){ // smooth limb of changing width through A,B,C
 const [A,B,C]=pts,P=[],lA=Math.hypot(B[0]-A[0],B[1]-A[1]),lC=Math.hypot(C[0]-B[0],C[1]-B[1]),k=Math.min(.42,ws[1]*1.5/Math.max(lA,1)),k2=Math.min(.42,ws[1]*1.5/Math.max(lC,1));
 const L=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],p0=L(A,B,1-k),p2=L(B,C,k2);
 for(let i=0;i<=8;i++)P.push([...L(A,p0,i/8),ws[0]+(ws[1]-ws[0])*(i/8)*(1-k)]);
 for(let i=1;i<8;i++){const t=i/8,a=L(p0,B,t),b=L(B,p2,t),q=L(a,b,t);const wa=ws[0]+(ws[1]-ws[0])*(1-k),wb=ws[1]+(ws[2]-ws[1])*k2;P.push([...q,(1-t)*(1-t)*wa+2*t*(1-t)*ws[1]+t*t*wb])}
 for(let i=0;i<=8;i++)P.push([...L(p2,C,i/8),ws[1]+(ws[2]-ws[1])*(k2+(1-k2)*i/8)]);
 const l=[],r=[];P.forEach((p,i)=>{const a=P[Math.max(0,i-1)],b=P[Math.min(P.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy)||1;l.push([p[0]-dy/n*p[2],p[1]+dx/n*p[2]]);r.push([p[0]+dy/n*p[2],p[1]-dx/n*p[2]])});
 r.reverse();const e=ws[2],s=ws[0],M=a=>a.map(q=>f1(q[0])+' '+f1(q[1])).join('L');
 return `M${M(l)}${flat?'L':`A${e} ${e} 0 0 0 `}${f1(r[0][0])} ${f1(r[0][1])}L${M(r)}A${s} ${s} 0 0 0 ${f1(l[0][0])} ${f1(l[0][1])}Z`}
const pth=(d,f,s,w,x='')=>`<path d="${d}" fill="${f}" ${s?`stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`:''} ${x}/>`;
const grp=(ds,ink,w)=>ds.map(q=>pth(q[0],q[1],ink,w*2)).join('')+ds.map(q=>pth(q[0],q[1])).join(''); // shared outline
const cap=(a,b,w)=>tube([a,[(a[0]+b[0])/2,(a[1]+b[1])/2],b],[w,w,w*.9]);
function hand(kind,x,y,ang,s,side,col,ink,lw){const F={relax:[[-9,30,-13,14],[-3,35,-5,14],[4,34,4,14],[10,28,11,12]],open:[[-20,32,-10,12],[-7,39,-4,12],[7,39,4,12],[20,31,10,12]],fist:[[-8,17,-9,12],[-3,19,-3,12],[3,19,3,12],[8,17,9,12]],point:[[-7,42,-8,12],[-2,18,-3,12],[4,18,3,12],[9,16,9,12]],flat:[[-7,34,-7,12],[-2,37,-2,12],[3,37,3,12],[8,33,8,12]]}[kind];
 const th=kind==='fist'?[[-10,6],[-4,18]]:kind==='flat'?[[-9,6],[-13,20]]:[[-8,5],[-21,18]];
 const d=[[`M-7 -4C-13 4 -14 14 -10 19L11 19C14 12 12 3 7 -4Z`,col],...F.map(q=>[cap([q[2],q[3]],[q[0],q[1]],4.1),col]),[cap(th[0],th[1],4.4),col]];
 const extra=kind==='fist'?`<path d="M-3 14v7M3 14v7" stroke="${ink}" stroke-width="1.2"/>`:'';
 return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)}) scale(${side*s} ${s})">${grp(d,ink,lw/s*.5)}${extra}</g>`}
function foot(kind,x,y,ang,s,side,col,ink,lw){const D={front:'M-11 -8C-13 8 -17 14 -16 22L16 22C17 14 13 8 11 -8Z',q:'M-11 -8L-12 22L30 22C32 12 18 8 11 -8Z',side:'M-12 -8L-14 22L42 22C43 11 24 7 12 -8Z',tip:'M-12 -8C-20 4 -12 16 8 22L34 22C36 12 20 6 12 -8Z'}[kind];
 return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)}) scale(${side*s} ${s})">${pth(D,col,ink,lw/s)}<path d="M${kind==='front'?-16:kind==='tip'?6:-14} 18H${kind==='front'?16:kind==='q'?31:kind==='tip'?34:42}" stroke="${ink}" stroke-width="${lw*.6}"/></g>`}
// pose: degrees forward swing (sagittal) and sideways spread per limb; proj = camera angle; face = the drawing used (0,45,90)
const P0={aR:[0,14],fR:[4,8],aL:[0,14],fL:[4,8],tR:[0,4],sR:[0,2],tL:[0,4],sL:[0,2],lean:0,hR:'relax',hL:'relax'};
const WALK={aR:[-28,8],fR:[-12,5],aL:[30,8],fL:[52,5],tR:[30,2],sR:[14,2],tL:[-20,2],sL:[-46,2],lean:3,hR:'relax',hL:'relax'};
const RUN={aR:[-52,10],fR:[34,6],aL:[40,10],fL:[120,8],tR:[64,3],sR:[-28,2],tL:[-26,3],sL:[-84,2],lean:12,hR:'fist',hL:'fist'};
const WAVE={aR:[0,120],fR:[0,172],aL:[0,34],fL:[0,-28],tR:[0,7],sR:[0,3],tL:[0,7],sL:[0,3],lean:0,hR:'open',hL:'fist'};
function body(k,o={}){const S=ST[k],P={...P0,...(o.pose||{})},pr=rad(o.proj??0),face=o.face??0,c=Math.cos(rad(face)),ink=S.ink,lw=S.lw,X=o.x||0,Y=o.y||0;
 const pj=(sp,sw,L,sd)=>{const x=Math.sin(rad(sp))*sd,yy=Math.cos(rad(sp)),z=Math.sin(rad(sw))*Math.max(.25,Math.abs(yy)),y=yy*Math.cos(rad(sw));return[(x*Math.cos(pr)-z*Math.sin(pr))*L,y*L,(-x*Math.sin(pr)+z*Math.cos(pr))*L]};
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
 const ln=-rad(P.lean)*Math.sin(pr),neck=[X+Math.sin(ln)*S.tl,Y],hip=[X,Y+S.tl],m=.6+.4*c,shx=S.sh*(.16+.84*c),dep=Math.sin(rad(face));
 const J={hip,neck,head:[neck[0]+Math.sin(ln)*30,neck[1]-S.nl]},out=[];
 for(const sd of[-1,1]){const q=sd<0?'R':'L';const s=[neck[0]+sd*(shx-S.aw[0]*.55),neck[1]+S.aw[0]*.95],e=add(s,pj(P['a'+q][1],P['a'+q][0],S.au,sd)),w=add(e,pj(P['f'+q][1],P['f'+q][0],S.af,sd));J['s'+q]=s;J['e'+q]=e;J['w'+q]=w;
  const h=[hip[0]+sd*(S.stick?S.leg:S.hp+3-S.lw2[0])*(.12+.88*c),hip[1]+(S.stick?0:24)],n=add(h,pj(P['t'+q][1],P['t'+q][0],S.th,sd)),a=add(n,pj(P['s'+q][1],P['s'+q][0],S.sn,sd));J['h'+q]=h;J['k'+q]=n;J['a'+q]=a}
 const A=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
 const armS=q=>{const sd=q==='R'?-1:1;let s='';const fl=face>20?1:sd;if(!S.stick)s+=grp([[tube([J['s'+q],J['e'+q],J['w'+q]],S.aw),S.sk]],ink,lw*.5);else s+=pth(tube([J['s'+q],J['e'+q],J['w'+q]],S.aw),S.sk);
  s+=hand(P['h'+q],J['w'+q][0],J['w'+q][1],A(J['e'+q],J['w'+q])-90,S.hs*.82,S.stick?sd:face>20?1:-sd*-1,S.sk,S.stick?S.sk:ink,lw);return s};
 const slv=q=>{if(!S.slv)return'';const s=J['s'+q],e=J['e'+q],t=S.slv,E=[s[0]+(e[0]-s[0])*t,s[1]+(e[1]-s[1])*t];return tube([s,[(s[0]+E[0])/2,(s[1]+E[1])/2],E],[S.aw[0]+1.5,S.aw[0]+2,S.aw[1]+4.5],1)};
 const leg=q=>{const sd=q==='R'?-1:1,k=o.foot||(face<20?'front':face<70?'q':'side'),ang=face<20?0:A(J['k'+q],J['a'+q])-90;return foot(k,J['a'+q][0],J['a'+q][1],Math.max(-30,Math.min(55,ang)),S.fs*.95,1,S.shoe,S.stick?S.sk:ink,lw)+(S.stick?pth(tube([J['h'+q],J['k'+q],J['a'+q]],S.lw2),S.pt):grp([[tube([J['h'+q],J['k'+q],J['a'+q]],S.lw2),S.pt]],ink,lw*.5))};
 const nx=neck[0],ny=neck[1],hy=hip[1]+20,wY=Y+S.tl*.66,cx=(nx+X)/2,r=S.sharp?4:14,sx=shx,wa=S.wa*m,hp=S.hp*m,nk=S.nk*(.85+.15*c),bust=dep*7;
 const T=S.stick?tube([[nx,ny+6],[cx,wY],[X,hip[1]]],[9,8,9]):`M${nx-nk-2} ${ny-2}L${nx-sx+r} ${ny+4}Q${nx-sx} ${ny+6} ${nx-sx+2} ${ny+18+r}L${cx-wa} ${wY}L${X-hp} ${hy}L${X+hp} ${hy}L${cx+wa} ${wY}L${nx+sx-2+bust} ${ny+22+r}Q${nx+sx} ${ny+6} ${nx+sx-r} ${ny+4}L${nx+nk+2} ${ny-2}Q${nx} ${ny+16} ${nx-nk-2} ${ny-2}Z`;
 const neckD=S.stick?tube([[nx,ny+8],[nx,ny-8],J.head],[S.nk,S.nk,S.nk]):tube([[nx,ny+14],[nx,ny],[nx+(J.head[0]-nx)*.6,ny-15]],[nk,nk,nk],1);
 const pel=S.stick?'':`M${X-hp} ${hip[1]-6}L${X+hp} ${hip[1]-6}L${X+hp+2} ${hip[1]+24}L${X-hp-2} ${hip[1]+24}Z`;
 let s='';const far=face>20?'R':null;if(face>20)s+=armS('R')+(S.slv?grp([[slv('R'),S.top]],ink,lw*.5):'');
 s+=face>20?leg('R')+leg('L'):leg('R')+leg('L');
 if(pel){const lg=q=>tube([J['h'+q],J['k'+q],J['a'+q]],S.lw2);s+=pth(pel,S.pt,ink,lw)+pth(pel,S.pt)+pth(lg('L'),S.pt)+(face>20?'':pth(lg('R'),S.pt))+(face>20?'':`<path d="M${X} ${hip[1]+24}V${hip[1]+58}" stroke="${ink}" stroke-width="${lw*.7}" stroke-linecap="round"/>`)}
 s+=S.stick?pth(neckD,S.sk):pth(neckD,S.sk,ink,lw);
 const near=face>20?['L']:['R','L'];if(face<=20&&S.slv){s+=armS('R')+armS('L');s+=grp([[T,S.top],[slv('R'),S.top],[slv('L'),S.top]],ink,lw*.5)}
 else if(face<=20){s+=(S.sharp?`<g>${grp([[T,S.top]],ink,lw*.5)}</g>`:S.stick?pth(T,S.top):pth(T,S.top,ink,lw))+armS('R')+armS('L')}
 else{s+=S.stick?pth(T,S.top):grp([[T,S.top]],ink,lw*.5);s+=armS('L')+(S.slv?grp([[slv('L'),S.top]],ink,lw*.5):'')}
 if(S.tie&&face<20)s+=pth(`M${nx-6} ${ny+5}L${nx+6} ${ny+5}L${nx+4} ${ny+14}L${nx+9} ${ny+62}L${nx} ${ny+74}L${nx-9} ${ny+62}L${nx-4} ${ny+14}Z`,S.tie,ink,lw*.7);
 return{s,J}}
function bones(J,o={}){const L=[['hip','neck','#ffd23f'],['neck','head','#ffd23f'],['sR','eR','#ff7a45'],['eR','wR','#ff7a45'],['sL','eL','#3d9bff'],['eL','wL','#3d9bff'],['hR','kR','#ff7a45'],['kR','aR','#ff7a45'],['hL','kL','#3d9bff'],['kL','aL','#3d9bff'],['neck','sR','#ff7a45'],['neck','sL','#3d9bff'],['hip','hR','#ff7a45'],['hip','hL','#3d9bff']];let s='';
 const w=o.w||6,op=o.op??.8;for(const[a,b,c]of L){const A=J[a],B=J[b],d=Math.hypot(B[0]-A[0],B[1]-A[1])||1,ux=(B[0]-A[0])/d,uy=(B[1]-A[1])/d,q=Math.min(d*.22,14),W=Math.min(w,d*.2);s+=`<path d="M${f1(A[0])} ${f1(A[1])}L${f1(A[0]+ux*q-uy*W)} ${f1(A[1]+uy*q+ux*W)}L${f1(B[0])} ${f1(B[1])}L${f1(A[0]+ux*q+uy*W)} ${f1(A[1]+uy*q-ux*W)}Z" fill="${c}" fill-opacity="${op}" stroke="#fff" stroke-width="1"/>`}
 const r=o.r||5;for(const k in J)s+=`<circle cx="${f1(J[k][0])}" cy="${f1(J[k][1])}" r="${/^w|^a/.test(k)?r*1.5:k==='hip'?r*1.5:r}" fill="${/^w|^a/.test(k)?'#fff':k==='hip'?'#ffd23f':'#20222b'}" stroke="${k==='hip'?'#20222b':/R$/.test(k)?'#ff7a45':/L$/.test(k)?'#3d9bff':'#ffd23f'}" stroke-width="2"/>`;return s}
const stickHead=(x,y,r,m='smile')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#15161a" stroke-width="${r*.12}"/><ellipse cx="${x-r*.3}" cy="${y-r*.08}" rx="${r*.09}" ry="${r*.17}"/><ellipse cx="${x+r*.3}" cy="${y-r*.08}" rx="${r*.09}" ry="${r*.17}"/><path d="M${x-r*.38} ${y+r*.33}Q${x} ${y+r*.72} ${x+r*.38} ${y+r*.33}" fill="none" stroke="#15161a" stroke-width="${r*.09}" stroke-linecap="round"/><path d="M${x-r*.5} ${y-r*.42}L${x-r*.18} ${y-r*.5}M${x+r*.5} ${y-r*.42}L${x+r*.18} ${y-r*.5}" stroke="#15161a" stroke-width="${r*.08}" stroke-linecap="round"/>`;
const comicHead=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})" stroke="#111" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M-58 -6C-72 -14 -74 18 -56 22ZM58 -6C72 -14 74 18 56 22Z" fill="#e9a878"/><path d="M-56 -72L-54 24L-36 62L-14 78L14 78L36 62L54 24L56 -72Z" fill="#e9a878"/><path d="M-60 -8L-66 -52L-46 -86L-52 -104L-18 -96L16 -112L30 -96L60 -92L56 -72L70 -50L60 -8L50 -36L28 -50L16 -34L-6 -52L-24 -34L-46 -40Z" fill="#2c2f3d"/><path d="M-42 -4L-12 0L-14 14C-24 20 -36 18 -40 10ZM42 -4L12 0L14 14C24 20 36 18 40 10Z" fill="#fff" stroke-width="4"/><circle cx="-23" cy="8" r="6" fill="#111" stroke="none"/><circle cx="23" cy="8" r="6" fill="#111" stroke="none"/><path d="M-46 -18L-10 -9M46 -18L10 -9" stroke-width="9"/><path d="M2 12L9 32L-3 33" fill="none" stroke-width="4"/><path d="M-20 50Q4 56 24 44" fill="none" stroke-width="5"/></g>`;
// ---- joints: six ways, computed on a real distance field
function joint(cv,how,bend=78){const N=cv.width,x=cv.getContext('2d'),im=x.createImageData(N,N),k=N/200,lw=3.4;const A=[62,30],B=[92,104],a=rad(bend),d0=Math.atan2(B[1]-A[1],B[0]-A[0]),C=[B[0]+74*Math.cos(d0-a),B[1]+74*Math.sin(d0-a)];
 const seg=(p,a,b,r0,r1)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dy*t)-(r0+(r1-r0)*t)};
 const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k/4};const SK=[233,168,120],INK=[42,26,20];
 const lay=(d,c)=>[d,c];const s3=3;for(let j=0;j<N;j++)for(let i=0;i<N;i++){let R=0,G=0,Bb=0,Al=0;for(let u=0;u<s3;u++)for(let v=0;v<s3;v++){const p=[(i+(u+.5)/s3)/k,(j+(v+.5)/s3)/k];const up=seg(p,A,B,22,18),lo=seg(p,B,C,18,13);let c=null;const one=d=>{if(d<-lw)c=SK;else if(d<0)c=INK};
  if(how==='off'){one(up);one(lo)}else if(how==='share')one(Math.min(up,lo));else if(how==='patch'){one(up);one(lo);if(Math.hypot(p[0]-B[0],p[1]-B[1])<24&&Math.min(up,lo)<-lw)c=SK}
  else if(how==='union'){const m=Math.min(up,lo),q=smin(up,lo,16);one(q<m?q:m)}else if(how==='sdf')one(smin(up,lo,62));else if(how==='skin')one(0);
  if(c){R+=c[0];G+=c[1];Bb+=c[2];Al++}}const q=(j*N+i)*4;if(Al){im.data[q]=R/Al;im.data[q+1]=G/Al;im.data[q+2]=Bb/Al;im.data[q+3]=255*Al/(s3*s3)}}
 x.putImageData(im,0,0);if(how==='skin'){x.save();x.scale(k,k);const p=new Path2D(tube([A,B,C],[22,18.5,13]));x.fillStyle='rgb(233,168,120)';x.fill(p);x.clip(p);x.strokeStyle='rgb(42,26,20)';x.lineWidth=lw*2;x.stroke(p);x.restore();
  }}

// 3D BASE MODELS for cartoon bodies. A part = a LOFT: cross-sections (superellipses: round .. boxy) along an axis, set from a designed front
// outline (half widths) and side outline (half depths). A base model = parts + materials, driven by a few sliders. Detail preset = how many
// segments (low-poly .. smooth). Units: feet on y = 0, y up, x to the character's left (screen right from the front), z toward the viewer.
const lerp=(a,b,t)=>a+(b-a)*t;
const cr=(a,b,c,d,t)=>.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
export const DETAIL={ "Low-poly":{seg:8,sub:1,flat:true}, "Medium":{seg:14,sub:2,flat:false}, "Smooth":{seg:36,sub:6,flat:false} };
// stations: [{p:[x,y,z], rx, rz, n?}] in order along the part; u, v = the section's side / depth directions; mat(t, point) -> material name
export function loft(M,name,stations,o={}){ const {seg,sub}=M.detail, u=o.u||[1,0,0], v=o.v||[0,0,1], K=stations, n=K.length, S=[];
  for(let i=0;i<n-1;i++) for(let s=0;s<sub;s++){ const t=s/sub, a=K[Math.max(0,i-1)], b=K[i], c=K[i+1], d=K[Math.min(n-1,i+2)], f=k=>cr(a[k],b[k],c[k],d[k],t), g=k=>cr(a.p[k],b.p[k],c.p[k],d.p[k],t);
      S.push({p:[g(0),g(1),g(2)],rx:Math.max(.01,Math.min(Math.max(b.rx,c.rx)*1.08,f("rx"))),rz:Math.max(.01,Math.min(Math.max(b.rz,c.rz)*1.08,f("rz"))),n:lerp(b.n||2,c.n||2,t),t:(i+t)/(n-1)}); }
  S.push({...K[n-1],n:K[n-1].n||2,t:1}); const base=M.V.length/3, part=M.parts.push(name)-1;
  for(const st of S) for(let j=0;j<seg;j++){ const a=j/seg*Math.PI*2, c=Math.cos(a), s=Math.sin(a), e=2/st.n, x=st.rx*Math.sign(c)*Math.abs(c)**e, z=st.rz*Math.sign(s)*Math.abs(s)**e; M.V.push(st.p[0]+u[0]*x+v[0]*z,st.p[1]+u[1]*x+v[1]*z,st.p[2]+u[2]*x+v[2]*z); }
  const c0=M.V.length/3; M.V.push(...S[0].p); const c1=c0+1; M.V.push(...S[S.length-1].p);
  const tri=(a,b,c,t)=>{ const y=(M.V[a*3+1]+M.V[b*3+1]+M.V[c*3+1])/3, m=typeof o.mat==="function"?o.mat(t,[(M.V[a*3]+M.V[b*3]+M.V[c*3])/3,y,(M.V[a*3+2]+M.V[b*3+2]+M.V[c*3+2])/3]):o.mat; M.T.push(a,b,c); M.TM.push(M.mats.indexOf(m)); M.TP.push(part); };
  for(let i=0;i<S.length-1;i++) for(let j=0;j<seg;j++){ const a=base+i*seg+j, b=base+i*seg+(j+1)%seg, c=a+seg, d=b+seg, t=(S[i].t+S[i+1].t)/2; tri(a,b,d,t); tri(a,d,c,t); }
  for(let j=0;j<seg;j++){ tri(c0,base+(j+1)%seg,base+j,0); tri(c1,base+(S.length-1)*seg+j,base+(S.length-1)*seg+(j+1)%seg,1); } }
const ball=(M,name,c,r,mat,k=5)=>{ const st=[]; for(let i=0;i<=k;i++){ const a=i/k*Math.PI, s=Math.sin(a); st.push({p:[c[0],c[1]-Math.cos(a)*r[1],c[2]],rx:Math.max(.02,s*r[0]),rz:Math.max(.02,s*r[2])}); } loft(M,name,st,{mat}); };

export const COMIC={ name:"Thick-line comic", sliders:[["height","Height",.75,1.3,1],["build","Build (thin to chunky)",-1,1,0],["belly","Belly",0,1,.15],["head","Head size",.7,1.3,1],["limb","Arm and leg thickness",.7,1.5,1]],
  colours:{skin:"#f3c6a5",shirt:"#e0563f",trousers:"#4a6fa5",shoe:"#e0563f",sole:"#f4f0e6",hair:"#7a4a2a",white:"#ffffff",dark:"#1c1513",mouth:"#8c2f2a"}, ink:"#16110f", inkW:2.6, innerW:1.7 };
export function buildComic(P,detailName="Smooth"){ const M={V:[],T:[],TM:[],TP:[],parts:[],mats:Object.keys(COMIC.colours),detail:DETAIL[detailName]}, h=P.height, B=1+.24*P.build, g=P.belly, hs=P.head, L=P.limb;
  const foot=12, leg=78*h, crotch=foot+leg, tl=70*h, sh=crotch+tl-8, bx=n=>({n});
  // torso: trousers below the T-shirt's hem, shirt above; a soft bean with a belly
  const T=[[crotch-9,22+g*3,15+g*4,g*2],[crotch-3,26+g*7,17+g*9,g*4],[crotch+tl*.3,27+g*11,18+g*13,g*7],[crotch+tl*.62,26.5+g*3,16.5+g*4,g*2],[sh-6,25,13.5,0],[sh+1,19,11,0],[sh+6,9,7.5,0]];
  const hem=crotch+tl*(.16-g*.06), at=y=>{ let i=1; while(i<T.length-1&&T[i][0]<y) i++; const a=T[i-1], b=T[i], t=(y-a[0])/(b[0]-a[0]); return [y,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,a[3]+(b[3]-a[3])*t]; }, st=(q,k=1)=>({p:[0,q[0],q[3]],rx:q[1]*B*k,rz:q[2]*B*k,n:2.5});
  loft(M,"hips",[st(T[0]),st(T[1]),st(at(hem)),st(at(hem+3),.97)],{mat:"trousers"}); loft(M,"torso",[st(at(hem-.5),1.035),st(at(hem+4),1.03),...T.filter(q=>q[0]>hem+6).map(q=>st(q))],{mat:"shirt"});
  loft(M,"neck",[{p:[0,sh+2,0],rx:8.5,rz:8},{p:[0,sh+16,1],rx:8,rz:7.6}],{mat:"skin"});
  for(const s of [1,-1]){
    // leg (jeans) and a big sneaker turned a little outward
    const hx=s*Math.max(12.5*B,10*L+2.4); loft(M,"leg"+s,[{p:[hx,crotch+2,0],rx:12.2*L*Math.sqrt(B),rz:13*L*Math.sqrt(B)},{p:[hx+s*.6,foot+leg*.5,.5],rx:10*L,rz:10.4*L},{p:[hx+s*1.2,foot+6,0],rx:9.2*L,rz:9.6*L},{p:[hx+s*1.2,foot-2,0],rx:9*L,rz:9.4*L}],{mat:"trousers"});
    const a=s*14*Math.PI/180, f=[Math.sin(a),0,Math.cos(a)], sd=[Math.cos(a),0,-Math.sin(a)], o=[hx+s*1.2,0,0], at=(d,y)=>[o[0]+f[0]*d,y,o[2]+f[2]*d];
    loft(M,"shoe"+s,[{p:at(-13,6.4),rx:.3,rz:.3},{p:at(-11.5,6.6),rx:8.6,rz:6.4,n:2.6},{p:at(-2,8),rx:10.4,rz:8,n:2.6},{p:at(12,7.4),rx:11.6,rz:7.4,n:2.8},{p:at(25,6.4),rx:11.8,rz:6.4,n:2.8},{p:at(33,5.6),rx:8.6,rz:5.4,n:2.4},{p:at(35.5,5.2),rx:.3,rz:.3}],{u:sd,v:[0,1,0],mat:"shoe"});
    loft(M,"sole"+s,[{p:at(-13.4,1.7),rx:.3,rz:.3},{p:at(-12,1.7),rx:9.4,rz:1.7,n:4},{p:at(-2,1.7),rx:11.2,rz:1.7,n:4},{p:at(12,1.7),rx:12.4,rz:1.7,n:4},{p:at(25,1.7),rx:12.6,rz:1.7,n:4},{p:at(33.6,1.7),rx:9.2,rz:1.7,n:4},{p:at(36.2,1.7),rx:.3,rz:.3}],{u:sd,v:[0,1,0],mat:"sole"});
    // arm: T-shirt sleeve, bare forearm, a chunky four-finger hand (palm toward the body)
    const an=s*7*Math.PI/180, d=[Math.sin(an),-Math.cos(an),0], u=[Math.cos(an),Math.sin(an),0], S=[s*(23.5*B+5),sh-5,0], al=(34+32)*h, pt=k=>[S[0]+d[0]*k,S[1]+d[1]*k,S[2]+d[2]*k], slv=20*h;
    loft(M,"sleeve"+s,[{p:pt(-5),rx:.4,rz:.4},{p:pt(-2),rx:9.6*L,rz:9.8*L},{p:pt(slv*.55),rx:9.8*L,rz:10*L},{p:pt(slv),rx:10*L,rz:10.2*L},{p:pt(slv+.6),rx:7*L,rz:7.2*L}],{u,mat:"shirt"});
    loft(M,"arm"+s,[{p:pt(slv-4),rx:7.2*L,rz:7.4*L},{p:pt(al*.5),rx:6.9*L,rz:7.1*L},{p:pt(al*.62),rx:7.3*L,rz:7.6*L},{p:pt(al-3),rx:6*L,rz:6.3*L},{p:pt(al+1),rx:5.6*L,rz:6*L}],{u,mat:"skin"});
    const W=pt(al), hp=(k,z,x=0)=>[W[0]+d[0]*k+u[0]*x,W[1]+d[1]*k+u[1]*x,W[2]+z], hk=1.15*Math.sqrt(L);
    loft(M,"palm"+s,[{p:hp(-2,0),rx:4.6*hk,rz:5.6*hk},{p:hp(5*hk,.6),rx:5.4*hk,rz:9*hk,n:2.5},{p:hp(12*hk,.8),rx:5.2*hk,rz:9.6*hk,n:2.6},{p:hp(15.5*hk,.8),rx:3.6*hk,rz:8.6*hk,n:2.6}],{u,mat:"skin"});
    [-6.4,-2.2,2,6.2].forEach((z,i)=>{ const l=(i===0||i===3?9:11.5)*hk, r=2.55*hk; loft(M,"finger"+s+i,[{p:hp(12.5*hk,z*hk),rx:r,rz:r},{p:hp(14*hk+l*.55,z*hk*1.04,-s*.8),rx:r,rz:r},{p:hp(14*hk+l,z*hk*1.05,-s*2.2),rx:r*.9,rz:r*.9},{p:hp(14*hk+l+2,z*hk*1.05,-s*2.6),rx:.3,rz:.3}],{u,mat:"skin"}); });
    loft(M,"thumb"+s,[{p:hp(3*hk,7*hk),rx:2.9*hk,rz:2.9*hk},{p:hp(8*hk,12.5*hk,-s*1.5),rx:2.9*hk,rz:2.9*hk},{p:hp(13.5*hk,14.2*hk,-s*3),rx:2.6*hk,rz:2.6*hk},{p:hp(15.5*hk,14.4*hk,-s*3.4),rx:.3,rz:.3}],{u,mat:"skin"});
  }
  // head: big, a little wider at the cheeks; ears, nose, eyes, brows, mouth; hair = a cap and a back shell
  const Hh=118*hs, Hw=52*hs, Hd=49*hs, c=sh+13+Hh/2, hy=k=>c+k*Hh;
  loft(M,"head",[[-.5,.1,.1],[-.47,.5,.52],[-.36,.82,.84],[-.16,1,.98],[.1,.98,1],[.3,.9,.95],[.43,.62,.7],[.5,.1,.12]].map(([k,x,z])=>({p:[0,hy(k),0],rx:Hw*x,rz:Hd*z,n:2.25})),{mat:"skin"});
  for(const s of [1,-1]){ ball(M,"ear"+s,[s*(Hw+2.5*hs),hy(-.07),-3*hs],[5*hs,12*hs,8*hs],"skin"); ball(M,"eye"+s,[s*17*hs,hy(.05),Hd*.9],[10.5*hs,13.5*hs,6*hs],"white"); ball(M,"pupil"+s,[s*15.4*hs,hy(.04),Hd*.9+4.6*hs],[4.4*hs,6.2*hs,2.6*hs],"dark"); ball(M,"brow"+s,[s*17.5*hs,hy(.215),Hd*.9],[11*hs,2.6*hs,4*hs],"hair"); }
  ball(M,"nose",[0,hy(-.07),Hd*.98],[7*hs,6.4*hs,7.5*hs],"skin"); for(let i=-3;i<=3;i++) ball(M,"mouth"+i,[i*4.2*hs,hy(-.27)-(9-i*i)*.45*hs,Hd*(.9-Math.abs(i)*.022)],[3.6*hs,2.3*hs,4*hs],"mouth",3);
  loft(M,"hairTop",[[.3,.96,.99],[.36,.93,.97],[.44,.74,.8],[.52,.48,.54],[.56,.1,.12]].map(([k,x,z])=>({p:[0,hy(k),-1.5*hs],rx:Hw*x*1.06,rz:Hd*z*1.06,n:2.25})),{mat:"hair"});
  loft(M,"hairBack",[[-.3,.5,.4],[-.2,.96,.78],[.05,1.05,.9],[.26,1.04,.92],[.36,.8,.7]].map(([k,x,z])=>({p:[0,hy(k),-Hd*.2],rx:Hw*x,rz:Hd*z,n:2.3})),{mat:"hair"});
  for(let i=-2;i<=2;i++) ball(M,"fringe"+i,[i*10.5*hs,hy(.335),Hd*.8-Math.abs(i)*4*hs],[7.4*hs,(i%2?8:6)*hs,6*hs],"hair",4);
  M.height=hy(.56); M.V=new Float32Array(M.V); return M; }

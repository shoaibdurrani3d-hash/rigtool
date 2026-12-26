// Physics: a coarse air grid (velocity + heat, incompressible, with swirl kept alive) that carries particles which have their own weight, drag, spin, heat and life. Same seed = same result.
import {rnd} from "./balls.js?1";
export class Air{ constructor(asp,n=88){ this.n=n; this.m=Math.round(n*asp); this.asp=asp; const N=(this.m+2)*(n+2); for(const k of ["u","v","u0","v0","h","h0","p","d","w"]) this[k]=new Float32Array(N); this.s=this.m+2; this.t=0; }
 at(f,x,y){ x=Math.max(.5,Math.min(this.m+.5,x*this.n+.5)); y=Math.max(.5,Math.min(this.n+.5,y*this.n+.5)); const i=x|0,j=y|0,a=x-i,b=y-j,k=i+j*this.s; return (f[k]*(1-a)+f[k+1]*a)*(1-b)+(f[k+this.s]*(1-a)+f[k+this.s+1]*a)*b; }
 splat(x,y,r,fn){ const n=this.n,R=r*n*2.2,cx=x*n+.5,cy=y*n+.5; for(let j=Math.max(1,cy-R|0);j<=Math.min(n,cy+R);j++) for(let i=Math.max(1,cx-R|0);i<=Math.min(this.m,cx+R);i++){ const dx=(i-cx)/n,dy=(j-cy)/n,g=Math.exp(-(dx*dx+dy*dy)/(r*r)); fn(i+j*this.s,g,dx,dy); } }
 step(dt,o){ const {u,v,u0,v0,h,h0,p,d,w,s,n,m}=this; this.t+=dt; const src=this.src||(this.src=new Float32Array(u.length)); 
  for(let j=1;j<=n;j++) for(let i=1;i<=m;i++){ const k=i+j*s; w[k]=(v[k+1]-v[k-1]-u[k+s]+u[k-s])*.5*n; }
  const T=this.t; for(let j=2;j<n;j++) for(let i=2;i<m;i++){ const k=i+j*s; let gx=Math.abs(w[k+1])-Math.abs(w[k-1]),gy=Math.abs(w[k+s])-Math.abs(w[k-s]); const l=Math.hypot(gx,gy)+1e-3; gx/=l; gy/=l; u[k]+=dt*o.swirl/n*gy*w[k]; v[k]-=dt*o.swirl/n*gx*w[k]; v[k]+=dt*o.lift*h[k]; 
    if(o.turb&&h[k]>.01){ const x=i/n,y=j/n,a=Math.min(1,h[k]*2)*o.turb*dt; u[k]+=a*(Math.sin(y*23+T*5.1)+Math.sin(y*41-x*17+T*8.3)*.7); v[k]+=a*(Math.sin(x*27-T*4.3)+Math.sin(x*39+y*19-T*7.1)*.7); } }
  // pressure: air cannot be squeezed, except where a blast pushes it apart (src)
  for(let j=1;j<=n;j++) for(let i=1;i<=m;i++){ const k=i+j*s; d[k]=(u[k+1]-u[k-1]+v[k+s]-v[k-s])*.5-src[k]; } src.fill(0);
  for(let q=0;q<26;q++){ for(let j=1;j<=n;j++) for(let i=1+((q+j)&1);i<=m;i+=1){ const k=i+j*s; p[k]+=1.5*((p[k-1]+p[k+1]+p[k-s]+p[k+s]-d[k])*.25-p[k]); } for(let i=0;i<s;i++) p[i]=p[i+s]; }
  for(let j=1;j<=n;j++) for(let i=1;i<=m;i++){ const k=i+j*s; u[k]-=(p[k+1]-p[k-1])*.5; v[k]-=(p[k+s]-p[k-s])*.5; if(j<=(o.gnd??0)*n+1&&v[k]<0) v[k]=0; }
  u0.set(u); v0.set(v); h0.set(h); const dr=Math.exp(-o.drag*dt),cl=Math.exp(-o.cool*dt); for(let j=1;j<=n;j++) for(let i=1;i<=m;i++){ const k=i+j*s,x=(i-.5)/n-dt*u0[k],y=(j-.5)/n-dt*v0[k]; u[k]=this.at(u0,x,y)*dr+(o.windx||0)*dt; v[k]=this.at(v0,x,y)*dr; h[k]=this.at(h0,x,y)*cl; } }
}
// a particle type: every value is [from, to] and each particle draws its own
const R=(r,s,i)=>Array.isArray(r)?r[0]+(r[1]-r[0])*(r[2]?Math.pow(rnd(s,i,77),r[2]):rnd(s,i,77)):r;
export class Sys{ constructor(asp,types,o){ this.air=new Air(asp,o.n||88); this.T=types; this.o=o; this.P=[]; this.id=0; this.t=0; this.acc={}; }
 emit(ty,n,f){ const T=this.T[ty]; for(let i=0;i<n;i++){ const s=++this.id,q=f(s)||{}; if(q.skip) continue; this.P.push({ty,s,x:q.x,y:q.y,z:q.z??rnd(s,1),vx:q.vx||0,vy:q.vy||0,age:0,life:R(T.life,s,2),s0:R(T.s0,s,3),s1:R(T.s1,s,4),grow:R(T.grow??[.35,.8],s,5),drag:R(T.drag,s,6),g:R(T.g??0,s,7),heat:R(T.heat??0,s,8),cool:R(T.cool??1,s,9),rot:rnd(s,10)*6.283,spin:R(T.spin??[-1,1],s,11),m0:T.maps[rnd(s,12)*T.maps.length|0],m1:(T.maps2||T.maps)[rnd(s,13)*(T.maps2||T.maps).length|0],e0:R(T.e0??[.1,.35],s,14),ep:R(T.ep??[.8,1.8],s,15),tint:rnd(s,16),st:R(T.stretch??0,s,17),sy:R(T.asp??[.8,1.2],s,18),sh:1,gl:0,b:0,k:q.k??1}); } }
 rate(ty,r,dt,f){ this.acc[ty]=(this.acc[ty]||0)+r*dt; const n=this.acc[ty]|0; this.acc[ty]-=n; this.emit(ty,n,f); }
 step(dt){ const A=this.air,o=this.o; o.feed(this,this.t,dt); A.step(dt,o); this.t+=dt; const g=o.gnd??-9;
  for(const p of this.P){ const T=this.T[p.ty]; p.age+=dt; const k=1-Math.exp(-p.drag*dt); p.vx+=(A.at(A.u,p.x,p.y)-p.vx)*k; p.vy+=(A.at(A.v,p.x,p.y)-p.vy)*k-p.g*dt; if(T.jit){ const a=p.age*6+p.s; p.vx+=Math.sin(a*1.7)*T.jit*dt; p.vy+=Math.cos(a*2.3)*T.jit*dt; } p.x+=p.vx*dt; p.y+=p.vy*dt; p.rot+=(p.spin+(T.roll??.35)*-A.at(A.w,p.x,p.y)*.5)*dt; p.heat*=Math.exp(-p.cool*dt);
   if(p.y<g+(T.rad??0)*p.s1){ p.y=g+(T.rad??0)*p.s1; if(p.vy<0) p.vy*=-(T.bounce??0); p.vx*=.72; p.spin*=.8; if(T.die&&Math.abs(p.vy)<.05) p.age+=dt*2; }
   if(T.trail&&p.age/p.life<.75) this.emit(T.trail,Math.floor(T.trate*dt+rnd(p.s,(this.t*60)|0)),(s)=>({x:p.x-p.vx*dt*rnd(s,61),y:p.y-p.vy*dt*rnd(s,61),vx:p.vx*.15,vy:p.vy*.15,z:p.z,k:.45+p.k*.4})); }
  this.P=this.P.filter(p=>p.age<p.life&&p.x>-.4&&p.x<A.asp+.4&&p.y<1.5); }
 // light: shadow of the smoke above / beside, and glow of hot neighbours
 light(L){ const G=40,W=Math.round(G*this.air.asp),D=new Float32Array(W*G),H=new Float32Array(W*G); for(const p of this.P){ const i=p.x*G|0,j=p.y*G|0; if(i<0||j<0||i>=W||j>=G) continue; const T=this.T[p.ty],a=1-p.age/p.life,sz=p.s0+(p.s1-p.s0)*Math.pow(p.age/p.life,p.grow); D[i+j*W]+=(T.dens??1)*a*sz*sz*60; H[i+j*W]+=p.heat*sz*sz*90*(T.glow??1)*Math.pow(a,T.sheet?2.2:0); }
  for(let q=0;q<5;q++){ for(const F of [D,H]){ const c=F.slice(); for(let j=1;j<G-1;j++) for(let i=1;i<W-1;i++){ const k=i+j*W; F[k]=(c[k]*4+(c[k-1]+c[k+1]+c[k-W]+c[k+W])*2+c[k-W-1]+c[k-W+1]+c[k+W-1]+c[k+W+1])/16; } } }
  const S=(F,x,y)=>{ const i=Math.max(0,Math.min(W-2,x*G-.5)),j=Math.max(0,Math.min(G-2,y*G-.5)),a=i|0,b=j|0,f=i-a,e=j-b,k=a+b*W; return (F[k]*(1-f)+F[k+1]*f)*(1-e)+(F[k+W]*(1-f)+F[k+W+1]*f)*e; };
  for(const p of this.P){ let s=0; for(let q=1;q<9;q++) s+=S(D,p.x+L[0]*q*.028,p.y+L[1]*q*.028); p.sh=Math.exp(-s*.16); p.gl=S(H,p.x,p.y); } }
}

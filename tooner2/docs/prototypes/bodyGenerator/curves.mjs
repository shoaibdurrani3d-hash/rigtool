// smooth closed curve, sampled open curve, tapered brush line
export function curve(P,closed){ const n=P.length,g=i=>closed?P[(i+n)%n]:P[Math.max(0,Math.min(n-1,i))]; let s=`M${P[0][0].toFixed(2)} ${P[0][1].toFixed(2)}`;
  const tan=(i)=>{const a=g(i-1),b=g(i),c=g(i+1); if(b[2]) return [0,0]; const l1=Math.hypot(b[0]-a[0],b[1]-a[1]),l2=Math.hypot(c[0]-b[0],c[1]-b[1]); if(l1+l2<1e-6) return [0,0];
    const d1=l1<1e-6?[0,0]:[(b[0]-a[0])/l1,(b[1]-a[1])/l1],d2=l2<1e-6?[0,0]:[(c[0]-b[0])/l2,(c[1]-b[1])/l2]; const w=l1+l2; const v=[(d1[0]*l2+d2[0]*l1)/w,(d1[1]*l2+d2[1]*l1)/w]; return v;};
  for(let i=0;i<(closed?n:n-1);i++){ const a=g(i),b=g(i+1),L=Math.hypot(b[0]-a[0],b[1]-a[1])/3,t0=tan(i),t1=tan(i+1);
    s+=`C${(a[0]+t0[0]*L).toFixed(2)} ${(a[1]+t0[1]*L).toFixed(2)} ${(b[0]-t1[0]*L).toFixed(2)} ${(b[1]-t1[1]*L).toFixed(2)} ${b[0].toFixed(2)} ${b[1].toFixed(2)}`; }
  return s+(closed?"Z":""); }
export function sample(P,N=48){ // points along the smooth open curve
  const out=[]; const n=P.length; const segs=n-1; for(let k=0;k<=N;k++){ const t=k/N*segs,i=Math.min(segs-1,Math.floor(t)),f=t-i; const a=P[Math.max(0,i-1)],b=P[i],c=P[i+1],d=P[Math.min(n-1,i+2)];
    const h=(p,q,r,s)=>0.5*((2*q)+(-p+r)*f+(2*p-5*q+4*r-s)*f*f+(-p+3*q-3*r+s)*f*f*f); out.push([h(a[0],b[0],c[0],d[0]),h(a[1],b[1],c[1],d[1])]); } return out; }
// brush line: thick in the middle, pointed (t0 / t1 = 0) or full (1) at its ends
export function brush(P,w=2.4,t0=0,t1=0){ const Q=sample(P),n=Q.length,L=[],R=[]; for(let i=0;i<n;i++){ const a=Q[Math.max(0,i-1)],b=Q[Math.min(n-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=-(b[1]-a[1])/l,ny=(b[0]-a[0])/l,u=i/(n-1);
    const e=Math.min(1,t0+(1-t0)*Math.min(1,u/0.35),t1+(1-t1)*Math.min(1,(1-u)/0.35)),r=w/2*Math.max(0.12,e); L.push([Q[i][0]+nx*r,Q[i][1]+ny*r]); R.push([Q[i][0]-nx*r,Q[i][1]-ny*r]); }
  return "M"+[...L,...R.reverse()].map(p=>p.map(v=>v.toFixed(2)).join(" ")).join("L")+"Z"; }

// 2D SDF blending: shapes (closed polygons) -> signed distance on a grid -> smooth union (each shape with its own blend radius) ->
// the zero contour(s) traced by marching squares -> smoothed loops. One seamless outline with rounded joins (armpit, shoulder, crotch, neck).
export function sdfUnion(shapes, res=1.25, smooth=2){ // shapes: [{P:[[x,y]..], k: blend radius into what came before}]
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9; for(const s of shapes) for(const q of s.P){ if(q[0]<x0)x0=q[0]; if(q[0]>x1)x1=q[0]; if(q[1]<y0)y0=q[1]; if(q[1]>y1)y1=q[1]; }
  const pad=6; x0-=pad; y0-=pad; x1+=pad; y1+=pad; const nx=Math.ceil((x1-x0)/res)+1, ny=Math.ceil((y1-y0)/res)+1, F=new Float32Array(nx*ny).fill(1e6);
  for(const s of shapes){ const P=s.P, n=P.length, k=s.k||0; let bx0=1e9,by0=1e9,bx1=-1e9,by1=-1e9; for(const q of P){ if(q[0]<bx0)bx0=q[0]; if(q[0]>bx1)bx1=q[0]; if(q[1]<by0)by0=q[1]; if(q[1]>by1)by1=q[1]; }
    const m=Math.max(4,k*2.2+3), i0=Math.max(0,Math.floor((bx0-m-x0)/res)), i1=Math.min(nx-1,Math.ceil((bx1+m-x0)/res)), j0=Math.max(0,Math.floor((by0-m-y0)/res)), j1=Math.min(ny-1,Math.ceil((by1+m-y0)/res));
    for(let j=j0;j<=j1;j++){ const y=y0+j*res; for(let i=i0;i<=i1;i++){ const x=x0+i*res; let d2=1e12, inside=false;
        for(let a=0,b=n-1;a<n;b=a++){ const ax=P[a][0],ay=P[a][1],bx=P[b][0],by=P[b][1],ex=bx-ax,ey=by-ay,wx=x-ax,wy=y-ay,l=ex*ex+ey*ey, t=l>0?Math.max(0,Math.min(1,(wx*ex+wy*ey)/l)):0, dx=wx-ex*t, dy=wy-ey*t, d=dx*dx+dy*dy; if(d<d2)d2=d; if((ay>y)!==(by>y)&&x<ax+(y-ay)*ex/ey) inside=!inside; }
        const d=(inside?-1:1)*Math.sqrt(d2), o=j*nx+i, f=F[o]; if(k>0&&f<1e5){ const h=Math.max(0,Math.min(1,.5+.5*(f-d)/k)); F[o]=f*(1-h)+d*h-k*h*(1-h); } else if(d<f) F[o]=d; } } }
  // marching squares: segments on cell edges, linked into loops
  const seg=new Map(), key=(a,b)=>a+"|"+b, ip=(i,j,i2,j2)=>{ const a=F[j*nx+i],b=F[j2*nx+i2],t=a/(a-b); return [x0+(i+(i2-i)*t)*res,y0+(j+(j2-j)*t)*res]; }, E=(i,j,e)=>e===0?key(i+","+j,"h"):e===1?key((i+1)+","+j,"v"):e===2?key(i+","+(j+1),"h"):key(i+","+j,"v");
  const pt=(i,j,e)=>e===0?ip(i,j,i+1,j):e===1?ip(i+1,j,i+1,j+1):e===2?ip(i,j+1,i+1,j+1):ip(i,j,i,j+1), pts=new Map(), link=new Map(), add=(i,j,a,b)=>{ const A=E(i,j,a),B=E(i,j,b); if(!pts.has(A))pts.set(A,pt(i,j,a)); if(!pts.has(B))pts.set(B,pt(i,j,b)); (link.get(A)||link.set(A,[]).get(A)).push(B); (link.get(B)||link.set(B,[]).get(B)).push(A); };
  const T=[[],[[3,0]],[[0,1]],[[3,1]],[[1,2]],[[3,0],[1,2]],[[0,2]],[[3,2]],[[2,3]],[[2,0]],[[0,1],[2,3]],[[2,1]],[[1,3]],[[1,0]],[[0,3]],[]];
  for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++){ const c=(F[j*nx+i]<0?1:0)|(F[j*nx+i+1]<0?2:0)|(F[(j+1)*nx+i+1]<0?4:0)|(F[(j+1)*nx+i]<0?8:0); for(const [a,b] of T[c]) add(i,j,a,b); }
  const loops=[], seen=new Set(); for(const s0 of link.keys()){ if(seen.has(s0)) continue; const L=[]; let cur=s0, prev=null; while(cur&&!seen.has(cur)){ seen.add(cur); L.push(pts.get(cur)); const nb=link.get(cur), nxt=nb[0]!==prev&&!seen.has(nb[0])?nb[0]:nb[1]; prev=cur; cur=nxt; } if(L.length>8) loops.push(L); }
  // smooth (the grid's steps), keep the shape: a few passes of a small moving average, then thin the points
  return loops.map(L=>{ let Q=L; for(let it=0;it<smooth+1;it++){ const n=Q.length; Q=Q.map((q,i)=>{ const a=Q[(i+n-1)%n],b=Q[(i+1)%n]; return [(a[0]+2*q[0]+b[0])/4,(a[1]+2*q[1]+b[1])/4]; }); } return Q.filter((q,i)=>i%2===0); }).sort((a,b)=>b.length-a.length); }
export const loopsPath=L=>L.map(Q=>"M"+Q.map(q=>q[0].toFixed(2)+" "+q[1].toFixed(2)).join("L")+"Z").join("");

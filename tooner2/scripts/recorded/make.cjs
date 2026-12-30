const fs=require('fs'),{clip,find,META}=require('./conv.cjs'),P=require('./pick.cjs');
const JN=['hips','chest','neck','head','top','sR','eR','wR','fR','hR','kR','aR','tR','tR2','sL','eL','wL','fL','hL','kL','aL','tL','tL2'];
const g=(c,k,f)=>c.j[k].slice(f*3,f*3+3);
function yawOf(c,f){const R=g(c,'hR',f),L=g(c,'hL',f);return Math.atan2(R[2]-L[2],R[0]-L[0])}
const wr=a=>((a%(2*Math.PI))+3*Math.PI)%(2*Math.PI)-Math.PI;
// body-frame pose (joints from the hips, turned by the heading)
function pose(c,f,ya){const h=g(c,'hips',f),cs=Math.cos(ya),sn=Math.sin(ya),o=[];for(const k of JN){const p=g(c,k,f),x=p[0]-h[0],z=p[2]-h[2];o.push(x*cs+z*sn,p[1]-(k==='hips'?0:h[1]),-x*sn+z*cs)}return o}
const cut=(c,a,b)=>({...c,n:b-a+1,look:c.look.slice(a,b+1),j:Object.fromEntries(JN.map(k=>[k,c.j[k].slice(a*3,(b+1)*3)]))});
function loop(c,lo,hi,minV){const Y=[...Array(c.n)].map((_,f)=>yawOf(c,f));for(let f=1;f<c.n;f++)Y[f]=Y[f-1]+wr(Y[f]-Y[f-1]);const PS=Y.map((y,f)=>pose(c,f,y));let best=[1e9];const d=(a,b)=>{let s=0;for(const o of [0,1,2,-1]){const A=PS[a+o],B=PS[b+o];if(!A||!B)return 1e9;for(let i=0;i<A.length;i++)s+=(A[i]-B[i])**2}return s};
 for(let a=c.n>300?30:2;a<c.n-lo-2;a+=c.n>300?2:1)for(let p=lo;p<=hi&&a+p<c.n-2;p++){const b=a+p,dy=Math.abs(Y[b]-Y[a]);if(dy>.2)continue;{const A=g(c,'hips',a),B=g(c,'hips',b);if(minV&&Math.hypot(B[0]-A[0],B[2]-A[2])<minV*p)continue}let mx=0;for(let f=a;f<=b;f+=3)mx=Math.max(mx,Math.abs(Y[f]-Y[a]));if(mx>.6)continue;const s=d(a,b)+dy*4000;if(s<best[0])best=[s,a,p]}
 const [s,a,p]=best;if(!p)return null;const q=cut(c,a,a+p),n=p,h0=g(q,'hips',0),h1=g(q,'hips',n);// straight on: turn by the mean heading, no sideways drift, the last frame = the first one (further on)
 const y0=Y[a],dir=Math.atan2(h1[2]-h0[2],h1[0]-h0[0]),far=Math.hypot(h1[0]-h0[0],h1[2]-h0[2]);
 for(const k of JN)if(k!=='hips')for(let f=0;f<=n;f++)for(let x=0;x<3;x++){}
 const rel=k=>f=>{const A=g(q,k,f),H=g(q,'hips',f);return[0,1,2].map(i=>A[i]-H[i])};const out={};for(const k of JN){if(k==='hips')continue;const r=rel(k),e=[0,1,2].map(i=>r(0)[i]-r(n)[i]);out[k]=[];for(let f=0;f<=n;f++){const v=r(f);out[k].push(...v.map((x,i)=>x+e[i]*f/n))}}
 const H=[];for(let f=0;f<=n;f++){const v=g(q,'hips',f);H.push(v[0],v[1]+(h0[1]-h1[1])*f/n,v[2])}for(const k in out)for(let f=0;f<=n;f++)for(let i=0;i<3;i++)out[k][f*3+i]+=H[f*3+i];q.j={hips:H,...out};{const e=q.look[0]-q.look[n];q.look=q.look.map((v,f)=>v+e*f/n)}q.err=Math.sqrt(s/4/JN.length);q.far=far;return{...q,loop:1}}
function trim(c){const sp=[];for(let f=1;f<c.n;f++){let s=0;for(const k of ['wR','wL','aR','aL','head','hips']){const A=g(c,k,f),B=g(c,k,f-1);s=Math.max(s,Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2]))}sp.push(s)}let a=sp.findIndex((v,i)=>v>1.6&&sp[i+2]>1.6),b=sp.length-1;while(b>a&&!(sp[b]>1.6&&sp[b-2]>1.6))b--;return cut(c,Math.max(0,a-10),Math.min(c.n-1,b+12))}
function base(c){const h=g(c,'hips',0);for(const k of JN)for(let f=0;f<c.n;f++){c.j[k][f*3]-=h[0];c.j[k][f*3+2]-=h[2]}return c}
const lk=v=>Math.round(Math.max(-80,Math.min(80,((v%360)+540)%360-180)));
const enc=v=>{let o='',p=[0,0,0];v.forEach((x,i)=>{const q=Math.round(x*4),d=q-p[i%3];p[i%3]=q;o+=(o?',':'')+d});return o};
module.exports={JN,g,yawOf,loop,trim,cut,base,lk};
if(require.main===module){const only=process.argv[2]?process.argv[2].split(','):null,res=[];for(const [id,name,cat,hands,w,mv] of P){if(only&&!only.includes(id))continue;try{let c=w==='loop'||w==='idle'?clip(id,/^\d/.test(id)?0:3,w==='idle'?26:40):w?clip(id,w[0],w[1]):clip(id);if(w==='loop')c=loop(c,mv?13:14,mv?22:52,mv||0);else if(w==='idle')c=loop(c,60,130);else{c=w?cut(c,0,c.n-1):trim(c)}if(!c){console.log('NO LOOP',id);continue}c=base(c);const most=cat==='Turn & Walk around'?380:260;if(c.n>most)c=cut(c,0,most-1);res.push({id,n:name,c:cat,h:hands,f:c.n,...(c.loop?{l:1}:{}),...(c.post?{s:1}:{}),a:c.look.map((v,f)=>lk(v)-(f?lk(c.look[f-1]):0)).join(),j:JN.map(k=>enc(c.j[k]))});console.log(id,name,c.n,c.loop?'err '+c.err.toFixed(1)+' far '+c.far.toFixed(0):'')}catch(e){console.log('ERR',id,e.message.slice(0,100))}}
fs.writeFileSync(__dirname+'/recorded.json',JSON.stringify({v:1,joints:JN,unit:0.25,clips:res}));console.log(res.length,fs.statSync(__dirname+'/recorded.json').size)}

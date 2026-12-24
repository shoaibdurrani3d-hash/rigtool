const f=v=>(Math.round(v*10)/10),lerp=(a,b,t)=>a+(b-a)*t;
const rp=(p,closed=true)=>{const n=p.length;let o='';for(let i=0;i<n;i++){const c=p[i],end=!closed&&(i===0||i===n-1),a=p[(i-1+n)%n],b=p[(i+1)%n],la=Math.hypot(a[0]-c[0],a[1]-c[1])||1,lb=Math.hypot(b[0]-c[0],b[1]-c[1])||1,r=end?0:c[2]||0,ra=Math.min(r,la*.5),rb=Math.min(r,lb*.5),s=[c[0]+(a[0]-c[0])/la*ra,c[1]+(a[1]-c[1])/la*ra],e=[c[0]+(b[0]-c[0])/lb*rb,c[1]+(b[1]-c[1])/lb*rb],k=.6;o+=(i?'L':'M')+f(s[0])+' '+f(s[1]);if(r>.01)o+=`C${f(lerp(s[0],c[0],k))} ${f(lerp(s[1],c[1],k))} ${f(lerp(e[0],c[0],k))} ${f(lerp(e[1],c[1],k))} ${f(e[0])} ${f(e[1])}`}return o+(closed?'Z':'')};
const at=(p,t)=>{const q=t*(p.length-1),i=Math.min(p.length-2,Math.floor(q)),k=q-i,g=j=>p[Math.max(0,Math.min(p.length-1,j))],a=g(i-1),b=g(i),c=g(i+1),d=g(i+2),h=x=>.5*(2*b[x]+(c[x]-a[x])*k+(2*a[x]-5*b[x]+4*c[x]-d[x])*k*k+(3*b[x]-a[x]-3*c[x]+d[x])*k*k*k);return[h(0),h(1)]};
// a line of changing width: ws = widths along it
const tp=(p,ws)=>{const n=26,L=[],R=[];for(let i=0;i<=n;i++){const t=i/n,a=at(p,Math.max(0,t-.02)),b=at(p,Math.min(1,t+.02)),m=Math.hypot(b[0]-a[0],b[1]-a[1])||1,c=at(p,t),q=t*(ws.length-1),j=Math.min(ws.length-2,Math.floor(q)),w=lerp(ws[j],ws[j+1],q-j)/2;L.push([c[0]-(b[1]-a[1])/m*w,c[1]+(b[0]-a[0])/m*w]);R.push([c[0]+(b[1]-a[1])/m*w,c[1]-(b[0]-a[0])/m*w])}return 'M'+[...L,...R.reverse()].map(q=>f(q[0])+' '+f(q[1])).join('L')+'Z'};
class B{constructor(id){this.id=id;this.d=[];this.n=0}
 bl(v){const k=this.id+'b'+Math.round(v*10);if(!this.d.some(x=>x.includes(`"${k}"`)))this.d.push(`<filter id="${k}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${v}"/></filter>`);return`filter="url(#${k})"`}
 clip(p,s){const k=this.id+'c'+ ++this.n;this.d.push(`<clipPath id="${k}"><path d="${p}"/></clipPath>`);return`<g clip-path="url(#${k})">${s}</g>`}
 // fill + light: dark comes in from the right and below, a thin light from the upper left
 vol(p,c,dk,lt,o={}){const g=this.id+'g'+ ++this.n;this.d.push(`<linearGradient id="${g}" x1="0" y1="0" x2="1" y2=".55"><stop offset="0" stop-color="${o.a||c}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${o.b||dk}"/></linearGradient>`);const z=o.z??22,edge=(dx,dy,bl,col,op)=>`<path fill-rule="evenodd" d="M-300 -300H1000V1300H-300Z${p}" transform="translate(${dx} ${dy})" fill="${col}" opacity="${op}" ${this.bl(bl)}/>`;
  return`<path d="${p}" fill="url(#${g})"/>`+this.clip(p,edge(-z,-z*.7,z*.7,dk,o.dop??.75)+edge(z*.22,z*.22,z*.16,lt,o.lop??.4)+(o.in||''))+(o.nl?'':this.ln(p,o.w,o.ink))}
 ln(p,w=3.2,c='#24140f'){return`<path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`}
 ink(p,c='#24140f'){return`<path d="${p}" fill="${c}"/>`}
 soft(p,c,op,bl){return`<path d="${p}" fill="${c}" opacity="${op}" ${this.bl(bl)}/>`}}
module.exports={rp,tp,at,B,f,lerp};

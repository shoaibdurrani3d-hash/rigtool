// BODY GENERATOR, straight front view. Own designed curves driven by numbers (y up = negative, soles at 0, middle x 0).
import { curve, brush, sample } from "./curves.mjs";
export const BASE = { legLen:205, torsoLen:140, neckLen:16, neckW:9, shoulder:40, slope:9, chest:29, waist:29, hem:33, belly:0, armLen:148, armW:9.5, foreW:6.6, wristW:5.6, hand:1, legTop:10, legKnee:9, legBot:10.5, stance:12.5, foot:1, headH:78, headW:62, armOut:0, muscle:0,
  top:"shirt", sleeve:"roll", hemStyle:"cuff", ink:2.6, col:{ top:"#3f93a3", trim:"#377f8e", pants:"#e9e2cd", skin:"#f0b48f", shoe:"#7d3a26", sole:"#5c291a", ink:"#15130f" } };
const lerp=(a,b,t)=>a+(b-a)*t;
export function body(o={}){ const p={...BASE,...o,col:{...BASE.col,...o.col}}, k=p.col, S=[], w=p.ink;
  const fill=(P,c)=>S.push(`<path d="${curve(P,true)}" fill="${c}"/>`), line=(P,ww=w,a=0,b=0)=>S.push(`<path d="${brush(P,ww,a,b)}" fill="${k.ink}"/>`), edge=(P,ww=w)=>S.push(`<path d="${curve(P,true)}" fill="none" stroke="${k.ink}" stroke-width="${ww}" stroke-linejoin="round"/>`);
  const crotch=-p.legLen, hemY=crotch-9, shY=hemY-p.torsoLen+p.slope, neckY=hemY-p.torsoLen, pit=shY+p.armW*2+10, M=(s,P)=>P.map(q=>[q[0]*s,q[1],q[2]]);
  const waistY=lerp(pit,hemY,.55), waist=p.waist+p.belly, both=(f)=>{f(-1);f(1);};
  // ---- shoes, ankles, legs
  both(s=>{ const f=p.foot, bx=p.stance+2, aw=Math.max(4.6,p.legBot*.55), cy=-24*Math.min(1.1,Math.max(.75,f)), m=P=>M(s,P);
    const sh=[[bx-aw-3,-13*f],[bx-aw-3.4,-6*f],[bx-aw-1,-1],[bx+10*f,0],[bx+32*f,0],[bx+45*f,-2.2*f],[bx+47*f,-7*f],[bx+40*f,-12.5*f],[bx+25*f,-17*f],[bx+aw+3,-20.5*f],[bx+aw*.4,-16.5*f],[bx-aw,-19*f]];
    fill(m([[bx-aw,cy-8,1],[bx+aw,cy-8,1],[bx+aw+.6,-15*f,1],[bx-aw-.4,-13*f,1]]),k.skin); line(m([[bx-aw,cy-4],[bx-aw,-20*f],[bx-aw-.2,-15*f]]),w*.9,1,.8); line(m([[bx+aw,cy-4],[bx+aw,-22*f],[bx+aw+.8,-17*f]]),w*.9,1,.8);
    fill(m(sh),k.shoe); edge(m(sh),w); line(m([[bx-aw+2,-3.6*f],[bx+20*f,-3.4*f],[bx+44*f,-4.6*f]]),w*.6); line(m([[bx+18*f,-14*f],[bx+23*f,-11.5*f],[bx+25*f,-8.6*f]]),w*.65); line(m([[bx+24*f,-13*f],[bx+29*f,-10.6*f],[bx+31*f,-8*f]]),w*.65); });
  const cuffY=-26*Math.min(1.1,Math.max(.75,p.foot)), tp=Math.min(24,p.legLen*.15), hip=Math.max(Math.min(p.hem-4,p.stance+p.legTop+7),p.stance+p.legTop+1.5);
  const ht=Math.min(hip,p.hem-2)-1; fill([[-ht,hemY-5,1],[ht,hemY-5,1],[hip-.6,hemY+2],[p.stance+p.legTop,crotch+8],[0,crotch+3],[-p.stance-p.legTop,crotch+8],[-hip+.6,hemY+2]],k.pants);
  both(s=>{ const kn=lerp(crotch,cuffY,.52), m=P=>M(s,P), x0=p.stance, x1=p.stance+1, x2=p.stance+2, gap=1.1;
    const out=[[Math.min(hip,p.hem-2),hemY-4],[lerp(hip,x0+p.legTop,.75),crotch+2],[x0+p.legTop,crotch+tp],[x1+p.legKnee,kn],[x2+p.legBot,cuffY-6]], inn=[[gap,crotch+2],[Math.max(gap,x0-p.legTop),crotch+tp],[Math.max(gap,x1-p.legKnee),kn],[Math.max(gap,x2-p.legBot),cuffY-6]];
    fill(m([...out.map((q,i)=>i===4?[...q,1]:q),[...inn[3],1],inn[2],inn[1],[...inn[0],1],[0,crotch-6,1]]),k.pants); line(m(out),w*1.1,.7,1); line(m(inn),w*1.1,.8,1);
    line(m([[x1+p.legKnee-1,kn-3],[x1+p.legKnee-6,kn-1],[x1+1,kn-4]]),w*.6);
    if(p.hemStyle==="cuff"){ const c=[[x2-p.legBot-1,cuffY-15,1],[x2+p.legBot+3.4,cuffY-17,1],[x2+p.legBot+2.2,cuffY+1.5,1],[x2-p.legBot-.4,cuffY+1.5,1]].map((q,i)=>i===0||i===3?[Math.max(.6,q[0]),q[1],1]:q); fill(m(c),k.pants); edge(m(c),w); }
    else { const y=cuffY+1; line(m([[Math.max(gap,x2-p.legBot),y-7],[Math.max(gap,x2-p.legBot),y]]),w,1,1); fill(m([[Math.max(gap,x2-p.legBot),y-8,1],[x2+p.legBot,y-8,1],[x2+p.legBot+.4,y,1],[Math.max(gap,x2-p.legBot),y,1]]),k.pants); line(m([[x2+p.legBot,y-8],[x2+p.legBot+.4,y]]),w,1,1); line(m([[Math.max(gap,x2-p.legBot)-.5,y],[x2,y+1.4],[x2+p.legBot+.8,y]]),w,1,1);} });
  line([[-5,crotch+4],[0,crotch+1.6],[5,crotch+4]],w,.6,.6);
  // ---- neck, torso
  const nw=p.neckW, ny=neckY-p.neckLen;
  fill([[-nw,ny-14,1],[nw,ny-14,1],[nw-.3,neckY-8,1],[nw+1,neckY+4,1],[0,neckY+26,1],[-nw-1,neckY+4,1],[-nw+.3,neckY-8,1]],k.skin); both(s=>line(M(s,[[nw,ny-12],[nw-.4,neckY-8],[nw+1,neckY+3]]),w,1,1));
  const sw=p.shoulder, side=[[nw+4,neckY],[Math.max(nw+5,sw-p.armW*2.4),shY+p.armW,1],[Math.min(sw-p.armW*1.5,p.chest),pit-4,1],[p.chest,pit+6],[waist,waistY],[p.hem,hemY-10],[p.hem+.8,hemY-1,1]];
  const tails=p.top==="shirt"?[[p.hem*.55,hemY+7],[5,hemY+11,1],[0,hemY-10,1]]:[[p.hem*.5,hemY+3.4],[0,hemY+4.2]];
  const vneck=p.top==="shirt"?26:12;
  const L=[...side,...tails], T=[...L,...M(-1,[...side,...tails.slice(0,-1)]).reverse(),[0,neckY+vneck,p.top==="shirt"?1:0]]; fill(T,k.top); both(s=>fill(M(s,[[nw+3,neckY+6,1],[Math.max(nw+4,p.chest-8),shY+9,1],[Math.max(nw+4,p.chest-8),pit+10,1],[3,Math.max(pit+10,neckY+vneck+4),1]]),k.top)); both(s=>fill(M(s,[[p.chest-16,pit-18,1],[p.chest+2,pit-14,1],[p.chest-.6,pit,1],[p.chest-.8,pit+8,1],[p.chest-16,pit+18,1]]),k.top));
  both(s=>{ line(M(s,[[p.chest-.4,pit+2],[lerp(p.chest,waist,.6),lerp(pit,waistY,.55)],[waist,waistY],[p.hem,hemY-10],[p.hem+.8,hemY-1]]),w*1.05,0,1); if(p.top==="shirt"){ line(M(s,[[p.hem+.8,hemY-1],[p.hem*.55,hemY+7],[5,hemY+11]]),w*1.3,.8,1); line(M(s,[[5,hemY+11],[2.4,hemY],[0,hemY-10]]),w,1,.5);} });
  if(p.top!=="shirt") line([[-p.hem-.8,hemY-1],[-p.hem*.5,hemY+3.4],[0,hemY+4.2],[p.hem*.5,hemY+3.4],[p.hem+.8,hemY-1]],w*1.15,1,1);
  if(p.top==="shirt"){ line([[0,neckY+vneck],[.6,lerp(neckY,hemY,.55)],[0,hemY-10]],w*.55,.6,.6); for(const t of [.33,.52,.71,.88].slice(0,p.torsoLen<100?3:4)) S.push(`<circle cx="4.4" cy="${lerp(neckY,hemY,t)}" r="1.7" fill="${k.ink}"/>`);
    const px=p.chest*.52, py=lerp(neckY,hemY,.36), pw=p.chest*.27, ph=pw*1.25; line([[px-pw-1,py],[px,py+.5],[px+pw+1,py]],w*.75,.4,.4); line([[px-pw,py+1],[px-pw,py+ph],[px-pw*.55,py+ph*1.45],[px,py+ph*1.6],[px+pw*.55,py+ph*1.45],[px+pw,py+ph],[px+pw,py+1]],w*.7,.4,.4); }
  else both(s=>{});
  line([[-waist+5,waistY+14],[-waist*.55,waistY+9],[-waist*.25,waistY+10]],w*.65); line([[-waist+4,waistY+22],[-waist*.6,waistY+18],[-waist*.4,waistY+18]],w*.55); if(p.belly>6) line([[-waist*.6,hemY-9],[0,hemY-4],[waist*.6,hemY-9]],w*.6);
  // ---- arms + hands
  both(s=>{ const m=P=>M(s,P), a=p.armW, ex=Math.max(sw-a+1.5,waist+a*.35)+p.armOut, el=shY+a+p.armLen*.47, wr=shY+a+p.armLen, wx=Math.max(ex+1+p.armOut*.3,p.hem+p.wristW*.55), cutT=p.sleeve==="short"?.27:p.sleeve==="long"?.965:.47, cy=shY+a+p.armLen*cutT, f=p.foreW, wd=p.wristW;
    const mu=p.muscle, bump=(t,c,r)=>Math.exp(-(((t-c)/r)**2)); const cx=(y)=>y<el?lerp(sw-a,ex,(y-shY-a)/(el-shY-a)):lerp(ex,wx,(y-el)/(wr-el)), hw=(y)=>(y<el?lerp(a,f+.8,Math.max(0,(y-shY-a)/(el-shY-a)))+mu*.7*bump((y-shY-a)/(el-shY-a),.45,.3):lerp(f+.8,wd,(y-el)/(wr-el))+mu*bump((y-el)/(wr-el),.25,.24));
    const ys=[cy-4,lerp(cy,el,.5),el,lerp(el,wr,.25),lerp(el,wr,.5),lerp(el,wr,.78),wr].filter((y,i)=>i===0||y>cy+4), bul=[0,0,0,.9,.6,.2,0].slice(-ys.length);
    const fo=ys.map((y,i)=>[cx(y)+hw(y)+bul[i],y]), fi=ys.map((y,i)=>[cx(y)-hw(y)-bul[i]*.5,y]);
    // hand: palm, thumb toward the body, three long fingers, one flowing shape
    const h=p.hand, H=(x,y)=>[wx+x*h,wr+y*h]; const hs=[[wd/h,-1],[9.6,6],[14.4,15],[16.4,27],[14.6,39],[9.4,50],[3.4,58.4],[-1.8,61],[-5.2,57.6],[-4.6,49.5],[-1.8,38.5],[-.6,28],[-2,17.5],[-4.4,11.6],[-6.2,15],[-6.4,24],[-8.4,33.4],[-11.8,36.2],[-14.8,32.4],[-15.8,23],[-13.6,12.5],[-9,4.6],[-wd/h,-1]].map(q=>H(...q));
    fill(m([...fo.map((q,i)=>i===fo.length-1?q:q),...hs.slice(1,-1),...[...fi].reverse()]),k.skin); line(m([...fo,...hs.slice(1,14)]),w,1,.55); line(m([hs[13],hs[14],hs[15],hs[16],hs[17],hs[18],hs[19],hs[20],hs[21],...[...fi].reverse()]),w,.55,1);
    line(m([H(5.4,16),H(8.4,27),H(7.4,39),H(1.6,53)]),w*.8,0,.3); line(m([H(10.4,17.5),H(13,28),H(11,39),H(6.6,49)]),w*.75,0,.3);
    const so=[[nw+4,neckY],[lerp(nw,sw,.55),neckY+p.slope*.45],[sw-a*.6,shY+a*.12],[sw+.4,shY+a+1],...(p.sleeve==="long"?[.2,.36,.52,.68,.84]:[.5]).map(t=>{const y=lerp(shY+a,cy,t);return [cx(y)+hw(y)+1.6,y];}),[cx(cy)+hw(cy)+1.8,cy]], si=[[cx(cy)-hw(cy)-1.6,cy],...(p.sleeve==="long"?[.8,.6,.4,.2]:[.5]).map(t=>{const y=lerp(pit,cy,t);return [cx(y)-hw(y)-1.4,y];}),[p.chest-.6,pit]], sl=si[si.length-1], one=P=>sample(P).map(q=>[...q,1]);
    fill(m([...one(so),[cx(cy),cy+3],...one(si),[p.chest-12,pit+4,1],[Math.min(sw-a*2.1,p.chest-12),shY+6,1],[nw+2,neckY+10,1]]),k.top); line(m(so),w*1.08,.7,1); line(m(si),w,1,0);
    line(m([[sl[0]+2,pit+1],[sl[0]+1+a*.4,pit-a*.35],[sl[0]+a*.6,pit-a*.95]]),w*.55); if(mu>2) line(m([[cx(el)-hw(el)*.2,el-4],[cx(el)+hw(el)*.25,el-1],[cx(el)+hw(el)*.6,el-5]]),w*.6);
    const x=cx(cy), g=hw(cy); if(p.sleeve==="roll"){ const r=[[x-g-3.4,cy-7],[x-g+2,cy-5],[x+g-1,cy-5.4],[x+g+4.6,cy-8.4],[x+g+3.6,cy-2.6],[x+g+5.6,cy+4],[x+g+2.6,cy+8.6],[x,cy+10.2],[x-g-2.6,cy+8.6],[x-g-4.8,cy+4.4],[x-g-2.6,cy-1.4]]; fill(m(r),k.top); edge(m(r),w*.95); line(m([[x-g,cy+1.4],[x-1,cy+3.2],[x+g*.7,cy+6]]),w*.65); line(m([[x+g+1.6,cy-2],[x+g*.3,cy-.6],[x-g*.3,cy-1.6]]),w*.65); }
    else line(m([[x-g-1.8,cy+.6],[x,cy+3],[x+g+2,cy]]),w,1,1); });
  // ---- collar
  if(p.top==="shirt") both(s=>{ const c=[[nw-1.6,neckY-9],[nw+3.6,neckY-7],[nw+7.6,neckY+3],[nw+8.6,neckY+20,1],[nw-.6,neckY+14.5],[1,neckY+vneck,1],[nw-3,neckY+9],[nw-.4,neckY]]; fill(M(s,c),k.top); edge(M(s,c),w*.95); });
  else { const c=[[nw+2.6,neckY-1],[nw*.7,neckY+8.6],[0,neckY+12]]; line([...c,...M(-1,c.slice(0,2)).reverse()],w,1,1); const d=[[nw+5.8,neckY],[nw*.85,neckY+12],[0,neckY+16]]; line([...d,...M(-1,d.slice(0,2)).reverse()],w*.6,.5,.5); }
  // ---- plain head stand-in: the app's own face generator goes here
  const hy=ny-4; S.unshift(""); S.push(`<rect x="${-p.headW/2}" y="${hy-p.headH}" width="${p.headW}" height="${p.headH}" rx="${p.headW*.46}" fill="#d8d3c8" stroke="#9b958a" stroke-width="1.6" stroke-dasharray="5 4"/>`);
  return { svg:S.join(""), h:-(hy-p.headH) }; }
export const PRESETS = {
  "Tall man":{},
  "Strong":{ shoulder:62,slope:14,chest:47,waist:36,hem:35,neckW:14,neckLen:7,armW:16,foreW:12.5,wristW:8.2,hand:1.22,legLen:172,muscle:4.5,legTop:17.5,legKnee:14,legBot:12.5,stance:18,foot:1.1,torsoLen:138,armLen:142,top:"tee",sleeve:"short",hemStyle:"plain",headH:66,headW:56,col:{top:"#d9573f",pants:"#38435e",skin:"#a9683f",shoe:"#e8e4da"} },
  "Big belly":{ shoulder:46,chest:42,waist:46,belly:11,hem:50,neckW:12,neckLen:6,armW:12.5,foreW:9.5,wristW:7,hand:1.08,legLen:122,legTop:18,legKnee:14.5,legBot:13.5,stance:20,torsoLen:138,armLen:128,sleeve:"roll",col:{top:"#e2b04a",pants:"#5b4a3f",skin:"#f3c4a2",shoe:"#2f2b2a"} },
  "Slim woman":{ armOut:6,shoulder:30,slope:8,chest:22,waist:17.5,hem:25,neckW:6.4,neckLen:17,armW:6.6,foreW:4.8,wristW:4,hand:.78,legLen:186,legTop:12,legKnee:8,legBot:6.8,stance:12.6,foot:.72,torsoLen:104,armLen:118,top:"tee",sleeve:"short",hemStyle:"plain",headH:80,headW:70,ink:2.4,col:{top:"#f3efe6",pants:"#7f8fc4",skin:"#c98a56",shoe:"#5b3b55"} },
  "Teen":{ armOut:2,shoulder:33,chest:26,waist:27,hem:31,neckW:7,neckLen:10,armW:8.2,foreW:5.6,wristW:4.8,hand:.86,legLen:128,legTop:11.5,legKnee:10,legBot:11,stance:13,foot:.92,torsoLen:104,armLen:112,top:"tee",sleeve:"short",headH:82,headW:78,ink:2.4,col:{top:"#59a96a",pants:"#454a55",skin:"#e8a77c",shoe:"#f0ece2"} },
  "Small kid":{ armOut:2.5,shoulder:22,slope:6,chest:18,waist:20,hem:23,neckW:5,neckLen:6,armW:6,foreW:4.6,wristW:4,hand:.62,legLen:66,legTop:9.4,legKnee:7.4,legBot:7.8,stance:10.8,foot:.62,torsoLen:66,armLen:66,top:"tee",sleeve:"short",hemStyle:"plain",headH:92,headW:100,ink:2.2,col:{top:"#8a63b8",pants:"#3d5f7d",skin:"#f3c4a2",shoe:"#c7473c"} } };

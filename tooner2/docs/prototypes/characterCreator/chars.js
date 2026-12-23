const INK='#1d1b22';
const star=st=>`<path d="M0 -9 L2.6 -2.8 L9 -2.8 L3.9 1.3 L5.8 7.8 L0 3.9 L-5.8 7.8 L-3.9 1.3 L-9 -2.8 L-2.6 -2.8Z" fill="#ffd23f" stroke="${st.ink}" stroke-width="1.2"/>`;
const C={};
// ---------- GROUP 2: retro shape-based (Shape mode)
C.mo={name:'Big Mo',grp:2,mode:'shape',H:300,heads:3.2,skin:'#f2b48c',
  head:{shape:'box',w:1.02,n:2.6,df:0.92},neck:{len:0.02,w:0.4},
  body:{type:'ball',W:98,d:0.78,belly:0.22,drop:0.06},legF:0.16,
  arm:{len:1.02,w:[11,10,9,8.5,8],spread:16,elbow:24},leg:{w:[12,11,10,10,9],gap:0.32,spread:2},
  hand:{fingers:4,size:0.5},shoe:{L:0.48,w:0.11,h:11,sole:3,col:'#2a2326',soleCol:'#2a2326'},
  top:{col:'#c8302c',sleeve:0.36,hem:0.82,neck:'open',collar:'#d94b45',stripes:[{p1:-30,p2:-22,col:'#f4e3b5'},{p1:-17,p2:-13,col:'#e98a5a'},{p1:13,p2:17,col:'#e98a5a'},{p1:22,p2:30,col:'#f4e3b5'}]},
  bottom:{type:'pants',col:'#6e6a3a',len:0.95,belt:1},socks:null,
  hair:{col:'#9c9a96',vol:1.03,bot:[0.4,0.6,0.74],top:[1.5,0.44,0.36],jag:2,jagN:9},
  face:{eye:'small',eA:20,eY:0.42,er:0.07,brow:{w:1.5,y:1.5,t:0.55,tilt:-1.2},nose:{type:'bulb',y:0.6,h:0.1,len:0.16,r:0.13},mouth:{y:0.8,w:14,curve:-0.035},earY:0.52},
  style:{ow:3.2,ink:INK,shade:'flat'}};
C.vee={...C.mo,name:'Aunt Vee',head:{shape:'egg',w:0.8,df:0.95},heads:3.6,skin:'#f4c6a8',body:{type:'pear',W:62,d:0.8,belly:0.05,drop:0.0},legF:0.3,
  arm:{len:0.95,w:[8,7,6.5,6,5.5],spread:6,elbow:30},leg:{w:[8,7,7,6.5,6],gap:0.4},hand:{fingers:4,size:0.42},
  top:{col:'#2f7d5b',sleeve:1,hem:1,neck:'scoop'},bottom:{type:'skirt',col:'#2f7d5b',len:0.55,flare:0.15},shoe:{L:0.42,w:0.08,h:8,sole:2,col:'#245a43',soleCol:'#245a43',type:'heel'},
  hair:{col:'#a8432b',vol:1.18,lift:0.06,bot:[0.32,0.62,0.8],jag:4,jagN:5,tufts:[{a:-40,e:55,l:0.15,w:0.25,cv:0.05},{a:30,e:60,l:0.13,w:0.22},{a:150,e:30,l:0.12,w:0.25}]},
  face:{eye:'small',eA:22,eY:0.45,er:0.06,brow:{w:1,y:2.2,t:0.25},nose:{type:'line',y:0.6,h:0.12,len:0.08},mouth:{y:0.8,w:12,curve:-0.01,open:0},cheeks:'#ff6b6b',earY:0.5},beard:null,hat:null};
C.pip={...C.mo,name:'Pip',heads:2.4,H:170,head:{shape:'round',w:1,df:0.95},skin:'#f6c9a5',body:{type:'bean',W:44,d:0.85,belly:0.1,drop:0},legF:0.18,
  arm:{len:1,w:[7,6.5,6,6,5.5],spread:14},leg:{w:[8,8,7.5,7,7],gap:0.4},hand:{fingers:4,size:0.3},top:{col:'#2f8a5c',sleeve:0.3,hem:0.8,neck:'crew'},bottom:{type:'pants',col:'#2f8a5c',len:0.6},
  socks:'#fff',shoe:{L:0.42,w:0.1,h:8,sole:2.5,col:'#2a2326',soleCol:'#2a2326'},hair:{col:'#a8432b',vol:1.05,bot:[0.3,0.55,0.75]},hat:{col:'#2f8a5c',vol:1.12,lift:0.02,bot:[0.3,0.4,0.45],band:0.3,bandH:0.06,bandCol:'#f3f0e6'},
  face:{eye:'small',eA:22,eY:0.48,er:0.07,nose:{type:'button',y:0.6,h:0.1,len:0.12,r:0.08},mouth:{y:0.76,w:16,curve:0.02},cheeks:'#ff7b6b',earY:0.55},beard:null};
C.sid={...C.mo,name:'Slim Sid',heads:4.2,head:{shape:'long',w:0.72,df:1},skin:'#e7b08c',body:{type:'vshape',W:46,d:0.7,belly:0,drop:0.02},legF:0.4,
  arm:{len:1.05,w:[8,7,6.5,6,5.5],spread:6,elbow:20},leg:{w:[9,8,7,7,6.5],gap:0.4},hand:{fingers:4,size:0.42},
  top:{col:'#2b4f8a',sleeve:1,hem:0.85,neck:'v',stripes:[{p1:-60,p2:-54,col:'#f3e7c0'},{p1:54,p2:60,col:'#f3e7c0'}]},bottom:{type:'pants',col:'#2b4f8a',len:1,stripe:1},shoe:{L:0.45,w:0.08,h:8,sole:3,col:'#f3f0e6',soleCol:'#c9c4b8'},
  hair:{col:'#e8e6e1',vol:1.2,lift:0.1,backZ:0.05,bot:[0.25,0.5,0.62],tufts:[{a:20,e:20,l:0.25,w:0.4,b:-0.05,cv:-0.06},{a:-20,e:25,l:0.22,w:0.35}]},
  face:{eye:'small',eA:20,eY:0.42,er:0.055,brow:{w:1.6,y:1.4,t:0.5,tilt:-1,col:'#e8e6e1'},nose:{type:'bulb',y:0.62,h:0.1,len:0.13,r:0.08},mouth:{y:0.82,w:12,curve:-0.02},earY:0.52},
  beard:{col:'#e8e6e1',vol:1.04,top:[0.7,1.5,1.5],bot:[1.3,1.5,1.5]}};
// ---------- GROUP 4: modern TV flat (Anatomy mode, simple)
C.nico={name:'Nico',grp:4,mode:'anat',H:300,heads:3.5,skin:'#e9b48e',
  head:{shape:'round',w:0.92,df:0.95},neck:{len:0.12,w:0.16},
  body:{sh:34,ch:31,wa:27,hp:29,chD:0.55,beD:0.5,buD:0.58},legF:0.37,
  arm:{len:1.12,w:[10,9.5,9,8.5,8],spread:7,elbow:16},leg:{w:[12,11.5,11,11,10],gap:0.5,spread:4},
  hand:{fingers:4,size:0.3},shoe:{L:0.42,w:0.1,h:14,sole:5,col:'#f4f2ec',soleCol:'#d9d4c8',cap:1,accent:'#d6403a'},
  top:{col:'#3fae8f',sleeve:0.32,hem:0.74,neck:'crew',hband:[0.3,0.4],hbCol:'#f2efe4'},bottom:{type:'pants',col:'#41608f',len:0.86,cuff:'#6a88b5'},socks:'#fff',
  hair:{col:'#3b2a22',vol:1.1,lift:0.03,bot:[0.24,0.42,0.72],jag:4,jagN:7,tufts:[{a:-30,e:60,l:0.14,w:0.2,cv:0.04},{a:10,e:70,l:0.16,w:0.2},{a:45,e:55,l:0.13,w:0.18},{a:120,e:45,l:0.12,w:0.2},{a:-120,e:45,l:0.12,w:0.2},{a:180,e:30,l:0.1,w:0.2}]},
  face:{eye:'big',eA:17,eY:0.5,er:0.13,brow:{w:0.9,y:1.45,t:0.18},nose:{type:'button',y:0.66,h:0.08,len:0.1,r:0.06},mouth:{y:0.8,w:20,curve:0.02,open:0.035},earY:0.55},
  style:{ow:1.8,ink:INK,shade:'flat'}};
C.dad={...C.nico,name:'Dad',heads:5.6,H:340,head:{shape:'long',w:0.8,df:0.95},body:{sh:40,ch:36,wa:31,hp:31,chD:0.55,beD:0.55,buD:0.55},legF:0.47,neck:{len:0.1,w:0.18},
  arm:{len:1.15,w:[10,9.5,9,8.5,8],spread:5},leg:{w:[13,12,11.5,11.5,11],gap:0.5},hand:{fingers:4,size:0.42},
  top:{col:'#3e8ea8',sleeve:0.55,cuff:'#5aa9c2',hem:0.8,neck:'open',collar:'#4f9fb9'},bottom:{type:'pants',col:'#efe8d6',len:0.9,cuff:'#e2d9c2'},socks:null,shoe:{L:0.5,w:0.1,h:12,sole:4,col:'#7a4a2c',soleCol:'#5a3520'},
  hair:{col:'#6b5a50',vol:1.12,lift:0.03,bot:[0.2,0.38,0.7],tufts:[{a:-20,e:65,l:0.12,w:0.25},{a:30,e:60,l:0.12,w:0.25},{a:150,e:40,l:0.1,w:0.25}]},
  beard:{col:'#8a7f78',vol:1.12,top:[0.68,0.5,1.5],bot:[1.45,1.2,1.5],jag:4,jagN:6},
  face:{eye:'big',eA:17,eY:0.44,er:0.1,brow:{w:1,y:1.5,t:0.2},nose:{type:'button',y:0.6,h:0.08,len:0.1,r:0.06},mouth:{y:0.74,w:16,curve:0.02,open:0.03},earY:0.5}};
C.mom={...C.nico,name:'Mom',heads:4.8,H:315,head:{shape:'round',w:0.85,df:0.95},body:{sh:30,ch:29,wa:22,hp:30,chD:0.6,beD:0.45,buD:0.65},legF:0.5,neck:{len:0.14,w:0.15},
  arm:{len:1.1,w:[8.5,8,7.5,7,6.5],spread:8},leg:{w:[11,10,9,9,8],gap:0.45,spread:5},hand:{fingers:4,size:0.36},
  top:{col:'#f7f4ee',sleeve:1,hem:0.42,neck:'v'},bottom:{type:'pants',col:'#7d9ad6',len:0.8},socks:null,shoe:{L:0.42,w:0.08,h:9,sole:3,col:'#8a5a8f',soleCol:'#6a3f70'},
  hair:{col:'#2c2230',vol:1.1,lift:0.02,bot:[0.25,0.6,0.75],curtain:{len:0.25},tufts:[{a:180,e:80,l:0.08,w:0.2}]},beard:null,
  face:{eye:'big',eA:18,eY:0.5,er:0.12,brow:{w:0.9,y:1.4,t:0.15},nose:{type:'button',y:0.66,h:0.08,len:0.08,r:0.05},mouth:{y:0.8,w:14,curve:0.03},earY:0.55}};
C.tess={...C.nico,name:'Tess',heads:3,H:220,body:{sh:24,ch:23,wa:22,hp:23,chD:0.55,beD:0.5,buD:0.55},legF:0.34,arm:{len:1.1,w:[8,7.5,7,7,6.5],spread:9},leg:{w:[9,9,8.5,8.5,8],gap:0.5,spread:3},hand:{fingers:4,size:0.25},
  top:{col:'#2d6f8e',sleeve:0.9,hem:0.85,neck:'crew'},bottom:{type:'shorts',col:'#2a2a33',len:0.4},socks:'#2a2a33',shoe:{L:0.42,w:0.1,h:16,sole:5,col:'#26232b',soleCol:'#55505c',top:1.7},
  hair:{col:'#4a2a20',vol:1.08,bot:[0.3,0.62,0.85],curtain:{len:0.1}},hat:{col:'#d8463b',vol:1.16,lift:0.04,bot:[0.3,0.36,0.48],band:0.28,bandH:0.08,bandCol:'#b8352c'},beard:null,
  face:{eye:'big',eA:17,eY:0.52,er:0.14,brow:{w:0.9,y:1.4,t:0.15},nose:{type:'button',y:0.67,h:0.08,len:0.08,r:0.05},mouth:{y:0.82,w:18,curve:0.02,open:0.05},earY:0.55}};
// ---------- GROUP 5: stylised teen / adult (Anatomy mode, cel shade)
const CEL={ow:2,ink:'#241a24',shade:'cel',shadow:'rgba(70,20,60,.26)',rim:'#cfefff'};
C.theo={name:'Theo',grp:5,mode:'anat',H:330,heads:6.6,skin:'#e5a683',
  head:{shape:'egg',w:0.76,df:0.98,chin:0.4},neck:{len:0.3,w:0.27},
  body:{sh:52,ch:45,wa:35,hp:37,chD:0.62,beD:0.52,buD:0.62},legF:0.49,
  arm:{len:1.12,w:[17,14.5,11.5,11,8.5],spread:8,elbow:16},leg:{w:[23,19,13,15.5,9],gap:0.5,spread:7,knee:3},
  hand:{fingers:5,size:0.6},shoe:{L:0.78,w:0.15,h:15,sole:5,col:'#f6f4f0',soleCol:'#d8d3ca',top:1.9,cap:1},
  top:{col:'#b8302e',sleeve:0.6,cuff:'#a32826',hem:0.8,neck:'henley'},bottom:{type:'shorts',col:'#242226',len:0.44,pocket:1,fly:1},socks:'#f4f2ee',
  hair:{col:'#3a2218',vol:1.16,lift:0.07,backZ:0.02,bot:[0.17,0.5,0.8],jag:4,jagN:6,tufts:[{a:-25,e:35,l:0.1,w:0.45,b:0.07,cv:0.05},{a:15,e:40,l:0.09,w:0.4,b:0.05},{a:-80,e:10,l:0.02,w:0.3,b:0.16},{a:80,e:10,l:0.02,w:0.3,b:0.16},{a:140,e:0,l:0.03,w:0.4,b:0.14},{a:-140,e:0,l:0.03,w:0.4,b:0.14},{a:180,e:-10,l:0.03,w:0.45,b:0.14},{a:40,e:65,l:0.1,w:0.4,cv:0.03},{a:-45,e:62,l:0.09,w:0.38}]},
  face:{eye:'almond',iris:'#2f9a5a',eA:21,eY:0.52,er:0.075,brow:{w:1.1,y:1.6,t:0.22,tilt:-0.6},nose:{type:'line',y:0.66,h:0.14,len:0.1},mouth:{y:0.81,w:14,curve:0.018},earY:0.55},
  style:CEL};
C.lena={...C.theo,name:'Lena',heads:6.4,H:315,skin:'#d99a74',head:{shape:'egg',w:0.78,df:0.98,chin:0.3},neck:{len:0.32,w:0.22},
  body:{sh:40,ch:38,wa:26,hp:38,chD:0.66,beD:0.48,buD:0.7},legF:0.52,arm:{len:1.1,w:[12,10.5,9,8.5,7],spread:10},leg:{w:[19,16,10,13,7.5],gap:0.42,spread:3},hand:{fingers:5,size:0.52},
  top:{col:'#c93a3a',sleeve:0.22,hem:1,neck:'v'},bottom:{type:'skirt',col:'#c93a3a',len:0.32,flare:0.35},socks:null,shoe:{L:0.62,w:0.1,h:8,sole:3,col:'#f2efe9',soleCol:'#d8d3ca',type:'heel'},
  hair:{col:'#5a2e1c',vol:1.2,lift:0.07,bot:[0.2,0.6,0.85],shine:1,curtain:{len:1.1},tufts:[{a:-15,e:20,l:0.12,w:0.45,b:0.22,cv:0.08},{a:20,e:20,l:0.12,w:0.45,b:0.22}]},
  face:{eye:'almond',iris:'#2aa39a',eA:21,eY:0.52,er:0.085,brow:{w:1,y:1.7,t:0.14},nose:{type:'line',y:0.66,h:0.12,len:0.08},mouth:{y:0.8,w:12,curve:0.015},earY:0.55}};
C.marco={...C.theo,name:'Marco',heads:7,H:345,skin:'#b9774f',head:{shape:'box',w:0.8,n:2.4,df:0.98,chin:0.4},neck:{len:0.25,w:0.4},
  body:{sh:68,ch:60,wa:42,hp:42,chD:0.72,beD:0.5,buD:0.6},legF:0.47,arm:{len:1.08,w:[24,20,16,15,11],spread:14},leg:{w:[27,22,16,19,11],gap:0.5,spread:6},hand:{fingers:5,size:0.62},
  top:{col:'#e9e6df',sleeve:0.0,hem:0.78,neck:'scoop'},bottom:{type:'pants',col:'#5d6b45',len:0.95,pocket:1},socks:null,shoe:{L:0.62,w:0.14,h:16,sole:5,col:'#5a3a24',soleCol:'#3a2416',top:1.6},
  hair:{col:'#16110f',vol:1.04,bot:[0.18,0.4,0.65]},beard:{col:'#16110f',vol:1.03,top:[0.72,0.5,1.5],bot:[1.2,1,1.5]},
  face:{eye:'almond',iris:'#5a3a22',eA:20,eY:0.5,er:0.065,brow:{w:1.2,y:1.4,t:0.3,tilt:-1},nose:{type:'line',y:0.66,h:0.14,len:0.11},mouth:{y:0.8,w:14,curve:-0.005},earY:0.53}};
C.ray={...C.theo,name:'Ray',heads:6.2,H:320,skin:'#efc19f',head:{shape:'pear',w:0.74,df:0.98},neck:{len:0.2,w:0.3},
  body:{sh:44,ch:44,wa:46,hp:42,chD:0.62,beD:0.85,buD:0.55},legF:0.44,arm:{len:1.1,w:[15,13,11,10,8.5],spread:12},leg:{w:[21,18,13,14,10],gap:0.5,spread:5},hand:{fingers:5,size:0.6},
  top:{col:'#7a8f6a',sleeve:1,cuff:'#6a7f5a',hem:0.82,neck:'v'},bottom:{type:'pants',col:'#7a6a5a',len:0.98,belt:1},socks:null,shoe:{L:0.62,w:0.13,h:11,sole:4,col:'#3a2a24',soleCol:'#2a1e1a'},
  hair:{col:'#cfcac2',vol:1.05,bot:[0.35,0.5,0.7],top:[1.5,0.25,0.3]},beard:null,
  face:{eye:'almond',iris:'#4a6aa0',eA:20,eY:0.48,er:0.065,brow:{w:1.2,y:1.4,t:0.25,col:'#cfcac2'},nose:{type:'line',y:0.66,h:0.16,len:0.14},mouth:{y:0.81,w:13,curve:-0.01},earY:0.53}};
if(typeof module!=='undefined')module.exports=C;

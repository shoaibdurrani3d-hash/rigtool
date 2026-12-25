// scenes: how it is fed (src), pushed (force), and painted (look)
const PAL=`vec3 hx(int c){ return vec3(float(c>>16&255),float(c>>8&255),float(c&255))/255.; }`;
export const SC={
 trail:{blur:3.4,U:{buo:.05,conf:5,turb:.75,tscale:4.2,cool:1.35,fade:.42,drag:.0,cut:.03},frames:60,pre:54,
  force:`{ float X=asp*.88-q.x; float want=-1.75+.95*smoothstep(.05,1.2,X); V.x=mix(V.x,want,1.-exp(-dt*3.2)); V.y*=exp(-dt*1.6); vec2 s=vec2(asp*.88,.5); float r=length(q-s); V.y+=dt*5.*(n3(vec2(q.x*5.+T*5.,2.),T*2.)-.5)*exp(-r*r/.05); }`,
  src:`{ vec2 s=vec2(asp*.88,.5+.008*sin(T*11.)); vec2 e=q-s; float k=clamp(-e.x/.16,0.,1.); float w=mix(.012,.062,pow(k,.8))*(.8+.5*n3(vec2(q.x*16.+T*24.,3.),T*3.)); float in_=step(e.x,.0)*step(-.16,e.x); S.r=in_*smoothstep(w,w*.75,abs(e.y)); S.g=in_*1.35*smoothstep(w*.62,0.,abs(e.y)); S.r=max(S.r,smoothstep(.016,.01,length(e))); S.g=max(S.g,1.4*smoothstep(.016,.004,length(e))); }`,
  look:`vec4 D=texture(d,uv); float body=D.r,heat=D.g; float x=uv.x; float th=.2; float a=smoothstep(th,th+.05,body); float soft=smoothstep(.02,.3,textureLod(d,uv,3.).r); float tail=smoothstep(.05,.5,x); a=mix(soft*.75,a,smoothstep(.12,.5,x))*smoothstep(.0,.34,x+.25*body);
   vec3 c=hx(0x33203f); c=mix(c,hx(0x5b2350),smoothstep(.05,.10,heat)); c=mix(c,hx(0xb3203f),smoothstep(.13,.17,heat)); c=mix(c,hx(0xf0402a),smoothstep(.24,.29,heat)); c=mix(c,hx(0xff8a1e),smoothstep(.42,.5,heat)); c=mix(c,hx(0xffe25a),smoothstep(.66,.8,heat)); c=mix(c,hx(0xfff9d8),smoothstep(.95,1.1,heat)); L=c; A=a; GL=hx(0xff6a20)*smoothstep(.35,1.,heat);`, bg:0x3a393c},
 wreck:{U:{buo:2.1,conf:5,turb:.9,tscale:4.5,cool:1.0,fade:.12,drag:.35,cut:.10},blur:3.4,frames:72,pre:60,ground:.13,
  force:`V.x+=dt*.10*smoothstep(.2,.9,uv.y);`,
  src:`{ float X=q.x-asp*.5; float n=n3(vec2(q.x*9.,1.),T*2.2),n2=n3(vec2(q.x*20.,4.),T*4.); float ed=smoothstep(.27,.12,abs(X)); float hgt=(.02+.11*pow(n*.65+n2*.35,1.5))*ed; float m=smoothstep(hgt,hgt-.02,uv.y-.13)*step(.125,uv.y)*step(.002,hgt)*step(abs(X),.26); S.r=m; S.g=m*(.95+.5*n); }`,
  look:`vec4 D=texture(d,uv); float a=smoothstep(.13,.17,D.r); float heat=D.g; vec4 M=textureLod(d,uv,4.); float up=smoothstep(.15,.95,uv.y);
   float rel=textureLod(d,uv+vec2(-.012/asp,.018),3.).r-textureLod(d,uv+vec2(.012/asp,-.018),3.).r;      // light from below: under sides glow red
   vec3 c=mix(hx(0x6b3b5c),hx(0x553350),smoothstep(-.02,.05,rel)); c=mix(c,hx(0x8c4766),smoothstep(.06,.10,-rel)*.8*(1.-up)); c=mix(c,hx(0xe0475a),smoothstep(.045,.06,heat)*(1.-.5*up)); c=mix(c,hx(0xf04f2a),smoothstep(.13,.16,heat)); c=mix(c,hx(0xff8a1c),smoothstep(.27,.32,heat)); c=mix(c,hx(0xffc832),smoothstep(.47,.55,heat)); c=mix(c,hx(0xfff3a0),smoothstep(.8,.95,heat)); L=c; A=a*(1.-.35*smoothstep(.75,1.,uv.y)); GL=hx(0xff5a20)*smoothstep(.2,.9,heat);`, bg:0xa8586a,
  back:`B=mix(hx(0x7e2233),hx(0xc98a86),smoothstep(.1,.95,uv.y)); B=mix(B,hx(0x5e1524),smoothstep(.135,.13,uv.y)); float X=(uv.x-.5)*asp; B+=hx(0xff4a18)*.55*exp(-X*X*9.)*exp(-abs(uv.y-.12)*11.);`},
 poof:{blur:2.6,U:{buo:.0,conf:9,turb:.35,tscale:6,cool:2.,fade:.35,drag:2.6,cut:.0},frames:40,pre:0,
  head:`float LB(vec2 e,out float k){ float d=0.; k=0.; for(int i=0;i<11;i++){ float f=float(i),a=f*2.399+.4,R=.035+.06*h1(vec2(f,3.)); vec2 c=vec2(cos(a),sin(a))*R*(i==0?0.:1.); float r=.022+.022*h1(vec2(f,7.)); d=max(d,smoothstep(r,r*.8,length(e-c))); k+=exp(-dot(e-c,e-c)/(r*r*.5)); } return d; }`,
  force:`{ vec2 e=q-vec2(asp*.5,.42); float r=length(e); V+=dt*exp(-T*16.)*70.*normalize(e+1e-4)*exp(-r*r/.02); }`,
  div:`{ vec2 e=q-vec2(asp*.5,.42); float k; LB(e/(1.+T*9.*exp(-T*2.)),k); S=26.*k*exp(-T*11.); }`,
  src:`{ vec2 e=q-vec2(asp*.5,.42); float k; S.r=LB(e,k)*step(T,.05); }`,
  look:`float th=.22+.5*smoothstep(.45,1.5,T); vec4 D=texture(d,uv); float a=smoothstep(th,th+.04,D.r); float h=textureLod(d,uv+vec2(-.02/asp,.03),4.).r-textureLod(d,uv+vec2(.02/asp,-.03),4.).r; float s=smoothstep(.02,.05,h+.35*(textureLod(d,uv+vec2(-.008/asp,.012),2.5).r-textureLod(d,uv+vec2(.008/asp,-.012),2.5).r)); L=mix(vec3(1.),hx(0xc9cad2),s); A=a; GL=vec3(0.);`, bg:0x6a6a6d},
};
export const PAINT=(s)=>`uniform sampler2D d; ${PAL} void main(){ vec3 L=vec3(0.),GL=vec3(0.),B=hx(${s.bg}); float A=0.; ${s.back||""} ${s.look} o=vec4(mix(B,L,A),1.); }`;
export const GLOW=(s)=>`uniform sampler2D d; ${PAL} void main(){ vec3 L=vec3(0.),GL=vec3(0.); float A=0.; ${s.look} o=vec4(GL*A,1.); }`;

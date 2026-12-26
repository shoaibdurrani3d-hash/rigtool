// 3D smoke / fire simulation -> flipbook with light from six sides, thickness, heat and motion. usage: vol <kind> <seed> <out>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <string>
#include <algorithm>
#include <omp.h>
using namespace std; typedef vector<float> F;
int NX=148,NY=148,NZ=120; inline int I(int x,int y,int z){ return x+NX*(y+NY*z); }
static inline float cl(float v,float a,float b){ return v<a?a:v>b?b:v; }
static inline float hs(int x,int y,int z,int s){ unsigned h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u; h=(h^(h>>13))*1274126177u; h^=h>>16; return (h&0xffffff)/16777215.f; }
float vn(float x,float y,float z,int s){ int a=floorf(x),b=floorf(y),c=floorf(z); float u=x-a,v=y-b,w=z-c; u=u*u*u*(u*(u*6-15)+10);v=v*v*v*(v*(v*6-15)+10);w=w*w*w*(w*(w*6-15)+10); auto L=[](float p,float q,float t){return p+(q-p)*t;}; return L(L(L(hs(a,b,c,s),hs(a+1,b,c,s),u),L(hs(a,b+1,c,s),hs(a+1,b+1,c,s),u),v),L(L(hs(a,b,c+1,s),hs(a+1,b,c+1,s),u),L(hs(a,b+1,c+1,s),hs(a+1,b+1,c+1,s),u),v),w); }
float fb(float x,float y,float z,int s,int o=4){ float a=.5,r=0,n=0; for(int i=0;i<o;i++){ r+=a*vn(x,y,z,s+i*17); n+=a; x=x*2.03f+5.1f;y=y*2.03f+1.7f;z=z*2.03f+9.2f;a*=.5f; } return r/n; }
float smp(const F&f,float x,float y,float z){ x=cl(x,0,NX-1.001f);y=cl(y,0,NY-1.001f);z=cl(z,0,NZ-1.001f); int a=x,b=y,c=z; float u=x-a,v=y-b,w=z-c; int k=I(a,b,c); const float*p=&f[k]; int X=1,Y=NX,Z=NX*NY; return ((p[0]*(1-u)+p[X]*u)*(1-v)+(p[Y]*(1-u)+p[Y+X]*u)*v)*(1-w)+((p[Z]*(1-u)+p[Z+X]*u)*(1-v)+(p[Z+Y]*(1-u)+p[Z+Y+X]*u)*v)*w; }
int main(int c,char**v){ string K=v[1]; int sd=atoi(v[2]); string out=v[3]; const int R=256,FR=64; bool flame=K=="flame"; if(flame){ NX=132;NY=184;NZ=104; } int N=NX*NY*NZ; F u(N),w(N),q(N),u0(N),w0(N),q0(N),d(N),T(N),d0(N),T0(N),p(N),dv(N),ox(N),oy(N),oz(N),A(N),B(N),src(N); float h=1.f/NY; float sx=.5f*NX*h,sz=.5f*NZ*h;
 float dt=1.f/48; int sub=1,warm=flame?70:0; float buo=K=="boom"?2.0f:K=="smoke"?2.0f:flame?7.f:.9f, conf=K=="boom"?3.4f:flame?3.4f:K=="wisp"?2.2f:2.8f, tur=K=="boom"?9.f:flame?9.f:K=="wisp"?5.f:5.5f, coolr=K=="boom"?.95f:flame?1.0f:4.f, drag=K=="boom"?2.6f:flame?.25f:.8f, dis=K=="boom"?.30f:flame?1.0f:K=="wisp"?.75f:.32f; float cy=K=="boom"?.42f:K=="smoke"?.26f:K=="wisp"?.24f:.05f;
 vector<unsigned char> img; vector<float> all; all.resize((size_t)FR*R*R*11); int SX=NX,SY=NX,SZ=NX*NY; 
 // start
 auto blob=[&](float t){ 
#pragma omp parallel for
  for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); float X=x*h-sx,Y=y*h-cy,Z=z*h-sz; float r=sqrtf(X*X+Y*Y+Z*Z)+1e-5f; 
   if(K=="boom"){ float n=fb(X/r*3.0f+3+sd,Y/r*3.0f+7,Z/r*3.0f+11,sd,5),n2=fb(x*h*24,y*h*24,z*h*24,sd+5,3); float R0=.066f+.085f*(n-.42f); float m=cl((R0-r)/.02f+.5f,0,1); if(t<=0){ d[k]=m*(.25f+1.7f*n2); T[k]=m*(.55f+1.1f*n2); } float g=expf(-r*r/.012f)*(.15f+3.4f*powf(n,2.4f))*expf(-t*26); u[k]+=X/r*g*1.5f; w[k]+=Y/r*g*1.5f; q[k]+=Z/r*g*1.5f; src[k]=m*(.4f+1.2f*n2)*expf(-t*22)*17.f; }
   else if(K=="smoke"){ if(t<.5f){ float n=fb(x*h*13,y*h*13-t*3,z*h*13,sd,4); float R0=.082f*(1-.6f*t)+.12f*(n-.5f); float m=cl((R0-r)/.03f+.5f,0,1); d[k]=max(d[k],m*(.5f+n)*(1-t)); T[k]=max(T[k],m*(.7f+.5f*n)*(1-t)); src[k]=m*(t<.2f?5.f:1.f); } }
   else if(K=="wisp"){ if(t<.7f){ float n=0; for(int i=0;i<4;i++){ float a=i*1.7f+sd,px=.10f*sinf(a*2+t*4),pz=.08f*cosf(a*3+t*3),py=.05f*sinf(a+t*5); float e=(X-px)*(X-px)+(Y-py)*(Y-py)+(Z-pz)*(Z-pz); n=max(n,expf(-e/.0011f)); } d[k]=max(d[k],n*(1-t)*.9f); T[k]=max(T[k],n*.9f); } }
   else { float ax=X+.014f*sinf(t*5.1f+sd)+.008f*sinf(t*11.f),az=Z+.014f*cosf(t*4.3f+sd*2); float rr=sqrtf(ax*ax+az*az); float n=fb(x*h*23,t*4.6f,z*h*23,sd,3); float m=cl((.080f+.10f*(n-.5f)-rr)/.03f+.5f,0,1)*cl((.022f-fabsf(Y+.020f))/.010f,0,1)*cl((n-.47f)*9,0,1); d[k]=max(d[k],m*.8f); T[k]=max(T[k],m*(.62f+.9f*n)*(1.20f-rr*4.f)); w[k]=max(w[k],m*.5f); } } };
 int f=0; for(int st=0;f<FR;st++){ float t=st*dt; fill(src.begin(),src.end(),0.f); if(t<(K=="boom"?.25f:.8f)||flame) blob(t);
  // swirl
#pragma omp parallel for
  for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); ox[k]=(q[k+SY]-q[k-SY]-w[k+SZ]+w[k-SZ])*.5f/h; oy[k]=(u[k+SZ]-u[k-SZ]-q[k+1]+q[k-1])*.5f/h; oz[k]=(w[k+1]-w[k-1]-u[k+SY]+u[k-SY])*.5f/h; A[k]=sqrtf(ox[k]*ox[k]+oy[k]*oy[k]+oz[k]*oz[k]); }
#pragma omp parallel for
  for(int z=2;z<NZ-2;z++) for(int y=2;y<NY-2;y++) for(int x=2;x<NX-2;x++){ int k=I(x,y,z); float gx=A[k+1]-A[k-1],gy=A[k+SY]-A[k-SY],gz=A[k+SZ]-A[k-SZ],l=sqrtf(gx*gx+gy*gy+gz*gz)+1e-4f; gx/=l;gy/=l;gz/=l; float e=conf*h*60*dt; u[k]+=e*h*(gy*oz[k]-gz*oy[k]); w[k]+=e*h*(gz*ox[k]-gx*oz[k]); q[k]+=e*h*(gx*oy[k]-gy*ox[k]); w[k]+=dt*(buo*T[k]-.10f*d[k]); 
   float D=min(1.f,d[k]*2+T[k]); if(D>.02f){ float X=x*h,Y=y*h,Z=z*h; for(int o=0;o<2;o++){ float s=o?19.f:8.5f,a=tur*dt*D*(o?.55f:1.f); float P=t*2.2f*(o+1); u[k]+=a*(vn(X*s,Y*s-P,Z*s+P,sd+31+o)-.5f); w[k]+=a*.8f*(vn(X*s+P,Y*s,Z*s,sd+41+o)-.5f); q[k]+=a*(vn(X*s,Y*s+P,Z*s-P,sd+51+o)-.5f); } } }
  // incompressible
#pragma omp parallel for
  for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); dv[k]=((u[k+1]-u[k-1]+w[k+SY]-w[k-SY]+q[k+SZ]-q[k-SZ])*.5f-src[k]*h); }
  for(int it=0;it<44;it++) for(int rb=0;rb<2;rb++){
#pragma omp parallel for
   for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1+((y+z+rb)&1);x<NX-1;x+=2){ int k=I(x,y,z); float below=y>1?p[k-SY]:p[k]; p[k]+=1.72f*((p[k-1]+p[k+1]+below+p[k+SY]+p[k-SZ]+p[k+SZ]-dv[k])/6-p[k]); } }
#pragma omp parallel for
  for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); u[k]-=(p[k+1]-p[k-1])*.5f; w[k]-=(p[k+SY]-p[k-SY])*.5f; q[k]-=(p[k+SZ]-p[k-SZ])*.5f; }
  if(false){ for(F*f3:{&u,&w,&q}){ F&g3=*f3; A=g3;
#pragma omp parallel for
   for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); g3[k]=A[k]*.82f+.03f*(A[k-1]+A[k+1]+A[k-SY]+A[k+SY]+A[k-SZ]+A[k+SZ]); } } }
  u0=u;w0=w;q0=q;d0=d;T0=T; float g=dt/h,df=expf(-drag*dt);
  // carried along; the fine fields with an error-corrected step so detail stays crisp
#pragma omp parallel for
  for(int z=0;z<NZ;z++) for(int y=0;y<NY;y++) for(int x=0;x<NX;x++){ int k=I(x,y,z); float hx=x-.5f*g*u0[k],hy=y-.5f*g*w0[k],hz=z-.5f*g*q0[k]; float X=x-g*smp(u0,hx,hy,hz),Y=y-g*smp(w0,hx,hy,hz),Z=z-g*smp(q0,hx,hy,hz); u[k]=smp(u0,X,Y,Z)*df; w[k]=smp(w0,X,Y,Z)*df; q[k]=smp(q0,X,Y,Z)*df; A[k]=smp(d0,X,Y,Z); B[k]=smp(T0,X,Y,Z); }
#pragma omp parallel for
  for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); float X=x+g*u0[k],Y=y+g*w0[k],Z=z+g*q0[k]; float a=A[k]+.5f*(d0[k]-smp(A,X,Y,Z)),b=B[k]+.5f*(T0[k]-smp(B,X,Y,Z)); float bx=cl(x-g*u0[k],0,NX-1.01f),by=cl(y-g*w0[k],0,NY-1.01f),bz=cl(z-g*q0[k],0,NZ-1.01f); int m=I(min((int)bx,NX-2),min((int)by,NY-2),min((int)bz,NZ-2)); float lo=1e9,hi=-1e9,lo2=1e9,hi2=-1e9; for(int i=0;i<8;i++){ int j=m+(i&1)+((i>>1)&1)*SY+((i>>2)&1)*SZ; lo=min(lo,d0[j]);hi=max(hi,d0[j]);lo2=min(lo2,T0[j]);hi2=max(hi2,T0[j]); } a=cl(a,lo,hi);b=cl(b,lo2,hi2); float wx=(x-NX*.5f)*h,wz=(z-NZ*.5f)*h; float edge=flame?1.f+max(0.f,sqrtf(wx*wx+wz*wz)-.15f)*60:1+2.2f*(1-min(1.f,a*2.2f)); d[k]=a*expf(-dis*dt*(K=="boom"||K=="smoke"?.4f+edge*.6f:1)); T[k]=max(0.f,b*expf(-coolr*edge*dt*(.4f+b*.8f))-(flame?.45f:.012f)*dt); }
  for(int z=0;z<NZ;z++) for(int y=0;y<NY;y++) for(int x=0;x<NX;x++) { int e=min(min(min(x,NX-1-x),min(z,NZ-1-z)),NY-1-y); if(e<9){ int k=I(x,y,z); float m=e<2?0.f:1-.16f*(9-e)/9.f; d[k]*=m;T[k]*=m; if(y>=NY-3||e<2){ u[k]*=.5f; w[k]*=.7f; q[k]*=.5f; } } }
  if(st<warm) continue; int every=K=="boom"?(f<14?1:f<34?2:3):K=="smoke"?2:K=="wisp"?2:1; static int cnt=0; if(++cnt<every) continue; cnt=0;
  // ---- picture: light from 6 sides (how much smoke lies between), seen from the front
  F Tk; if(flame){ Tk=T; for(int it=0;it<2;it++){ A=T;
#pragma omp parallel for
   for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++){ int k=I(x,y,z); T[k]=A[k]*.34f+.11f*(A[k-1]+A[k+1]+A[k-SY]+A[k+SY]+A[k-SZ]+A[k+SZ]); } } }
  float sig=(K=="wisp"?26.f:K=="boom"?44.f:flame?18.f:36.f)*h; vector<F> L(6,F(N)); 
  auto tr=[&](float a){ return .72f*expf(-a)+.28f*expf(-a*.22f); };      // direct light + a share that has bounced about inside
#pragma omp parallel for
  for(int z=0;z<NZ;z++) for(int y=0;y<NY;y++){ float a=0; for(int x=0;x<NX;x++){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[1][k]=tr(a); a+=d[k]*sig*.5f; } a=0; for(int x=NX-1;x>=0;x--){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[0][k]=tr(a); a+=d[k]*sig*.5f; } }
#pragma omp parallel for
  for(int z=0;z<NZ;z++) for(int x=0;x<NX;x++){ float a=0; for(int y=0;y<NY;y++){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[3][k]=tr(a); a+=d[k]*sig*.5f; } a=0; for(int y=NY-1;y>=0;y--){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[2][k]=tr(a); a+=d[k]*sig*.5f; } }
#pragma omp parallel for
  for(int y=0;y<NY;y++) for(int x=0;x<NX;x++){ float a=0; for(int z=0;z<NZ;z++){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[5][k]=tr(a); a+=d[k]*sig*.5f; } a=0; for(int z=NZ-1;z>=0;z--){ int k=I(x,y,z); a+=d[k]*sig*.5f; L[4][k]=tr(a); a+=d[k]*sig*.5f; } }
  float ex=K=="boom"?.84f:K=="smoke"?.74f:K=="wisp"?.60f:.62f,mid=K=="boom"?.44f:K=="smoke"?.42f:.35f; float wd=NY*ex,ht=flame?NY*.94f:NY*ex; float oxx=NX*.5f-wd*.5f,oyy=flame?0:NY*mid-ht*.5f; 
#pragma omp parallel for schedule(dynamic,8)
  for(int j=0;j<R;j++) for(int i=0;i<R;i++){ float X=oxx+(i+.5f)/R*wd,Y=oyy+(1-(j+.5f)/R)*ht; float*o=&all[((size_t)f*R*R+j*R+i)*11]; for(int m=0;m<11;m++) o[m]=0; if(X<1||X>NX-2||Y<1||Y>NY-2) continue; float Tr=1,mvx=0,mvy=0,E=0; float jt=hs(i,j,f,3); for(float z=NZ-2-jt*.7f;z>1&&Tr>.004f;z-=.7f){ float dd=smp(d,X,Y,z),tt=smp(T,X,Y,z); if(dd<.004f&&tt<.01f) continue; 
     // fine grain the grid cannot hold: thin places break up a little more
     float gn=fb(X*h*34,Y*h*34-f*.05f,z*h*34,sd+77,2); dd*=cl(.45f+1.1f*gn+dd*.8f,0,1.4f); float a=1-expf(-dd*sig*.7f); float wg=Tr*a; for(int m=0;m<6;m++) o[m]+=wg*smp(L[m],X,Y,z); E+=Tr*(flame?(.085f*expf(-powf((tt-.42f)/.16f,2.f))+.022f*tt*tt):tt*tt*sig*.7f*1.7f*min(1.f,dd*1.6f+.15f)); mvx+=wg*smp(u,X,Y,z); mvy+=wg*smp(w,X,Y,z); Tr*=1-a; }
   float al=1-Tr; o[6]=al; o[7]=E; if(al>.003f){ for(int m=0;m<6;m++) o[m]/=al; o[8]=mvx/al; o[9]=mvy/al; } }
  if(flame) T=Tk;
  f++; if(f%16==0){ fprintf(stderr,"%s %d frame %d\n",K.c_str(),sd,f); } }
 FILE*fp=fopen(out.c_str(),"wb"); fwrite(all.data(),4,all.size(),fp); fclose(fp); }

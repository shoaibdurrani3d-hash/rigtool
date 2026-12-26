// Real 3D water, baked into 64 moments: particles carry the water, a grid keeps it incompressible (FLIP). Kinds:
//   crown = a heavy drop falls into a pool · plume = water thrown up from below the surface · burst = two bodies of water crash together (a sheet that
//   tears into threads and drops) · gush = a piece of a rolling stream.
// Out (per pixel, 9 floats): front normal x y, back normal x y, thickness, coverage, foam, light from above, light from the sun side
// g++ -O3 -march=native -ffast-math -fopenmp liq.cpp -o liq ; ./liq <kind> <seed> <out.raw> [N=128] [R=256]
#include <bits/stdc++.h>
#include <omp.h>
using namespace std; typedef float f32; typedef vector<float> F;
static float hs(int x,int y,int z,int s){ unsigned h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u; h=(h^(h>>13))*1274126177u; h^=h>>16; return (h&0xffffff)/16777215.f; }
static float vn(float x,float y,float z,int s){ int X=floorf(x),Y=floorf(y),Z=floorf(z); float a=x-X,b=y-Y,c=z-Z; a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c); auto h=[&](int i,int j,int k){return hs(X+i,Y+j,Z+k,s);}; auto l=[](float p,float q,float t){return p+(q-p)*t;}; return l(l(l(h(0,0,0),h(1,0,0),a),l(h(0,1,0),h(1,1,0),a),b),l(l(h(0,0,1),h(1,0,1),a),l(h(0,1,1),h(1,1,1),a),b),c); }
static float fb(float x,float y,float z,int s,int o){ float v=0,a=.5f; for(int i=0;i<o;i++){ v+=a*(vn(x,y,z,s+i*17)-.5f); x*=2.1f;y*=2.1f;z*=2.1f;a*=.5f;} return v; }
static float cl(float v,float a,float b){ return v<a?a:v>b?b:v; }
int NX,NY,NZ; inline int I(int x,int y,int z){ return x+NX*(y+NY*z); }
struct P{ float x,y,z,u,v,w,foam; };
int main(int c,char**v){ string K=v[1]; int sd=atoi(v[2]); string out=v[3]; int N=c>4?atoi(v[4]):128,R=c>5?atoi(v[5]):256; const int FR=64; srand(sd);
 bool pool=K=="crown"||K=="plume"; NX=N;NZ=pool?N:N*3/4;NY=pool?N:N; float S=N/128.f; int H0=pool?int((K=="plume"?26:20)*S):0;      // S = scale to 128 cells
 int M=NX*NY*NZ; F u(M),q(M),w(M),wu(M),wq(M),ww(M),u0,q0,w0; vector<char> ty(M); vector<P> p;
 auto rnd=[&]{ return rand()/(float)RAND_MAX; }; float g=pool?620*S:K=="gush"?0:140*S,tot=K=="crown"?.92f:K=="plume"?1.05f:K=="burst"?.60f:.50f;
 auto fillS=[&](auto in){ for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x=1;x<NX-1;x++) for(int k=0;k<8;k++){ float X=x+((k&1)+rnd())*.5f,Y=y+((k>>1&1)+rnd())*.5f,Z=z+((k>>2&1)+rnd())*.5f; P a={X,Y,Z,0,0,0,0}; if(in(a)) p.push_back(a); } };
 float CX=NX*.5f,CZ=NZ*.5f,CY=NY*.5f;
 if(K=="crown"){ float r=(sd%2?7.6f:6.9f)*S,vy=-(sd%2?600:660)*S,tilt=(sd%2?60:-110)*S; float by=H0+r+2.5f*S; fillS([&](P&a){ if(a.y<H0) return true; float dx=a.x-CX,dy=a.y-by,dz=a.z-CZ,n=1+.16f*fb(dx*.09f/S,dy*.09f/S,dz*.09f/S,sd,3); if(dx*dx+dy*dy*.8f+dz*dz<r*r*n*n){ a.v=vy; a.u=tilt; return true; } return false; }); }
 if(K=="plume") fillS([&](P&a){ return a.y<H0; });
 if(K=="burst"){ float r=(sd%2?7.6f:8.2f)*S,V=(sd%2?100:92)*S,ax=(sd%2?.30f:-.22f),ay=(sd%2?-.18f:.26f); for(int s=-1;s<=1;s+=2){ float tx=(sd%2?.42f:-.30f),ty=(sd%2?-.26f:.40f),tl=sqrtf(1+tx*tx+ty*ty),of=(r+1.5f*S)/tl; float cz=CZ+s*of,cx=CX+s*of*tx+s*r*.12f,cy=CY+s*of*ty; float rr=r*(s>0?1.f:.86f); fillS([&](P&a){ float dx=a.x-cx,dy=a.y-cy,dz=a.z-cz,an=atan2f(dy,dx),n=1+.7f*fb(dx*.14f/S+s*9,dy*.14f/S,dz*.14f/S,sd,3)+.26f*cosf(an*(sd%2?5:4)+sd*1.3f+s*.25f)+.20f*cosf(an*(sd%2?3:7)+sd*2.1f); if(dx*dx+dy*dy+dz*dz<rr*rr*n*n){ float ra=sqrtf(dx*dx+dy*dy)/rr,rk=V*.55f*ra*(.35f+max(0.f,cosf(an*(sd%2?5:4)+sd*1.3f+s*.25f))); float m=1+.9f*fb(dx*.13f/S,dy*.13f/S,s*5.f,sd+5,3); float vv=-s*V*m*(s>0?1.f:1.15f)/tl; a.w=vv; a.u=vv*tx+rk*cosf(an)+V*1.5f*fb(dx*.10f/S,dy*.10f/S,3+s,sd+9,3); a.v=vv*ty+rk*sinf(an)+V*1.5f*fb(dx*.10f/S,dy*.10f/S,7+s,sd+11,3); return true; } return false; }); } }
 if(K=="gush"){ float r=12.5f*S,L=30*S; fillS([&](P&a){ float dx=(a.x-CX)/L,dy=(a.y-CY)/r,dz=(a.z-CZ)/r,n=1+.9f*fb(a.x*.075f/S,a.y*.10f/S,a.z*.10f/S,sd,4); if(dx*dx+dy*dy+dz*dz<n*n){ float T=420*S; auto N3=[&](int e){ return T*fb(a.x*.075f/S,a.y*.095f/S,a.z*.095f/S,sd+e,3); }; a.u=(a.x-CX)*1.5f+N3(21); a.v=-(a.y-CY)*.4f+N3(31)*1.25f; a.w=-(a.z-CZ)*.4f+N3(41)*1.1f; return true; } return false; }); }
 fprintf(stderr,"%s %d: %zu particles\n",K.c_str(),sd,p.size());
 int T=omp_get_max_threads(); vector<F> tu(T,F(M)),tq(T,F(M)),tw(T,F(M)),au(T,F(M)),aq(T,F(M)),aw(T,F(M)); vector<int> id(M,-1),cel; F pr(M),b,x,r,d,Ad,di; vector<float> src(M); vector<int> cnt(M);
 auto smp=[&](const F&A,float X,float Y,float Z){ X=cl(X,0,NX-1.01f);Y=cl(Y,0,NY-1.01f);Z=cl(Z,0,NZ-1.01f); int i=X,j=Y,k=Z; float a=X-i,e=Y-j,f=Z-k; int o=I(i,j,k),sy=NX,sz=NX*NY; return ((A[o]*(1-a)+A[o+1]*a)*(1-e)+(A[o+sy]*(1-a)+A[o+sy+1]*a)*e)*(1-f)+((A[o+sz]*(1-a)+A[o+sz+1]*a)*(1-e)+(A[o+sz+sy]*(1-a)+A[o+sz+sy+1]*a)*e)*f; };
 // faces: u at (i, j+.5, k+.5), q (up) at (i+.5, j, k+.5), w at (i+.5, j+.5, k)
 auto velA=[&](F&U,F&Q,F&W,float X,float Y,float Z,float*o){ o[0]=smp(U,X,Y-.5f,Z-.5f); o[1]=smp(Q,X-.5f,Y,Z-.5f); o[2]=smp(W,X-.5f,Y-.5f,Z); };
 F all((size_t)FR*R*R*9); float time=0; double t0=omp_get_wtime();
 for(int f=0;f<FR;f++){ float target=tot*powf((f+1.f)/FR,pool?1.12f:1.25f);
  while(time<target-1e-6f){ float vm=1; 
{ float C=850*S;
#pragma omp parallel for
   for(size_t i=0;i<p.size();i++){ P&a=p[i]; a.u=cl(a.u,-C,C);a.v=cl(a.v,-C,C);a.w=cl(a.w,-C,C); } }
#pragma omp parallel for reduction(max:vm)
   for(size_t i=0;i<p.size();i++) vm=max(vm,max(fabsf(p[i].u),max(fabsf(p[i].v),fabsf(p[i].w)))); float dt=min(target-time,min(2.6f/vm,.006f)); time+=dt;
   // particles -> grid
#pragma omp parallel
   { int t=omp_get_thread_num(); F*G[6]={&tu[t],&tq[t],&tw[t],&au[t],&aq[t],&aw[t]}; for(F*a:G) fill(a->begin(),a->end(),0.f);
    auto sp=[&](F&A,F&W,float X,float Y,float Z,float val){ X=cl(X,0,NX-1.01f);Y=cl(Y,0,NY-1.01f);Z=cl(Z,0,NZ-1.01f); int i=X,j=Y,k=Z; float a=X-i,e=Y-j,f=Z-k; int o=I(i,j,k); for(int m=0;m<8;m++){ float we=(m&1?a:1-a)*(m&2?e:1-e)*(m&4?f:1-f); int O=o+(m&1)+(m&2?NX:0)+(m&4?NX*NY:0); A[O]+=we*val; W[O]+=we; } };
#pragma omp for schedule(static)
    for(size_t i=0;i<p.size();i++){ P&a=p[i]; sp(*G[0],*G[3],a.x,a.y-.5f,a.z-.5f,a.u); sp(*G[1],*G[4],a.x-.5f,a.y,a.z-.5f,a.v); sp(*G[2],*G[5],a.x-.5f,a.y-.5f,a.z,a.w); }
#pragma omp for schedule(static)
    for(int k=0;k<M;k++){ float s[6]={0}; for(int h=0;h<T;h++){ s[0]+=tu[h][k];s[1]+=tq[h][k];s[2]+=tw[h][k];s[3]+=au[h][k];s[4]+=aq[h][k];s[5]+=aw[h][k]; } u[k]=s[3]>1e-5f?s[0]/s[3]:0; q[k]=s[4]>1e-5f?s[1]/s[4]:0; w[k]=s[5]>1e-5f?s[2]/s[5]:0; wu[k]=s[3]; wq[k]=s[4]; ww[k]=s[5]; } }
   fill(cnt.begin(),cnt.end(),0); for(P&a:p) cnt[I(cl(a.x,0,NX-1),cl(a.y,0,NY-1),cl(a.z,0,NZ-1))]++;
   cel.clear(); for(int z=0;z<NZ;z++) for(int y=0;y<NY;y++) for(int x2=0;x2<NX;x2++){ int k=I(x2,y,z); bool wall=pool&&(y==0||(x2==0||z==0||x2==NX-1||z==NZ-1)); ty[k]=wall?2:cnt[k]?1:0; id[k]=-1; if(ty[k]==1&&x2>0&&y>0&&z>0&&x2<NX-1&&y<NY-1&&z<NZ-1){ id[k]=cel.size(); cel.push_back(k); } }
   u0=u;q0=q;w0=w;
#pragma omp parallel for
   for(int k=0;k<M;k++) q[k]-=g*dt;
   fill(src.begin(),src.end(),0.f);
   if(K=="plume"&&time<.052f){ for(int m=0;m<4;m++){ float t1=m*.011f,ox=(m?(hs(m,1,0,sd)-.5f)*17*S:0),oz=(m?(hs(m,2,0,sd)-.5f)*17*S:0),rr=(m?3.6f+2.0f*hs(m,3,0,sd):5.6f)*S,am=(m?430.f:590.f)*(sd%2?1.f:.9f); if(time<t1||time>t1+.040f) continue; for(int k:cel){ int x2=k%NX,y=k/NX%NY,z=k/(NX*NY); float dx=x2+.5f-CX-ox,dy=y+.5f-(H0-6*S),dz=z+.5f-CZ-oz,n=1+.8f*fb(dx*.16f/S,dy*.16f/S,dz*.16f/S,sd+m,3),e=sqrtf(dx*dx+dy*dy+dz*dz)/(rr*n); if(e<1){ src[k]+=am*(1-e*e); } } } }
   int SY=NX,SZ=NX*NY;
#pragma omp parallel for
   for(int z=0;z<NZ;z++) for(int y=0;y<NY;y++) for(int x2=0;x2<NX;x2++){ int k=I(x2,y,z); if(ty[k]==2||(x2&&ty[k-1]==2)) u[k]=0; if(ty[k]==2||(y&&ty[k-SY]==2)) q[k]=0; if(ty[k]==2||(z&&ty[k-SZ]==2)) w[k]=0; }
   // pressure: conjugate gradients on the wet cells, air = 0
   int n=cel.size(); b.assign(n,0);x.assign(n,0);r.assign(n,0);d.assign(n,0);Ad.assign(n,0);di.assign(n,0); int nb[6]={-1,1,-SY,SY,-SZ,SZ};
#pragma omp parallel for
   for(int i=0;i<n;i++){ int k=cel[i]; b[i]=-(u[k+1]-u[k]+q[k+SY]-q[k]+w[k+SZ]-w[k]-src[k]); int D=0; for(int e:nb) if(ty[k+e]!=2) D++; di[i]=max(D,1); 
     // more particles than fit: push apart a little (keeps the volume)
     if(cnt[k]>10) b[i]+=min(cnt[k]-10,12)*.35f/dt*.10f; x[i]=pr[k]/dt; }
   auto mul=[&](F&X,F&Y){
#pragma omp parallel for
     for(int i=0;i<n;i++){ int k=cel[i]; float s=di[i]*X[i]; for(int e:nb){ int j=id[k+e]; if(j>=0) s-=X[j]; } Y[i]=s; } };
   auto dot=[&](F&X,F&Y){ double s=0;
#pragma omp parallel for reduction(+:s)
     for(int i=0;i<n;i++) s+=(double)X[i]*Y[i]; return s; };
   mul(x,Ad); F z2(n); for(int i=0;i<n;i++){ r[i]=b[i]-Ad[i]; z2[i]=r[i]/di[i]; d[i]=z2[i]; } double rz=dot(r,z2),b2=max(dot(b,b),1e-9); 
   for(int it=0;it<(pool?90:60);it++){ mul(d,Ad); double al=rz/max(dot(d,Ad),1e-20);
#pragma omp parallel for
    for(int i=0;i<n;i++){ x[i]+=al*d[i]; r[i]-=al*Ad[i]; z2[i]=r[i]/di[i]; } double rr=dot(r,r); if(rr<b2*1e-6) break; double n2=dot(r,z2),be=n2/rz; rz=n2;
#pragma omp parallel for
    for(int i=0;i<n;i++) d[i]=z2[i]+be*d[i]; }
   fill(pr.begin(),pr.end(),0.f); for(int i=0;i<n;i++) pr[cel[i]]=x[i];
#pragma omp parallel for
   for(int z=1;z<NZ;z++) for(int y=1;y<NY;y++) for(int x2=1;x2<NX;x2++){ int k=I(x2,y,z); if(ty[k]!=2&&ty[k-1]!=2) u[k]-=pr[k]-pr[k-1]; if(ty[k]!=2&&ty[k-SY]!=2) q[k]-=pr[k]-pr[k-SY]; if(ty[k]!=2&&ty[k-SZ]!=2) w[k]-=pr[k]-pr[k-SZ]; }
   for(int i=0;i<n;i++) pr[cel[i]]*=dt;
   // the velocity just outside the water, so that the surface moves on smoothly
   for(int pass=0;pass<2;pass++) for(int a=0;a<3;a++){ F&A=a==0?u:a==1?q:w; F&W=a==0?wu:a==1?wq:ww; F B=A; F C=W;
#pragma omp parallel for
    for(int z=1;z<NZ-1;z++) for(int y=1;y<NY-1;y++) for(int x2=1;x2<NX-1;x2++){ int k=I(x2,y,z); if(C[k]>1e-5f) continue; float s=0; int m=0; for(int e:nb) if(C[k+e]>1e-5f){ s+=B[k+e]; m++; } if(m){ A[k]=s/m; W[k]=1e-4f; } } }
   F du=u,dq=q,dw=w;
#pragma omp parallel for
   for(int k=0;k<M;k++){ du[k]-=u0[k]; dq[k]-=q0[k]; dw[k]-=w0[k]; }
#pragma omp parallel for
   for(size_t i=0;i<p.size();i++){ P&a=p[i]; int ce=I(cl(a.x,0,NX-1),cl(a.y,0,NY-1),cl(a.z,0,NZ-1)); int nn=0; { int X=ce%NX,Y=ce/NX%NY,Z=ce/(NX*NY); if(X>0&&Y>0&&Z>0&&X<NX-1&&Y<NY-1&&Z<NZ-1) for(int e:nb) nn+=cnt[ce+e]>0; } 
     float gv[3],dv[3]; velA(u,q,w,a.x,a.y,a.z,gv); velA(du,dq,dw,a.x,a.y,a.z,dv); float fl=.97f; if(nn<=1){ a.v-=g*dt; float dr=expf(-1.0f*dt); a.u*=dr; a.w*=dr; a.v*=expf(-.5f*dt); gv[0]=a.u;gv[1]=a.v;gv[2]=a.w; } else { float ou=a.u,ov=a.v,ow=a.w; a.u=fl*(a.u+dv[0])+(1-fl)*gv[0]; a.v=fl*(a.v+dv[1])+(1-fl)*gv[1]; a.w=fl*(a.w+dv[2])+(1-fl)*gv[2]; float rel=fabsf(ou-gv[0])+fabsf(ov-gv[1])+fabsf(ow-gv[2]); a.foam+=dt*cl((rel/S-70)/140,0,1)*7*(nn<6?1.f:.25f); }
     a.foam+=dt*(nn<=2?2.6f:0); a.foam*=expf(-dt*.8f); a.foam=min(a.foam,1.f);
     if(nn>1){ float m[3]; velA(u,q,w,a.x+gv[0]*dt*.5f,a.y+gv[1]*dt*.5f,a.z+gv[2]*dt*.5f,m); a.x+=m[0]*dt;a.y+=m[1]*dt;a.z+=m[2]*dt; } else { a.x+=a.u*dt;a.y+=a.v*dt;a.z+=a.w*dt; }
     if(pool){ float ed=min(min(a.x,NX-a.x),min(a.z,NZ-a.z)); if(ed<9*S&&a.y<H0+3*S){ float k=expf(-dt*(9*S-ed)*3/S); a.u*=k;a.v*=k;a.w*=k; } if(a.y>H0+2&&ed<1.5f) a.y=-1e3; a.x=cl(a.x,1.02f,NX-1.02f);a.z=cl(a.z,1.02f,NZ-1.02f);if(a.y>-1e2) a.y=cl(a.y,1.02f,NY+60.f); } }
   if(pool) p.erase(remove_if(p.begin(),p.end(),[&](P&a){ return a.y<-1e2; }),p.end());
   if(!pool) p.erase(remove_if(p.begin(),p.end(),[&](P&a){ return a.x<1.1f||a.y<1.1f||a.z<1.1f||a.x>NX-1.1f||a.y>NY-1.1f||a.z>NZ-1.1f; }),p.end());
  }
  // ---- the surface: a fine grid of distances to the smoothed particles (Zhu / Bridson)
  const int Q=2; int gx=NX*Q,gy=NY*Q,gz=NZ*Q; size_t GM=(size_t)gx*gy*gz; static F ph,fo; static vector<array<float,5>> ac; ph.assign(GM,9.f); fo.assign(GM,0.f); ac.assign(GM,{0,0,0,0,0}); float cut=pool?H0-1.5f:-1; float rad=1.75f; int rc=ceilf(rad*Q);
  vector<vector<int>> bin(gz); for(size_t i=0;i<p.size();i++) if(p[i].y>cut) bin[(int)cl(p[i].z*Q,0,gz-1)].push_back(i);
  int bl=rc*2+2; for(int col=0;col<2;col++)      // slabs that do not touch each other at the same time
#pragma omp parallel for schedule(dynamic,1)
   for(int B=0;B<gz/bl+1;B++) if((B&1)==col) for(int z=B*bl;z<min(gz,(B+1)*bl);z++) for(int i:bin[z]){ P&a=p[i]; int X=a.x*Q,Y=a.y*Q,Z=a.z*Q; for(int k=max(0,Z-rc);k<=min(gz-1,Z+rc);k++) for(int j=max(0,Y-rc);j<=min(gy-1,Y+rc);j++) for(int h=max(0,X-rc);h<=min(gx-1,X+rc);h++){ float dx=(h+.5f)/Q-a.x,dy=(j+.5f)/Q-a.y,dz=(k+.5f)/Q-a.z,s=(dx*dx+dy*dy+dz*dz)/(rad*rad); if(s<1){ float W=(1-s)*(1-s)*(1-s); auto&A=ac[h+(size_t)gx*(j+(size_t)gy*k)]; A[0]+=W;A[1]+=W*dx;A[2]+=W*dy;A[3]+=W*dz;A[4]+=W*a.foam; } } }
#pragma omp parallel for
  for(size_t k=0;k<GM;k++){ auto&A=ac[k]; if(A[0]>1e-4f){ float x=A[1]/A[0],y=A[2]/A[0],z=A[3]/A[0]; ph[k]=sqrtf(x*x+y*y+z*z)-.64f*cl(.22f+A[0]*.55f,.22f,1.f); fo[k]=A[4]/A[0]; } else ph[k]=1.6f; }
  for(int it=0;it<2;it++){ F B=ph;
#pragma omp parallel for
   for(int z=1;z<gz-1;z++) for(int y=1;y<gy-1;y++) for(int x2=1;x2<gx-1;x2++){ size_t k=x2+(size_t)gx*(y+(size_t)gy*z); ph[k]=B[k]*.4f+.1f*(B[k-1]+B[k+1]+B[k-gx]+B[k+gx]+B[k-(size_t)gx*gy]+B[k+(size_t)gx*gy]); } }
  auto Ph=[&](const F&A,float X,float Y,float Z){ X=cl(X*Q-.5f,0,gx-1.01f);Y=cl(Y*Q-.5f,0,gy-1.01f);Z=cl(Z*Q-.5f,0,gz-1.01f); int i=X,j=Y,k=Z; float a=X-i,e=Y-j,f=Z-k; size_t o=i+(size_t)gx*(j+(size_t)gy*k),sy=gx,sz=(size_t)gx*gy; return ((A[o]*(1-a)+A[o+1]*a)*(1-e)+(A[o+sy]*(1-a)+A[o+sy+1]*a)*e)*(1-f)+((A[o+sz]*(1-a)+A[o+sz+1]*a)*(1-e)+(A[o+sz+sy]*(1-a)+A[o+sz+sy+1]*a)*e)*f; };
  auto inside=[&](float X,float Y,float Z){ return cl(.5f-Ph(ph,X,Y,Z)*1.6f,0,1); };
  float pit=pool?.27f:0,cp=cosf(pit),sp=sinf(pit),wd=NX*(pool?.94f:.96f); float tcx=CX,tcy=pool?H0+wd*.44f:CY,tcz=CZ;      // seen a little from above
  const int SS=2; 
#pragma omp parallel for schedule(dynamic,4)
  for(int j=0;j<R;j++) for(int i=0;i<R;i++){ float A[9]={0}; float cov=0; for(int s=0;s<SS*SS;s++){ float a=((i+(s%SS+.5f)/SS)/R-.5f)*wd,e=(.5f-(j+(s/SS+.5f)/SS)/R)*wd; 
     // to the viewer = +z tilted up; right = x; up = (0, cp, -sp)
     float ox=tcx+a,oy=tcy+e*cp,oz=tcz-e*sp; float L=NZ*.5f/cp+20*S,st=.42f; float th=0; bool in=false; float n0[2]={0,0},n1[2]={0,0},fm=0,up=0,sn=0,wg=0; int hits=0; for(float t=L;t>-L;t-=st){ float X=ox,Y=oy+t*sp,Z=oz+t*cp; if(Z<1||Z>NZ-1||Y<1||Y>NY-1||X<1||X>NX-1) { in=false; continue; } if(pool&&(Y<H0+2.6f*S||Y<H0+2.2f*S+.30f*max(0.f,hypotf(X-CX,Z-CZ)-(K=="crown"?25.f:22.f)*S+7*S*fb(X*.09f/S,3,Z*.09f/S,sd,2)))){ in=false; continue; } float D=Ph(ph,X,Y,Z); bool now=D<0; 
       if(now) th+=st; if(now!=in){ float E=.6f; float gx2=Ph(ph,X+E,Y,Z)-Ph(ph,X-E,Y,Z),gy2=Ph(ph,X,Y+E,Z)-Ph(ph,X,Y-E,Z),gz2=Ph(ph,X,Y,Z+E)-Ph(ph,X,Y,Z-E),l=sqrtf(gx2*gx2+gy2*gy2+gz2*gz2)+1e-5f; float nx=gx2/l,ny=(gy2*cp-gz2*sp)/l; if(now&&hits==0){ n0[0]=nx;n0[1]=ny; } if(now&&hits>0&&hits<9){ n1[0]=nx;n1[1]=ny; } hits++; if(now){ float we=exp(-th*.35f); float o1=0,o2=0; for(int m=1;m<14;m++){ o1+=inside(X,Y+m*1.3f+.8f,Z); o2+=inside(X-m*.75f-.4f,Y+m*1.0f+.6f,Z+m*.35f+.3f); } up+=we*expf(-o1*.16f); sn+=we*expf(-o2*.16f); fm+=we*Ph(fo,X,Y,Z); wg+=we; } } in=now; if(th>40) break; }
      if(th>0){ cov+=1; A[0]+=n0[0];A[1]+=n0[1];A[2]+=hits>2?n1[0]:-n0[0]*.6f;A[3]+=hits>2?n1[1]:-n0[1]*.6f;A[4]+=th/S; A[6]+=wg?fm/wg:0;A[7]+=wg?up/wg:1;A[8]+=wg?sn/wg:1; } }
    float*o=&all[((size_t)f*R*R+j*R+i)*9]; if(cov>0) for(int m=0;m<9;m++) o[m]=A[m]/cov; o[5]=cov/(SS*SS); }
  if(f%16==15) fprintf(stderr,"%s %d frame %d  %.0fs  %zu\n",K.c_str(),sd,f+1,omp_get_wtime()-t0,p.size()); }
 FILE*fp=fopen(out.c_str(),"wb"); fwrite(all.data(),4,all.size(),fp); fclose(fp); }

// Cracks: tips run through a brittle plate, wander, kink, branch, and stop where they meet an older crack (T joints), so closed plates break off.
// kinds: impact (ground hit from above) · split (the earth opens along a line) · glass (fine star with rings) · dry (dried earth, plates everywhere)
// out, R x R x 4 bytes: distance to the crack, moment it arrives, how wide it opens there, tilt of the loose plate (128 = still)
// g++ -O3 -march=native -fopenmp crack.cpp -o crack ; ./crack <kind> <seed> <out.raw> [R=768]
#include <bits/stdc++.h>
using namespace std; typedef float f32;
static unsigned RS; static float rnd(){ RS=RS*1664525u+1013904223u; unsigned h=RS; h^=h>>15; h*=0x2c1b3c6d; h^=h>>12; return (h&0xffffff)/16777216.f; }
static float gau(){ return (rnd()+rnd()+rnd()+rnd()-2)*1.73f; }
static float hs(int x,int y,int s){ unsigned h=x*374761393u+y*668265263u+s*1274126177u; h=(h^(h>>13))*1274126177u; h^=h>>16; return (h&0xffffff)/16777215.f; }
static float vn(float x,float y,int s){ int X=floorf(x),Y=floorf(y); float a=x-X,b=y-Y; a=a*a*(3-2*a);b=b*b*(3-2*b); return (hs(X,Y,s)*(1-a)+hs(X+1,Y,s)*a)*(1-b)+(hs(X,Y+1,s)*(1-a)+hs(X+1,Y+1,s)*a)*b; }
static float fb(float x,float y,int s,int o){ float v=0,a=.5f; for(int i=0;i<o;i++){ v+=a*(vn(x,y,s+i*17)-.5f); x*=2.1f;y*=2.1f;a*=.5f; } return v; }
struct Pt{ float x,y,t,w; }; struct Tip{ float x,y,a,om,w,t,sp,left,len; int g,line,own; float bias,h,k; }; struct Seg{ float x0,y0,x1,y1,t0,t1,w0,w1; };
int main(int c,char**v){ string K=v[1]; int sd=atoi(v[2]); int R=c>4?atoi(v[4]):768; RS=sd*7919u+K[0]*104729u+K[1]; const float ds=.0040f; int G=1100; vector<int> occ(G*G,-1); auto cell=[&](float x,float y){ int i=(x*.5f+.5f)*G,j=(y*.5f+.5f)*G; return i<0||j<0||i>=G||j>=G?-1:j*G+i; };
 vector<vector<Pt>> L; vector<Tip> Q; bool gl=K=="glass",sp=K=="split",dry=K=="dry",im=K=="impact";
 auto add=[&](float x,float y,float a,float w,float t,float len,int g,float bias,int own){ L.push_back({{x,y,t,w}}); Q.push_back({x,y,a,0,w,t,1.f,len,len,g,(int)L.size()-1,own,bias,a,0}); };
 float W0=im?.021f:sp?.050f:gl?.0050f:.012f;
 if(im||gl){ int n=im?7+rnd()*3:15+rnd()*5; float a0=rnd()*6.283f; for(int i=0;i<n;i++){ float a=a0+6.283f*(i+.55f*(rnd()-.5f))/n,l=(im?.42f+.50f*rnd():.55f+.42f*rnd()); if(i%3==0) l=im?.90f:.97f; add(cosf(a)*.012f,sinf(a)*.012f,a,W0*(.55f+.75f*rnd()),0,l,0,1,-1); } }
 if(sp){ float y=(rnd()-.5f)*.1f; add(0,y,0+.1f*gau(),W0,0,.93f,0,2,-1); add(-.004f,y,3.1416f+.1f*gau(),W0,0,.93f,0,2,-1); }
 if(dry) for(int i=0;i<46;i++){ float x=rnd()*1.7f-.85f,y=rnd()*1.7f-.85f; if(hypotf(x,y)>.86f) continue; float a=rnd()*6.283f,t=.02f+.55f*hypotf(x,y)+.5f*rnd(); add(x,y,a,W0*(.6f+.7f*rnd()),t,1.1f,0,0,-1); add(x-cosf(a)*.004f,y-sinf(a)*.004f,a+3.1416f,W0*(.6f+.7f*rnd()),t,1.1f,0,0,(int)L.size()-1); }
 int made=0,guard=0; while(!Q.empty()&&guard++<4000){ vector<Tip> N; for(Tip q:Q){ // one step
   float r=hypotf(q.x,q.y),ra=atan2f(q.y,q.x); if(gl){ q.om=q.om*.90f+gau()*.012f; if(rnd()<.010f) q.a+=gau()*.16f; q.a+=q.om; } else { if(rnd()<.085f) q.k=gau()*(sp?.40f:.44f); q.h+=gau()*.006f; q.a=q.h+q.k; }
   if(q.bias==1&&r>.03f){ float d=remainderf(ra-q.a,6.2832f); if(gl) q.a+=d*.05f; else q.h+=remainderf(ra-q.h,6.2832f)*.05f; } if(q.bias==2){ float d=remainderf((q.x>=0?0:3.1416f)-q.a,6.2832f); q.h+=remainderf((q.x>=0?0:3.1416f)-q.h,6.2832f)*.06f; } if(q.bias==3){ float d=remainderf((q.a-(ra+1.5708f)),3.1416f); if(gl) q.a-=d*.16f; else q.h-=remainderf((q.h-(ra+1.5708f)),3.1416f)*.05f; }
   q.x+=cosf(q.a)*ds;q.y+=sinf(q.a)*ds;q.left-=ds; float fr=1-q.left/q.len; q.t+=ds*(gl?.55f:.85f)*(q.g?1.25f:1.f); float w=q.w*powf(max(0.f,1-fr),q.bias==3||dry?.22f:.62f)*(.72f+.56f*vn(q.x*17,q.y*17,sd+5)); int k=cell(q.x,q.y); bool dead=k<0||q.left<=0||hypotf(q.x,q.y)>.985f;
   if(!dead){ for(int j=-1;j<=1&&!dead;j++) for(int i=-1;i<=1;i++){ int m=k+i+j*G; if(m<0||m>=G*G) continue; int o=occ[m]; if(o>=0&&o!=q.line&&!(o==q.own&&fr<.12f)){ dead=true; w=q.w*.5f; break; } } }
   L[q.line].push_back({q.x,q.y,q.t,dead&&q.left<=0?0:w}); if(k>=0) occ[k]=q.line; if(dead) continue; N.push_back(q);
   float p=im?.024f:sp?.040f:gl?.006f:.012f; if(q.g<3&&rnd()<p*(q.g?.7f:1.f)&&q.left>.05f&&made<900){ float s=rnd()<.5f?-1:1; float a=(gl?q.a:q.h)+s*(gl?.35f+.35f*rnd():sp?.7f+.7f*rnd():.45f+.55f*rnd()); made++; float len=q.left*(sp?.25f+.55f*rnd():.35f+.5f*rnd()); L.push_back({{q.x,q.y,q.t,w*.6f}}); N.push_back({q.x,q.y,a,0,w*(sp?.42f:.62f),q.t+.01f,1,len,len,q.g+1,(int)L.size()-1,q.line,q.bias==2?0.f:q.bias==3?0.f:q.bias*.6f,a,0}); }
   // cracks across: from one ray to the next, so plates come loose
   float pc=im?.034f*(1.15f-r):gl?.050f*(1.05f-r):sp?.012f:0; if(q.bias>=.5f&&q.bias<=2&&q.g<2&&r>.05f&&rnd()<pc&&made<900){ made++; float s=rnd()<.5f?-1:1; float len=gl?.9f:.55f; L.push_back({{q.x,q.y,q.t+.05f+.10f*rnd(),w*.5f}}); float ww=gl?q.w*.8f:max(w*.62f,W0*.22f); N.push_back({q.x,q.y,q.a+s*1.5708f+gau()*.15f,0,ww,q.t+.06f+.12f*rnd(),1,len,len,q.g+1,(int)L.size()-1,q.line,sp?0.f:3.f,q.a+s*1.5708f+gau()*.12f,0}); } }
  Q=N; }
 float tm=0; vector<Seg> S; for(auto&l:L) for(size_t i=1;i<l.size();i++){ S.push_back({l[i-1].x,l[i-1].y,l[i].x,l[i].y,l[i-1].t,l[i].t,l[i-1].w,l[i].w}); tm=max(tm,l[i].t); }
 // nearest crack for every pixel (buckets), measured from its edge so that wide cracks win
 const float DM=.16f; int B=64; vector<vector<int>> bk(B*B); for(size_t i=0;i<S.size();i++){ int x0=((min(S[i].x0,S[i].x1)-DM)*.5f+.5f)*B,x1=((max(S[i].x0,S[i].x1)+DM)*.5f+.5f)*B,y0=((min(S[i].y0,S[i].y1)-DM)*.5f+.5f)*B,y1=((max(S[i].y0,S[i].y1)+DM)*.5f+.5f)*B; for(int y=max(0,y0);y<=min(B-1,y1);y++) for(int x=max(0,x0);x<=min(B-1,x1);x++) bk[y*B+x].push_back(i); }
 vector<float> D(R*R,DM),T(R*R,1),W(R*R,0); 
#pragma omp parallel for schedule(dynamic,8)
 for(int j=0;j<R;j++) for(int i=0;i<R;i++){ float X=(i+.5f)/R*2-1,Y=(j+.5f)/R*2-1; float jx=X+fb(X*30,Y*30,sd+9,3)*(gl?0.f:.012f)+fb(X*90,Y*90,sd+3,2)*(gl?0.f:.006f),jy=Y+fb(X*30,Y*30,sd+19,3)*(gl?0.f:.012f)+fb(X*90,Y*90,sd+23,2)*(gl?0.f:.006f); float best=1e9,sw=0,aw=0,at=0; auto&bl=bk[min(B-1,j*B/R)*B+min(B-1,i*B/R)]; static thread_local vector<array<float,4>> ca; ca.clear(); for(int k:bk[min(B-1,j*B/R)*B+min(B-1,i*B/R)]){ Seg&s=S[k]; float dx=s.x1-s.x0,dy=s.y1-s.y0,u=((jx-s.x0)*dx+(jy-s.y0)*dy)/max(dx*dx+dy*dy,1e-9f); u=u<0?0:u>1?1:u; float d=hypotf(jx-s.x0-dx*u,jy-s.y0-dy*u),w=s.w0+(s.w1-s.w0)*u; ca.push_back({d-w,w,(s.t0+(s.t1-s.t0)*u)/tm,d}); best=min(best,d-w); }
  // where cracks meet, width and moment go over into each other softly
  for(auto&q:ca){ float g=exp(-(q[0]-best)/(gl?.0025f:.007f)); if(g>1e-3f){ sw+=g;aw+=g*q[1];at+=g*q[2]; } } if(sw>0){ W[j*R+i]=aw/sw; T[j*R+i]=at/sw; D[j*R+i]=min(max(best+W[j*R+i],0.f),DM); } (void)bl; }
 // loose plates: closed areas; each one tilts a little
 vector<int> id(R*R,-1); vector<unsigned char> out(R*R*4); int np=0; vector<int> st; vector<float> tl(R*R,0); for(int s0=0;s0<R*R;s0++){ if(id[s0]>=0||D[s0]<max(W[s0]*.8f,1.6f/R)) continue; st={s0}; id[s0]=np; vector<int> px; bool open=false; while(!st.empty()){ int k=st.back(); st.pop_back(); px.push_back(k); int x=k%R,y=k/R; if(x==0||y==0||x==R-1||y==R-1||hypotf((x+.5f)/R*2-1,(y+.5f)/R*2-1)>.99f){ open=true; } int nb[4]={x?k-1:k,x<R-1?k+1:k,y?k-R:k,y<R-1?k+R:k}; for(int m:nb) if(id[m]<0&&D[m]>=max(W[m]*.8f,1.6f/R)){ id[m]=np; st.push_back(m); } }
   if(!open&&px.size()>40){ float cx=0,cy=0; for(int k:px){ cx+=k%R; cy+=k/R; } cx/=px.size();cy/=px.size(); float a=hs(np,1,sd)*6.283f,am=.35f+.65f*hs(np,2,sd),ex=sqrtf((float)px.size())*.75f; float base=(hs(np,3,sd)-.5f)*.9f; for(int k:px) tl[k]=max(-1.f,min(1.f,base+am*.55f*((k%R-cx)*cosf(a)+(k/R-cy)*sinf(a))/ex)); } np++; }
 for(int k=0;k<R*R;k++){ out[k*4]=(unsigned char)(sqrtf(D[k]/DM)*255+.5f); out[k*4+1]=(unsigned char)(min(1.f,T[k])*255+.5f); out[k*4+2]=(unsigned char)(min(1.f,sqrtf(W[k]/.075f))*255+.5f); out[k*4+3]=(unsigned char)(128+tl[k]*120); }
 FILE*f=fopen(v[3],"wb"); fwrite(out.data(),1,out.size(),f); fclose(f); fprintf(stderr,"%s %d: %zu cracks, %zu pieces, %d plates\n",K.c_str(),sd,L.size(),S.size(),np); }

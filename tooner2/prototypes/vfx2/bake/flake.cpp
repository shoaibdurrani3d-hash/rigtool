// Snowflakes: the snow crystal model of Gravner and Griffeath (2008) on a six-sided grid: vapour spreads, freezes at the rim, attaches where the rim is
// curved in, melts a little. Another air (rho beta alpha theta kappa mu gamma) = another flake: ferns, stars, plates.
// out, 256 x 256 x 4 bytes: thickness of the ice, moment it arrives, slope x, slope y (128 = flat)
// g++ -O3 -march=native -ffast-math flake.cpp -o flake ; ./flake <out.raw> rho beta alpha theta kappa mu gamma [radius=190]
#include <bits/stdc++.h>
using namespace std; typedef float f;
int main(int c,char**v){ f rho=atof(v[2]),be=atof(v[3]),al=atof(v[4]),th=atof(v[5]),ka=atof(v[6]),mu=atof(v[7]),ga=atof(v[8]); int R=c>9?atoi(v[9]):190,N=2*(R+R/2)+8,C=N/2; vector<f> b(N*N,0),cr(N*N,0),d(N*N,rho),e(N*N); vector<unsigned char> a(N*N,0); vector<int> ar(N*N,-1); int O[6]={1,-1,N,-N,N-1,1-N};      // axial grid q r
 a[C*N+C]=1; cr[C*N+C]=1; d[C*N+C]=0; ar[C*N+C]=0; int s=0,rad=0; vector<int> nw; for(;s<60000&&rad<R;s++){
  for(int j=2;j<N-2;j++) for(int i=2;i<N-2;i++){ int k=j*N+i; if(a[k]){ e[k]=0; continue; } f m=d[k]; for(int o:O) m+=a[k+o]?d[k]:d[k+o]; e[k]=m/7; }
  swap(d,e); for(int j=0;j<N;j++) for(int i=0;i<N;i++) if(i<2||j<2||i>=N-2||j>=N-2) d[j*N+i]=rho;
  nw.clear(); int x0=max(3,C-rad*2-3),x1=min(N-3,C+rad*2+4); for(int j=x0;j<x1;j++) for(int i=x0;i<x1;i++){ int k=j*N+i; if(a[k]) continue; int n=0; for(int o:O) n+=a[k+o]; if(!n) continue; b[k]+=(1-ka)*d[k]; cr[k]+=ka*d[k]; d[k]=0; bool at=false; if(n<=2) at=b[k]>=be; else if(n==3){ if(b[k]>=1) at=true; else { f m=d[k]; for(int o:O) m+=d[k+o]; at=m<th&&b[k]>=al; } } else at=true; if(at) nw.push_back(k); else { d[k]+=mu*b[k]+ga*cr[k]; b[k]*=1-mu; cr[k]*=1-ga; } }
  for(int k:nw){ a[k]=1; cr[k]+=b[k]; b[k]=0; ar[k]=s; int q=k%N-C,r=k/N-C; rad=max(rad,max(max(abs(q),abs(r)),abs(q+r))); } }
 // onto a square picture, smooth
 const int M=256; f mc=0; vector<f> vs; for(int k=0;k<N*N;k++) if(a[k]) vs.push_back(cr[k]); nth_element(vs.begin(),vs.begin()+vs.size()*98/100,vs.end()); mc=vs[vs.size()*98/100]; vector<f> H(M*M,0),A(M*M,1); for(int j=0;j<M;j++) for(int i=0;i<M;i++){ f h=0,w=0,t=0,tw=0; for(int y=0;y<4;y++) for(int x=0;x<4;x++){ f X=((i+(x+.5f)/4)/M*2-1)*1.03f*R,Y=((j+(y+.5f)/4)/M*2-1)*1.03f*R; f r=Y/.8660f,q=X-r*.5f; f z=-q-r; int iq=lroundf(q),ir=lroundf(r),iz=lroundf(z); f dq=fabsf(iq-q),dr=fabsf(ir-r),dz=fabsf(iz-z); if(dq>dr&&dq>dz) iq=-ir-iz; else if(dr>dz) ir=-iq-iz; int Q=C+iq,S=C+ir; w++; if(Q<1||S<1||Q>=N-1||S>=N-1) continue; int k=S*N+Q; if(a[k]){ h+=.30f+.70f*min(1.f,cr[k]/mc); t+=ar[k]; tw++; } } H[j*M+i]=h/w; if(tw) A[j*M+i]=t/tw/s; }
 vector<unsigned char> o(M*M*4); auto g=[&](int x,int y){ x=max(0,min(M-1,x)); y=max(0,min(M-1,y)); return H[y*M+x]; }; for(int j=0;j<M;j++) for(int i=0;i<M;i++){ int k=j*M+i; o[k*4]=H[k]*255+.5f; o[k*4+1]=A[k]*255; o[k*4+2]=max(0.f,min(255.f,128+(g(i+1,j)-g(i-1,j))*110)); o[k*4+3]=max(0.f,min(255.f,128+(g(i,j+1)-g(i,j-1))*110)); }
 FILE*F=fopen(v[1],"wb"); fwrite(o.data(),1,o.size(),F); fclose(F); fprintf(stderr,"%s: %d steps radius %d\n",v[1],s,rad); }

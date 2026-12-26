# rings on water after something falls in: the exact waves of deep water (gravity + surface tension), summed over all wave lengths. a = slope x y, height, strength
import numpy as np,sys
R=192; sd=int(sys.argv[1]); rs=np.random.RandomState(sd); yy,xx=np.mgrid[0:R,0:R]; x=(xx+.5)/R*2-1; y=1-(yy+.5)/R*2; ph=np.arctan2(y,x); r0=np.hypot(x,y)
wob=sum(rs.randn()*.012/(k**.6)*np.cos(k*ph+rs.rand()*6.28) for k in range(2,9)); r=r0*(1+wob); br=1+sum(rs.randn()*.16*np.cos(k*ph+rs.rand()*6.28) for k in range(1,6))
k=np.linspace(1.5,150,700); dk=k[1]-k[0]; w0=.030 if sd==1 else .042; g,s=46.,.004; om=np.sqrt(g*k+s*k**3); rr=np.linspace(0,1.6,1200)
th=np.linspace(0,np.pi,220); J1=np.stack([np.trapezoid(np.cos(th[None]-(kk*rr)[:,None]*np.sin(th)[None]),th,axis=1)/np.pi for kk in k])
out=np.zeros((64,R,R,9),np.float32)
for f in range(64):
    t=.02+.98*(f/63)**1.05; amp=k*np.exp(-(k*w0)**2/2)*np.sin(om*t)*np.exp(-t*k*k*.00016); sl=-(amp[:,None]*k[:,None]*J1).sum(0)*dk; S=np.interp(r,rr,sl)*br*.0011*(1.6 if sd==2 else 1)
    S*=np.clip((.985-r0)/.12,0,1); S*=(.25+1.9*np.clip(r0,0,1))*(.6/max(np.percentile(np.abs(S),99.2),.06)*(1-.55*f/63)+.25)*.5; S*=np.clip(r0/.05,0,1); m=np.tanh(np.abs(S)*1.6)*.9; a=np.sqrt(m); d=np.sign(S)*m/np.maximum(a,1e-4); nx=d*np.cos(ph); ny=d*np.sin(ph); out[f,...,0]=nx*.5+.5; out[f,...,1]=ny*.5+.5; out[f,...,2]=.5; out[f,...,3]=a; out[f,...,5]=1
out.tofile(sys.argv[2]); print(sd,np.abs(out[...,3]).mean((1,2))[[2,10,30,63]])

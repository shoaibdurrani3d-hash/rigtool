# python pack.py <raw> <R> <name> <out dir>: 64 moments -> two 8 x 8 sheets of 192 px (a = front normal x y, thickness, cover · b = inner normal x y, foam, light)
import numpy as np,sys
from PIL import Image
raw,R,name,out=sys.argv[1],int(sys.argv[2]),sys.argv[3],sys.argv[4]; C=192
A=np.fromfile(raw,np.float32).reshape(64,R,R,9).copy(); cov=np.clip(A[...,5:6],0,1)
if name[:4]=='ring': X=A[...,:4]
else:
    pre=np.concatenate([A[...,:2]*.5+.5,np.sqrt(np.clip(A[...,4:5],0,24)/24),A[...,2:4]*.5+.5,np.clip(A[...,6:7],0,1),np.clip(A[...,7:8]*.5+A[...,8:9]*.5,0,1)],-1)
    # empty pixels take the values of their neighbours: no dark rim after scaling
    P=pre*cov; W=cov.copy(); D=np.where(cov>0,pre,0)
    for it in range(6):
        s=sum(np.roll(P,d,ax) for d in(1,-1) for ax in(1,2)); w=sum(np.roll(W,d,ax) for d in(1,-1) for ax in(1,2)); m=(W<=0)&(w>0); P=np.where(m,s/np.maximum(w,1e-6)*.999,P); W=np.where(m,1,W); D=np.where(m,P,D)
    D=np.where(W>0,D,np.array([.5,.5,0,.5,.5,0,.8],np.float32)); X=np.concatenate([D,cov],-1)
def rs(ch):
    return np.stack([np.asarray(Image.fromarray(ch[f],'F').resize((C,C),Image.BOX if R%C==0 else Image.LANCZOS)) for f in range(64)])
Y=np.clip(np.stack([rs(X[...,i].astype(np.float32)) for i in range(X.shape[-1])],-1),0,1)
def save(chs,t):
    S=(Y[...,chs]*255+.5).astype('uint8').reshape(8,8,C,C,4).transpose(0,2,1,3,4).reshape(8*C,8*C,4); f=f'{out}/{name}_{t}.webp'; Image.fromarray(S,'RGBA').save(f,quality=int(sys.argv[5]) if len(sys.argv)>5 else 82,alpha_quality=95,method=6,exact=True); import os; print(f,os.path.getsize(f)//1024,'KB')
if name[:4]=='ring': save([0,1,2,3],'a')
else: save([0,1,2,7],'a'); save([3,4,5,6],'b')

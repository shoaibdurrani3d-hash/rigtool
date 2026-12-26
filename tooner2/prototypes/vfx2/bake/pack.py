import numpy as np,sys
from PIL import Image
R=256
for n in sys.argv[1:]:
    A=np.fromfile(n+'.raw',np.float32).reshape(64,R,R,11); al=np.clip(A[...,6],0,1)
    yy,xx=np.mgrid[0:R,0:R]/(R-1.); edge=np.clip(np.minimum(np.minimum(xx,1-xx),yy if not n.startswith('flame') else yy)/.05,0,1); edge=edge*edge*(3-2*edge)
    if n.startswith('flame'): # loop: the end melts into the beginning
        K=16; w=(np.arange(K)/K)[:,None,None,None]; A=np.concatenate([A[48:64]*(1-w)+A[:16]*w,A[16:48]]); A=A[np.minimum(np.arange(64)*48//64,47)]; al=np.clip(A[...,6],0,1)
    E=A[...,7]
    if n.startswith('flame'): top=np.clip(yy/.22,0,1); edge=edge*top*top*(3-2*top); E=np.clip(E-.035*(1+2*(1-yy)),0,None)
    al=al*edge; E=np.clip(E,0,1.2)/1.2*edge
    X=np.stack([A[...,0],A[...,2],A[...,5],al],-1); Y=np.stack([A[...,1],A[...,3],A[...,4],np.sqrt(E)],-1)
    # fill the light of empty pixels (no dark fringe)
    for M in (X,Y):
        for c in range(3):
            v=M[...,c]; m=al>.02; mean=np.array([v[f][m[f]].mean() if m[f].any() else .5 for f in range(64)])[:,None,None]; v[~m]=np.broadcast_to(mean,v.shape)[~m]
    for M,t in ((X,'a'),(Y,'b')):
        S=(np.clip(M,0,1)*255+.5).astype('uint8').reshape(8,8,R,R,4).transpose(0,2,1,3,4).reshape(8*R,8*R,4); Image.fromarray(S,'RGBA').save(f'sheet/{n}_{t}.png',compress_level=3)
    print(n)

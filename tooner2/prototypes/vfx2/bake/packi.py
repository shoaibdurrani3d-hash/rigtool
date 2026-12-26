# python packi.py <dir> <out dir>: frost 768 px each, snowflakes 16 on a sheet (4 x 4 of 256 px)
import numpy as np,sys,os
from PIL import Image
D,O=sys.argv[1:3]
def save(a,n): f=f'{O}/{n}_a.webp'; Image.fromarray(a,'RGBA').save(f,quality=92,alpha_quality=95,method=6,exact=True); print(f,os.path.getsize(f)//1024,'KB')
for k in(1,2): save(np.fromfile(f'{D}/g{k}.raw',np.uint8).reshape(768,768,4),f'frost{k}')
for k in(1,2):
    s=np.zeros((1024,1024,4),np.uint8)
    for i in range(16): y,x=i//4*256,i%4*256; s[y:y+256,x:x+256]=np.fromfile(f'{D}/s{(k-1)*16+i}.raw',np.uint8).reshape(256,256,4)
    save(s,f'flake{k}')

import re, math
src=open('/home/user/rigtool/tooner2/src/data/sampleCharacter.ts').read()
svg=src[src.index('`')+1:src.rindex('`')]
G=dict((n,i) for n,i in re.findall(r'<g id="(\w+)">(.*?)</g>', svg) if n!='character')
ORDER=['leg_r','leg_l','foot_r','foot_l','arm_r','arm_l','torso','hand_r','hand_l','scarf','head']
VB={'leg_r':'150 190 50 210','leg_l':'200 190 50 210','foot_r':'140 380 56 30','foot_l':'204 380 56 30','arm_r':'115 100 45 140','arm_l':'245 100 45 140','torso':'140 90 120 125','hand_r':'115 225 38 34','hand_l':'247 225 38 34','scarf':'158 84 84 46','head':'150 0 100 100'}
CSS='''
:root{--bg:#141519;--app:#1b1c21;--panel:#212228;--panel2:#292b32;--card:#25262d;--line:#363842;--text:#e6e7eb;--dim:#9b9dab;--faint:#6f7180;--accent:#4c9dff;--ok:#5fd36f;--warn:#ffb04d}
*{box-sizing:border-box} body{margin:0;background:var(--bg);font:12px/1.4 "Segoe UI",system-ui,sans-serif;color:var(--text)}
.win{position:absolute;left:24px;top:20px;width:1552px;height:944px;background:var(--panel);border:1px solid var(--line);border-radius:10px;display:grid;grid-template-rows:44px 56px 1fr 52px;grid-template-columns:1fr 320px;box-shadow:0 24px 70px #000b;overflow:hidden}
.title{grid-column:1/3;display:flex;align-items:center;gap:12px;padding:0 16px;background:var(--panel2);border-bottom:1px solid var(--line)}
.title b{font-size:15px;font-weight:650} .title .sub{color:var(--dim)} .title .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.steps{grid-column:1/3;display:flex;align-items:center;gap:0;padding:0 16px;border-bottom:1px solid var(--line);background:var(--panel)}
.step{display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:20px;color:var(--dim);font-weight:600;font-size:13px;border:1px solid transparent}
.step .n{width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--panel2);border:1px solid var(--line);font-size:12px;color:var(--text)}
.step.done{color:var(--text)} .step.done .n{background:#1f3a26;border-color:var(--ok);color:var(--ok)}
.step.on{background:var(--accent);color:#fff;box-shadow:0 2px 10px #4c9dff55} .step.on .n{background:#fff;color:var(--accent);border-color:#fff}
.join{width:26px;height:2px;background:var(--line);margin:0 2px} .join.done{background:var(--ok)}
.stage{position:relative;margin:12px;border-radius:8px;background:#ece6d8;overflow:hidden}
.side{border-left:1px solid var(--line);padding:12px 14px;display:flex;flex-direction:column;gap:12px;overflow:hidden;background:var(--panel)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.card h4{margin:0;font-size:13.5px;font-weight:700;letter-spacing:.01em;color:#fff;display:flex;align-items:center;gap:6px} .card h4 .q{margin-left:auto;width:16px;height:16px;border-radius:50%;border:1px solid var(--line);color:var(--dim);font-size:10px;display:flex;align-items:center;justify-content:center;font-weight:500}
.row{display:grid;grid-template-columns:96px 1fr;align-items:center;gap:8px;font-size:12px} .row > span:first-child{color:var(--dim)}
.row.hover{background:#2f3442;margin:0 -6px;padding:3px 6px;border-radius:5px;outline:1px solid #4c9dff66}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:5px 10px;color:var(--text);font-size:12px;white-space:nowrap}
.btn.pri{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600} .btn.hover{background:#323746;border-color:#4c9dff} .btn.sm{padding:3px 8px;font-size:11.5px}
.seg{display:inline-flex;background:var(--panel2);border:1px solid var(--line);border-radius:7px;padding:2px;gap:2px} .seg span{padding:4px 10px;border-radius:5px;color:var(--dim);font-size:12px;font-weight:600} .seg span.on{background:var(--accent);color:#fff}
.slider{position:relative;height:4px;background:#3a3c47;border-radius:2px} .slider i{position:absolute;left:0;top:0;bottom:0;background:var(--accent);border-radius:2px} .slider b{position:absolute;top:-5px;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid var(--accent)}
.sv{display:grid;grid-template-columns:1fr 38px;gap:8px;align-items:center} .sv em{font-style:normal;text-align:right;color:var(--text);font-variant-numeric:tabular-nums}
.foot{grid-column:1/3;display:flex;align-items:center;gap:10px;padding:0 16px;border-top:1px solid var(--line);background:var(--panel2)} .foot .r{margin-left:auto;display:flex;gap:8px}
.tag{position:absolute;background:#ffd23f;color:#111;font-weight:700;font-size:11.5px;padding:4px 8px;border-radius:5px;box-shadow:0 3px 10px #0006;max-width:330px;line-height:1.3;z-index:5}
.tools{position:absolute;left:10px;top:10px;display:flex;flex-direction:column;gap:5px;padding:5px;background:#202128ee;border:1px solid var(--line);border-radius:8px}
.tools span{width:38px;height:34px;border-radius:6px;display:flex;align-items:center;justify-content:center;background:var(--panel2);color:#fff;font-size:15px;border:1px solid var(--line)} .tools span.on{background:var(--accent);border-color:var(--accent)}
.vbar{position:absolute;right:10px;top:10px;display:flex;align-items:center;gap:6px;padding:5px 8px;background:#202128ee;border:1px solid var(--line);border-radius:8px}
.chk{display:flex;align-items:center;gap:8px} .chk i{width:15px;height:15px;border-radius:4px;background:var(--accent);display:inline-flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-style:normal} .chk i.off{background:var(--panel2);border:1px solid var(--line)}
.dim{color:var(--dim)} .small{font-size:11px}
'''
def thumb(n,w=54,h=48): return f'<svg viewBox="{VB[n]}" width="{w}" height="{h}">{G[n]}</svg>'
def steps(on, done):
    names=['Import','Skeleton','Attach parts','IK / FK','Bend & mesh','360 views']; out=''
    for i,nm in enumerate(names):
        cls='on' if i==on else ('done' if i in done else '')
        n='✓' if (i in done and i!=on) else str(i+1)
        out+=f'<div class="step {cls}"><span class="n">{n}</span>{nm}</div>'
        if i<len(names)-1: out+=f'<div class="join {"done" if i in done else ""}"></div>'
    return f'<div class="steps">{out}</div>'
def title(sub): return f'<div class="title"><b>🦴 Character Editor</b><span class="sub">{sub}</span><div class="r"><span class="btn sm">? Guide</span><span class="btn sm">✕</span></div></div>'
def foot(left, right='<span class="btn">Cancel</span><span class="btn">◀ Back</span><span class="btn pri">Next ▶</span>'): return f'<div class="foot">{left}<div class="r">{right}</div></div>'
def page(body,w=1600,h=984): return f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body style="width:{w}px;height:{h}px">{body}</body></html>'
art=''.join(G[n] for n in ORDER)
# ---------------- 1 Import
slots=''.join(f'<div style="display:flex;flex-direction:column;align-items:center;gap:2px;width:86px;padding:6px 4px;background:var(--panel2);border:1px solid var(--line);border-radius:7px">{thumb(n,50,44)}<b style="font-size:11px">{n}</b><span class="small" style="color:{"var(--ok)" if n!="scarf" else "var(--warn)"}">{"✓ named" if n!="scarf" else "? unnamed"}</span></div>' for n in ORDER)
b1=f'''<div class="win">{title("New character")}{steps(0,set())}
<div class="stage" style="background:var(--app);display:flex;flex-direction:column;gap:16px;padding:22px">
 <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
  <div class="card" style="border:2px dashed var(--accent);background:#1e2633;align-items:center;justify-content:center;min-height:190px;text-align:center"><div style="font-size:36px">📥</div><h4 style="justify-content:center;font-size:15px">Import an SVG</h4><span class="dim">Drop the file here or click to pick it.<br>Groups named head, torso, arm_l, hand_r… become parts.</span><span class="btn pri">Choose SVG file…</span></div>
  <div class="card" style="align-items:center;justify-content:center;text-align:center"><div style="font-size:32px">🖌</div><h4 style="justify-content:center">Use art from the canvas</h4><span class="dim">Select the pieces you drew on the canvas first.</span><span class="btn">Use selected art (7 shapes)</span></div>
  <div class="card" style="align-items:center;justify-content:center;text-align:center"><div style="font-size:32px">☺</div><h4 style="justify-content:center">Start from the stick person</h4><span class="dim">A ready character with every view drawn.</span><span class="btn">Add stick person</span></div>
 </div>
 <div class="card"><h4>hero.svg — 11 parts found <span class="q">?</span></h4><div style="display:flex;gap:8px;flex-wrap:wrap">{slots}</div>
 <div class="dim small">"scarf" has no body-part name: you will drag it onto a bone in step 3. Naming guide: ? Guide.</div></div>
</div>
<div class="side"><div class="card"><h4>How it works</h4><div class="dim">1 Import your art · 2 pick or draw the skeleton · 3 drag each part onto its bone · 4 IK / FK · 5 smooth the bends · 6 draw the turn views.</div><div class="dim">You can come back to any step: the step bar at the top.</div></div>
<div class="card"><h4>Character</h4><div class="row"><span>Name</span><span class="btn" style="justify-content:flex-start">hero</span></div><div class="row"><span>Height</span><span class="btn" style="justify-content:flex-start">70% of the frame</span></div></div></div>
{foot('<span class="dim">Step 1 of 6</span>')}</div>
<div class="tag" style="left:620px;top:132px">Clear step bar: big bold steps, the current one filled blue, done ones ✓ green - click any step to go back</div>'''
open('m1.html','w').write(page(b1))
# ---------------- 2 Skeleton
def stickfig(x,y,s,kind):
    if kind=='person': L=[(0,-40,0,-10),(0,-10,0,15),(0,-10,-14,10),(-14,10,-16,28),(0,-10,14,10),(14,10,16,28),(0,15,-8,40),(-8,40,-9,62),(0,15,8,40),(8,40,9,62)]; head=(0,-48,8)
    elif kind=='animal': L=[(-30,0,25,0),(25,0,35,-12),(35,-12,44,-14),(-30,0,-42,-10),(-22,0,-24,24),(-24,24,-24,40),(18,0,20,24),(20,24,20,40)]; head=(48,-16,6)
    elif kind=='bird': L=[(-20,0,15,0),(15,0,24,-14),(-20,0,-34,6),(0,0,-10,-22),(-10,-22,-30,-28),(-2,4,0,24),(6,4,8,24)]; head=(28,-18,6)
    elif kind=='snake': L=[(-40,10,-25,0),(-25,0,-10,10),(-10,10,5,0),(5,0,20,10),(20,10,35,0)]; head=(42,-3,6)
    else: L=[]; head=None
    out=''
    for (a,b,c,d) in L: out+=f'<line x1="{x+a*s}" y1="{y+b*s}" x2="{x+c*s}" y2="{y+d*s}" stroke="#ffd23f" stroke-width="3" stroke-linecap="round"/><circle cx="{x+a*s}" cy="{y+b*s}" r="2.6" fill="#1c1c24" stroke="#ffd23f"/>'
    if head: out+=f'<circle cx="{x+head[0]*s}" cy="{y+head[1]*s}" r="{head[2]*s}" fill="none" stroke="#ffd23f" stroke-width="2"/>'
    return out
cards=''
for nm,k,on in [('Person','person',True),('Animal (4 legs)','animal',False),('Bird','bird',False),('Snake / fish','snake',False),('Draw my own','own',False)]:
    pic=f'<svg width="120" height="92" style="background:#16171b;border-radius:6px">{stickfig(60,46,1.1 if k!="snake" else 1.2,k)}{"<text x=60 y=52 fill=#9b9dab font-size=30 text-anchor=middle>➕</text>" if k=="own" else ""}</svg>'
    cards+=f'<div class="card" style="align-items:center;padding:8px;{"border:2px solid var(--accent);background:#1e2633" if on else ""}">{pic}<b style="font-size:12.5px">{nm}</b></div>'
bones=[('C',200,200,200,108),('C',200,108,200,95),('C',200,95,200,10),('R',137,108,137,170),('R',137,170,135,232),('R',135,232,134,250),('L',263,108,265,170),('L',265,170,266,232),('L',266,232,266,250),('R',173,200,173,300),('R',173,300,173,392),('L',227,200,227,300),('L',227,300,227,392)]
COL={'C':'#ffd23f','R':'#ff7a45','L':'#3d9bff'}
def bonesvg(sel=None,w=5):
    o=''
    for k,(s,a,b,c,d) in enumerate(bones): o+=f'<line x1="{a}" y1="{b}" x2="{c}" y2="{d}" stroke="{"#fff" if k==sel else COL[s]}" stroke-width="{w+3 if k==sel else w}" stroke-linecap="round"/><circle cx="{a}" cy="{b}" r="4.5" fill="#1c1c24" stroke="{COL[s]}" stroke-width="2"/>'
    return o
b2=f'''<div class="win">{title("hero · Person")}{steps(1,{0})}
<div class="stage"><svg viewBox="40 -10 320 420" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);height:640px"><g opacity=".45">{art}</g>{bonesvg(sel=4)}<circle cx="137" cy="170" r="9" fill="none" stroke="#5fd36f" stroke-width="2.5"/></svg>
 <div class="tools"><span class="on" title="Fit joints">✥</span><span title="Add bone">➕</span><span title="Delete bone">🗑</span></div>
 <div class="vbar"><span class="btn sm">−</span><b>100%</b><span class="btn sm">+</span><span class="btn sm">⤢ Fit</span><span class="btn sm pri">🧲 Snap</span></div>
 <div class="tag" style="left:560px;top:250px">Fit joints: drag a joint onto your art (green ring = snapping to the arm's middle)</div></div>
<div class="side"><div class="card"><h4>Skeleton template <span class="q">?</span></h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">{cards}</div></div>
<div class="card"><h4>Fit it to the art</h4><div class="dim">Drag joints with ✥, add bones with ➕ (drag from a joint), delete with 🗑. Snap catches joints and the middle of parts.</div><span class="btn">Auto-fit to the parts' shapes</span></div></div>
{foot('<span class="dim">Step 2 of 6</span>')}</div>'''
open('m2.html','w').write(page(b2))
# ---------------- 3 Attach with marquee multi-select
sl=''
for n in ORDER:
    att={'head':'Head','torso':'Chest','leg_r':'Thigh R + Shin R','leg_l':'Thigh L + Shin L'}.get(n); sel=n in ('hand_r','hand_l','foot_r')
    sl+=f'<div style="flex:0 0 104px;height:96px;background:{"#1e2633" if sel else "#1a1b20"};border:{"2px solid var(--accent)" if sel else "1px solid var(--line)"};border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;opacity:{".62" if att and not sel else "1"}">{thumb(n,56,46)}<b style="font-size:11.5px">{n}</b><span class="small" style="color:{"var(--ok)" if att else "var(--warn)"}">{"✓ "+att if att else "drag onto a bone"}</span></div>'
b3=f'''<div class="win" style="grid-template-rows:44px 56px 112px 1fr 52px">{title("hero · Person · 4 of 11 attached")}{steps(2,{0,1})}
<div style="grid-column:1/3;display:flex;gap:8px;padding:8px 16px;border-bottom:1px solid var(--line);overflow:hidden;align-items:center"><span class="dim" style="writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700">PARTS</span>{sl}</div>
<div class="stage"><svg viewBox="40 -10 320 420" style="position:absolute;left:50%;top:10px;transform:translateX(-50%);height:610px">{art}{bonesvg()}
 <rect x="118" y="222" width="34" height="38" fill="none" stroke="#4c9dff" stroke-width="2" stroke-dasharray="5 3"/><rect x="248" y="222" width="34" height="38" fill="none" stroke="#4c9dff" stroke-width="2" stroke-dasharray="5 3"/><rect x="142" y="382" width="54" height="24" fill="none" stroke="#4c9dff" stroke-width="2" stroke-dasharray="5 3"/>
 <rect x="104" y="215" width="200" height="200" fill="#4c9dff22" stroke="#4c9dff" stroke-width="1.5" stroke-dasharray="4 3"/></svg>
 <div class="tools"><span class="on">⬚</span><span>🦴</span><span>➕</span></div>
 <div class="vbar"><span class="btn sm">−</span><b>100%</b><span class="btn sm">+</span><span class="btn sm">⤢ Fit</span><span class="btn sm pri">🧲 Snap</span><span class="dim">BG</span><span style="width:16px;height:16px;border-radius:3px;background:#ece6d8;border:2px solid var(--accent)"></span><span style="width:16px;height:16px;border-radius:3px;background:#fff"></span><span style="width:16px;height:16px;border-radius:3px;background:#777"></span></div>
 <div class="tag" style="left:640px;top:330px">Box-select: drag on empty space (or Ctrl+click slots) - several parts at once</div>
 <div style="position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:6px;padding:5px;background:#202128ee;border:1px solid var(--line);border-radius:8px"><span class="btn sm">▶ Test motion</span><span class="btn sm">↺ Reset pose</span></div></div>
<div class="side"><div class="card"><h4>3 parts selected</h4><div class="dim">hand_r, hand_l, foot_r</div>
 <div class="row"><span>Attach to</span><span class="btn" style="justify-content:space-between">each by its name ▾</span></div><div class="row hover"><span>Bend</span><span class="seg"><span class="on">Rigid</span><span>Bend</span></span></div><div style="display:flex;gap:6px"><span class="btn pri">Attach</span><span class="btn">Detach</span></div></div>
 <div class="card"><h4>Layer order <span class="dim small" style="font-weight:500">· Front view</span></h4>
 {''.join(f'<div class="btn" style="justify-content:flex-start;{"background:#1e2633;border-color:var(--accent)" if n in ("hand_r","hand_l") else ""}">≡ {n}</div>' for n in ['leg_r','leg_l','arm_r','torso','hand_r','hand_l','head'])}
 <span class="btn sm" style="align-self:flex-start">Copy to all views</span></div></div>
{foot('<span class="btn">Auto-attach by names</span><span class="btn">Detach all</span>')}</div>
<div class="tag" style="left:1290px;top:500px">"hover": every control lights up blue under the mouse (here: Bend)</div>'''
open('m3.html','w').write(page(b3))
# ---------------- 5 Bend & mesh: bent arm with mesh, joint zone handles
def bentarm(ox,oy,L1,L2,ang,zone,width,rows_out,rows_in,cols):
    # centreline: down L1, then arc over zone, then forearm at angle ang (deg, positive = towards +x)
    pts=[]; 
    def cl(t):
        # t in [0,L1+L2]; zone half-length 'zone' around L1 -> arc
        a=math.radians(ang)
        z0=L1-zone; z1=L1+zone
        if t<=z0: return (ox, oy+t, 0.0)
        if t>=z1:
            # end of arc
            px,py,th=cl_arc(z1-z0)
            d=t-z1; return (px+math.sin(th)*d, py+math.cos(th)*d, th)
        return cl_arc(t-z0)
    def cl_arc(s):
        a=math.radians(ang); Ltot=2*zone
        if abs(a)<1e-6: return (ox, oy+L1-zone+s, 0.0)
        R=Ltot/a; th=s/R
        cx=ox+R; cy=oy+L1-zone
        return (cx-R*math.cos(th), cy+R*math.sin(th), th)
    T=L1+L2
    # rows: sparse outside zone, dense in zone
    ts=[]
    for i in range(rows_out+1): ts.append((L1-zone)*i/rows_out)
    for i in range(1,rows_in): ts.append(L1-zone+2*zone*i/rows_in)
    for i in range(rows_out+1): ts.append(L1+zone+(T-L1-zone)*i/rows_out)
    ts=sorted(set(round(t,3) for t in ts))
    def P(t,u):
        x,y,th=cl(t); nx,ny=math.cos(th),-math.sin(th)
        return (x+nx*u*width, y+ny*u*width)
    outline_l=[P(t,-1) for t in ts]; outline_r=[P(t,1) for t in ts]
    shape='M '+' L '.join(f'{x:.1f} {y:.1f}' for x,y in outline_l+outline_r[::-1])+' Z'
    mesh=''
    for t in ts:
        a=P(t,-1); b=P(t,1); inz= L1-zone-0.01<=t<=L1+zone+0.01
        mesh+=f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{"#00e6b4" if inz else "#00e6b488"}" stroke-width="{1.4 if inz else 1}"/>'
    for j in range(cols+1):
        u=-1+2*j/cols; pl=[P(t,u) for t in ts]
        mesh+='<polyline fill="none" stroke="#00e6b499" stroke-width="1" points="'+' '.join(f'{x:.1f},{y:.1f}' for x,y in pl)+'"/>'
    for t in ts:
        for j in range(cols+1):
            u=-1+2*j/cols; x,y=P(t,u); inz=L1-zone-0.01<=t<=L1+zone+0.01
            mesh+=f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{2.2 if inz else 1.6}" fill="{"#00e6b4" if inz else "#00e6b4aa"}"/>'
    hz=[P(L1-zone,-1.6),P(L1-zone,1.6),P(L1+zone,-1.6),P(L1+zone,1.6)]
    handles=f'<line x1="{hz[0][0]:.1f}" y1="{hz[0][1]:.1f}" x2="{hz[1][0]:.1f}" y2="{hz[1][1]:.1f}" stroke="#ffd23f" stroke-width="3.5" stroke-linecap="round"/><line x1="{hz[2][0]:.1f}" y1="{hz[2][1]:.1f}" x2="{hz[3][0]:.1f}" y2="{hz[3][1]:.1f}" stroke="#ffd23f" stroke-width="3.5" stroke-linecap="round"/>'
    j=cl(L1); bonesl=f'<line x1="{ox}" y1="{oy}" x2="{ox}" y2="{oy+L1}" stroke="#ff7a45" stroke-width="4" stroke-linecap="round" opacity=".9"/>'
    a=math.radians(ang); ex=ox+math.sin(a)*L2; ey=oy+L1+math.cos(a)*L2
    bonesl+=f'<line x1="{ox}" y1="{oy+L1}" x2="{ex:.1f}" y2="{ey:.1f}" stroke="#ff7a45" stroke-width="4" stroke-linecap="round" opacity=".9"/><circle cx="{ox}" cy="{oy+L1}" r="6" fill="#1c1c24" stroke="#ffd23f" stroke-width="2.5"/>'
    return shape,mesh,handles,bonesl,(ex,ey)
shape,mesh,handles,bl,(ex,ey)=bentarm(300,60,170,160,-70,55,34,2,8,4)
b5=f'''<div class="win">{title("hero · arm_r")}{steps(4,{0,1,2,3})}
<div class="stage"><svg viewBox="40 20 560 440" style="position:absolute;left:0;top:0;width:100%;height:100%">
 <path d="{shape}" fill="#e0574f" stroke="#1c1c24" stroke-width="5" stroke-linejoin="round"/>{mesh}{bl}{handles}
 <circle cx="{ex:.1f}" cy="{ey:.1f}" r="22" fill="#f4d5be" stroke="#1c1c24" stroke-width="5"/></svg>
 <div class="tools"><span class="on" title="Mesh">▦</span><span title="Zone handles">⇕</span><span title="Test bend">🦴</span></div>
 <div class="tag" style="left:600px;top:160px">Yellow bars = where the bend starts and ends: drag them along the arm. Outside the bars the arm stays rigid - no extra points there</div>
 <div class="tag" style="left:620px;top:420px">Dense mesh only in the bend zone (bright), a few points elsewhere (faint)</div>
 <div style="position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:10px;align-items:center;padding:7px 12px;background:#202128ee;border:1px solid var(--line);border-radius:8px;color:var(--text);width:460px"><b style="white-space:nowrap">Test bend</b><div class="slider" style="flex:1"><i style="width:47%"></i><b style="left:45%"></b></div><em style="font-style:normal">70°</em><span class="btn sm">▶ Wave</span></div></div>
<div class="side">
 <div class="card"><h4>Bend shape <span class="q">?</span></h4><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
  {''.join(f'<div class="card" style="padding:6px;align-items:center;gap:3px;{"border:2px solid var(--accent);background:#1e2633" if on else ""}"><svg width="70" height="46"><path d="{d}" fill="none" stroke="#e0574f" stroke-width="9" stroke-linecap="round" stroke-linejoin="{lj}"/></svg><b style="font-size:11.5px">{nm}</b></div>' for nm,d,lj,on in [("Elbow","M14 6 L14 30 L56 38","miter",False),("Round","M14 6 L14 24 Q14 38 30 38 L58 38","round",True),("Rubber","M12 6 Q12 40 60 38","round",False)])}</div></div>
 <div class="card"><h4>Bend zone</h4>
  <div class="row"><span>Above joint</span><div class="sv"><div class="slider"><i style="width:35%"></i><b style="left:33%"></b></div><em>35%</em></div></div>
  <div class="row hover"><span>Below joint</span><div class="sv"><div class="slider"><i style="width:35%"></i><b style="left:33%"></b></div><em>35%</em></div></div>
  <div class="row"><span>Smoothness</span><div class="sv"><div class="slider"><i style="width:80%"></i><b style="left:78%"></b></div><em>0.80</em></div></div>
  <div class="row"><span>Keep thickness</span><div class="sv"><div class="slider"><i style="width:100%"></i><b style="left:94%"></b></div><em>100%</em></div></div></div>
 <div class="card"><h4>Mesh points</h4>
  <div class="row"><span>In the bend</span><div class="sv"><div class="slider"><i style="width:70%"></i><b style="left:68%"></b></div><em>8</em></div></div>
  <div class="row"><span>Elsewhere</span><div class="sv"><div class="slider"><i style="width:20%"></i><b style="left:18%"></b></div><em>2</em></div></div>
  <div class="row"><span>Across</span><div class="sv"><div class="slider"><i style="width:40%"></i><b style="left:38%"></b></div><em>4</em></div></div>
  <label class="chk"><i>✓</i> Show mesh on the canvas too</label></div>
</div>
{foot('<span class="dim">arm_r · bends over Upper arm R + Forearm R</span>')}</div>'''
open('m5.html','w').write(page(b5))
# ---------------- 7 Main canvas modes (Object / Edit / Pose)
def side_panel(mode):
    seg=f'<div class="seg" style="width:100%;display:grid;grid-template-columns:1fr 1fr 1fr">{"".join(f"<span class=\'{"on" if m==mode else ""}\' style=\'text-align:center\'>{ic} {m}</span>" for m,ic in [("Object","⬚"),("Edit","✎"),("Pose","🦴")])}</div>'
    if mode=='Object': cards='''<div class="card"><h4>hero</h4><div class="row"><span>Size</span><div class="sv"><div class="slider"><i style="width:50%"></i><b style="left:48%"></b></div><em>100%</em></div></div><div class="row"><span>Opacity</span><div class="sv"><div class="slider"><i style="width:100%"></i><b style="left:94%"></b></div><em>100</em></div></div><span class="btn">🦴 Character Editor…</span></div>
<div class="card"><h4>Turn</h4><div class="dim">Body and head turn widgets show on the canvas when selected.</div></div>
<div class="card"><h4>Props in hands</h4><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px"><span class="btn sm">☕ Cup</span><span class="btn sm">📱 Phone</span><span class="btn sm">⚔ Sword</span><span class="btn sm">🧹 Broom</span><span class="btn sm">📖 Book</span><span class="btn sm">＋ Mine</span></div></div>'''
    elif mode=='Edit': cards='''<div class="card"><h4>Part</h4><div style="display:flex;flex-wrap:wrap;gap:5px">'''+''.join(f'<span class="btn sm" style="{"background:#1e2633;border-color:var(--accent)" if n=="torso" else ""}">{n}</span>' for n in ['head','torso','arm_l','arm_r','hand_l','leg_l','leg_r','…'])+'''</div></div>
<div class="card"><h4>Edit torso</h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:5px"><span class="btn sm" style="background:var(--accent);color:#fff">◇ Points</span><span class="btn sm">✒ Pen</span><span class="btn sm">🖌 Add detail</span><span class="btn sm">💧 Liquify</span></div><div class="row"><span>Fill</span><span class="btn" style="justify-content:flex-start"><i style="width:14px;height:14px;background:#e0574f;border-radius:3px;display:inline-block"></i> #E0574F</span></div><div class="row"><span>Line</span><span class="btn" style="justify-content:flex-start">3 px · #1C1C24</span></div></div>
<div class="card"><h4>Details on torso</h4><div class="dim">Buttons, pockets, stripes you draw here belong to the torso and move with it.</div><div class="btn" style="justify-content:flex-start">≡ zip line</div><div class="btn" style="justify-content:flex-start">≡ pocket</div></div>'''
    else: cards='''<div class="card"><h4>Pose</h4><div style="display:grid;grid-template-columns:1fr 1fr;gap:5px"><span class="btn sm pri">◆ Key pose</span><span class="btn sm">↺ Rest pose</span><span class="btn sm">⇋ Mirror</span><span class="btn sm">Auto-key ○</span></div></div>
<div class="card"><h4>Pose library <span class="dim small" style="font-weight:500">665</span></h4><div class="seg"><span class="on">Poses</span><span>Animations</span></div><span class="btn" style="justify-content:flex-start;color:var(--dim)">🔍 walk, sit, wave…</span><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px">'''+''.join(f'<div style="height:44px;background:#f4f1ea;border-radius:5px;display:flex;align-items:center;justify-content:center"><svg width="30" height="40">{stickfig(15,22,0.42,"person")}</svg></div>' for _ in range(8))+'''</div></div>
<div class="card"><h4>3D pose</h4><div class="dim">The 3D pose widget (later) drives the bones and both turn views.</div></div>'''
    return f'<div style="width:300px;display:flex;flex-direction:column;gap:10px">{seg}{cards}</div>'
def canvas(mode):
    if mode=='Object': body=f'<g>{art}</g><rect x="112" y="-4" width="176" height="414" fill="none" stroke="#ffd23f" stroke-width="2.5"/><g transform="translate(300,40)"><rect width="120" height="80" rx="8" fill="#202128" stroke="#363842"/>'+''.join(f'<circle cx="{18+i*21}" cy="{22+j*24}" r="7" fill="{"#ffd23f" if (i,j)==(2,1) else "#2e2e35"}" stroke="#d9d9e0" stroke-width="1"/>' for i in range(5) for j in range(3))+'</g>'
    elif mode=='Edit': body=f'<g opacity=".25">{art}</g>{G["torso"]}<rect x="146" y="96" width="108" height="112" rx="22" fill="none" stroke="#4c9dff" stroke-width="1.5"/>'+''.join(f'<rect x="{x-3}" y="{y-3}" width="6" height="6" fill="#fff" stroke="#4c9dff" stroke-width="1.5"/>' for x,y in [(168,96),(232,96),(254,118),(254,186),(232,208),(168,208),(146,186),(146,118)])
    else: body=f'<g opacity=".9">{art}</g>{bonesvg(w=3)}<circle cx="134" cy="252" r="8" fill="none" stroke="#ff7a45" stroke-width="2.5"/><circle cx="266" cy="252" r="8" fill="none" stroke="#3d9bff" stroke-width="2.5"/><rect x="194" y="194" width="12" height="12" fill="#fff" stroke="#1c1c24" stroke-width="2"/>'
    return f'<svg viewBox="60 -20 380 440" width="300" height="350" style="background:#ece6d8;border-radius:8px">{body}</svg>'
cols=''
for m,desc in [('Object','The whole character, no bones: move, size, turn, props.'),('Edit','One part at a time: its points, its colour, details drawn on it. Other parts faded.'),('Pose','Bones, IK handles, keys, the pose & animation library.')]:
    cols+=f'<div style="display:flex;flex-direction:column;gap:10px;align-items:center"><div style="font-size:17px;font-weight:700">{m} mode</div><div class="dim" style="text-align:center;max-width:300px;min-height:36px">{desc}</div>{canvas(m)}{side_panel(m)}</div>'
b7=f'<div style="position:absolute;left:24px;top:16px;right:24px;display:flex;flex-direction:column;gap:12px"><div style="font-size:20px;font-weight:700">Character mode on the canvas: Object · Edit · Pose (like Blender) <span class="dim" style="font-size:13px;font-weight:500">— Tab switches Object ↔ Edit, Ctrl+Tab = Pose</span></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px">{cols}</div></div>'
open('m7.html','w').write(page(b7,1600,1180))
# ---------------- 6 360 views restyled (body only)
grid=''
cols5=[('Side L',-90),('¾ L',-45),('Front',0),('¾ R',45),('Side R',90)]
for ri,rn in enumerate(['Up','Level','Down']):
    for ci,(l,a) in enumerate(cols5):
        x=46+ci*52; y=40+ri*48; on=(ri==1 and ci==3); drawn=(ri==1 and ci in (0,2,4)) or (ri==0 and ci==2)
        grid+=f'<circle cx="{x}" cy="{y}" r="12" fill="{"#ffd23f" if on else ("#4c9dff" if drawn else "#2e2e35")}" stroke="#d9d9e0" stroke-width="1.3"/>'
    grid+=f'<text x="6" y="{44+ri*48}" font-size="10" fill="#9b9dab">{rn}</text>'
for ci,(l,a) in enumerate(cols5): grid+=f'<text x="{46+ci*52}" y="182" font-size="10" fill="#9b9dab" text-anchor="middle">{l}</text>'
three=''.join(f'<g transform="translate({dx},0)">{G[n]}</g>' for n,dx in [('leg_r',8),('leg_l',-6),('foot_r',14),('foot_l',8),('arm_r',22),('torso',0),('hand_r',22),('scarf',10),('arm_l',-26),('hand_l',-28)])
b6=f'''<div class="win">{title("hero · body views")}{steps(5,{0,1,2,3,4})}
<div class="stage"><svg viewBox="60 -10 280 420" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);height:620px"><g opacity=".22">{art}</g>{three}<g opacity=".45">{G["head"]}</g>
<rect x="114" y="100" width="44" height="140" fill="none" stroke="#4c9dff" stroke-width="2" stroke-dasharray="5 3"/></svg>
 <div class="tools"><span class="on">⤢</span><span>▦</span><span>✎</span><span>👁</span></div>
 <div class="tag" style="left:640px;top:60px">🔒 The head is not here: it has its own rig and turn widget (Face rig)</div></div>
<div class="side"><div class="card"><h4>Body view <span class="q">?</span></h4><svg width="290" height="192" style="background:#16171b;border-radius:8px">{grid}</svg><div style="display:flex;gap:5px;flex-wrap:wrap"><span class="btn sm pri">Show base model</span><span class="btn sm">⇋ Mirror L↔R</span><span class="btn sm">⟲ Back</span></div></div>
<div class="card"><h4>arm_r <span class="dim small" style="font-weight:500">· ¾ R</span></h4><div class="row"><span>Move</span><span style="display:flex;gap:6px"><span class="btn sm">x 22</span><span class="btn sm">y 0</span></span></div><div class="row hover"><span>Scale</span><div class="sv"><div class="slider"><i style="width:50%"></i><b style="left:48%"></b></div><em>100%</em></div></div><div class="row"><span>Turn</span><div class="sv"><div class="slider"><i style="width:50%"></i><b style="left:48%"></b></div><em>0°</em></div></div><div style="display:flex;gap:6px"><span class="btn sm">▦ Warp</span><span class="btn sm">✎ Points</span><span class="btn sm">Reset view</span></div></div>
<div class="card"><h4>Layer in this view</h4><div style="display:flex;gap:6px"><span class="btn sm">▲ To front</span><span class="btn sm">▼ To back</span></div></div></div>
{foot('<span class="btn">Copy view → neighbours</span>','<span class="btn">Cancel</span><span class="btn">◀ Back</span><span class="btn pri">Done ✓</span>')}</div>'''
open('m6.html','w').write(page(b6))
print("ok")

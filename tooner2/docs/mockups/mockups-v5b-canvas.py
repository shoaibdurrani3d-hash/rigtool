# V5.1 mockup (TOONER2_FEATURE_PLAN.md section 9, "V5.1 plan"): 3D Motion on the MAIN canvas - the 3D widget floats on the canvas, the
# settings live in the right sidebar, the main timeline holds several motions / poses (bands), the keyable 3D camera, the Pose tab
# (pose with the widget: FK / IK, the pose library), Motion record (bone drags keyed while it plays), and true 3D views (a pose aimed at
# the camera no longer collapses seen from the front). The figures are a 3D dummy projected per view (the same maths the plan uses).
# python3 mockups-v5b-canvas.py -> m13.html (render at 1600 x 1530)
import os, math
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-v5-motion3d.py')
code = open(SRC).read(); exec(code[:code.index('TH = 45; J = walk(0.18)')])

# ---- poses (3D joints, y down, z = toward the front) ----
def pose(arms='down', t=0.0):
    J = walk(t)
    def arm(sd, el, hd): sx = -1 if sd == 'R' else 1; sh = J['sh' + sd]; J['el' + sd] = (sh[0] + sx * el[0], sh[1] + el[1], el[2]); J['hand' + sd] = (J['el' + sd][0] + sx * hd[0], J['el' + sd][1] + hd[1], J['el' + sd][2] + hd[2])
    if arms == 'guard': arm('R', (4, 26, 22), (-8, -26, 16)); arm('L', (4, 28, 16), (-6, -28, 20))
    elif arms == 'victory': arm('R', (14, -30, 4), (6, -30, 2)); arm('L', (14, -30, 4), (6, -30, 2))
    elif arms == 'wave': arm('R', (16, -22, 6), (2, -32, 4))
    elif arms == 'think': arm('R', (6, 30, 14), (-12, -24, 10))
    elif arms == 'point': arm('R', (6, 8, 34), (2, 2, 30))
    elif arms == 'hips': arm('R', (16, 20, -6), (-14, 14, 0)); arm('L', (16, 20, -6), (-14, 14, 0))
    return J
def collapse(J):      # what the 2-angle blend shows at the front / back today: the forward part of each arm drops away
    K = dict(J)
    for sd in 'RL':
        sh = J['sh' + sd]; sx = -1 if sd == 'R' else 1; K['el' + sd] = (sh[0] + sx * 3, sh[1] + 36, 0); K['hand' + sd] = (sh[0] + sx * 4, sh[1] + 68, 0)
    return K
TH = 40; JG = pose('guard', 0.05)
S3 = lambda p, w=330, h=230, sc=0.82: (w * 0.48 + (p[0] * math.cos(R(-35)) + p[2] * math.sin(R(-35))) * sc, h * 0.72 + (p[1] * 0.92 + (-p[0] * math.sin(R(-35)) + p[2] * math.cos(R(-35))) * 0.34) * sc)
row = lambda l, p, v, hov=False: f'<div class="row{" hover" if hov else ""}"><span>{l}</span><div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p-2}%"></b></div><em>{v}</em></div></div>'
chk = lambda l, on=True, note='': f'<div class="chk"><i class="{"" if on else "off"}">{"✓" if on else ""}</i><span>{l}</span>{f"<span class=dim small style=margin-left:auto>{note}</span>" if note else ""}</div>'
seg = lambda items, on: '<span class="seg">' + ''.join(f'<span class="{"on" if i == on else ""}">{t}</span>' for i, t in enumerate(items)) + '</span>'

# ---- the main canvas: the character at the projection angle, the 3D widget floating on it ----
x0, y0, KC = 600, 590, 1.62
P2 = lambda n: (x0 + proj(JG[n], TH)[0] * KC, y0 + proj(JG[n], TH)[1] * KC)
hl = ''.join(f'<line x1="{P2(a)[0]:.1f}" y1="{P2(a)[1]:.1f}" x2="{P2(b)[0]:.1f}" y2="{P2(b)[1]:.1f}" stroke="#ff9f1a" stroke-width="7" stroke-linecap="round" opacity=".55"/>' for a, b in (('shR', 'elR'), ('elR', 'handR')))
hand2 = P2('handR')
canvas_svg = f'''<svg width="100%" height="100%" viewBox="0 0 940 650" style="position:absolute;inset:0">
 <line x1="0" y1="{y0}" x2="940" y2="{y0}" stroke="#c9bfa9" stroke-width="2"/>{toon(JG, TH, x0, y0, KC)}{hl}
 <circle cx="{hand2[0]:.1f}" cy="{hand2[1]:.1f}" r="15" fill="none" stroke="#ff9f1a" stroke-width="3"/><circle cx="{hand2[0]:.1f}" cy="{hand2[1]:.1f}" r="5" fill="#ff9f1a"/>
 <path d="M{hand2[0] + 22:.0f} {hand2[1] - 8:.0f} q 40 -30 70 -6" fill="none" stroke="#ff9f1a" stroke-width="2.5" stroke-dasharray="5 4" marker-end="url(#ah)"/>
 <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="#ff9f1a"/></marker></defs></svg>'''
hw = S3(JG['handR']); ew = S3(JG['elR']); sw_ = S3(JG['shR'])
widget = f'''<div style="position:absolute;left:14px;bottom:14px;background:#1b1c21f2;border:1px solid var(--line);border-radius:10px;padding:6px 8px;box-shadow:0 10px 28px #0008;z-index:4">
 <div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;cursor:move">⠿ 3D widget <span class="dim small" style="font-weight:500">drag a joint = pose it · drag 🎥 = the projection</span>
  <span style="margin-left:auto;display:flex;gap:4px"><span class="btn sm" style="background:#2a3550;border-color:var(--accent)">IK</span><span class="btn sm">FK</span><span class="btn sm">⟳</span><span class="btn sm">▾</span><span class="btn sm">✕</span></span></div>
 <svg width="330" height="230" style="position:absolute;left:8px;top:30px;pointer-events:none"><circle cx="{hw[0]:.1f}" cy="{hw[1]:.1f}" r="11" fill="none" stroke="#ff9f1a" stroke-width="3"/><line x1="{sw_[0]:.1f}" y1="{sw_[1]:.1f}" x2="{ew[0]:.1f}" y2="{ew[1]:.1f}" stroke="#ff9f1a" stroke-width="6" opacity=".45"/><line x1="{ew[0]:.1f}" y1="{ew[1]:.1f}" x2="{hw[0]:.1f}" y2="{hw[1]:.1f}" stroke="#ff9f1a" stroke-width="6" opacity=".45"/></svg>
 {view3d(JG, TH)}</div>'''
recbar = '''<div style="position:absolute;left:50%;transform:translateX(-50%);top:10px;display:flex;align-items:center;gap:8px;padding:5px 10px;background:#2a1215ee;border:1px solid #ff5a5a;border-radius:8px;z-index:4;color:#ffd0d0;font-weight:700;font-size:12px">
 <span style="width:10px;height:10px;border-radius:50%;background:#ff3b3b;box-shadow:0 0 8px #ff3b3b"></span> REC 0.5× · Hand R (IK) · frame 72 <span class="btn sm" style="margin-left:6px">■ Stop</span></div>'''
canvas = f'''<div class="stage" style="margin:10px;position:relative">{canvas_svg}{recbar}{widget}
 <div class="tag" style="right:14px;top:58px;max-width:250px">One canvas: the motion plays HERE, on the main timeline - no second canvas, no window</div>
 <div class="tag" style="right:14px;top:118px;max-width:250px">Recording: drag the hand while it plays - the arm (IK) is keyed on every frame you hold it</div>
 <div class="tag" style="left:530px;bottom:24px;max-width:250px">The 3D widget floats on the canvas: drag ⠿ to move it, ▾ folds it, ✕ leaves 3D Motion</div></div>'''

# ---- the sidebar: 3D Motion panel, Pose tab ----
tabs = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:3px">' + ''.join(f'<span class="btn sm" style="{"background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600" if t == "Pose" else ""}">{t}</span>' for t in ('Motions', 'Pose', 'Projection', 'Motion', 'Body', 'Camera')) + '</div>'
pthumb = lambda J, nm, on=False: f'<div style="display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px;border-radius:6px;background:{"#1f3550" if on else "#1a1a1f"};{"outline:2px solid var(--accent)" if on else ""}"><svg width="62" height="70" viewBox="-60 -230 120 240" style="background:#ece6d8;border-radius:5px">{toon(J, 30, 0, 0, 1.0)}</svg><span style="font-size:10.5px">{nm}</span></div>'
poses = [(pose('guard'), 'Guard', True), (pose('victory'), 'Victory'), (pose('wave'), 'Wave'), (pose('think'), 'Think'), (pose('point'), 'Point'), (pose('hips'), 'Hands on hips')]
side = f'''<div class="side" style="gap:8px">
 <div style="display:flex;align-items:center;gap:6px"><b style="font-size:14px">🎥 3D Motion</b><span class="dim small">hero</span><span class="btn sm" style="margin-left:auto">? Guide</span><span class="btn sm">✕</span></div>{tabs}
 <div class="card"><h4>Pose with the widget <span class="q">?</span></h4>
  <div class="row"><span>Drag</span>{seg(["IK hands / feet", "FK one bone"], 0)}</div>{chk("Auto key", True, "keys the pose at the playhead")}
  <div style="display:flex;gap:5px;flex-wrap:wrap"><span class="btn sm pri">◆ Key pose</span><span class="btn sm">⇋ Mirror</span><span class="btn sm">Copy</span><span class="btn sm">Paste</span><span class="btn sm">↺ Reset bone</span></div></div>
 <div class="card" style="border-color:#ff5a5a88"><h4>Motion record <span class="q">?</span></h4>
  <div style="display:flex;gap:6px;align-items:center"><span class="btn sm" style="background:#ff3b3b;border-color:#ff3b3b;color:#fff;font-weight:700">● Record</span>{seg(["0.25×", "0.5×", "1×"], 1)}</div>
  {chk("1 s count-in", True)}{chk("Loop the range", True, "drag another bone each pass")}{row("Reduce keys", 60, "60%")}</div>
 <div class="card"><h4>Pose library <span class="dim small" style="font-weight:500">665 + Mine</span></h4>
  <div style="background:#1a1a1f;border:1px solid var(--line);border-radius:6px;padding:5px 8px;color:var(--dim)">🔍 guard, wave, sit…</div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px">{"".join(pthumb(*q) for q in poses)}</div>
  <div style="display:flex;gap:6px"><span class="btn sm">💾 Save pose</span><span class="dim small" style="margin-left:auto;align-self:center">click = keyed at the playhead</span></div></div></div>'''

# ---- the main timeline: motions as bands, the 3D camera keys, recorded bones ----
fr = 120; px = lambda f: 170 + f * 9.3
ruler = ''.join(f'<span style="position:absolute;left:{px(f) - 6:.0f}px;top:2px;font-size:10px;color:var(--faint)">{f}</span>' for f in range(0, fr + 1, 12))
band = lambda f0, f1, l, c, on=False: f'<span style="position:absolute;left:{px(f0):.0f}px;width:{px(f1) - px(f0):.0f}px;top:3px;height:19px;border-radius:5px;background:{c};font-size:10.5px;font-weight:600;color:#111;padding:2px 7px;overflow:hidden;white-space:nowrap;{"outline:2px solid #fff;" if on else ""}">{l}</span>'
dia = lambda f, c='#ffd23f', lab='': f'<i style="position:absolute;left:{px(f) - 6:.0f}px;top:7px;width:11px;height:11px;background:{c};transform:rotate(45deg);border:1px solid #111"></i>' + (f'<span style="position:absolute;left:{px(f) + 9:.0f}px;top:5px;font-size:10px;color:#ffe9a8">{lab}</span>' if lab else '')
ticks = lambda f0, f1, c: ''.join(f'<i style="position:absolute;left:{px(f):.0f}px;top:9px;width:2px;height:8px;background:{c}"></i>' for f in range(f0, f1 + 1, 2))
trow = lambda name, inner, sub=False, on=False: f'<div style="position:relative;height:25px;border-bottom:1px solid #2c2e36;{"background:#1f2a3d;" if on else ""}"><span style="position:absolute;left:{18 if sub else 8}px;top:5px;font-size:11.5px;{"color:var(--dim)" if sub else "font-weight:700"}">{name}</span>{inner}</div>'
camcurve = f'<svg style="position:absolute;left:0;top:0" width="1400" height="25"><path d="M{px(0):.0f} 18 C{px(20):.0f} 18 {px(28):.0f} 6 {px(48):.0f} 6" stroke="#ffd23f88" stroke-width="2" fill="none"/></svg>'
timeline = f'''<div style="grid-column:1/4;border-top:1px solid var(--line);background:var(--panel2);position:relative;padding:0 10px">
 <div style="position:relative;height:20px">{ruler}</div>
 {trow("hero", band(0, 48, "🎥 Walk · 45° → -90°", "#8fd19e") + band(56, 96, "🎥 Fight Idle · -90°", "#ffb04d", True) + band(104, 112, "Pose: Victory", "#c6a8ff"))}
 {trow("3D camera", camcurve + dia(0, lab="45°") + dia(48, lab="-90°") + dia(56) + dia(96), True)}
 {trow("Upper arm R · recorded", ticks(64, 84, "#ff8a8a"), True, True)}
 {trow("Forearm R · recorded", ticks(64, 84, "#ff8a8a"), True, True)}
 <i style="position:absolute;left:{px(72) + 10:.0f}px;top:0;bottom:0;width:2px;background:#ff5a5a"></i>
 <span style="position:absolute;left:{px(64) + 10:.0f}px;top:1px;font-size:10px;font-weight:700;color:#ff8a8a">● REC</span></div>'''
modes = ''.join(f'<span class="btn sm" style="{"background:var(--accent);border-color:var(--accent);color:#fff" if m == "☺ Character" else ""}">{m}</span>' for m in ('▲ Environment', '☀ Look & Light', '☺ Character', '▶ Animate', '✦ VFX', '◎ Camera', '⇪ Export'))
win = f'''<div class="win" style="height:930px;grid-template-rows:40px 1fr 168px;grid-template-columns:44px 1fr 380px">
 <div class="title" style="grid-column:1/4;gap:8px"><b>Tooner 2</b>{modes}<span class="seg" style="margin-left:14px"><span>Object</span><span>Edit</span><span class="on">Pose</span></span><div class="r"><span class="btn sm">⏮</span><span class="btn sm pri">▶</span><span class="btn sm">🔁</span><span class="dim">frame 72 / 120</span></div></div>
 <div style="border-right:1px solid var(--line)"></div>{canvas}{side}{timeline}</div>'''

# ---- the other tabs: Motions (add at the playhead, a band's settings), Projection with the keyable camera ----
lib = ''.join(f'<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:7px;{"background:#1f3550;outline:2px solid #4c9dff" if on else "background:#1a1a1f"}"><svg width="30" height="36" viewBox="-60 -230 120 240" style="background:#ece6d8;border-radius:5px">{toon(walk(0.1 + i * 0.13), 90, 0, 0, 1.0)}</svg><div style="display:flex;flex-direction:column"><b style="font-size:12px">{n}</b><span class="dim small">{c}</span></div></div>' for i, (n, c, on) in enumerate([('Walk', 'Locomotion · 24 f', False), ('Fight Idle (Bounce)', 'Action & Fight · 16 f', True), ('Run', 'Locomotion · 16 f', False), ('Jump (In Place)', 'Action & Fight · 36 f', False)]))
motions = f'''<div class="card" style="width:372px"><h4>Motions tab <span class="dim small" style="font-weight:500">editing the band "Fight Idle"</span></h4>
 <div style="background:#1a1a1f;border:1px solid var(--line);border-radius:6px;padding:5px 8px;color:var(--dim)">🔍 walk, run, fight…</div>{lib}
 <div class="row"><span>Band</span><span>frames 56 - 96 · 2 loops</span></div>{row("Blend in / out", 30, "6 f")}
 <div style="display:flex;gap:6px"><span class="btn sm pri">＋ Add at playhead</span><span class="btn sm">✕ Remove band</span><span class="btn sm" style="margin-left:auto">📂 BVH…</span></div>
 <div class="dim small">Click a band on the timeline: its settings come back here and change it live (only that band is re-made)</div></div>'''
projtab = f'''<div class="card" style="width:372px"><h4>Projection tab <span class="dim small" style="font-weight:500">the camera is keyable</span></h4>
 <div style="display:flex;justify-content:center">{dial(-62)}</div>
 <div class="row"><span>Angle <b style="color:#ffd23f">◆</b></span><div class="sv"><div class="slider"><i style="width:33%"></i><b style="left:31%"></b></div><em>-62°</em></div></div>
 <div class="dim small">◆ = a key at the playhead (row "3D camera"): 45° at frame 0 and -90° at 48 = the camera orbits while he walks; every frame is projected at its angle</div>
 {chk("Turn with the motion", True, "views switch")}{chk("Lock to hip", False, "no broken spins")}</div>'''
# ---- true 3D views ----
names = [(0, 'Front'), (45, '¾ R'), (90, 'Side R'), (135, '¾ back'), (180, 'Back')]
def strip(fn, y):
    return ''.join(f'<g>{toon(fn(a), a, 90 + i * 130, y, 0.78)}</g>' for i, (a, l) in enumerate(names))
now = strip(lambda a: collapse(JG) if a in (0, 180) else JG, 210); new = strip(lambda a: JG, 440)
labels = ''.join(f'<text x="{90 + i * 130}" y="470" font-size="12" font-weight="700" text-anchor="middle" fill="#333">{l}</text><text x="{90 + i * 130}" y="484" font-size="10.5" text-anchor="middle" fill="#666">{a}°</text>' for i, (a, l) in enumerate(names))
true3d = f'''<div class="card" style="width:700px"><h4>True 3D views <span class="dim small" style="font-weight:500">Fight Idle's guard at every view - fixes "hands and legs cutting out on rotation"</span></h4>
 <svg width="676" height="496" style="background:#ece6d8;border-radius:8px"><text x="12" y="22" font-size="12" font-weight="700" fill="#b03030">Now: a blend of two angles - the guard (aimed at the camera) collapses at the front / back</text>
 <line x1="10" y1="212" x2="666" y2="212" stroke="#c9bfa9" stroke-width="2"/>{now}<rect x="30" y="34" width="120" height="186" fill="none" stroke="#e2574c" stroke-width="2" stroke-dasharray="6 4" rx="8"/><rect x="550" y="34" width="120" height="186" fill="none" stroke="#e2574c" stroke-width="2" stroke-dasharray="6 4" rx="8"/>
 <text x="12" y="252" font-size="12" font-weight="700" fill="#2a7a3a">V5.1: each bone's 3D direction, turned by the view and projected</text>
 <line x1="10" y1="442" x2="666" y2="442" stroke="#c9bfa9" stroke-width="2"/>{new}{labels}</svg></div>'''
lower = f'<div style="position:absolute;left:24px;top:972px;display:flex;gap:12px;align-items:flex-start">{motions}{projtab}{true3d}</div>'
body = f'<style>.seg span{{white-space:nowrap}}</style><div style="position:absolute;left:24px;top:-2px;font-size:20px;font-weight:700">V5.1 · 3D Motion on the canvas - make poses &amp; motions, record bone drags, keyable camera, true 3D views</div><div style="position:absolute;left:0;top:14px">{win}</div>{lower}'
open('m13.html', 'w').write(page(body, 1600, 1530))
print('ok')

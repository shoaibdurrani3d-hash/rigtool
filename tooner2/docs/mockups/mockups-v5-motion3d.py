# V5 mockup (TOONER2_FEATURE_PLAN.md section 9, "V5 plan": 3D Motion -> 2D, Cartoon Animator's "Import 3D Motion"): the window (motion
# list, the 2D character playing it live, the 3D view with the projection camera on a ring, transport, the Projection tab), the other
# tabs (Motion, Body, Camera), and what it makes: one motion at every angle, a side-scroller with camera tracking, Z-axis depth.
# The figures are a 3D walk dummy projected at each camera angle (the same maths the panel uses). python3 mockups-v5-motion3d.py ->
# m11.html (render at 1600 x 1560)
import os, math
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-character-v2.py')
code = open(SRC).read(); exec(code[:code.index('# ---------------- 1 Import')])

R = math.radians
# ---- a 3D walk dummy (x = its left -> right is -x, y down, z = forward) ----
def walk(t):
    ph = 2 * math.pi * t; J = {}
    J['hip'] = (0, -96, 0); J['chest'] = (0, -150, 0); J['neck'] = (0, -160, 0); J['head'] = (0, -180, 2)
    for side, sx, off in (('R', -1, 0), ('L', 1, math.pi)):
        a = R(26) * math.sin(ph + off); k = R(12 + 34 * max(0, -math.cos(ph + off)))
        h = (sx * 11, -96, 0); kn = (h[0], h[1] + 48 * math.cos(a), 48 * math.sin(a)); s = a - k
        an = (h[0], kn[1] + 46 * math.cos(s), kn[2] + 46 * math.sin(s)); ft = (an[0], an[1] + 3, an[2] + 15)
        J['hip' + side], J['knee' + side], J['ankle' + side], J['toe' + side] = h, kn, an, ft
        sw = -R(24) * math.sin(ph + off); sh = (sx * 21, -146, 0); el = (sh[0] + sx * 2, sh[1] + 36 * math.cos(sw), 36 * math.sin(sw))
        f = sw + R(22); hd = (el[0], el[1] + 32 * math.cos(f), el[2] + 32 * math.sin(f))
        J['sh' + side], J['el' + side], J['hand' + side] = sh, el, hd
    low = max(p[1] for k, p in J.items() if k.startswith(('ankle', 'toe')))
    return {k: (p[0], p[1] - low - 2, p[2]) for k, p in J.items()}
def proj(p, th):      # the projection camera at angle th: 0 = front, 90 = side R (forward = right), 180 = back
    c, s = math.cos(R(th)), math.sin(R(th)); return (p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c)
def toon(J, th, x0, y0, k=1.0, flip=False):      # the 2D cartoon person drawn from the projected joints (far parts first)
    P = {n: proj(p, th) for n, p in J.items()}; f = -1 if flip else 1
    X = lambda n: x0 + f * P[n][0] * k; Y = lambda n: y0 + P[n][1] * k; D = lambda n: P[n][2]
    L = lambda a, b, col, w: f'<path d="M{X(a):.1f} {Y(a):.1f} L{X(b):.1f} {Y(b):.1f}" stroke="#2a2a30" stroke-width="{(w + 5) * k:.1f}" stroke-linecap="round"/><path d="M{X(a):.1f} {Y(a):.1f} L{X(b):.1f} {Y(b):.1f}" stroke="{col}" stroke-width="{w * k:.1f}" stroke-linecap="round"/>'
    items = []
    for sd in 'RL':
        items.append((sum(D(n) for n in ('hip' + sd, 'knee' + sd, 'ankle' + sd)) / 3, L('hip' + sd, 'knee' + sd, '#3a5a9a', 13) + L('knee' + sd, 'ankle' + sd, '#3a5a9a', 12) + L('ankle' + sd, 'toe' + sd, '#2a2a30', 8)))
        items.append((sum(D(n) for n in ('sh' + sd, 'el' + sd, 'hand' + sd)) / 3 + 0.01, L('sh' + sd, 'el' + sd, '#e2574c', 11) + L('el' + sd, 'hand' + sd, '#e2574c', 10) + f'<circle cx="{X("hand" + sd):.1f}" cy="{Y("hand" + sd):.1f}" r="{6.5 * k:.1f}" fill="#f5d0b0" stroke="#2a2a30" stroke-width="{2.2 * k:.1f}"/>'))
    w = (44 * abs(math.cos(R(th))) + 30 * abs(math.sin(R(th)))) * k
    body = f'<rect x="{X("hip") - w / 2:.1f}" y="{Y("chest") - 6 * k:.1f}" width="{w:.1f}" height="{(Y("hip") - Y("chest") + 14 * k):.1f}" rx="{12 * k:.1f}" fill="#e2574c" stroke="#2a2a30" stroke-width="{2.5 * k:.1f}"/><rect x="{X("neck") - 13 * k:.1f}" y="{Y("neck") - 3 * k:.1f}" width="{26 * k:.1f}" height="{7 * k:.1f}" rx="{3 * k:.1f}" fill="#f2c230" stroke="#2a2a30" stroke-width="{2 * k:.1f}"/>'
    front = math.cos(R(th)) > -0.25; ex = f * 8 * math.sin(R(th)) * k; hx, hy = X('head'), Y('head')
    face = (f'<circle cx="{hx - 6 * k * max(0.3, math.cos(R(th))) + ex:.1f}" cy="{hy:.1f}" r="{2.4 * k:.1f}" fill="#2a2a30"/><circle cx="{hx + 6 * k * max(0.3, math.cos(R(th))) + ex:.1f}" cy="{hy:.1f}" r="{2.4 * k:.1f}" fill="#2a2a30"/>'
            f'<path d="M{hx - 5 * k + ex:.1f} {hy + 8 * k:.1f} q{5 * k:.1f} {4 * k:.1f} {10 * k:.1f} 0" stroke="#2a2a30" stroke-width="{1.8 * k:.1f}" fill="none"/>') if front else ''
    head = f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="{19 * k:.1f}" fill="#f5d0b0" stroke="#2a2a30" stroke-width="{2.5 * k:.1f}"/>' + (f'<path d="M{hx - 19 * k:.1f} {hy - 2 * k:.1f} a{19 * k:.1f} {19 * k:.1f} 0 0 1 {38 * k:.1f} 0 q{-8 * k:.1f} {-8 * k:.1f} {-19 * k:.1f} {-6 * k:.1f} q{-11 * k:.1f} {-2 * k:.1f} {-19 * k:.1f} {6 * k:.1f}z" fill="#7a4a24" stroke="#2a2a30" stroke-width="{2 * k:.1f}"/>' if front else f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="{19 * k:.1f}" fill="#7a4a24" stroke="#2a2a30" stroke-width="{2.5 * k:.1f}"/>') + face
    items.append((0.0, body)); items.append((0.5 if front else -0.5, head))
    shadow = f'<ellipse cx="{x0:.1f}" cy="{y0 + 2 * k:.1f}" rx="{34 * k:.1f}" ry="{6 * k:.1f}" fill="#0002"/>'
    return shadow + ''.join(s for _, s in sorted(items, key=lambda q: q[0]))
# ---- the 3D view inset: grid floor, the dummy (left blue / right orange / spine green), the projection camera on its ring ----
def view3d(J, th, w=330, h=230, cx=None, cy=None, sc=0.82):
    cx = cx or w * 0.48; cy = cy or h * 0.72; psi = R(-35)
    S = lambda p: (cx + (p[0] * math.cos(psi) + p[2] * math.sin(psi)) * sc, cy + (p[1] * 0.92 + (-p[0] * math.sin(psi) + p[2] * math.cos(psi)) * 0.34) * sc)
    g = ''
    for i in range(-4, 5):
        a, b = S((i * 34, 0, -136)), S((i * 34, 0, 136)); g += f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#3a3d4a" stroke-width="1"/>'
        a, b = S((-136, 0, i * 34)), S((136, 0, i * 34)); g += f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#3a3d4a" stroke-width="1"/>'
    Rr = 118; ring = ' '.join(f'{S((-Rr * math.sin(R(q)), 0, Rr * math.cos(R(q))))[0]:.1f},{S((-Rr * math.sin(R(q)), 0, Rr * math.cos(R(q))))[1]:.1f}' for q in range(0, 361, 8))
    arc = ' '.join(f'{S((-Rr * math.sin(R(q)), 0, Rr * math.cos(R(q))))[0]:.1f},{S((-Rr * math.sin(R(q)), 0, Rr * math.cos(R(q))))[1]:.1f}' for q in range(0, int(th) + 1, 3))
    g += f'<polyline points="{ring}" fill="none" stroke="#4c9dff66" stroke-width="1.5" stroke-dasharray="4 4"/><polyline points="{arc}" fill="none" stroke="#ffd23f" stroke-width="3"/>'
    def bone(a, b, col): pa, pb = S(J[a]), S(J[b]); return f'<line x1="{pa[0]:.1f}" y1="{pa[1]:.1f}" x2="{pb[0]:.1f}" y2="{pb[1]:.1f}" stroke="{col}" stroke-width="4" stroke-linecap="round"/>'
    d = bone('hip', 'chest', '#5fd36f') + bone('chest', 'neck', '#5fd36f')
    for sd, col in (('L', '#3d9bff'), ('R', '#ff7a45')):
        d += bone('hip', 'hip' + sd, col) + bone('hip' + sd, 'knee' + sd, col) + bone('knee' + sd, 'ankle' + sd, col) + bone('ankle' + sd, 'toe' + sd, col) + bone('chest', 'sh' + sd, col) + bone('sh' + sd, 'el' + sd, col) + bone('el' + sd, 'hand' + sd, col)
    hh = S(J['head']); d += f'<circle cx="{hh[0]:.1f}" cy="{hh[1]:.1f}" r="{14 * sc:.1f}" fill="none" stroke="#5fd36f" stroke-width="3"/>'
    cam = S((-Rr * math.sin(R(th)), -60, Rr * math.cos(R(th)))); tgt = S((0, -100, 0)); flo = S((-Rr * math.sin(R(th)), 0, Rr * math.cos(R(th))))
    d += f'<line x1="{flo[0]:.1f}" y1="{flo[1]:.1f}" x2="{cam[0]:.1f}" y2="{cam[1]:.1f}" stroke="#ffd23f88" stroke-width="1.5"/><line x1="{cam[0]:.1f}" y1="{cam[1]:.1f}" x2="{tgt[0]:.1f}" y2="{tgt[1]:.1f}" stroke="#ffd23f" stroke-width="1.5" stroke-dasharray="5 4"/>'
    d += f'<g transform="translate({cam[0]:.1f},{cam[1]:.1f})"><rect x="-13" y="-9" width="22" height="18" rx="3" fill="#ffd23f" stroke="#111" stroke-width="1.5"/><path d="M9 -5 L18 -9 L18 9 L9 5z" fill="#ffd23f" stroke="#111" stroke-width="1.5"/></g>'
    lab = S((-(Rr + 30) * math.sin(R(th / 2)), 0, (Rr + 30) * math.cos(R(th / 2))))
    d += f'<text x="{lab[0]:.1f}" y="{lab[1]:.1f}" font-size="13" font-weight="700" fill="#ffd23f" text-anchor="middle">{int(th)}°</text>'
    return f'<svg width="{w}" height="{h}">{g}{d}</svg>'
# ---- the Projection dial (top view: the character in the middle facing down = the front, the camera on the ring) ----
def dial(th, r=78):
    c = r + 14; t = ''.join(f'<line x1="{c - (r - 6) * math.sin(R(q)):.1f}" y1="{c + (r - 6) * math.cos(R(q)):.1f}" x2="{c - r * math.sin(R(q)):.1f}" y2="{c + r * math.cos(R(q)):.1f}" stroke="#6f7180" stroke-width="{2 if q % 90 == 0 else 1}"/>' for q in range(0, 360, 15))
    labs = ''.join(f'<text x="{c - (r + 10) * math.sin(R(q)):.1f}" y="{c + (r + 10) * math.cos(R(q)) + 4:.1f}" font-size="10" fill="#9b9dab" text-anchor="middle">{l}</text>' for q, l in ((0, 'Front'), (90, 'R'), (180, 'Back'), (270, 'L')))
    cam = (c - r * math.sin(R(th)), c + r * math.cos(R(th)))
    arc_end = cam; big = 1 if th > 180 else 0
    return (f'<svg width="{2 * c}" height="{2 * c}"><circle cx="{c}" cy="{c}" r="{r}" fill="#16171b" stroke="#363842" stroke-width="1.5"/>{t}'
            f'<path d="M{c} {c + r - 14} A{r - 14} {r - 14} 0 {big} 1 {c - (r - 14) * math.sin(R(th)):.1f} {c + (r - 14) * math.cos(R(th)):.1f}" fill="none" stroke="#ffd23f" stroke-width="3"/>'
            f'<ellipse cx="{c}" cy="{c}" rx="16" ry="10" fill="#e2574c" stroke="#111" stroke-width="1.5"/><circle cx="{c}" cy="{c}" r="7" fill="#f5d0b0" stroke="#111" stroke-width="1.5"/><path d="M{c - 5} {c + 12} L{c} {c + 20} L{c + 5} {c + 12}" fill="#f5d0b0" stroke="#111" stroke-width="1.2"/>'
            f'<line x1="{cam[0]:.1f}" y1="{cam[1]:.1f}" x2="{c}" y2="{c}" stroke="#ffd23f" stroke-width="1.5" stroke-dasharray="4 3"/><circle cx="{cam[0]:.1f}" cy="{cam[1]:.1f}" r="11" fill="#ffd23f" stroke="#fff" stroke-width="2"/><text x="{cam[0]:.1f}" y="{cam[1] + 4:.1f}" font-size="11" text-anchor="middle">🎥</text>{labs}</svg>')
row = lambda l, p, v, hov=False: f'<div class="row{" hover" if hov else ""}"><span>{l}</span><div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p-2}%"></b></div><em>{v}</em></div></div>'
chk = lambda l, on=True, note='': f'<div class="chk"><i class="{"" if on else "off"}">{"✓" if on else ""}</i><span>{l}</span>{f"<span class=dim small style=margin-left:auto>{note}</span>" if note else ""}</div>'
TH = 45; J = walk(0.18)
# ---- the window ----
mot = [('Walk', 'Locomotion', '24 f', True), ('Run', 'Locomotion', '16 f', False), ('Sneak (Tiptoe)', 'Locomotion', '32 f', False), ('Happy Walk', 'Walk & Run Styles', '24 f', False), ('Ninja Run', 'Walk & Run Styles', '16 f', False), ('Jump (In Place)', 'Action & Fight', '36 f', False), ('Jumping Jacks', 'Exercise & Play', '16 f', False), ('Celebrate (Jumping Cheer)', 'Exercise & Play', '20 f', False), ('mocap_walk_turn.bvh', 'My motions (BVH)', '312 f', False)]

lst = ''.join(f'<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px;{"background:#1f3550;outline:2px solid #4c9dff" if on else "background:#1a1a1f"}"><svg width="34" height="40" viewBox="-60 -230 120 240" style="background:#ece6d8;border-radius:5px">{toon(walk(0.1 + i * 0.13), 90, 0, 0, 1.0)}</svg><div style="display:flex;flex-direction:column"><b style="font-size:12px">{n}</b><span class="dim small">{c} · {fr}</span></div></div>' for i, (n, c, fr, on) in enumerate(mot))
left = f'''<div style="border-right:1px solid var(--line);padding:12px;display:flex;flex-direction:column;gap:10px;overflow:hidden">
 <div class="seg" style="display:grid;grid-template-columns:repeat(3,1fr)"><span class="on">Library</span><span>Mine</span><span>File</span></div>
 <div style="background:#1a1a1f;border:1px solid var(--line);border-radius:6px;padding:6px 9px;color:var(--dim)">🔍 walk, run, jump, dance…</div>
 <div style="display:flex;gap:4px;flex-wrap:wrap"><span class="btn sm" style="background:#2a3550">All 164</span><span class="btn sm">Locomotion</span><span class="btn sm">Walk &amp; Run</span><span class="btn sm">Action &amp; Fight</span><span class="btn sm">Sports</span></div>
 <div style="display:flex;flex-direction:column;gap:5px">{lst}</div>
 <span class="btn" style="margin-top:auto">📂 Import BVH / FBX motion…</span></div>'''
stage = f'''<div class="stage" style="margin:12px 12px 12px 12px">
 <svg viewBox="-260 -300 520 360" style="position:absolute;left:0;top:0;width:100%;height:100%"><line x1="-260" y1="0" x2="260" y2="0" stroke="#c9bfa9" stroke-width="2"/>{toon(J, TH, -40, 0, 1.35)}</svg>
 <div style="position:absolute;right:12px;bottom:58px;background:#1b1c21f2;border:1px solid var(--line);border-radius:9px;padding:6px 8px;box-shadow:0 8px 24px #0007">
  <div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px">3D view <span class="dim small" style="font-weight:500">drag 🎥 round the ring = the projection angle</span><span style="margin-left:auto;display:flex;gap:4px"><span class="btn sm">⌂</span><span class="btn sm">⟳ Orbit</span></span></div>{view3d(J, TH)}</div>
 <div style="position:absolute;left:12px;right:12px;bottom:10px;height:38px;background:#202128ee;border:1px solid var(--line);border-radius:8px;display:flex;align-items:center;gap:8px;padding:0 10px">
  <span class="btn sm">⏮</span><span class="btn sm pri">⏸</span><span class="btn sm" style="background:#2a3550">🔁 Loop</span><span class="seg"><span>0.5×</span><span class="on">1×</span><span>2×</span></span>
  <div style="flex:1;position:relative;height:6px;background:#3a3c47;border-radius:3px;margin:0 6px"><i style="position:absolute;left:0;top:0;bottom:0;width:46%;background:var(--accent);border-radius:3px"></i><b style="position:absolute;left:45%;top:-6px;width:4px;height:18px;background:#fff;border-radius:2px"></b></div>
  <span class="small" style="font-variant-numeric:tabular-nums">frame 11 / 24</span></div>
 <div class="tag" style="left:16px;top:14px">LIVE: the character on the canvas plays it while you change settings - nothing is saved until Apply</div>
 <div class="tag" style="left:16px;top:66px;max-width:250px">Seen from the projection angle (45° = ¾ R). Its 360 views (V4) switch by themselves as the body turns</div></div>'''
right = f'''<div class="side" style="gap:10px">
 <div class="seg" style="display:grid;grid-template-columns:repeat(4,1fr)"><span class="on">Projection</span><span>Motion</span><span>Body</span><span>Camera</span></div>
 <div class="card"><h4>Camera projection <span class="q">?</span></h4><div class="dim small" style="margin-top:-4px">Seen from above: the character faces the front (down); drag 🎥 round it</div>
  <div style="display:flex;justify-content:center">{dial(TH)}</div>
  <div class="row"><span>Angle</span><div class="sv"><div class="slider"><i style="width:62.5%"></i><b style="left:61%"></b></div><em>45°</em></div></div>
  <div style="display:flex;justify-content:space-between;color:var(--faint);font-size:10px;padding-left:104px"><span>-180</span><span>-90</span><span>0</span><span>90</span><span>180</span></div>
  <div style="display:flex;gap:5px;flex-wrap:wrap"><span class="btn sm">Front</span><span class="btn sm" style="background:#2a3550;border-color:#4c9dff">¾ R</span><span class="btn sm">Side R</span><span class="btn sm">¾ back</span><span class="btn sm">Back</span><span class="btn sm">Side L (-90)</span></div></div>
 <div class="card"><h4>Turning <span class="q">?</span></h4>
  {chk("Turn with the motion", True, "views switch")}
  {chk("Lock to hip", False, "no broken spins")}
  <div class="dim small">On: when the 3D body turns (a turn-around walk, a spin), the 2D character turns too and shows its side / back views. Lock to hip: the camera turns with the hips, so a spin never looks flat</div></div>
 <div class="card"><h4>Apply</h4>
  <div class="row"><span>Start at</span><span>frame 0 (playhead)</span></div>{row("Loops", 33, "2")}{row("Blend in", 25, "4 f")}</div>
</div>'''
win = f'''<div class="win" style="height:960px;grid-template-rows:44px 1fr 52px;grid-template-columns:270px 1fr 340px">
 <div class="title" style="grid-column:1/4"><b>🎥 3D Motion → 2D</b><span class="sub">hero · Walk</span><div class="r"><span class="btn sm" style="background:#1f3a26;border-color:var(--ok);color:var(--ok)">● Live on the canvas</span><span class="btn sm">? Guide</span><span class="btn sm">✕</span></div></div>
 {left}{stage}{right}
 <div class="foot" style="grid-column:1/4"><span class="dim">Walk · 24 frames · 2 loops · projection 45° · foot contact on · root motion on</span><div class="r"><span class="btn">↺ Reset</span><span class="btn">Cancel</span><span class="btn pri">Apply to timeline ✓</span></div></div></div>'''
# ---- the other tabs ----
tabs = f'''<div style="position:absolute;left:24px;top:1004px;width:1552px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
 <div class="card"><h4>Motion tab <span class="q">?</span></h4>{row("Ground offset", 50, "0", True)}
  {chk("Foot contact", True, "planted feet never slide")}{chk("Hand contact", False, "push / climb: hands stay")}{chk("Root motion", True, "moves across / in place")}{chk("Flip body", False, "the same motion, the other way")}
  {row("Speed", 40, "1.0×")}<div class="dim small">Ground offset: lower = crouched, higher = bouncy. Foot contact pins a foot on the frames it stands</div></div>
 <div class="card"><h4>Body tab <span class="dim small" style="font-weight:500">motion offset</span><span class="q">?</span></h4>{row("Neck", 50, "100%")}{row("Torso", 62, "130%")}{row("Hip", 50, "100%")}
  {chk("Enable Z axis", True, "toward the camera = bigger")}{row("Z amount", 45, "300")}{chk("Foot rotation", True, "off for a flat front view")}{chk("Back character", False, "walking backwards: back views")}</div>
 <div class="card"><h4>Camera tab <span class="q">?</span></h4>{chk("Camera tracking", True, "the scene camera follows")}
  <div class="row"><span>Follow</span><span class="seg"><span class="on">X only</span><span>X + Y</span></span></div>{row("Smooth", 40, "0.4 s")}{row("Lead", 30, "60 px")}
  <div class="dim small">Side-scroller: projection -90 (Side L) + tracking: the character walks on the spot in the frame, the scenery slides by (with its parallax depth)</div>
  <h4 style="margin-top:4px">Motion file</h4><div class="dim small">BVH (Mixamo, CMU, Truebones...): joints mapped to the person skeleton by name, a map card for unknown names; saved to My motions</div></div></div>'''
# ---- what it makes ----
names = [(0, 'Front'), (45, '¾ R'), (90, 'Side R'), (135, '¾ back R'), (180, 'Back'), (225, '¾ back L'), (270, 'Side L')]
angles = ''.join(f'<g>{toon(walk(0.18), a, 70 + i * 92, 172, 0.62)}<text x="{70 + i * 92}" y="196" font-size="12" font-weight="700" text-anchor="middle" fill="#333">{l}</text><text x="{70 + i * 92}" y="210" font-size="10.5" text-anchor="middle" fill="#666">{a if a <= 180 else a - 360}°</text></g>' for i, (a, l) in enumerate(names))
hills = '<path d="M0 150 Q80 110 160 140 T320 130 T480 120 T640 140 L640 220 L0 220Z" fill="#c9d6b0"/><path d="M0 175 Q100 155 200 172 T400 168 T640 178 L640 220 L0 220Z" fill="#a9c18f"/>' + ''.join(f'<g transform="translate({x},168)"><rect x="-3" y="-28" width="6" height="28" fill="#7a5a3a"/><circle cx="0" cy="-34" r="16" fill="#5f9a4f"/></g>' for x in (60, 210, 330, 480, 600))
scroller = f'<svg width="536" height="220" viewBox="40 0 560 220" style="background:#dfeaf2;border-radius:8px">{hills}<line x1="0" y1="200" x2="640" y2="200" stroke="#8a7a60" stroke-width="3"/>' + ''.join(f'<g opacity="{o}">{toon(walk(t), 270, x, 200, 0.62)}</g>' for x, t, o in ((440, 0.0, 0.25), (380, 0.25, 0.45), (320, 0.5, 1))) + '<rect x="190" y="12" width="260" height="196" fill="none" stroke="#ffd23f" stroke-width="3" stroke-dasharray="8 5"/><text x="198" y="30" font-size="12" font-weight="700" fill="#b08a00">camera follows</text></svg>'
zaxis = '<svg width="420" height="220" style="background:#ece6d8;border-radius:8px"><path d="M40 205 L170 120 L250 120 L380 205" fill="#e2dccb" stroke="#c9bfa9"/>' + ''.join(toon(walk(t), 25, x, y, k) for x, y, k, t in ((170, 128, 0.32, 0.1), (225, 160, 0.48, 0.35), (295, 205, 0.7, 0.6))) + '<text x="225" y="30" font-size="13" font-weight="700" fill="#333" text-anchor="middle">walks toward the camera = bigger</text></svg>'
results = f'''<div style="position:absolute;left:24px;top:1290px;width:1552px;display:grid;grid-template-columns:680px 560px 1fr;gap:12px;align-items:start">
 <div class="card"><h4>One motion, any angle <span class="dim small" style="font-weight:500">the same Walk, projection -90 .. 180</span></h4><svg width="656" height="216" style="background:#ece6d8;border-radius:8px">{angles}</svg></div>
 <div class="card"><h4>Side-scroller <span class="dim small" style="font-weight:500">projection -90 + camera tracking</span></h4>{scroller}</div>
 <div class="card"><h4>Z axis</h4>{zaxis.replace('width="420" height="220"', 'width="276" height="220" viewBox="60 0 330 220"')}</div></div>'''
body = f'<div style="position:absolute;left:24px;top:-2px;font-size:20px;font-weight:700">V5 · 3D Motion → 2D (Cartoon Animator\'s "Import 3D Motion")</div><div style="position:absolute;left:0;top:14px">{win}</div>{tabs}{results}'
open('m11.html', 'w').write(page(body, 1600, 1560))
print('ok')

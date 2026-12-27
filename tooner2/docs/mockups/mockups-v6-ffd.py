# V6 mockup (TOONER2_FEATURE_PLAN.md section 9, "V6 plan": FFD = free-form deformation, Cartoon Animator's FFD Editor): the app in
# Animate mode with the FFD card, the cage on the canvas (selected points, soft select), FFD layers on the timeline (keys + curves,
# preset clips), the preset library (6 groups), and what it makes: one jump with three feels, FFD on any object (breathe, perspective
# 2x2, emote), layers adding up. Every bend below is computed with the cage maths the app will use (Bezier cage = the A5 Lattice;
# 2x2 perspective = a projective map). python3 mockups-v6-ffd.py -> m12.html (render at 1600 x 1660)
import os, math
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups-character-v2.py')
code = open(SRC).read(); exec(code[:code.index('# ---------------- 1 Import')])
R = math.radians

# ---- shapes as point lists (so the cage can bend them) ----
def circle(cx, cy, r, n=30, ry=None): return [(cx + r * math.cos(2 * math.pi * k / n), cy + (ry or r) * math.sin(2 * math.pi * k / n)) for k in range(n)]
def capsule(a, b, w, n=10):
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1; ux, uy = dx / L, dy / L; nx_, ny_ = -uy, ux; r = w / 2; pts = []
    for k in range(n + 1): t = math.pi * k / n; pts.append((b[0] + r * (nx_ * math.cos(t) + ux * math.sin(t)), b[1] + r * (ny_ * math.cos(t) + uy * math.sin(t))))
    for k in range(n + 1): t = math.pi * k / n; pts.append((a[0] - r * (nx_ * math.cos(t) + ux * math.sin(t)), a[1] - r * (ny_ * math.cos(t) + uy * math.sin(t))))
    return pts
def rrect(x0, y0, x1, y1, r, n=6):
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for k in range(n + 1): a = R(a0 + 90 * k / n); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts
def dense(pts, closed=True, step=6):      # more points on long edges, so straight edges bend smoothly
    out = []; m = len(pts)
    for i in range(m if closed else m - 1):
        a, b = pts[i], pts[(i + 1) % m]; k = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
        out += [(a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k) for q in range(k)]
    if not closed: out.append(pts[-1])
    return out
P = lambda pts, fill, sw=2.5, stroke='#2a2a30', closed=True: dict(pts=dense(pts, closed), fill=fill, sw=sw, stroke=stroke, closed=closed)
def hero(arm=(8, 8), leg=(0, 0), y=0, crouch=0.0):      # the cartoon person, feet at y = 0 (minus y), about 230 tall
    out = []; hy = -98 + crouch * 22 + y
    for sd, sx in (('R', -1), ('L', 1)):
        a = R(leg[0 if sd == 'R' else 1]); h = (sx * 13, hy); kn = (h[0] + sx * crouch * 8 + 48 * math.sin(a), h[1] + 48 * math.cos(a) * (1 - crouch * 0.35)); an = (kn[0] - sx * crouch * 6, y)
        out += [P(capsule(h, kn, 23), '#3a5a9a'), P(capsule(kn, (an[0], an[1] - 4), 21), '#3a5a9a'), P(circle(an[0] + sx * 5, an[1] - 2, 14, 20, 7), '#2a2a30')]
    out += [P(rrect(-31, hy - 76, 31, hy + 8, 13), '#e2574c'), P(rrect(-25, hy - 80, 25, hy - 68, 6), '#ffd23f')]
    for sd, sx in (('R', -1), ('L', 1)):
        a = R(arm[0 if sd == 'R' else 1]); s = (sx * 30, hy - 66); hd = (s[0] + sx * 62 * math.sin(a), s[1] + 62 * math.cos(a))
        out += [P(capsule(s, hd, 19), '#e2574c'), P(circle(hd[0], hd[1], 10, 18), '#f5d0b0')]
    hc = (0, hy - 108)
    out += [P(circle(hc[0], hc[1], 28), '#f5d0b0'), P([(hc[0] + 28 * math.cos(R(a)), hc[1] + 28 * math.sin(R(a)) * (1.05 if a > 200 else 1)) for a in range(170, 371, 10)] + [(hc[0] + 26, hc[1] - 6), (hc[0] - 26, hc[1] - 6)], '#7a4a2a'),
            P(circle(hc[0] - 9, hc[1] + 2, 3.2, 10), '#2a2a30', 0), P(circle(hc[0] + 9, hc[1] + 2, 3.2, 10), '#2a2a30', 0),
            P([(hc[0] - 8 + 16 * k / 8, hc[1] + 12 + 4 * math.sin(math.pi * k / 8)) for k in range(9)], 'none', 2.2, closed=False)]
    return out
def blob(y=0):      # the preset mascot: a jelly blob with a face
    return [P(rrect(-30, y - 76, 30, y, 26), '#7cc6ff'), P(circle(-10, y - 46, 4.2, 10), '#14324d', 0), P(circle(10, y - 46, 4.2, 10), '#14324d', 0),
            P([(-9 + 18 * k / 8, y - 32 + 5 * math.sin(math.pi * k / 8)) for k in range(9)], 'none', 2.2, '#14324d', False)]
def tree():
    return [P(capsule((0, 0), (0, -70), 18), '#8a5a35'), P(circle(-26, -96, 30), '#5f9a4f'), P(circle(24, -100, 32), '#5f9a4f'), P(circle(0, -132, 36), '#6fae5c')]
def mug():
    return [P([(24 + 15 * math.sin(R(a)), -38 - 15 * math.cos(R(a))) for a in range(0, 181, 15)], 'none', 6, '#cfcfcf', closed=False), P(rrect(-26, -72, 26, 0, 8), '#f2f2f2'), P(circle(-9, -44, 3.6, 10), '#2a2a30', 0), P(circle(9, -44, 3.6, 10), '#2a2a30', 0),
            P([(-8 + 16 * k / 8, -32 + 5 * math.sin(math.pi * k / 8)) for k in range(9)], 'none', 2.2, closed=False), P(rrect(-26, -72, 26, -64, 4), '#6b4a2f')]
def sign():
    return [P(rrect(-60, -84, 60, -12, 8), '#ffd23f'), P(capsule((-40, 0), (-40, -12), 8), '#7a5a3a'), P(capsule((40, 0), (40, -12), 8), '#7a5a3a')] + \
           [P(capsule((x, -70), (x, -26), 9), '#e2574c') for x in (-38, -14)] + [P(capsule((-38, -48), (-14, -48), 9), '#e2574c'), P(capsule((14, -70), (14, -26), 9), '#e2574c'), P(circle(38, -32, 6, 12), '#e2574c', 0), P(capsule((38, -70), (38, -46), 9), '#e2574c')]
def box_of(prims, pad=10):
    xs = [p[0] for q in prims for p in q['pts']]; ys = [p[1] for q in prims for p in q['pts']]; return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)

# ---- the cage: Bezier (smooth) and 2x2 perspective ----
def bern(n, i, t): return math.comb(n, i) * t ** i * (1 - t) ** (n - i)
def cage_map(box, nx, ny, D):      # D[j][i] = (dx, dy) in px, the moves of the cage points
    x0, y0, x1, y1 = box; w, h = x1 - x0, y1 - y0
    def f(x, y):
        u, v = min(1, max(0, (x - x0) / w)), min(1, max(0, (y - y0) / h)); dx = dy = 0
        for j in range(ny):
            bv = bern(ny - 1, j, v)
            for i in range(nx): b = bv * bern(nx - 1, i, u); dx += b * D[j][i][0]; dy += b * D[j][i][1]
        return (x + dx, y + dy)
    return f
def persp_map(box, quad):      # the box's corners -> quad (TL, TR, BR, BL): projective
    x0, y0, x1, y1 = box; (ax, ay), (bx, by), (cx_, cy_), (dx_, dy_) = quad
    sx, sy = ax - bx + cx_ - dx_, ay - by + cy_ - dy_; dx1, dx2, dy1, dy2 = bx - cx_, dx_ - cx_, by - cy_, dy_ - cy_
    den = dx1 * dy2 - dx2 * dy1; g = (sx * dy2 - dx2 * sy) / den; hh = (dx1 * sy - sx * dy1) / den
    a, b, c, d, e, ff = bx - ax + g * bx, dx_ - ax + hh * dx_, ax, by - ay + g * by, dy_ - ay + hh * dy_, ay
    def f(x, y): u, v = (x - x0) / (x1 - x0), (y - y0) / (y1 - y0); W = g * u + hh * v + 1; return ((a * u + b * v + c) / W, (d * u + e * v + ff) / W)
    return f
def moves(box, nx, ny, fn, t=0.5, amt=1.0):      # a preset's point moves (fn gives box fractions) -> px
    x0, y0, x1, y1 = box; w, h = x1 - x0, y1 - y0
    return [[(fn(t, i / (nx - 1), j / (ny - 1))[0] * w * amt, fn(t, i / (nx - 1), j / (ny - 1))[1] * h * amt) for i in range(nx)] for j in range(ny)]
def add(*Ds): return [[(sum(D[j][i][0] for D in Ds), sum(D[j][i][1] for D in Ds)) for i in range(len(Ds[0][0]))] for j in range(len(Ds[0]))]
def draw(prims, f=None, tx=0, ty=0, k=1.0):
    out = ''
    for q in prims:
        pts = [f(*p) if f else p for p in q['pts']]; d = 'M' + ' L'.join(f'{tx + x * k:.1f} {ty + y * k:.1f}' for x, y in pts) + (' Z' if q['closed'] else '')
        out += f'<path d="{d}" fill="{q["fill"]}" stroke="{q["stroke"] if q["sw"] else "none"}" stroke-width="{q["sw"] * k:.2f}" stroke-linejoin="round" stroke-linecap="round"/>'
    return out
def cage_svg(box, nx, ny, D, tx=0, ty=0, k=1.0, sel=(), col='#4c9dff', pt=7, soft=None):
    x0, y0, x1, y1 = box; C = [[(tx + (x0 + (x1 - x0) * i / (nx - 1) + D[j][i][0]) * k, ty + (y0 + (y1 - y0) * j / (ny - 1) + D[j][i][1]) * k) for i in range(nx)] for j in range(ny)]
    g = ''.join(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in C[j])}" fill="none" stroke="{col}" stroke-width="1.6" opacity=".85"/>' for j in range(ny))
    g += ''.join(f'<polyline points="{" ".join(f"{C[j][i][0]:.1f},{C[j][i][1]:.1f}" for j in range(ny))}" fill="none" stroke="{col}" stroke-width="1.6" opacity=".85"/>' for i in range(nx))
    if soft: g += f'<circle cx="{soft[0]:.1f}" cy="{soft[1]:.1f}" r="{soft[2]:.1f}" fill="#ff9f1a14" stroke="#ff9f1a" stroke-width="1.5" stroke-dasharray="5 4"/>'
    for j in range(ny):
        for i in range(nx):
            x, y = C[j][i]; on = (i, j) in sel; s = pt + (2 if on else 0)
            g += f'<rect x="{x - s / 2:.1f}" y="{y - s / 2:.1f}" width="{s}" height="{s}" rx="1.5" fill="{"#ff9f1a" if on else "#fff"}" stroke="{"#7a3d00" if on else "#1d3f6e"}" stroke-width="1.5"/>'
    return g

# ---- presets: point moves as box fractions, t = 0..1 through the clip (shown at the peak) ----
pk = lambda t: math.sin(math.pi * t)
def rot(u, v, a): c, s = math.cos(a), math.sin(a); x, y = u - 0.5, v - 0.5; return (x * c - y * s - x, x * s + y * c - y)
PRESETS = [
 ('Basic', 'Centre out', lambda t, u, v: ((u - .5) * .36 * pk(t), (v - .5) * .36 * pk(t)), 'once'),
 ('Basic', 'Round expansion', lambda t, u, v: ((u - .5) * .7 * pk(t) * max(0, 1 - ((u - .5) ** 2 + (v - .5) ** 2) * 2.4), (v - .5) * .7 * pk(t) * max(0, 1 - ((u - .5) ** 2 + (v - .5) ** 2) * 2.4)), 'once'),
 ('Basic', 'One side scale', lambda t, u, v: (u * .4 * pk(t), 0), 'once'),
 ('Basic', 'Perspective tilt', lambda t, u, v: ((u - .5) * -.5 * (1 - v) * pk(t), (1 - v) * .08 * pk(t)), 'once'),
 ('Basic', 'Centre rotation', lambda t, u, v: tuple(q * pk(t) for q in rot(u, v, R(24))), 'loop'),
 ('Basic', 'Ripple', lambda t, u, v: (0, .09 * math.sin(2 * math.pi * (u * 1.2 - t)) * (1 - v * .6)), 'loop'),
 ('Squash & Stretch', 'Squash', lambda t, u, v: ((u - .5) * .4 * pk(t), (1 - v) * .32 * pk(t)), 'once'),
 ('Squash & Stretch', 'Stretch', lambda t, u, v: ((u - .5) * -.28 * pk(t), (1 - v) * -.34 * pk(t)), 'once'),
 ('Squash & Stretch', 'Squash-stretch', lambda t, u, v: ((u - .5) * .3 * math.sin(2 * math.pi * t), (1 - v) * .26 * math.sin(2 * math.pi * t)), 'loop'),
 ('Squash & Stretch', 'Sideways squash', lambda t, u, v: (u * -.3 * pk(t), (v - .5) * .3 * pk(t)), 'once'),
 ('Shear / speed', 'Speed off', lambda t, u, v: ((1 - v) * -.42 * pk(t), 0), 'once'),
 ('Shear / speed', 'Sudden stop', lambda t, u, v: ((1 - v) * .42 * pk(t), (1 - v) * .05 * pk(t)), 'once'),
 ('Convex & Concave', 'Bulge', lambda t, u, v: ((u - .5) * .6 * (1 - (2 * v - 1) ** 2) * pk(t), 0), 'once'),
 ('Convex & Concave', 'Pinch', lambda t, u, v: ((u - .5) * -.55 * (1 - (2 * v - 1) ** 2) * pk(t), 0), 'once'),
 ('Acting', 'Breathe', lambda t, u, v: ((u - .5) * .16 * max(0, 1 - abs(v - .35) * 2.2) * pk(t), (1 - v) * -.05 * pk(t)), 'loop'),
 ('Acting', 'Doze off', lambda t, u, v: ((1 - v) ** 2 * .3 * pk(t), (1 - v) ** 2 * .2 * pk(t)), 'once'),
 ('Acting', 'Happy', lambda t, u, v: ((u - .5) * -.16 * pk(t), (1 - v) * -.2 * pk(t) + .05 * math.sin(2 * math.pi * (u - t)) * (1 - v)), 'loop'),
 ('Acting', 'Scared', lambda t, u, v: ((u - .5) * -.3 * pk(t) + .03 * math.sin(40 * t + v * 9), (1 - v) * .12 * pk(t)), 'loop'),
 ('Elastic', 'Jelly wobble', lambda t, u, v: ((1 - v) * .3 * math.sin(4 * math.pi * t) * math.exp(-2 * t), 0), 'once'),
 ('Elastic', 'Wave', lambda t, u, v: (.12 * math.sin(2 * math.pi * (v * 1.1 - t)) * (1 - v), 0), 'loop'),
]
def thumb_card(group, name, fn, kind, on=False, w=128, h=118):
    pr = blob(); bx = box_of(pr, 8); nx = ny = 4; D = moves(bx, nx, ny, fn, 0.5 if kind == 'once' else 0.3); f = cage_map(bx, nx, ny, D)
    svg = f'<svg width="{w}" height="{h - 34}" viewBox="-62 -102 124 112" style="background:#ece6d8;border-radius:6px;display:block"><line x1="-62" y1="0" x2="62" y2="0" stroke="#c9bfa9" stroke-width="2"/>{draw(pr, f)}{cage_svg(bx, nx, ny, D, pt=4, col="#4c9dff99")}</svg>'
    return f'<div style="display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:8px;background:{"#1f3550" if on else "#1a1a1f"};{"outline:2px solid var(--accent);" if on else ""}">{svg}<div style="display:flex;align-items:center;gap:4px"><b style="font-size:11.5px">{name}</b><span class="dim" style="margin-left:auto;font-size:10px">{"↻ loop" if kind == "loop" else "▶ once"}</span></div></div>'

# ---- the app: Animate mode, the cage on the canvas, the FFD card, the timeline ----
row = lambda l, p, v, hov=False: f'<div class="row{" hover" if hov else ""}"><span>{l}</span><div class="sv"><div class="slider"><i style="width:{p}%"></i><b style="left:{p-2}%"></b></div><em>{v}</em></div></div>'
chk = lambda l, on=True, note='': f'<div class="chk"><i class="{"" if on else "off"}">{"✓" if on else ""}</i><span>{l}</span>{f"<span class=dim small style=margin-left:auto>{note}</span>" if note else ""}</div>'
H0 = hero(arm=(14, 14)); BX = box_of(H0, 14); NX = NY = 5
# my edit: the head row pressed down and out (a squash), soft-selected neighbours follow
sel = {(1, 0), (2, 0), (3, 0)}; D_edit = [[(0, 0)] * NX for _ in range(NY)]
for j in range(NY):
    for i in range(NX):
        if (i, j) in sel: D_edit[j][i] = ((i - 2) * 16, 58)
        else:
            dist = min(math.hypot(i - a, j - b) for a, b in sel); fall = max(0, 1 - dist / 2.6) ** 1.6; D_edit[j][i] = ((i - 2) * 22 * fall, 58 * fall * (1 - j / (NY - 1)))
D_breathe = moves(BX, NX, NY, PRESETS[14][2], 0.5, 0.6)
D_all = add(D_edit, D_breathe); F_all = cage_map(BX, NX, NY, D_all)
sx0, sy0, KS = 470, 610, 1.72      # the character's feet on the stage, its size
selp = [((BX[0] + (BX[2] - BX[0]) * i / (NX - 1) + D_all[j][i][0]) * KS + sx0, (BX[1] + (BX[3] - BX[1]) * j / (NY - 1) + D_all[j][i][1]) * KS + sy0) for i, j in sel]
selc = (sum(q[0] for q in selp) / len(selp), sum(q[1] for q in selp) / len(selp))
stage_svg = f'''<svg width="100%" height="100%" viewBox="0 0 940 640" style="position:absolute;inset:0">
 <line x1="0" y1="{sy0}" x2="940" y2="{sy0}" stroke="#c9bfa9" stroke-width="2"/><ellipse cx="{sx0}" cy="{sy0 + 3}" rx="{70 * KS:.0f}" ry="12" fill="#0001"/>
 <g opacity=".2">{draw(H0, None, sx0, sy0, KS)}</g>{draw(H0, F_all, sx0, sy0, KS)}{cage_svg(BX, NX, NY, D_all, sx0, sy0, KS, sel=sel, soft=(selc[0], selc[1], 150), pt=9)}
 <path d="M{selc[0] + 150:.0f} {selc[1] - 110:.0f} q 34 40 4 92" fill="none" stroke="#ff9f1a" stroke-width="2.5" marker-end="url(#ah)"/><defs><marker id="ah" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="#ff9f1a"/></marker></defs></svg>'''
ffdbar = '''<div style="position:absolute;left:50%;transform:translateX(-50%);top:10px;display:flex;align-items:center;gap:6px;padding:5px 8px;background:#202128ee;border:1px solid var(--line);border-radius:8px;z-index:4">
 <b style="font-size:12px;margin-right:4px">▦ FFD</b><span class="seg"><span class="on">⬚ Select</span><span>✥ Move</span><span>⟲ Rotate</span><span>⤡ Scale</span></span>
 <span class="btn sm">5 × 5 ▾</span><span class="seg"><span class="on">Smooth</span><span>Perspective</span></span><span class="btn sm">Soft 40%</span><span class="btn sm">⇋ Mirror X</span><span class="btn sm">↺ Reset</span></div>'''
stage = f'''<div class="stage" style="margin:10px;position:relative">{stage_svg}{ffdbar}
 <div class="tag" style="left:14px;top:58px;max-width:250px">Drag points: the art bends live (GPU) and an FFD key is written at the playhead</div>
 <div class="tag" style="left:14px;top:110px;max-width:250px">Shift-click / box-select several points; Soft select pulls the neighbours (orange ring)</div>
 <div class="tag" style="right:14px;top:58px;max-width:230px">On a character the cage bends the POSED drawing: FFD on top of the walk, library motions, 3D motion</div>
 <div class="tag" style="right:14px;bottom:16px;max-width:230px">Faint = the art without FFD. Shown: My edit (squash) + Breathe 60% added</div></div>'''
modes = ''.join(f'<span class="btn sm" style="{"background:var(--accent);border-color:var(--accent);color:#fff" if m == "▶ Animate" else ""}">{m}</span>' for m in ('▲ Environment', '☀ Look & Light', '☺ Character', '▶ Animate', '✦ VFX', '◎ Camera', '⇪ Export'))
tools = ''.join(f'<span style="{"background:var(--accent);border-color:var(--accent)" if t == "▦" else ""}" title="">{t}</span>' for t in ('➤', '✥', '⟲', '▦', '✎', '◌', '⌖'))
fr = 48; px = lambda f: 150 + f * 15.6
ruler = ''.join(f'<span style="position:absolute;left:{px(f) - 6:.0f}px;top:2px;font-size:10px;color:var(--faint)">{f}</span>' for f in range(0, fr + 1, 6))
dia = lambda f, c='#ffd23f': f'<i style="position:absolute;left:{px(f) - 6:.0f}px;top:7px;width:11px;height:11px;background:{c};transform:rotate(45deg);border:1px solid #111"></i>'
ease = lambda f0, f1, l: f'<span style="position:absolute;left:{(px(f0) + px(f1)) / 2 - 34:.0f}px;top:4px;font-size:10px;padding:1px 6px;border-radius:9px;background:#2a3550;border:1px solid #4c9dff88;color:#bcd6ff">{l}</span>'
bar = lambda f0, f1, l, c: f'<span style="position:absolute;left:{px(f0):.0f}px;width:{px(f1) - px(f0):.0f}px;top:3px;height:19px;border-radius:5px;background:{c};font-size:10.5px;font-weight:600;color:#111;padding:2px 7px;overflow:hidden;white-space:nowrap">{l}</span>'
trow = lambda name, inner, sub=False, on=False: f'<div style="position:relative;height:25px;border-bottom:1px solid #2c2e36;{"background:#1f2a3d;" if on else ""}"><span style="position:absolute;left:{18 if sub else 8}px;top:5px;font-size:11.5px;{"color:var(--dim)" if sub else "font-weight:700"}">{name}</span>{inner}</div>'
timeline = f'''<div style="grid-column:1/4;border-top:1px solid var(--line);background:var(--panel2);position:relative;padding:0 10px">
 <div style="position:relative;height:20px">{ruler}</div>
 {trow("hero", "")}
 {trow("Bones · Walk", "".join(dia(f, "#9b9dab") for f in range(0, 49, 6)), True)}
 {trow("FFD · My edit", dia(0) + dia(8) + dia(14) + ease(0, 8, "Ease in-out") + ease(8, 14, "Bounce"), True, True)}
 {trow("FFD · Breathe ↻", bar(0, 48, "Breathe · loop · 60%", "#8fd19e"), True)}
 {trow("FFD · Squash on landing", bar(20, 30, "Squash · once · 100%", "#ffb04d"), True)}
 <i style="position:absolute;left:{px(8) + 10:.0f}px;top:0;bottom:0;width:2px;background:#ff5a5a"></i></div>'''
layers = [('✎', 'My edit', '3 keys', 100, True), ('▶', 'Breathe', 'loop', 60, False), ('▶', 'Squash on landing', 'once · f20', 100, False)]
lay = ''.join(f'<div style="display:grid;grid-template-columns:18px 16px 1fr 70px 34px;gap:6px;align-items:center;padding:4px 6px;border-radius:6px;{"background:#1f3550;outline:1px solid var(--accent)" if on else "background:#1c1d22"}"><span>👁</span><span>{ic}</span><span><b style="font-size:11.5px">{n}</b> <span class="dim" style="font-size:10.5px">{k}</span></span><div class="slider"><i style="width:{v / 2}%"></i><b style="left:{v / 2 - 3}%"></b></div><em style="font-style:normal;text-align:right;font-size:11px">{v}%</em></div>' for ic, n, k, v, on in layers)
side = f'''<div class="side" style="gap:8px">
 <div class="card"><h4>▦ FFD <span class="dim small" style="font-weight:500">hero · after bones</span><span class="q">?</span></h4>
  <div class="row"><span>Target</span><span class="seg"><span class="on">Whole character</span><span>A part ▾</span></span></div>
  <div class="row"><span>Cage</span><span style="display:flex;gap:4px">{"".join(f'<span class="btn sm" style="{"background:#2a3550;border-color:var(--accent)" if g == 5 else ""}">{g}×{g}</span>' for g in range(2, 7))}</span></div>
  <div class="row"><span>Mode</span><span class="seg"><span class="on">Smooth</span><span>Perspective 2×2</span></span></div>
  {row("Soft select", 40, "40%", True)}</div>
 <div class="card"><h4>Layers <span class="dim small" style="font-weight:500">they add up</span><span class="q">?</span></h4>{lay}
  <div style="display:flex;gap:6px"><span class="btn sm pri">＋ Preset…</span><span class="btn sm">＋ New edit</span><span class="btn sm" style="margin-left:auto">💾 Save as clip</span></div></div>
 <div class="card"><h4>Keys <span class="dim small" style="font-weight:500">My edit</span></h4>{chk("Auto key", True, "moving points keys the cage")}
  <div class="dim small">Curve to the next key</div><div style="display:flex;gap:4px;flex-wrap:wrap">{"".join(f'<span class="btn sm" style="{"background:#2a3550;border-color:var(--accent)" if c == "Ease in-out" else ""}">{c}</span>' for c in ("Linear", "Ease in-out", "Ease in", "Ease out", "Bounce", "Elastic", "Hold"))}</div></div>
 <div class="card"><h4>Spring on FFD <span class="q">?</span></h4>{chk("Spring", True, "lags on moves, wobbles on stops")}{row("Stiffness", 60, "60%")}{row("Damping", 35, "35%")}
  <div class="row"><span>Anchor</span><span class="seg"><span class="on">Bottom</span><span>Centre</span><span>Top</span></span></div></div></div>'''
win = f'''<div class="win" style="height:930px;grid-template-rows:40px 1fr 178px;grid-template-columns:54px 1fr 360px">
 <div class="title" style="grid-column:1/4;gap:8px"><b>Tooner 2</b>{modes}<div class="r"><span class="btn sm">⏮</span><span class="btn sm pri">▶</span><span class="dim">frame 8 / 48</span></div></div>
 <div class="tools" style="position:static;margin:10px 0 10px 8px;align-self:start">{tools}</div>{stage}{side}{timeline}</div>'''

# ---- the preset library ----
groups = [('All', 40), ('Basic', 7), ('Squash & Stretch', 8), ('Shear / speed', 4), ('Convex & Concave', 5), ('Acting', 10), ('Elastic', 6)]
cards = ''.join(thumb_card(g, n, fn, k, n == 'Squash') for g, n, fn, k in PRESETS)
library = f'''<div class="card" style="position:absolute;left:24px;top:972px;width:1552px">
 <h4>Preset library <span class="dim small" style="font-weight:500">opens from ＋ Preset… · hover = live preview on the selected object · click = a layer at the playhead · drag onto any object</span></h4>
 <div style="display:flex;gap:6px;align-items:center">{"".join(f'<span class="btn sm" style="{"background:#2a3550;border-color:var(--accent)" if g == "All" else ""}">{g} {c}</span>' for g, c in groups)}<span class="btn sm" style="margin-left:12px">Mine 2</span>
  <span style="margin-left:auto;display:flex;gap:10px;align-items:center"><span class="dim">Length</span><span class="btn sm">12 f</span><span class="dim">Anchor</span><span class="seg"><span class="on">Bottom</span><span>Centre</span><span>Top</span></span><span class="dim">Intensity</span><span style="width:110px">{row("", 50, "100%").replace('<span></span>', '')}</span></span></div>
 <div style="display:grid;grid-template-columns:repeat(10,1fr);gap:8px">{cards}</div></div>'''

# ---- what it makes ----
def jump_frames(kind):
    out = ''; fr_ = [(0, 0.55, (30, 30), (0, 0)), (-12, 0.1, (150, 150), (8, -8)), (-70, 0, (165, 165), (14, -6)), (-104, 0, (120, 120), (20, -18)), (-62, 0, (40, 40), (6, 6)), (0, 0.5, (40, 40), (0, 0))]
    vel = [0, -1, -0.8, 0, 0.8, 0]
    for n, (y, cr, arm, leg) in enumerate(fr_):
        pr = hero(arm=arm, leg=leg, y=y, crouch=cr); bx = box_of(hero(arm=arm, leg=leg, y=y, crouch=0), 12); bx = (bx[0], y - 250, bx[2], y + 6)
        if kind == 0: D = [[(0, 0)] * 4 for _ in range(4)]
        elif kind == 1:
            s = .2 if n in (0, 5) else (-.16 if n in (1, 2, 4) else 0)
            D = moves(bx, 4, 4, (lambda t, u, v, s=s: ((u - .5) * s * 1.1, (1 - v) * s)), 0.5)
        else:
            sh = -vel[n] * .28; wob = .22 if n == 5 else 0; s = .22 if n in (0,) else (-.2 if n in (1, 2) else 0)
            D = moves(bx, 4, 4, (lambda t, u, v, sh=sh, wob=wob, s=s: ((1 - v) * (wob * 1.4) + (u - .5) * s, (1 - v) * (s + sh) + (u - .5) * 0)), 0.5)
        out += f'<g>{draw(pr, cage_map(bx, 4, 4, D), 64 + n * 100, 212, 0.5)}</g>'
    return out
jump = ''.join(f'<text x="12" y="{20 + r * 226}" font-size="12" font-weight="700" fill="#333">{t}</text><svg x="0" y="{r * 226}" width="640" height="226" overflow="visible"><line x1="20" y1="212" x2="630" y2="212" stroke="#c9bfa9" stroke-width="2"/>{jump_frames(r)}</svg>' for r, t in enumerate(('Bones only', '+ Squash & Stretch preset: anticipation, stretch up, squash on landing', '+ Spring on FFD: jelly - the top lags, wobbles after landing')))
def obj(prims, fnD, n, tx, ty, k=1.0, cage=True, nx=3, ny=3, persp=None):
    bx = box_of(prims, 8)
    if persp: f = persp_map(bx, persp(bx)); return draw(prims, f, tx, ty, k) + (f'<polygon points="{" ".join(f"{tx + x * k:.1f},{ty + y * k:.1f}" for x, y in persp(bx))}" fill="none" stroke="#4c9dff" stroke-width="1.6"/>' + ''.join(f'<rect x="{tx + x * k - 4:.1f}" y="{ty + y * k - 4:.1f}" width="8" height="8" fill="#fff" stroke="#1d3f6e" stroke-width="1.5"/>' for x, y in persp(bx)) if cage else '')
    D = moves(bx, nx, ny, fnD, n); return draw(prims, cage_map(bx, nx, ny, D), tx, ty, k) + (cage_svg(bx, nx, ny, D, tx, ty, k, pt=5, col='#4c9dff99') if cage else '')
breathe = PRESETS[14][2]; happy = PRESETS[16][2]
anyobj = f'''<svg width="520" height="300" style="background:#ece6d8;border-radius:8px"><line x1="0" y1="250" x2="520" y2="250" stroke="#c9bfa9" stroke-width="2"/>
 {obj(tree(), breathe, 0.0, 60, 250, 0.9, False)}{obj(tree(), lambda t, u, v: (breathe(t, u, v)[0] * 1.6 + (1 - v) * .1 * pk(t), breathe(t, u, v)[1] * 1.6), 0.5, 140, 250, 0.9)}
 <text x="100" y="282" font-size="11.5" font-weight="700" fill="#333" text-anchor="middle">Tree · Breathe + sway</text>
 {obj(sign(), None, 0, 330, 250, 1.0, True, persp=lambda b: [(b[0] + 26, b[1] + 16), (b[2] + 6, b[1] - 6), (b[2] + 6, b[3] + 4), (b[0] + 26, b[3] - 2)])}
 <text x="330" y="282" font-size="11.5" font-weight="700" fill="#333" text-anchor="middle">Sign · Perspective 2×2</text>
 {obj(mug(), happy, 0.5, 462, 250, 1.0, True, 3, 3)}
 <text x="462" y="282" font-size="11.5" font-weight="700" fill="#333" text-anchor="middle">Mug · Happy</text></svg>'''
bxh = box_of(H0, 14)
def fig(D, tx): return draw(H0, cage_map(bxh, 5, 5, D), tx, 236, 0.7)
D_sq = moves(bxh, 5, 5, PRESETS[6][2], 0.5, 0.7); Dz = [[(0, 0)] * 5 for _ in range(5)]
stack = f'''<svg width="360" height="300" style="background:#ece6d8;border-radius:8px"><line x1="0" y1="236" x2="360" y2="236" stroke="#c9bfa9" stroke-width="2"/>
 {fig(D_breathe, 60)}<text x="112" y="140" font-size="26" font-weight="700" fill="#333">+</text>{fig(D_sq, 175)}<text x="228" y="140" font-size="26" font-weight="700" fill="#333">=</text>{fig(add(D_breathe, D_sq), 295)}
 <text x="60" y="268" font-size="11" font-weight="700" fill="#333" text-anchor="middle">Breathe 60%</text><text x="175" y="268" font-size="11" font-weight="700" fill="#333" text-anchor="middle">Squash 70%</text><text x="295" y="268" font-size="11" font-weight="700" fill="#333" text-anchor="middle">both</text>
 <text x="180" y="290" font-size="10.5" fill="#555" text-anchor="middle">Intensity 0% = off without deleting</text></svg>'''
sq = PRESETS[6][2]
def clip_on(prims, tx, k, nx=4):
    bx = box_of(prims, 8); D = moves(bx, nx, nx, sq, 0.5, 0.8); return draw(prims, cage_map(bx, nx, nx, D), tx, 250, k) + cage_svg(bx, nx, nx, D, tx, 250, k, pt=5, col='#4c9dff88')
clipcard = f'''<svg width="896" height="292" style="background:#ece6d8;border-radius:8px"><line x1="0" y1="250" x2="896" y2="250" stroke="#c9bfa9" stroke-width="2"/>
 <g transform="translate(24,104)"><rect width="190" height="74" rx="10" fill="#1f3550" stroke="#4c9dff" stroke-width="2"/><text x="16" y="30" font-size="15" font-weight="700" fill="#fff">💾 My squash</text><text x="16" y="52" font-size="11.5" fill="#bcd6ff">FFD clip · 5×5 · 12 f · Mine</text></g>
 <path d="M222 141 L300 141" stroke="#4c9dff" stroke-width="3" marker-end="url(#ah2)"/><defs><marker id="ah2" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="#4c9dff"/></marker></defs>
 {clip_on(hero(arm=(14, 14)), 365, 0.82, 5)}{clip_on(tree(), 545, 1.0)}{clip_on(mug(), 695, 1.2)}{clip_on(blob(), 822, 1.1)}
 <text x="600" y="282" font-size="11.5" fill="#555" text-anchor="middle">the clip fits each object's own box: a character (after bones), a tree, a mug, a picture</text></svg>'''
results = f'''<div style="position:absolute;left:24px;top:1310px;width:1552px;display:grid;grid-template-columns:640px 520px 1fr;gap:12px;align-items:start">
 <div class="card" style="padding-bottom:6px;grid-row:1/3"><h4>One jump, three feels <span class="dim small" style="font-weight:500">the same bones, different FFD</span></h4><svg width="616" height="678" viewBox="0 0 640 678" style="background:#ece6d8;border-radius:8px">{jump}</svg></div>
 <div class="card"><h4>On any object <span class="dim small" style="font-weight:500">pictures, vectors, props, text</span></h4>{anyobj}</div>
 <div class="card"><h4>Layers add up</h4>{stack}</div>
 <div class="card" style="grid-column:2/4"><h4>One FFD clip, any object <span class="dim small" style="font-weight:500">Save as clip -> Mine -> drag it onto anything</span></h4>{clipcard}</div></div>'''
body = f'<style>.seg span{{white-space:nowrap}}</style><div style="position:absolute;left:24px;top:-2px;font-size:20px;font-weight:700">V6 · FFD - free-form deformation on any object and character (Cartoon Animator\'s FFD Editor + presets)</div><div style="position:absolute;left:0;top:14px">{win}</div>{library}{results}'
open('m12.html', 'w').write(page(body, 1600, 2010))
print('ok')

# Tooner for Blender — the face kit (stage 14B).
#
# A face is one Grease Pencil object (vector lines: sharp at any size) with a layer per part:
#   ears · eye whites · irises · pupils · highlights · upper and lower lids · brows · nose ·
#   inside of the mouth · upper and lower teeth · tongue · lips (shape) · mouth line · folds around the mouth
# Every part is generated from a few continuous controls (lid cover, brow height / angle, smile, open, ...), always
# with the same number of points. So every expression is the same strokes moved: Blender stores each expression as a
# per-point offset ("d_<name>") and a Geometry Nodes modifier adds them up, weighted. Sliding from one expression to
# another moves every point in a straight line between the two: real morphing, no pops, for all 35 expressions,
# the lip-sync mouths, the feature controls (look, blink, brows, smile, open) and your own saved expressions.
# Line style (crisp / soft / rough) = Grease Pencil modifiers after the morph.
import json
import math
import os

import bpy
from mathutils import Vector

# ---------------------------------------------------------------- the controls of one face
NEUTRAL = {
    "up": 0.0, "lo": 0.0, "tilt": 0.0, "crescent": 0.0, "pupil": 1.0, "lookx": 0.0, "looky": 0.0,
    "bh": 0.0, "ba": 0.0, "bc": 0.0, "bhL": 0.0, "bhR": 0.0,
    "smile": 0.0, "open": 0.0, "w": 1.0, "skew": 0.0, "teeth": 1.0, "tongue": 0.0, "press": 0.0,
    "upL": 0.0, "upR": 0.0, "loL": 0.0, "loR": 0.0, "scrunch": 0.0,
}
# the 35 expressions (overrides of the neutral face). up/lo: lid cover 0..1 · tilt: + = angry (inner corners down)
# · crescent: happy eyes · bh / ba / bc: brow height, angle (+ inner up = sad / worried, - = angry), curve ·
# smile -1..1 · open 0..1 · w mouth width · skew: one-sided mouth
EXPRESSIONS = {
    "calm": {},
    "happy": {"crescent": 0.55, "lo": 0.25, "bh": 0.35, "bc": 0.4, "smile": 0.9, "open": 0.25, "w": 1.15},
    "sad": {"up": 0.25, "ba": 0.8, "bh": 0.1, "smile": -0.7, "w": 0.85, "looky": -0.4},
    "angry": {"up": 0.25, "tilt": 0.8, "ba": -0.9, "bh": -0.35, "smile": -0.5, "open": 0.15, "w": 0.9},
    "confused": {"bhL": 0.5, "bhR": -0.3, "ba": 0.2, "smile": -0.15, "skew": 0.6, "w": 0.8, "lookx": 0.4},
    "pleased": {"crescent": 0.35, "up": 0.15, "bh": 0.2, "smile": 0.65, "w": 1.05},
    "pain": {"up": 0.6, "lo": 0.3, "tilt": -0.5, "ba": 0.9, "smile": -0.6, "open": 0.35, "w": 1.15, "teeth": 1.0},
    "scared": {"pupil": 0.65, "bh": 0.7, "ba": 0.7, "smile": -0.5, "open": 0.4, "w": 0.9},
    "serious": {"up": 0.2, "tilt": 0.3, "ba": -0.3, "bh": -0.15, "smile": -0.15, "w": 0.85},
    "silly": {"crescent": 0.3, "bhL": 0.5, "smile": 0.6, "open": 0.5, "tongue": 1.0, "skew": -0.4, "lookx": -0.5},
    "flirty": {"up": 0.4, "upR": 0.45, "bh": 0.25, "bc": 0.4, "smile": 0.5, "skew": 0.5, "w": 0.9, "lookx": 0.5},
    "nervous": {"pupil": 0.8, "ba": 0.6, "bh": 0.2, "smile": 0.3, "open": 0.12, "w": 1.1, "teeth": 1.0, "lookx": -0.5},
    "tired": {"up": 0.55, "lo": 0.15, "ba": 0.3, "bh": -0.2, "smile": -0.15, "w": 0.85, "looky": -0.3},
    "shocked": {"pupil": 0.7, "bh": 1.0, "bc": 0.6, "open": 0.75, "w": 0.75, "smile": -0.2},
    "irritated": {"up": 0.35, "tilt": 0.4, "ba": -0.5, "bh": -0.2, "smile": -0.3, "skew": 0.4, "w": 0.8},
    "wtf": {"bhL": 0.9, "bhR": -0.5, "ba": -0.2, "pupil": 0.75, "smile": -0.4, "open": 0.3, "skew": 0.5, "w": 0.8},
    "rage": {"up": 0.3, "tilt": 1.0, "ba": -1.0, "bh": -0.5, "pupil": 0.8, "smile": -0.6, "open": 0.55, "w": 1.25, "teeth": 1.0},
    "disgusted": {"up": 0.3, "lo": 0.25, "ba": -0.4, "bhL": -0.3, "smile": -0.45, "skew": -0.6, "scrunch": 1.0, "w": 0.9},
    "confident": {"up": 0.25, "bh": 0.1, "ba": -0.15, "smile": 0.45, "skew": 0.35, "w": 1.0},
    "drunk": {"up": 0.5, "upL": 0.2, "lo": 0.1, "ba": 0.2, "smile": 0.35, "skew": -0.6, "open": 0.15, "lookx": 0.3},
    "concerned": {"ba": 0.65, "bh": 0.15, "smile": -0.3, "w": 0.85},
    "curious": {"bhL": 0.6, "bhR": 0.1, "pupil": 1.15, "smile": 0.1, "w": 0.75, "lookx": 0.4},
    "pouty": {"up": 0.2, "ba": 0.4, "smile": -0.35, "w": 0.6, "press": 0.6},
    "sick": {"up": 0.45, "lo": 0.2, "ba": 0.5, "smile": -0.4, "skew": 0.3, "w": 0.85, "looky": -0.2},
    "laughing": {"crescent": 0.85, "lo": 0.3, "up": 0.3, "bh": 0.4, "bc": 0.5, "smile": 1.0, "open": 0.85, "w": 1.25, "tongue": 0.6},
    "shame": {"up": 0.45, "ba": 0.6, "smile": -0.2, "w": 0.75, "looky": -0.8, "lookx": 0.3},
    "incredulous": {"bhL": 0.8, "bhR": -0.2, "up": 0.15, "smile": -0.25, "skew": 0.5, "w": 0.8},
    "bored": {"up": 0.5, "bh": -0.15, "ba": 0.1, "smile": -0.1, "w": 0.7, "pupil": 0.9},
    "snooty": {"up": 0.4, "bh": 0.3, "ba": -0.1, "smile": -0.1, "skew": 0.3, "w": 0.75, "looky": -0.3, "lookx": -0.3},
    "cold": {"up": 0.3, "tilt": 0.2, "ba": -0.2, "smile": -0.2, "w": 0.7, "press": 0.4},
    "crying": {"up": 0.55, "lo": 0.3, "ba": 1.0, "bh": 0.2, "smile": -0.85, "open": 0.4, "w": 1.1},
    "devious": {"up": 0.35, "tilt": 0.6, "ba": -0.6, "bhL": 0.3, "smile": 0.65, "skew": 0.45, "w": 1.1, "lookx": 0.5},
    "pensive": {"up": 0.25, "ba": 0.25, "bhL": 0.2, "smile": -0.1, "skew": -0.3, "w": 0.7, "lookx": -0.5, "looky": 0.5},
    "excited": {"pupil": 1.25, "bh": 0.7, "bc": 0.5, "smile": 0.95, "open": 0.65, "w": 1.25, "tongue": 0.4},
    "triumph": {"crescent": 0.45, "up": 0.2, "bh": 0.2, "ba": -0.3, "smile": 0.9, "open": 0.4, "w": 1.2},
}
# lip-sync mouths (mouth only)
VISEMES = {
    "rest": {}, "A": {"open": 0.75, "w": 1.0}, "E": {"open": 0.35, "w": 1.25, "smile": 0.15}, "O": {"open": 0.6, "w": 0.62},
    "U": {"open": 0.25, "w": 0.5, "press": 0.2}, "MBP": {"open": 0.0, "w": 0.9, "press": 1.0}, "FV": {"open": 0.12, "w": 0.95, "teeth": 1.0},
    "L": {"open": 0.45, "w": 0.95, "tongue": 1.0},
}
# feature controls (the on-screen sliders / joysticks): the change from neutral at full strength
FEATURES = {
    "look_x": {"lookx": 1.0}, "look_y": {"looky": 1.0}, "blink_L": {"upL": 0.74, "loL": 0.36}, "blink_R": {"upR": 0.74, "loR": 0.36},
    "brow_up": {"bh": 1.0}, "brow_angle": {"ba": 1.0}, "smile": {"smile": 1.0}, "open": {"open": 0.8}, "pupil": {"pupil": 1.5},
}
MOUTH_KEYS = {"smile", "open", "w", "skew", "teeth", "tongue", "press"}

# ---------------------------------------------------------------- geometry (face units: head radius 1, centre 0,0)
N_ELL, N_HALF, N_CURVE, N_BROW = 40, 20, 24, 16
EYE = {"L": (0.36, 0.08), "R": (-0.36, 0.08)}     # the character's left eye is on picture right
ERX, ERY = 0.19, 0.22


def _lerp(a, b, t):
    return a + (b - a) * t


def _quad(p0, c, p1, n):
    out = []
    for i in range(n):
        t = i / (n - 1); u = 1 - t
        out.append((u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]))
    return out


def _ellipse(cx, cy, rx, ry, n=N_ELL):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def _eye_regions(cx, cy, side, p):
    """upper and lower lid shapes (filled with skin, inside the eye white) for this eye's controls"""
    sgn = 1 if side == "L" else -1
    up = min(1.0, p["up"] + p["up" + side])
    tilt = p["tilt"] * 0.35
    top = lambda x: cy + ERY * math.sqrt(max(0.0, 1 - ((x - cx) / ERX) ** 2))
    bot = lambda x: cy - ERY * math.sqrt(max(0.0, 1 - ((x - cx) / ERX) ** 2))
    # upper lid edge: comes down with `up`, tilted (inner corner lower when angry), gently curved
    def uline(x):
        k = (x - cx) / ERX
        return cy + ERY * 1.06 - up * 2.15 * ERY - tilt * ERY * (-k * sgn) - 0.10 * ERY * (1 - k * k) * min(1.0, up * 4)
    lo = min(1.0, p["lo"] + p["lo" + side]); cr = p["crescent"]
    def lline(x):
        k = (x - cx) / ERX
        return cy - ERY * 1.02 + lo * 1.4 * ERY + cr * 1.25 * ERY * (1 - k * k)

    def region(inside, edge, arc, other):
        xs = [cx - ERX + 2 * ERX * i / 400 for i in range(401)]
        ins = [x for x in xs if inside(x)]
        if not ins:
            x0 = cx; return [(x0, arc(x0))] * N_HALF + [(x0, arc(x0))] * N_HALF
        a, b = ins[0], ins[-1]
        A = [(x, arc(x)) for x in (_lerp(a, b, i / (N_HALF - 1)) for i in range(N_HALF))]
        B = [(x, other(x)) for x in (_lerp(b, a, i / (N_HALF - 1)) for i in range(N_HALF))]
        return A + B
    upper = region(lambda x: top(x) > uline(x), uline, top, lambda x: max(uline(x), bot(x)))
    lower = region(lambda x: bot(x) < lline(x), lline, bot, lambda x: min(lline(x), top(x)))
    return upper, lower


def _inside_ellipse(pt, cx, cy):
    dx, dy = (pt[0] - cx) / ERX, (pt[1] - cy) / ERY
    d = math.hypot(dx, dy)
    if d <= 0.96:
        return pt
    return (cx + dx / d * 0.96 * ERX, cy + dy / d * 0.96 * ERY)


def _brow(side, p):
    cx, cy = EYE[side]
    sgn = 1 if side == "L" else -1
    h = p["bh"] + p["bh" + side]
    base = cy + ERY + 0.13 + h * 0.09
    inner, outer = cx - sgn * 0.17, cx + sgn * 0.19
    a = p["ba"] * 0.07                      # + inner end up
    yi, yo = base + a, base - a * 0.4
    ctrl = ((inner + outer) / 2, (yi + yo) / 2 + 0.04 + p["bc"] * 0.05)
    mid = _quad((inner, yi), ctrl, (outer, yo), N_BROW)
    thick = [0.012 + 0.03 * math.sin(math.pi * (i / (N_BROW - 1)) ** 0.8) for i in range(N_BROW)]
    upper = [(x, y + t) for (x, y), t in zip(mid, thick)]
    lower = [(x, y - t) for (x, y), t in zip(mid, thick)][::-1]
    return upper + lower


def _mouth(p):
    my = -0.42
    hw = 0.28 * p["w"]
    sm, op, sk = p["smile"], p["open"], p["skew"]
    lc = (-hw, my + sm * 0.10 + sk * 0.05)
    rc = (hw, my + sm * 0.10 - sk * 0.05)
    ym = my - sm * 0.12
    press = p["press"]
    up_ctrl, lo_ctrl = (0, ym + op * 0.08), (0, ym - op * 0.62)
    up_in = _quad(lc, up_ctrl, rc, N_CURVE)
    lo_in = _quad(lc, lo_ctrl, rc, N_CURVE)
    inside = up_in + lo_in[::-1][1:-1]
    lip_t = 0.045 + press * 0.02
    up_out = _quad((lc[0] - 0.02, lc[1]), (0, up_ctrl[1] + lip_t * 2.2), (rc[0] + 0.02, rc[1]), N_CURVE)
    lo_out = _quad((lc[0] - 0.02, lc[1]), (0, lo_ctrl[1] - lip_t * 2.4), (rc[0] + 0.02, rc[1]), N_CURVE)
    lips = up_out + lo_out[::-1][1:-1]
    th = 0.075 * p["teeth"]
    teeth_up = up_in + [(u[0], max(u[1] - th, l[1])) for u, l in zip(up_in, lo_in)][::-1][1:-1]
    teeth_lo = [(l[0], min(l[1] + th * 0.55, u[1])) for u, l in zip(up_in, lo_in)] + lo_in[::-1][1:-1]
    # tongue: a rounded shape resting on the lower lip's middle, rising with `tongue` (never above the upper lip)
    qt = lambda t, c: ((1 - t) ** 2 * lc[0] + 2 * (1 - t) * t * c[0] + t * t * rc[0], (1 - t) ** 2 * lc[1] + 2 * (1 - t) * t * c[1] + t * t * rc[1])
    ts = [0.22 + 0.56 * i / (N_CURVE - 1) for i in range(N_CURVE)]
    t_lo = [qt(t, lo_ctrl) for t in ts]
    t_up = [qt(t, up_ctrl) for t in ts]
    tg = 0.12 * p["tongue"]
    tongue = [(x, min(y + 0.004 + tg * math.sin(math.pi * i / (N_CURVE - 1)), u[1] - 0.004)) for i, ((x, y), u) in enumerate(zip(t_lo, t_up))][::-1] + t_lo[1:-1]
    # folds around the mouth: deepen with the smile
    f = max(0.0, sm) * 0.06 + 0.005
    foldL = _quad((rc[0] + 0.03, rc[1] + 0.05), (rc[0] + 0.03 + f, rc[1]), (rc[0] + 0.01, rc[1] - 0.06 * (f / 0.065)), 8)
    foldR = _quad((lc[0] - 0.03, lc[1] + 0.05), (lc[0] - 0.03 - f, lc[1]), (lc[0] - 0.01, lc[1] - 0.06 * (f / 0.065)), 8)
    line = up_in[:]
    return {"mouth_inside": [inside], "teeth_up": [teeth_up], "teeth_lo": [teeth_lo], "tongue": [tongue], "lips": [lips],
            "mouth_line": [line], "folds": [foldL, foldR]}


def generate(p):
    """all parts' strokes (lists of (u, v)) for one set of controls; the point counts never change"""
    P = dict(NEUTRAL); P.update(p)
    out = {k: [] for k in PARTS}
    out["ears"] = [_quad((s * 0.97, 0.18), (s * 1.18, 0.05), (s * 0.97, -0.12), 12) + _quad((s * 0.97, -0.12), (s * 1.06, 0.03), (s * 0.97, 0.18), 12)[1:-1] for s in (1, -1)]
    for side in ("L", "R"):
        cx, cy = EYE[side]
        out["eye_white"].append(_ellipse(cx, cy, ERX, ERY))
        lx, ly = P["lookx"] * 0.09 * (1 if side == "L" else 1), P["looky"] * 0.09
        ir = 0.072 * P["pupil"]
        ic = (cx + lx, cy - 0.01 + ly)
        out["iris"].append([_inside_ellipse(q, cx, cy) for q in _ellipse(ic[0], ic[1], ir, ir * 1.05, 24)])
        out["pupil"].append([_inside_ellipse(q, cx, cy) for q in _ellipse(ic[0], ic[1], ir * 0.55, ir * 0.58, 20)])
        out["highlight"].append([_inside_ellipse(q, cx, cy) for q in _ellipse(ic[0] + ir * 0.35, ic[1] + ir * 0.35, ir * 0.22, ir * 0.22, 12)])
        u, l = _eye_regions(cx, cy, side, P)
        out["lid_up"].append(u); out["lid_lo"].append(l)
        out["brow"].append(_brow(side, P))
    sc = P["scrunch"] * 0.03
    out["nose"] = [_quad((0.02, -0.02 + sc), (-0.07, -0.14 + sc), (0.04, -0.17 + sc), 12)]
    out.update(_mouth(P))
    return out


# parts: draw order (back to front), closed or open, line + fill colour roles
PARTS = ["ears", "eye_white", "iris", "pupil", "highlight", "lid_lo", "lid_up", "brow", "nose", "lips", "mouth_inside",
         "tongue", "teeth_lo", "teeth_up", "mouth_line", "folds"]
LOOK = {   # part: (closed, line, fill, line width)
    "ears": (True, "line", "skin", 1.0), "eye_white": (True, "line", "white", 1.0), "iris": (True, None, "iris", 0.0),
    "pupil": (True, None, "ink", 0.0), "highlight": (True, None, "white", 0.0), "lid_lo": (True, "line", "skin", 0.8),
    "lid_up": (True, "line", "skin", 1.1), "brow": (True, None, "ink", 0.0), "nose": (False, "line", None, 0.9),
    "lips": (True, None, "lipcol", 0.0), "mouth_inside": (True, "line", "mouthcol", 0.9), "tongue": (True, None, "tonguecol", 0.0),
    "teeth_lo": (True, None, "teeth", 0.0), "teeth_up": (True, None, "teeth", 0.0), "mouth_line": (False, "line", None, 1.0),
    "folds": (False, "line", None, 0.7),
}
COLORS = {"line": (0.137, 0.122, 0.125), "skin": (0.996, 0.996, 0.992), "white": (1, 1, 1), "iris": (0.36, 0.52, 0.70), "ink": (0.12, 0.10, 0.10),
          "lipcol": (0.80, 0.42, 0.42), "teeth": (0.98, 0.97, 0.94), "mouthcol": (0.42, 0.12, 0.15), "tonguecol": (0.92, 0.48, 0.55)}


# ---------------------------------------------------------------- building it in Blender
def _lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def _gp_material(name, line, fill):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    if not m.grease_pencil:
        bpy.data.materials.create_gpencil_data(m)
    g = m.grease_pencil
    g.show_stroke = line is not None
    g.show_fill = fill is not None
    g.color = (*_lin(line), 1) if line is not None else (0, 0, 0, 0)
    if fill is not None:
        g.fill_color = (*_lin(fill), 1)
    return m


def _strokes_into(drawing, strokes, closed, radius, z_of):
    drawing.add_strokes([len(s) for s in strokes])
    for i, (st, pts) in enumerate(zip(drawing.strokes, strokes)):
        st.cyclic = closed
        if closed:
            st.fill_id = i + 1          # Blender 5: a stroke fills only with a fill id (and a fill material)
        for p, (u, v) in zip(st.points, pts):
            p.position = z_of(u, v)
            p.radius = radius


def build_face(name="Face", size=0.3, colors=None, line_width=None, mouth="line"):
    """a new face object (Grease Pencil) facing -Y, in the X-Z plane, `size` = head radius in metres"""
    C = dict(COLORS); C.update(colors or {})
    if line_width is None:
        line_width = size * 0.032            # line weight follows the face's size
    gp = bpy.data.grease_pencils.new(name)
    ob = bpy.data.objects.new(name, gp)
    bpy.context.scene.collection.objects.link(ob)
    ob.use_grease_pencil_lights = False          # flat cartoon colours, exactly as set (not shaded by scene lights)
    pos = lambda u, v: Vector((u * size, 0.0, v * size))
    base = generate({})
    mats = {}
    for part in PARTS:
        closed, line, fill, lw = LOOK[part]
        key = (line, fill)
        if key not in mats:
            m = _gp_material("face_%s_%s" % (line or "noline", fill or "nofill"), C.get(line) if line else None, C.get(fill) if fill else None)
            gp.materials.append(m); mats[key] = len(gp.materials) - 1
        L = gp.layers.new(part)
        dr = L.frames.new(1).drawing
        _strokes_into(dr, base[part], closed, line_width * max(lw, 0.25) if line else line_width * 0.05, pos)
        for st in dr.strokes:
            st.material_index = mats[key]
    ob["tooner_face"] = 1
    ob["tooner_face_size"] = size
    ob["mouth_style"] = 0.0 if mouth == "line" else 1.0
    _store_shapes(ob, size)
    _morph_modifier(ob)
    from . import gpwave
    for part in PARTS:
        gpwave.set_part_wave(ob, part, WAVE_PARTS.get(part, 0.0))
    gpwave.add_wave(ob, size, after="Tooner face morph")
    set_mouth_style(ob, mouth)
    return ob


# how much each part goes wavy with the line_wave slider (set your own with gpwave.set_part_wave)
WAVE_PARTS = {"mouth_line": 1.0, "lips": 1.0, "mouth_inside": 1.0, "teeth_up": 1.0, "teeth_lo": 1.0, "tongue": 1.0, "brow": 1.0, "folds": 0.0, "nose": 0.0, "ears": 0.3, "eye_white": 0.0}


def _deltas(p, base, size):
    g = generate(p)
    return {part: [[((a[0] - b[0]) * size, 0.0, (a[1] - b[1]) * size) for a, b in zip(sa, sb)] for sa, sb in zip(g[part], base[part])] for part in PARTS}


def all_shapes():
    """name -> controls, for every stored offset: expressions (x_), lip-sync mouths (v_), features (f_)"""
    out = {}
    for n, e in EXPRESSIONS.items():
        out["x_" + n] = e
    for n, e in VISEMES.items():
        out["v_" + n] = e
    for n, e in FEATURES.items():
        out["f_" + n] = e
    return out


def _store_shapes(ob, size):
    base = generate({})
    for key, ctl in all_shapes().items():
        write_delta(ob, key, _deltas(ctl, base, size))
    # your saved expressions (from the library) come along on every new face
    extra = []
    for name, e in library_expressions().items():
        if "controls" in e:
            write_delta(ob, "x_" + name, _deltas(e["controls"], base, size))
        elif "offsets" in e:
            f = size / max(1e-6, e.get("size", size))
            write_delta(ob, "x_" + name, {part: [[(a * f, b * f, c * f) for a, b, c in st] for st in sts] for part, sts in e["offsets"].items()})
        else:
            continue
        extra.append("x_" + name)
    ob["tooner_extra"] = extra


# shapes that pull the parts they touch TO a target instead of adding on top: a blink closes the eye from any
# expression (adding the closing offset to an already half-shut "bored" lid would push it past closed)
OVERRIDE = ("f_blink_L", "f_blink_R")


def write_delta(ob, key, d):
    """store one offset set as the point attribute d_<key> on every part (override shapes also get m_<key>: 1 on
    every point of a stroke the shape moves)"""
    gp = ob.data
    for L in gp.layers:
        dr = L.frames[0].drawing
        name = "d_" + key
        at = dr.attributes.get(name) or dr.attributes.new(name, "FLOAT_VECTOR", "POINT")
        flat = [v for stroke in d.get(L.name, []) for v in stroke]
        n = len(at.data)
        for i in range(n):
            at.data[i].vector = flat[i] if i < len(flat) else (0, 0, 0)
        if key in OVERRIDE:
            mk = dr.attributes.get("m_" + key) or dr.attributes.new("m_" + key, "FLOAT", "POINT")
            mask = [1.0 if any(abs(c) > 1e-9 for v in stroke for c in v) else 0.0
                    for stroke in d.get(L.name, []) for v in stroke]
            for i in range(len(mk.data)):
                mk.data[i].value = mask[i] if i < len(mask) else 0.0


def _morph_modifier(ob):
    """the morph: position += sum of weight x offset over every stored shape; each weight is a control on the face
    object (keyable custom properties), wired by drivers. Override shapes (blinks) then pull the strokes they touch
    toward their own target: position = mix(position, rest + offset, weight)"""
    keys = list(all_shapes().keys()) + list(ob.get("tooner_extra", []))
    ng = bpy.data.node_groups.new(ob.name + "_morph", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, Lk = ng.nodes, ng.links
    gi = N.new("NodeGroupInput"); go = N.new("NodeGroupOutput")
    total = None
    for k in keys:
        ng.interface.new_socket(k, in_out="INPUT", socket_type="NodeSocketFloat")
    for i, k in enumerate([k for k in keys if k not in OVERRIDE]):
        na = N.new("GeometryNodeInputNamedAttribute"); na.data_type = "FLOAT_VECTOR"; na.inputs["Name"].default_value = "d_" + k
        sc = N.new("ShaderNodeVectorMath"); sc.operation = "SCALE"
        Lk.new(na.outputs["Attribute"], sc.inputs[0]); Lk.new(gi.outputs[k], sc.inputs["Scale"])
        na.location = (0, -i * 160); sc.location = (220, -i * 160)
        if total is None:
            total = sc.outputs[0]
        else:
            add = N.new("ShaderNodeVectorMath"); add.operation = "ADD"; add.location = (440, -i * 160)
            Lk.new(total, add.inputs[0]); Lk.new(sc.outputs[0], add.inputs[1]); total = add.outputs[0]
    pos = N.new("GeometryNodeInputPosition"); pos.location = (440, 200)
    cur = N.new("ShaderNodeVectorMath"); cur.operation = "ADD"; cur.location = (600, 200)
    Lk.new(pos.outputs[0], cur.inputs[0]); Lk.new(total, cur.inputs[1]); cur = cur.outputs[0]
    for j, k in enumerate([k for k in keys if k in OVERRIDE]):
        na = N.new("GeometryNodeInputNamedAttribute"); na.data_type = "FLOAT_VECTOR"; na.inputs["Name"].default_value = "d_" + k
        nm = N.new("GeometryNodeInputNamedAttribute"); nm.data_type = "FLOAT"; nm.inputs["Name"].default_value = "m_" + k
        tg = N.new("ShaderNodeVectorMath"); tg.operation = "ADD"
        Lk.new(pos.outputs[0], tg.inputs[0]); Lk.new(na.outputs["Attribute"], tg.inputs[1])
        fac = N.new("ShaderNodeMath"); fac.operation = "MULTIPLY"; fac.use_clamp = True
        Lk.new(gi.outputs[k], fac.inputs[0]); Lk.new(nm.outputs["Attribute"], fac.inputs[1])
        mx = N.new("ShaderNodeMix"); mx.data_type = "VECTOR"
        Lk.new(fac.outputs[0], mx.inputs[0]); Lk.new(cur, mx.inputs[4]); Lk.new(tg.outputs[0], mx.inputs[5])
        for q, nd in enumerate((na, nm, tg, fac, mx)):
            nd.location = (760 + q * 180, 400 + j * 260)
        cur = mx.outputs[1]
    sp = N.new("GeometryNodeSetPosition"); sp.location = (1700, 0)
    Lk.new(gi.outputs["Geometry"], sp.inputs["Geometry"]); Lk.new(cur, sp.inputs["Position"]); Lk.new(sp.outputs[0], go.inputs[0])
    m = ob.modifiers.new("Tooner face morph", "NODES"); m.node_group = ng
    ids = {it.name: it.identifier for it in ng.interface.items_tree if getattr(it, "in_out", "") == "INPUT" and it.name != "Geometry"}
    for k in keys:
        prop = k
        if prop not in ob:
            ob[prop] = 1.0 if k in ("x_calm", "v_rest") else 0.0
            ob.id_properties_ui(prop).update(min=-1.0 if k.startswith("f_") else 0.0, max=1.0, soft_min=-1.0 if k.startswith("f_") else 0.0, soft_max=1.0)
        path = 'modifiers["%s"].properties.inputs.%s.value' % (m.name, ids[k])
        fc = ob.driver_add(path)
        d = fc.driver; d.type = "AVERAGE"
        v = d.variables.new(); v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % prop
    return m


def set_mouth_style(ob, style):
    """'line': the mouth is a line (open shows the inside); 'lips': lips drawn as a shape"""
    ob["mouth_style"] = 0.0 if style == "line" else 1.0
    for L in ob.data.layers:
        if L.name == "lips":
            L.hide = style == "line"


# ---------------------------------------------------------------- expressions: set, mix, key
def expression_names(ob=None):
    extra = [k[2:] for k in (ob.get("tooner_extra", []) if ob else []) if k.startswith("x_")]
    return list(EXPRESSIONS.keys()) + [k for k in extra if k not in EXPRESSIONS]


def set_expression(ob, name, amount=1.0, frame=None, behavior=None, mix=False):
    """go to an expression: its weight -> amount, the others -> 0 (or kept, with mix); keyed at `frame` with the
    in-between look (snappy / elastic / ... the same behaviours as the body)"""
    for k in list(ob.keys()):
        if k.startswith("x_") and not mix:
            ob[k] = 0.0
    ob["x_" + name] = amount
    if frame is not None:
        for k in list(ob.keys()):
            if k.startswith("x_"):
                ob.keyframe_insert('["%s"]' % k, frame=frame)
        _style_keys(ob, frame, behavior or {"style": "snappy", "amount": 0.4})


def set_viseme(ob, name, frame=None):
    from . import packs
    if ob.get("pack_mouth") and packs.set_viseme(ob, name, frame):
        return
    for k in list(ob.keys()):
        if k.startswith("v_"):
            ob[k] = 1.0 if k == "v_" + name else 0.0
            if frame is not None:
                ob.keyframe_insert('["%s"]' % k, frame=frame)


def _style_keys(ob, frame, beh):
    from .compat import fcurves_of
    from .inbetween import _set_segment
    for fc in fcurves_of(ob):
        kps = sorted(fc.keyframe_points, key=lambda k: k.co[0])
        for i, k in enumerate(kps):
            if i + 1 < len(kps) and abs(kps[i + 1].co[0] - frame) < 0.5:
                _set_segment(k, beh, kps[i + 1].co[1] - k.co[1])
        fc.update()


# ---------------------------------------------------------------- your own expressions and shapes
def _lib(kind):
    from .poses import user_library
    d = os.path.join(user_library(), kind)
    os.makedirs(d, exist_ok=True)
    return d


def library_expressions():
    """your saved expressions: name -> {"controls": {...}} or {"offsets": {...}, "size": m}"""
    out = {}
    try:
        d = _lib("face_expressions")
    except Exception:
        return out
    for f in sorted(os.listdir(d)):
        if f.endswith(".json"):
            try:
                e = json.load(open(os.path.join(d, f), encoding="utf-8"))
                if e.get("name") and e["name"] not in EXPRESSIONS:
                    out[e["name"]] = e
            except (OSError, ValueError):
                pass
    return out


def user_expressions():
    return library_expressions()


def current_offsets(ob):
    """how far every point of the face is moved from its neutral shape right now (evaluated), per part"""
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = {}
    for L, Le in zip(ob.data.layers, ev.data.layers):
        a, b = L.frames[0].drawing, Le.frames[0].drawing
        out[L.name] = [[tuple(pe.position - p.position) for p, pe in zip(s.points, se.points)] for s, se in zip(a.strokes, b.strokes)]
    return out


def save_expression(ob, name):
    """the face as it looks now (any mix of expressions, features, and hand edits) becomes a new expression: stored on
    this face as an offset set, and in your library as a file"""
    d = current_offsets(ob)
    key = "x_" + name
    write_delta(ob, key, d)
    extra = list(ob.get("tooner_extra", []))
    if key not in extra:
        extra.append(key)
        ob["tooner_extra"] = extra
        rebuild_morph(ob)
    path = os.path.join(_lib("face_expressions"), name.replace(" ", "_") + ".json")
    json.dump({"name": name, "kind": "face_expression", "size": ob.get("tooner_face_size", 0.3), "offsets": d}, open(path, "w", encoding="utf-8"))
    return path


def rebuild_morph(ob):
    """re-make the morph modifier (after adding expressions), first in the stack, keeping the controls' values"""
    for m in list(ob.modifiers):
        if m.name == "Tooner face morph":
            ng = m.node_group
            ob.modifiers.remove(m)
            if ng and ng.users == 0:
                bpy.data.node_groups.remove(ng)
    if ob.animation_data:
        for fc in list(ob.animation_data.drivers):
            if fc.data_path.startswith('modifiers["Tooner face morph"]'):
                ob.animation_data.drivers.remove(fc)
    m = _morph_modifier(ob)
    i = list(ob.modifiers).index(m)
    if i > 0:
        ob.modifiers.move(i, 0)
    return m


def save_shape(ob, part, name):
    """a part's current strokes saved as a shape in your library (re-used on any face's part of the same kind)"""
    L = ob.data.layers[part]
    size = ob.get("tooner_face_size", 0.3)
    strokes = [[(p.position.x / size, p.position.z / size) for p in s.points] for s in L.frames[0].drawing.strokes]
    path = os.path.join(_lib("face_shapes"), name.replace(" ", "_") + ".json")
    json.dump({"name": name, "part": part, "strokes": strokes}, open(path, "w", encoding="utf-8"))
    return path


def _resample(pts, n):
    if len(pts) == n:
        return pts
    L = [0.0]
    for a, b in zip(pts, pts[1:]):
        L.append(L[-1] + math.dist(a, b))
    out = []
    for i in range(n):
        s = L[-1] * i / max(1, n - 1)
        j = max(1, next((k for k in range(1, len(L)) if L[k] >= s), len(L) - 1))
        w = (s - L[j - 1]) / max(1e-9, L[j] - L[j - 1])
        out.append((_lerp(pts[j - 1][0], pts[j][0], w), _lerp(pts[j - 1][1], pts[j][1], w)))
    return out


def apply_shape(ob, part, shape):
    """give a part a saved shape: resampled to the part's point count, so every expression still morphs it"""
    L = ob.data.layers[part]
    size = ob.get("tooner_face_size", 0.3)
    dr = L.frames[0].drawing
    for st, src in zip(dr.strokes, shape["strokes"]):
        pts = _resample([tuple(q) for q in src], len(st.points))
        for p, (u, v) in zip(st.points, pts):
            p.position = (u * size, 0.0, v * size)
    dr.tag_positions_changed()


# ---------------------------------------------------------------- line style
LINE_PRESETS = {
    "crisp": {"thickness": 1.0, "smooth": 0.0, "noise": 0.0, "boil": 0.0},
    "soft": {"thickness": 1.25, "smooth": 0.6, "noise": 0.0, "boil": 0.0},
    "sketchy": {"thickness": 1.0, "smooth": 0.0, "noise": 0.004, "boil": 1.0},   # pencil jitter, re-drawn each frame
    "marker": {"thickness": 1.45, "smooth": 0.3, "noise": 0.0008, "boil": 0.0},
}


def set_line_style(ob, preset="crisp"):
    """Blender Grease Pencil modifiers after the morph: thickness, smooth, noise (rough; 'boil' re-rolls it per frame)"""
    if preset == "rough":
        preset = "sketchy"
    s = LINE_PRESETS[preset] if isinstance(preset, str) else preset
    for mod in list(ob.modifiers):
        if mod.name.startswith("Line "):
            ob.modifiers.remove(mod)
    th = ob.modifiers.new("Line thickness", "GREASE_PENCIL_THICKNESS")
    th.thickness_factor = s["thickness"]
    if s["smooth"] > 0:
        sm = ob.modifiers.new("Line smooth", "GREASE_PENCIL_SMOOTH"); sm.factor = s["smooth"]; sm.step = 2; sm.use_keep_shape = True
    if s["noise"] > 0:
        nz = ob.modifiers.new("Line noise", "GREASE_PENCIL_NOISE"); nz.factor = s["noise"]; nz.factor_strength = 0; nz.factor_thickness = 0.3
        nz.noise_scale = 0.4
        nz.use_random = s["boil"] > 0
        nz.step = 2
    ob["line_style"] = preset if isinstance(preset, str) else "custom"


# ---------------------------------------------------------------- attaching to a character
def face_area(rig):
    """where a face goes on a character: the head drawing's visible part (below a hat / helmet / hair over it),
    -> (centre, radius) in world space"""
    head = [o for o in rig.children if str(o.get("tooner_part", "")).lower() in ("head", "face")]
    if not head:
        b = rig.data.bones.get("head")
        return (rig.matrix_world @ b.head_local, 0.15) if b else (Vector((0, 0, 1)), 0.15)
    vs = [o.matrix_world @ v.co for o in head for v in o.data.vertices]
    x0, x1 = min(v.x for v in vs), max(v.x for v in vs)
    z0, z1 = min(v.z for v in vs), max(v.z for v in vs)
    y0 = min(v.y for v in vs)
    from .rig import classify
    acc = [o for o in rig.children if o.type == "MESH" and classify(str(o.get("tooner_part", "")))[0] == "acc"]
    top = z1
    if acc:
        av = [o.matrix_world @ v.co for o in acc for v in o.data.vertices]
        mid = [v for v in av if x0 + (x1 - x0) * 0.25 < v.x < x0 + (x1 - x0) * 0.75 and z0 < v.z < z1]
        if mid:
            top = min(top, min(v.z for v in mid))
    # the face goes in front of the head and the hair / hat over it, but behind "front" layers (hair_front)
    acc_y = min([y0] + ([(o.matrix_world @ v.co).y for o in acc if "front" not in str(o.get("tooner_part", "")).lower()
                         for v in o.data.vertices] if acc else []))
    # as wide as the head (ears at its sides); the eyes just under whatever covers the top of the head
    r = (x1 - x0) / 2 * 0.98
    cz = z0 + (z1 - z0) / 2 if top >= z1 - 1e-6 else max(z0 + r * 0.5, top - 0.55 * r)
    return Vector(((x0 + x1) / 2, min(y0, acc_y), cz)), r


def attach_to_character(face, rig, head_bone="head", offset=(0.0, -0.01, 0.0)):
    """the face rides on the character's head bone, centred on the head art"""
    from mathutils import Matrix
    pb = rig.pose.bones[head_bone]
    face.parent = rig
    face.parent_type = "BONE"
    face.parent_bone = head_bone
    bone = rig.data.bones[head_bone]
    c, r = face_area(rig)
    # bone parenting hangs a child off the bone's tail: cancel that rest placement, then place the face in the world
    face.matrix_parent_inverse = (rig.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))).inverted()
    face.matrix_basis = Matrix.Translation(c + Vector(offset))
    return r


# ---------------------------------------------------------------- on-screen controls (in the 3D view)
# Each control is a frame (a square or a line) with a ball inside; drag the ball (G), key it (K). The ball's
# position adds to the face's own control values, so panel sliders, keys and on-screen balls all work together.
CTL = 0.4          # control size (a box's half width, a slider's length) in face sizes
CONTROLS = {   # name: (offset beside the face in face units, kind, ball x -> feature, ball z -> feature, z sign)
    "look":   ((2.0, 0.55), "box", "f_look_x", "f_look_y", 1),
    "blink_L": ((2.75, 0.95), "line", None, "f_blink_L", 1),
    "blink_R": ((3.05, 0.95), "line", None, "f_blink_R", 1),
    "brows":  ((2.0, -0.45), "box", "f_brow_angle", "f_brow_up", 1),
    "mouth":  ((2.0, -1.45), "box", "f_smile", "f_open", -1),
    "mix":    ((2.6, -1.3), "hline", "mix", None, 1),
    # feature packs: drag along the bar to morph through the pack's drawings; the first notch = off (panel picks)
    "eyes_bar": ((2.6, -0.2), "hline", "pack_eyes", None, 1),
    "lips_bar": ((2.6, -0.6), "hline", "pack_mouth", None, 1),
}
PACK_CONTROLS = {"eyes_bar", "lips_bar"}            # shown when the face uses a pack
CLASSIC_CONTROLS = {"brows", "mouth", "mix"}        # only move the classic parts: hidden while packs replace them
BAR_OFF = 0.03                                      # the bar's "off" notch (fraction of its length)


def _empty(name, display, size, parent, loc):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.empty_display_type = display
    e.empty_display_size = size
    e.parent = parent
    e.location = loc
    e.hide_render = True
    return e


def add_controls(face):
    """the on-screen joysticks / sliders for a face, beside it, wired into its morph"""
    s = face.get("tooner_face_size", 0.3)
    made = {}
    # the board hangs on the character (not on the head bone that the face rides): posing never moves it, so the
    # face is not re-evaluated on every bone move (that was the pose-mode lag)
    holder = face.parent if (face.parent and face.parent.type == "ARMATURE") else None
    bpy.context.view_layer.update()
    fm = face.matrix_world.copy()
    for name, ((ox, oz), kind, fx, fz, zsign) in CONTROLS.items():
        frame = _empty("%s_ctl_%s" % (face.name, name), "CUBE" if kind == "box" else "SINGLE_ARROW", s * CTL, holder, (0, 0, 0))
        frame["tooner_board"] = face.name
        if kind == "box":
            frame.scale = (1, 0.02, 1)
        elif kind == "line":
            frame.rotation_euler = (math.pi, 0, 0)           # arrow points down: drag down to close
        else:
            frame.rotation_euler = (0, math.pi / 2, 0)       # sideways slider
        from mathutils import Matrix, Euler
        frame.matrix_world = fm @ Matrix.Translation((ox * s, 0, oz * s)) @ Euler(frame.rotation_euler).to_matrix().to_4x4() @ Matrix.Diagonal(tuple(frame.scale) + (1,))
        ball = _empty("%s_%s" % (face.name, name), "SPHERE", s * 0.075, frame, (0, 0, 0))
        ball.hide_render = True
        # moves only along its slider (no end stops: drag past the frame to push further; Range multiplies)
        c = ball.constraints.new("LIMIT_LOCATION"); c.owner_space = "LOCAL"; c.use_transform_limit = True
        lim = s * CTL
        c.use_min_y = c.use_max_y = True
        c.min_y = c.max_y = 0
        if kind != "box":
            c.use_min_x = c.use_max_x = True
            c.min_x = c.max_x = 0
        ball["tooner_ctl"] = name
        made[name] = (ball, lim, kind, fx, fz, zsign)
    face["tooner_controls"] = [n for n in made]
    face["ctl_gain"] = 1.0
    face.id_properties_ui("ctl_gain").update(min=0.0, max=100.0, soft_min=0.0, soft_max=5.0,
                                             description="How far the on-screen controls push (1 = the frame is the normal range)")
    for k in list(face.keys()):
        if k.startswith("f_"):          # feature values: no 0..1 cage
            face.id_properties_ui(k).update(min=-100.0, max=100.0, soft_min=-1.0, soft_max=1.0)
    _wire_controls(face, made)
    from . import packs
    if any(face.get("pack_" + f) for f in packs.FEATURES):
        packs._pack_modifier(face)          # the pack reads the balls too
        if "line_wave" in face:
            from . import gpwave
            gpwave.add_wave(face, s, after=packs.MOD)
    update_board(face)
    face["mix_a"] = "calm"; face["mix_b"] = "happy"
    set_mix_pair(face, "calm", "happy")
    return made


def control_ball(face, name):
    return bpy.data.objects.get("%s_%s" % (face.name, name))


def update_board(face):
    """show the controls that do something for this face: pack bars with packs, classic controls without"""
    packed = bool(face.get("pack_eyes") or face.get("pack_mouth"))
    for name in face.get("tooner_controls", []):
        fr = bpy.data.objects.get("%s_ctl_%s" % (face.name, name))
        ball = control_ball(face, name)
        hide = (name in PACK_CONTROLS and not face.get("pack_" + ("eyes" if name == "eyes_bar" else "mouth"))) or \
               (name in CLASSIC_CONTROLS and packed)
        for o in (fr, ball):
            if o:
                o.hide_viewport = hide


def _wire_controls(face, made):
    """feature inputs of the morph = the face's own value + the ball's offset (normalised to -1..1)"""
    m = face.modifiers.get("Tooner face morph")
    ids = {it.name: it.identifier for it in m.node_group.interface.items_tree if getattr(it, "in_out", "") == "INPUT"}
    for name, (ball, lim, kind, fx, fz, zsign) in made.items():
        for feat, axis, sign in ((fx, "LOC_X", 1), (fz, "LOC_Z", zsign)):
            if not feat or feat not in ids:
                continue
            path = 'modifiers["%s"].properties.inputs.%s.value' % (m.name, ids[feat])
            fc = face.animation_data.drivers.find(path) or face.driver_add(path)
            d = fc.driver; d.type = "SCRIPTED"
            for v in list(d.variables):
                d.variables.remove(v)
            v = d.variables.new(); v.name = "p"; v.type = "SINGLE_PROP"; v.targets[0].id = face; v.targets[0].data_path = '["%s"]' % feat
            b = d.variables.new(); b.name = "b"; b.type = "TRANSFORMS"; b.targets[0].id = ball
            b.targets[0].transform_type = axis; b.targets[0].transform_space = "LOCAL_SPACE"
            g = d.variables.new(); g.name = "g"; g.type = "SINGLE_PROP"; g.targets[0].id = face; g.targets[0].data_path = '["ctl_gain"]'
            d.expression = "p + %s * b * g / %.6f" % ("-1" if sign < 0 else "1", lim)


def set_mix_pair(face, a, b):
    """the expression slider morphs from expression a (ball at the start) to b (ball at the end)"""
    m = face.modifiers.get("Tooner face morph")
    ids = {it.name: it.identifier for it in m.node_group.interface.items_tree if getattr(it, "in_out", "") == "INPUT"}
    ball = bpy.data.objects.get("%s_mix" % face.name)
    face["mix_a"], face["mix_b"] = a, b
    lim = face.get("tooner_face_size", 0.3) * CTL
    for key, ident in ids.items():
        if not key.startswith("x_"):
            continue
        path = 'modifiers["%s"].properties.inputs.%s.value' % (m.name, ident)
        fc = face.animation_data.drivers.find(path)
        if not fc:
            continue
        d = fc.driver
        for v in list(d.variables):
            if v.name == "s":
                d.variables.remove(v)
        d.type = "SCRIPTED"
        if not any(v.name == "p" for v in d.variables):
            for v in list(d.variables):
                d.variables.remove(v)
            v = d.variables.new(); v.name = "p"; v.type = "SINGLE_PROP"; v.targets[0].id = face; v.targets[0].data_path = '["%s"]' % key
        if ball is not None and key in ("x_" + a, "x_" + b):
            s = d.variables.new(); s.name = "s"; s.type = "TRANSFORMS"; s.targets[0].id = ball
            s.targets[0].transform_type = "LOC_Z"; s.targets[0].transform_space = "LOCAL_SPACE"
            t = "(s / %.6f)" % lim
            d.expression = "p + %s" % (t if key == "x_" + b else "(1 - %s)" % t)
        else:
            d.expression = "p"


# ---------------------------------------------------------------- blinks
def key_blink(face, frame, double=False, length=5, which=("L", "R")):
    """key a blink (closed at frame+2, open again at frame+length); a double blink repeats it straight after"""
    starts = [frame] + ([frame + length + 1] if double else [])
    for f0 in starts:
        for f, v in ((f0, 0.0), (f0 + 2, 1.0), (f0 + length, 0.0)):
            for side in which:
                face["f_blink_" + side] = v
                face.keyframe_insert('["f_blink_%s"]' % side, frame=f)
    return starts[-1] + length


def auto_blink(face, start, end, every=60, double_chance=0.25, seed=1):
    """natural blinking over a frame range: a blink every ~`every` frames (varied), sometimes a double blink"""
    import random
    rnd = random.Random(seed)
    f = start + rnd.randint(6, max(7, every // 2))
    n = 0
    while f < end - 8:
        f = key_blink(face, f, double=rnd.random() < double_chance) + int(every * rnd.uniform(0.6, 1.4))
        n += 1
    return n

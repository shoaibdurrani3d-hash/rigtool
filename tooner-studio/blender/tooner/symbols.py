# Tooner: emotion symbols (anger veins, sweat drops, sparkles, ZZZ, ?!, hearts, shock lines, steam, tears, dizzy
# stars, light bulb, fire, halo...) as animated Grease Pencil drawings on the face.
#
# Every symbol is an SVG in library/symbols (yours go in your library's symbols folder: any SVG works). Each
# <g id="..."> group is a PART: it becomes its own Grease Pencil layer, turning and scaling about its own centre,
# so a symbol can be animated as one piece (single animations, on the object) or part by part with a delay
# between parts (multipart animations, on the layers): three drops dripping one after another, ZZZ rising one by
# one, lines bursting out, stars orbiting. Everything is ordinary keyframes: change them in the Graph Editor.
import math
import os
import random

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
BUILTIN = os.path.join(HERE, "library", "symbols")

R_, B_, Y_, K_, P_, W_, O_, G_ = "#e8322b", "#4aa3e8", "#ffd23a", "#1e1e24", "#ff6fa8", "#ffffff", "#ff8a1f", "#8fd14f"


def _svg(groups, w=100, h=100):
    s = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d">' % (w, h)]
    for gid, body in groups:
        s.append('<g id="%s">%s</g>' % (gid, body))
    s.append("</svg>")
    return "\n".join(s)


def _line(d, col=K_, w=5):
    return '<path d="%s" fill="none" stroke="%s" stroke-width="%g" stroke-linecap="round" stroke-linejoin="round"/>' % (d, col, w)


def _fill(d, col, line=K_, w=3):
    return '<path d="%s" fill="%s" stroke="%s" stroke-width="%g" stroke-linejoin="round"/>' % (d, col, line, w)


def _drop(x, y, s, col=B_):
    return _fill("M%g %g C%g %g %g %g %g %g C%g %g %g %g %g %g Z" % (x, y - 10 * s, x + 8 * s, y, x + 7 * s, y + 9 * s, x, y + 9 * s,
                                                                      x - 7 * s, y + 9 * s, x - 8 * s, y, x, y - 10 * s), col)


def _star(cx, cy, r, col=Y_, n=5, inner=0.45):
    pts = []
    for i in range(2 * n):
        rr = r if i % 2 == 0 else r * inner
        a = math.pi * i / n - math.pi / 2
        pts.append("%g %g" % (cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return _fill("M" + " L".join(pts) + " Z", col)


def _heart(cx, cy, s, col=P_):
    return _fill("M%g %g C%g %g %g %g %g %g C%g %g %g %g %g %g Z" % (
        cx, cy + 9 * s, cx - 14 * s, cy - 1 * s, cx - 8 * s, cy - 13 * s, cx, cy - 5 * s,
        cx + 8 * s, cy - 13 * s, cx + 14 * s, cy - 1 * s, cx, cy + 9 * s), col)


def _puff(cx, cy, s, col=W_):
    return _fill("M%g %g a%g %g 0 0 1 %g %g a%g %g 0 0 1 %g %g a%g %g 0 0 1 %g %g a%g %g 0 0 1 %g %g Z" % (
        cx - 10 * s, cy + 4 * s, 6 * s, 6 * s, 4 * s, -10 * s, 7 * s, 7 * s, 12 * s, -2 * s, 6 * s, 6 * s, 6 * s, 10 * s,
        8 * s, 6 * s, -22 * s, 2 * s), col)


def _sparkle(cx, cy, r, col=Y_):
    return _star(cx, cy, r, col, n=4, inner=0.25)


SYMBOLS = {  # name: (svg, anchor, single animation, multipart animation, description)
    "anger_vein": (_svg([("a", _line("M30 42 Q40 40 42 30", R_, 7)), ("b", _line("M58 30 Q60 40 70 42", R_, 7)),
                         ("c", _line("M70 58 Q60 60 58 70", R_, 7)), ("d", _line("M42 70 Q40 60 30 58", R_, 7))]),
                   "top_right", "pulse", "pulse_seq", "Anger vein"),
    "sweat_drops": (_svg([("a", _drop(40, 35, 1.3)), ("b", _drop(62, 48, 1.0)), ("c", _drop(45, 68, 0.8))]), "top_right", "drip", "drip_seq", "Sweat drops"),
    "sweat_drop": (_svg([("a", _drop(50, 50, 2.2))]), "top_right", "drip", "drip_seq", "One big sweat drop"),
    "sparkles": (_svg([("a", _sparkle(35, 35, 16)), ("b", _sparkle(68, 50, 11)), ("c", _sparkle(42, 72, 8))]), "top_left", "pop", "twinkle", "Sparkles"),
    "zzz": (_svg([("a", _line("M25 70 L40 70 L25 85 L40 85", K_, 5)), ("b", _line("M45 48 L62 48 L45 65 L62 65", K_, 6)),
                  ("c", _line("M66 20 L86 20 L66 40 L86 40", K_, 7))]), "above_right", "float", "rise_seq", "Sleeping ZZZ"),
    "question": (_svg([("a", _fill("M38 30 C38 12 66 12 66 30 C66 42 52 44 52 56 L52 62 L46 62 L46 54 C46 40 60 38 60 30 C60 22 44 22 44 30 Z", B_)),
                       ("b", _fill("M45 70 h8 v8 h-8 Z", B_))]), "above_right", "wiggle", "stagger_pop", "Question mark"),
    "exclaim": (_svg([("a", _fill("M44 14 h12 l-3 48 h-6 Z", R_)), ("b", _fill("M45 70 h10 v10 h-10 Z", R_))]), "above_right", "pop", "stagger_pop", "Exclamation"),
    "exclaim2": (_svg([("a", _fill("M30 14 h11 l-3 46 h-5 Z", R_)), ("b", _fill("M31 68 h9 v9 h-9 Z", R_)),
                       ("c", _fill("M58 14 h11 l-3 46 h-5 Z", R_)), ("d", _fill("M59 68 h9 v9 h-9 Z", R_))]), "above_right", "shake", "stagger_pop", "Double exclamation"),
    "interrobang": (_svg([("a", _fill("M24 14 h11 l-3 46 h-5 Z", R_)), ("b", _fill("M25 68 h9 v9 h-9 Z", R_)),
                          ("c", _fill("M50 30 C50 12 78 12 78 30 C78 42 64 44 64 56 L64 60 L58 60 L58 54 C58 40 72 38 72 30 C72 22 56 22 56 30 Z", B_)),
                          ("d", _fill("M57 68 h8 v8 h-8 Z", B_))]), "above_right", "pop", "stagger_pop", "?! together"),
    "hearts": (_svg([("a", _heart(35, 70, 1.3)), ("b", _heart(62, 48, 1.0)), ("c", _heart(42, 24, 0.8))]), "above_right", "float", "rise_seq", "Floating hearts"),
    "heart_broken": (_svg([("a", _fill("M50 80 C30 64 22 52 28 40 C33 30 44 30 50 38 L45 50 L52 58 L46 70 Z", R_)),
                           ("b", _fill("M50 80 L56 70 L50 58 L57 50 L50 38 C56 30 67 30 72 40 C78 52 70 64 50 80 Z", R_))]), "above_right", "shake", "split", "Broken heart"),
    "lightbulb": (_svg([("bulb", _fill("M50 22 C34 22 28 36 32 46 C35 54 42 56 42 64 L58 64 C58 56 65 54 68 46 C72 36 66 22 50 22 Z", Y_)
                         + _fill("M42 66 h16 v6 h-16 Z M44 74 h12 v5 h-12 Z", "#bdbdbd")),
                        ("r1", _line("M50 4 L50 12", Y_, 5)), ("r2", _line("M22 16 L28 22", Y_, 5)), ("r3", _line("M78 16 L72 22", Y_, 5)),
                        ("r4", _line("M12 40 L20 40", Y_, 5)), ("r5", _line("M88 40 L80 40", Y_, 5))]), "above", "pop", "stagger_pop", "Idea light bulb"),
    "dizzy_stars": (_svg([("a", _star(20, 50, 11)), ("b", _star(50, 40, 9)), ("c", _star(80, 50, 11)),
                          ("ring", '<ellipse cx="50" cy="52" rx="42" ry="12" fill="none" stroke="#1e1e24" stroke-width="2.5"/>')]),
                    "above", "spin", "orbit", "Dizzy stars"),
    "spiral": (_svg([("a", _line("M" + " L".join("%.1f %.1f" % (50 + (2 + 3.6 * t) * math.cos(t), 50 + (2 + 3.6 * t) * math.sin(t)) for t in [i * 0.25 for i in range(46)]), K_, 4))]),
               "top_right", "spin", "pulse_seq", "Spiral"),
    "scribble": (_svg([("a", _line("M" + " L".join("%.1f %.1f" % (50 + 30 * math.cos(t) + 9 * math.cos(t * 4.1), 44 + 18 * math.sin(t) + 9 * math.sin(t * 3.7)) for t in [i * 0.12 for i in range(70)]), K_, 2.5)),
                       ("rain", _line("M36 72 l-3 10 M50 74 l-3 10 M64 72 l-3 10", B_, 3))]), "above", "shake", "stagger_pop", "Frustrated scribble"),
    "steam": (_svg([("a", _puff(28, 72, 1.0)), ("b", _puff(50, 48, 1.2)), ("c", _puff(74, 26, 1.4))]), "top_right", "float", "rise_seq", "Angry steam puffs"),
    "shock_lines": (_svg([("l%d" % i, _line("M%g %g L%g %g" % (50 + 30 * math.cos(a), 50 + 30 * math.sin(a), 50 + 46 * math.cos(a), 50 + 46 * math.sin(a)), K_, 4))
                          for i, a in enumerate([math.radians(d) for d in range(-150, 31, 30)])]), "above", "pulse", "radiate", "Shock lines"),
    "emphasis": (_svg([("a", _line("M30 70 L18 52", K_, 5)), ("b", _line("M48 62 L46 40", K_, 5)), ("c", _line("M64 70 L78 54", K_, 5))]),
                 "top_right", "pop", "radiate", "Surprise tick lines"),
    "gloom_lines": (_svg([("l%d" % i, _line("M%g 10 L%g %g" % (22 + 14 * i, 22 + 14 * i, 60 + (i % 2) * 18), "#5a4a8a", 4)) for i in range(5)]),
                    "forehead", "fade", "drip_seq", "Gloom lines"),
    "blush": (_svg([("L", _line("M10 50 l8 -12 M20 52 l8 -12 M30 54 l8 -12", P_, 4)), ("R", _line("M62 54 l8 -12 M72 52 l8 -12 M82 50 l8 -12", P_, 4))]),
              "cheeks", "fade", "twinkle", "Blush lines"),
    "tears": (_svg([("L", _fill("M22 10 C18 40 14 70 10 96 L22 96 C24 70 26 40 28 10 Z", B_)), ("R", _fill("M72 10 C74 40 76 70 78 96 L90 96 C86 70 82 40 78 10 Z", B_))]),
              "eyes", "drip", "drip_seq", "Streaming tears"),
    "music_notes": (_svg([("a", _fill("M30 76 a7 6 0 1 0 0.1 0 Z M36 76 L36 46 L42 46 L42 76 Z", K_)),
                          ("b", _fill("M64 56 a7 6 0 1 0 0.1 0 Z M70 56 L70 24 L84 20 L84 26 L76 30 L76 56 Z", K_))]), "above_right", "float", "rise_seq", "Music notes"),
    "bolts": (_svg([("a", _fill("M30 10 L18 46 L30 46 L22 80 L44 38 L32 38 L40 10 Z", Y_)), ("b", _fill("M66 20 L58 46 L66 46 L60 70 L76 42 L68 42 L74 20 Z", Y_))]),
              "top_right", "shake", "flicker", "Lightning bolts"),
    "dots": (_svg([("a", '<circle cx="28" cy="60" r="7" fill="#1e1e24"/>'), ("b", '<circle cx="50" cy="60" r="7" fill="#1e1e24"/>'),
                   ("c", '<circle cx="72" cy="60" r="7" fill="#1e1e24"/>')]), "above", "fade", "stagger_pop", "Silent dots ..."),
    "cross_vein": (_svg([("a", _line("M38 26 L34 74 M62 26 L58 74 M24 40 L76 38 M22 60 L74 58", R_, 6))]), "top_right", "pulse", "pulse_seq", "# vein"),
    "burst": (_svg([("a", _star(50, 50, 44, Y_, n=10, inner=0.6)), ("b", _star(50, 50, 22, O_, n=8, inner=0.55))]), "above", "pop", "stagger_pop", "Impact burst"),
    "rain_cloud": (_svg([("cloud", _puff(50, 40, 2.0, "#9aa3b5")), ("r1", _line("M34 62 l-4 14", B_, 4)), ("r2", _line("M50 64 l-4 14", B_, 4)),
                         ("r3", _line("M66 62 l-4 14", B_, 4))]), "above", "float", "drip_seq", "Rain cloud"),
    "fire": (_svg([("a", _fill("M20 90 C8 70 18 52 26 40 C28 56 36 58 38 48 C40 62 46 70 40 90 Z", O_)),
                   ("b", _fill("M40 90 C30 60 44 36 50 10 C56 36 70 60 60 90 Z", "#ff5a1f")),
                   ("c", _fill("M60 90 C54 70 60 62 62 48 C64 58 72 56 74 40 C82 52 92 70 80 90 Z", O_))]), "around", "pulse", "flicker", "Fire aura"),
    "halo": (_svg([("a", '<ellipse cx="50" cy="50" rx="40" ry="11" fill="none" stroke="#ffd23a" stroke-width="7"/>')]), "halo", "float", "pulse_seq", "Halo"),
    "slime_drips": (_svg([("a", _fill("M20 10 h12 v40 a6 6 0 0 1 -12 0 Z", G_)), ("b", _fill("M46 10 h10 v58 a5 5 0 0 1 -10 0 Z", G_)),
                          ("c", _fill("M70 10 h12 v30 a6 6 0 0 1 -12 0 Z", G_))]), "forehead", "drip", "drip_seq", "Slime drips"),
}
# where a symbol goes on the face: (x, z) in face sizes, size in face sizes
ANCHORS = {"top_right": ((0.95, 0.8), 0.7), "top_left": ((-0.95, 0.8), 0.7), "above": ((0.0, 1.45), 1.0), "above_right": ((0.85, 1.25), 0.75),
           "forehead": ((0.0, 0.6), 0.8), "cheeks": ((0.0, -0.2), 1.2), "eyes": ((0.0, -0.4), 1.0), "around": ((0.0, 0.35), 2.8),
           "halo": ((0.0, 1.4), 1.1), "center": ((0.0, 0.0), 0.8)}
BEHIND = {"around"}          # drawn behind the head (an aura), not over the face
SINGLE = ["pop", "bounce_in", "float", "pulse", "wiggle", "spin", "shake", "fade", "drip"]
MULTI = ["stagger_pop", "rise_seq", "radiate", "drip_seq", "twinkle", "orbit", "flicker", "pulse_seq", "split"]


def write_library():
    os.makedirs(BUILTIN, exist_ok=True)
    for n, (svg, *_rest) in SYMBOLS.items():
        open(os.path.join(BUILTIN, n + ".svg"), "w").write(svg)


def library_dirs():
    from .poses import user_library
    u = os.path.join(user_library(), "symbols")
    os.makedirs(u, exist_ok=True)
    return [BUILTIN, u]


def list_symbols():
    out = {}
    for d in library_dirs():
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if f.lower().endswith(".svg"):
                    out[f[:-4]] = os.path.join(d, f)
    return out


# ---------------------------------------------------------------- build
def build(face, name, anchor=None, size=None, pos=None):
    """put a symbol on a face (or any object): a Grease Pencil object, one layer per part -> object"""
    from . import svgimport, gpchar
    path = list_symbols().get(name)
    if not path:
        raise KeyError("no symbol " + name)
    meta = SYMBOLS.get(name)
    anchor = anchor or (meta[1] if meta else "top_right")
    (ax, az), asz = ANCHORS.get(anchor, ANCHORS["top_right"])
    s = face.get("tooner_face_size", 0.3) if face else 0.3
    size = (size or asz) * s
    els = svgimport.read_svg(path)
    x0, y0, x1, y1 = svgimport._bounds(els)
    span = max(x1 - x0, y1 - y0, 1e-6)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    k = size / span
    to = lambda q: (( q[0] - cx) * k, (cy - q[1]) * k)
    gp = bpy.data.grease_pencils.new("sym_" + name)
    ob = bpy.data.objects.new(((face.name + "_") if face else "") + name, gp)
    coll = face.users_collection[0] if face and face.users_collection else bpy.context.scene.collection
    coll.objects.link(ob)
    ob.use_grease_pencil_lights = False
    ob["tooner_symbol"] = name
    if face:
        ob.parent = face
    depth = 0.25 * s if anchor in BEHIND else -0.003
    ob.location = (pos[0] * s, depth, pos[1] * s) if pos else (ax * s, depth, az * s)
    mats = {}
    homes = {}
    parts = {}
    for e in els:
        parts.setdefault(e.part, []).append(e)
    for part, es in parts.items():
        # the part's own centre is its layer's pivot
        allp = [to(q) for e in es for sb in e.subs for q in gpchar._sample(sb)]
        pcx = (min(p[0] for p in allp) + max(p[0] for p in allp)) / 2
        pcz = (min(p[1] for p in allp) + max(p[1] for p in allp)) / 2
        strokes = []
        fid = 0
        for e in es:
            st = e.style
            fill = svgimport._color(st.get("fill"))
            stroke = svgimport._color(st.get("stroke"))
            sw = svgimport._num(st.get("stroke-width"), 1.0) * k
            polys = [(gpchar._sample(sb), sb["closed"]) for sb in e.subs]
            if fill and (any(c for _, c in polys) or len(polys) == 1):
                mi = gpchar._material(gp, mats, fill, 1.0, "fill")
                outer = sorted([p for p, _ in polys], key=lambda P: -abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))))
                groups = []
                for P in outer:
                    par = next((g for Q, g in groups if gpchar._inside(P[0], Q)), None)
                    if par is None:
                        fid += 1; par = fid
                    groups.append((P, par))
                    strokes.append((P, True, 0.0003 * s, mi, par))
            if stroke and sw > 0:
                mi = gpchar._material(gp, mats, stroke, 1.0, "line")
                for P, closed in polys:
                    strokes.append((P, closed, sw / 2, mi, 0))
        L = gp.layers.new(part)
        dr = L.frames.new(1).drawing
        dr.add_strokes([len(P) for P, *_ in strokes])
        for (P, closed, rad, mi, fg), stk in zip(strokes, dr.strokes):
            stk.cyclic = closed; stk.material_index = mi; stk.fill_id = fg
            for pt, q in zip(stk.points, P):
                x, z = to(q)
                pt.position = (x - pcx, 0.0, z - pcz); pt.radius = rad
        L.translation = (pcx, 0.0, pcz)
        homes[part] = (pcx, 0.0, pcz)
    ob["homes"] = homes
    return ob


# ---------------------------------------------------------------- animation (ordinary keyframes)
def _kl(ob, layer, prop, frame, value):
    L = ob.data.layers[layer]
    setattr(L, prop, value)
    ob.data.keyframe_insert('layers["%s"].%s' % (layer, prop), frame=frame)


def _ko(ob, prop, frame, value):
    setattr(ob, prop, value)
    ob.keyframe_insert(prop, frame=frame)


def _interp_all(ob, mode="BEZIER", back=None):
    from .compat import fcurves_of
    for idb in (ob, ob.data):
        for fc in fcurves_of(idb):
            for kp in fc.keyframe_points:
                if mode == "BACK":
                    kp.interpolation = "BACK"; kp.easing = "EASE_OUT"; kp.back = back or 2.2
                elif mode:
                    kp.interpolation = mode


def clear(ob):
    for idb in (ob, ob.data):
        if idb.animation_data:
            idb.animation_data_clear()
    ob.hide_viewport = ob.hide_render = False
    for L in ob.data.layers:
        L.translation = tuple(ob["homes"].get(L.name, (0, 0, 0))) if "homes" in ob else (0, 0, 0); L.rotation = (0, 0, 0); L.scale = (1, 1, 1); L.opacity = 1.0
    ob.scale = (1, 1, 1); ob.rotation_euler = (0, 0, 0)


def animate(ob, anim, start, length=36, stagger=4, strength=1.0, loop=True, seed=0):
    """single animations move the whole symbol (pop, bounce_in, float, pulse, wiggle, spin, shake, fade, drip);
    multipart animations move each part with `stagger` frames between parts (stagger_pop, rise_seq, radiate,
    drip_seq, twinkle, orbit, flicker, pulse_seq, split). The symbol pops in at `start` and out at start+length."""
    rnd = random.Random(seed)
    parts = [L.name for L in ob.data.layers]
    end = start + length
    a = strength
    hm = ob.get("homes", {})
    home = {L.name: Vector(tuple(hm[L.name]) if L.name in hm else (0, 0, 0)) for L in ob.data.layers}
    sz = max(home[p].length for p in parts) + 1e-3 if parts else 0.05
    loc0 = ob.location.copy()
    S0 = Vector((1, 1, 1))
    if anim in SINGLE:
        if anim in ("pop", "pulse", "wiggle", "spin", "shake", "float", "fade", "drip"):
            _ko(ob, "scale", start, (0.0, 0.0, 0.0)); _ko(ob, "scale", start + 4, S0 * (1 + 0.3 * a)); _ko(ob, "scale", start + 7, S0)
        if anim == "bounce_in":
            _ko(ob, "location", start, loc0 + Vector((0, 0, 0.12 * a))); _ko(ob, "scale", start, S0)
            _ko(ob, "location", start + 10, loc0)
        if anim == "pulse":
            f = start + 7
            while f < end - 6:
                _ko(ob, "scale", f + 4, S0 * (1 + 0.22 * a)); _ko(ob, "scale", f + 8, S0); f += 8
        if anim == "wiggle":
            f = start + 7; sgn = 1
            while f < end - 4:
                _ko(ob, "rotation_euler", f, (0, sgn * 0.25 * a, 0)); f += 4; sgn = -sgn
        if anim == "spin":
            _ko(ob, "rotation_euler", start, (0, 0, 0)); _ko(ob, "rotation_euler", end, (0, -2 * math.pi * a * max(1, length // 24), 0))
        if anim == "shake":
            f = start + 7
            while f < end - 4:
                _ko(ob, "location", f, loc0 + Vector(((rnd.random() - 0.5) * 0.02 * a, 0, (rnd.random() - 0.5) * 0.02 * a))); f += 2
            _ko(ob, "location", end - 4, loc0)
        if anim in ("float", "drip"):
            dz = 0.12 * a if anim == "float" else -0.12 * a
            _ko(ob, "location", start + 7, loc0); _ko(ob, "location", end, loc0 + Vector((0, 0, dz)))
        if anim == "fade":
            for L in parts:
                _kl(ob, L, "opacity", start, 0.0); _kl(ob, L, "opacity", start + 8, 1.0)
                _kl(ob, L, "opacity", end - 8, 1.0); _kl(ob, L, "opacity", end, 0.0)
        else:
            _ko(ob, "scale", end - 4, S0 * (1.1 if anim != "float" else 1.0)); _ko(ob, "scale", end, (0.0, 0.0, 0.0))
    else:
        n = len(parts)
        if anim == "orbit":
            _ko(ob, "scale", start, (0.0, 0.0, 0.0)); _ko(ob, "scale", start + 5, S0 * 1.15); _ko(ob, "scale", start + 8, S0)
            _ko(ob, "scale", end - 4, S0); _ko(ob, "scale", end, (0.0, 0.0, 0.0))
        for i, p in enumerate(parts):
            t0 = start + i * stagger
            h = home[p]
            out = h.normalized() if h.length > 1e-4 else Vector((0, 0, 1))
            if anim in ("stagger_pop", "pulse_seq", "split", "radiate", "flicker"):
                _kl(ob, p, "scale", start, (0, 0, 0)); _kl(ob, p, "scale", t0, (0, 0, 0))
                _kl(ob, p, "scale", t0 + 4, (1.3 * a, 1.3 * a, 1.3 * a)); _kl(ob, p, "scale", t0 + 7, (1, 1, 1))
            if anim == "pulse_seq":
                f = t0 + 7
                while f < end - 6:
                    _kl(ob, p, "scale", f + 4, (1 + 0.25 * a,) * 3); _kl(ob, p, "scale", f + 8, (1, 1, 1)); f += 8
            if anim == "radiate":
                f = t0 + 7
                while f < end - 6:
                    _kl(ob, p, "translation", f, tuple(h)); _kl(ob, p, "translation", f + 5, tuple(h + out * sz * 0.35 * a)); _kl(ob, p, "translation", f + 10, tuple(h)); f += 10
            if anim == "split":
                side = Vector((-1 if i % 2 == 0 else 1, 0, 0))
                _kl(ob, p, "translation", t0 + 10, tuple(h)); _kl(ob, p, "translation", end - 6, tuple(h + side * sz * 0.6 * a + Vector((0, 0, -sz * 0.3 * a))))
                _kl(ob, p, "rotation", t0 + 10, (0, 0, 0)); _kl(ob, p, "rotation", end - 6, (0, -side.x * 0.5, 0))
            if anim == "flicker":
                f = t0 + 7
                while f < end - 4:
                    v = 1 + (rnd.random() - 0.3) * 0.35 * a
                    _kl(ob, p, "scale", f, (1 + (rnd.random() - 0.5) * 0.2 * a, 1, v)); f += 2
            if anim in ("rise_seq", "drip_seq"):
                cycle = max(12, length // 2)
                dz = (0.35 if anim == "rise_seq" else -0.45) * sz * a
                f = t0
                while f < end - 2:
                    _kl(ob, p, "translation", f, tuple(h)); _kl(ob, p, "opacity", f, 0.0)
                    _kl(ob, p, "opacity", f + 3, 1.0)
                    _kl(ob, p, "translation", f + cycle, tuple(h + Vector((0, 0, dz)))); _kl(ob, p, "opacity", f + cycle, 0.0)
                    f += cycle
                    if not loop:
                        break
            if anim == "twinkle":
                f = t0
                while f < end - 2:
                    _kl(ob, p, "scale", f, (0, 0, 0)); _kl(ob, p, "scale", f + 5, (1.2 * a,) * 3); _kl(ob, p, "scale", f + 10, (0, 0, 0))
                    _kl(ob, p, "rotation", f, (0, 0, 0)); _kl(ob, p, "rotation", f + 10, (0, -0.8, 0))
                    f += 10 + rnd.randint(2, 8)
            if anim == "orbit":
                ring = p == "ring"
                if ring:
                    continue
                ph = i / max(1, n - 1) * 2 * math.pi
                steps = 12
                for j in range(steps + 1):
                    f = start + j * length / steps
                    ang = ph + 2 * math.pi * j / steps
                    _kl(ob, p, "translation", int(f), (math.cos(ang) * sz * 0.9, 0, math.sin(ang) * sz * 0.3))
            if anim not in ("rise_seq", "drip_seq", "twinkle", "orbit"):
                _kl(ob, p, "scale", end - 3, (1, 1, 1)); _kl(ob, p, "scale", end, (0, 0, 0))
    # nice motion: overshoot on pops, smooth elsewhere
    from .compat import fcurves_of
    for idb in (ob, ob.data):
        for fc in fcurves_of(idb):
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
            if anim == "orbit" and fc.data_path.endswith("translation"):
                for kp in fc.keyframe_points:
                    kp.handle_left_type = kp.handle_right_type = "AUTO"
    # visible only while it plays (a layer scaled to 0 still draws its line width as a dot)
    for prop in ("hide_viewport", "hide_render"):
        for fr, v in ((start - 1, True), (start, False), (end + 1, True)):
            if fr < 0:
                continue
            setattr(ob, prop, v); ob.keyframe_insert(prop, frame=fr)
    for fc in fcurves_of(ob):
        if fc.data_path in ("hide_viewport", "hide_render"):
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"
    ob["anim"] = anim
    return end


def add(face, name, start, length=36, anim=None, multipart=True, stagger=4, strength=1.0, anchor=None, size=None):
    """build + animate in one go (default animation for the symbol, single or multipart)"""
    ob = build(face, name, anchor, size)
    meta = SYMBOLS.get(name)
    anim = anim or ((meta[3] if multipart else meta[2]) if meta else ("stagger_pop" if multipart else "pop"))
    animate(ob, anim, start, length, stagger, strength)
    return ob

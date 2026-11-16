# Tooner: liquid / mood fill inside the head — the face filling up with colour, with particles in it.
#
# A Grease Pencil object on the face, clipped to the head's outline by a mask layer:
#   - the liquid comes in from any direction (Angle; 0 = rising from the bottom), spreads from a point (Radial,
#     with an Origin), or closes in from the edges (Ring);
#   - its front has a shape: flat, wave, bumps, zigzag, drips, blobby — and morphs between two shapes (Shape A,
#     Shape B, Morph), with its size (Amplitude), how many (Frequency) and a wobble over time (Wobble);
#   - Level 0..1 is how full the head is: key it with the in-between styles (snappy, elastic, bounce...) — fill()
#     does that for you;
#   - particles inside the liquid: bubbles, stars, hearts, sparkles, drops, squares, rings, flowers... (any mix),
#     rising (or spreading) with their own speed, size, amount, spin;
#   - colours: liquid (solid or gradient), surface line, particles — all keyable.
# Every setting is a custom property on the object (keyable), wired into a geometry-nodes modifier by simple
# drivers. Several fills can be stacked on one face (anger rising + gloom from the top...).
import math
import random

import bpy
from mathutils import Matrix, Vector

MOD = "Tooner liquid"
SHAPES = [("flat", "Flat", ""), ("wave", "Wave", ""), ("bumps", "Bumps", ""), ("zigzag", "Zigzag", ""), ("drips", "Drips", ""),
          ("blobby", "Blobby", "")]
MODES = [("linear", "From a side", "Rises from a side (Angle)"), ("radial", "From a point", "Spreads out from a point (Origin)"),
         ("ring", "From the edges", "Closes in from the outline")]
PARTICLES = ["bubble", "star", "heart", "sparkle", "drop", "square", "ring", "flower", "dot", "note", "skull", "bolt"]
PROPS = {   # name: (default, min, max, description)
    "level": (0.0, 0.0, 1.0, "How full: 0 empty, 1 full"),
    "mode": (0, 0, 2, "0 from a side, 1 from a point, 2 from the edges"),
    "angle": (0.0, -360.0, 360.0, "Where it comes from (degrees): 0 bottom, 90 left, 180 top, -90 right"),
    "origin_x": (0.0, -1.5, 1.5, "Start point for 'from a point' (head sizes)"),
    "origin_y": (-0.6, -1.5, 1.5, ""),
    "shape_a": (1, 0, 5, "Front shape A: 0 flat, 1 wave, 2 bumps, 3 zigzag, 4 drips, 5 blobby"),
    "shape_b": (4, 0, 5, "Front shape B"),
    "morph": (0.0, 0.0, 1.0, "Shape A -> B"),
    "amplitude": (0.08, 0.0, 0.6, "How tall the front's shapes are"),
    "frequency": (3.0, 0.0, 12.0, "How many waves / bumps / drips"),
    "wobble": (0.6, -5.0, 5.0, "How fast the front moves (per second)"),
    "p_amount": (0.6, 0.0, 1.0, "How many particles show"),
    "p_size": (0.09, 0.0, 0.5, "Particle size (head sizes)"),
    "p_speed": (0.35, -3.0, 3.0, "Particle rise / spread speed"),
    "p_spin": (0.5, -6.0, 6.0, "Particle spin"),
    "p_sway": (0.06, 0.0, 0.5, "Side to side drift"),
    "p_shine": (1.0, 0.0, 1.0, "Shine dot on bubbles, drops, hearts"),
    "grad_depth": (0.35, 0.0, 3.0, "How deep the colour bands go (the gradient), in head sizes"),
    "edge_noise": (0.0, 0.0, 0.5, "Rough / bumpy liquid edge"),
    "edge_noise_size": (0.3, 0.01, 5.0, "Size of the bumps"),
    "edge_smooth": (0.0, 0.0, 1.0, "Soften the liquid edge"),
}
COLORS = {"liquid": (0.55, 0.25, 0.85, 1.0), "liquid2": (0.25, 0.08, 0.45, 1.0), "surface": (0.85, 0.7, 1.0, 1.0), "particle": (0.95, 0.9, 1.0, 1.0)}


# ---------------------------------------------------------------- particle shapes (unit size, centred)
def _shape(kind, n=24):
    P = []
    if kind in ("bubble", "dot"):
        r = 1.0 if kind == "bubble" else 0.6
        P = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    elif kind == "ring":
        P = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)) for i in range(n)]
    elif kind == "star":
        P = [((1.0 if i % 2 == 0 else 0.42) * math.sin(math.pi * i / 5), (1.0 if i % 2 == 0 else 0.42) * math.cos(math.pi * i / 5)) for i in range(10)]
    elif kind == "sparkle":
        P = [((1.0 if i % 2 == 0 else 0.18) * math.sin(math.pi * i / 4), (1.0 if i % 2 == 0 else 0.18) * math.cos(math.pi * i / 4)) for i in range(8)]
    elif kind == "heart":
        for i in range(n):
            t = 2 * math.pi * i / n
            P.append((16 * math.sin(t) ** 3 / 17, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 17 + 0.15))
    elif kind == "drop":
        for i in range(n):
            t = 2 * math.pi * i / n
            P.append((0.7 * math.sin(t) * (1 - math.cos(t)) / 2 * 1.4, -math.cos(t)))
    elif kind == "square":
        P = [(-0.8, -0.8), (0.8, -0.8), (0.8, 0.8), (-0.8, 0.8)]
    elif kind == "flower":
        P = [((0.55 + 0.45 * abs(math.cos(2.5 * 2 * math.pi * i / 40))) * math.cos(2 * math.pi * i / 40),
              (0.55 + 0.45 * abs(math.cos(2.5 * 2 * math.pi * i / 40))) * math.sin(2 * math.pi * i / 40)) for i in range(40)]
    elif kind == "note":
        P = [(-0.6, -0.9), (-0.1, -0.9), (-0.05, 0.9), (0.6, 0.6), (0.6, 0.3), (0.1, 0.5), (0.1, -0.6), (-0.6, -0.6)]
    elif kind == "skull":
        for i in range(n):
            t = 2 * math.pi * i / n
            P.append((0.9 * math.cos(t), 0.8 * math.sin(t) + (0.25 if math.sin(t) > 0 else 0) - (0.35 if abs(math.cos(t)) < 0.4 and math.sin(t) < 0 else 0)))
    elif kind == "bolt":
        P = [(0.1, 1.0), (-0.55, -0.05), (-0.05, -0.05), (-0.25, -1.0), (0.55, 0.15), (0.05, 0.15), (0.35, 1.0)]
    return P or _shape("bubble", n)


def _lc(c):
    from .facekit import _lin
    return (*_lin(c[:3]), c[3] if len(c) > 3 else 1.0)


def _material(gp, name, kind, rgba, rgba2=None):
    m = bpy.data.materials.new(name)
    bpy.data.materials.create_gpencil_data(m)
    g = m.grease_pencil
    if kind == "line":
        g.show_fill = False; g.show_stroke = True; g.color = _lc(rgba)
    else:
        g.show_fill = True; g.show_stroke = False; g.fill_color = _lc(rgba); g.color = (0, 0, 0, 0)
        if rgba2 is not None:
            g.mix_color = _lc(rgba2)          # gradient colour, used when gradient is on (set_gradient)
    if kind == "mask":
        g.fill_color = (1, 1, 1, 1)
    gp.materials.append(m)
    return len(gp.materials) - 1


# ---------------------------------------------------------------- the head outline
def head_outline(face):
    """the head's outline in the face's own space (largest boundary loop of the character's head drawing), or a
    circle of the face size; -> (points [(x, z)], centre, radius)"""
    s = face.get("tooner_face_size", 0.3)
    rig = face.parent if face.parent and face.parent.type == "ARMATURE" else None
    pts = None
    if rig:
        from .rig import classify
        heads = [o for o in rig.children if o.type == "MESH" and classify(str(o.get("tooner_part", "")))[0] == "head" and not o.hide_viewport]
        if heads:
            old = rig.data.pose_position
            rig.data.pose_position = "REST"
            bpy.context.view_layer.update()
            inv = face.matrix_world.inverted()
            best, area = None, 0.0
            for o in heads:
                me = o.data
                count = {}
                for p in me.polygons:
                    for e in p.edge_keys:
                        count[e] = count.get(e, 0) + 1
                edges = [e for e, c in count.items() if c == 1]
                adj = {}
                for a, b in edges:
                    adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
                seen = set()
                for v0 in adj:
                    if v0 in seen:
                        continue
                    loop = [v0]; seen.add(v0); prev, cur = None, v0
                    while True:
                        nx = [n for n in adj[cur] if n != prev and n not in seen]
                        if not nx:
                            break
                        prev, cur = cur, nx[0]; seen.add(cur); loop.append(cur)
                    P = [inv @ (o.matrix_world @ me.vertices[i].co) for i in loop]
                    P = [(q.x, q.z) for q in P]
                    A = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))) / 2
                    if A > area and len(P) > 8:
                        best, area = P, A
            rig.data.pose_position = old
            bpy.context.view_layer.update()
            pts = best
    if not pts:
        pts = [(s * math.cos(2 * math.pi * i / 64), s * math.sin(2 * math.pi * i / 64)) for i in range(64)]
    cx = sum(p[0] for p in pts) / len(pts); cz = sum(p[1] for p in pts) / len(pts)
    R = max(math.hypot(p[0] - cx, p[1] - cz) for p in pts)
    if len(pts) > 160:
        k = len(pts) / 160
        pts = [pts[int(i * k)] for i in range(160)]
    return pts, (cx, cz), R


# ---------------------------------------------------------------- build
NB = 7          # colour bands (the gradient): band 0 the surface colour, deeper bands toward the second colour


def shape_from_image(path, n=40):
    """a particle shape traced from a picture (SVG / PNG / JPG ...): its biggest outline, centred, size 1"""
    from . import packs as K
    import numpy as np
    rgb = K.load_image(path, 600)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    mx, mn = rgb.max(-1), rgb.min(-1)
    sol = np.clip((0.92 - lum) / 0.2, 0, 1)
    sol = np.maximum(sol, np.clip(((mx - mn) / (mx + 1e-6) - 0.1) / 0.2, 0, 1))
    cs = K.contours(sol)
    if not cs:
        raise ValueError("no shape found in " + path)
    P = max(cs, key=lambda c: abs(K._area(c)))
    P = K.resample(K._smooth(P), n)
    c = P.mean(0)
    r = np.abs(P - c).max()
    inside = rgb[sol > 0.5]
    col = tuple(float(x) for x in inside.mean(0)) if len(inside) else (1, 1, 1)
    return [((x - c[0]) / r, -(y - c[1]) / r) for x, y in P], col


def add_fill(face, name="Mood", particles=("bubble",), count=24, colors=None, seed=1, custom=()):
    """a liquid / mood fill on a face (or any Grease Pencil face object) -> the fill object"""
    gp = bpy.data.grease_pencils.new(face.name + "_" + name)
    ob = bpy.data.objects.new(face.name + "_" + name, gp)
    (face.users_collection[0] if face.users_collection else bpy.context.scene.collection).objects.link(ob)
    ob.parent = face
    ob.location = (0, 0.0015, 0)            # just behind the face's features, in front of the head
    ob.use_grease_pencil_lights = False
    ob["tooner_mood"] = 1
    for k, (dv, lo, hi, desc) in PROPS.items():
        ob[k] = dv
        ob.id_properties_ui(k).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
    ob["gradient"] = 1
    _build(ob, face, particles, count, colors, seed, custom)
    return ob


def current_colors(ob):
    out = {}
    for m in ob.data.materials:
        g = m.grease_pencil
        role = m.get("role", "")
        if role in ("liquid", "particle", "shine"):
            out[role] = tuple(_srgb1(g.fill_color[:3])) + (g.fill_color[3],)
        elif role == "surface":
            out[role] = tuple(_srgb1(g.color[:3])) + (g.color[3],)
    if "c_liquid2" in ob:
        out["liquid2"] = tuple(ob["c_liquid2"])
    return out


def _srgb1(c):
    return [12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055 for x in c]


def rebuild(ob, particles=None, count=None, custom=None, seed=None):
    """make the fill again (other particles / count / your own shapes), keeping every setting, colour and key"""
    face = ob.parent
    cols = current_colors(ob)
    particles = particles or tuple(p for p in ob.get("particles", "bubble").split(",") if p)
    custom = list(custom if custom is not None else ob.get("custom", []))
    _build(ob, face, particles, count or ob.get("count", 24), cols, seed or ob.get("seed", 1), custom)


def _build(ob, face, particles, count, colors, seed, custom):
    C = dict(COLORS); C.update(colors or {})
    outline, (cx, cz), R = head_outline(face)
    gp = ob.data
    for L in list(gp.layers):
        gp.layers.remove(L)
    gp.materials.clear()
    for m_ in list(ob.modifiers):
        ng = getattr(m_, "node_group", None)
        ob.modifiers.remove(m_)
        if ng and ng.users == 0:
            bpy.data.node_groups.remove(ng)
    if ob.animation_data:
        for fc in list(ob.animation_data.drivers):
            ob.animation_data.drivers.remove(fc)
    # drawn as one flat sheet (no depth fighting with the head behind it)
    gp.stroke_depth_order = "2D"
    ob["head_center"] = (cx, cz); ob["head_radius"] = R
    ob["particles"] = ",".join(particles); ob["count"] = int(count); ob["seed"] = int(seed); ob["custom"] = list(custom)

    def mat(role, kind, rgba):
        mi = _material(gp, "%s_%s" % (ob.name, role), kind, rgba)
        gp.materials[mi]["role"] = role
        return mi
    m_mask = mat("mask", "mask", (1, 1, 1, 1))
    bands = [mat("band%d" % k, "fill", C["liquid"]) for k in range(NB)]
    for k, mi in enumerate(bands):
        gp.materials[mi]["band"] = k
    m_surf = mat("surface", "line", C["surface"])
    m_par = mat("particle", "fill", C["particle"])
    m_shine = mat("shine", "fill", C.get("shine", (1, 1, 1, 0.85)))
    gp.materials[bands[0]]["role"] = "liquid"
    # mask: the head
    Lm = gp.layers.new("mask")
    dm = Lm.frames.new(1).drawing
    dm.add_strokes([len(outline)])
    st = dm.strokes[0]; st.cyclic = True; st.material_index = m_mask; st.fill_id = 1
    for p, (x, z) in zip(st.points, outline):
        p.position = (x, 0.0, z); p.radius = 0.0001
    Lm.opacity = 0.0                         # a mask only: not drawn itself
    # liquid: per colour band — 0 linear, 1 radial, 2 ring outer square, 3 ring hole; 4 the surface line (band 0)
    NF = 64
    lin_base = [((2 * i / (NF - 1) - 1) * 1.8, 0.0) for i in range(NF)] + [(1.8, -2.4), (-1.8, -2.4)]
    strokes = []
    for k in range(NB):
        bd = k / (NB - 1)
        strokes += [
            (0, bd, [(b, (i / (NF - 1) if i < NF else 0.0), 1.0 if i < NF else 0.0) for i, b in enumerate(lin_base)], True, bands[k], 1 + 10 * k),
            (1, bd, [((0, 0), i / NF, 1.0) for i in range(NF)], True, bands[k], 2 + 10 * k),
            (2, bd, [((-2.6, -2.6), 0, 0), ((2.6, -2.6), 0, 0), ((2.6, 2.6), 0, 0), ((-2.6, 2.6), 0, 0)], True, bands[k], 3 + 10 * k),
            (3, bd, [((0, 0), i / NF, 1.0) for i in range(NF)], True, bands[k], 3 + 10 * k),
        ]
    strokes.append((4, 0.0, [(((2 * i / (NF - 1) - 1) * 1.8, 0.0), i / (NF - 1), 1.0) for i in range(NF)], False, m_surf, 0))
    Ll = gp.layers.new("liquid")
    dl = Ll.frames.new(1).drawing
    dl.add_strokes([len(s_[2]) for s_ in strokes])
    attrs = {"lk": [], "u": [], "fr": [], "b": [], "bd": []}
    for (lk, bd, pts, closed, mi, fid), stk in zip(strokes, dl.strokes):
        stk.cyclic = closed; stk.material_index = mi; stk.fill_id = fid
        for p, (b, u, fr) in zip(stk.points, pts):
            p.position = (b[0] * R + cx, 0, b[1] * R + cz)
            p.radius = 0.004 * R if lk == 4 else 0.0002
            attrs["lk"].append(float(lk)); attrs["u"].append(u); attrs["fr"].append(fr); attrs["b"].append((b[0], 0.0, b[1])); attrs["bd"].append(bd)
    _set_attrs(dl, attrs)
    # particles (+ a shine dot on each)
    rnd = random.Random(seed)
    Lp = gp.layers.new("particles")
    dp = Lp.frames.new(1).drawing
    kinds = [(p_, _shape(p_), m_par) for p_ in particles]
    for path in custom:
        try:
            shp, col = shape_from_image(path)
        except Exception as e:                  # a missing file never breaks the fill
            print("Tooner: particle picture", path, e)
            continue
        mi = mat("custom_%d" % len(kinds), "fill", tuple(col) + (1.0,))
        kinds.append(("custom", shp, mi))
    if not kinds:
        kinds = [("bubble", _shape("bubble"), m_par)]
    picks = [rnd.randrange(len(kinds)) for _ in range(count)]
    shine = [(0.28 * math.cos(2 * math.pi * i / 10) - 0.35, 0.22 * math.sin(2 * math.pi * i / 10) + 0.35) for i in range(10)]
    plist = []
    for j, kk in enumerate(picks):
        plist.append((kk, kinds[kk][1], False, j))
        if kinds[kk][0] in ("bubble", "drop", "heart", "dot", "custom"):
            plist.append((kk, shine, True, j))
    dp.add_strokes([len(sh) for _, sh, _, _ in plist])
    pa = {"s1": [], "s2": [], "s3": [], "s4": [], "o": [], "pp": [], "sh": []}
    seeds = [(rnd.random(), rnd.random(), rnd.random(), rnd.random()) for _ in range(count)]
    for (kk, shp, is_shine, j), stk in zip(plist, dp.strokes):
        s1, s2, s3, s4 = seeds[j]
        name_ = kinds[kk][0]
        stk.cyclic = True; stk.fill_id = 100 + 2 * j + (1 if is_shine else 0)
        stk.material_index = m_shine if is_shine else kinds[kk][2]
        ring = name_ == "ring" and not is_shine
        if ring:
            stk.material_index = m_surf; stk.fill_id = 0
        for p, (x, y) in zip(stk.points, shp):
            p.position = (cx, 0, cz); p.radius = 0.004 * R if ring else 0.0002
            pa["s1"].append(s1); pa["s2"].append(s2); pa["s3"].append(s3); pa["s4"].append(s4)
            pa["o"].append((x, 0.0, y)); pa["pp"].append(1.0); pa["sh"].append(1.0 if is_shine else 0.0)
    _set_attrs(dp, pa)
    for L in (Ll, Lp):
        L.use_masks = True
        L.mask_layers.add(Lm)
    _modifier(ob, (cx, cz), R)
    _edge_modifiers(ob, R)
    set_colors(ob, C)


def _edge_modifiers(ob, R):
    """Grease Pencil modifiers on the liquid's outline: rough / bumpy edge (noise) and soft edge (smooth)"""
    nz = ob.modifiers.new("Liquid edge noise", "GREASE_PENCIL_NOISE")
    ob.data.layers["liquid"].pass_index = 3
    nz.layer_pass_filter = 3; nz.use_layer_pass_filter = True
    nz.factor = 0.0; nz.factor_strength = 0.0; nz.factor_thickness = 0.0
    nz.noise_scale = 0.3
    sm = ob.modifiers.new("Liquid edge smooth", "GREASE_PENCIL_SMOOTH")
    sm.layer_pass_filter = 3; sm.use_layer_pass_filter = True; sm.factor = 0.0; sm.step = 2
    for prop, (mod, attr, mul) in {"edge_noise": (nz, "factor", R), "edge_noise_size": (nz, "noise_scale", 1.0), "edge_smooth": (sm, "factor", 1.0)}.items():
        fc = mod.driver_add(attr)
        d = fc.driver; d.type = "SCRIPTED"; d.expression = "v * %r" % mul
        v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % prop


def _set_attrs(dr, attrs):
    n = len(next(iter(attrs.values())))
    for k, vals in attrs.items():
        vec = isinstance(vals[0], tuple)
        a = dr.attributes.new(k, "FLOAT_VECTOR" if vec else "FLOAT", "POINT")
        a.data.foreach_set("vector" if vec else "value", [c for v in vals for c in v] if vec else vals)


def _modifier(ob, centre, R):
    ng = bpy.data.node_groups.new(ob.name + "_liquid", "GeometryNodeTree")
    I = ng.interface
    I.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    I.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    for k in PROPS:
        I.new_socket(k, in_out="INPUT", socket_type="NodeSocketFloat")
    N, Lk = ng.nodes, ng.links
    gi = N.new("NodeGroupInput"); go = N.new("NodeGroupOutput")
    S = {k: gi.outputs[k] for k in PROPS}
    xpos = [0]

    def nd(t, **kw):
        n = N.new(t); n.location = (xpos[0], 0); xpos[0] += 40
        for a, v in kw.items():
            setattr(n, a, v)
        return n

    def plug(sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        else:
            Lk.new(v, sock)

    def M(op, a, b=None, c=None):
        n = nd("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                plug(n.inputs[i], v)
        return n.outputs[0]

    def attr(name, vec=False):
        n = nd("GeometryNodeInputNamedAttribute", data_type="FLOAT_VECTOR" if vec else "FLOAT")
        n.inputs["Name"].default_value = name
        return n.outputs["Attribute"]

    def eq(a, k):
        return M("COMPARE", a, float(k), 0.5)

    def mix(t, a, b):
        return M("ADD", a, M("MULTIPLY", t, M("SUBTRACT", b, a)))

    def sep(v):
        n = nd("ShaderNodeSeparateXYZ"); Lk.new(v, n.inputs[0]); return n.outputs["X"], n.outputs["Z"]

    TAU = 2 * math.pi
    t = nd("GeometryNodeInputSceneTime").outputs["Seconds"]
    ph = M("MULTIPLY", M("MULTIPLY", t, S["wobble"]), TAU)

    def profile(u, idx):
        fu = M("MULTIPLY", u, S["frequency"])
        s1 = M("SINE", M("ADD", M("MULTIPLY", fu, TAU), ph))
        vals = [0.0,
                s1,
                M("SUBTRACT", M("MULTIPLY", M("ABSOLUTE", M("SINE", M("ADD", M("MULTIPLY", fu, math.pi), ph))), 2.0), 1.0),
                M("MULTIPLY", M("ARCSINE", s1), 2 / math.pi),
                M("MULTIPLY", M("POWER", M("MAXIMUM", s1, 0.0), 6.0), -2.5),
                M("ADD", M("MULTIPLY", s1, 0.6), M("MULTIPLY", M("SINE", M("SUBTRACT", M("MULTIPLY", fu, TAU * 2.3), M("MULTIPLY", ph, 1.3))), 0.4))]
        out = 0.0
        for k, v in enumerate(vals):
            if v == 0.0:
                continue
            term = M("MULTIPLY", eq(idx, k), v)
            out = term if out == 0.0 else M("ADD", out, term)
        return out

    u = attr("u"); lk = attr("lk"); fr = attr("fr"); bx, by = sep(attr("b", True))
    prof = M("MULTIPLY", mix(S["morph"], profile(u, S["shape_a"]), profile(u, S["shape_b"])), S["amplitude"])
    mode = S["mode"]; w_lin, w_rad, w_ring = eq(mode, 0), eq(mode, 1), eq(mode, 2)
    # colour bands (the gradient): band k sits grad_depth * k / (NB-1) behind the front, following its shape
    dep = M("MULTIPLY", attr("bd"), S["grad_depth"])
    # linear front height (in flow space, before rotation)
    y_front = M("ADD", M("ADD", -1.25, M("MULTIPLY", S["level"], 2.5)), prof)
    # radial radius / ring radius
    r_rad = M("MAXIMUM", M("ADD", M("MULTIPLY", S["level"], 2.0), M("MULTIPLY", prof, M("MINIMUM", M("MULTIPLY", S["level"], 4.0), 1.0))), 0.0)
    r_ring = M("MAXIMUM", M("ADD", M("MULTIPLY", M("SUBTRACT", 1.0, S["level"]), 1.6), prof), 0.0)
    y_band = M("SUBTRACT", y_front, dep)
    r_rad_b = M("MAXIMUM", M("SUBTRACT", r_rad, dep), 0.0)
    r_ring_b = M("ADD", r_ring, dep)
    ang = M("MULTIPLY", u, TAU)
    cx_ = M("COSINE", ang); sy_ = M("SINE", ang)
    ox, oy = S["origin_x"], S["origin_y"]
    # per stroke kind: x, y in flow space and whether it is on
    lin_x = bx
    lin_y = M("ADD", M("MULTIPLY", fr, y_band), M("MULTIPLY", M("SUBTRACT", 1.0, fr), by))
    rad_x, rad_y = M("ADD", ox, M("MULTIPLY", cx_, r_rad_b)), M("ADD", oy, M("MULTIPLY", sy_, r_rad_b))
    ring_x, ring_y = M("ADD", ox, M("MULTIPLY", cx_, r_ring_b)), M("ADD", oy, M("MULTIPLY", sy_, r_ring_b))
    k0, k1, k2, k3, k4 = (eq(lk, i) for i in range(5))
    on = M("ADD", M("ADD", M("MULTIPLY", M("ADD", k0, k4), w_lin), M("MULTIPLY", k1, w_rad)), M("MULTIPLY", M("ADD", k2, k3), w_ring))
    on = M("MULTIPLY", on, M("GREATER_THAN", S["level"], 0.001))
    X = M("ADD", M("ADD", M("MULTIPLY", M("ADD", k0, k4), lin_x), M("MULTIPLY", k1, rad_x)), M("ADD", M("MULTIPLY", k2, bx), M("MULTIPLY", k3, ring_x)))
    Y = M("ADD", M("ADD", M("MULTIPLY", M("ADD", k0, k4), lin_y), M("MULTIPLY", k1, rad_y)), M("ADD", M("MULTIPLY", k2, by), M("MULTIPLY", k3, ring_y)))
    X = M("MULTIPLY", X, on); Y = M("ADD", M("MULTIPLY", Y, on), M("MULTIPLY", M("SUBTRACT", 1.0, on), -3.0))

    # particles (they have s1..s4): rise inside the liquid (or spread / close in), fade in / out, spin
    s1, s2, s3, s4 = attr("s1"), attr("s2"), attr("s3"), attr("s4")
    ox_, oz_ = sep(attr("o", True))
    life = M("FRACT", M("ADD", M("MULTIPLY", M("MULTIPLY", t, S["p_speed"]), M("ADD", 0.7, M("MULTIPLY", s2, 0.6))), s1))
    sway = M("MULTIPLY", S["p_sway"], M("SINE", M("ADD", M("MULTIPLY", t, 2.5), M("MULTIPLY", s3, TAU))))
    plx = M("ADD", M("MULTIPLY", M("SUBTRACT", M("MULTIPLY", s3, 2.0), 1.0), 1.15), sway)
    ply = M("ADD", -1.25, M("MULTIPLY", life, M("ADD", y_front, 1.25)))
    pa = M("MULTIPLY", s3, TAU)
    prr = M("MULTIPLY", life, r_rad)
    prx, pry = M("ADD", ox, M("MULTIPLY", M("COSINE", pa), prr)), M("ADD", oy, M("MULTIPLY", M("SINE", pa), prr))
    pgr = M("ADD", r_ring, M("MULTIPLY", life, M("SUBTRACT", 1.8, r_ring)))
    pgx, pgy = M("ADD", ox, M("MULTIPLY", M("COSINE", pa), pgr)), M("ADD", oy, M("MULTIPLY", M("SINE", pa), pgr))
    PX = M("ADD", M("ADD", M("MULTIPLY", w_lin, plx), M("MULTIPLY", w_rad, prx)), M("MULTIPLY", w_ring, pgx))
    PY = M("ADD", M("ADD", M("MULTIPLY", w_lin, ply), M("MULTIPLY", w_rad, pry)), M("MULTIPLY", w_ring, pgy))
    shown = M("MULTIPLY", M("LESS_THAN", s4, S["p_amount"]), M("GREATER_THAN", S["level"], 0.02))
    psz = M("MULTIPLY", M("MULTIPLY", S["p_size"], M("ADD", 0.6, M("MULTIPLY", s2, 0.8))), M("MULTIPLY", shown, M("SINE", M("MULTIPLY", life, math.pi))))
    sh = attr("sh")             # the shine dot: sized by p_shine, does not spin (the light stays top-left)
    psz = M("MULTIPLY", psz, mix(sh, 1.0, S["p_shine"]))
    rot = M("MULTIPLY", M("MULTIPLY", M("MULTIPLY", t, S["p_spin"]), M("SUBTRACT", s1, 0.5)), M("SUBTRACT", 1.0, sh))
    cr, sr = M("COSINE", rot), M("SINE", rot)
    rox = M("SUBTRACT", M("MULTIPLY", ox_, cr), M("MULTIPLY", oz_, sr))
    roy = M("ADD", M("MULTIPLY", ox_, sr), M("MULTIPLY", oz_, cr))
    PX = M("ADD", PX, M("MULTIPLY", rox, psz)); PY = M("ADD", PY, M("MULTIPLY", roy, psz))
    isp_n = nd("FunctionNodeCompare", data_type="FLOAT", operation="GREATER_THAN"); plug(isp_n.inputs[0], attr("pp")); isp_n.inputs[1].default_value = 0.5
    is_p = isp_n.outputs[0]
    swp = nd("GeometryNodeSwitch", input_type="FLOAT"); Lk.new(is_p, swp.inputs["Switch"]); plug(swp.inputs["False"], X); plug(swp.inputs["True"], PX)
    swy = nd("GeometryNodeSwitch", input_type="FLOAT"); Lk.new(is_p, swy.inputs["Switch"]); plug(swy.inputs["False"], Y); plug(swy.inputs["True"], PY)
    FX, FY = swp.outputs[0], swy.outputs[0]
    # flow space -> the face: turn by the angle, scale by the head, move to its centre
    a = M("MULTIPLY", S["angle"], math.pi / 180)
    ca, sa = M("COSINE", a), M("SINE", a)
    wx = M("ADD", centre[0], M("MULTIPLY", R, M("SUBTRACT", M("MULTIPLY", FX, ca), M("MULTIPLY", FY, sa))))
    wz = M("ADD", centre[1], M("MULTIPLY", R, M("ADD", M("MULTIPLY", FX, sa), M("MULTIPLY", FY, ca))))
    cv = nd("ShaderNodeCombineXYZ"); plug(cv.inputs[0], wx); plug(cv.inputs[2], wz)
    # the mask layer keeps its own shape
    lay = nd("GeometryNodeInputNamedLayerSelection"); lay.inputs["Name"].default_value = "mask"
    notmask = nd("FunctionNodeBooleanMath", operation="NOT"); Lk.new(lay.outputs[0], notmask.inputs[0])
    sp = nd("GeometryNodeSetPosition")
    Lk.new(gi.outputs["Geometry"], sp.inputs["Geometry"]); Lk.new(notmask.outputs[0], sp.inputs["Selection"]); Lk.new(cv.outputs[0], sp.inputs["Position"])
    Lk.new(sp.outputs[0], go.inputs[0])
    m = ob.modifiers.new(MOD, "NODES"); m.node_group = ng
    ids = {it.name: it.identifier for it in ng.interface.items_tree if getattr(it, "in_out", "") == "INPUT" and it.name != "Geometry"}
    for k in PROPS:
        fc = ob.driver_add('modifiers["%s"].properties.inputs.%s.value' % (MOD, ids[k]))
        d = fc.driver; d.type = "AVERAGE"
        v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % k
    return m


# ---------------------------------------------------------------- use
PRESETS = {   # mood fills: properties + colours + particles
    "Rage": ({"mode": 0, "angle": 0, "shape_a": 1, "shape_b": 5, "amplitude": 0.1, "frequency": 3, "wobble": 1.2},
             {"liquid": (0.9, 0.12, 0.08, 1), "liquid2": (0.55, 0.02, 0.02, 1), "surface": (1, 0.55, 0.4, 1), "particle": (1, 0.75, 0.3, 1)}, ("bubble", "dot")),
    "Gloom": ({"mode": 0, "angle": 180, "shape_a": 4, "shape_b": 1, "amplitude": 0.16, "frequency": 4, "wobble": 0.3, "p_speed": -0.3},
              {"liquid": (0.25, 0.22, 0.5, 1), "liquid2": (0.08, 0.06, 0.2, 1), "surface": (0.5, 0.45, 0.8, 1), "particle": (0.7, 0.7, 0.9, 1)}, ("drop", "dot")),
    "Love": ({"mode": 1, "origin_x": 0.0, "origin_y": -0.2, "shape_a": 2, "shape_b": 1, "amplitude": 0.08, "frequency": 6, "wobble": 0.5},
             {"liquid": (1, 0.45, 0.65, 1), "liquid2": (0.9, 0.2, 0.45, 1), "surface": (1, 0.8, 0.9, 1), "particle": (1, 0.95, 0.97, 1)}, ("heart",)),
    "Sick": ({"mode": 0, "angle": 0, "shape_a": 5, "shape_b": 2, "amplitude": 0.12, "frequency": 3, "wobble": 0.6},
             {"liquid": (0.45, 0.75, 0.2, 1), "liquid2": (0.2, 0.45, 0.1, 1), "surface": (0.75, 0.95, 0.4, 1), "particle": (0.85, 1, 0.6, 1)}, ("bubble", "skull")),
    "Freeze": ({"mode": 2, "shape_a": 3, "shape_b": 3, "amplitude": 0.07, "frequency": 9, "wobble": 0.0},
               {"liquid": (0.65, 0.9, 1, 1), "liquid2": (0.3, 0.6, 0.95, 1), "surface": (1, 1, 1, 1), "particle": (1, 1, 1, 1)}, ("sparkle", "star")),
    "Embarrassed": ({"mode": 0, "angle": 0, "shape_a": 1, "shape_b": 2, "amplitude": 0.05, "frequency": 2, "wobble": 0.4, "p_amount": 0.3},
                    {"liquid": (1, 0.55, 0.55, 1), "liquid2": (0.95, 0.35, 0.4, 1), "surface": (1, 0.8, 0.8, 1), "particle": (1, 0.9, 0.9, 1)}, ("heart", "sparkle")),
    "Electric": ({"mode": 1, "origin_x": 0, "origin_y": 0.6, "shape_a": 3, "shape_b": 3, "amplitude": 0.15, "frequency": 7, "wobble": 3},
                 {"liquid": (1, 0.9, 0.2, 1), "liquid2": (1, 0.6, 0.05, 1), "surface": (1, 1, 0.8, 1), "particle": (1, 1, 1, 1)}, ("bolt", "sparkle")),
    "Joy": ({"mode": 1, "origin_x": 0, "origin_y": 0, "shape_a": 2, "shape_b": 5, "amplitude": 0.06, "frequency": 8, "wobble": 0.8},
            {"liquid": (1, 0.8, 0.25, 1), "liquid2": (1, 0.55, 0.1, 1), "surface": (1, 0.95, 0.6, 1), "particle": (1, 1, 1, 1)}, ("star", "flower", "note")),
}


def set_colors(ob, colors):
    """colours: liquid (the surface colour), liquid2 (deep colour of the gradient), surface (line), particle, shine"""
    have = current_colors(ob) if ob.data.materials else {}
    C = dict(COLORS); C.update(have); C.update(colors)
    grad = ob.get("gradient", 1)
    for m in ob.data.materials:
        g = m.grease_pencil
        role = m.get("role", "")
        if "band" in m:
            k = int(m["band"])
            t = k / (NB - 1) if grad else 0.0
            a, b = C["liquid"], C["liquid2"]
            g.fill_color = _lc(tuple(a[i] + (b[i] - a[i]) * t for i in range(4)))
        elif role == "surface":
            g.color = _lc(C["surface"])
        elif role == "particle":
            g.fill_color = _lc(C["particle"])
        elif role == "shine":
            g.fill_color = _lc(C.get("shine", (1, 1, 1, 0.85)))
    ob["c_liquid2"] = list(C["liquid2"])


def set_gradient(ob, on):
    ob["gradient"] = 1 if on else 0
    set_colors(ob, {})


def set_lit(ob, on):
    """the fill (liquid and particles) takes the scene's lights"""
    ob.use_grease_pencil_lights = bool(on)


def set_clip(ob, on):
    """clip to the head (on) or spill out over the whole face area (off)"""
    for L in ob.data.layers:
        if L.name != "mask":
            L.use_masks = bool(on)


def apply_preset(ob, name):
    vals, cols, parts = PRESETS[name]
    for k, v in vals.items():
        ob[k] = v
    set_colors(ob, cols)
    ob["preset"] = name
    ob.update_tag()


def fill(ob, start, frames=24, level=1.0, behavior=None):
    """key Level from what it is at `start` to `level` over `frames`, with an in-between style"""
    from .compat import fcurves_of
    from .inbetween import _set_segment
    bpy.context.scene.frame_set(int(start))
    ob.keyframe_insert('["level"]', frame=start)
    v0 = ob["level"]
    ob["level"] = level
    ob.keyframe_insert('["level"]', frame=start + frames)
    for fc in fcurves_of(ob):
        if fc.data_path == '["level"]':
            for kp in fc.keyframe_points:
                if abs(kp.co[0] - start) < 0.5:
                    _set_segment(kp, behavior or {"style": "smooth"}, level - v0)
    ob.update_tag()


def key(ob, names, frame):
    for n in names:
        if n in ob:
            ob.keyframe_insert('["%s"]' % n, frame=frame)

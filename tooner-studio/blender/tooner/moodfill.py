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
def add_fill(face, name="Mood", particles=("bubble",), count=24, colors=None, seed=1):
    """a liquid / mood fill on a face (or any Grease Pencil face object) -> the fill object"""
    C = dict(COLORS); C.update(colors or {})
    outline, (cx, cz), R = head_outline(face)
    gp = bpy.data.grease_pencils.new(face.name + "_" + name)
    gp.stroke_depth_order = "3D"              # sorted with the meshes: a hair fringe in front stays in front
    ob = bpy.data.objects.new(face.name + "_" + name, gp)
    (face.users_collection[0] if face.users_collection else bpy.context.scene.collection).objects.link(ob)
    ob.parent = face
    ob.location = (0, 0.0015, 0)            # just behind the face's features, in front of the head
    ob.use_grease_pencil_lights = False
    ob["tooner_mood"] = 1
    ob["head_center"] = (cx, cz); ob["head_radius"] = R
    m_mask = _material(gp, ob.name + "_mask", "mask", (1, 1, 1, 1))
    m_liq = _material(gp, ob.name + "_liquid", "fill", C["liquid"], C["liquid2"])
    m_surf = _material(gp, ob.name + "_surface", "line", C["surface"])
    m_par = _material(gp, ob.name + "_particle", "fill", C["particle"])
    # mask: the head
    Lm = gp.layers.new("mask")
    dm = Lm.frames.new(1).drawing
    dm.add_strokes([len(outline)])
    st = dm.strokes[0]; st.cyclic = True; st.material_index = m_mask; st.fill_id = 1
    for p, (x, z) in zip(st.points, outline):
        p.position = (x, 0.0, z); p.radius = 0.0001
    Lm.hide = False
    Lm.opacity = 0.0                         # a mask only: not drawn itself
    # liquid strokes: 0 linear square, 1 radial circle, 2 ring outer square, 3 ring hole, 4 surface line
    NF = 64
    lin_base = [((2 * i / (NF - 1) - 1) * 1.8, 0.0) for i in range(NF)] + [(1.8, -2.2), (-1.8, -2.2)]
    strokes = [
        (0, [(b, (i / (NF - 1) if i < NF else 0.0), 1.0 if i < NF else 0.0) for i, b in enumerate(lin_base)], True, m_liq, 1),
        (1, [((0, 0), i / NF, 1.0) for i in range(NF)], True, m_liq, 2),
        (2, [((-2.6, -2.6), 0, 0), ((2.6, -2.6), 0, 0), ((2.6, 2.6), 0, 0), ((-2.6, 2.6), 0, 0)], True, m_liq, 3),
        (3, [((0, 0), i / NF, 1.0) for i in range(NF)], True, m_liq, 3),
        (4, [((2 * i / (NF - 1) - 1) * 1.8, 0.0) and (((2 * i / (NF - 1) - 1) * 1.8, 0.0), i / (NF - 1), 1.0) for i in range(NF)], False, m_surf, 0),
    ]
    Ll = gp.layers.new("liquid")
    dl = Ll.frames.new(1).drawing
    dl.add_strokes([len(s[1]) for s in strokes])
    attrs = {"lk": [], "u": [], "fr": [], "b": []}
    for (lk, pts, closed, mi, fid), stk in zip(strokes, dl.strokes):
        stk.cyclic = closed; stk.material_index = mi; stk.fill_id = fid
        for p, (b, u, fr) in zip(stk.points, pts):
            p.position = (b[0] * R + cx, 0, b[1] * R + cz)
            p.radius = 0.004 * R if lk == 4 else 0.0002
            attrs["lk"].append(float(lk)); attrs["u"].append(u); attrs["fr"].append(fr); attrs["b"].append((b[0], 0.0, b[1]))
    _set_attrs(dl, attrs)
    # particles
    rnd = random.Random(seed)
    Lp = gp.layers.new("particles")
    dp = Lp.frames.new(1).drawing
    shapes = [_shape(k) for k in (particles or ("bubble",))]
    kinds = [rnd.randrange(len(shapes)) for _ in range(count)]
    dp.add_strokes([len(shapes[k]) for k in kinds])
    pa = {"s1": [], "s2": [], "s3": [], "s4": [], "o": [], "pp": []}
    for j, (k, stk) in enumerate(zip(kinds, dp.strokes)):
        s1, s2, s3, s4 = rnd.random(), rnd.random(), rnd.random(), rnd.random()
        stk.cyclic = True; stk.material_index = m_par; stk.fill_id = 10 + j      # each particle its own fill
        ring = (particles or ("bubble",))[k] == "ring"
        if ring:
            stk.material_index = m_surf; stk.fill_id = 0
        for p, (x, y) in zip(stk.points, shapes[k]):
            p.position = (cx, 0, cz); p.radius = 0.004 * R if ring else 0.0002
            pa["s1"].append(s1); pa["s2"].append(s2); pa["s3"].append(s3); pa["s4"].append(s4); pa["o"].append((x, 0.0, y)); pa["pp"].append(1.0)
    _set_attrs(dp, pa)
    for L in (Ll, Lp):
        L.use_masks = True
        L.mask_layers.add(Lm)
    ob["particles"] = ",".join(particles or ("bubble",))
    for k, (dv, lo, hi, desc) in PROPS.items():
        ob[k] = dv
        ob.id_properties_ui(k).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
    _modifier(ob, (cx, cz), R)
    return ob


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
    # linear front height (in flow space, before rotation)
    y_front = M("ADD", M("ADD", -1.25, M("MULTIPLY", S["level"], 2.5)), prof)
    # radial radius / ring radius
    r_rad = M("MAXIMUM", M("ADD", M("MULTIPLY", S["level"], 2.0), M("MULTIPLY", prof, M("MINIMUM", M("MULTIPLY", S["level"], 4.0), 1.0))), 0.0)
    r_ring = M("MAXIMUM", M("ADD", M("MULTIPLY", M("SUBTRACT", 1.0, S["level"]), 1.6), prof), 0.0)
    ang = M("MULTIPLY", u, TAU)
    cx_ = M("COSINE", ang); sy_ = M("SINE", ang)
    ox, oy = S["origin_x"], S["origin_y"]
    # per stroke kind: x, y in flow space and whether it is on
    lin_x = bx
    lin_y = M("ADD", M("MULTIPLY", fr, y_front), M("MULTIPLY", M("SUBTRACT", 1.0, fr), by))
    rad_x, rad_y = M("ADD", ox, M("MULTIPLY", cx_, r_rad)), M("ADD", oy, M("MULTIPLY", sy_, r_rad))
    ring_x, ring_y = M("ADD", ox, M("MULTIPLY", cx_, r_ring)), M("ADD", oy, M("MULTIPLY", sy_, r_ring))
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
    rot = M("MULTIPLY", M("MULTIPLY", t, S["p_spin"]), M("SUBTRACT", s1, 0.5))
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
    for m in ob.data.materials:
        g = m.grease_pencil
        for key, which in (("liquid", "_liquid"), ("surface", "_surface"), ("particle", "_particle")):
            if m.name.endswith(which) and key in colors:
                if key == "surface":
                    g.color = _lc(colors[key])
                else:
                    g.fill_color = _lc(colors[key])
        if m.name.endswith("_liquid") and "liquid2" in colors:
            g.mix_color = _lc(colors["liquid2"])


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

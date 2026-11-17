# Tooner: the Grease Pencil version of a character.
#
# Built from the same SVG as the mesh character: SVG strokes become real Grease Pencil lines (their width, round
# ends), SVG fills become Grease Pencil fills, holes in a filled shape (a ring, the inside of an "O") are cut out.
# One Grease Pencil object per body part, on the same bones with the same weights, and the same limb-style switch
# (hinge below 0.2, bendy hose above). Switch a character between the two looks any time:
# set_look(rig, "gp") / set_look(rig, "mesh"). On the Grease Pencil look every Grease Pencil modifier works on the
# body too: line thickness, smooth, pencil noise, and the line presets (crisp, soft, sketchy, marker).
import math

import bpy
from mathutils import Vector

from . import svgimport, rig as R


def _material(gp, cache, rgb, alpha, kind):
    from .facekit import _gp_material
    key = (kind, round(rgb[0], 3), round(rgb[1], 3), round(rgb[2], 3), round(alpha, 2))
    if key not in cache:
        line, fill = (rgb, None) if kind == "line" else ((None, rgb) if kind == "fill" else (None, (1, 1, 1)))
        m = _gp_material("tgp_%s_%02x%02x%02x" % ((kind,) + tuple(int(c * 255) for c in rgb)), line, fill)
        if kind == "hole":
            m.grease_pencil.use_fill_holdout = True
        if alpha < 1:
            if line:
                m.grease_pencil.color[3] = alpha
            if fill:
                m.grease_pencil.fill_color[3] = alpha
        gp.materials.append(m)
        cache[key] = len(gp.materials) - 1
    return cache[key]


def _sample(sub, n=8):
    pts = [sub["start"]]
    p0 = sub["start"]
    for c1, c2, p3 in sub["segs"]:
        for i in range(1, n + 1):
            t = i / n; u = 1 - t
            pts.append((u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p3[0],
                        u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p3[1]))
        p0 = p3
    out = [pts[0]]
    for q in pts[1:]:
        if math.dist(q, out[-1]) > 1e-6:
            out.append(q)
    return out


def _tidy(P, closed):
    """drop repeated points; a path whose ends (nearly) meet is closed, without a doubled end point"""
    out = [P[0]] if P else []
    for q in P[1:]:
        if math.dist(q, out[-1]) > 1e-6:
            out.append(q)
    if len(out) > 2:
        size = max(max(q[0] for q in out) - min(q[0] for q in out), max(q[1] for q in out) - min(q[1] for q in out), 1e-9)
        if math.dist(out[0], out[-1]) < size * 0.02:
            closed = True
        if closed and math.dist(out[0], out[-1]) < 1e-6:
            out = out[:-1]
    return out, closed


def _capsule(P, r, cap=8):
    """the outline of a thick line (round ends) as one closed path"""
    import math as m
    if len(P) < 2:
        return P
    def nrm(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]; L = m.hypot(dx, dy) or 1e-9
        return (-dy / L, dx / L)
    left, right = [], []
    for i, p in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        n = nrm(a, b)
        left.append((p[0] + n[0] * r, p[1] + n[1] * r)); right.append((p[0] - n[0] * r, p[1] - n[1] * r))
    def arc(c, d, start):
        a0 = m.atan2(d[1], d[0])
        return [(c[0] + r * m.cos(a0 + (m.pi * k / cap) * start), c[1] + r * m.sin(a0 + (m.pi * k / cap) * start)) for k in range(1, cap)]
    n0 = nrm(P[0], P[1]); n1 = nrm(P[-2], P[-1])
    end = arc(P[-1], n1, -1)                 # round end: from the left side round to the right
    start = arc(P[0], (-n0[0], -n0[1]), -1)  # round start: from the right side round to the left
    return left + end + right[::-1] + start


def _inside(pt, poly):
    x, y = pt
    c = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-12) + x1:
            c = not c
    return c


def point_weights(arm, part, p):
    """the bone weights for one point of a part (the same rules as the mesh character's binding)"""
    kind, s = R.classify(part)
    if kind in ("arm", "leg"):
        lb = R.LIMBS[("arm." if kind == "arm" else "leg.") + s]
        if lb[0] not in arm.bones or lb[1] not in arm.bones:
            kind = "torso"
    if kind == "torso" and "pelvis" in arm.bones:
        return R.torso_weights(arm, p)
    if kind in ("torso", "head", "acc"):
        return {{"torso": "hips", "head": "head", "acc": "hat" if ("hat" in arm.bones and not R.is_hair(part)) else "head"}[kind]: 1.0}
    up, lo, end, hn, prop = R.LIMBS[("arm." if kind == "arm" else "leg.") + s]
    if up not in arm.bones or lo not in arm.bones:
        return R.torso_weights(arm, p) if "pelvis" in arm.bones else {"hips": 1.0}
    B = lambda n: (arm.bones[n].head_local, arm.bones[n].tail_local) if n in arm.bones else None
    (ua, ub), (la, lb) = B(up), B(lo)
    ends = B(end)
    L = (ub - ua).length + (lb - la).length
    tu, du = R._seg_t(p, ua, ub)
    tl, dl = R._seg_t(p, la, lb)
    on_end = False
    if ends and kind == "leg":
        te, de = R._seg_t(p, ends[0], ends[1])
        on_end = p.z < ends[0].z + 0.02 and de < min(du, dl) + 0.01
    elif ends and kind == "arm":
        on_end = tl >= 0.999 and (p - lb).length > 0.02
    if on_end:
        return {end: 1.0}
    w = max(0.0, min(1.0, (du - dl) / max(1e-6, 0.08 * L) * 0.5 + 0.5))
    out = {hn: 1.0}
    if w < 1:
        out[up] = 1 - w
    if w > 0:
        out[lo] = w
    return out


def build_gp(rig):
    """make the Grease Pencil version of a character (hidden until set_look(rig, "gp"))"""
    path = rig.get("tooner_svg")
    mp = rig.get("tooner_map")
    if not path or not mp:
        raise ValueError("this character was made before Grease Pencil looks existed: import it again")
    k, cx, y1, xmid, zmin, f, gap = list(mp)
    to3 = lambda q, d: Vector((((q[0] - cx) * k - xmid) * f, -d * f, ((y1 - q[1]) * k - zmin) * f))
    els = svgimport.read_svg(path)
    hose = next((o for o in rig.children if o.name.endswith("_hose")), None)
    coll = rig.users_collection[0] if rig.users_collection else bpy.context.scene.collection
    arm = rig.data
    parts = {}
    for e in els:
        parts.setdefault(e.part, []).append(e)
    assign = {o.get("tooner_part"): R.bind_as(o, o.get("tooner_part")) for o in mesh_parts(rig)}
    follow = {o.get("tooner_part"): R.follow_mode(o, o.get("tooner_part"), arm) for o in mesh_parts(rig)}
    made = []
    for part, es in parts.items():
        gp = bpy.data.grease_pencils.new(part + "_gp")
        gp.stroke_depth_order = "2D"          # layer / stroke order (no depth fighting when the camera moves)
        ob = bpy.data.objects.new(rig.get("tooner_character", "Character") + "_" + part + "_gp", gp)
        coll.objects.link(ob)
        ob.use_grease_pencil_lights = False
        ob["tooner_part"] = part
        ob["tooner_gp_part"] = 1
        mats = {}
        strokes = []          # (points 3D, closed, radius, material, fill group)
        fid = 0
        for e in es:
            st = e.style
            op = svgimport._num(st.get("opacity"), 1.0)
            fill = svgimport._color(st.get("fill"))
            stroke = svgimport._color(st.get("stroke"))
            sw = svgimport._num(st.get("stroke-width"), 1.0) * k * f
            depth = e.order * gap
            polys = [_tidy(_sample(sb), sb["closed"]) for sb in e.subs]
            polys = [(P, c) for P, c in polys if len(P) >= 2]
            # a part drawn as a line (an arm, a leg) stays a real Grease Pencil stroke: round, with its own
            # thickness, so it keeps its width in every view (like strokes you draw yourself)
            if fill and (any(c for _, c in polys) or len(polys) == 1):
                outer = [p for p, _ in polys]
                # the first / biggest subpath is the shape, subpaths inside it are holes
                outer.sort(key=lambda P: -abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))))
                # one fill group per shape; a hole joins its shape's group and is cut out of it (even-odd)
                mi = _material(gp, mats, fill, op * svgimport._num(st.get("fill-opacity"), 1.0), "fill")
                groups_ = []
                for i, P in enumerate(outer):
                    parent = next((g for Q, g in groups_ if _inside(P[0], Q)), None)
                    if parent is None:
                        fid += 1; parent = fid
                    groups_.append((P, parent))
                    strokes.append(([to3(q, depth) for q in P], True, 0.0004 * f, mi, parent))
            if stroke and sw > 0:
                mi = _material(gp, mats, stroke, op * svgimport._num(st.get("stroke-opacity"), 1.0), "line")
                for P, closed in polys:
                    strokes.append(([to3(q, depth + gap * 0.5) for q in P], closed, sw / 2, mi, 0))
        # the object sits at its part's depth (objects are sorted by it), its strokes drawn flat in order
        if strokes:
            ymid = sum(q.y for P, *_r in strokes for q in P) / max(1, sum(len(P) for P, *_r in strokes))
            strokes = [([Vector((q.x, q.y - ymid, q.z)) for q in P],) + tuple(rest) for P, *rest in strokes]
        else:
            ymid = 0.0
        L = gp.layers.new(part)
        dr = L.frames.new(1).drawing
        dr.add_strokes([len(P) for P, _, _, _, _ in strokes])
        groups = {}
        idx = 0
        for (P, closed, rad, mi, fg), stk in zip(strokes, dr.strokes):
            stk.cyclic = closed
            stk.material_index = mi
            stk.fill_id = fg
            for pt, co in zip(stk.points, P):
                pt.position = co
                pt.radius = rad
                fm, fb = follow.get(part) or R.follow_mode(None, part, arm)
                cw = Vector((co.x, co.y + ymid, co.z))
                ws = R.smooth_weights(arm, fb, cw) if fm != "std" else point_weights(arm, assign.get(part, part), cw)
                for g, w in ws.items():
                    groups.setdefault(g, ([], []))
                    groups[g][0].append(idx); groups[g][1].append(w)
                idx += 1
        for g, (ii, ww) in groups.items():
            if g not in ob.vertex_groups:
                ob.vertex_groups.new(name=g)
            dr.set_vertex_weights(g, ii, ww, assign_mode="REPLACE")
        # same rig + limb-style switch as the mesh parts
        m = ob.modifiers.new("Rig", "GREASE_PENCIL_ARMATURE"); m.object = rig; m.use_vertex_groups = True
        kind, _s = R.classify(assign.get(part, part))
        if (follow.get(part) or ("std",))[0] != "std":
            kind = "custom"
        if kind in ("arm", "leg") and hose:
            m2 = ob.modifiers.new("Hose", "GREASE_PENCIL_ARMATURE"); m2.object = hose; m2.use_vertex_groups = True
            for mod, expr in ((m, "s < 0.2"), (m2, "s >= 0.2")):
                for prop in ("show_viewport", "show_render"):
                    fc = mod.driver_add(prop)
                    d = fc.driver; d.type = "SCRIPTED"
                    v = d.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = rig
                    v.targets[0].data_path = '["%s"]' % ("style_arms" if kind == "arm" else "style_legs")
                    d.expression = expr
        ob.parent = rig                      # the points are in the character's own space: no parent inverse
        from mathutils import Matrix
        ob.matrix_parent_inverse = Matrix.Identity(4)
        ob.location.y += ymid
        # "front" layers in front of the face, like the mesh look
        if "front" in part.lower():
            ob.location.y -= 0.025 * float(rig.get("tooner_height", 1.3))
        ob["gp_base_y"] = ob.location.y      # its place in the drawing's stacking order (depth sorts from this)
        ob.hide_viewport = ob.hide_render = True
        made.append(ob)
    return made


# ---------------------------------------------------------------- depth: thickness + spacing (side views)
# Every Grease Pencil part gets real depth: a thickness (stacked copies of the drawing, so it reads as a slab from the
# side; seen from the front nothing changes) and a place front-to-back. Parts follow the drawing's order: a part
# goes in front of every part drawn before it that it can cover (arms and legs can cover anything, they move; the
# head, body, hair … only what they overlap), with a gap between. The face sits on the head's front, the hands & feet
# drawings on their limb's front. Settings: Object.tooner_gp_thickness / tooner_gp_spacing on the rig (sliders).
def _gp_box(ob):
    pts = [p.position for L in ob.data.layers for fr in L.frames[:1] for st in fr.drawing.strokes for p in st.points]
    if not pts:
        return (0, 0, 0.05, 0.05)
    return (min(p.x for p in pts), min(p.z for p in pts), max(p.x for p in pts), max(p.z for p in pts))


def _mul(ob):
    """a part's own depth multiplier (1 = the character's thickness)"""
    if ob is None:
        return 1.0
    if not getattr(ob, "tooner_depth_on", True):
        return 0.0
    return float(getattr(ob, "tooner_depth_mul", ob.get("depth_mul", 0.3)))


def _line_radius(ob, h):
    """the width of a part's outline (its strokes' radius): copies closer than this read as one solid side"""
    rs = []
    for L in ob.data.layers:
        for fr in L.frames[:1]:
            for st in fr.drawing.strokes:
                r = max((p.radius for p in st.points), default=0.0)
                if r > 1e-4:
                    rs.append(r)
    rs.sort()
    r = rs[len(rs) // 2] if rs else 0.0
    return max(r, 0.0012 * h)


def _array(ob, t, h):
    """a Grease Pencil object as a solid slab t deep: copies toward the camera, packed closer than its own line
    width so the side reads as one continuous surface (no gaps); the front copy is drawn last"""
    md = ob.modifiers.get("Tooner depth") or ob.modifiers.new("Tooner depth", "GREASE_PENCIL_ARRAY")
    step = _line_radius(ob, h) * 1.2
    cnt = int(max(2, min(96, math.ceil(t / max(step, 1e-5)) + 1)))
    md.count = cnt
    md.use_relative_offset = False; md.use_constant_offset = True
    md.constant_offset = (0.0, -t / max(1, cnt - 1), 0.0)
    md.show_viewport = md.show_render = t > 1e-6
    return md


def _thick(rig):
    return float(getattr(rig, "tooner_gp_thickness", rig.get("gp_thickness", 1.0)))


def _gap(rig):
    v = getattr(rig, "tooner_gp_spacing", None)
    return float(v if v is not None else rig.get("gp_spacing", 0.006)) * float(rig.get("tooner_height", 1.3)) / 1.3


def layout_depth(rig, *_args):
    """place every Grease Pencil part front-to-back with its thickness (safe to run again: new parts, new pieces)"""
    parts = gp_parts(rig)
    if not parts:
        return {}
    h = float(rig.get("tooner_height", 1.3))
    T, G = _thick(rig), _gap(rig)
    for o in parts:
        if "gp_base_y" not in o:
            o["gp_base_y"] = o.location.y
    limbs = {m.get("tooner_part") for m in mesh_parts(rig) if m.get("tooner_limb")}
    order = sorted(parts, key=lambda o: -float(o["gp_base_y"]))           # back-most first (+y = away from camera)
    placed = []
    front_of = {}
    m = 0.02 * h
    pad = 0.004 * h
    head = next((o for o in parts if o.get("tooner_part") == "head"), None)
    hbox = _gp_box(head) if head else None
    face_done = [hbox is None]

    def lap(a, b):
        return not (a[2] < b[0] - m or b[2] < a[0] - m or a[3] < b[1] - m or b[3] < a[1] - m)

    def place_face():
        # the face: in front of everything at the head (skin, head, hair behind…), behind the "front" layers
        f = min([qf for q, qb, qf in placed if q is not None and q.get("tooner_part") not in limbs and lap(qb, hbox)] or [0.0]) - pad
        fc = next((c for c in rig.children if c.get("tooner_face")), None)
        tf = face_depth_max(fc, T) if fc else 0.0
        placed.append((None, hbox, f - tf - pad))
        front_of["__face__"] = f
        face_done[0] = True

    for o in order:
        if not face_done[0] and "front" in str(o.get("tooner_part", "")).lower():
            place_face()
        x0, z0, x1, z1 = _gp_box(o)
        size = min(max(0.005, min(x1 - x0, z1 - z0)), 0.12 * h)
        t = T * size * _mul(o)
        back = t / 2                                                        # centred on the character's plane
        mover = o.get("tooner_part") in limbs
        for q, qb, qfront in placed:
            covers = mover or lap((x0, z0, x1, z1), qb)
            if covers:
                back = min(back, qfront - G)
        front = back - t
        placed.append((o, (x0, z0, x1, z1), front))
        front_of[o.get("tooner_part")] = front
        if o.animation_data:                                                # (older builds drove these)
            for fc in [f for f in o.animation_data.drivers if f.data_path == "location" or "Tooner depth" in f.data_path]:
                o.animation_data.drivers.remove(fc)
        o.location.y = back
        _array(o, t, h)
        o["gp_depth"] = (back, front)
    if not face_done[0]:
        place_face()
    rig["gp_face_y"] = front_of.get("__face__", 0.0)
    place_attached(rig, front_of)
    for ob in rig.children:
        if ob.type != "GREASEPENCIL":
            continue
        if ob.get("tooner_piece"):
            _array(ob, T * float(ob.get("tooner_face_size", 0.2)) * 1.3 * _mul(ob), h)
    lines(rig)
    return front_of


# ---------------------------------------------------------------- line width + facing the camera
def _drv_props(owner, path, expr, ids):
    fc = owner.driver_add(path)
    d = fc.driver; d.type = "SCRIPTED"
    for v in list(d.variables):
        d.variables.remove(v)
    for vn, idb, prop in ids:
        v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = idb; v.targets[0].data_path = prop
    d.expression = expr
    return fc


# ---------------------------------------------------------------- the face: depth + line per feature
FEATURE_COPIES = 24     # copies per face feature (dense: a solid side, no gaps)
FACE_PASS = 20          # layer pass index base for the face's feature groups (eyes 21, brows 22 …)


def face_groups():
    from .turn import FEATURES
    return [(name, layers) for name, _d, layers in FEATURES]


def face_depth_max(face, T):
    s = float(face.get("tooner_face_size", 0.3))
    if not getattr(face, "tooner_depth_on", True):
        return 0.0
    return max([T * s * float(face.get("fd_" + n, 0.06)) * float(face.get("fd_on_" + n, 1)) for n, _l in face_groups()] or [0.0])


def face_features(rig, face):
    """each feature group of the face (eyes, brows, mouth / lips, nose, ears, hair) gets its own depth (stacked copies
    toward the camera) and line width, each with on / off — live, from custom properties on the face"""
    s = float(face.get("tooner_face_size", 0.3))
    for i, (name, layers) in enumerate(face_groups()):
        pi = FACE_PASS + 1 + i
        for ln in layers:
            L = face.data.layers.get(ln)
            if L:
                L.pass_index = pi
        for key, val, lo, hi, desc in (("fd_on_" + name, True, 0, 1, "%s: depth on / off" % name),
                                        ("fd_" + name, 0.06, 0.0, 1.0, "%s: how deep (share of the face size)" % name),
                                        ("fl_on_" + name, True, 0, 1, "%s: line width on / off" % name),
                                        ("fl_" + name, 1.0, 0.0, 6.0, "%s: line width ×" % name)):
            if key not in face:
                face[key] = val
            if isinstance(val, bool):
                face.id_properties_ui(key).update(description=desc)
            else:
                face.id_properties_ui(key).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)
        mn = "Tooner depth " + name
        m = face.modifiers.get(mn)
        if m is not None and m.count != FEATURE_COPIES:
            face.modifiers.remove(m); m = None
        if m is None:
            m = face.modifiers.new(mn, "GREASE_PENCIL_ARRAY")
            m.use_layer_pass_filter = True; m.layer_pass_filter = pi
            m.count = FEATURE_COPIES
            m.use_relative_offset = False; m.use_constant_offset = True
            fc = m.driver_add("constant_offset", 1)
            d = fc.driver; d.type = "SCRIPTED"
            for vn, idb, path in (("T", rig, "tooner_gp_thickness"), ("a", face, "tooner_depth_on"),
                                  ("o", face, '["fd_on_%s"]' % name), ("m", face, '["fd_%s"]' % name)):
                v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = idb; v.targets[0].data_path = path
            d.expression = "-(T * a * o * m * %.5f) / %d" % (s, FEATURE_COPIES - 1)
        ln_ = "Tooner line " + name
        t = face.modifiers.get(ln_)
        if t is None:
            t = face.modifiers.new(ln_, "GREASE_PENCIL_THICKNESS")
            t.use_layer_pass_filter = True; t.layer_pass_filter = pi
            t.use_uniform_thickness = False
            fc = t.driver_add("thickness_factor")
            d = fc.driver; d.type = "SCRIPTED"
            for vn, idb, path in (("o", face, '["fl_on_%s"]' % name), ("m", face, '["fl_%s"]' % name)):
                v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = idb; v.targets[0].data_path = path
            d.expression = "1 + o * (m - 1)"
    old = face.modifiers.get("Tooner depth")             # (the whole-face slab of the first build)
    if old:
        face.modifiers.remove(old)
    face.update_tag()


# ---------------------------------------------------------------- mesh look: depth = box parts
def mesh_depth(rig, parts=None, on=True):
    """mesh parts with depth: rebuilt as boxes (walls along the drawing's outline) as deep as Depth × Thickness; off:
    flat again"""
    from . import quadparts as Q
    parts = parts or mesh_parts(rig)
    T = _thick(rig)
    for o in parts:
        o["tq_mode"] = "box" if on else "2d"
        o["tq_depth"] = max(0.05, _mul(o) * T)
    Q.quadify(rig, parts)
    R.setup_finish(rig)


def lines(rig):
    """every Grease Pencil object of the character (body parts, face, hands & feet) gets a line-width control:
    the character's Lines × the part's own Line (wider strokes keep their width when the view turns)"""
    for ob in rig.children:
        if ob.type != "GREASEPENCIL":
            continue
        if ob.get("tooner_face"):
            face_features(rig, ob)
        m = ob.modifiers.get("Tooner line")
        if m is None:
            m = ob.modifiers.new("Tooner line", "GREASE_PENCIL_THICKNESS")
            m.use_uniform_thickness = False
            m.thickness_factor = 1.0
            _drv_props(m, "thickness_factor", "1 + c * (a * b - 1)",
                       (("a", rig, "tooner_gp_line"), ("b", ob, "tooner_line_mul"), ("c", ob, "tooner_line_on")))


def part_face_camera(ob, cam=None):
    """the face (all its features) or a hand / foot drawing turns to face the camera on its own (tooner_cam_on)"""
    on = bool(getattr(ob, "tooner_cam_on", False))
    if ob.get("tooner_piece"):
        ob["face_camera"] = 1.0 if on else 0.0          # the hands & feet drawings have their own camera constraint
        ob.update_tag()
        return
    cam = cam or bpy.context.scene.camera
    c = ob.constraints.get("Tooner face camera")
    if c is None:
        c = ob.constraints.new("LOCKED_TRACK"); c.name = "Tooner face camera"
        c.lock_axis = "LOCK_Z"; c.track_axis = "TRACK_NEGATIVE_Y"
        _drv_props(c, "influence", "a", (("a", ob, "tooner_cam_on"),))
    if cam is not None:
        c.target = cam
    return c


def face_camera(rig, cam=None):
    """the character turns (about its up axis) to face the camera, by rig.tooner_face_camera (0..1, keyable): its
    drawing is never seen edge-on, in either look"""
    cam = cam or bpy.context.scene.camera
    c = rig.constraints.get("Tooner face camera")
    if c is None:
        c = rig.constraints.new("LOCKED_TRACK"); c.name = "Tooner face camera"
        c.lock_axis = "LOCK_Z"; c.track_axis = "TRACK_NEGATIVE_Y"
        _drv_props(c, "influence", "a", (("a", rig, "tooner_face_camera"),))
    if cam is not None:
        c.target = cam
    return c


def place_attached(rig, front_of=None):
    """the face on the head's front, hands & feet drawings on their limb's front (Grease Pencil look), back where
    they were in the mesh look"""
    gp = rig.get("look") == "gp"
    if front_of is None:
        front_of = {o.get("tooner_part"): o.get("gp_depth", (0, 0))[1] for o in gp_parts(rig)}
        if "gp_face_y" in rig:
            front_of["__face__"] = float(rig["gp_face_y"])
    h = float(rig.get("tooner_height", 1.3))
    pad = 0.004 * h
    limb_of = {m.get("tooner_limb"): m.get("tooner_part") for m in mesh_parts(rig) if m.get("tooner_limb")}
    for ob in rig.children:
        if ob.get("tooner_face"):
            part = "__face__"
        elif ob.get("tooner_piece"):
            bone = ob["tooner_piece"]
            part = limb_of.get(("right_" if bone.endswith("R") else "left_") + ("arm" if bone.startswith("hand") else "leg"), "body")
        else:
            continue
        if "gp_rest_y" not in ob:
            ob["gp_rest_y"] = ob.location.y
        if gp and front_of:
            f = front_of.get(part, front_of.get("body", min(front_of.values())))
            ob.location.y = f if part == "__face__" else f - pad
        else:
            ob.location.y = float(ob["gp_rest_y"])


setup_depth = layout_depth


def set_stroke_order(rig, order="2D"):
    """'2D' (drawing order, no flicker) or '3D' (true 3D location) on every Grease Pencil part of the character"""
    for o in rig.children:
        if o.type == "GREASEPENCIL":
            o.data.stroke_depth_order = order
    rig["gp_order"] = order
    if getattr(rig, "tooner_gp_order", order) != order:
        rig.tooner_gp_order = order


def gp_parts(rig):
    return [o for o in rig.children if o.get("tooner_gp_part")]


def mesh_parts(rig):
    return [o for o in rig.children if o.type == "MESH" and o.get("tooner_part")]


def set_look(rig, look):
    """'gp': the Grease Pencil body; 'mesh': the mesh body. Builds the Grease Pencil one the first time."""
    if look == "gp" and not gp_parts(rig):
        build_gp(rig)
    for o in gp_parts(rig):
        o.hide_viewport = o.hide_render = look != "gp"
    for o in mesh_parts(rig):
        o.hide_viewport = o.hide_render = look == "gp"
    rig["look"] = look
    if look == "gp":
        layout_depth(rig)
    else:
        place_attached(rig)
        lines(rig)
    rig.update_tag()


def set_body_lines(rig, preset):
    """the line presets of the face kit (crisp / soft / sketchy / marker) on the Grease Pencil body"""
    from .facekit import set_line_style
    for o in gp_parts(rig):
        set_line_style(o, preset)

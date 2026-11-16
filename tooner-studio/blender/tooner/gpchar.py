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
            if not fill and stroke and sw > 0 and polys and not any(c for _, c in polys):
                # a part drawn as a line (an arm, a leg): a closed shape around the line, filled with its colour
                # and outlined — every part is a closed shape with an outline (clean in every view and pose)
                fill = stroke
                polys = [(_capsule(P, svgimport._num(st.get("stroke-width"), 1.0) / 2), True) for P, _c in polys]
                st = dict(st); st["stroke-width"] = str(svgimport._num(st.get("stroke-width"), 1.0) * 0.12)
                sw = svgimport._num(st.get("stroke-width"), 1.0) * k * f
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
        ob.hide_viewport = ob.hide_render = True
        made.append(ob)
    return made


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


def set_body_lines(rig, preset):
    """the line presets of the face kit (crisp / soft / sketchy / marker) on the Grease Pencil body"""
    from .facekit import set_line_style
    for o in gp_parts(rig):
        set_line_style(o, preset)

# Tooner for Blender — SVG character import.
# Reads an SVG drawing (paths, circles, ellipses, rects, polygons; CSS classes, inline styles, transforms; named
# groups) and builds it in Blender as flat, filled meshes: one object per drawn element, grouped per named part
# ("head", "right_arm"…). The drawing stands in the X-Z plane (front view, facing -Y), sized to a height in metres,
# its bottom on the ground, centred on X = 0. Later elements sit slightly nearer the camera (drawing order).
import math
import re
import xml.etree.ElementTree as ET

import bpy
from mathutils import Matrix, Vector

NUM = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")


# ---------------------------------------------------------------- styles
def _parse_css(text):
    rules = {}
    for sel, body in re.findall(r"([^{}]+)\{([^}]*)\}", text or ""):
        props = dict((k.strip(), v.strip()) for k, v in (p.split(":", 1) for p in body.split(";") if ":" in p))
        for s in sel.split(","):
            s = s.strip()
            if s.startswith("."):
                rules.setdefault(s[1:], {}).update(props)
    return rules


def _style_of(el, css, inherited):
    st = dict(inherited)
    for k in ("fill", "stroke", "stroke-width", "opacity", "fill-opacity", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "fill-rule", "display"):
        if el.get(k) is not None:
            st[k] = el.get(k)
    for c in (el.get("class") or "").split():
        st.update(css.get(c, {}))
    for p in (el.get("style") or "").split(";"):
        if ":" in p:
            k, v = p.split(":", 1)
            st[k.strip()] = v.strip()
    return st


NAMED = {"black": "#000000", "white": "#ffffff", "red": "#ff0000", "green": "#008000", "blue": "#0000ff", "yellow": "#ffff00", "gray": "#808080", "grey": "#808080", "orange": "#ffa500", "brown": "#a52a2a", "pink": "#ffc0cb", "purple": "#800080"}


def _color(v):
    if not v or v in ("none", "transparent"):
        return None
    v = NAMED.get(v.lower(), v)
    if v.startswith("#"):
        h = v[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        try:
            return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
        except ValueError:
            return None
    m = re.match(r"rgba?\(([^)]*)\)", v)
    if m:
        p = [float(x) for x in NUM.findall(m.group(1))[:3]]
        return tuple(x / 255 for x in p)
    return None


def _num(v, d=0.0):
    m = NUM.search(str(v)) if v is not None else None
    return float(m.group(0)) if m else d


# ---------------------------------------------------------------- transforms (2D affine as 3x3)
def _transform(t):
    M = Matrix.Identity(3)
    for name, args in re.findall(r"(\w+)\s*\(([^)]*)\)", t or ""):
        a = [float(x) for x in NUM.findall(args)]
        if name == "matrix" and len(a) == 6:
            T = Matrix(((a[0], a[2], a[4]), (a[1], a[3], a[5]), (0, 0, 1)))
        elif name == "translate":
            T = Matrix(((1, 0, a[0]), (0, 1, a[1] if len(a) > 1 else 0), (0, 0, 1)))
        elif name == "scale":
            sx = a[0]; sy = a[1] if len(a) > 1 else sx
            T = Matrix(((sx, 0, 0), (0, sy, 0), (0, 0, 1)))
        elif name == "rotate":
            r = math.radians(a[0]); c, s = math.cos(r), math.sin(r)
            T = Matrix(((c, -s, 0), (s, c, 0), (0, 0, 1)))
            if len(a) == 3:
                T = Matrix(((1, 0, a[1]), (0, 1, a[2]), (0, 0, 1))) @ T @ Matrix(((1, 0, -a[1]), (0, 1, -a[2]), (0, 0, 1)))
        elif name == "skewX":
            T = Matrix(((1, math.tan(math.radians(a[0])), 0), (0, 1, 0), (0, 0, 1)))
        elif name == "skewY":
            T = Matrix(((1, 0, 0), (math.tan(math.radians(a[0])), 1, 0), (0, 0, 1)))
        else:
            continue
        M = M @ T
    return M


# ---------------------------------------------------------------- path data -> cubic bezier subpaths
def _arc_to_cubic(x1, y1, rx, ry, phi, fa, fs, x2, y2):
    """SVG arc (endpoint form) -> list of cubic segments [(c1, c2, p)]"""
    if rx == 0 or ry == 0:
        return [((x1, y1), (x2, y2), (x2, y2))]
    rx, ry = abs(rx), abs(ry)
    cp, sp = math.cos(phi), math.sin(phi)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cp * dx + sp * dy, -sp * dx + cp * dy
    lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
    if lam > 1:
        rx *= math.sqrt(lam); ry *= math.sqrt(lam)
    num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    co = math.sqrt(max(0, num / den)) if den else 0
    if fa == fs:
        co = -co
    cxp, cyp = co * rx * y1p / ry, -co * ry * x1p / rx
    cx, cy = cp * cxp - sp * cyp + (x1 + x2) / 2, sp * cxp + cp * cyp + (y1 + y2) / 2
    ang = lambda ux, uy, vx, vy: math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not fs and dt > 0:
        dt -= 2 * math.pi
    elif fs and dt < 0:
        dt += 2 * math.pi
    n = max(1, int(math.ceil(abs(dt) / (math.pi / 2))))
    d = dt / n
    k = 4 / 3 * math.tan(d / 4)
    out = []
    t = t1
    pt = lambda a: (cx + rx * math.cos(a) * cp - ry * math.sin(a) * sp, cy + rx * math.cos(a) * sp + ry * math.sin(a) * cp)
    dv = lambda a: (-rx * math.sin(a) * cp - ry * math.cos(a) * sp, -rx * math.sin(a) * sp + ry * math.cos(a) * cp)
    for _ in range(n):
        a0, a1 = t, t + d
        p0, p1 = pt(a0), pt(a1)
        d0, d1 = dv(a0), dv(a1)
        out.append(((p0[0] + k * d0[0], p0[1] + k * d0[1]), (p1[0] - k * d1[0], p1[1] - k * d1[1]), p1))
        t = a1
    return out


def parse_path(d):
    """-> list of subpaths: {"start": (x, y), "segs": [(c1, c2, p)...], "closed": bool}"""
    toks = re.findall(r"[MmLlHhVvCcSsQqTtAaZz]|" + NUM.pattern, d or "")
    subs, cur, i = [], None, 0
    x = y = sx = sy = 0.0
    lc = None   # last control point (for S / T)
    cmd = None
    lastq = None

    def nums(k):
        nonlocal i
        v = [float(t) for t in toks[i:i + k]]
        i += k
        return v

    def flag():
        nonlocal i
        t = toks[i]
        i += 1
        return float(t)

    while i < len(toks):
        t = toks[i]
        if re.match(r"[A-Za-z]", t):
            cmd = t; i += 1
            if cmd in "Zz":
                if cur:
                    cur["closed"] = True
                    if (x, y) != (sx, sy):
                        cur["segs"].append(((x, y), (sx, sy), (sx, sy)))
                x, y = sx, sy
                lc = lastq = None
                cur = None
                continue
        elif cmd is None:
            i += 1; continue
        rel = cmd.islower()
        C = cmd.upper()
        try:
            if C == "M":
                px, py = nums(2)
                if rel: px += x; py += y
                x, y, sx, sy = px, py, px, py
                cur = {"start": (x, y), "segs": [], "closed": False}
                subs.append(cur)
                cmd = "l" if rel else "L"
                lc = lastq = None
                continue
            if cur is None:
                cur = {"start": (x, y), "segs": [], "closed": False}; subs.append(cur)
            if C == "L":
                px, py = nums(2)
                if rel: px += x; py += y
                cur["segs"].append(((x, y), (px, py), (px, py))); x, y = px, py; lc = lastq = None
            elif C == "H":
                (px,) = nums(1)
                if rel: px += x
                cur["segs"].append(((x, y), (px, y), (px, y))); x = px; lc = lastq = None
            elif C == "V":
                (py,) = nums(1)
                if rel: py += y
                cur["segs"].append(((x, y), (x, py), (x, py))); y = py; lc = lastq = None
            elif C == "C":
                a = nums(6)
                if rel: a = [a[0] + x, a[1] + y, a[2] + x, a[3] + y, a[4] + x, a[5] + y]
                cur["segs"].append(((a[0], a[1]), (a[2], a[3]), (a[4], a[5]))); lc = (a[2], a[3]); x, y = a[4], a[5]; lastq = None
            elif C == "S":
                a = nums(4)
                if rel: a = [a[0] + x, a[1] + y, a[2] + x, a[3] + y]
                c1 = (2 * x - lc[0], 2 * y - lc[1]) if lc else (x, y)
                cur["segs"].append((c1, (a[0], a[1]), (a[2], a[3]))); lc = (a[0], a[1]); x, y = a[2], a[3]; lastq = None
            elif C == "Q":
                a = nums(4)
                if rel: a = [a[0] + x, a[1] + y, a[2] + x, a[3] + y]
                q = (a[0], a[1]); p = (a[2], a[3])
                cur["segs"].append(((x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y)), (p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1])), p))
                lastq = q; x, y = p; lc = None
            elif C == "T":
                a = nums(2)
                if rel: a = [a[0] + x, a[1] + y]
                q = (2 * x - lastq[0], 2 * y - lastq[1]) if lastq else (x, y)
                p = (a[0], a[1])
                cur["segs"].append(((x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y)), (p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1])), p))
                lastq = q; x, y = p; lc = None
            elif C == "A":
                rx, ry, rot = nums(3); fa = flag(); fs = flag(); px, py = nums(2)
                if rel: px += x; py += y
                cur["segs"].extend(_arc_to_cubic(x, y, rx, ry, math.radians(rot), int(fa), int(fs), px, py)); x, y = px, py; lc = lastq = None
            else:
                i += 1
        except (IndexError, ValueError, TypeError):
            break
    return [s for s in subs if s["segs"]]


def _ellipse(cx, cy, rx, ry):
    k = 0.5522847498
    p = [(cx + rx, cy), (cx, cy + ry), (cx - rx, cy), (cx, cy - ry)]
    segs = []
    for j in range(4):
        a, b = p[j], p[(j + 1) % 4]
        ta = [(0, k * ry), (-k * rx, 0), (0, -k * ry), (k * rx, 0)][j]
        tb = [(k * rx, 0), (0, k * ry), (-k * rx, 0), (0, -k * ry)][j]
        segs.append(((a[0] + ta[0], a[1] + ta[1]), (b[0] + tb[0], b[1] + tb[1]), b))
    return [{"start": p[0], "segs": segs, "closed": True}]


def _poly(pts, closed):
    if len(pts) < 2:
        return []
    segs = [(pts[j - 1], pts[j], pts[j]) for j in range(1, len(pts))]
    if closed:
        segs.append((pts[-1], pts[0], pts[0]))
    return [{"start": pts[0], "segs": segs, "closed": closed}]


def _shape_paths(el, tag):
    g = lambda k, d=0.0: _num(el.get(k), d)
    if tag == "path":
        return parse_path(el.get("d"))
    if tag == "circle":
        return _ellipse(g("cx"), g("cy"), g("r"), g("r"))
    if tag == "ellipse":
        return _ellipse(g("cx"), g("cy"), g("rx"), g("ry"))
    if tag == "rect":
        x, y, w, h = g("x"), g("y"), g("width"), g("height")
        return _poly([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], True)
    if tag == "line":
        return _poly([(g("x1"), g("y1")), (g("x2"), g("y2"))], False)
    if tag in ("polygon", "polyline"):
        v = [float(a) for a in NUM.findall(el.get("points") or "")]
        return _poly(list(zip(v[0::2], v[1::2])), tag == "polygon")
    return []


# ---------------------------------------------------------------- read the drawing
class Element:
    def __init__(self, part, subs, style, order):
        self.part, self.subs, self.style, self.order = part, subs, style, order


def read_svg(path):
    tree = ET.parse(path)
    root = tree.getroot()
    strip = lambda t: t.split("}")[-1]
    css = {}
    for st in root.iter():
        if strip(st.tag) == "style":
            css.update(_parse_css(st.text))
    els = []
    order = [0]

    def walk(node, M, style, part):
        for ch in node:
            tag = strip(ch.tag)
            if tag in ("defs", "style", "title", "desc", "metadata", "clipPath", "mask", "linearGradient", "radialGradient"):
                continue
            st = _style_of(ch, css, style)
            if st.get("display") == "none":
                continue
            Mc = M @ _transform(ch.get("transform"))
            if tag == "g" or tag == "svg":
                walk(ch, Mc, st, ch.get("id") or ch.get("{http://www.inkscape.org/namespaces/inkscape}label") or part)
                continue
            subs = _shape_paths(ch, tag)
            if not subs:
                continue
            # apply the element's transform to every point
            def tp(p):
                v = Mc @ Vector((p[0], p[1], 1))
                return (v.x, v.y)
            subs = [{"start": tp(s["start"]), "segs": [(tp(a), tp(b), tp(c)) for a, b, c in s["segs"]], "closed": s["closed"]} for s in subs]
            els.append(Element(part or (ch.get("id") or "body"), subs, st, order[0]))
            order[0] += 1

    walk(root, Matrix.Identity(3), {"fill": "#000000"}, None)
    return els


def _bounds(els):
    xs, ys = [], []
    for e in els:
        for s in e.subs:
            xs.append(s["start"][0]); ys.append(s["start"][1])
            for a, b, c in s["segs"]:
                xs += [c[0]]; ys += [c[1]]
    return min(xs), min(ys), max(xs), max(ys)


# ---------------------------------------------------------------- build in Blender
_MATS = {}


def flat_material(rgb, alpha=1.0):
    key = (round(rgb[0], 3), round(rgb[1], 3), round(rgb[2], 3), round(alpha, 2))
    m = _MATS.get(key)
    try:
        if m and bpy.data.materials.get(m.name) == m:
            return m
    except ReferenceError:            # deleted (another character removed, undo, new file): make a fresh one
        pass
    _MATS.pop(key, None)
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    m = bpy.data.materials.new("toon_%02x%02x%02x" % tuple(int(c * 255) for c in rgb))
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (0, 0, 0, 1)
    for k, v in (("Specular IOR Level", 0.0), ("Roughness", 1.0), ("Emission Strength", 1.0)):
        if k in p.inputs:
            p.inputs[k].default_value = v
    p.inputs["Emission Color"].default_value = (lin(rgb[0]), lin(rgb[1]), lin(rgb[2]), 1)
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        if hasattr(m, "surface_render_method"):
            m.surface_render_method = "BLENDED"
    m.diffuse_color = (lin(rgb[0]), lin(rgb[1]), lin(rgb[2]), 1)
    _MATS[key] = m
    return m


def _curve_from(name, subs, to3, closed_fill, bevel=0.0):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D" if closed_fill else "3D"
    cu.resolution_u = 10
    if closed_fill:
        cu.fill_mode = "BOTH"
    else:
        cu.bevel_depth = bevel
        cu.bevel_resolution = 3
        cu.use_fill_caps = True
    for s in subs:
        sp = cu.splines.new("BEZIER")
        n = len(s["segs"]) + (0 if s["closed"] else 1)
        pts = [s["start"]] + [c for _, _, c in s["segs"]]
        if s["closed"]:
            pts = pts[:-1] if len(pts) > 1 and math.dist(pts[0], pts[-1]) < 1e-6 else pts
        n = len(pts)
        sp.bezier_points.add(n - 1)
        segs = s["segs"]
        for j in range(n):
            bp = sp.bezier_points[j]
            bp.co = to3(pts[j])
            bp.handle_left_type = bp.handle_right_type = "FREE"
            # handles: incoming = c2 of the segment ending here; outgoing = c1 of the segment starting here
            inc = segs[j - 1][1] if j > 0 else (segs[-1][1] if s["closed"] and segs else pts[j])
            out = segs[j][0] if j < len(segs) else pts[j]
            bp.handle_left = to3(inc)
            bp.handle_right = to3(out)
        sp.use_cyclic_u = bool(s["closed"])
    return cu


def _disc(c, r):
    """a closed circle sub-path (4 cubic arcs) around c"""
    k = 0.5523 * r
    x, y = c
    pts = [(x + r, y), (x, y + r), (x - r, y), (x, y - r)]
    ctl = [((x + r, y + k), (x + k, y + r)), ((x - k, y + r), (x - r, y + k)), ((x - r, y - k), (x - k, y - r)), ((x + k, y - r), (x + r, y - k))]
    segs = [(ctl[i][0], ctl[i][1], pts[(i + 1) % 4]) for i in range(4)]
    return {"start": pts[0], "segs": segs, "closed": True}


def build_character(path, name="Character", height=1.3, layer_gap=0.0006):
    """-> {"collection", "objects": [(part, obj)], "to3": fn(svg xy) -> Vector, "scale": m per svg unit}"""
    els = read_svg(path)
    if not els:
        raise ValueError("nothing drawn in " + path)
    x0, y0, x1, y1 = _bounds(els)
    k = height / max(1e-6, (y1 - y0))
    k0 = k
    cx = (x0 + x1) / 2
    to3 = lambda p, d=0.0: Vector(((p[0] - cx) * k, -d, (y1 - p[1]) * k))
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    objs = []
    for e in els:
        st = e.style
        op = _num(st.get("opacity"), 1.0)
        depth = e.order * layer_gap
        fill = _color(st.get("fill"))
        stroke = _color(st.get("stroke"))
        sw = _num(st.get("stroke-width"), 1.0) * k
        flat = lambda p: Vector(((p[0] - cx) * k, (y1 - p[1]) * k, 0.0))
        made = []
        if fill and any(s["closed"] for s in e.subs) or (fill and len(e.subs) == 1 and math.dist(e.subs[0]["start"], e.subs[0]["segs"][-1][2]) < 1e-3):
            subs = [dict(s, closed=True) for s in e.subs]
            cu = _curve_from(e.part + "_fill", subs, flat, True)
            made.append((cu, fill, op * _num(st.get("fill-opacity"), 1.0), depth))
        if stroke and sw > 0:
            cu = _curve_from(e.part + "_line", e.subs, flat, False, bevel=sw / 2)
            made.append((cu, stroke, op * _num(st.get("stroke-opacity"), 1.0), depth + layer_gap * 0.5))
            # round line ends / corners (stroke-linecap / stroke-linejoin: round): discs where the line ends and bends
            r = _num(st.get("stroke-width"), 1.0) / 2
            dots = []
            for sb in e.subs:
                if not sb["segs"]:
                    continue
                if st.get("stroke-linecap") == "round" and not sb["closed"]:
                    dots += [sb["start"], sb["segs"][-1][2]]
                if st.get("stroke-linejoin") == "round":
                    dots += [sg[2] for sg in sb["segs"][:-1]]
            if dots:
                cu2 = _curve_from(e.part + "_caps", [_disc(c, r) for c in dots], flat, True)
                made.append((cu2, stroke, op * _num(st.get("stroke-opacity"), 1.0), depth + layer_gap * 0.5))
        for cu, rgb, a, dd in made:
            ob = bpy.data.objects.new(cu.name, cu)
            # built flat in X-Y (2D curves fill in their own plane), stood up into X-Z, nearer the camera by drawing order
            ob.rotation_euler = (math.pi / 2, 0, 0)
            ob.location = (0, -dd, 0)
            ob["tooner_depth"] = dd
            coll.objects.link(ob)
            cu.materials.append(flat_material(rgb, a))
            ob["tooner_part"] = e.part
            ob["tooner_order"] = e.order
            objs.append((e.part, ob))
    # curves -> meshes (meshes deform with the armature and its modifiers)
    meshes = []
    dg = bpy.context.evaluated_depsgraph_get()
    for part, ob in objs:
        ev = ob.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev)
        me.transform(ob.matrix_world)
        # flat on its drawing layer (a stroke's tube would poke through the shapes drawn over it)
        dd = ob.get("tooner_depth", 0.0)
        for v in me.vertices:
            v.co.y = -dd
        mo = bpy.data.objects.new(ob.name, me)
        for kk in ("tooner_part", "tooner_order"):
            mo[kk] = ob[kk]
        coll.objects.link(mo)
        cu = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.curves.remove(cu)
        meshes.append((part, mo))
    # exact size from what was really built (curves bulge past their points; strokes have width): head to toe =
    # height, the lowest point on the ground, centred on X
    vs = [v.co for _, mo in meshes for v in mo.data.vertices]
    xmid, zmin, f = 0.0, 0.0, 1.0
    if vs:
        zmin, zmax = min(v.z for v in vs), max(v.z for v in vs)
        xmid = (min(v.x for v in vs) + max(v.x for v in vs)) / 2
        f = height / max(1e-6, zmax - zmin)
        for _, mo in meshes:
            for v in mo.data.vertices:
                v.co.x = (v.co.x - xmid) * f; v.co.z = (v.co.z - zmin) * f; v.co.y *= f
            mo.data.update()
        base = to3
        to3 = lambda p, d=0.0: Vector(((base(p).x - xmid) * f, -d, (base(p).z - zmin) * f))
        k *= f
    return {"collection": coll, "objects": meshes, "to3": to3, "scale": k, "elements": els,
            "map": [k0, cx, y1, xmid, zmin, f, layer_gap]}

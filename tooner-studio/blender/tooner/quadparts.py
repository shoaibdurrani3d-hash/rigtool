# Tooner: body parts as clean quad grids.
#
# Every part (from an SVG or drawn) becomes one mesh of rectangles: a "ribbon" of rows along the part — down the
# bones for an arm or a leg (shoulder → elbow → wrist → hand, hip → knee → ankle → ground), top to bottom for the body,
# head, hair… Each row is as wide as the drawing is there (it hugs the outline), so the grid follows the shape, and
# the drawing itself sits on it as a texture (exactly what you drew: fills, lines, colours). Rows and columns are
# yours to set (Y = along, X = across). Even rows bend smoothly at the joints, from any angle.
#   2D  : one flat plane, no depth (add your own extrusion if you like);
#   box : the same grid with thickness (a slab);
#   tube: a round version (a cylinder along the limb, an oval one for body / head), the drawing on its front.
# The rig, poses and animations work the same on all three.
import math
import os
import tempfile

import bpy
import numpy as np
from mathutils import Vector

from . import rig as R

DEFAULTS = {"arm": (4, 18), "leg": (4, 18), "torso": (8, 12), "head": (10, 10), "acc": (8, 8)}   # (X across, Y along)


# ---------------------------------------------------------------- the drawing as a picture
def bake_picture(ob, res=1024, pad=0.04):
    """render one part from the front (its own colours, transparent around it) -> (image, (x0, z0, W, H))"""
    sc = bpy.context.scene
    deps = bpy.context.evaluated_depsgraph_get()
    pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
    x0, x1 = min(p.x for p in pts), max(p.x for p in pts)
    z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
    w, h = (x1 - x0), (z1 - z0)
    m = max(w, h) * pad
    x0 -= m; x1 += m; z0 -= m; z1 += m
    w, h = x1 - x0, z1 - z0
    rx, ry = (res, max(8, int(res * h / w))) if w >= h else (max(8, int(res * w / h)), res)
    W, H = (w, w * ry / rx) if rx >= ry else (h * rx / ry, h)
    # isolate the part
    hidden = {}
    for o in sc.objects:
        hidden[o.name] = o.hide_render
        o.hide_render = o != ob
    cd = bpy.data.cameras.new("_tq_cam"); cd.type = "ORTHO"; cd.ortho_scale = max(W, H)
    cam = bpy.data.objects.new("_tq_cam", cd); sc.collection.objects.link(cam)
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    cam.location = (cx, min(p.y for p in pts) - 2.0, cz); cam.rotation_euler = (math.pi / 2, 0, 0)
    keep = {"camera": sc.camera, "engine": sc.render.engine, "rx": sc.render.resolution_x, "ry": sc.render.resolution_y,
            "pct": sc.render.resolution_percentage, "film": sc.render.film_transparent, "vt": sc.view_settings.view_transform,
            "look": sc.view_settings.look, "path": sc.render.filepath, "fmt": sc.render.image_settings.file_format,
            "cm": sc.render.image_settings.color_mode}
    sh = sc.display.shading
    keep_sh = (sh.light, sh.color_type, sh.show_shadows, sh.show_cavity, sh.show_object_outline, sh.show_specular_highlight)
    try:
        sc.camera = cam
        sc.render.engine = "BLENDER_WORKBENCH"
        sh.light = "FLAT"; sh.color_type = "MATERIAL"; sh.show_shadows = False; sh.show_cavity = False
        sh.show_object_outline = False; sh.show_specular_highlight = False
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = rx, ry, 100
        sc.render.film_transparent = True
        sc.view_settings.view_transform = "Standard"; sc.view_settings.look = "None"
        sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
        path = os.path.join(tempfile.gettempdir(), "tooner_part_%s.png" % bpy.path.clean_name(ob.name))
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
    finally:
        sc.camera = keep["camera"]; sc.render.engine = keep["engine"]
        sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = keep["rx"], keep["ry"], keep["pct"]
        sc.render.film_transparent = keep["film"]; sc.view_settings.view_transform = keep["vt"]; sc.view_settings.look = keep["look"]
        sc.render.filepath = keep["path"]; sc.render.image_settings.file_format = keep["fmt"]; sc.render.image_settings.color_mode = keep["cm"]
        sh.light, sh.color_type, sh.show_shadows, sh.show_cavity, sh.show_object_outline, sh.show_specular_highlight = keep_sh
        for o in sc.objects:
            if o.name in hidden:
                o.hide_render = hidden[o.name]
        bpy.data.objects.remove(cam); bpy.data.cameras.remove(cd)
    name = "TQ_" + ob.name
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.load(path)
    img.name = name
    img.pack()
    try:
        os.remove(path)
    except OSError:
        pass
    return img, (cx - W / 2, cz - H / 2, W, H)


def _alpha(img):
    a = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)[..., 3]
    return a          # row 0 = bottom


# ---------------------------------------------------------------- the grid
def _centerline(rig, ob, part, z_ground):
    """world XZ points of the part's spine: its bone chain for an arm / leg, else a vertical line"""
    kind, s = R.classify(R.bind_as(ob, part))
    arm = rig.data
    W = lambda v: rig.matrix_world @ v
    if kind in ("arm", "leg"):
        up, lo, end, _h, _p = R.LIMBS[("arm." if kind == "arm" else "leg.") + s]
        if up in arm.bones and lo in arm.bones:
            pts = [W(arm.bones[up].head_local), W(arm.bones[lo].head_local), W(arm.bones[lo].tail_local)]
            if kind == "arm" and end in arm.bones:
                pts.append(W(arm.bones[end].tail_local))
            if kind == "leg":
                pts.append(Vector((pts[-1].x, pts[-1].y, z_ground)))
            return kind, [Vector((p.x, p.z)) for p in pts]
    return kind, None


def _resample(C, n, ext0=0.0, ext1=0.0):
    seg = [(C[i + 1] - C[i]).length for i in range(len(C) - 1)]
    L = sum(seg)
    out = []
    for k in range(n + 1):
        d = -ext0 * L + (L * (1 + ext0 + ext1)) * k / n
        if d <= 0:
            t = (C[1] - C[0]).normalized(); out.append(C[0] + t * d); continue
        if d >= L:
            t = (C[-1] - C[-2]).normalized(); out.append(C[-1] + t * (d - L)); continue
        acc = 0.0
        for i, sl in enumerate(seg):
            if acc + sl >= d:
                out.append(C[i].lerp(C[i + 1], (d - acc) / max(sl, 1e-9))); break
            acc += sl
    return out


def _extents(A, frame, rows, tang, norm, step, reach):
    """per row: the drawing's extent across (left, right) along the row's normal, over the row's band"""
    x0, z0, W, H = frame
    hh, ww = A.shape
    out = []
    for i, (c, t, n) in enumerate(zip(rows, tang, norm)):
        lo, hi = None, None
        for sub in np.linspace(-0.5, 0.5, 5):
            cc = c + t * (sub * step)
            ss = np.linspace(-reach, reach, 400)
            xs = cc.x + n.x * ss; zs = cc.y + n.y * ss
            px = ((xs - x0) / W * (ww - 1)).round().astype(int); pz = ((zs - z0) / H * (hh - 1)).round().astype(int)
            ok = (px >= 0) & (px < ww) & (pz >= 0) & (pz < hh)
            a = np.zeros_like(ss)
            a[ok] = A[pz[ok], px[ok]]
            on = np.nonzero(a > 0.02)[0]
            if len(on):
                l, r = ss[on[0]], ss[on[-1]]
                lo = l if lo is None else min(lo, l)
                hi = r if hi is None else max(hi, r)
        out.append((lo, hi))
    # empty rows: take the neighbours' (no gaps in the grid), and a little margin
    have = [i for i, e in enumerate(out) if e[0] is not None]
    if not have:
        return [(-reach * 0.2, reach * 0.2)] * len(out)
    for i, e in enumerate(out):
        if e[0] is None:
            j = min(have, key=lambda k: abs(k - i))
            out[i] = (out[j][0] * 0.5, out[j][1] * 0.5)
    m = reach * 0.004                     # hug the outline (the grid's edge is the part's silhouette in 3D)
    return [(l - m, r + m) for l, r in out]


def build_grid(rig, ob, nx=None, ny=None, mode="2d", depth=0.5, res=1024, picture=None):
    """turn one part into a quad grid with its drawing on it; mode '2d', 'box' or 'tube'. Keeps its bones' binding
    rules (re-bind after). -> the new mesh"""
    part = str(ob.get("tooner_part", ob.name))
    img, frame = picture or bake_picture(ob, res)
    A = _alpha(img)
    pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
    ydep = sum(p.y for p in pts) / max(1, len(pts))
    z_ground = min(p.z for p in pts)
    kind, C = _centerline(rig, ob, part, z_ground)
    dnx, dny = DEFAULTS.get(kind, DEFAULTS["torso"])
    nx = int(nx or ob.get("tq_nx", dnx)); ny = int(ny or ob.get("tq_ny", dny))
    x0, z0, W, H = frame
    if C is None:
        # top to bottom through the middle of the drawing
        ys, xs = np.nonzero(A > 0.02)
        if len(xs):
            cx = x0 + (xs.min() + xs.max()) / 2 / (A.shape[1] - 1) * W
            zt = z0 + ys.max() / (A.shape[0] - 1) * H; zb = z0 + ys.min() / (A.shape[0] - 1) * H
        else:
            cx, zt, zb = x0 + W / 2, z0 + H, z0
        C = [Vector((cx, zt)), Vector((cx, zb))]
        rows = _resample(C, ny, 0.0, 0.0)
    else:
        rows = _resample(C, ny, 0.06, 0.10 if kind == "arm" else 0.0)
    tang = []
    for i in range(len(rows)):
        a, b = rows[max(0, i - 1)], rows[min(len(rows) - 1, i + 1)]
        tang.append((b - a).normalized())
    norm = [Vector((-t.y, t.x)) for t in tang]
    step = (rows[-1] - rows[0]).length / max(1, ny)
    reach = max(W, H)
    ext = _extents(A, frame, rows, tang, norm, step, reach)
    # smooth the widths a touch (no zigzag outline)
    ext = [(min(ext[max(0, i - 1)][0], e[0], ext[min(len(ext) - 1, i + 1)][0]),
            max(ext[max(0, i - 1)][1], e[1], ext[min(len(ext) - 1, i + 1)][1])) for i, e in enumerate(ext)]
    verts, faces, uvs = [], [], []
    uv_of = lambda x, z: ((x - x0) / W, (z - z0) / H)
    if mode == "tube":
        nr = max(8, nx * 2)
        for i, (c, n) in enumerate(zip(rows, norm)):
            l, r = ext[i]
            mid = c + n * ((l + r) / 2); a = (r - l) / 2; b = a * depth
            for k in range(nr):
                ph = 2 * math.pi * k / nr
                p = mid + n * (a * math.cos(ph))
                # the front of the tube stays where the drawing was (layering kept), it rounds off backward
                verts.append((p.x, ydep + b - b * math.sin(ph), p.y))
        for i in range(len(rows) - 1):
            for k in range(nr):
                a0, a1 = i * nr + k, i * nr + (k + 1) % nr
                faces.append((a0, a1, a1 + nr, a0 + nr))
    else:
        for i, (c, n) in enumerate(zip(rows, norm)):
            l, r = ext[i]
            for j in range(nx + 1):
                p = c + n * (l + (r - l) * j / nx)
                verts.append((p.x, ydep, p.y))
        for i in range(len(rows) - 1):
            for j in range(nx):
                a0 = i * (nx + 1) + j
                faces.append((a0, a0 + 1, a0 + nx + 2, a0 + nx + 1))
    mats = [0] * len(faces)
    if mode == "box":
        # front faces toward the camera first (the back and walls are built facing out from there)
        tmp = bpy.data.meshes.new("_tq_tmp"); tmp.from_pydata(verts, [], faces); tmp.update()
        if sum(p.normal.y for p in tmp.polygons) > 0:
            faces = [tuple(reversed(f)) for f in faces]
        bpy.data.meshes.remove(tmp)
        wavg = sum(r - l for l, r in ext) / max(1, len(ext))
        th = max(0.002, depth * wavg * 0.5)
        nv = len(verts)
        # the back: the same grid behind, facing away (plain colour, cut to the drawing like the front)
        verts += [(x, y + th, z) for x, y, z in verts[:nv]]
        faces += [tuple(reversed([i + nv for i in f])) for f in faces[:len(faces)]]
        mats += [1] * (len(faces) - len(mats))
        # the sides: walls along the drawing's own outline (not the grid's edge), so the slab has its exact shape
        for ring in _outline_rings(A, frame, step):
            n0 = len(verts)
            k = len(ring)
            verts += [(x, ydep, z) for x, z in ring] + [(x, ydep + th, z) for x, z in ring]
            for i in range(k):
                j = (i + 1) % k
                faces.append((n0 + i, n0 + j, n0 + k + j, n0 + k + i))
                mats.append(2)
    me = bpy.data.meshes.new(ob.data.name + "_quads")
    me.from_pydata(verts, [], faces)
    # front faces toward the camera (-Y)
    me.update()
    flip = sum(p.normal.y for p in me.polygons) > 0 if mode == "2d" else False
    if flip:
        me.flip_normals()
    if mode == "box":
        me.polygons.foreach_set("material_index", mats)
        # walls face outward
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        walls = [f for f in bm.faces if f.material_index == 2]
        bmesh.ops.recalc_face_normals(bm, faces=walls)
        bm.to_mesh(me); bm.free()
    uvl = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uvl.data[li].uv = uv_of(v.x, v.z)
    old = ob.data
    ob.data = me
    me.materials.append(_picture_material(img))
    me.materials.append(_side_material(img))
    me.materials.append(_side_material(img, cut=False))
    from . import toonlight             # lit like a cartoon by the scene's lights (off until Toon is turned up)
    toonlight._skip_prop(ob)
    toonlight.apply_part(rig, ob, img=img)
    if mode == "tube":
        for poly in me.polygons:          # the back half: plain colour (not the drawing mirrored)
            poly.material_index = 1 if poly.normal.y > 0.05 else 0
    if old.users == 0:
        bpy.data.meshes.remove(old)
    for m in [m for m in ob.modifiers if m.name == "Tooner depth"]:
        ob.modifiers.remove(m)
    ob["tooner_quad"] = 1; ob["tq_nx"] = nx; ob["tq_ny"] = ny; ob["tq_mode"] = mode; ob["tq_depth"] = depth
    ob["tq_frame"] = list(frame)
    ob.id_properties_ui("tq_nx").update(min=1, max=64, description="Columns across the part (X)")
    ob.id_properties_ui("tq_ny").update(min=1, max=128, description="Rows along the part (Y)")
    return me


def _outline_rings(A, frame, step):
    """the drawing's outlines (from its picture) as closed rings of world (x, z) points, about one per row step"""
    from .packs import contours, resample, _area
    x0, z0, W, H = frame
    hh, ww = A.shape
    rings = []
    for c in contours(A, 0.5):
        if abs(_area(c)) < 0.0015 * ww * hh:
            continue
        per = sum(((c[i] - c[i - 1]) ** 2).sum() ** 0.5 for i in range(len(c)))
        per_m = per / max(ww, hh) * max(W, H)
        n = int(max(12, min(240, per_m / max(step * 0.5, 1e-4))))
        r = resample(c, n)
        rings.append([(x0 + float(px) / (ww - 1) * W, z0 + float(py) / (hh - 1) * H) for px, py in r])
    return rings


def _picture_material(img):
    name = "TQM_" + img.name
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.interpolation = "Linear"; tex.extension = "CLIP"
    em = nt.nodes.new("ShaderNodeEmission")
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    cut = nt.nodes.new("ShaderNodeMath"); cut.operation = "GREATER_THAN"; cut.inputs[1].default_value = 0.5
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    L = nt.links
    L.new(tex.outputs["Color"], em.inputs["Color"])
    L.new(tex.outputs["Alpha"], cut.inputs[0])
    L.new(cut.outputs[0], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], out.inputs["Surface"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "DITHERED"
    m.use_backface_culling = False
    m.diffuse_color = (1, 1, 1, 1)
    return m


def _side_material(img, cut=True):
    """a plain colour for a part's back and sides: the drawing's main colour"""
    name = ("TQS_" if cut else "TQR_") + img.name
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    on = px[px[:, 3] > 0.5]
    col = np.median(on[:, :3], axis=0) if len(on) else np.array([0.5, 0.5, 0.5])
    col = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)    # picture (sRGB) -> linear
    col = col * 0.7                        # a touch darker: reads as the side
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    # plain colour, cut to the drawing's outline like the front (same picture's alpha)
    cut_ = cut
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.extension = "CLIP"
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (*col, 1)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    cut = nt.nodes.new("ShaderNodeMath"); cut.operation = "GREATER_THAN"; cut.inputs[1].default_value = 0.5
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    L = nt.links
    if not cut_:
        L.new(em.outputs[0], out.inputs["Surface"])
        m.diffuse_color = (*col, 1)
        return m
    L.new(tex.outputs["Alpha"], cut.inputs[0]); L.new(cut.outputs[0], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs["Surface"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "DITHERED"
    m.diffuse_color = (*col, 1)
    return m


def quadify(rig, parts=None, mode="2d", depth=0.5, res=1024, keep_settings=True):
    """every mesh part of a character (or the given ones) as a quad grid; re-binds after"""
    obs = parts or [o for o in rig.children if o.type == "MESH" and o.get("tooner_part")]
    rest = rig.data.pose_position
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    mods = {}
    for o in obs:
        mods[o.name] = [(m.name, m.show_render) for m in o.modifiers]
        for m in o.modifiers:
            m.show_render = False if m.type == "ARMATURE" else m.show_render
    try:
        for o in obs:
            md = o.get("tq_mode", mode) if keep_settings else mode
            dp = o.get("tq_depth", depth) if keep_settings else depth
            pic = None
            if o.get("tooner_quad") and o.data.materials and o.data.materials[0].name.startswith("TQM_"):
                img = bpy.data.images.get("TQ_" + o.name)
                if img and "tq_frame" in o:
                    pic = (img, tuple(o["tq_frame"]))
            build_grid(rig, o, mode=md, depth=dp, res=res, picture=pic)
    finally:
        for o in obs:
            for n, sr in mods.get(o.name, []):
                if n in o.modifiers:
                    o.modifiers[n].show_render = sr
        rig.data.pose_position = rest
    return obs


def rebuild(rig, obs, nx=None, ny=None, mode=None, depth=None):
    """remake parts with new rows / columns / look, then bind them again"""
    for o in obs:
        if nx: o["tq_nx"] = int(nx)
        if ny: o["tq_ny"] = int(ny)
        if mode: o["tq_mode"] = mode
        if depth is not None: o["tq_depth"] = float(depth)
    quadify(rig, obs)
    R.setup_finish(rig)

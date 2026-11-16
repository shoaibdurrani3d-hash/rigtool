# Tooner: a liquid / mood fill clipped to a picture, an animation, a video or an SVG sprite instead of the head.
#
# The picture's shape (its see-through parts, or its background colour keyed out) becomes the fill's mask, frame by
# frame — e.g. a fire video: the anger fill rises inside the flames while the flames move. The picture itself can be
# shown too (behind or in front of the head), playing in step with the mask. Sources:
#   - one image (PNG / JPG / WEBP …) or an SVG               -> a still shape
#   - a sprite sheet (rows x columns of frames, image or SVG) -> an animation
#   - an image sequence (pick the first numbered file)        -> an animation
#   - a video (MP4 / MOV / WEBM / GIF …)                       -> an animation (up to `max_frames` frames)
# The frames loop for as long as the fill lasts. Size and position: mask_scale, mask_x, mask_y (head sizes).
import glob
import os
import re

import bpy
import numpy as np

VIDEO = (".mp4", ".mov", ".avi", ".mkv", ".webm", ".gif", ".m4v", ".mpg", ".mpeg", ".ogv")


def _cache_dir(name):
    from .poses import user_library
    d = os.path.join(user_library(), "mask_cache", bpy.path.clean_name(name))
    os.makedirs(d, exist_ok=True)
    for f in glob.glob(os.path.join(d, "f_*.png")):
        os.remove(f)
    return d


def _load_rgba(path):
    """-> H x W x 4 float (top row first). SVGs are drawn with see-through background."""
    if path.lower().endswith(".svg"):
        from .packs import raster_svg
        rgb = raster_svg(path, 1024)
        bg = np.array([1.0, 1.0, 1.0], np.float32)
        a = np.clip(np.abs(rgb - bg).max(-1) * 6, 0, 1)
        return np.dstack([rgb, a]).astype(np.float32)
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
    finally:
        bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1].copy()


def _save_png(rgba, path):
    h, w = rgba.shape[:2]
    img = bpy.data.images.new("_tmp_mask", w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).astype(np.float32).ravel())
    img.filepath_raw = path; img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _key(rgba, key="auto"):
    """the shape's coverage 0..1: real transparency when there is some, else the background colour keyed out"""
    a = rgba[..., 3]
    if key == "alpha" or (key == "auto" and (a < 0.5).mean() > 0.02):
        return a
    rgb = rgba[..., :3]
    if key == "black":
        bg = np.zeros(3, np.float32)
    elif key == "white":
        bg = np.ones(3, np.float32)
    else:
        corners = np.array([rgb[0, 0], rgb[0, -1], rgb[-1, 0], rgb[-1, -1]])
        bg = np.median(corners, axis=0)
    d = np.abs(rgb - bg).max(-1)
    return np.clip((d - 0.08) / 0.2, 0, 1)


def _video_frames(path, out_dir, max_frames=96, size=384):
    """render a video's frames to PNG files with Blender's own video reader (temporary scene)"""
    keep = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    sc = bpy.data.scenes.new("_tooner_video")
    try:
        se = sc.sequence_editor_create()
        st = se.strips.new_movie("v", path, 1, 1)
        n = int(st.frame_final_duration)
        w, h = st.elements[0].orig_width if st.elements else 0, st.elements[0].orig_height if st.elements else 0
        if not w or not h:
            w, h = 512, 512
        k = size / max(w, h)
        sc.render.resolution_x, sc.render.resolution_y = max(8, int(w * k)), max(8, int(h * k))
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
        sc.render.film_transparent = True
        step = max(1, int(np.ceil(n / max_frames)))
        frames = list(range(1, n + 1, step))
        sc.frame_start, sc.frame_end = 1, n
        files = []
        for i, f in enumerate(frames):
            sc.frame_set(f)
            p = os.path.join(out_dir, "src_%04d.png" % i)
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True, scene=sc.name)
            files.append(p)
        fps = st.fps / step if hasattr(st, "fps") and st.fps else 24.0 / step
        return files, fps
    finally:
        bpy.data.scenes.remove(sc)
        if bpy.context.window:
            bpy.context.window.scene = keep


def media_frames(path, rows=0, cols=0, key="auto", max_frames=96):
    """-> (list of H x W x 4 frames with alpha = the shape, frames per second of the source)"""
    ext = os.path.splitext(path)[1].lower()
    fps = 12.0
    if ext in VIDEO:
        tmp = _cache_dir("_video_src")
        files, fps = _video_frames(path, tmp, max_frames)
        frames = [_load_rgba(f) for f in files]
    elif rows * cols > 1:
        sheet = _load_rgba(path)
        H, W = sheet.shape[:2]
        ch, cw = H // rows, W // cols
        frames = [sheet[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] for r in range(rows) for c in range(cols)]
    else:
        m = re.match(r"^(.*?)(\d+)(\.[^.]+)$", os.path.basename(path))
        seq = []
        if m:
            seq = sorted(glob.glob(os.path.join(os.path.dirname(path), m.group(1) + "*" + m.group(3))))
            seq = [s for s in seq if re.match(re.escape(m.group(1)) + r"\d+" + re.escape(m.group(3)) + "$", os.path.basename(s))]
        if len(seq) > 1:
            seq = seq[:max_frames]
            frames = [_load_rgba(s) for s in seq]
        else:
            frames = [_load_rgba(path)]
    out = []
    for fr in frames:
        a = _key(fr, key)
        out.append(np.dstack([fr[..., :3], a]).astype(np.float32))
    # empty frames (fully cut out) are dropped
    out = [f for f in out if (f[..., 3] > 0.5).mean() > 0.001] or out
    return out, fps


def _outlines(alpha, min_area=0.002, npts=96):
    from .packs import contours, resample, _area
    H, W = alpha.shape
    cs = contours(alpha, 0.5)
    keep = []
    for c in cs:
        if abs(_area(c)) >= min_area * W * H:
            keep.append(resample(c, npts))
    return keep


def set_mask(fill, path, rows=0, cols=0, key="auto", show=True, front=False, fit=2.4, max_frames=96, name=None):
    """clip a fill to a picture / animation / video / sprite sheet (looping), optionally showing the picture too"""
    from . import moodfill as MF
    frames, fps = media_frames(path, rows, cols, key, max_frames)
    if not frames:
        raise ValueError("nothing to use in " + path)
    gp = fill.data
    face = fill.parent
    cx, cz = fill.get("head_center", (0.0, 0.0))
    R = float(fill.get("head_radius", 0.15))
    H, W = frames[0].shape[:2]
    S = fit * R / max(H, W)                          # pixels -> metres: the picture fills `fit` head radii
    Lm = gp.layers.get("mask")
    for fr in list(Lm.frames):
        Lm.frames.remove(fr.frame_number)
    m_mask = next((i for i, m in enumerate(gp.materials) if m.get("role") == "mask"), 0)
    sc = bpy.context.scene
    step = max(1, int(round((sc.render.fps / sc.render.fps_base) / max(1e-3, fps))))
    for i, fr in enumerate(frames):
        outs = _outlines(fr[..., 3])
        dr = Lm.frames.new(1 + i * step).drawing
        if not outs:
            continue
        dr.add_strokes([len(o) for o in outs])
        for st, o in zip(dr.strokes, outs):
            st.cyclic = True; st.material_index = m_mask; st.fill_id = 1
            for p, (x, y) in zip(st.points, o):
                p.position = (cx + (x - W / 2) * S, 0.0, cz - (y - H / 2) * S)
                p.radius = 0.0001
    n_frames = len(frames) * step
    # loop the frames for as long as the fill lasts (time offset modifier on the mask layer only)
    Lm.pass_index = 5
    tm = fill.modifiers.get("Mask loop") or fill.modifiers.new("Mask loop", "GREASE_PENCIL_TIME")
    tm.use_layer_pass_filter = True; tm.layer_pass_filter = 5
    tm.mode = "NORMAL"; tm.use_custom_frame_range = True
    tm.frame_start, tm.frame_end = 1, max(1, n_frames)
    tm.use_keep_loop = True
    # size / position controls (keyable): the mask layer's own transform
    for k, dv in (("mask_scale", 1.0), ("mask_x", 0.0), ("mask_y", 0.0)):
        if k not in fill:
            fill[k] = dv
        fill.id_properties_ui(k).update(min=-10 if k != "mask_scale" else 0.05, max=10, soft_min=-3 if k != "mask_scale" else 0.1, soft_max=3,
                                        description={"mask_scale": "Size of the mask picture", "mask_x": "Move it sideways (head sizes)",
                                                     "mask_y": "Move it up / down (head sizes)"}[k])
    _layer_drivers(fill, gp, "mask", cx, cz, R)
    fill["mask_source"] = path
    fill["mask_frames"] = len(frames)
    fill["mask_step"] = step
    MF.set_clip(fill, True)
    # the picture itself, playing in step with its shape
    old = bpy.data.objects.get(fill.name + "_picture")
    if old:
        bpy.data.objects.remove(old)
    pic = None
    if show:
        pic = _picture_plane(fill, frames, W, H, S, cx, cz, step, front, name or os.path.splitext(os.path.basename(path))[0])
    return pic


def _layer_drivers(fill, gp, layer, cx, cz, R):
    # scale about the head centre: translation = c * (1 - s) + offset
    for i, (c, off) in ((0, (cx, "mask_x")), (2, (cz, "mask_y"))):
        path = 'layers["%s"].translation' % layer
        fc = gp.driver_add(path, i)
        d = fc.driver; d.type = "SCRIPTED"
        for v in list(d.variables):
            d.variables.remove(v)
        for vn, prop in (("s", "mask_scale"), ("o", off)):
            v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = fill; v.targets[0].data_path = '["%s"]' % prop
        d.expression = "%.6f * (1 - s) + o * %.6f" % (c, R * 2)
    for i in (0, 2):
        fc = gp.driver_add('layers["%s"].scale' % layer, i)
        d = fc.driver; d.type = "SCRIPTED"
        for v in list(d.variables):
            d.variables.remove(v)
        v = d.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = fill; v.targets[0].data_path = '["mask_scale"]'
        d.expression = "s"


def _picture_plane(fill, frames, W, H, S, cx, cz, step, front, name):
    """a plane showing the source (an image sequence written from the frames), parented to the fill"""
    d = _cache_dir(name)
    k = 0
    for fr in frames:                       # each picture held `step` frames: in step with the mask
        for _r in range(step):
            k += 1
            _save_png(fr, os.path.join(d, "f_%04d.png" % k))
    total = k
    me = bpy.data.meshes.new(fill.name + "_picture")
    w2, h2 = W * S / 2, H * S / 2
    me.from_pydata([(-w2, 0, -h2), (w2, 0, -h2), (w2, 0, h2), (-w2, 0, h2)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for li, (u, v) in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[li].uv = (u, v)
    ob = bpy.data.objects.new(fill.name + "_picture", me)
    (fill.users_collection[0] if fill.users_collection else bpy.context.scene.collection).objects.link(ob)
    ob.parent = fill.parent
    ob.location = (cx, (-0.004 if front else 0.02), cz)
    img = bpy.data.images.load(os.path.join(d, "f_0001.png"), check_existing=False)
    img.name = fill.name + "_picture"
    if total > 1:
        img.source = "SEQUENCE"
    m = bpy.data.materials.new(fill.name + "_picture")
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img
    if total > 1:
        iu = tex.image_user
        iu.frame_duration = total; iu.frame_start = 1; iu.use_cyclic = True; iu.use_auto_refresh = True
    em = nt.nodes.new("ShaderNodeEmission"); tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader"); out = nt.nodes.new("ShaderNodeOutputMaterial")
    L = nt.links
    L.new(tex.outputs["Color"], em.inputs["Color"]); L.new(tex.outputs["Alpha"], mix.inputs[0])
    L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs["Surface"])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "BLENDED"
    me.materials.append(m)
    # follows the mask's size / position controls
    for i, prop in ((0, "mask_x"), (2, "mask_y")):
        fc = ob.driver_add("location", i)
        dd = fc.driver; dd.type = "SCRIPTED"
        v = dd.variables.new(); v.name = "o"; v.type = "SINGLE_PROP"; v.targets[0].id = fill; v.targets[0].data_path = '["%s"]' % prop
        dd.expression = "%.6f + o * %.6f" % ((cx if i == 0 else cz), float(fill.get("head_radius", 0.15)) * 2)
    for i in (0, 1, 2):
        fc = ob.driver_add("scale", i)
        dd = fc.driver; dd.type = "SCRIPTED"
        v = dd.variables.new(); v.name = "s"; v.type = "SINGLE_PROP"; v.targets[0].id = fill; v.targets[0].data_path = '["mask_scale"]'
        dd.expression = "s"
    ob["tooner_mask_picture"] = 1
    fill["mask_picture"] = ob.name
    return ob

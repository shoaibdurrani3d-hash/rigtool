# Tooner 2 scene import for Blender (round 10a).
# Install: Edit > Preferences > Add-ons > Install... > pick this file > enable "Tooner 2 scene import".
# Use: File > Import > Tooner 2 scene (.glb) - a file saved by Tooner 2: Export > Export for Blender.
# What it does after Blender's own glTF import: the Tooner camera becomes the scene camera with the frame's resolution, the cards cast
# shadows through their transparency (EEVEE + Cycles), the ground becomes a shadow catcher, lamps get soft shadows by their size,
# colour management AgX (or Filmic on older Blender).
bl_info = {
    "name": "Tooner 2 scene import",
    "author": "Tooner 2",
    "version": (0, 4, 0),
    "blender": (3, 6, 0),
    "location": "File > Import > Tooner 2 scene (.glb)",
    "description": "Import a Tooner 2 scene (cards, camera, lights) ready to light and render",
    "category": "Import-Export",
}

import bpy
from bpy.props import StringProperty
from bpy_extras.io_utils import ImportHelper


def _setup_material(m):
    if m is None:
        return
    for attr, val in (("blend_method", "HASHED"), ("shadow_method", "HASHED"), ("surface_render_method", "DITHERED")):
        if hasattr(m, attr):
            try:
                setattr(m, attr, val)
            except Exception:
                pass
    if hasattr(m, "use_transparent_shadow"):
        m.use_transparent_shadow = True
    if hasattr(m, "show_transparent_back"):
        m.show_transparent_back = False


def _key_alpha(o, vals, step):
    """Fades (twinkle, embers, blink) - the card's alpha times a keyed factor."""
    m = o.active_material
    if m is None or not m.use_nodes:
        return
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None or "Alpha" not in bsdf.inputs:
        return
    sock = bsdf.inputs["Alpha"]
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation, mul.name, mul.label = "MULTIPLY", "Tooner fade", "Tooner fade"
    if sock.is_linked:
        nt.links.new(sock.links[0].from_socket, mul.inputs[0])
    else:
        mul.inputs[0].default_value = sock.default_value
    nt.links.new(mul.outputs[0], sock)
    for k, v in enumerate(vals):
        mul.inputs[1].default_value = float(v)
        mul.inputs[1].keyframe_insert("default_value", frame=k * step)


def _key_light(o, an, step):
    """Light strength (x its value in the file) and colour over time."""
    base = o.data.energy
    I, C = list(an.get("i", [])), list(an.get("c", []))
    for k, v in enumerate(I):
        o.data.energy = base * float(v)
        o.data.keyframe_insert("energy", frame=k * step)
        if len(C) >= k * 3 + 3:
            o.data.color = (float(C[k * 3]), float(C[k * 3 + 1]), float(C[k * 3 + 2]))
            o.data.keyframe_insert("color", frame=k * step)


def _grade_tree(sc):
    """The scene's compositor tree (Blender 5: a compositing node group; older: scene.node_tree)."""
    if hasattr(sc, "compositing_node_group"):
        tree = sc.compositing_node_group
        if tree is None:
            tree = bpy.data.node_groups.new("Tooner grade", "CompositorNodeTree")
            tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
            rl, out = tree.nodes.new("CompositorNodeRLayers"), tree.nodes.new("NodeGroupOutput")
            tree.links.new(rl.outputs["Image"], out.inputs[0])
            sc.compositing_node_group = tree
        return tree
    sc.use_nodes = True
    return sc.node_tree


def _key_grade(sc, gr, step):
    """Sun & time over the timeline: the sky (world colour), exposure, saturation and tint."""
    sky, exp = list(gr.get("sky", [])), list(gr.get("exp", []))
    sat, tint, ta = list(gr.get("sat", [])), list(gr.get("tint", [])), list(gr.get("tintAmt", []))
    w = sc.world or bpy.data.worlds.new("Tooner sky")
    sc.world = w
    w.use_nodes = True
    bg = next((n for n in w.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg is not None:
        for k in range(len(sky) // 3):
            bg.inputs[0].default_value = (float(sky[k * 3]), float(sky[k * 3 + 1]), float(sky[k * 3 + 2]), 1.0)
            bg.inputs[0].keyframe_insert("default_value", frame=k * step)
    vs, e0 = sc.view_settings, sc.view_settings.exposure
    for k, v in enumerate(exp):
        vs.exposure = e0 + float(v)
        vs.keyframe_insert("exposure", frame=k * step)
    try:
        tree = _grade_tree(sc)
        out = next(n for n in tree.nodes if n.type in ("COMPOSITE", "GROUP_OUTPUT"))
        src = out.inputs[0].links[0].from_socket
        hs = tree.nodes.new("CompositorNodeHueSat")
        mix = tree.nodes.new("CompositorNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        tree.links.new(src, hs.inputs["Image"])
        tree.links.new(hs.outputs["Image"], mix.inputs[1])
        tree.links.new(mix.outputs[0], out.inputs[0])
        for k in range(len(sat)):
            hs.inputs["Saturation"].default_value = 1.0 + float(sat[k])
            hs.inputs["Saturation"].keyframe_insert("default_value", frame=k * step)
            if k < len(ta) and len(tint) >= k * 3 + 3:
                mix.inputs[0].default_value = float(ta[k])
                mix.inputs[0].keyframe_insert("default_value", frame=k * step)
                mix.inputs[2].default_value = (float(tint[k * 3]), float(tint[k * 3 + 1]), float(tint[k * 3 + 2]), 1.0)
                mix.inputs[2].keyframe_insert("default_value", frame=k * step)
    except Exception as e:      # the compositor differs between Blender versions: the sky + exposure are still keyed
        print("Tooner 2: colour grade not keyed (%s)" % e)


def _fcurves(idb):
    """The F-curves of a data-block's action (Blender 4.4+ layered actions or the older action.fcurves)."""
    ad = getattr(idb, "animation_data", None)
    act = ad.action if ad else None
    if act is None:
        return []
    if hasattr(act, "layers") and len(act.layers):
        out = []
        for lay in act.layers:
            for st in lay.strips:
                for cb in getattr(st, "channelbags", []):
                    out.extend(cb.fcurves)
        if out:
            return out
    return list(getattr(act, "fcurves", []))


def _key_flip(o, fl, step):
    """A flipbook (outline-changing deformers): the picture holds the frames in cells; step through them."""
    m = o.active_material
    if m is None or not m.use_nodes:
        return
    nt = m.node_tree
    tex = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
    if tex is None:
        return
    vin = tex.inputs["Vector"]
    mp = vin.links[0].from_node if vin.is_linked and vin.links[0].from_node.type == "MAPPING" else None
    if mp is None:
        mp = nt.nodes.new("ShaderNodeMapping")
        src = vin.links[0].from_socket if vin.is_linked else nt.nodes.new("ShaderNodeTexCoord").outputs["UV"]
        nt.links.new(src, mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], vin)
    cols, rows = int(fl["cols"]), int(fl["rows"])
    sx, sy = 1.0 / cols, 1.0 / rows
    mp.vector_type = "POINT"
    mp.inputs["Rotation"].default_value = (0.0, 0.0, 0.0)
    mp.inputs["Scale"].default_value = (sx, sy, 1.0)
    for k, cell in enumerate(list(fl["at"])):
        c, r = int(cell) % cols, int(cell) // cols
        mp.inputs["Location"].default_value = (c * sx, 1.0 - sy - r * sy, 0.0)      # glTF v runs down, Blender's up
        mp.inputs["Location"].keyframe_insert("default_value", frame=k * step)
    for fc in _fcurves(nt):
        if "Location" in fc.data_path or "inputs[1]" in fc.data_path:
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"


class IMPORT_OT_tooner2(bpy.types.Operator, ImportHelper):
    """Import a Tooner 2 scene (.glb)"""
    bl_idname = "import_scene.tooner2"
    bl_label = "Import Tooner 2 scene"
    bl_options = {"REGISTER", "UNDO"}
    filename_ext = ".glb"
    filter_glob: StringProperty(default="*.glb;*.gltf", options={"HIDDEN"})

    def execute(self, context):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=self.filepath)
        new = [o for o in bpy.data.objects if o not in before]
        sc = context.scene
        cams = [o for o in new if o.type == "CAMERA"]
        step = int(cams[0].get("animStep", 1)) if cams else 1
        for o in new:
            if o.type == "CAMERA":
                sc.camera = o
                w, h = o.get("toonerW"), o.get("toonerH")
                if w and h:
                    sc.render.resolution_x, sc.render.resolution_y = int(w), int(h)
                fps, frames = o.get("fps"), o.get("frames")
                if fps and frames:      # the Tooner timeline: frame rate + range (the animation is in the file)
                    sc.render.fps = int(round(float(fps)))
                    sc.frame_start, sc.frame_end = 0, int(frames)
                mb = o.get("mbShutter")
                if mb:      # motion blur (Tooner's motion blur layers): Blender's own; other objects off (Cycles)
                    sc.render.use_motion_blur = True
                    sc.render.motion_blur_shutter = max(0.01, min(2.0, float(mb) / 360.0))
                    for q in new:
                        if q.type == "MESH" and not q.get("toonerMB") and hasattr(q, "cycles"):
                            try:
                                q.cycles.use_motion_blur = False
                            except Exception:
                                pass
                gr = o.get("toonerGrade")
                if gr:
                    _key_grade(sc, gr, step)
                lens = o.get("lensMm")
                if lens:
                    o.data.sensor_fit = "HORIZONTAL"
                    o.data.sensor_width = 36.0
                    o.data.lens = float(lens)
            elif o.type == "MESH":
                for slot in o.material_slots:
                    _setup_material(slot.material)
                flip = o.get("toonerFlip")
                if flip:
                    _key_flip(o, flip, step)
                fade = o.get("toonerAlpha")
                if fade:
                    _key_alpha(o, list(fade), step)
                if o.get("toonerGround") or o.name.startswith("Tooner ground"):
                    o.is_shadow_catcher = True
                    if hasattr(o, "visible_shadow"):
                        o.visible_shadow = False
            elif o.type == "LIGHT":
                soft = o.get("toonerSoft")
                if soft is not None and hasattr(o.data, "shadow_soft_size"):
                    o.data.shadow_soft_size = 0.05 + float(soft) * 1.5
                an = o.get("toonerAnim")
                if an:
                    _key_light(o, an, step)
        try:
            sc.view_settings.view_transform = "AgX"
        except Exception:
            try:
                sc.view_settings.view_transform = "Filmic"
            except Exception:
                pass
        if hasattr(sc.render, "film_transparent"):
            sc.render.film_transparent = False
        self.report({"INFO"}, "Tooner 2 scene: %d objects" % len(new))
        return {"FINISHED"}


def _menu(self, context):
    self.layout.operator(IMPORT_OT_tooner2.bl_idname, text="Tooner 2 scene (.glb)")


def register():
    bpy.utils.register_class(IMPORT_OT_tooner2)
    bpy.types.TOPBAR_MT_file_import.append(_menu)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(_menu)
    bpy.utils.unregister_class(IMPORT_OT_tooner2)


if __name__ == "__main__":
    register()

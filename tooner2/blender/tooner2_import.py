# Tooner 2 scene import for Blender (round 10a).
# Install: Edit > Preferences > Add-ons > Install... > pick this file > enable "Tooner 2 scene import".
# Use: File > Import > Tooner 2 scene (.glb) - a file saved by Tooner 2: Export > Export for Blender.
# What it does after Blender's own glTF import: the Tooner camera becomes the scene camera with the frame's resolution, the cards cast
# shadows through their transparency (EEVEE + Cycles), the ground becomes a shadow catcher, lamps get soft shadows by their size,
# colour management AgX (or Filmic on older Blender).
bl_info = {
    "name": "Tooner 2 scene import",
    "author": "Tooner 2",
    "version": (0, 1, 0),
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
                lens = o.get("lensMm")
                if lens:
                    o.data.sensor_fit = "HORIZONTAL"
                    o.data.sensor_width = 36.0
                    o.data.lens = float(lens)
            elif o.type == "MESH":
                for slot in o.material_slots:
                    _setup_material(slot.material)
                if o.get("toonerGround") or o.name.startswith("Tooner ground"):
                    o.is_shadow_catcher = True
                    if hasattr(o, "visible_shadow"):
                        o.visible_shadow = False
            elif o.type == "LIGHT":
                soft = o.get("toonerSoft")
                if soft is not None and hasattr(o.data, "shadow_soft_size"):
                    o.data.shadow_soft_size = 0.05 + float(soft) * 1.5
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

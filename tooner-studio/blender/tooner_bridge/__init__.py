# Tooner Bridge: a Blender add-on that opens a Tooner Studio export (scene.json + cards + assets).
# File > Import > Tooner scene (.json): builds the set, objects, camera, lights, the characters as cut-out cards
# with their armatures, and runs the story's physics rules in Blender's Rigid Body World.
# The 3D View sidebar (N) > Tooner tab has "Import Tooner scene" and "Render video".
bl_info = {
    "name": "Tooner Bridge",
    "author": "Tooner Studio",
    "version": (0, 13, 0),
    "blender": (4, 2, 0),
    "location": "File > Import > Tooner scene; 3D View > Sidebar > Tooner",
    "description": "Open Tooner Studio scenes: 2D characters in 3D sets, camera, lights, physics rules",
    "category": "Import-Export",
}

import os
import bpy
from bpy_extras.io_utils import ImportHelper

from . import build as TB


class TOONER_OT_import(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.import_scene"
    bl_label = "Import Tooner scene"
    bl_description = "Build a Blender scene from a Tooner Studio export folder (pick its scene.json)"
    filename_ext = ".json"
    filter_glob: bpy.props.StringProperty(default="scene.json;*.json", options={"HIDDEN"})
    height: bpy.props.IntProperty(name="Video height", default=640, min=120, max=4320, description="Render height in pixels (width follows the story's shape)")

    def execute(self, context):
        folder = os.path.dirname(self.filepath)
        msgs = []
        TB.build(folder, self.height, log=lambda m: msgs.append(m))
        context.scene["tooner_folder"] = folder
        for m in msgs:
            self.report({"INFO"}, m)
        self.report({"INFO"}, "Tooner scene built from " + folder)
        return {"FINISHED"}


class TOONER_OT_render(bpy.types.Operator):
    bl_idname = "tooner.render_video"
    bl_label = "Render video"
    bl_description = "Render the whole clip to an MP4 next to the export"

    def execute(self, context):
        folder = context.scene.get("tooner_folder") or bpy.path.abspath("//")
        out = os.path.join(folder, "render.mp4")
        TB.render(out)
        self.report({"INFO"}, "Rendered " + out)
        return {"FINISHED"}


class TOONER_PT_panel(bpy.types.Panel):
    bl_label = "Tooner"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Tooner"

    def draw(self, context):
        L = self.layout
        L.operator(TOONER_OT_import.bl_idname, icon="IMPORT")
        f = context.scene.get("tooner_folder")
        if f:
            L.label(text=os.path.basename(f))
            L.operator(TOONER_OT_render.bl_idname, icon="RENDER_ANIMATION")


def menu_import(self, context):
    self.layout.operator(TOONER_OT_import.bl_idname, text="Tooner scene (.json)")


CLASSES = (TOONER_OT_import, TOONER_OT_render, TOONER_PT_panel)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.TOPBAR_MT_file_import.append(menu_import)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(menu_import)
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

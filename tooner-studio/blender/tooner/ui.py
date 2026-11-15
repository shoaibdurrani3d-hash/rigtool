# Tooner for Blender — the sidebar (N) > Tooner tab: Character, Limbs, Poses, In-between, Animations.
import os

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty, StringProperty
from bpy_extras.io_utils import ImportHelper

from . import inbetween as IB
from . import poses as P
from . import rig as R

STYLES = [("smooth", "Smooth", "Eases in and out"), ("snappy", "Snappy", "Overshoots and settles"), ("elastic", "Elastic", "Wobbles into place"),
          ("bounce", "Bounce", "Bounces into place"), ("stepped", "Stepped", "Pops to the pose (holds, then jumps)"), ("linear", "Linear", "Even speed")]
PARTS = [("same", "Same as all", ""), ("smooth", "Smooth", ""), ("snappy", "Snappy", ""), ("elastic", "Elastic", ""), ("bounce", "Bounce", ""), ("stepped", "Stepped", "")]


def _active_rig(context):
    ob = context.active_object
    while ob and ob.type != "ARMATURE":
        ob = ob.parent
    if ob and ob.get("tooner_character") is None and ob.parent and ob.parent.type == "ARMATURE":
        ob = ob.parent
    return ob if ob and ob.type == "ARMATURE" else None


_ENUM_CACHE = {}


def _items(kind):
    def f(self, context):
        lib = P.list_items(kind)
        items = [(n, n, str(lib[n].get("tags", ""))) for n in sorted(lib)] or [("none", "(empty)", "")]
        _ENUM_CACHE[kind] = items           # Blender needs these strings kept alive
        return items
    return f


class ToonerSettings(bpy.types.PropertyGroup):
    height: FloatProperty(name="Height", default=1.3, min=0.1, max=10, unit="LENGTH", description="Character height, head to toe")
    pose: EnumProperty(name="Pose", items=_items("poses"))
    pose_filter: StringProperty(name="Search", default="")
    amount: FloatProperty(name="Blend", default=1.0, min=0, max=1, subtype="FACTOR", description="How far toward the pose (from the current one)")
    exaggerate: FloatProperty(name="Exaggerate", default=1.0, min=0.2, max=2.5, description="Push the pose further (>1) or tone it down (<1)")
    mirror: BoolProperty(name="Mirror", default=False)
    g_body: BoolProperty(name="Body", default=True); g_head: BoolProperty(name="Head", default=True); g_hat: BoolProperty(name="Hat", default=True)
    g_arms: BoolProperty(name="Arms", default=True); g_hands: BoolProperty(name="Hands", default=True)
    g_legs: BoolProperty(name="Legs", default=True); g_feet: BoolProperty(name="Feet", default=True)
    new_name: StringProperty(name="Name", default="My pose")
    new_tags: StringProperty(name="Tags", default="")
    style: EnumProperty(name="In-between", items=STYLES, default="snappy")
    beh_amount: FloatProperty(name="Strength", default=0.5, min=0, max=1, subtype="FACTOR", description="Overshoot / wobble / bounce strength")
    hold: FloatProperty(name="Hold (breaks)", default=0.0, min=0, max=0.9, subtype="FACTOR", description="How long the old pose holds before moving")
    anticipate: FloatProperty(name="Anticipation", default=0.0, min=0, max=1, subtype="FACTOR", description="Small wind-up the other way first")
    overlap: FloatProperty(name="Overlap", default=1.5, min=0, max=8, description="Frames each part trails the one it hangs from (head, arms, hands, hat)")
    p_hat: EnumProperty(name="Hat", items=PARTS, default="elastic"); p_head: EnumProperty(name="Head", items=PARTS, default="same")
    p_arms: EnumProperty(name="Arms", items=PARTS, default="same"); p_hands: EnumProperty(name="Hands", items=PARTS, default="same")
    p_legs: EnumProperty(name="Legs", items=PARTS, default="same"); p_body: EnumProperty(name="Body", items=PARTS, default="same")
    anim: EnumProperty(name="Animation", items=_items("animations"))
    speed: FloatProperty(name="Speed", default=1.0, min=0.1, max=5)
    rec_name: StringProperty(name="Preset name", default="My animation")

    def groups(self):
        g = [k for k in ("body", "head", "hat", "arms", "hands", "legs", "feet") if getattr(self, "g_" + k)]
        return None if len(g) == 7 else g

    def behavior(self):
        parts = {}
        for k in ("hat", "head", "arms", "hands", "legs", "body"):
            v = getattr(self, "p_" + k)
            if v and v != "same":
                parts[k] = {"style": v}
        return {"style": self.style, "amount": self.beh_amount, "hold": self.hold, "anticipate": self.anticipate, "overlap": self.overlap, "parts": parts}


# ---------------------------------------------------------------- operators
class TOONER_OT_import_svg(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.import_svg"; bl_label = "Character from SVG"
    bl_description = "Import a drawn character (SVG with named parts: head, torso, right_arm, left_leg, hat…) and rig it"
    filename_ext = ".svg"
    filter_glob: StringProperty(default="*.svg", options={"HIDDEN"})

    def execute(self, context):
        name = os.path.splitext(os.path.basename(self.filepath))[0].replace("_rig", "").title()
        rig = R.make_character(self.filepath, name, context.scene.tooner.height)
        for o in context.view_layer.objects:
            o.select_set(False)
        rig.select_set(True); context.view_layer.objects.active = rig
        self.report({"INFO"}, "Rigged " + name)
        return {"FINISHED"}


class TOONER_OT_apply_pose(bpy.types.Operator):
    bl_idname = "tooner.apply_pose"; bl_label = "Apply pose"; bl_options = {"REGISTER", "UNDO"}
    key: BoolProperty(default=False)

    def execute(self, context):
        rig = _active_rig(context); s = context.scene.tooner
        if not rig:
            self.report({"WARNING"}, "Select a Tooner character"); return {"CANCELLED"}
        pose = P.list_items("poses").get(s.pose)
        if not pose:
            return {"CANCELLED"}
        if self.key:
            IB.key_pose(rig, pose, context.scene.frame_current, s.behavior(), s.amount, s.groups(), s.exaggerate, s.mirror)
        else:
            P.apply(rig, pose, s.amount, s.groups(), s.exaggerate, s.mirror)
        return {"FINISHED"}


class TOONER_OT_save_pose(bpy.types.Operator):
    bl_idname = "tooner.save_pose"; bl_label = "Save current pose"
    bl_description = "Save the selected character's pose to your library (works on any character afterwards)"

    def execute(self, context):
        rig = _active_rig(context); s = context.scene.tooner
        if not rig:
            return {"CANCELLED"}
        path = P.save_item("poses", P.capture(rig, s.new_name, s.new_tags, s.groups()))
        self.report({"INFO"}, "Saved " + path)
        return {"FINISHED"}


class TOONER_OT_reset_pose(bpy.types.Operator):
    bl_idname = "tooner.reset_pose"; bl_label = "Rest pose"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        rig = _active_rig(context)
        if rig:
            P.reset(rig)
        return {"FINISHED"}


class TOONER_OT_apply_anim(bpy.types.Operator):
    bl_idname = "tooner.apply_anim"; bl_label = "Add animation here"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        rig = _active_rig(context); s = context.scene.tooner
        a = P.list_items("animations").get(s.anim)
        if not rig or not a:
            return {"CANCELLED"}
        end = IB.apply_preset(rig, a, context.scene.frame_current, s.speed, mirror=s.mirror)
        context.scene.frame_end = max(context.scene.frame_end, end + 2)
        return {"FINISHED"}


class TOONER_OT_save_anim(bpy.types.Operator):
    bl_idname = "tooner.save_anim"; bl_label = "Save keys as animation preset"
    bl_description = "Every keyed pose of the selected character between the preview range (or scene range) becomes a preset"

    def execute(self, context):
        rig = _active_rig(context); s = context.scene.tooner; sc = context.scene
        if not rig:
            return {"CANCELLED"}
        from .compat import fcurves_of
        frames = sorted({int(round(k.co[0])) for fc in fcurves_of(rig) for k in fc.keyframe_points})
        f0, f1 = (sc.frame_preview_start, sc.frame_preview_end) if sc.use_preview_range else (sc.frame_start, sc.frame_end)
        frames = [f for f in frames if f0 <= f <= f1]
        if not frames:
            self.report({"WARNING"}, "No keys in range"); return {"CANCELLED"}
        keys = []
        cur = sc.frame_current
        for f in frames:
            sc.frame_set(f)
            keys.append({"pose": P.capture(rig, "%s %d" % (s.rec_name, f)), "at": f - frames[0]})
        sc.frame_set(cur)
        path = P.save_item("animations", {"name": s.rec_name, "kind": "animation", "behavior": s.behavior(), "keys": keys})
        self.report({"INFO"}, "Saved " + path)
        return {"FINISHED"}


class TOONER_OT_open_library(bpy.types.Operator):
    bl_idname = "tooner.open_library"; bl_label = "Open my library folder"

    def execute(self, context):
        bpy.ops.wm.path_open(filepath=P.user_library())
        return {"FINISHED"}


class TOONER_OT_key_style(bpy.types.Operator):
    bl_idname = "tooner.key_style"; bl_label = "Key limb style"
    bl_description = "Key the limb style here (e.g. normal while standing, elastic for a hit)"

    def execute(self, context):
        rig = _active_rig(context)
        if rig:
            rig.keyframe_insert('["style_arms"]'); rig.keyframe_insert('["style_legs"]')
        return {"FINISHED"}


# ---------------------------------------------------------------- panels
class _Panel:
    bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner"


class TOONER_PT_character(_Panel, bpy.types.Panel):
    bl_label = "Character"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner; rig = _active_rig(context)
        row = L.row(align=True); row.prop(s, "height"); row.operator(TOONER_OT_import_svg.bl_idname, icon="IMPORT")
        if rig:
            L.label(text=rig.get("tooner_character", rig.name), icon="ARMATURE_DATA")
            col = L.column(align=True)
            col.label(text="Limb style: normal · soft · rubber · elastic")
            col.prop(rig, '["style_arms"]', text="Arms", slider=True)
            col.prop(rig, '["style_legs"]', text="Legs", slider=True)
            L.operator(TOONER_OT_key_style.bl_idname, icon="KEY_HLT")
        else:
            L.label(text="Select a character", icon="INFO")


class TOONER_PT_poses(_Panel, bpy.types.Panel):
    bl_label = "Poses"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        L.prop(s, "pose", text="")
        col = L.column(align=True)
        col.prop(s, "amount", slider=True); col.prop(s, "exaggerate", slider=True)
        L.prop(s, "mirror")
        g = L.grid_flow(columns=4, align=True)
        for k in ("body", "head", "hat", "arms", "hands", "legs", "feet"):
            g.prop(s, "g_" + k, toggle=True)
        row = L.row(align=True)
        row.operator(TOONER_OT_apply_pose.bl_idname, text="Apply").key = False
        op = row.operator(TOONER_OT_apply_pose.bl_idname, text="Key at frame %d" % context.scene.frame_current, icon="KEY_HLT"); op.key = True
        L.operator(TOONER_OT_reset_pose.bl_idname, icon="LOOP_BACK")
        box = L.box(); box.label(text="Save to my library")
        box.prop(s, "new_name"); box.prop(s, "new_tags")
        box.operator(TOONER_OT_save_pose.bl_idname, icon="FILE_TICK")


class TOONER_PT_inbetween(_Panel, bpy.types.Panel):
    bl_label = "In-between"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        L.prop(s, "style")
        col = L.column(align=True)
        col.prop(s, "beh_amount", slider=True); col.prop(s, "hold", slider=True); col.prop(s, "anticipate", slider=True); col.prop(s, "overlap")
        box = L.box(); box.label(text="Per part")
        g = box.grid_flow(columns=2, align=True)
        for k in ("hat", "head", "arms", "hands", "legs", "body"):
            g.prop(s, "p_" + k)


class TOONER_PT_anims(_Panel, bpy.types.Panel):
    bl_label = "Animations"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        L.prop(s, "anim", text=""); L.prop(s, "speed")
        L.operator(TOONER_OT_apply_anim.bl_idname, icon="ACTION")
        box = L.box(); box.label(text="Save my keys as a preset")
        box.prop(s, "rec_name"); box.operator(TOONER_OT_save_anim.bl_idname, icon="FILE_TICK")
        L.operator(TOONER_OT_open_library.bl_idname, icon="FILE_FOLDER")


CLASSES = (ToonerSettings, TOONER_OT_import_svg, TOONER_OT_apply_pose, TOONER_OT_save_pose, TOONER_OT_reset_pose, TOONER_OT_apply_anim,
           TOONER_OT_save_anim, TOONER_OT_open_library, TOONER_OT_key_style, TOONER_PT_character, TOONER_PT_poses, TOONER_PT_inbetween, TOONER_PT_anims)


def menu_import(self, context):
    self.layout.operator(TOONER_OT_import_svg.bl_idname, text="Tooner character (.svg)")


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.tooner = PointerProperty(type=ToonerSettings)
    bpy.types.TOPBAR_MT_file_import.append(menu_import)


def unregister():
    bpy.types.TOPBAR_MT_file_import.remove(menu_import)
    del bpy.types.Scene.tooner
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

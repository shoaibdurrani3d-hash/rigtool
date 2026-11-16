# Tooner: the "Tooner Light" sidebar tab (toon lighting on 2D characters).
import bpy
from bpy.props import BoolProperty, EnumProperty, StringProperty

from . import toonlight as T
from .ui import _active_rig, _autokey

_PRESETS = [(k, k, "") for k in T.PRESETS]


class TOONER_OT_toon_on(bpy.types.Operator):
    """Toon lighting on this character: real lights shade its drawn parts in cartoon bands (Eevee)"""
    bl_idname = "tooner.toon_on"; bl_label = "Light this character"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        rig = _active_rig(context)
        if rig is None:
            self.report({"WARNING"}, "Select a Tooner character"); return {"CANCELLED"}
        n = T.apply(rig)
        if float(rig.get("toon_on", 0)) == 0:
            T.apply_preset(rig, "Soft", lights=not any(o.type == "LIGHT" for o in context.scene.objects))
        self.report({"INFO"}, "%d parts lit" % n)
        return {"FINISHED"}


class TOONER_OT_toon_preset(bpy.types.Operator):
    """A lighting look: the character's toon settings and the scene's key / rim lights (keyed when Auto key is on)"""
    bl_idname = "tooner.toon_preset"; bl_label = "Light preset"; bl_options = {"REGISTER", "UNDO"}
    preset: EnumProperty(items=_PRESETS)
    lights: BoolProperty(name="Set the lights too", default=True)

    def execute(self, context):
        rig = _active_rig(context)
        if rig is None:
            self.report({"WARNING"}, "Select a Tooner character"); return {"CANCELLED"}
        T.apply_preset(rig, self.preset, lights=self.lights, frame=_autokey(context))
        return {"FINISHED"}


class TOONER_OT_toon_key(bpy.types.Operator):
    """Key every toon setting at this frame (light changes over time: a lamp switched on, sunset…)"""
    bl_idname = "tooner.toon_key"; bl_label = "Key the light"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        rig = _active_rig(context)
        if rig is None:
            return {"CANCELLED"}
        T.key(rig)
        return {"FINISHED"}


class TOONER_OT_toon_skip(bpy.types.Operator):
    """Selected parts are not lit: they keep their drawn colours (glowing eyes, fire, a lamp)"""
    bl_idname = "tooner.toon_skip"; bl_label = "No light on selected"; bl_options = {"REGISTER", "UNDO"}
    on: BoolProperty(default=True)

    def execute(self, context):
        obs = [o for o in context.selected_objects if o.type in ("MESH", "GREASEPENCIL")]
        for o in obs:
            T.set_skip(o, self.on)
        self.report({"INFO"}, "%d parts %s" % (len(obs), "unlit" if self.on else "lit"))
        return {"FINISHED"}


class TOONER_OT_toon_ground(bpy.types.Operator):
    """A plain ground that shows the characters' shadows"""
    bl_idname = "tooner.toon_ground"; bl_label = "Add a shadow ground"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        T.add_ground(context.scene)
        return {"FINISHED"}


class TOONER_PT_light(bpy.types.Panel):
    bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner Light"
    bl_label = "Toon lighting"

    def draw(self, context):
        L = self.layout
        rig = _active_rig(context)
        if rig is None:
            L.label(text="Select a Tooner character.")
            return
        if not rig.get("tooner_toon"):
            L.operator(TOONER_OT_toon_on.bl_idname, icon="LIGHT_SUN")
            L.label(text="Real lights shade the drawing in cartoon bands.")
            return
        sc = context.scene
        if sc.render.engine != "BLENDER_EEVEE":
            L.label(text="Toon lighting renders in Eevee.", icon="INFO")
        L.label(text="Looks")
        g = L.grid_flow(columns=4, align=True)
        for k in T.PRESETS:
            g.operator(TOONER_OT_toon_preset.bl_idname, text=k, depress=(rig.get("toon_preset") == k)).preset = k
        r = L.row(align=True)
        r.prop(sc.tool_settings, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        r.operator(TOONER_OT_toon_key.bl_idname, icon="KEY_HLT")
        L.prop(rig, '["toon_on"]', text="Toon", slider=True)
        b = L.box(); b.label(text="Shadow", icon="SHADING_SOLID")
        r = b.row(align=True); r.prop(rig, '["toon_band"]', text="Band"); r.prop(rig, '["toon_soft"]', text="Soft", slider=True)
        b.prop(rig, '["toon_shadow"]', text="Colour")
        b = L.box(); b.label(text="Highlight", icon="LIGHT_POINT")
        r = b.row(align=True); r.prop(rig, '["toon_highlight"]', text="Amount", slider=True); r.prop(rig, '["toon_high_band"]', text="Band")
        b = L.box(); b.label(text="Rim", icon="LIGHT_SPOT")
        r = b.row(align=True); r.prop(rig, '["toon_rim"]', text="Amount", slider=True); r.prop(rig, '["toon_rim_width"]', text="Width", slider=True)
        r = b.row(align=True); r.prop(rig, '["toon_rim_angle"]', text="Angle"); r.prop(rig, '["toon_rim_color"]', text="")
        b = L.box(); b.label(text="Ambient · face & hands", icon="WORLD")
        b.prop(rig, '["toon_ambient"]', text="Ambient")
        r = b.row(align=True); r.prop(rig, '["toon_gp"]', text="GP tint", slider=True); r.prop(rig, '["toon_gp_color"]', text="")
        b = L.box(); b.label(text="Parts", icon="MOD_MASK")
        r = b.row(align=True)
        r.operator(TOONER_OT_toon_skip.bl_idname, text="No light on selected", icon="LIGHT").on = True
        r.operator(TOONER_OT_toon_skip.bl_idname, text="Lit", icon="LIGHT_SUN").on = False
        ob = context.active_object
        if ob and "toon_skip" in ob:
            b.prop(ob, '["toon_skip"]', text="%s: no light" % ob.name, slider=True)
        r = L.row(align=True)
        r.operator(TOONER_OT_toon_ground.bl_idname, icon="MESH_PLANE")
        r.operator(TOONER_OT_toon_on.bl_idname, text="Update parts", icon="FILE_REFRESH")


CLASSES = (TOONER_OT_toon_on, TOONER_OT_toon_preset, TOONER_OT_toon_key, TOONER_OT_toon_skip, TOONER_OT_toon_ground, TOONER_PT_light)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)


def unregister():
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

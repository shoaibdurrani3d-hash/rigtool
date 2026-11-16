# Tooner: the "Tooner Light" sidebar tab (toon lighting on 2D characters).
import bpy
from bpy.props import BoolProperty, EnumProperty, StringProperty

from . import toonlight as T
from . import atmos as A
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


_MOODS = [(k, k, "") for k in A.MOODS]


class TOONER_OT_light_mood(bpy.types.Operator):
    """A whole mood: the characters' toon light, fog, glow and colour grade (keyed when Auto key is on)"""
    bl_idname = "tooner.light_mood"; bl_label = "Light mood"; bl_options = {"REGISTER", "UNDO"}
    mood: EnumProperty(items=_MOODS)

    def execute(self, context):
        A.apply_mood(context.scene, self.mood, frame=_autokey(context))
        return {"FINISHED"}


class TOONER_OT_atmos(bpy.types.Operator):
    """Fog, glow and grading for this scene (Setup), key them now (Key), or take them away (Clear)"""
    bl_idname = "tooner.atmos"; bl_label = "Atmosphere"; bl_options = {"REGISTER", "UNDO"}
    what: EnumProperty(items=[("setup", "Setup", ""), ("key", "Key", ""), ("clear", "Clear", ""),
                              ("shaft", "Light shaft", ""), ("fire", "Fire light", "")])

    def execute(self, context):
        sc = context.scene
        if self.what == "setup":
            A.setup(sc)
        elif self.what == "key":
            A.key_atmos(sc)
        elif self.what == "clear":
            A.clear(sc)
        elif self.what == "shaft":
            if not sc.get("tooner_atmos"):
                A.setup(sc)
            if float(sc["atm_fog"]) == 0:
                sc["atm_fog"] = 0.03
            A.add_shaft(sc, target=_active_rig(context))
        elif self.what == "fire":
            r = _active_rig(context)
            c = r.matrix_world.translation if r else (0, 0, 0)
            A.add_fire(sc, location=(c[0] + 0.8, c[1] - 0.6, c[2] + 0.25))
        return {"FINISHED"}


class TOONER_OT_flicker(bpy.types.Operator):
    """The active light flickers (fire, candle, broken neon); 0 stops it"""
    bl_idname = "tooner.flicker"; bl_label = "Flicker"; bl_options = {"REGISTER", "UNDO"}
    amount: bpy.props.FloatProperty(name="Amount", default=0.4, min=0.0, max=1.0)
    speed: bpy.props.FloatProperty(name="Speed (frames)", default=4.0, min=0.5, max=60.0)

    def execute(self, context):
        ob = context.active_object
        if not ob or ob.type != "LIGHT":
            self.report({"WARNING"}, "Select a light"); return {"CANCELLED"}
        A.flicker(ob, self.amount, self.speed)
        return {"FINISHED"}


class TOONER_OT_glow(bpy.types.Operator):
    """Selected parts glow (brighter than white, caught by the bloom) and are not shaded: eyes, fire, a lamp"""
    bl_idname = "tooner.glow"; bl_label = "Glow"; bl_options = {"REGISTER", "UNDO"}
    amount: bpy.props.FloatProperty(name="Glow", default=2.0, min=0.0, max=20.0)

    def execute(self, context):
        obs = [o for o in context.selected_objects if o.type == "MESH"]
        for o in obs:
            A.set_glow(o, self.amount)
        if self.amount > 0 and context.scene.get("tooner_atmos") and float(context.scene["atm_bloom"]) == 0:
            context.scene["atm_bloom"] = 0.5
        return {"FINISHED"}


class TOONER_PT_atmos(bpy.types.Panel):
    bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner Light"
    bl_label = "Atmosphere · moods"

    def draw(self, context):
        L = self.layout; sc = context.scene
        L.label(text="Moods")
        g = L.grid_flow(columns=2, align=True)
        for k in A.MOODS:
            g.operator(TOONER_OT_light_mood.bl_idname, text=k, depress=(sc.get("atm_mood") == k)).mood = k
        if not sc.get("tooner_atmos"):
            L.operator(TOONER_OT_atmos.bl_idname, text="Fog, glow & grade", icon="ADD").what = "setup"
            return
        r = L.row(align=True)
        r.prop(sc.tool_settings, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        r.operator(TOONER_OT_atmos.bl_idname, text="Key", icon="KEY_HLT").what = "key"
        r.operator(TOONER_OT_atmos.bl_idname, text="Clear", icon="X").what = "clear"
        b = L.box(); b.label(text="Fog", icon="OUTLINER_OB_VOLUME")
        r = b.row(align=True); r.prop(sc, '["atm_fog"]', text="Density"); r.prop(sc, '["atm_fog_color"]', text="")
        r = b.row(align=True); r.prop(sc, '["atm_fog_height"]', text="Height"); r.prop(sc, '["atm_fog_glow"]', text="Glow", slider=True)
        r = b.row(align=True)
        r.operator(TOONER_OT_atmos.bl_idname, text="Light shaft", icon="LIGHT_SPOT").what = "shaft"
        r.operator(TOONER_OT_atmos.bl_idname, text="Fire light", icon="LIGHT_POINT").what = "fire"
        b = L.box(); b.label(text="Glow (bloom)", icon="LIGHT_SUN")
        r = b.row(align=True); r.prop(sc, '["atm_bloom"]', text="Amount"); r.prop(sc, '["atm_bloom_threshold"]', text="Threshold")
        b.prop(sc, '["atm_bloom_size"]', text="Size", slider=True)
        b.operator(TOONER_OT_glow.bl_idname, text="Selected parts glow", icon="SHADING_RENDERED")
        ob = context.active_object
        if ob and "toon_glow" in ob:
            b.prop(ob, '["toon_glow"]', text="%s glow" % ob.name)
        if ob and ob.type == "LIGHT":
            r = b.row(align=True)
            r.operator(TOONER_OT_flicker.bl_idname, text="Flicker %s" % ob.name, icon="OUTLINER_DATA_LIGHT")
            if ob.get("flicker"):
                r.operator(TOONER_OT_flicker.bl_idname, text="Stop", icon="X").amount = 0.0
        b = L.box(); b.label(text="Grade", icon="COLOR")
        r = b.row(align=True); r.prop(sc, '["atm_exposure"]', text="Exposure"); r.prop(sc, '["atm_contrast"]', text="Contrast")
        b.prop(sc, '["atm_saturation"]', text="Saturation", slider=True)
        r = b.row(align=True); r.prop(sc, '["atm_gain"]', text="Lights"); r.prop(sc, '["atm_lift"]', text="Shadows")
        b.prop(sc, '["atm_vignette"]', text="Vignette", slider=True)


CLASSES = (TOONER_OT_toon_on, TOONER_OT_toon_preset, TOONER_OT_toon_key, TOONER_OT_toon_skip, TOONER_OT_toon_ground, TOONER_PT_light,
           TOONER_OT_light_mood, TOONER_OT_atmos, TOONER_OT_flicker, TOONER_OT_glow, TOONER_PT_atmos)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)


def unregister():
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

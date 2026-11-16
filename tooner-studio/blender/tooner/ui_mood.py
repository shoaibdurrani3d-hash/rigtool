# Tooner for Blender — sidebar (N) > Tooner > Mood: one-click moods, liquid / mood fills (any direction, shapes,
# morph, particles, colours, keyed with in-betweens) and animated emotion symbols (single and multipart).
import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, FloatVectorProperty, IntProperty, StringProperty
from bpy_extras.io_utils import ImportHelper

from . import moodfill as MF, moods as MO, symbols as SY
from .ui_face import active_face

_C = {}


def _sym_items(self, context):
    items = [(n, n.replace("_", " "), (SY.SYMBOLS[n][4] if n in SY.SYMBOLS else "Your symbol")) for n in SY.list_symbols()]
    _C["sym"] = items or [("none", "(none)", "")]
    return _C["sym"]


def _active_fill(context):
    ob = context.active_object
    if ob and ob.get("tooner_mood"):
        return ob
    f = active_face(context)
    if f:
        fills = [o for o in f.children if o.get("tooner_mood")]
        if fills:
            return fills[-1]
    return None


def _active_symbol(context):
    ob = context.active_object
    return ob if ob and ob.get("tooner_symbol") else None


class ToonerMoodSettings(bpy.types.PropertyGroup):
    mood: EnumProperty(name="Mood", items=[(k, k, "") for k in MO.MOODS])
    length: IntProperty(name="Frames", default=48, min=8, max=2000)
    keep: BoolProperty(name="Add to what's there", default=False, description="Keep the moods already on the face")
    fill_preset: EnumProperty(name="Fill", items=[(k, k, "") for k in MF.PRESETS])
    particles: StringProperty(name="Particles", default="bubble,star",
                              description="Comma list: " + ", ".join(MF.PARTICLES))
    count: IntProperty(name="Count", default=24, min=0, max=200)
    fill_to: FloatProperty(name="To", default=1.0, min=0, max=1, subtype="FACTOR")
    fill_frames: IntProperty(name="Over", default=18, min=1, max=500)
    fill_style: EnumProperty(name="In-between", items=[(k, k.title(), "") for k in ("smooth", "snappy", "elastic", "bounce", "linear", "stepped")], default="snappy")
    symbol: EnumProperty(name="Symbol", items=_sym_items)
    multipart: BoolProperty(name="Multipart", default=True, description="Animate each part with a delay (off: the whole symbol as one)")
    anim_single: EnumProperty(name="Animation", items=[("auto", "Default", "")] + [(a, a.replace("_", " "), "") for a in SY.SINGLE])
    anim_multi: EnumProperty(name="Animation", items=[("auto", "Default", "")] + [(a, a.replace("_", " "), "") for a in SY.MULTI])
    anchor: EnumProperty(name="Place", items=[("auto", "Default", "")] + [(a, a.replace("_", " "), "") for a in SY.ANCHORS])
    stagger: IntProperty(name="Delay", default=4, min=0, max=60, description="Frames between parts")
    strength: FloatProperty(name="Strength", default=1.0, min=0.1, max=3.0)
    sym_length: IntProperty(name="Frames", default=36, min=6, max=2000)
    liquid_col: FloatVectorProperty(name="Liquid", subtype="COLOR", size=4, min=0, max=1, default=(0.55, 0.25, 0.85, 1))
    liquid2_col: FloatVectorProperty(name="Deep", subtype="COLOR", size=4, min=0, max=1, default=(0.25, 0.08, 0.45, 1))
    surface_col: FloatVectorProperty(name="Line", subtype="COLOR", size=4, min=0, max=1, default=(0.85, 0.7, 1, 1))
    particle_col: FloatVectorProperty(name="Particles", subtype="COLOR", size=4, min=0, max=1, default=(0.95, 0.9, 1, 1))


class TOONER_OT_mood(bpy.types.Operator):
    bl_idname = "tooner.mood"; bl_label = "Mood"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Fill + symbols + face drawings for this mood, keyed from the current frame"
    name: StringProperty()

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_mood
        if not f:
            self.report({"WARNING"}, "Select a face or its character"); return {"CANCELLED"}
        MO.apply_mood(f, self.name or s.mood, context.scene.frame_current, s.length, keep=s.keep)
        return {"FINISHED"}


class TOONER_OT_mood_clear(bpy.types.Operator):
    bl_idname = "tooner.mood_clear"; bl_label = "Remove moods"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        f = active_face(context)
        if f:
            MO.clear_mood(f)
        return {"FINISHED"}


class TOONER_OT_fill_add(bpy.types.Operator):
    bl_idname = "tooner.fill_add"; bl_label = "Add liquid fill"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_mood
        if not f:
            self.report({"WARNING"}, "Select a face or its character"); return {"CANCELLED"}
        parts = tuple(p.strip() for p in s.particles.split(",") if p.strip() in MF.PARTICLES) or ("bubble",)
        ob = MF.add_fill(f, s.fill_preset, parts, s.count)
        MF.apply_preset(ob, s.fill_preset)
        ob["level"] = 0.5
        for o in context.view_layer.objects:
            o.select_set(False)
        ob.select_set(True); context.view_layer.objects.active = ob
        return {"FINISHED"}


class TOONER_OT_fill_key(bpy.types.Operator):
    bl_idname = "tooner.fill_key"; bl_label = "Fill / drain"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Key the level from now to 'To' over 'Over' frames with the in-between style"
    drain: BoolProperty(default=False)

    def execute(self, context):
        context.scene.tool_settings.use_keyframe_insert_auto = True
        ob = _active_fill(context); s = context.scene.tooner_mood
        if not ob:
            return {"CANCELLED"}
        MF.fill(ob, context.scene.frame_current, s.fill_frames, 0.0 if self.drain else s.fill_to, {"style": s.fill_style, "amount": 0.45})
        return {"FINISHED"}


class TOONER_OT_fill_keyall(bpy.types.Operator):
    bl_idname = "tooner.fill_keyall"; bl_label = "Key shape + colours"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Key every fill setting and its colours at this frame (key different ones later to morph between them)"

    def execute(self, context):
        context.scene.tool_settings.use_keyframe_insert_auto = True
        ob = _active_fill(context)
        if not ob:
            return {"CANCELLED"}
        f = context.scene.frame_current
        MF.key(ob, list(MF.PROPS), f)
        for m in ob.data.materials:
            for p in ("color", "fill_color", "mix_color"):
                m.grease_pencil.keyframe_insert(p, frame=f)
        return {"FINISHED"}


class TOONER_OT_fill_preset(bpy.types.Operator):
    bl_idname = "tooner.fill_preset"; bl_label = "Use preset"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        ob = _active_fill(context)
        if ob:
            MF.apply_preset(ob, context.scene.tooner_mood.fill_preset)
        return {"FINISHED"}


class TOONER_OT_fill_toggle(bpy.types.Operator):
    bl_idname = "tooner.fill_toggle"; bl_label = "Fill option"; bl_options = {"REGISTER", "UNDO"}
    what: StringProperty()

    def execute(self, context):
        ob = _active_fill(context)
        if not ob:
            return {"CANCELLED"}
        if self.what == "gradient":
            MF.set_gradient(ob, not ob.get("gradient", 1))
        elif self.what == "lit":
            MF.set_lit(ob, not ob.use_grease_pencil_lights)
        elif self.what == "clip":
            MF.set_clip(ob, not all(L.use_masks for L in ob.data.layers if L.name != "mask"))
        elif self.what == "nocustom":
            MF.rebuild(ob, custom=[])
        return {"FINISHED"}


class TOONER_OT_fill_particles(bpy.types.Operator):
    bl_idname = "tooner.fill_particles"; bl_label = "Use these particles"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Make the fill's particles again from the Particles list and Count (keeps every setting and key)"

    def execute(self, context):
        ob = _active_fill(context); s = context.scene.tooner_mood
        if not ob:
            return {"CANCELLED"}
        parts = tuple(p.strip() for p in s.particles.split(",") if p.strip() in MF.PARTICLES)
        MF.rebuild(ob, particles=parts or None, count=s.count)
        return {"FINISHED"}


class TOONER_OT_fill_particle_image(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.fill_particle_image"; bl_label = "Particle from picture"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Trace a picture (PNG, JPG, SVG...) into a particle shape and add it to the fill's particles"
    filter_glob: StringProperty(default="*.png;*.jpg;*.jpeg;*.svg;*.webp;*.bmp;*.tga", options={"HIDDEN"})

    def execute(self, context):
        ob = _active_fill(context)
        if not ob:
            return {"CANCELLED"}
        try:
            MF.shape_from_image(self.filepath)
        except Exception as e:
            self.report({"ERROR"}, str(e)); return {"CANCELLED"}
        MF.rebuild(ob, custom=list(ob.get("custom", [])) + [self.filepath])
        return {"FINISHED"}


class TOONER_OT_fill_colors(bpy.types.Operator):
    bl_idname = "tooner.fill_colors"; bl_label = "Use these colours"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        ob = _active_fill(context); s = context.scene.tooner_mood
        if not ob:
            return {"CANCELLED"}
        MF.set_colors(ob, {"liquid": tuple(s.liquid_col), "liquid2": tuple(s.liquid2_col), "surface": tuple(s.surface_col), "particle": tuple(s.particle_col)})
        return {"FINISHED"}


class TOONER_OT_fill_mask(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.fill_mask"; bl_label = "Mask from picture / video / sprite"; bl_options = {"REGISTER", "UNDO"}
    bl_description = ("The fill shows only inside this picture's shape (see-through parts, or its background keyed out), frame by "
                      "frame for videos, sprite sheets and image sequences (pick the first numbered file); the picture can show too")
    filter_glob: StringProperty(default="*.png;*.jpg;*.jpeg;*.webp;*.svg;*.gif;*.mp4;*.mov;*.webm;*.avi;*.mkv;*.tif;*.tiff;*.bmp", options={"HIDDEN"})
    rows: IntProperty(name="Sprite rows", default=0, min=0, max=64, description="A sprite sheet: its rows (0 = not a sheet)")
    cols: IntProperty(name="Sprite columns", default=0, min=0, max=64)
    key: EnumProperty(name="Shape from", items=[("auto", "Auto", "See-through parts, else the background colour"), ("alpha", "Transparency", ""),
                                                ("black", "Black background", ""), ("white", "White background", ""), ("corner", "Corner colour", "")], default="auto")
    show: BoolProperty(name="Show the picture too", default=True)
    front: BoolProperty(name="Picture in front of the head", default=False)
    fit: FloatProperty(name="Size", default=2.4, min=0.2, max=10, description="How big (head sizes)")
    max_frames: IntProperty(name="Max frames", default=96, min=1, max=600)

    def execute(self, context):
        from . import maskmedia as MM
        ob = _active_fill(context)
        if not ob:
            self.report({"WARNING"}, "Add a fill first"); return {"CANCELLED"}
        try:
            MM.set_mask(ob, bpy.path.abspath(self.filepath), self.rows, self.cols, self.key, self.show, self.front, self.fit, self.max_frames)
        except Exception as e:
            self.report({"ERROR"}, "Could not use it: %s" % e); return {"CANCELLED"}
        self.report({"INFO"}, "Mask: %d frame(s)" % ob.get("mask_frames", 1))
        return {"FINISHED"}


class TOONER_OT_symbol_add(bpy.types.Operator):
    bl_idname = "tooner.symbol_add"; bl_label = "Add symbol"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Put the symbol on the face, animated from the current frame"

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_mood
        if not f:
            self.report({"WARNING"}, "Select a face or its character"); return {"CANCELLED"}
        ob = SY.build(f, s.symbol, None if s.anchor == "auto" else s.anchor)
        meta = SY.SYMBOLS.get(s.symbol)
        a = s.anim_multi if s.multipart else s.anim_single
        if a == "auto":
            a = (meta[3] if s.multipart else meta[2]) if meta else ("stagger_pop" if s.multipart else "pop")
        SY.animate(ob, a, context.scene.frame_current, s.sym_length, s.stagger, s.strength)
        for o in context.view_layer.objects:
            o.select_set(False)
        ob.select_set(True); context.view_layer.objects.active = ob
        return {"FINISHED"}


class TOONER_OT_symbol_reanimate(bpy.types.Operator):
    bl_idname = "tooner.symbol_reanimate"; bl_label = "Re-animate"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Replace the selected symbol's animation with the one chosen above, from the current frame"

    def execute(self, context):
        ob = _active_symbol(context); s = context.scene.tooner_mood
        if not ob:
            return {"CANCELLED"}
        SY.clear(ob)
        a = s.anim_multi if s.multipart else s.anim_single
        meta = SY.SYMBOLS.get(ob["tooner_symbol"])
        if a == "auto":
            a = (meta[3] if s.multipart else meta[2]) if meta else "pop"
        SY.animate(ob, a, context.scene.frame_current, s.sym_length, s.stagger, s.strength)
        return {"FINISHED"}


class TOONER_OT_symbol_folder(bpy.types.Operator):
    bl_idname = "tooner.symbol_folder"; bl_label = "My symbols folder"
    bl_description = "Drop your own SVG symbols here (each <g id> group = one animated part)"

    def execute(self, context):
        import os
        d = SY.library_dirs()[1]
        bpy.ops.wm.path_open(filepath=d)
        return {"FINISHED"}


class TOONER_PT_mood(bpy.types.Panel):
    bl_label = "Mood"; bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner Mood"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_mood; f = active_face(context)
        if not f:
            L.label(text="Select a character or its face", icon="INFO"); return
        box = L.box(); box.label(text="One-click moods (keyed from this frame)", icon="FUND")
        g = box.grid_flow(columns=3, align=True)
        for k in MO.MOODS:
            g.operator(TOONER_OT_mood.bl_idname, text=k).name = k
        r = box.row(align=True); r.prop(s, "length"); r.prop(s, "keep")
        box.operator(TOONER_OT_mood_clear.bl_idname, icon="X")
        # liquid fill
        box = L.box(); box.label(text="Liquid / mood fill", icon="MOD_FLUIDSIM")
        r = box.row(align=True); r.prop(s, "fill_preset", text=""); r.prop(s, "count")
        box.prop(s, "particles")
        r = box.row(align=True); r.operator(TOONER_OT_fill_add.bl_idname, icon="ADD"); r.operator(TOONER_OT_fill_preset.bl_idname)
        ob = _active_fill(context)
        if ob:
            box.label(text=ob.name)
            col = box.column(align=True)
            col.prop(ob, '["level"]', text="Level", slider=True)
            r = col.row(align=True); r.prop(s, "fill_to"); r.prop(s, "fill_frames"); r.prop(s, "fill_style", text="")
            r = col.row(align=True)
            r.operator(TOONER_OT_fill_key.bl_idname, text="Fill", icon="SORT_DESC").drain = False
            r.operator(TOONER_OT_fill_key.bl_idname, text="Drain", icon="SORT_ASC").drain = True
            col = box.column(align=True); col.label(text="Where from: 0 side · 1 point · 2 edges")
            col.prop(ob, '["mode"]', text="Mode"); col.prop(ob, '["angle"]', text="Angle")
            r = col.row(align=True); r.prop(ob, '["origin_x"]', text="Origin X"); r.prop(ob, '["origin_y"]', text="Y")
            col = box.column(align=True); col.label(text="Front: 0 flat 1 wave 2 bumps 3 zigzag 4 drips 5 blobby")
            r = col.row(align=True); r.prop(ob, '["shape_a"]', text="A"); r.prop(ob, '["shape_b"]', text="B")
            col.prop(ob, '["morph"]', text="Morph A → B", slider=True)
            for k in ("amplitude", "frequency", "wobble"):
                col.prop(ob, '["%s"]' % k, text=k.title())
            col = box.column(align=True); col.label(text="Outside shape (edge)")
            for k, t in (("edge_noise", "Rough edge"), ("edge_noise_size", "Bump size"), ("edge_smooth", "Soft edge")):
                col.prop(ob, '["%s"]' % k, text=t)
            r = col.row(align=True)
            clip = all(L.use_masks for L in ob.data.layers if L.name != "mask")
            r.operator(TOONER_OT_fill_toggle.bl_idname, text="Clip to head", icon="CHECKBOX_HLT" if clip else "CHECKBOX_DEHLT", depress=clip).what = "clip"
            col = box.column(align=True); col.label(text="Mask: the head, or a picture / video / sprite")
            col.operator(TOONER_OT_fill_mask.bl_idname, icon="IMAGE_RGB_ALPHA")
            if "mask_scale" in ob:
                r = col.row(align=True); r.prop(ob, '["mask_scale"]', text="Size"); r.prop(ob, '["mask_x"]', text="X"); r.prop(ob, '["mask_y"]', text="Y")
            col = box.column(align=True); col.label(text="Particles")
            for k, t in (("p_amount", "Amount"), ("p_size", "Size"), ("p_speed", "Speed"), ("p_spin", "Spin"), ("p_sway", "Sway"), ("p_shine", "Shine")):
                col.prop(ob, '["%s"]' % k, text=t)
            r = col.row(align=True)
            r.operator(TOONER_OT_fill_particles.bl_idname, text="Use these particles", icon="FILE_REFRESH")
            r.operator(TOONER_OT_fill_particle_image.bl_idname, text="Particle from picture", icon="IMAGE_DATA")
            if ob.get("custom"):
                r = col.row(align=True); r.label(text="%d picture particle(s)" % len(ob["custom"]))
                r.operator(TOONER_OT_fill_toggle.bl_idname, text="", icon="X").what = "nocustom"
            col = box.column(align=True); col.label(text="Colours and light")
            r = col.row(align=True)
            grad = bool(ob.get("gradient", 1))
            r.operator(TOONER_OT_fill_toggle.bl_idname, text="Gradient", icon="CHECKBOX_HLT" if grad else "CHECKBOX_DEHLT", depress=grad).what = "gradient"
            r.operator(TOONER_OT_fill_toggle.bl_idname, text="Scene lights", icon="LIGHT_SUN" if ob.use_grease_pencil_lights else "LIGHT",
                       depress=ob.use_grease_pencil_lights).what = "lit"
            if grad:
                col.prop(ob, '["grad_depth"]', text="Gradient depth")
            r = col.row(align=True); r.prop(s, "liquid_col", text="Liquid"); r.prop(s, "liquid2_col", text="Deep")
            r = col.row(align=True); r.prop(s, "surface_col", text="Line"); r.prop(s, "particle_col", text="Particles")
            col.operator(TOONER_OT_fill_colors.bl_idname, text="Use these colours", icon="COLOR")
            box.operator(TOONER_OT_fill_keyall.bl_idname, icon="KEY_HLT")
        # symbols
        box = L.box(); box.label(text="Emotion symbols", icon="OUTLINER_OB_FONT")
        box.prop(s, "symbol", text="")
        r = box.row(align=True); r.prop(s, "multipart", toggle=True); r.prop(s, "anim_multi" if s.multipart else "anim_single", text="")
        r = box.row(align=True); r.prop(s, "anchor", text=""); r.prop(s, "sym_length")
        r = box.row(align=True); r.prop(s, "stagger"); r.prop(s, "strength")
        r = box.row(align=True); r.operator(TOONER_OT_symbol_add.bl_idname, icon="ADD"); r.operator(TOONER_OT_symbol_reanimate.bl_idname, icon="FILE_REFRESH")
        box.operator(TOONER_OT_symbol_folder.bl_idname, icon="FILE_FOLDER")


CLASSES = (ToonerMoodSettings, TOONER_OT_mood, TOONER_OT_mood_clear, TOONER_OT_fill_add, TOONER_OT_fill_key, TOONER_OT_fill_keyall,
           TOONER_OT_fill_preset, TOONER_OT_fill_toggle, TOONER_OT_fill_particles, TOONER_OT_fill_particle_image, TOONER_OT_fill_colors, TOONER_OT_fill_mask,
           TOONER_OT_symbol_add, TOONER_OT_symbol_reanimate, TOONER_OT_symbol_folder, TOONER_PT_mood)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.tooner_mood = bpy.props.PointerProperty(type=ToonerMoodSettings)


def unregister():
    del bpy.types.Scene.tooner_mood
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

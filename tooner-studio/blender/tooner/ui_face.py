# Tooner for Blender — sidebar (N) > Tooner > Face: add a face kit to a character, expressions (35 + yours) with
# animated morphing, the expression slider, feature sliders, lip-sync mouths, line style, saving expressions / shapes.
import bpy
from bpy_extras.io_utils import ImportHelper
from bpy.props import BoolProperty, EnumProperty, FloatProperty, PointerProperty, StringProperty

from . import facekit as F
from . import packs as K
from . import gpwave as W

_CACHE = {}
_PREVIEWS = {}
_GUARD = [False]


def _previews():
    import bpy.utils.previews
    if "pcoll" not in _PREVIEWS:
        _PREVIEWS["pcoll"] = bpy.utils.previews.new()
    return _PREVIEWS["pcoll"]


def _style_items(feature):
    def items(self, context):
        out = [("default", "Default" if feature in ("eyes", "mouth", "brows", "nose", "ears") else "None",
                "The face kit's own %s" % K.LABELS[feature].lower())]
        for n, feats in K.list_packs().items():
            if feature in feats:
                out.append((n, n, "Feature pack: " + n))
        _CACHE["style_" + feature] = out
        return out
    return items


def _pick_items(feature):
    def items(self, context):
        f = active_face(context)
        name = f.get("pack_" + feature) if f else None
        if not name:
            _CACHE["pick_" + feature] = [("0", "(no pack)", "", 0, 0)]
            return _CACHE["pick_" + feature]
        pc = _previews()
        out = []
        for i, path in enumerate(K.thumbs(name, feature)):
            key = "%s|%s|%d" % (name, feature, i)
            if key not in pc:
                pc.load(key, path, "IMAGE")
            out.append((str(i), "%s %02d" % (feature.title(), i + 1), "Switch to drawing %d" % (i + 1), pc[key].icon_id, i))
        if not out:
            out = [(str(i), "%02d" % (i + 1), "", 0, i) for i in range(int(f.get("pack_%s_n" % feature, 1)))]
        _CACHE["pick_" + feature] = out
        return out
    return items


def _do_switch(context, feature, index, frac=False):
    f = active_face(context)
    if not f or not f.get("pack_" + feature) or _GUARD[0]:
        return
    s = context.scene.tooner_face
    n = int(f.get("pack_%s_n" % feature, 1))
    if frac:
        index = round(float(index) * (n - 1))
    index = max(0, min(int(index), n - 1))
    if s.pack_key or context.scene.tool_settings.use_keyframe_insert_auto:
        K.switch(f, feature, index, context.scene.frame_current, s.pack_frames, {"style": s.pack_style, "amount": 0.4})
    else:
        K.switch(f, feature, index)
    _GUARD[0] = True
    try:
        setattr(s, feature + "_slider", index / max(1, n - 1))
        try:
            setattr(s, feature + "_pick", str(index))
        except TypeError:
            pass
    finally:
        _GUARD[0] = False
    f.update_tag()


def _upd_style(feature):
    def upd(self, context):
        f = active_face(context)
        if not f or _GUARD[0]:
            return
        v = getattr(self, feature + "_style")
        if v == "default":
            K.remove_pack(f, feature)
        else:
            K.apply_pack(f, v, feature)
        f.update_tag()
    return upd


def active_face(context):
    ob = context.active_object
    if ob and ob.get("tooner_face"):
        return ob
    if ob and ob.parent and ob.parent.get("tooner_face"):          # a control ball / frame
        p = ob.parent
        while p and not p.get("tooner_face"):
            p = p.parent
        return p
    rig = ob
    while rig and rig.type != "ARMATURE":
        rig = rig.parent
    if rig:
        for c in rig.children:
            if c.get("tooner_face"):
                return c
    return None


def _expr_items(self, context):
    f = active_face(context)
    items = [(n, n, "") for n in F.expression_names(f)]
    _CACHE["expr"] = items
    return items


def _shape_items(self, context):
    import json, os
    d = F._lib("face_shapes")
    part = context.scene.tooner_face.part
    items = []
    for fn in sorted(os.listdir(d)):
        if fn.endswith(".json"):
            try:
                e = json.load(open(os.path.join(d, fn), encoding="utf-8"))
                if e.get("part") == part:
                    items.append((fn, e.get("name", fn), ""))
            except (OSError, ValueError):
                pass
    items = items or [("none", "(no saved shapes for this part)", "")]
    _CACHE["shape"] = items
    return items


def _start_items(self, context):
    out = [(n, "Pack: " + n, "Eyes + brows and lips from the feature pack '%s' (switch any time)" % n) for n, f in K.list_packs().items() if "eyes" in f and "mouth" in f]
    out.append(("default", "Classic face kit", "The face kit's own parts with the 35 expressions"))
    _CACHE["start"] = out
    return out


class ToonerFaceSettings(bpy.types.PropertyGroup):
    start: EnumProperty(name="New face", items=_start_items, description="What a new face starts with")
    expr: EnumProperty(name="Expression", items=_expr_items)
    amount: FloatProperty(name="Amount", default=1.0, min=0, max=1, subtype="FACTOR")
    mix_a: EnumProperty(name="From", items=_expr_items)
    mix_b: EnumProperty(name="To", items=_expr_items)
    mouth: EnumProperty(name="Mouth", items=[("line", "Line", "A drawn line; opening shows the inside, teeth, tongue"), ("lips", "Lips", "Lips drawn as a shape")], default="line")
    line: EnumProperty(name="Lines", items=[(k, k.title(), "") for k in F.LINE_PRESETS], default="crisp")
    new_expr: StringProperty(name="Name", default="My expression")
    part: EnumProperty(name="Part", items=[(p, p.replace("_", " "), "") for p in F.PARTS], default="brow")
    shape_name: StringProperty(name="Shape name", default="My shape")
    shape: EnumProperty(name="Shape", items=_shape_items)
    # feature packs
    eyes_style: EnumProperty(name="Eyes", items=_style_items("eyes"), update=_upd_style("eyes"))
    eyes_pick: EnumProperty(name="Eyes", items=_pick_items("eyes"), update=lambda s, c: _do_switch(c, "eyes", s.eyes_pick))
    eyes_slider: bpy.props.FloatProperty(name="Eyes", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "eyes", s.eyes_slider, frac=True))
    mouth_style: EnumProperty(name="Lips", items=_style_items("mouth"), update=_upd_style("mouth"))
    mouth_pick: EnumProperty(name="Lips", items=_pick_items("mouth"), update=lambda s, c: _do_switch(c, "mouth", s.mouth_pick))
    mouth_slider: bpy.props.FloatProperty(name="Lips", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "mouth", s.mouth_slider, frac=True))
    brows_style: EnumProperty(name="Brows", items=_style_items("brows"), update=_upd_style("brows"))
    brows_pick: EnumProperty(name="Brows", items=_pick_items("brows"), update=lambda s, c: _do_switch(c, "brows", s.brows_pick))
    brows_slider: bpy.props.FloatProperty(name="Brows", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "brows", s.brows_slider, frac=True))
    nose_style: EnumProperty(name="Nose", items=_style_items("nose"), update=_upd_style("nose"))
    nose_pick: EnumProperty(name="Nose", items=_pick_items("nose"), update=lambda s, c: _do_switch(c, "nose", s.nose_pick))
    nose_slider: bpy.props.FloatProperty(name="Nose", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "nose", s.nose_slider, frac=True))
    ears_style: EnumProperty(name="Ears", items=_style_items("ears"), update=_upd_style("ears"))
    ears_pick: EnumProperty(name="Ears", items=_pick_items("ears"), update=lambda s, c: _do_switch(c, "ears", s.ears_pick))
    ears_slider: bpy.props.FloatProperty(name="Ears", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "ears", s.ears_slider, frac=True))
    hair_style: EnumProperty(name="Hair", items=_style_items("hair"), update=_upd_style("hair"))
    hair_pick: EnumProperty(name="Hair", items=_pick_items("hair"), update=lambda s, c: _do_switch(c, "hair", s.hair_pick))
    hair_slider: bpy.props.FloatProperty(name="Hair", min=0.0, max=1.0, default=0.0, subtype="FACTOR", description="Slide across all the pack's drawings, first to last: each change morphs from the one showing",
                                     update=lambda s, c: _do_switch(c, "hair", s.hair_slider, frac=True))
    blink_every: bpy.props.IntProperty(name="Every", default=60, min=8, max=1000, description="About how many frames between blinks")
    blink_double: FloatProperty(name="Double", default=0.25, min=0, max=1, subtype="FACTOR", description="Chance of a double blink")
    pack_key: bpy.props.BoolProperty(name="Key the change", default=True, description="Each change is keyed at the current frame as an animated morph (off: changes at once, no keys)")
    pack_frames: bpy.props.IntProperty(name="Frames", default=3, min=1, max=48, description="How many frames the morph from one drawing to the next takes")
    pack_style: EnumProperty(name="Change", items=[("snappy", "Snappy", "Quick, with a little overshoot"), ("smooth", "Smooth", "Eased"), ("elastic", "Elastic", "Wobbles into place"),
                                                   ("bounce", "Bounce", "Bounces into place"), ("linear", "Linear", "Even"), ("stepped", "Cut", "No in-between: swaps on the frame")], default="snappy")
    wave_preset: EnumProperty(name="Line shape", items=[(k, k.title(), "") for k in W.PRESETS], default="smooth")


class TOONER_OT_add_face(bpy.types.Operator):
    bl_idname = "tooner.add_face"; bl_label = "Add face kit"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Add a Grease Pencil face (all parts, 35 expressions, controls) to the selected character's head"

    def execute(self, context):
        s = context.scene.tooner_face
        rig = context.active_object
        while rig and rig.type != "ARMATURE":
            rig = rig.parent
        size = F.face_area(rig)[1] if rig else 0.3
        face = F.build_face((rig.get("tooner_character", rig.name) if rig else "Character") + "_face", size=size, mouth=s.mouth)
        F.set_line_style(face, s.line)
        if rig:
            F.attach_to_character(face, rig)
        if s.start != "default":
            for feat in ("eyes", "mouth"):
                K.apply_pack(face, s.start, feat)
                K.switch(face, feat, 19 if feat == "eyes" and s.start == "Doodle" else (21 if s.start == "Doodle" else 0))
            _GUARD[0] = True
            try:
                s.eyes_style = s.start; s.mouth_style = s.start
            finally:
                _GUARD[0] = False
        F.add_controls(face)
        if rig:
            from . import gpchar
            gpchar.lines(rig)            # depth + line options for the face's features (eyes, mouth …)
        for o in context.view_layer.objects:
            o.select_set(False)
        face.select_set(True); context.view_layer.objects.active = face
        return {"FINISHED"}


class TOONER_OT_face_expr(bpy.types.Operator):
    bl_idname = "tooner.face_expr"; bl_label = "Set expression"; bl_options = {"REGISTER", "UNDO"}
    name: StringProperty()
    key: bpy.props.BoolProperty(default=False)

    def execute(self, context):
        f = active_face(context)
        if not f:
            self.report({"WARNING"}, "Select a face (or its character)"); return {"CANCELLED"}
        s = context.scene.tooner_face
        beh = context.scene.tooner.behavior() if hasattr(context.scene, "tooner") else None
        if self.key:
            context.scene.tool_settings.use_keyframe_insert_auto = True     # from now on every change keys itself
        auto = self.key or context.scene.tool_settings.use_keyframe_insert_auto
        F.set_expression(f, self.name or s.expr, s.amount, context.scene.frame_current if auto else None, beh)
        f.update_tag()
        return {"FINISHED"}


class TOONER_OT_face_viseme(bpy.types.Operator):
    bl_idname = "tooner.face_viseme"; bl_label = "Mouth shape"; bl_options = {"REGISTER", "UNDO"}
    name: StringProperty()

    def execute(self, context):
        f = active_face(context)
        if f:
            F.set_viseme(f, self.name, context.scene.frame_current)
            f.update_tag()
        return {"FINISHED"}


class TOONER_OT_face_mix(bpy.types.Operator):
    bl_idname = "tooner.face_mix"; bl_label = "Use these two on the slider"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_face
        if f:
            F.set_mix_pair(f, s.mix_a, s.mix_b); f.update_tag()
        return {"FINISHED"}


class TOONER_OT_face_style(bpy.types.Operator):
    bl_idname = "tooner.face_style"; bl_label = "Apply line style + mouth"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_face
        if f:
            F.set_line_style(f, s.line); F.set_mouth_style(f, s.mouth); f.update_tag()
        return {"FINISHED"}


class TOONER_OT_face_save_expr(bpy.types.Operator):
    bl_idname = "tooner.face_save_expr"; bl_label = "Save face as expression"
    bl_description = "The face as it looks now (any mix, controls, hand edits) becomes a new expression, saved to your library"

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_face
        if f:
            self.report({"INFO"}, "Saved " + F.save_expression(f, s.new_expr))
        return {"FINISHED"}


class TOONER_OT_face_save_shape(bpy.types.Operator):
    bl_idname = "tooner.face_save_shape"; bl_label = "Save part as shape"

    def execute(self, context):
        f = active_face(context); s = context.scene.tooner_face
        if f:
            self.report({"INFO"}, "Saved " + F.save_shape(f, s.part, s.shape_name))
        return {"FINISHED"}


class TOONER_OT_face_apply_shape(bpy.types.Operator):
    bl_idname = "tooner.face_apply_shape"; bl_label = "Use shape on part"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        import json, os
        f = active_face(context); s = context.scene.tooner_face
        if f and s.shape != "none":
            F.apply_shape(f, s.part, json.load(open(os.path.join(F._lib("face_shapes"), s.shape), encoding="utf-8"))); f.update_tag()
        return {"FINISHED"}


class TOONER_OT_face_wave(bpy.types.Operator):
    bl_idname = "tooner.face_wave"; bl_label = "Line shape"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Smooth / wavy / zigzag / ripple / wobbly lines (keyed at this frame with Key)"
    preset: StringProperty()
    key: bpy.props.BoolProperty(default=False)

    def execute(self, context):
        f = active_face(context)
        if f:
            if W.MOD not in f.modifiers or "wave_dir" not in f:
                W.add_wave(f, after="Tooner pack" if "Tooner pack" in f.modifiers else "Tooner face morph")
            ts = context.scene.tool_settings
            frame = context.scene.frame_current
            if self.key:
                # Key: the values as they are now (your slider changes), and Auto Keying on from here
                ts.use_keyframe_insert_auto = True
                W.key_wave(f, frame)
            else:
                W.set_wave(f, self.preset or context.scene.tooner_face.wave_preset, frame if ts.use_keyframe_insert_auto else None)
        return {"FINISHED"}


class TOONER_OT_pack_import(bpy.types.Operator):
    bl_idname = "tooner.pack_import"; bl_label = "Load feature pack (SVG / PSD / image)"
    bl_description = "Turn a sheet of eye or lip drawings (one per grid cell) into a feature pack of animated, morphing Grease Pencil shapes, saved to your library"
    filepath: StringProperty(subtype="FILE_PATH")
    filter_glob: StringProperty(default="*.svg;*.psd;*.png;*.jpg;*.jpeg;*.tif;*.tiff;*.webp;*.bmp;*.tga", options={"HIDDEN"})
    feature: EnumProperty(name="Sheet of", items=[("eyes", "Eyes (with brows)", ""), ("mouth", "Lips / mouths", ""), ("brows", "Brows", ""),
                                                  ("nose", "Noses", ""), ("ears", "Ears (pairs)", ""), ("hair", "Hair", "")], default="eyes")
    name: StringProperty(name="Pack name", default="My pack")
    rows: bpy.props.IntProperty(name="Rows", default=0, min=0, max=60, description="0 = find the grid by itself (grid lines or empty gaps)")
    cols: bpy.props.IntProperty(name="Columns", default=0, min=0, max=60, description="0 = find the grid by itself")
    use: bpy.props.BoolProperty(name="Use on the face now", default=True)

    def invoke(self, context, event):
        context.window_manager.fileselect_add(self)
        return {"RUNNING_MODAL"}

    def execute(self, context):
        try:
            pack, path = K.import_sheet(bpy.path.abspath(self.filepath), self.feature, self.name, self.rows, self.cols)
        except Exception as e:
            self.report({"ERROR"}, "Could not read the sheet: %s" % e); return {"CANCELLED"}
        self.report({"INFO"}, "%d drawings -> %s" % (len(pack["shapes"]), path))
        f = active_face(context)
        if f and self.use:
            K.apply_pack(f, pack["name"], self.feature)
            _GUARD[0] = True
            try:
                setattr(context.scene.tooner_face, self.feature + "_style", pack["name"])
            finally:
                _GUARD[0] = False
        return {"FINISHED"}


FACE_GROUPS = {   # what the show / hide buttons switch (default face parts and feature-pack layers)
    "Eyes": ["eye_white", "iris", "pupil", "highlight", "lid_lo", "lid_up", "pk_eyes_color", "pk_eyes_ink", "pk_eyes_hole", "pk_eyes_inner", "pk_eyes_hole2"],
    "Brows": ["brow", "pk_brows_color", "pk_brows_ink", "pk_brows_hole", "pk_brows_inner", "pk_brows_hole2"],
    "Nose": ["nose", "pk_nose_color", "pk_nose_ink", "pk_nose_hole", "pk_nose_inner", "pk_nose_hole2"],
    "Ears": ["ears", "pk_ears_color", "pk_ears_ink", "pk_ears_hole", "pk_ears_inner", "pk_ears_hole2"],
    "Hair": ["pk_hair_color", "pk_hair_ink", "pk_hair_hole", "pk_hair_inner", "pk_hair_hole2"],
    "Mouth": ["lips", "mouth_inside", "tongue", "teeth_lo", "teeth_up", "mouth_line", "folds",
              "pk_mouth_color", "pk_mouth_ink", "pk_mouth_hole", "pk_mouth_inner", "pk_mouth_hole2"],
    "Teeth": ["teeth_lo", "teeth_up"], "Tongue": ["tongue"], "Mouth folds": ["folds"],
}


def _group_layers(f, g):
    """the layers of a group that are in use (a pack replaces the default eyes / mouth)"""
    names = FACE_GROUPS[g]
    out = []
    for n in names:
        L = f.data.layers.get(n)
        if not L:
            continue
        own = {"Eyes": "eyes", "Brows": "brows", "Nose": "nose", "Ears": "ears"}.get(g)
        if n.startswith("pk_") or not ((own and f.get("pack_" + own)) or (g == "Brows" and f.get("pack_eyes"))
                                       or (g in ("Mouth", "Teeth", "Tongue", "Mouth folds") and f.get("pack_mouth"))):
            out.append(L)
    return out


class TOONER_OT_face_part_toggle(bpy.types.Operator):
    bl_idname = "tooner.face_part_toggle"; bl_label = "Show / hide face part"; bl_options = {"REGISTER", "UNDO"}
    group: StringProperty()

    def execute(self, context):
        f = active_face(context)
        if f:
            Ls = _group_layers(f, self.group)
            if self.group == "Mouth" and not f.get("pack_mouth"):
                Ls = [L for L in Ls if not (L.name == "lips" and f.get("mouth_style", 0.0) == 0.0)]
            hide = any(not L.hide for L in Ls)
            for L in Ls:
                L.hide = hide
            f["hidden_" + self.group] = hide
            f.update_tag()
        return {"FINISHED"}


class TOONER_OT_pack_key(bpy.types.Operator):
    bl_idname = "tooner.pack_key"; bl_label = "Key"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Key these values at the current frame"
    feature: StringProperty()

    def execute(self, context):
        f = active_face(context)
        if not f:
            return {"CANCELLED"}
        context.scene.tool_settings.use_keyframe_insert_auto = True
        props = ["f_blink_L", "f_blink_R", "f_look_x", "f_look_y"] if self.feature == "eyes_bl" else \
            [self.feature + k for k in ("_x", "_y", "_scale", "_rot")]
        for p in props:
            if p in f:
                f.keyframe_insert('["%s"]' % p, frame=context.scene.frame_current)
        return {"FINISHED"}


class TOONER_OT_pack_add_drawing(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.pack_add_drawing"; bl_label = "Add my drawing to the pack"; bl_options = {"REGISTER", "UNDO"}
    bl_description = ("Adds a new item at the end of the pack's slider: draw it in a Grease Pencil object over the face "
                      "and select it (or leave the file empty and pick an SVG / image). Eyes get blink and look too")
    filter_glob: StringProperty(default="*.svg;*.png;*.jpg;*.jpeg;*.psd;*.webp", options={"HIDDEN"})
    feature: EnumProperty(name="Part", items=[(k, v, "") for k, v in K.LABELS.items()])
    use_drawing: BoolProperty(name="Use the selected Grease Pencil drawing", default=True)
    hide_source: BoolProperty(name="Hide the drawing afterwards", default=True)

    def invoke(self, context, event):
        f = active_face(context)
        src = [o for o in context.selected_objects if o.type == "GREASEPENCIL" and o != f and not o.get("tooner_face")]
        if src and self.use_drawing:
            return self.execute(context)
        return ImportHelper.invoke(self, context, event)

    def execute(self, context):
        f = active_face(context)
        if not f:
            for o in bpy.data.objects:
                if o.get("tooner_face") and o.select_get():
                    f = o
        faces = [o for o in bpy.data.objects if o.get("tooner_face")]
        f = f or (faces[0] if len(faces) == 1 else None)
        if not f:
            self.report({"WARNING"}, "Select the drawing and the face (or the character)"); return {"CANCELLED"}
        src = [o for o in context.selected_objects if o.type == "GREASEPENCIL" and not o.get("tooner_face") and not o.get("tooner_mood") and not o.get("tooner_symbol")]
        source = src[0] if (src and self.use_drawing) else bpy.path.abspath(self.filepath)
        try:
            idx = K.add_drawing(f, self.feature, source)
        except Exception as e:
            self.report({"ERROR"}, str(e)); return {"CANCELLED"}
        if not isinstance(source, str) and self.hide_source:
            source.hide_viewport = source.hide_render = True
        _PREVIEWS.get("pcoll") and None
        self.report({"INFO"}, "Added as item %d" % (idx + 1))
        return {"FINISHED"}


class TOONER_OT_face_blink(bpy.types.Operator):
    bl_idname = "tooner.face_blink"; bl_label = "Key blink"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Key a blink at the current frame (double: two quick blinks); Auto: blinks over the scene range"
    double: BoolProperty(default=False)
    auto: BoolProperty(default=False)

    def execute(self, context):
        f = active_face(context)
        if not f:
            return {"CANCELLED"}
        sc = context.scene
        if self.auto:
            n = F.auto_blink(f, sc.frame_start, sc.frame_end, context.scene.tooner_face.blink_every, context.scene.tooner_face.blink_double)
            self.report({"INFO"}, "%d blinks" % n)
        else:
            F.key_blink(f, sc.frame_current, self.double)
        return {"FINISHED"}


class TOONER_OT_pack_step(bpy.types.Operator):
    bl_idname = "tooner.pack_step"; bl_label = "Next / previous drawing"; bl_options = {"REGISTER", "UNDO"}
    feature: StringProperty(); step: bpy.props.IntProperty(default=1)

    def execute(self, context):
        f = active_face(context)
        if f and f.get("pack_" + self.feature):
            n = int(f.get("pack_%s_n" % self.feature, 1))
            _do_switch(context, self.feature, (K.showing(f, self.feature) + self.step) % n)
        return {"FINISHED"}


class _FacePanel:
    bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner Face"

    @classmethod
    def poll(cls, context):
        return active_face(context) is not None


class TOONER_PT_face(bpy.types.Panel):
    bl_label = "Face"; bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner Face"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        L.prop(s, "start")
        row = L.row(align=True); row.prop(s, "mouth", text=""); row.prop(s, "line", text="")
        L.operator(TOONER_OT_add_face.bl_idname, icon="OUTLINER_OB_GREASEPENCIL")
        if not f:
            L.label(text="Select a character or its face", icon="INFO"); return
        L.label(text=f.name, icon="OUTLINER_OB_GREASEPENCIL")
        box = L.box(); box.label(text="Face parts (show / hide)", icon="HIDE_OFF")
        g = box.grid_flow(columns=4, align=True)
        for grp in FACE_GROUPS:
            Ls = _group_layers(f, grp)
            if not Ls:
                continue
            shown = any(not L.hide for L in Ls)
            g.operator(TOONER_OT_face_part_toggle.bl_idname, text=grp, icon="HIDE_OFF" if shown else "HIDE_ON", depress=shown).group = grp


class TOONER_PT_face_expr(_FacePanel, bpy.types.Panel):
    bl_label = "Expressions and lip sync"; bl_parent_id = "TOONER_PT_face"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        L.prop(s, "amount", slider=True)
        g = L.grid_flow(columns=3, align=True)
        for n in F.expression_names(f):
            g.operator(TOONER_OT_face_expr.bl_idname, text=n).name = n
        row = L.row(align=True)
        row.prop(s, "expr", text="")
        op = row.operator(TOONER_OT_face_expr.bl_idname, text="Key", icon="KEY_HLT"); op.name = ""; op.key = True
        box = L.box(); box.label(text="Expression slider (drag its ball in the view)")
        r = box.row(align=True); r.prop(s, "mix_a", text=""); r.label(text="→"); r.prop(s, "mix_b", text="")
        box.operator(TOONER_OT_face_mix.bl_idname)
        box = L.box(); box.label(text="Features (also on the on-screen balls)")
        col = box.column(align=True)
        for k in ("f_look_x", "f_look_y", "f_blink_L", "f_blink_R", "f_brow_up", "f_brow_angle", "f_smile", "f_open", "f_pupil"):
            if k in f:
                col.prop(f, '["%s"]' % k, text=k[2:].replace("_", " "), slider=True)
        box = L.box(); box.label(text="Lip sync")
        g = box.grid_flow(columns=4, align=True)
        for v in F.VISEMES:
            g.operator(TOONER_OT_face_viseme.bl_idname, text=v).name = v

        box = L.box(); box.label(text="Blinks", icon="HIDE_ON")
        r = box.row(align=True)
        r.operator(TOONER_OT_face_blink.bl_idname, text="Blink").double = False
        op = r.operator(TOONER_OT_face_blink.bl_idname, text="Double blink"); op.double = True
        r = box.row(align=True); r.prop(s, "blink_every"); r.prop(s, "blink_double", slider=True)
        op = box.operator(TOONER_OT_face_blink.bl_idname, text="Auto blink (scene range)", icon="AUTO"); op.auto = True
        if "ctl_gain" in f:
            box.prop(f, '["ctl_gain"]', text="On-screen controls: range")


SOUND_ORDER = ["rest", "A", "E", "O", "U", "MBP", "FV", "L"]


class TOONER_OT_lipsync_load(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.lipsync_load"; bl_label = "Load mouth sheet (PSD / SVG / image)"; bl_options = {"REGISTER", "UNDO"}
    bl_description = ("A sheet of mouths becomes the face's lips (morphing drawings + slider). Layers / groups named after "
                      "the sounds (A, E, O, U, MBP, FV, L, rest...) are matched to the sound buttons by name")
    filter_glob: StringProperty(default="*.psd;*.svg;*.png;*.jpg;*.jpeg;*.webp;*.tif;*.tiff", options={"HIDDEN"})
    rows: bpy.props.IntProperty(name="Rows", default=0, min=0, max=40, description="0 = find the grid by itself")
    cols: bpy.props.IntProperty(name="Columns", default=0, min=0, max=40, description="0 = find the grid by itself")

    def execute(self, context):
        import os
        f = active_face(context)
        if not f:
            self.report({"WARNING"}, "Select a face (or its character)"); return {"CANCELLED"}
        name = os.path.splitext(os.path.basename(self.filepath))[0]
        try:
            pack, _p = K.import_sheet(bpy.path.abspath(self.filepath), "mouth", name, self.rows, self.cols)
        except Exception as e:
            self.report({"ERROR"}, "Could not read the sheet: %s" % e); return {"CANCELLED"}
        K.apply_pack(f, pack["name"], "mouth")
        _GUARD[0] = True
        try:
            context.scene.tooner_face.mouth_style = pack["name"]
        except TypeError:
            pass
        finally:
            _GUARD[0] = False
        named = len(pack.get("visemes", {}))
        self.report({"INFO"}, "%d mouths, %d sounds matched by name" % (len(pack["shapes"]), named))
        return {"FINISHED"}


class TOONER_OT_lipsync_template(bpy.types.Operator):
    bl_idname = "tooner.lipsync_template"; bl_label = "Make a mouth sheet template (PSD)"
    bl_description = "A Photoshop file with a grid of equal cells and one named layer per sound: draw each mouth on its layer, in its cell"

    def execute(self, context):
        import os
        from .poses import user_library
        d = os.path.join(user_library(), "templates"); os.makedirs(d, exist_ok=True)
        p = K.write_lipsync_template(os.path.join(d, "lipsync_template.psd"))
        self.report({"INFO"}, "Template: " + p)
        try:
            bpy.ops.wm.path_open(filepath=d)
        except Exception:
            pass
        return {"FINISHED"}


class TOONER_OT_lipsync_assign(bpy.types.Operator):
    bl_idname = "tooner.lipsync_assign"; bl_label = "Use the mouth showing now for this sound"; bl_options = {"REGISTER", "UNDO"}
    sound: StringProperty()

    def execute(self, context):
        f = active_face(context)
        if not f or not f.get("pack_mouth"):
            return {"CANCELLED"}
        vm = dict(f.get("pack_mouth_visemes", {}))
        vm[self.sound] = K.showing(f, "mouth")
        f["pack_mouth_visemes"] = vm
        return {"FINISHED"}


class TOONER_OT_head_turn(bpy.types.Operator):
    bl_idname = "tooner.head_turn"; bl_label = "Head turn"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Set up the head turn slider (or key it at this frame)"
    key: BoolProperty(default=False)

    def execute(self, context):
        from . import turn as T
        f = active_face(context)
        if not f:
            return {"CANCELLED"}
        if not f.get("tooner_turn"):
            T.setup(f)
        if self.key:
            T.key(f, context.scene.frame_current)
            context.scene.tool_settings.use_keyframe_insert_auto = True
        return {"FINISHED"}


class TOONER_PT_face_lipsync(_FacePanel, bpy.types.Panel):
    bl_label = "Lip sync"; bl_parent_id = "TOONER_PT_face"; bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        r = L.row(align=True)
        r.operator(TOONER_OT_lipsync_load.bl_idname, icon="IMPORT")
        r.operator(TOONER_OT_lipsync_template.bl_idname, text="", icon="FILE_NEW")
        if f.get("pack_mouth"):
            L.prop(s, "mouth_slider", text="Mouth slider", slider=True)
            if "mouth_span" in f:
                r = L.row(align=True); r.prop(f, '["mouth_span"]', text="Bar speed"); r.prop(f, '["mouth_zone"]', text="Morph", slider=True)
        vm = dict(f.get("pack_mouth_visemes", {})) if f.get("pack_mouth") else {}
        L.prop(context.scene.tool_settings, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        L.label(text="Sounds (click: that mouth, keyed here)")
        g = L.grid_flow(columns=4, align=True)
        for v in SOUND_ORDER:
            lab = v if not vm else ("%s · %s" % (v, vm[v]) if v in vm else v + " ·  –")
            g.operator(TOONER_OT_face_viseme.bl_idname, text=lab).name = v
        if f.get("pack_mouth"):
            box = L.box(); box.label(text="Pick a mouth with the slider, then give it to a sound:")
            g = box.grid_flow(columns=4, align=True)
            for v in SOUND_ORDER:
                g.operator(TOONER_OT_lipsync_assign.bl_idname, text="→ " + v).sound = v
        col = L.column(align=True)
        col.scale_y = 0.8
        for t in ("Sheet rules: one mouth per cell, all cells the same size,",
                  "the mouth centred in its cell with a margin (≈15%) all round,",
                  "the same mouth position / size in every cell (they morph),",
                  "layers / groups named: rest A E O U MBP FV L (WQ, TH, CDG also).",
                  "PSD: any size; cells about 256-512 px. Grid lines or empty gaps."):
            col.label(text=t)


class TOONER_PT_face_turn(_FacePanel, bpy.types.Panel):
    bl_label = "Head turn (2D)"; bl_parent_id = "TOONER_PT_face"; bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        from . import turn as T
        L = self.layout; f = active_face(context)
        if not f.get("tooner_turn"):
            L.operator(TOONER_OT_head_turn.bl_idname, text="Set up head turn", icon="ORIENTATION_GIMBAL").key = False
            return
        r = L.row(align=True); r.prop(f, '["turn"]', text="Turn", slider=True)
        r.operator(TOONER_OT_head_turn.bl_idname, text="", icon="KEY_HLT").key = True
        r = L.row(align=True); r.prop(f, '["turn_amount"]', text="Amount"); r.prop(f, '["turn_squash"]', text="Squash", slider=True)
        box = L.box(); box.label(text="Features (how far each slides)")
        for name, _d, _l in T.FEATURES:
            r = box.row(align=True)
            r.prop(f, '["turn_on_%s"]' % name, text="", toggle=True, icon="CHECKBOX_HLT" if f.get("turn_on_" + name, 1) else "CHECKBOX_DEHLT")
            r.prop(f, '["turn_%s"]' % name, text=name, slider=True)


class TOONER_PT_face_lines(_FacePanel, bpy.types.Panel):
    bl_label = "Lines: style and wavy"; bl_parent_id = "TOONER_PT_face"; bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        L.operator(TOONER_OT_face_style.bl_idname, icon="BRUSH_DATA")
        box = L.box(); box.label(text="Line shape (smooth ↔ wavy)", icon="MOD_WAVE")
        r = box.row(align=True)
        for k in W.PRESETS:
            r.operator(TOONER_OT_face_wave.bl_idname, text=k.title()).preset = k
        col = box.column(align=True)
        for k, lab in (("line_wave", "Smooth → wavy"), ("wave_size", "Wave height"), ("wave_length", "Wave length"), ("wave_zigzag", "Round → zigzag"),
                       ("wave_speed", "Ripple speed"), ("wave_dir", "Direction")):
            if k in f:
                col.prop(f, '["%s"]' % k, text=lab, slider=True)
        r = box.row(align=True)
        r.prop(context.scene.tool_settings, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        op = r.operator(TOONER_OT_face_wave.bl_idname, text="Key these", icon="KEY_HLT"); op.preset = ""; op.key = True


class TOONER_PT_face_packs(_FacePanel, bpy.types.Panel):
    bl_label = "Feature packs (eyes, lips ...)"; bl_parent_id = "TOONER_PT_face"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        # feature packs
        box = L.box(); box.label(text="Feature pack style (eyes + brows, lips)", icon="IMAGE_DATA")
        g = box.grid_flow(columns=2, align=True)
        for feat in K.FEATURES:
            g.prop(s, feat + "_style")
        box.operator(TOONER_OT_pack_import.bl_idname, icon="FILEBROWSER")
        any_pack = False
        for feat, lab in K.LABELS.items():
            if not f.get("pack_" + feat):
                continue
            any_pack = True
            sub = box.box()
            hdr = sub.row(align=True); hdr.label(text="%s: %s" % (lab, f["pack_" + feat]))
            a = hdr.operator(TOONER_OT_pack_step.bl_idname, text="", icon="TRIA_LEFT"); a.feature = feat; a.step = -1
            b = hdr.operator(TOONER_OT_pack_step.bl_idname, text="", icon="TRIA_RIGHT"); b.feature = feat; b.step = 1
            sub.template_icon_view(s, feat + "_pick", show_labels=True, scale=4.0, scale_popup=3.0)
            sub.prop(s, feat + "_slider", text=lab + " slider", slider=True)
            if feat + "_span" in f:
                rr = sub.row(align=True); rr.prop(f, '["%s_span"]' % feat, text="Bar speed"); rr.prop(f, '["%s_zone"]' % feat, text="Morph", slider=True)
            ad = sub.operator(TOONER_OT_pack_add_drawing.bl_idname, text="Add my drawing as a new %s" % lab.lower(), icon="ADD"); ad.feature = feat
            m = sub.column(align=True); m.label(text="Morph between any two (keyable)")
            rr = m.row(align=True); rr.prop(f, '["%s_a"]' % feat, text="A"); rr.prop(f, '["%s_b"]' % feat, text="B")
            m.prop(f, '["%s_t"]' % feat, text="A → B", slider=True)
            rr = m.row(align=True)
            for k, t in (("_x", "X"), ("_y", "Y"), ("_scale", "Size"), ("_rot", "Turn")):
                if feat + k in f:
                    rr.prop(f, '["%s%s"]' % (feat, k), text=t)
            kb = m.operator(TOONER_OT_pack_key.bl_idname, text="Key place / size / turn", icon="KEY_HLT"); kb.feature = feat
            if feat == "eyes":
                e = sub.column(align=True); e.label(text="Blink and look (also the on-screen sliders and ball)")
                rr = e.row(align=True); rr.prop(f, '["f_blink_L"]', text="Blink L", slider=True); rr.prop(f, '["f_blink_R"]', text="Blink R", slider=True)
                rr = e.row(align=True); rr.prop(f, '["f_look_x"]', text="Look X", slider=True); rr.prop(f, '["f_look_y"]', text="Look Y", slider=True)
                kb = e.operator(TOONER_OT_pack_key.bl_idname, text="Key blink + look", icon="KEY_HLT"); kb.feature = "eyes_bl"
        if any_pack:
            r = box.row(align=True); r.prop(s, "pack_key"); r.prop(s, "pack_frames"); r.prop(s, "pack_style", text="")
            if "nose" in f.data.layers:
                box.prop(f.data.layers["nose"], "hide", text="Hide nose")


class TOONER_PT_face_lib(_FacePanel, bpy.types.Panel):
    bl_label = "Save to my library"; bl_parent_id = "TOONER_PT_face"; bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        box = L.box(); box.label(text="Save to my library")
        box.prop(s, "new_expr"); box.operator(TOONER_OT_face_save_expr.bl_idname, icon="FILE_TICK")
        box.prop(s, "part"); box.prop(s, "shape_name"); box.operator(TOONER_OT_face_save_shape.bl_idname, icon="FILE_TICK")
        box.prop(s, "shape"); box.operator(TOONER_OT_face_apply_shape.bl_idname, icon="IMPORT")


CLASSES = (ToonerFaceSettings, TOONER_OT_add_face, TOONER_OT_face_expr, TOONER_OT_face_viseme, TOONER_OT_face_mix, TOONER_OT_face_style,
           TOONER_OT_face_save_expr, TOONER_OT_face_save_shape, TOONER_OT_face_apply_shape, TOONER_OT_face_wave, TOONER_OT_pack_import,
           TOONER_OT_pack_step, TOONER_OT_pack_key, TOONER_OT_face_blink, TOONER_OT_pack_add_drawing, TOONER_OT_face_part_toggle, TOONER_OT_lipsync_load, TOONER_OT_lipsync_template, TOONER_OT_lipsync_assign, TOONER_OT_head_turn,
           TOONER_PT_face, TOONER_PT_face_expr, TOONER_PT_face_lipsync, TOONER_PT_face_turn, TOONER_PT_face_lines, TOONER_PT_face_packs, TOONER_PT_face_lib)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.tooner_face = PointerProperty(type=ToonerFaceSettings)


def unregister():
    import bpy.utils.previews
    for pc in _PREVIEWS.values():
        bpy.utils.previews.remove(pc)
    _PREVIEWS.clear()
    del bpy.types.Scene.tooner_face
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

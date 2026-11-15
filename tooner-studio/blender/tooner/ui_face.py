# Tooner for Blender — sidebar (N) > Tooner > Face: add a face kit to a character, expressions (35 + yours) with
# animated morphing, the expression slider, feature sliders, lip-sync mouths, line style, saving expressions / shapes.
import bpy
from bpy.props import EnumProperty, FloatProperty, PointerProperty, StringProperty

from . import facekit as F

_CACHE = {}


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


class ToonerFaceSettings(bpy.types.PropertyGroup):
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
        F.add_controls(face)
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
        F.set_expression(f, self.name or s.expr, s.amount, context.scene.frame_current if self.key else None, beh)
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


class TOONER_PT_face(bpy.types.Panel):
    bl_label = "Face"; bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner_face; f = active_face(context)
        row = L.row(align=True); row.prop(s, "mouth", text=""); row.prop(s, "line", text="")
        L.operator(TOONER_OT_add_face.bl_idname, icon="OUTLINER_OB_GREASEPENCIL")
        if not f:
            L.label(text="Select a character or its face", icon="INFO"); return
        L.label(text=f.name, icon="OUTLINER_OB_GREASEPENCIL")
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
        L.operator(TOONER_OT_face_style.bl_idname, icon="BRUSH_DATA")
        box = L.box(); box.label(text="Save to my library")
        box.prop(s, "new_expr"); box.operator(TOONER_OT_face_save_expr.bl_idname, icon="FILE_TICK")
        box.prop(s, "part"); box.prop(s, "shape_name"); box.operator(TOONER_OT_face_save_shape.bl_idname, icon="FILE_TICK")
        box.prop(s, "shape"); box.operator(TOONER_OT_face_apply_shape.bl_idname, icon="IMPORT")


CLASSES = (ToonerFaceSettings, TOONER_OT_add_face, TOONER_OT_face_expr, TOONER_OT_face_viseme, TOONER_OT_face_mix, TOONER_OT_face_style,
           TOONER_OT_face_save_expr, TOONER_OT_face_save_shape, TOONER_OT_face_apply_shape, TOONER_PT_face)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.tooner_face = PointerProperty(type=ToonerFaceSettings)


def unregister():
    del bpy.types.Scene.tooner_face
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

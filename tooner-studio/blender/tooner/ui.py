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
    if ob and ob.type == "ARMATURE":
        return ob
    # a new mesh is active (not on a character yet): a selected character, or the only one in the scene
    rigs = [o for o in context.selected_objects if o.type == "ARMATURE" and o.get("tooner_character")] or \
           [o for o in context.scene.objects if o.type == "ARMATURE" and o.get("tooner_character")]
    return rigs[0] if len(rigs) == 1 else None


_ENUM_CACHE = {}


def _flt(kind, s):
    pre = "pose" if kind == "poses" else "anim"
    return getattr(s, pre + "_cat", "All"), getattr(s, pre + "_filter", "")


_PREV = {}


def icon_of(kind, name):
    """the library picture (stick figure) of a pose / animation as a Blender icon id (0 if none)"""
    import bpy.utils.previews
    from . import thumbs as T
    pc = _PREV.get("p")
    if pc is None:
        pc = _PREV["p"] = bpy.utils.previews.new()
    key = kind + "|" + name
    if key not in pc:
        path = T.thumb_path(kind, name)
        if not path:
            return 0
        pc.load(key, path, "IMAGE")
    return pc[key].icon_id


_ITEMS_MEMO = {}


def _items(kind):
    def f(self, context):
        lib = P.list_items(kind)
        cat, q = _flt(kind, self)
        names = P.find(kind, cat, q)
        mk = (kind, id(names))
        if _ITEMS_MEMO.get(kind, (None,))[0] == mk:
            return _ITEMS_MEMO[kind][1]
        items = [(n, n, "%s · %s" % (P.category_of(lib[n]), lib[n].get("tags", "")), icon_of(kind, n), i) for i, n in enumerate(names)] or [("none", "(nothing matches)", "", 0, 0)]
        _ENUM_CACHE[kind] = items           # Blender needs these strings kept alive
        _ITEMS_MEMO[kind] = (mk, items)
        return items
    return f


def _cats(kind):
    def f(self, context):
        lib = P.list_items(kind)
        hit = _ENUM_CACHE.get("catkey_" + kind)
        if hit == id(lib):
            return _ENUM_CACHE["cat_" + kind]
        counts = {}
        for it in lib.values():
            c = P.category_of(it); counts[c] = counts.get(c, 0) + 1
        items = [("All", "All (%d)" % len(lib), "")] + [(c, "%s (%d)" % (c, counts[c]), "") for c in P.categories(kind)]
        _ENUM_CACHE["cat_" + kind] = items
        _ENUM_CACHE["catkey_" + kind] = id(lib)
        return items
    return f


class ToonerSettings(bpy.types.PropertyGroup):
    height: FloatProperty(name="Height", default=1.3, min=0.1, max=10, unit="LENGTH", description="Character height, head to toe")
    hold_object: PointerProperty(name="Object", type=bpy.types.Object, description="The thing to hold / pick / throw / pass")
    hold_side: EnumProperty(name="Hand", items=[("auto", "Nearest hand", ""), ("R", "Right hand", ""), ("L", "Left hand", "")], default="auto")
    hold_other: PointerProperty(name="To", type=bpy.types.Object, poll=lambda s, o: o.type == "ARMATURE" and o.get("tooner_character") is not None,
                                description="The character who catches it / gets it")
    hold_other_side: EnumProperty(name="Their hand", items=[("auto", "Nearest hand", ""), ("R", "Right hand", ""), ("L", "Left hand", "")], default="auto")
    hold_frames: IntProperty(name="Frames", default=16, min=4, max=200, description="How long the move takes")
    hold_flight: IntProperty(name="Flight", default=18, min=3, max=300, description="Frames in the air")
    hold_spin: FloatProperty(name="Spin", default=1.5, min=-10, max=10, description="Turns while flying")
    fx_part: StringProperty(name="Part", default="", description="Body part (bone) or face part (layer) for new effects; empty: the selected bone")
    fx_length: IntProperty(name="Frames", default=24, min=2, max=2000)
    fx_preset: EnumProperty(name="Preset", items=lambda s, c: _fx_presets(s, c))
    fx_preset_name: StringProperty(name="Name", default="My effect")
    tq_depth: FloatProperty(name="Depth", default=0.5, min=0.02, max=2.0, description="Box thickness / tube roundness (part widths)")
    wave_amp: FloatProperty(name="Swing", default=15.0, min=0.0, max=90.0, description="Degrees")
    wave_cycle: IntProperty(name="Cycle", default=24, min=2, max=500, description="Frames per wave")
    wave_delay: FloatProperty(name="Delay", default=0.15, min=0.0, max=1.0, description="Wave delay from bone to bone")
    pose_cat: EnumProperty(name="Category", items=_cats("poses"), update=lambda s, c: setattr(s, "grid_page_p", 0))
    pose_filter: StringProperty(name="Search", default="", options={"TEXTEDIT_UPDATE"}, update=lambda s, c: setattr(s, "grid_page_p", 0))
    grid_page_p: bpy.props.IntProperty(default=0, min=0)
    grid_page_a: bpy.props.IntProperty(default=0, min=0)
    pose: EnumProperty(name="Pose", items=_items("poses"))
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
    anim_layer: BoolProperty(name="As a layer", default=False, description="Put the animation in its own layer (NLA strip): blends in / out, mixes with others, can be muted or removed")
    layer_blend: EnumProperty(name="Mix", items=[("REPLACE", "Replace", "Takes over from what is under it (by its influence)"),
                                                 ("ADD", "Add", "Adds on top of what is under it (a wave on a walk)"),
                                                 ("COMBINE", "Combine", "Adds turns, multiplies sizes")], default="REPLACE")
    layer_influence: FloatProperty(name="Influence", default=1.0, min=0, max=1, subtype="FACTOR")
    layer_in: IntProperty(name="Blend in", default=6, min=0, max=200, description="Frames to blend in")
    layer_out: IntProperty(name="Blend out", default=6, min=0, max=200, description="Frames to blend out")
    overlap: FloatProperty(name="Overlap", default=1.5, min=0, max=8, description="Frames each part trails the one it hangs from (head, arms, hands, hat)")
    p_hat: EnumProperty(name="Hat", items=PARTS, default="elastic"); p_head: EnumProperty(name="Head", items=PARTS, default="same")
    p_arms: EnumProperty(name="Arms", items=PARTS, default="same"); p_hands: EnumProperty(name="Hands", items=PARTS, default="same")
    p_legs: EnumProperty(name="Legs", items=PARTS, default="same"); p_body: EnumProperty(name="Body", items=PARTS, default="same")
    anim_cat: EnumProperty(name="Category", items=_cats("animations"), update=lambda s, c: setattr(s, "grid_page_a", 0))
    anim_filter: StringProperty(name="Search", default="", options={"TEXTEDIT_UPDATE"}, update=lambda s, c: setattr(s, "grid_page_a", 0))
    anim: EnumProperty(name="Animation", items=_items("animations"))
    speed: FloatProperty(name="Speed", default=1.0, min=0.1, max=5)
    rec_name: StringProperty(name="Preset name", default="My animation")
    rig_type: EnumProperty(name="Rig", items=[(k, v[0], v[1]) for k, v in R.RIG_TYPES.items()], default="biped")
    body_lines: EnumProperty(name="Body lines", items=[("crisp", "Crisp", ""), ("soft", "Soft", ""), ("sketchy", "Sketchy", ""), ("marker", "Marker", "")], default="crisp")
    life_strength: FloatProperty(name="Alive", default=1.0, min=0.0, max=3.0, description="How much the idle life moves: 0.5 subtle, 1 natural, 2 lively")
    life_speed: FloatProperty(name="Speed", default=1.0, min=0.2, max=4.0)
    path_anim: StringProperty(name="Cycle", default="Walk cycle", description="The animation looped along the path (any animation name: Walk cycle, Run cycle, Sneak, Happy Walk ...)")
    path_turn: BoolProperty(name="Turn with the path", default=False, description="Turn the character to the path's direction (for 3D sets); off keeps a 2D character facing the camera")
    path_speed: FloatProperty(name="Pace", default=1.0, min=0.2, max=4.0)

    def groups(self):
        g = [k for k in ("body", "head", "hat", "arms", "hands", "legs", "feet") if getattr(self, "g_" + k)]
        return None if len(g) == 7 else g

    def behavior(self):
        parts = {}
        for k in ("hat", "head", "arms", "hands", "legs", "body"):
            v = getattr(self, "p_" + k)
            if v and v != "same":
                parts[k] = {"style": v}
        return {"style": self.style, "amount": self.beh_amount, "hold": self.hold, "anticipate": self.anticipate, "overlap": self.overlap,
                "parts": parts}


# ---------------------------------------------------------------- operators
class TOONER_OT_setup_start(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.setup_start"; bl_label = "Rig setup: start"
    bl_description = "Bring in a drawing (SVG) with the bones placed on it, not bound yet: move / scale the bones and choose what each part follows, then Finish"
    filename_ext = ".svg"
    filter_glob: StringProperty(default="*.svg", options={"HIDDEN"})

    def execute(self, context):
        s = context.scene.tooner
        name = os.path.splitext(os.path.basename(self.filepath))[0].replace("_rig", "").title()
        rig = R.setup_start(self.filepath, name, s.height, s.rig_type)
        for o in context.view_layer.objects:
            o.select_set(False)
        rig.select_set(True); context.view_layer.objects.active = rig
        bpy.ops.tooner.setup_edit()
        return {"FINISHED"}


class TOONER_OT_setup_edit(bpy.types.Operator):
    bl_idname = "tooner.setup_edit"; bl_label = "Edit bones"
    bl_description = "Only this character in the view, from the front, bones on top: drag a bone's ends (G) or scale it (S) over the drawing"

    def execute(self, context):
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        rig.show_in_front = True
        for o in context.view_layer.objects:
            o.select_set(o == rig or o.parent == rig)
        context.view_layer.objects.active = rig
        area = next((a for a in context.screen.areas if a.type == "VIEW_3D"), None) if context.screen else None
        if area:
            region = next(r for r in area.regions if r.type == "WINDOW")
            with context.temp_override(area=area, region=region):
                if not area.spaces[0].local_view:
                    bpy.ops.view3d.localview()
                bpy.ops.view3d.view_axis(type="FRONT")
                bpy.ops.view3d.view_selected()
        for o in context.view_layer.objects:
            o.select_set(o == rig)
        bpy.ops.object.mode_set(mode="EDIT")
        return {"FINISHED"}


class TOONER_OT_setup_finish(bpy.types.Operator):
    bl_idname = "tooner.setup_finish"; bl_label = "Finish setup"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Bind every part to the bones as they are now (run again any time after moving bones)"

    def execute(self, context):
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        R.setup_finish(rig)
        area = next((a for a in context.screen.areas if a.type == "VIEW_3D"), None) if context.screen else None
        if area and area.spaces[0].local_view:
            region = next(r for r in area.regions if r.type == "WINDOW")
            with context.temp_override(area=area, region=region):
                bpy.ops.view3d.localview()
        self.report({"INFO"}, "Rigged " + rig.get("tooner_character", rig.name))
        return {"FINISHED"}


class TOONER_OT_hold(bpy.types.Operator):
    bl_idname = "tooner.hold"; bl_label = "Object in hand"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Hold / pick / throw / pass / drop / put the object, from the current frame (arm keys + the object's keys)"
    action: StringProperty()

    def execute(self, context):
        from . import hold as H
        s = context.scene.tooner; rig = _active_rig(context); ob = s.hold_object
        if not rig or not ob:
            self.report({"WARNING"}, "Select a character and pick the object"); return {"CANCELLED"}
        f = context.scene.frame_current
        side = s.hold_side
        if side == "auto":
            side = H.nearest_side(rig, ob.matrix_world.translation, f)
        try:
            if self.action == "pick":
                H.pick(rig, ob, side, f, s.hold_frames)
            elif self.action == "hold":
                H.hold(rig, ob, side, f)
            elif self.action in ("throw_to", "pass") and not s.hold_other:
                self.report({"WARNING"}, "Pick the character in 'To'"); return {"CANCELLED"}
            elif self.action == "throw_to":
                o = s.hold_other
                os_ = s.hold_other_side if s.hold_other_side != "auto" else H.nearest_side(o, H.grip(rig, side), f)
                H.throw(rig, ob, side, f, catcher=o, catch_side=os_, flight=s.hold_flight, spin=s.hold_spin)
            elif self.action == "throw":
                H.throw(rig, ob, side, f, to=tuple(context.scene.cursor.location), flight=s.hold_flight, spin=s.hold_spin)
            elif self.action == "pass":
                o = s.hold_other
                os_ = s.hold_other_side if s.hold_other_side != "auto" else H.nearest_side(o, H.grip(rig, side), f)
                H.pass_to(rig, ob, o, side, os_, f, s.hold_frames)
            elif self.action == "drop":
                H.drop(rig, ob, side, f)
            elif self.action == "put":
                H.put(rig, ob, tuple(context.scene.cursor.location), side, f, s.hold_frames)
            elif self.action == "bake":
                H.bake(ob)
            elif self.action == "clear":
                H.clear(ob)
        except ValueError as e:
            self.report({"ERROR"}, str(e)); return {"CANCELLED"}
        context.scene.frame_set(f)
        return {"FINISHED"}


def _autokey(context):
    """the frame to key at when Auto Keying is on (None otherwise)"""
    ts = context.scene.tool_settings
    return context.scene.frame_current if ts.use_keyframe_insert_auto else None


def _fx_target(context):
    """the object effects go on: a face (Grease Pencil) or the character's rig"""
    ob = context.active_object
    if ob and ob.type == "GREASEPENCIL" and ob.get("tooner_face"):
        return ob
    return _active_rig(context) or ob


def _fx_presets(self, context):
    from . import fx as FX
    items = [(n, n, "") for n in FX.list_presets()]
    _ENUM_CACHE["fxp"] = items or [("none", "(no presets)", "")]
    return _ENUM_CACHE["fxp"]


class TOONER_OT_fx_add(bpy.types.Operator):
    bl_idname = "tooner.fx_add"; bl_label = "Add effect"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Add this effect on the chosen part from the current frame (change any setting afterwards: it updates live)"
    kind: StringProperty(default="wobble")

    def execute(self, context):
        from . import fx as FX
        ob = _fx_target(context); s = context.scene.tooner
        if not ob:
            return {"CANCELLED"}
        part = s.fx_part
        if ob.type == "ARMATURE" and context.active_pose_bone and context.active_object == ob:
            part = part or context.active_pose_bone.name
        if part not in FX.targets(ob):
            part = (FX.targets(ob) or ["(object)"])[0]
            if ob.type == "ARMATURE" and "hips" in ob.data.bones:
                part = "hips"
        FX.add(ob, part, self.kind, context.scene.frame_current, s.fx_length)
        return {"FINISHED"}


class TOONER_OT_fx_remove(bpy.types.Operator):
    bl_idname = "tooner.fx_remove"; bl_label = "Remove effect"; bl_options = {"REGISTER", "UNDO"}
    index: IntProperty()

    def execute(self, context):
        from . import fx as FX
        ob = _fx_target(context)
        if ob and 0 <= self.index < len(ob.tooner_fx):
            FX.remove(ob, self.index)
        return {"FINISHED"}


class TOONER_OT_fx_preset(bpy.types.Operator):
    bl_idname = "tooner.fx_preset"; bl_label = "Effect preset"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Save this character's / face's effects as a preset, or add a preset from the current frame"
    save: BoolProperty(default=False)

    def execute(self, context):
        from . import fx as FX
        ob = _fx_target(context); s = context.scene.tooner
        if not ob:
            return {"CANCELLED"}
        if self.save:
            if not FX.save_preset(ob, s.fx_preset_name or "My effect"):
                self.report({"WARNING"}, "No effects to save"); return {"CANCELLED"}
            self.report({"INFO"}, "Saved preset " + (s.fx_preset_name or "My effect"))
        else:
            if s.fx_preset == "none":
                return {"CANCELLED"}
            FX.load_preset(ob, s.fx_preset, context.scene.frame_current, part=s.fx_part or None)
        return {"FINISHED"}


class TOONER_OT_quad(bpy.types.Operator):
    bl_idname = "tooner.quad"; bl_label = "Rebuild parts"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Remake body parts as quad grids with these rows / columns and look (2D plane, box, tube), then bind them again"
    part: StringProperty(default="")       # empty: every part
    mode: StringProperty(default="")

    def execute(self, context):
        from . import quadparts as Q
        rig = _active_rig(context); s = context.scene.tooner
        if not rig:
            return {"CANCELLED"}
        if rig.mode != "OBJECT":
            bpy.ops.object.mode_set(mode="OBJECT")
        obs = [o for o in rig.children if o.type == "MESH" and o.get("tooner_part") and (not self.part or o.name == self.part)]
        if self.part:
            Q.rebuild(rig, obs)
        else:
            Q.rebuild(rig, obs, mode=self.mode or None, depth=s.tq_depth)
        context.view_layer.objects.active = rig
        return {"FINISHED"}


class TOONER_OT_pieces(bpy.types.Operator):
    bl_idname = "tooner.pieces"; bl_label = "Hands & feet pieces"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Add (or remove) swappable hand and foot drawings at the wrists and ankles"
    remove: BoolProperty(default=False)
    hands: BoolProperty(name="Hands", default=True)
    feet: BoolProperty(name="Feet", default=True)

    def execute(self, context):
        from . import endpieces as E
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        if self.remove:
            E.remove_all(rig)
        else:
            which = (("hand.R", "hand.L") if self.hands else ()) + (("foot.R", "foot.L") if self.feet else ())
            E.add_all(rig, which)
        context.view_layer.objects.active = rig
        return {"FINISHED"}


class TOONER_OT_piece_shape(bpy.types.Operator):
    bl_idname = "tooner.piece_shape"; bl_label = "Hand / foot shape"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Change to this drawing (keyed when Auto Keying is on, morphing from the one before)"
    piece: StringProperty(); index: IntProperty(); both: BoolProperty(default=False)

    def execute(self, context):
        from . import endpieces as E
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        ts = context.scene.tool_settings
        f = context.scene.frame_current if ts.use_keyframe_insert_auto else None
        targets = [o for o in E.pieces(rig) if o.name == self.piece]
        if self.both and targets:
            kind = targets[0]["tooner_piece"].split(".")[0]
            targets = [o for o in E.pieces(rig) if o["tooner_piece"].startswith(kind)]
        for o in targets:
            E.set_shape(o, self.index, f)
            o.update_tag()
        return {"FINISHED"}


class TOONER_OT_piece_sheet(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.piece_sheet"; bl_label = "Load hands / feet sheet"; bl_options = {"REGISTER", "UNDO"}
    bl_description = ("A sheet of hand (or foot) drawings, one per cell, all cells the same size. Hands: the wrist at the top middle "
                      "of the cell, fingers down, thumb to the right. Feet: the ankle at the left middle, toes to the right")
    filter_glob: StringProperty(default="*.svg;*.psd;*.png;*.jpg;*.jpeg;*.webp;*.tif;*.tiff", options={"HIDDEN"})
    kind: EnumProperty(name="Sheet of", items=[("hands", "Hands", ""), ("feet", "Feet", "")])
    rows: IntProperty(name="Rows", default=0, min=0, max=40)
    cols: IntProperty(name="Columns", default=0, min=0, max=40)

    def execute(self, context):
        import os
        from . import endpieces as E, packs as K
        rig = _active_rig(context)
        name = os.path.splitext(os.path.basename(self.filepath))[0]
        try:
            pack, _p = K.import_sheet(bpy.path.abspath(self.filepath), self.kind, name, self.rows, self.cols)
        except Exception as e:
            self.report({"ERROR"}, "Could not read the sheet: %s" % e); return {"CANCELLED"}
        if rig:
            for o in E.pieces(rig):
                if E.PIECE_BONES[o["tooner_piece"]] == self.kind:
                    E.set_pack(o, pack["name"])
        self.report({"INFO"}, "%d drawings" % len(pack["shapes"]))
        return {"FINISHED"}


class TOONER_OT_piece_pack(bpy.types.Operator):
    bl_idname = "tooner.piece_pack"; bl_label = "Use this set"; bl_options = {"REGISTER", "UNDO"}
    piece: StringProperty(); pack: StringProperty()

    def execute(self, context):
        from . import endpieces as E
        rig = _active_rig(context)
        for o in (E.pieces(rig) if rig else []):
            if o.name == self.piece:
                E.set_pack(o, self.pack)
        return {"FINISHED"}


class TOONER_OT_ikfk(bpy.types.Operator):
    bl_idname = "tooner.ikfk"; bl_label = "IK / FK"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Switch this limb to IK or FK keeping its pose, or pin it (IK + keyed where it is now)"
    prop: StringProperty(); mode: StringProperty(default="ik")

    def execute(self, context):
        from . import ikfk as K
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        mode_ = rig.mode
        if mode_ == "EDIT":
            bpy.ops.object.mode_set(mode="POSE")
        f = context.scene.frame_current if self.mode == "pin" else _autokey(context)
        if self.prop == "ik_spine":
            (K.spine_to_ik if self.mode in ("ik", "pin") else K.spine_to_fk)(rig, f)
        elif self.mode in ("ik", "pin"):
            K.to_ik(rig, self.prop, f)
        else:
            K.to_fk(rig, self.prop, f)
        return {"FINISHED"}


class TOONER_OT_joint_lock(bpy.types.Operator):
    bl_idname = "tooner.joint_lock"; bl_label = "Lock joint"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "A locked joint does not turn (by hand or by IK): the limb swings as one piece"
    bone: StringProperty()

    def execute(self, context):
        from . import ikfk as K
        rig = _active_rig(context)
        if rig and self.bone in rig.pose.bones:
            K.set_lock(rig, self.bone, not K.is_locked(rig, self.bone))
        return {"FINISHED"}


class TOONER_OT_pick_bone(bpy.types.Operator):
    bl_idname = "tooner.pick_bone"; bl_label = "Select joint"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Select this joint / control in pose mode (then R to turn, G to move)"
    bone: StringProperty()

    def execute(self, context):
        rig = _active_rig(context)
        if not rig or self.bone not in rig.data.bones:
            return {"CANCELLED"}
        for o in context.view_layer.objects:
            o.select_set(o == rig)
        context.view_layer.objects.active = rig
        if rig.mode != "POSE":
            bpy.ops.object.mode_set(mode="POSE")
        for b in rig.data.bones:
            b.select = b.select_head = b.select_tail = False
        b = rig.data.bones[self.bone]
        b.select = True
        rig.data.bones.active = b
        return {"FINISHED"}


class TOONER_OT_add_parts(bpy.types.Operator):
    bl_idname = "tooner.add_parts"; bl_label = "Add selected as parts"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Meshes you made or imported (a tail, fins, tentacles...) become parts of this character; Re-bind to attach them"

    def execute(self, context):
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        n = 0
        for o in context.selected_objects:
            if o.type == "MESH" and (o.parent != rig or not o.get("tooner_part")) and not o.get("tooner_face"):
                o["tooner_part"] = o.get("tooner_part") or o.name
                mw = o.matrix_world.copy(); o.parent = rig; o.matrix_world = mw
                n += 1
        self.report({"INFO"}, "%d part(s) added: Re-bind to attach" % n)
        return {"FINISHED"}


class TOONER_OT_chain(bpy.types.Operator):
    bl_idname = "tooner.chain"; bl_label = "Bone chain for part"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Make a chain of bones along the selected part (tail, tentacle, fin, snake body...) and bind it to them"
    count: IntProperty(name="Bones", default=4, min=1, max=30)

    def execute(self, context):
        rig = _active_rig(context)
        obs = [o for o in context.selected_objects if o.type == "MESH" and o.get("tooner_part")]
        if not rig or not obs:
            self.report({"WARNING"}, "Select the part(s) (meshes of the character)"); return {"CANCELLED"}
        for o in obs:
            R.chain_for_part(rig, o, self.count)
        R.setup_finish(rig)
        context.view_layer.objects.active = rig
        return {"FINISHED"}


class TOONER_OT_creature(bpy.types.Operator):
    bl_idname = "tooner.creature"; bl_label = "Skeleton template"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Bone chains for every part named tail / fin / tentacle / wing / ear / body... and bind them"
    template: StringProperty(default="any")

    def execute(self, context):
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        made = R.creature_chains(rig, self.template)
        R.setup_finish(rig)
        context.view_layer.objects.active = rig
        self.report({"INFO"}, "Chains: " + (", ".join(made) if made else "no part names matched (name parts tail, fin, tentacle...)"))
        return {"FINISHED"}


class TOONER_OT_wave(bpy.types.Operator):
    bl_idname = "tooner.wave"; bl_label = "Swim / wave"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "A wave running down a bone chain (tail swish, tentacles, swimming), forever"
    chain: StringProperty(name="Chain")

    def execute(self, context):
        rig = _active_rig(context); s = context.scene.tooner
        if not rig:
            return {"CANCELLED"}
        names = [self.chain] if self.chain else sorted({b.name.rsplit(".", 1)[0] for b in rig.data.bones if b.name.rsplit(".", 1)[0] not in R.STD_BONES and "." in b.name and b.name.rsplit(".", 1)[1].isdigit()})
        for n in names:
            R.wave_chain(rig, n, s.wave_amp, s.wave_cycle, s.wave_delay)
        return {"FINISHED"}


class TOONER_OT_face_cam_key(bpy.types.Operator):
    """Key Face camera at this frame (turn toward the camera for a shot, away for another)"""
    bl_idname = "tooner.face_cam_key"; bl_label = "Key face camera"; bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        rig = _active_rig(context)
        if rig is None:
            return {"CANCELLED"}
        from . import gpchar
        gpchar.face_camera(rig)
        rig.keyframe_insert("tooner_face_camera")
        return {"FINISHED"}


class TOONER_OT_look(bpy.types.Operator):
    bl_idname = "tooner.look"; bl_label = "Body look"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Show the character as meshes or as Grease Pencil (built the first time)"
    look: StringProperty()

    def execute(self, context):
        from . import gpchar
        rig = _active_rig(context)
        if not rig:
            return {"CANCELLED"}
        try:
            gpchar.set_look(rig, self.look)
        except ValueError as e:
            self.report({"WARNING"}, str(e)); return {"CANCELLED"}
        if self.look == "gp":
            gpchar.set_body_lines(rig, context.scene.tooner.body_lines)
        return {"FINISHED"}


class TOONER_OT_import_svg(bpy.types.Operator, ImportHelper):
    bl_idname = "tooner.import_svg"; bl_label = "Character from SVG"
    bl_description = "Import a drawn character (SVG with named parts: head, torso, right_arm, left_leg, hat…) and rig it"
    filename_ext = ".svg"
    filter_glob: StringProperty(default="*.svg", options={"HIDDEN"})

    def execute(self, context):
        name = os.path.splitext(os.path.basename(self.filepath))[0].replace("_rig", "").title()
        rig = R.make_character(self.filepath, name, context.scene.tooner.height, context.scene.tooner.rig_type)
        for o in context.view_layer.objects:
            o.select_set(False)
        rig.select_set(True); context.view_layer.objects.active = rig
        self.report({"INFO"}, "Rigged " + name)
        return {"FINISHED"}


class TOONER_OT_default_character(bpy.types.Operator):
    bl_idname = "tooner.default_character"; bl_label = "Default character"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Add the built-in character (rigged, with hair front / back layers) and give it a face"
    face: BoolProperty(name="With face", default=True)

    def execute(self, context):
        n = len([o for o in bpy.data.objects if o.get("tooner_character")])
        rig = R.make_character(R.DEFAULT_CHARACTER, "Bob" + ("" if n == 0 else " %d" % (n + 1)), context.scene.tooner.height)
        rig.location.x += n * context.scene.tooner.height * 0.8          # side by side, not on top of each other
        for o in context.view_layer.objects:
            o.select_set(False)
        rig.select_set(True); context.view_layer.objects.active = rig
        if self.face:
            context.view_layer.update()
            bpy.ops.tooner.add_face()
            rig.select_set(True); context.view_layer.objects.active = rig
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
            context.scene.tool_settings.use_keyframe_insert_auto = True     # from now on every change keys itself
        if self.key or context.scene.tool_settings.use_keyframe_insert_auto:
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
        pose = P.capture(rig, s.new_name, s.new_tags, s.groups())
        path = P.save_item("poses", pose)
        try:
            from . import thumbs
            thumbs.make("poses", pose["name"], pose)
        except Exception as e:          # the pose is saved either way
            print("Tooner: no picture for", pose["name"], e)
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
        if s.anim_layer:
            from . import layers as LY
            _tr, end = LY.add_layer(rig, a, context.scene.frame_current, s.speed, s.mirror, s.layer_blend, s.layer_influence, s.layer_in, s.layer_out)
        else:
            end = IB.apply_preset(rig, a, context.scene.frame_current, s.speed, mirror=s.mirror)
        context.scene.frame_end = max(context.scene.frame_end, end + 2)
        return {"FINISHED"}


class TOONER_OT_layer_remove(bpy.types.Operator):
    bl_idname = "tooner.layer_remove"; bl_label = "Remove layer"; bl_options = {"REGISTER", "UNDO"}
    name: StringProperty()

    def execute(self, context):
        from . import layers as LY
        rig = _active_rig(context)
        if rig:
            LY.remove(rig, self.name)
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
        data = {"name": s.rec_name, "kind": "animation", "behavior": s.behavior(), "keys": keys}
        path = P.save_item("animations", data)
        try:
            from . import thumbs
            thumbs.make("animations", data["name"], data, P.list_items("poses"))
        except Exception as e:
            print("Tooner: no picture for", data["name"], e)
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
        context.scene.tool_settings.use_keyframe_insert_auto = True
        rig = _active_rig(context)
        if rig:
            rig.keyframe_insert('["style_arms"]'); rig.keyframe_insert('["style_legs"]')
        return {"FINISHED"}


PER_PAGE = 12


def _picture_grid(L, kind, names, current, page, page_prop):
    """the library as stick-figure pictures, 12 at a time; click one to use it"""
    pages = max(1, (len(names) + PER_PAGE - 1) // PER_PAGE)
    page = min(page, pages - 1)
    g = L.grid_flow(columns=3, even_columns=True, align=False)
    for n in names[page * PER_PAGE:(page + 1) * PER_PAGE]:
        col = g.column(align=True)
        ic = icon_of(kind, n)
        if ic:
            col.template_icon(icon_value=ic, scale=3.6)
        op = col.operator(TOONER_OT_pick.bl_idname, text=n[:18], depress=(n == current)); op.kind = kind; op.name = n
    r = L.row(align=True)
    a = r.operator(TOONER_OT_page.bl_idname, text="", icon="TRIA_LEFT"); a.prop = page_prop; a.step = -1
    r.label(text="%d / %d  (%d)" % (page + 1, pages, len(names)))
    b = r.operator(TOONER_OT_page.bl_idname, text="", icon="TRIA_RIGHT"); b.prop = page_prop; b.step = 1


class TOONER_OT_page(bpy.types.Operator):
    bl_idname = "tooner.page"; bl_label = "Page"; bl_description = "Previous / next page of pictures"
    prop: StringProperty(); step: bpy.props.IntProperty(default=1)

    def execute(self, context):
        s = context.scene.tooner
        setattr(s, self.prop, max(0, getattr(s, self.prop) + self.step))
        return {"FINISHED"}


class TOONER_OT_life(bpy.types.Operator):
    bl_idname = "tooner.life"; bl_label = "Alive idle"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Breathing, head drift, arm and leg sway, added on top of the animation (Remove takes it off)"
    remove: BoolProperty(default=False)

    def execute(self, context):
        from . import life
        rig = _active_rig(context); s = context.scene.tooner
        if not rig:
            self.report({"WARNING"}, "Select a Tooner character"); return {"CANCELLED"}
        if self.remove:
            life.remove_life(rig)
        else:
            life.add_life(rig, s.life_strength, s.life_speed)
        return {"FINISHED"}


class TOONER_OT_make_path(bpy.types.Operator):
    bl_idname = "tooner.make_path"; bl_label = "New path"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "A curve on the ground in front of the character: edit it (Tab, move the points), then Walk along path"

    def execute(self, context):
        from . import life
        rig = _active_rig(context)
        if not rig:
            self.report({"WARNING"}, "Select a Tooner character"); return {"CANCELLED"}
        cv = life.make_path(rig, float(rig.get("tooner_height", 1.3)) * 2.5)
        for o in context.view_layer.objects:
            o.select_set(False)
        cv.select_set(True); rig.select_set(True); context.view_layer.objects.active = rig
        return {"FINISHED"}


class TOONER_OT_walk_path(bpy.types.Operator):
    bl_idname = "tooner.walk_path"; bl_label = "Walk along path"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "The selected character follows the selected curve from this frame, looping the walk / run cycle"

    def execute(self, context):
        from . import life
        rig = _active_rig(context); s = context.scene.tooner
        curves = [o for o in context.selected_objects if o.type == "CURVE"]
        if not rig or not curves:
            self.report({"WARNING"}, "Select the character and a curve (the path)"); return {"CANCELLED"}
        end = life.walk_along(rig, curves[0], context.scene.frame_current, None, s.path_anim, s.path_speed, s.path_turn)
        context.scene.frame_end = max(context.scene.frame_end, end + 10)
        self.report({"INFO"}, "Walks frames %d to %d" % (context.scene.frame_current, end))
        return {"FINISHED"}


class TOONER_OT_pick(bpy.types.Operator):
    bl_idname = "tooner.pick"; bl_label = "Pick"; bl_options = {"REGISTER", "UNDO"}
    bl_description = "Choose this one (a pose is also applied to the selected character right away)"
    kind: StringProperty(); name: StringProperty()

    def execute(self, context):
        s = context.scene.tooner
        if self.kind == "poses":
            s.pose = self.name
            if _active_rig(context):
                bpy.ops.tooner.apply_pose(key=False)
        else:
            s.anim = self.name
        return {"FINISHED"}


# ---------------------------------------------------------------- panels
class _Panel:
    bl_space_type = "VIEW_3D"; bl_region_type = "UI"; bl_category = "Tooner"


class TOONER_PT_character(_Panel, bpy.types.Panel):
    bl_label = "Character"; bl_category = "Tooner Rig"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner; rig = _active_rig(context)
        row = L.row(align=True); row.prop(s, "height"); row.prop(s, "rig_type", text="")
        row = L.row(align=True)
        row.operator(TOONER_OT_default_character.bl_idname, icon="OUTLINER_OB_ARMATURE")
        row.operator(TOONER_OT_import_svg.bl_idname, icon="IMPORT")
        if rig and rig.get("tooner_setup"):
            box = L.box(); box.label(text="Rig setup: " + rig.get("tooner_character", rig.name), icon="BONE_DATA")
            col = box.column(align=True)
            col.label(text="1  Edit bones: drag bone ends (G), scale (S)")
            col.label(text="2  Choose what each part follows")
            col.label(text="3  Finish")
            box.operator(TOONER_OT_setup_edit.bl_idname, icon="EDITMODE_HLT")
            for o in sorted([c for c in rig.children if c.type == "MESH"], key=lambda c: c.name):
                r = box.row(align=True); r.label(text=str(o.get("tooner_part", o.name)).replace("_", " ")); r.prop(o, "tooner_bind_as", text="")
            box.operator(TOONER_OT_setup_finish.bl_idname, icon="CHECKMARK")
            return
        L.operator(TOONER_OT_setup_start.bl_idname, icon="BONE_DATA")
        if rig:
            L.label(text=rig.get("tooner_character", rig.name), icon="ARMATURE_DATA")
            r = L.row(align=True)
            look = rig.get("look", "mesh")
            r.operator(TOONER_OT_look.bl_idname, text="Mesh", depress=look == "mesh").look = "mesh"
            r.operator(TOONER_OT_look.bl_idname, text="Grease Pencil", depress=look == "gp").look = "gp"
            if look == "gp":
                r = L.row(align=True); r.prop(s, "body_lines", text="Lines")
                r.operator(TOONER_OT_look.bl_idname, text="", icon="FILE_REFRESH").look = "gp"
            col = L.column(align=True)
            col.label(text="Limb style: normal · soft · rubber · elastic")
            col.prop(rig, '["style_arms"]', text="Arms", slider=True)
            col.prop(rig, '["style_legs"]', text="Legs", slider=True)
            L.operator(TOONER_OT_key_style.bl_idname, icon="KEY_HLT")
            r = L.row(align=True)
            r.operator(TOONER_OT_setup_edit.bl_idname, text="Edit bones", icon="EDITMODE_HLT")
            r.operator(TOONER_OT_setup_finish.bl_idname, text="Re-bind", icon="FILE_REFRESH")
            box = L.box(); box.label(text="Parts (show / hide, in view and in render)", icon="HIDE_OFF")
            gp = look == "gp"
            for o in sorted([c for c in rig.children if c.get("tooner_part") and bool(c.get("tooner_gp_part")) == gp and c.type in ("MESH", "GREASEPENCIL")], key=lambda c: c.name):
                r = box.row(align=True)
                r.label(text=str(o.get("tooner_part", o.name)).replace("_", " "))
                r.prop(o, "hide_viewport", text="", emboss=False)
                r.prop(o, "hide_render", text="", emboss=False)
                r.prop(o, "tooner_bind_as", text="")
        else:
            L.label(text="Select a character", icon="INFO")


class TOONER_PT_hold(_Panel, bpy.types.Panel):
    bl_label = "Objects in hand"; bl_category = "Tooner Anim"

    def draw(self, context):
        from . import hold as H
        L = self.layout; s = context.scene.tooner
        rig = _active_rig(context)
        L.label(text=(rig.get("tooner_character", rig.name) if rig else "Select a character"), icon="ARMATURE_DATA" if rig else "INFO")
        L.prop(s, "hold_object")
        r = L.row(align=True); r.prop(s, "hold_side", text=""); r.prop(s, "hold_frames")
        g = L.grid_flow(columns=3, align=True)
        for a, t, ic in (("pick", "Pick up", "TRIA_UP"), ("hold", "Hold", "HAND"), ("drop", "Drop", "TRIA_DOWN"),
                         ("put", "Put at cursor", "PIVOT_CURSOR"), ("throw", "Throw at cursor", "FORCE_FORCE"), ("clear", "Clear", "X")):
            g.operator(TOONER_OT_hold.bl_idname, text=t, icon=ic).action = a
        box = L.box(); box.label(text="With another character", icon="COMMUNITY")
        box.prop(s, "hold_other")
        r = box.row(align=True); r.prop(s, "hold_other_side", text=""); r.prop(s, "hold_flight"); r.prop(s, "hold_spin")
        r = box.row(align=True)
        r.operator(TOONER_OT_hold.bl_idname, text="Throw (they catch)", icon="FORCE_FORCE").action = "throw_to"
        r.operator(TOONER_OT_hold.bl_idname, text="Pass", icon="EVENT_TAB").action = "pass"
        ob = s.hold_object
        if ob and H.events(ob):
            col = L.column(align=True)
            for e in H.events(ob):
                col.label(text="%4d  %s %s" % (e["f"], e["k"], ("· " + e["rig"] + " " + e["side"]) if e.get("rig") else ""))
            L.operator(TOONER_OT_hold.bl_idname, text="Bake again (after changing the animation)", icon="FILE_REFRESH").action = "bake"


class TOONER_PT_rig2(_Panel, bpy.types.Panel):
    bl_label = "Joints · IK / FK"; bl_category = "Tooner Rig"

    @classmethod
    def poll(cls, context):
        r = _active_rig(context)
        return r is not None and r.get("tooner_rig2")

    def draw(self, context):
        from . import ikfk as K
        L = self.layout; rig = _active_rig(context)
        ts = context.scene.tool_settings
        r = L.row(align=True)
        r.prop(ts, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        r.prop(rig, '["limits"]', text="Natural limits", slider=True)
        box = L.box(); box.label(text="IK / FK (0 = FK: turn each part · 1 = IK: drag the end)", icon="CON_KINEMATIC")
        rows = [("Right arm", "ik_arm.R", "hand_ik.R", "elbow_pole.R"), ("Left arm", "ik_arm.L", "hand_ik.L", "elbow_pole.L"),
                ("Right leg", "ik_leg.R", "foot_ik.R", "knee_pole.R"), ("Left leg", "ik_leg.L", "foot_ik.L", "knee_pole.L"),
                ("Spine + head", "ik_spine", "head_ik", None)]
        for label, prop, ctl, pole in rows:
            if prop not in rig:
                continue
            col = box.column(align=True)
            r = col.row(align=True)
            r.prop(rig, '["%s"]' % prop, text=label, slider=True)
            r = col.row(align=True)
            o = r.operator(TOONER_OT_ikfk.bl_idname, text="→ IK"); o.prop = prop; o.mode = "ik"
            o = r.operator(TOONER_OT_ikfk.bl_idname, text="→ FK"); o.prop = prop; o.mode = "fk"
            o = r.operator(TOONER_OT_ikfk.bl_idname, text="Pin", icon="PINNED"); o.prop = prop; o.mode = "pin"
            r.operator(TOONER_OT_pick_bone.bl_idname, text="", icon="RESTRICT_SELECT_OFF").bone = ctl
            if pole:
                r.operator(TOONER_OT_pick_bone.bl_idname, text="", icon="DECORATE_KEYFRAME").bone = pole
        box = L.box(); box.label(text="Joints: select · lock", icon="BONE_DATA")
        g = box.grid_flow(columns=2, align=True)
        for n in ("root", "pelvis", "hips", "chest", "neck", "head", "shoulder.R", "shoulder.L", "upper_arm.R", "upper_arm.L", "forearm.R", "forearm.L", "hand.R", "hand.L",
                  "thigh.R", "thigh.L", "shin.R", "shin.L", "foot.R", "foot.L"):
            if n not in rig.pose.bones:
                continue
            r = g.row(align=True)
            r.operator(TOONER_OT_pick_bone.bl_idname, text=n.replace("_", " ").replace(".R", " R").replace(".L", " L")).bone = n
            if n not in ("root", "pelvis"):
                lk = K.is_locked(rig, n)
                r.operator(TOONER_OT_joint_lock.bl_idname, text="", icon="LOCKED" if lk else "UNLOCKED", depress=lk).bone = n


class TOONER_PT_fx(_Panel, bpy.types.Panel):
    bl_label = "Effects: wobble · stretch · shake"; bl_category = "Tooner Anim"

    def draw(self, context):
        from . import fx as FX
        L = self.layout; s = context.scene.tooner
        ob = _fx_target(context)
        if not ob:
            L.label(text="Select a character or a face", icon="INFO"); return
        L.label(text="On: " + ob.name, icon="ARMATURE_DATA" if ob.type == "ARMATURE" else "OUTLINER_OB_GREASEPENCIL")
        if ob.type == "ARMATURE":
            L.prop_search(s, "fx_part", ob.data, "bones", text="Part")
        elif ob.type == "GREASEPENCIL":
            L.prop_search(s, "fx_part", ob.data, "layers", text="Part")
        r = L.row(align=True); r.prop(s, "fx_length")
        r = L.row(align=True)
        for k, t, ic in (("wobble", "Wobble", "FORCE_HARMONIC"), ("stretch", "Stretch", "FULLSCREEN_ENTER"), ("shake", "Shake", "FORCE_TURBULENCE")):
            r.operator(TOONER_OT_fx_add.bl_idname, text=t, icon=ic).kind = k
        for i, e in enumerate(ob.tooner_fx):
            box = L.box()
            r = box.row(align=True)
            r.prop(e, "enabled", text="")
            r.prop(e, "kind", text="")
            if ob.type == "ARMATURE":
                r.prop_search(e, "part", ob.data, "bones", text="")
            elif ob.type == "GREASEPENCIL":
                r.prop_search(e, "part", ob.data, "layers", text="")
            r.operator(TOONER_OT_fx_remove.bl_idname, text="", icon="X").index = i
            r = box.row(align=True); r.prop(e, "start"); r.prop(e, "length")
            col = box.column(align=True)
            col.prop(e, "amount", slider=True); col.prop(e, "speed"); col.prop(e, "fade", slider=True); col.prop(e, "ease_in")
            if e.kind == "shake":
                r = box.row(align=True); r.prop(e, "axis", expand=True); r.prop(e, "seed")
        box = L.box(); box.label(text="Presets", icon="PRESET")
        r = box.row(align=True); r.prop(s, "fx_preset", text="")
        r.operator(TOONER_OT_fx_preset.bl_idname, text="Add here", icon="IMPORT").save = False
        r = box.row(align=True); r.prop(s, "fx_preset_name", text="")
        r.operator(TOONER_OT_fx_preset.bl_idname, text="Save", icon="FILE_TICK").save = True


class TOONER_PT_quads(_Panel, bpy.types.Panel):
    bl_label = "Body parts (quad grids)"; bl_category = "Tooner Rig"; bl_options = {"DEFAULT_CLOSED"}

    @classmethod
    def poll(cls, context):
        return _active_rig(context) is not None

    def draw(self, context):
        L = self.layout; s = context.scene.tooner; rig = _active_rig(context)
        col = L.column(align=True)
        col.label(text="Every part: rectangles along it (Y rows) and across (X).")
        r = L.row(align=True)
        for m, t, ic in (("2d", "2D plane", "MESH_PLANE"), ("box", "Box", "MESH_CUBE"), ("tube", "Tube", "MESH_CYLINDER")):
            o = r.operator(TOONER_OT_quad.bl_idname, text=t, icon=ic); o.mode = m; o.part = ""
        L.prop(s, "tq_depth")
        for o in sorted([c for c in rig.children if c.type == "MESH" and c.get("tooner_part")], key=lambda c: c.name):
            if not o.get("tooner_quad"):
                continue
            box = L.box()
            r = box.row(align=True); r.label(text=str(o["tooner_part"]).replace("_", " ") + "  (%s)" % o.get("tq_mode", "2d"))
            r.operator(TOONER_OT_quad.bl_idname, text="", icon="FILE_REFRESH").part = o.name
            r = box.row(align=True); r.prop(o, '["tq_nx"]', text="X"); r.prop(o, '["tq_ny"]', text="Y")


class TOONER_PT_pieces(_Panel, bpy.types.Panel):
    bl_label = "Hands & feet (drawings)"; bl_category = "Tooner Rig"; bl_options = {"DEFAULT_CLOSED"}

    @classmethod
    def poll(cls, context):
        return _active_rig(context) is not None

    def draw(self, context):
        from . import endpieces as E, packs as K
        L = self.layout; rig = _active_rig(context)
        ps = E.pieces(rig)
        r = L.row(align=True)
        if not ps:
            r.operator(TOONER_OT_pieces.bl_idname, text="Add hands & feet", icon="ADD").remove = False
            L.label(text="Optional: drawings at the wrists / ankles you can swap.")
            return
        r.operator(TOONER_OT_pieces.bl_idname, text="Make again", icon="FILE_REFRESH").remove = False
        r.operator(TOONER_OT_pieces.bl_idname, text="Remove", icon="X").remove = True
        L.operator(TOONER_OT_piece_sheet.bl_idname, icon="IMPORT")
        L.prop(context.scene.tool_settings, "use_keyframe_insert_auto", text="Auto key", toggle=True, icon="REC")
        for o in sorted(ps, key=lambda o: o["tooner_piece"]):
            feat = E.PIECE_BONES[o["tooner_piece"]]
            box = L.box()
            r = box.row(align=True)
            r.label(text={"hand.R": "Right hand", "hand.L": "Left hand", "foot.R": "Right foot", "foot.L": "Left foot"}[o["tooner_piece"]])
            r.prop(o, "hide_viewport", text="", emboss=False); r.prop(o, "hide_render", text="", emboss=False)
            r = box.row(align=True)
            r.prop(o, '["follow"]', text="Follow wrist" if feat == "hands" else "Follow foot", slider=True)
            r.prop(o, '["face_camera"]', text="Face camera", slider=True)
            r = box.row(align=True); r.prop(o, '["piece_size"]', text="Size")
            r.prop(o, '["%s_rot"]' % feat, text="Turn")
            n = int(o.get("pack_%s_n" % feat, 0))
            cur = K.showing(o, feat)
            names = list(o.get("piece_names", [])) or [str(i) for i in range(n)]
            g = box.grid_flow(columns=4, align=True)
            for i in range(n):
                op = g.operator(TOONER_OT_piece_shape.bl_idname, text=names[i] if i < len(names) else str(i), depress=(i == cur))
                op.piece = o.name; op.index = i; op.both = False
            sets = E.pack_names(feat)
            if len(sets) > 1:
                r = box.row(align=True)
                for nm in sets:
                    op = r.operator(TOONER_OT_piece_pack.bl_idname, text=nm, depress=(nm == o.get("piece_pack")))
                    op.piece = o.name; op.pack = nm


class TOONER_PT_depth(_Panel, bpy.types.Panel):
    bl_label = "Depth & facing (no flat parts)"; bl_category = "Tooner Rig"

    @classmethod
    def poll(cls, context):
        return _active_rig(context) is not None

    def draw(self, context):
        L = self.layout; rig = _active_rig(context)
        gp = rig.get("look") == "gp"
        b = L.box(); b.label(text="Whole character", icon="ARMATURE_DATA")
        r = b.row(align=True)
        r.prop(rig, "tooner_face_camera", text="Face camera", slider=True)
        r.operator(TOONER_OT_face_cam_key.bl_idname, text="", icon="KEY_HLT")
        r = b.row(align=True)
        r.prop(rig, "tooner_gp_thickness", text="Overall depth", slider=True)
        if gp:
            r.prop(rig, "tooner_gp_spacing", text="Spacing")
            b.prop(rig, "tooner_gp_line", text="Lines", slider=True)
            b.row(align=True).prop(rig, "tooner_gp_order", expand=True)
        r = L.row(align=True)
        op = r.operator(TOONER_OT_depth_all.bl_idname, text="All on", icon="CHECKBOX_HLT"); op.on = True
        op = r.operator(TOONER_OT_depth_all.bl_idname, text="All off", icon="CHECKBOX_DEHLT"); op.on = False
        # body parts
        b = L.box(); b.label(text="Body parts" + (" (Grease Pencil)" if gp else " (mesh: depth = box)"), icon="MOD_SOLIDIFY")
        if gp:
            for o in sorted([c for c in rig.children if c.get("tooner_gp_part")], key=lambda c: c.name):
                r = b.row(align=True); r.label(text=str(o.get("tooner_part", o.name)).replace("_", " "))
                r.prop(o, "tooner_depth_on", text="Depth", toggle=True)
                sub = r.row(align=True); sub.active = o.tooner_depth_on; sub.prop(o, "tooner_depth_mul", text="")
                r.prop(o, "tooner_line_on", text="Line", toggle=True)
                sub = r.row(align=True); sub.active = o.tooner_line_on; sub.prop(o, "tooner_line_mul", text="")
        else:
            from . import gpchar
            for o in sorted(gpchar.mesh_parts(rig), key=lambda c: c.name):
                on = o.get("tq_mode") == "box"
                r = b.row(align=True); r.label(text=str(o.get("tooner_part", o.name)).replace("_", " "))
                op = r.operator(TOONER_OT_mesh_depth.bl_idname, text="Depth", depress=on); op.part = o.name; op.on = not on
                r.prop(o, "tooner_depth_mul", text="")
                op = r.operator(TOONER_OT_mesh_depth.bl_idname, text="", icon="FILE_REFRESH"); op.part = o.name; op.on = True
        # the face: every feature
        for face in [c for c in rig.children if c.get("tooner_face")]:
            b = L.box(); r = b.row(align=True); r.label(text="Face", icon="USER")
            r.prop(face, "tooner_depth_on", text="Depth", toggle=True)
            r.prop(face, "tooner_line_on", text="Line", toggle=True)
            r.prop(face, "tooner_line_mul", text="")
            r.prop(face, "tooner_cam_on", text="", icon="CAMERA_DATA", toggle=True)
            from . import gpchar
            col = b.column(align=True)
            for name, _layers in gpchar.face_groups():
                if "fd_on_" + name not in face:
                    continue
                r = col.row(align=True); r.label(text={"Mouth": "Mouth / lips"}.get(name, name))
                r.prop(face, '["fd_on_%s"]' % name, text="Depth", toggle=True)
                sub = r.row(align=True); sub.active = bool(face["fd_on_" + name]); sub.prop(face, '["fd_%s"]' % name, text="")
                r.prop(face, '["fl_on_%s"]' % name, text="Line", toggle=True)
                sub = r.row(align=True); sub.active = bool(face["fl_on_" + name]); sub.prop(face, '["fl_%s"]' % name, text="")
            if not any(("fd_on_" + n) in face for n, _l in gpchar.face_groups()):
                b.operator(TOONER_OT_depth_all.bl_idname, text="Add depth options to the face", icon="ADD").on = True
        # hands & feet drawings
        ps = [c for c in rig.children if c.get("tooner_piece")]
        if ps:
            b = L.box(); b.label(text="Hands & feet drawings", icon="VIEW_PAN")
            for o in sorted(ps, key=lambda c: c.name):
                r = b.row(align=True); r.label(text=o["tooner_piece"])
                r.prop(o, "tooner_depth_on", text="Depth", toggle=True)
                sub = r.row(align=True); sub.active = o.tooner_depth_on; sub.prop(o, "tooner_depth_mul", text="")
                r.prop(o, "tooner_line_on", text="Line", toggle=True)
                r.prop(o, "tooner_cam_on", text="", icon="CAMERA_DATA", toggle=True)


class TOONER_OT_mesh_depth(bpy.types.Operator):
    """Mesh look: give this part depth (rebuilt as a box with walls along its outline, Depth × Overall depth deep) or
    make it flat again"""
    bl_idname = "tooner.mesh_depth"; bl_label = "Mesh part depth"; bl_options = {"REGISTER", "UNDO"}
    part: StringProperty()
    on: BoolProperty(default=True)

    def execute(self, context):
        rig = _active_rig(context)
        ob = bpy.data.objects.get(self.part)
        if rig is None or ob is None:
            return {"CANCELLED"}
        from . import gpchar
        gpchar.mesh_depth(rig, [ob], self.on)
        return {"FINISHED"}


class TOONER_OT_depth_all(bpy.types.Operator):
    """Depth and line on (or off) for every part of the character: body parts, every face feature, hands & feet"""
    bl_idname = "tooner.depth_all"; bl_label = "All parts"; bl_options = {"REGISTER", "UNDO"}
    on: BoolProperty(default=True)

    def execute(self, context):
        rig = _active_rig(context)
        if rig is None:
            return {"CANCELLED"}
        from . import gpchar
        gpchar.lines(rig)
        for o in rig.children:
            if o.type == "GREASEPENCIL":
                o["_tooner_quiet"] = 1
                o.tooner_depth_on = self.on; o.tooner_line_on = self.on
                del o["_tooner_quiet"]
                if o.get("tooner_face"):
                    for n, _l in gpchar.face_groups():
                        if "fd_on_" + n in o:
                            o["fd_on_" + n] = self.on; o["fl_on_" + n] = self.on
                o.update_tag()
        if rig.get("look") == "gp":
            gpchar.layout_depth(rig)
        else:
            gpchar.mesh_depth(rig, None, self.on)
        return {"FINISHED"}


class TOONER_PT_bones(_Panel, bpy.types.Panel):
    bl_label = "Bones (any animal)"; bl_category = "Tooner Rig"; bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        rig = _active_rig(context)
        if not rig:
            L.label(text="Select a character", icon="INFO"); return
        col = L.column(align=True)
        col.label(text="Your own bones: add them in Edit bones, then")
        col.label(text="set the part to follow them and Re-bind.")
        L.operator(TOONER_OT_add_parts.bl_idname, icon="ADD")
        r = L.row(align=True); r.operator(TOONER_OT_chain.bl_idname, icon="BONE_DATA")
        r.operator(TOONER_OT_setup_finish.bl_idname, text="Re-bind", icon="FILE_REFRESH")
        box = L.box(); box.label(text="Skeleton templates (by part names)", icon="OUTLINER_OB_ARMATURE")
        g = box.grid_flow(columns=3, align=True)
        for k, (_w, desc) in R.CREATURES.items():
            g.operator(TOONER_OT_creature.bl_idname, text=k.title()).template = k
        box = L.box(); box.label(text="Parts and the bones they follow", icon="GROUP_BONE")
        for o in sorted([c for c in rig.children if c.type == "MESH" and c.get("tooner_part")], key=lambda c: c.name):
            r = box.row(align=True)
            r.label(text=str(o.get("tooner_part")).replace("_", " "))
            r.prop(o, "tooner_bind_as", text="")
            if o.tooner_bind_as in ("bone", "chain"):
                r.prop_search(o, "tooner_bone", rig.data, "bones", text="")
        box = L.box(); box.label(text="Swim / wave on chains", icon="MOD_WAVE")
        r = box.row(align=True); r.prop(s, "wave_amp"); r.prop(s, "wave_cycle"); r.prop(s, "wave_delay")
        box.operator(TOONER_OT_wave.bl_idname, text="Wave every chain", icon="PLAY").chain = ""


class TOONER_PT_poses(_Panel, bpy.types.Panel):
    bl_label = "Poses"; bl_category = "Tooner Pose"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        r = L.row(align=True); r.prop(s, "pose_cat", text=""); r.prop(s, "pose_filter", text="", icon="VIEWZOOM")
        found = P.find("poses", s.pose_cat, s.pose_filter)
        L.template_icon_view(s, "pose", show_labels=True, scale=5.0, scale_popup=4.0)
        L.label(text=s.pose if s.pose != "none" else "")
        if found:
            _picture_grid(L, "poses", found, s.pose, s.grid_page_p, "grid_page_p")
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
    bl_label = "In-between"; bl_category = "Tooner Pose"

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
    bl_label = "Animations"; bl_category = "Tooner Anim"

    def draw(self, context):
        L = self.layout; s = context.scene.tooner
        r = L.row(align=True); r.prop(s, "anim_cat", text=""); r.prop(s, "anim_filter", text="", icon="VIEWZOOM")
        found = P.find("animations", s.anim_cat, s.anim_filter)
        L.template_icon_view(s, "anim", show_labels=True, scale=5.0, scale_popup=4.0)
        L.label(text=s.anim if s.anim != "none" else "")
        if found:
            _picture_grid(L, "animations", found, s.anim, s.grid_page_a, "grid_page_a")
        L.prop(s, "speed")
        box = L.box(); box.label(text="Alive (breathing, sway)", icon="FORCE_HARMONIC")
        r = box.row(align=True); r.prop(s, "life_strength", slider=True); r.prop(s, "life_speed")
        r = box.row(align=True); r.operator(TOONER_OT_life.bl_idname, text="Make alive", icon="PLAY").remove = False
        r.operator(TOONER_OT_life.bl_idname, text="Remove", icon="X").remove = True
        box = L.box(); box.label(text="Walk along a path", icon="CURVE_PATH")
        box.operator(TOONER_OT_make_path.bl_idname, icon="CURVE_BEZCURVE")
        box.prop(s, "path_anim"); r = box.row(align=True); r.prop(s, "path_speed"); r.prop(s, "path_turn")
        box.operator(TOONER_OT_walk_path.bl_idname, icon="ANIM")
        box = L.box()
        r = box.row(align=True); r.prop(s, "anim_layer", toggle=True, icon="NLA")
        if s.anim_layer:
            r.prop(s, "layer_blend", text="")
            r = box.row(align=True); r.prop(s, "layer_influence", slider=True)
            r = box.row(align=True); r.prop(s, "layer_in"); r.prop(s, "layer_out")
        box.operator(TOONER_OT_apply_anim.bl_idname, icon="ACTION")
        rig = _active_rig(context)
        if rig:
            from . import layers as LY
            for t in LY.layers(rig):
                st = t.strips[0] if len(t.strips) else None
                r = box.row(align=True)
                r.prop(t, "mute", text="", icon="HIDE_ON" if t.mute else "HIDE_OFF", emboss=False)
                r.label(text=t.name[len(LY.PREFIX):])
                if st:
                    r.prop(st, "influence", text="", slider=True)
                    r.prop(st, "blend_type", text="")
                r.operator(TOONER_OT_layer_remove.bl_idname, text="", icon="X").name = t.name
        box = L.box(); box.label(text="Save my keys as a preset")
        box.prop(s, "rec_name"); box.operator(TOONER_OT_save_anim.bl_idname, icon="FILE_TICK")
        L.operator(TOONER_OT_open_library.bl_idname, icon="FILE_FOLDER")


CLASSES = (ToonerSettings, TOONER_OT_face_cam_key, TOONER_OT_pieces, TOONER_OT_piece_shape, TOONER_OT_piece_sheet, TOONER_OT_piece_pack, TOONER_OT_fx_add, TOONER_OT_fx_remove, TOONER_OT_fx_preset, TOONER_OT_quad, TOONER_OT_ikfk, TOONER_OT_joint_lock, TOONER_OT_pick_bone, TOONER_OT_hold, TOONER_OT_add_parts, TOONER_OT_chain, TOONER_OT_creature, TOONER_OT_wave, TOONER_OT_setup_start, TOONER_OT_setup_edit, TOONER_OT_setup_finish, TOONER_OT_look, TOONER_OT_pick, TOONER_OT_page, TOONER_OT_default_character, TOONER_OT_life, TOONER_OT_make_path, TOONER_OT_walk_path, TOONER_OT_import_svg, TOONER_OT_apply_pose, TOONER_OT_save_pose, TOONER_OT_reset_pose, TOONER_OT_apply_anim,
           TOONER_OT_layer_remove, TOONER_OT_save_anim, TOONER_OT_open_library, TOONER_OT_key_style, TOONER_PT_character, TOONER_PT_depth, TOONER_OT_depth_all, TOONER_OT_mesh_depth, TOONER_PT_rig2, TOONER_PT_pieces, TOONER_PT_quads, TOONER_PT_bones, TOONER_PT_poses, TOONER_PT_inbetween, TOONER_PT_anims, TOONER_PT_hold, TOONER_PT_fx)


def menu_import(self, context):
    self.layout.operator(TOONER_OT_import_svg.bl_idname, text="Tooner character (.svg)")


def _free_previews():
    import bpy.utils.previews
    for pc in _PREV.values():
        bpy.utils.previews.remove(pc)
    _PREV.clear()


def _gp_depth_update(self, context):
    from . import gpchar
    gpchar.layout_depth(self)


def _depth_mul_update(self, context):
    if self.get("_tooner_quiet"):
        return
    from . import gpchar
    r = self
    while r is not None and r.type != "ARMATURE":
        r = r.parent
    if r is not None and r.get("look") == "gp":
        gpchar.layout_depth(r)


def _lines_update(self, context):
    for o in self.children:
        o.update_tag()
    self.update_tag()


def _tag_update(self, context):
    self.update_tag()


def _cam_on_update(self, context):
    from . import gpchar
    gpchar.part_face_camera(self)


def _face_cam_update(self, context):
    from . import gpchar
    gpchar.face_camera(self)


def _gp_order_update(self, context):
    from . import gpchar
    gpchar.set_stroke_order(self, self.tooner_gp_order)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.tooner = PointerProperty(type=ToonerSettings)
    bpy.types.Object.tooner_bind_as = EnumProperty(name="Follows", items=R.ASSIGN, default="auto",
                                                    description="Which body part this drawing part moves with (Finish / Re-bind to apply)")
    bpy.types.Object.tooner_bone = StringProperty(name="Bone", default="", description="The bone (or the chain's name) this part follows (Re-bind to apply)")
    from . import gpchar as _G
    bpy.types.Object.tooner_gp_thickness = FloatProperty(
        name="Overall depth", default=1.0, min=0.0, max=3.0,
        description="Grease Pencil look: extra slab thickness for filled parts (share of their narrow side), 0 = off (lines keep their own stroke width)",
        update=_gp_depth_update)
    bpy.types.Object.tooner_gp_spacing = FloatProperty(
        name="Spacing", default=0.006, min=0.0, max=0.3, unit="LENGTH",
        description="Grease Pencil look: the gap between parts, front to back",
        update=_gp_depth_update)
    bpy.types.Object.tooner_gp_line = FloatProperty(
        name="Lines", default=1.0, min=0.0, max=6.0,
        description="Grease Pencil look: width of every line of the character (wider lines keep their width when the view turns)",
        update=_lines_update)
    bpy.types.Object.tooner_depth_mul = FloatProperty(
        name="Depth", default=0.3, min=0.0, max=2.0,
        description="How deep this part is (share of its narrow side), × Overall depth", update=_depth_mul_update)
    bpy.types.Object.tooner_line_mul = FloatProperty(
        name="Line", default=1.0, min=0.0, max=6.0, description="This part's line width × the character's Lines",
        update=_tag_update)
    bpy.types.Object.tooner_depth_on = BoolProperty(name="Depth", default=True,
                                                    description="This part has depth (thickness)", update=_depth_mul_update)
    bpy.types.Object.tooner_line_on = BoolProperty(name="Line", default=True,
                                                   description="This part's lines follow the Lines width (off: as drawn)", update=_tag_update)
    bpy.types.Object.tooner_cam_on = BoolProperty(name="Face camera", default=False,
                                                  description="This part turns to face the camera on its own", update=_cam_on_update)
    bpy.types.Object.tooner_face_camera = FloatProperty(
        name="Face camera", default=0.0, min=0.0, max=1.0,
        description="The character turns to face the camera (0 = stays put, 1 = always faces it): never seen edge-on. Keyable",
        update=_face_cam_update)
    bpy.types.Object.tooner_gp_order = EnumProperty(
        name="Stroke order", default="2D",
        items=[("2D", "2D order", "Drawing order: no flicker when the camera moves (best for the cartoon look)"),
               ("3D", "3D location", "True 3D location of every stroke")],
        update=_gp_order_update)
    bpy.types.TOPBAR_MT_file_import.append(menu_import)


def unregister():
    _free_previews()
    bpy.types.TOPBAR_MT_file_import.remove(menu_import)
    del bpy.types.Scene.tooner
    del bpy.types.Object.tooner_bind_as
    del bpy.types.Object.tooner_bone
    for n in ("tooner_gp_thickness", "tooner_gp_spacing", "tooner_gp_order", "tooner_gp_line", "tooner_depth_mul",
              "tooner_line_mul", "tooner_face_camera", "tooner_depth_on", "tooner_line_on", "tooner_cam_on"):
        if hasattr(bpy.types.Object, n):
            delattr(bpy.types.Object, n)
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)

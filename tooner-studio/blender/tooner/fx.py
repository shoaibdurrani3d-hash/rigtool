# Tooner effects: wobble, stretch, shake (shiver) on any body part (bone) or face part (Grease Pencil layer), at any
# point of a pose, animation or expression — each one a short, fading effect from a start frame for some frames.
#
# Effects sit on top of the keys (F-curve modifiers limited to their frames, fading in and out), so they never touch
# your keys: change a slider and the effect changes at once (live), mute or remove it any time. Several can overlap.
#   wobble  : the part swings back and forth and settles (jelly)
#   stretch : the part stretches along itself and squashes back (volume kept), and settles
#   shake   : the part shivers: jittering position and / or size (cold, fear, rage, impact)
# Presets: save the effects of a character (their parts, timing and settings) and use them again anywhere.
import json
import math
import os

import bpy

TAG = "TFX:"
KINDS = [("wobble", "Wobble", "Swings back and forth and settles"), ("stretch", "Stretch", "Stretches and squashes, settles"),
         ("shake", "Shake", "Shivers (position and size jitter)")]


def _fps():
    sc = bpy.context.scene
    return sc.render.fps / sc.render.fps_base


def targets(ob):
    """parts an effect can go on: bones of a character, layers of a face"""
    if ob is None:
        return []
    if ob.type == "ARMATURE":
        return [b.name for b in ob.data.bones if not b.name.startswith(("hose", "elbow_ref"))]
    if ob.type == "GREASEPENCIL":
        return [L.name for L in ob.data.layers if not L.name.startswith("_")]
    return ["(object)"]


def _channels(ob, part, kind, axis):
    """(id, data path, index, owner for keyframe_insert, prop) for the channels an effect drives"""
    if ob.type == "ARMATURE":
        pb = ob.pose.bones[part]
        pb.rotation_mode = "XYZ"
        base = 'pose.bones["%s"].' % part
        if kind == "wobble":
            return [(ob, base + "rotation_euler", 2, pb, "rotation_euler")]
        if kind == "stretch":
            return [(ob, base + "scale", i, pb, "scale") for i in (1, 0, 2)]
        out = []
        if axis in ("pos", "both"):
            out += [(ob, base + "location", i, pb, "location") for i in (0, 2)]
        if axis in ("size", "both"):
            out += [(ob, base + "scale", i, pb, "scale") for i in (0, 1, 2)]
        return out
    if ob.type == "GREASEPENCIL":
        L = ob.data.layers[part]
        base = 'layers["%s"].' % part
        if kind == "wobble":
            return [(ob.data, base + "rotation", 1, L, "rotation")]
        if kind == "stretch":
            return [(ob.data, base + "scale", i, L, "scale") for i in (2, 0)]
        out = []
        if axis in ("pos", "both"):
            out += [(ob.data, base + "translation", i, L, "translation") for i in (0, 2)]
        if axis in ("size", "both"):
            out += [(ob.data, base + "scale", i, L, "scale") for i in (0, 2)]
        return out
    if kind == "wobble":
        return [(ob, "rotation_euler", 1, ob, "rotation_euler")]
    if kind == "stretch":
        return [(ob, "scale", i, ob, "scale") for i in (2, 0)]
    return [(ob, "location", i, ob, "location") for i in (0, 2)]


def _fcurve(idd, path, index, owner, prop, frame):
    from .compat import fcurves_of
    for fc in fcurves_of(idd):
        if fc.data_path == path and fc.array_index == index:
            return fc
    owner.keyframe_insert(prop, index=index, frame=frame)
    for fc in fcurves_of(idd):
        if fc.data_path == path and fc.array_index == index:
            return fc
    return None


def clear_mods(ob, ident=None):
    from .compat import fcurves_of
    for idd in {ob, getattr(ob, "data", None)} - {None}:
        for fc in fcurves_of(idd):
            for m in list(fc.modifiers):
                if m.name.startswith(TAG) and (ident is None or m.name == TAG + ident):
                    fc.modifiers.remove(m)


def apply(ob):
    """(re)build every effect of an object from its list (called whenever a setting changes)"""
    if ob is None or not hasattr(ob, "tooner_fx"):
        return
    clear_mods(ob)
    fps = _fps()
    for i, e in enumerate(ob.tooner_fx):
        if not e.enabled or e.part not in targets(ob) + ["(object)"]:
            continue
        ident = "%d" % i
        start, end = e.start, e.start + max(2, e.length)
        fade = max(0.0, (end - start) * e.fade)
        size_k = 0.25 if ob.type == "GREASEPENCIL" else 1.0
        for j, (idd, path, index, owner, prop) in enumerate(_channels(ob, e.part, e.kind, e.axis)):
            fc = _fcurve(idd, path, index, owner, prop, start)
            if fc is None:
                continue
            if e.kind == "shake":
                m = fc.modifiers.new("NOISE")
                is_scale = path.endswith("scale")
                m.strength = e.amount * (0.6 if is_scale else 0.04 * size_k) * 2
                m.scale = max(0.5, fps / max(0.1, e.speed) / 4)
                m.phase = (e.seed * 13.7 + j * 7.1) % 100
                m.offset = 0
                m.blend_type = "ADD"
            else:
                m = fc.modifiers.new("FNGENERATOR")
                m.function_type = "SIN"
                m.use_additive = True
                if e.kind == "wobble":
                    amp = math.radians(e.amount * 25.0)
                else:
                    sgn = 1.0 if j == 0 else -0.5          # along +, across − (volume kept)
                    amp = e.amount * 0.35 * sgn
                m.amplitude = amp
                m.phase_multiplier = 2 * math.pi * e.speed / fps
                m.phase_offset = -start * m.phase_multiplier
            m.name = TAG + ident
            m.use_restricted_range = True
            m.frame_start, m.frame_end = start, end
            m.blend_in = min(e.ease_in, (end - start) / 2)
            m.blend_out = min(fade, (end - start) - m.blend_in)
    ob.update_tag()
    bpy.context.view_layer.update()


def _upd(self, context):
    ob = self.id_data
    apply(ob)


class ToonerFX(bpy.types.PropertyGroup):
    enabled: bpy.props.BoolProperty(name="On", default=True, update=_upd)
    part: bpy.props.StringProperty(name="Part", update=_upd)
    kind: bpy.props.EnumProperty(name="Effect", items=KINDS, update=_upd)
    axis: bpy.props.EnumProperty(name="Shake", items=[("pos", "Position", ""), ("size", "Size", ""), ("both", "Both", "")], default="both", update=_upd)
    start: bpy.props.IntProperty(name="Start", default=1, update=_upd, description="First frame of the effect")
    length: bpy.props.IntProperty(name="Frames", default=24, min=2, max=2000, update=_upd)
    amount: bpy.props.FloatProperty(name="Amount", default=0.5, min=0.0, soft_max=2.0, update=_upd)
    speed: bpy.props.FloatProperty(name="Speed", default=3.0, min=0.1, max=40.0, update=_upd, description="Swings / shivers per second")
    fade: bpy.props.FloatProperty(name="Settle", default=0.8, min=0.0, max=1.0, subtype="FACTOR", update=_upd, description="How much of it dies away (settling)")
    ease_in: bpy.props.FloatProperty(name="Ease in", default=1.0, min=0.0, max=100.0, update=_upd, description="Frames to grow in")
    seed: bpy.props.IntProperty(name="Seed", default=1, min=0, update=_upd)


def add(ob, part, kind, start, length=24, **kw):
    e = ob.tooner_fx.add()
    e.part = part; e.kind = kind; e.start = int(start); e.length = int(length)
    for k, v in kw.items():
        setattr(e, k, v)
    apply(ob)
    return e


def remove(ob, index):
    ob.tooner_fx.remove(index)
    apply(ob)


# ---------------------------------------------------------------- presets
FIELDS = ("part", "kind", "axis", "start", "length", "amount", "speed", "fade", "ease_in", "seed", "enabled")


def preset_dir():
    from .poses import user_library
    d = os.path.join(user_library(), "effects")
    os.makedirs(d, exist_ok=True)
    return d


_WROTE = []


def list_presets():
    if not _WROTE:
        _WROTE.append(1)
        try:
            write_builtin()
        except OSError:
            pass
    try:
        return sorted(f[:-5] for f in os.listdir(preset_dir()) if f.endswith(".json"))
    except OSError:
        return []


def save_preset(ob, name, frame0=None):
    """the object's effects, timed from the first one (or frame0), as a reusable preset"""
    items = [{k: getattr(e, k) for k in FIELDS} for e in ob.tooner_fx]
    if not items:
        return None
    t0 = frame0 if frame0 is not None else min(i["start"] for i in items)
    for i in items:
        i["start"] -= t0
    path = os.path.join(preset_dir(), bpy.path.clean_name(name) + ".json")
    with open(path, "w") as f:
        json.dump({"name": name, "effects": items}, f, indent=1)
    return path


def load_preset(ob, name, start, part=None):
    """add a preset's effects to an object from `start` (part: put them all on this part instead)"""
    with open(os.path.join(preset_dir(), bpy.path.clean_name(name) + ".json")) as f:
        data = json.load(f)
    have = targets(ob)
    for i in data["effects"]:
        e = ob.tooner_fx.add()
        for k in FIELDS:
            if k in i:
                setattr(e, k, i[k])
        e.start = int(start + i.get("start", 0))
        if part or e.part not in have:
            e.part = part or (have[0] if have else "(object)")
    apply(ob)


BUILTIN = {   # presets that ship with the add-on
    "Jelly landing": [{"kind": "stretch", "start": 0, "length": 18, "amount": 0.6, "speed": 4, "fade": 0.9},
                      {"kind": "wobble", "start": 2, "length": 24, "amount": 0.5, "speed": 3, "fade": 0.9}],
    "Cold shiver": [{"kind": "shake", "start": 0, "length": 48, "amount": 0.4, "speed": 14, "fade": 0.3, "axis": "both"}],
    "Rage tremble": [{"kind": "shake", "start": 0, "length": 36, "amount": 0.8, "speed": 18, "fade": 0.4, "axis": "pos"}],
    "Boing": [{"kind": "stretch", "start": 0, "length": 30, "amount": 1.0, "speed": 3, "fade": 1.0}],
    "Wiggle": [{"kind": "wobble", "start": 0, "length": 30, "amount": 0.8, "speed": 5, "fade": 0.7}],
}


def write_builtin():
    d = preset_dir()
    for n, items in BUILTIN.items():
        p = os.path.join(d, n + ".json")
        if not os.path.exists(p):
            with open(p, "w") as f:
                json.dump({"name": n, "effects": items}, f, indent=1)


def register():
    bpy.utils.register_class(ToonerFX)
    bpy.types.Object.tooner_fx = bpy.props.CollectionProperty(type=ToonerFX)


def unregister():
    del bpy.types.Object.tooner_fx
    bpy.utils.unregister_class(ToonerFX)

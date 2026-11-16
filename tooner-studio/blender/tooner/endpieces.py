# Tooner: hands and feet as swappable drawings ("pieces"), optional on any character.
#
# Each piece is a small Grease Pencil drawing pinned to its wrist / ankle, with the same pack system as the eyes and
# lips: a sheet of drawings (built in: Cartoon hands and feet; or your own SVG / PSD / image sheet), a slider that
# morphs from one drawing to the next, keyable. Options per piece:
#   Follow  : 1 = it turns with the wrist / foot, 0 = it stays upright
#   Camera  : 1 = it always faces the camera (handy when the camera moves round), 0 = it stays in the character's plane
#   Size    : how big
# The right hand / foot is the left one mirrored (draw your sheet for the left: thumb and toes pointing right).
import bpy

from . import packs as K

PIECE_BONES = {"hand.R": "hands", "hand.L": "hands", "foot.R": "feet", "foot.L": "feet"}
DEFAULT_PACK = "Cartoon"


def piece_name(rig, bone):
    return "%s_%s" % (rig.get("tooner_character", rig.name), bone.replace(".", "_"))


def pieces(rig):
    return [o for o in rig.children if o.get("tooner_piece")]


def _prop(ob, name, val, lo, hi, desc):
    if name not in ob:
        ob[name] = val
    ob.id_properties_ui(name).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)


def _driver(owner, path, ob, prop, expr="v", index=-1):
    fc = owner.driver_add(path, index) if index >= 0 else owner.driver_add(path)
    d = fc.driver; d.type = "SCRIPTED"
    for v in list(d.variables):
        d.variables.remove(v)
    v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % prop
    d.expression = expr


def add_piece(rig, bone, pack=None, index=0, size=None):
    """a hand / foot drawing at a wrist / ankle (made again if there is one)"""
    feature = PIECE_BONES[bone]
    if bone not in rig.data.bones:
        raise ValueError("%s has no %s bone" % (rig.name, bone))
    name = piece_name(rig, bone)
    old = bpy.data.objects.get(name)
    if old:
        gp_old = old.data
        bpy.data.objects.remove(old)
        if gp_old.users == 0:
            bpy.data.grease_pencils.remove(gp_old)
    h = float(rig.get("tooner_height", 1.3))
    size = size or h * (0.2 if feature == "hands" else 0.22)
    gp = bpy.data.grease_pencils.new(name)
    gp.stroke_depth_order = "2D"
    ob = bpy.data.objects.new(name, gp)
    (rig.users_collection[0] if rig.users_collection else bpy.context.scene.collection).objects.link(ob)
    ob["tooner_piece"] = bone
    ob["tooner_face_size"] = size
    ob.use_grease_pencil_lights = False
    ob.parent = rig
    side = bone[-1]
    # the drawings are made for the left side (thumb / toes to the picture's right): the right side is mirrored
    ob.scale = (-1.0 if side == "R" else 1.0, 1.0, 1.0)
    K.apply_pack(ob, pack or DEFAULT_PACK, feature)
    if index:
        K.switch(ob, feature, index)
    _prop(ob, "follow", 1.0, 0.0, 1.0, "1: turns with the wrist / foot · 0: stays upright")
    _prop(ob, "face_camera", 0.0, 0.0, 1.0, "1: always faces the camera · 0: stays in the character's plane")
    _prop(ob, "piece_size", 1.0, 0.05, 5.0, "Size of the hand / foot")
    # pinned to the joint, a touch in front of the arm / leg (toward the camera)
    ob.location = (0.0, -0.012 * h, 0.0)
    c = ob.constraints.new("COPY_LOCATION"); c.name = "Tooner pin"
    c.target = rig; c.subtarget = bone; c.head_tail = 0.0; c.use_offset = True
    # faces the camera (when wanted)
    cam = bpy.context.scene.camera
    if cam:
        ct = ob.constraints.new("TRACK_TO"); ct.name = "Tooner face camera"
        ct.target = cam; ct.track_axis = "TRACK_NEGATIVE_Y"; ct.up_axis = "UP_Z"
        _driver(ct, "influence", ob, "face_camera")
    # turns with the wrist / foot: aims along the bone, turning about the axis toward the camera
    lt = ob.constraints.new("LOCKED_TRACK"); lt.name = "Tooner follow"
    lt.target = rig; lt.subtarget = bone; lt.head_tail = 1.0
    lt.lock_axis = "LOCK_Y"
    if feature == "hands":
        lt.track_axis = "TRACK_NEGATIVE_Z"                       # fingers point down the hand bone
    else:
        lt.track_axis = "TRACK_X" if side == "L" else "TRACK_NEGATIVE_X"   # toes along the foot bone
    _driver(lt, "influence", ob, "follow")
    for i in range(3):
        _driver(ob, "scale", ob, "piece_size", ("v * -1" if (i == 0 and side == "R") else "v"), index=i)
    ob["piece_pack"] = pack or DEFAULT_PACK
    _names(ob, feature)
    from . import gpchar
    if gpchar.gp_parts(rig):
        gpchar.place_attached(rig)              # sits on its limb's front in the Grease Pencil look
    if rig.get("tooner_toon"):
        from . import toonlight
        toonlight.apply_gp(rig, ob)
    return ob


def _names(ob, feature):
    try:
        pk = K.load_pack(ob["piece_pack"], feature)
        ob["piece_names"] = list(pk.get("names") or [str(i) for i in range(len(pk["shapes"]))])
    except (KeyError, OSError, ValueError):
        ob["piece_names"] = []


def add_all(rig, which=("hand.R", "hand.L", "foot.R", "foot.L"), hand_pack=None, foot_pack=None):
    out = []
    for b in which:
        if b in rig.data.bones:
            out.append(add_piece(rig, b, hand_pack if b.startswith("hand") else foot_pack))
    rig["tooner_pieces"] = 1
    return out


def remove_all(rig):
    for o in pieces(rig):
        gp = o.data
        bpy.data.objects.remove(o)
        if gp.users == 0:
            bpy.data.grease_pencils.remove(gp)
    if "tooner_pieces" in rig:
        del rig["tooner_pieces"]


def set_shape(ob, index, frame=None, frames=3, style="snappy"):
    feature = PIECE_BONES[ob["tooner_piece"]]
    K.switch(ob, feature, index, frame, frames, {"style": style, "amount": 0.4})


def set_pack(ob, pack):
    feature = PIECE_BONES[ob["tooner_piece"]]
    K.apply_pack(ob, pack, feature)
    ob["piece_pack"] = pack
    _names(ob, feature)


def pack_names(feature):
    return [n for n, f in K.list_packs().items() if feature in f]

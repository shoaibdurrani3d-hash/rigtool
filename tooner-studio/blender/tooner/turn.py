# Tooner: 2D head turn. One keyable slider (Turn: -1 looks to the picture's left … +1 to its right) slides each face
# feature across the head by its own depth — the nose most, eyes and mouth a bit less, brows, hair, and the ears the
# other way (they are behind) — and narrows the eyes, brows and mouth as they go round: a flat face that turns.
# The feature list sets which parts take part and how far each one goes; Squash sets the narrowing.
import bpy

FEATURES = [   # (name, default depth, layers)
    ("Nose", 1.0, ["nose", "pk_nose_color", "pk_nose_ink", "pk_nose_hole", "pk_nose_inner", "pk_nose_hole2"]),
    ("Eyes", 0.7, ["eye_white", "iris", "pupil", "highlight", "lid_lo", "lid_up",
                   "pk_eyes_color", "pk_eyes_ink", "pk_eyes_hole", "pk_eyes_inner", "pk_eyes_hole2"]),
    ("Brows", 0.75, ["brow", "pk_brows_color", "pk_brows_ink", "pk_brows_hole", "pk_brows_inner", "pk_brows_hole2"]),
    ("Mouth", 0.8, ["lips", "mouth_inside", "tongue", "teeth_lo", "teeth_up", "mouth_line", "folds",
                    "pk_mouth_color", "pk_mouth_ink", "pk_mouth_hole", "pk_mouth_inner", "pk_mouth_hole2"]),
    ("Ears", -0.3, ["ears", "pk_ears_color", "pk_ears_ink", "pk_ears_hole", "pk_ears_inner", "pk_ears_hole2"]),
    ("Hair", 0.3, ["pk_hair_color", "pk_hair_ink", "pk_hair_hole", "pk_hair_inner", "pk_hair_hole2"]),
]
SQUASH = {"Eyes", "Brows", "Mouth", "Nose"}


def _prop(ob, name, val, lo, hi, desc):
    if name not in ob:
        ob[name] = val
    elif isinstance(val, float) and not isinstance(ob[name], float):
        ob[name] = float(ob[name])          # a value typed in as a whole number stays a slider
    ob.id_properties_ui(name).update(min=lo, max=hi, soft_min=lo, soft_max=hi, description=desc)


def setup(face):
    """the turn slider and its feature list on a face (safe to run again)"""
    gp = face.data
    size = float(face.get("tooner_face_size", 0.3))
    # drivers left on layers that are gone (a pack was swapped): drop them
    if gp.animation_data:
        for fc in list(gp.animation_data.drivers):
            if fc.data_path.startswith('layers["'):
                ln = fc.data_path.split('"')[1]
                if ln not in gp.layers:
                    gp.animation_data.drivers.remove(fc)
    _prop(face, "turn", 0.0, -2.0, 2.0, "Head turn: -1 to the picture's left … +1 to its right (keyable)")
    _prop(face, "turn_amount", 0.35, 0.0, 2.0, "How far the features slide (head sizes) at a full turn")
    _prop(face, "turn_squash", 0.25, 0.0, 1.0, "How much the eyes, brows and mouth narrow as the head turns")
    for name, depth, layers in FEATURES:
        _prop(face, "turn_" + name, depth, -2.0, 2.0, "%s: how far it slides (1 = like the nose, negative = the other way)" % name)
        _prop(face, "turn_on_" + name, 1, 0, 1, "%s takes part in the head turn" % name)
        for ln in layers:
            L = gp.layers.get(ln)
            if not L:
                continue
            path = 'layers["%s"].translation' % ln
            if gp.animation_data:
                old = gp.animation_data.drivers.find(path, index=0)
                if old:
                    gp.animation_data.drivers.remove(old)
            fc = gp.driver_add(path, 0)
            d = fc.driver; d.type = "SCRIPTED"
            for vn, prop in (("t", "turn"), ("a", "turn_amount"), ("k", "turn_" + name), ("o", "turn_on_" + name)):
                v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = face; v.targets[0].data_path = '["%s"]' % prop
            d.expression = "t * a * k * o * %.6f" % size
            if name in SQUASH:
                path = 'layers["%s"].scale' % ln
                if gp.animation_data:
                    old = gp.animation_data.drivers.find(path, index=0)
                    if old:
                        gp.animation_data.drivers.remove(old)
                fc = gp.driver_add(path, 0)
                d = fc.driver; d.type = "SCRIPTED"
                for vn, prop in (("t", "turn"), ("s", "turn_squash"), ("o", "turn_on_" + name)):
                    v = d.variables.new(); v.name = vn; v.type = "SINGLE_PROP"; v.targets[0].id = face; v.targets[0].data_path = '["%s"]' % prop
                d.expression = "1 - min(abs(t), 1) * s * o"
    face["tooner_turn"] = 1
    face.update_tag()


def key(face, frame=None):
    face.keyframe_insert('["turn"]', frame=frame if frame is not None else bpy.context.scene.frame_current)

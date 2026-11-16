# Stage 15A tests (bpy): default character, several characters, lighter rigs, hair layers, part toggles, pack face
# (blink / look / turn), raw-sheet packs, alive idle, walking along a path.
import os, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as _R
_R.DEFAULT_CHARACTER = DATA_TOONIE = os.path.join(HERE, "data", "toonie.svg")   # these tests use the earlier default (Toonie)
from tooner import packs as K, life, poses as P, rig as R

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); a = bpy.context.view_layer.objects.active
parts = sorted(str(o.get("tooner_part")) for o in a.children if o.type == "MESH")
ok(a.get("tooner_character") and parts == ["hair_back", "hair_front", "head", "left_arm", "left_leg", "right_arm", "right_leg", "torso"],
   "default character, one mesh per part: " + ", ".join(parts))
hose = next(o for o in a.children if o.name.endswith("_hose"))
ok(hose.hide_viewport, "bendy-limb helper rig hidden (no bone boxes)")
face = next(o for o in bpy.data.objects if o.get("tooner_face") and o.parent == a)
ok(face.get("pack_eyes") == "Doodle" and face.get("pack_mouth") == "Doodle", "a new face starts with the Doodle pack")
bpy.context.view_layer.update()
hf = next(o for o in a.children if o.get("tooner_part") == "hair_front")
face_y = face.matrix_world.translation.y
hf_y = min((hf.matrix_world @ v.co).y for v in hf.data.vertices)
ok(hf_y < face_y, "hair front is in front of the face (%.3f < %.3f)" % (hf_y, face_y))
# a second character, and importing after materials were deleted
bpy.ops.tooner.default_character(); b = bpy.context.view_layer.objects.active
ok(b != a and abs(b.location.x - a.location.x) > 0.5, "a second character stands beside the first")
for m in list(bpy.data.materials):
    if m.users == 0:
        bpy.data.materials.remove(m)
for o in list(b.children_recursive):
    bpy.data.objects.remove(o)
bpy.data.objects.remove(b)
for m in list(bpy.data.materials):
    if m.users == 0:
        bpy.data.materials.remove(m)
try:
    bpy.ops.tooner.import_svg(filepath=os.path.join(HERE, "..", "examples", "assets", "rusty_rig.svg")); c = bpy.context.view_layer.objects.active
    ok(c.get("tooner_character") and len([o for o in c.children if o.type == "MESH"]) == 7, "import again after deleting a character (no material error); 7 meshes")
except Exception as e:
    ok(False, "import again after deleting a character: %s" % e)

# pack face: blink, look, turn
def pts(layer):
    face.update_tag(); bpy.context.view_layer.update()
    e = face.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(p.position) for s in e.data.layers[layer].frames[0].drawing.strokes for p in s.points])
face["eyes_a"] = face["eyes_b"] = 19; face["eyes_t"] = 1.0
open_ = pts("pk_eyes_ink")
face["f_blink_L"] = face["f_blink_R"] = 1.0; shut = pts("pk_eyes_ink")
ok(np.ptp(shut[:, 2]) < np.ptp(open_[:, 2]) * 0.7, "blink closes the pack eyes (height %.3f -> %.3f)" % (np.ptp(open_[:, 2]), np.ptp(shut[:, 2])))
face["f_blink_L"] = face["f_blink_R"] = 0.0
face["f_look_x"] = 1.0; look = pts("pk_eyes_ink"); face["f_look_x"] = 0.0
ok(look[:, 0].mean() > open_[:, 0].mean() + 0.003, "look moves the pupils")
face["eyes_rot"] = 0.4; turned = pts("pk_eyes_ink"); face["eyes_rot"] = 0.0
ok(np.abs(turned - open_).max() > 0.005, "pack turn (rotation) works")
# raw sheet packs: a folder with eyes.svg is listed and traced on first use
user = os.path.join(P.user_library(), "face_packs", "TestRaw")
shutil.rmtree(user, ignore_errors=True); os.makedirs(user)
shutil.copy(os.path.join(os.path.dirname(K.__file__), "library", "face_packs", "_template", "eyes.svg"), os.path.join(user, "eyes.svg"))
shutil.copy(os.path.join(os.path.dirname(K.__file__), "library", "face_packs", "_template", "pack.json"), os.path.join(user, "pack.json"))
ok("TestRaw" in K.list_packs() and "_template" not in K.list_packs(), "a folder with a raw sheet shows up as a pack (the template does not)")
pk = K.load_pack("TestRaw", "eyes")
ok(len(pk["shapes"]) == 3 and os.path.isfile(os.path.join(user, "eyes.json")), "traced on first use (3 drawings) and saved")
K.apply_pack(face, "TestRaw", "eyes")
ok(face.get("pack_eyes") == "TestRaw" and face.data.layers.get("pk_eyes_ink"), "the traced pack goes on the face")
shutil.rmtree(user, ignore_errors=True)
ok("nose" in K.FEATURES and "hair" in K.FEATURES and K.PLACE["ears"], "nose, brows, ears and hair packs supported")
# part toggles
from tooner import ui_face
bpy.context.view_layer.objects.active = face
was = face.data.layers["nose"].hide
bpy.ops.tooner.face_part_toggle(group="Nose")
ok(face.data.layers["nose"].hide != was, "face part toggle shows / hides the nose")
bpy.ops.tooner.face_part_toggle(group="Mouth")
ok(all(L.hide for L in face.data.layers if L.name.startswith("pk_mouth")), "face part toggle hides the (pack) mouth")

# alive + path
from tooner.compat import fcurves_of
life.add_life(a, 1.0, 1.0)
mods = sum(1 for fc in fcurves_of(a) for m in fc.modifiers if m.name.startswith(life.TAG))
ok(mods >= 10, "alive idle adds breathing / sway modifiers (%d)" % mods)
sc.frame_set(10); r1 = a.pose.bones["head"].matrix.copy(); sc.frame_set(40); r2 = a.pose.bones["head"].matrix.copy()
ok(max(abs(x - y) for c1, c2 in zip(r1, r2) for x, y in zip(c1, c2)) > 1e-4, "the head drifts over time")
life.remove_life(a)
ok(sum(1 for fc in fcurves_of(a) for m in fc.modifiers if m.name.startswith(life.TAG)) == 0, "remove takes it off")
cv = life.make_path(a, 3.0)
end = life.walk_along(a, cv, 1)
sc.frame_set(1); p0 = a.matrix_world.translation.copy(); sc.frame_set(end); p1 = a.matrix_world.translation.copy()
ok(end > 20 and (p1 - p0).length > 2.5, "walks the path (frames 1-%d, %.2f m)" % (end, (p1 - p0).length))
ok(any("thigh" in fc.data_path for fc in fcurves_of(a)), "with a walk cycle on the legs")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

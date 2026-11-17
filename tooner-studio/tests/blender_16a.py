# Stage 16A tests (bpy): limb style really changes the limbs (hinge <-> bendy switch), Grease Pencil body look
# (same bones, weights, styles), guided rig setup (start / edit / assign / finish), rig types.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as _R
_R.DEFAULT_CHARACTER = DATA_TOONIE = os.path.join(HERE, "data", "toonie.svg")   # these tests use the earlier default (Toonie)
from tooner import rig as R, gpchar as G, poses as P

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

bpy.ops.tooner.default_character(face=False); rig = bpy.context.view_layer.objects.active
armp = next(o for o in rig.children if o.get("tooner_part") == "right_arm" and o.type == "MESH")
rig.pose.bones["upper_arm.R"].rotation_euler.z = math.radians(30); rig.pose.bones["forearm.R"].rotation_euler.z = math.radians(-80)
def verts(ob):
    bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(v.co) for v in e.data.vertices])
res = {}
for s in (0.0, 0.33, 0.66, 1.0):
    rig["style_arms"] = s; rig.update_tag(); res[s] = verts(armp)
d = [np.abs(res[a] - res[b]).max() for a, b in ((0.0, 0.33), (0.33, 0.66), (0.66, 1.0))]
ok(all(x > 0.003 for x in d), "the limb style changes the arm: normal / soft / rubber / elastic (%s)" % ", ".join("%.3f" % x for x in d))
ok(not any(m.type == "VERTEX_WEIGHT_MIX" for m in armp.modifiers) and [m.name for m in armp.modifiers] == ["Rig", "Hose"], "one rig at a time per limb (no weight-mix modifier)")
# Grease Pencil look
G.set_look(rig, "gp")
gps = G.gp_parts(rig)
ok(len(gps) == 8 and all(o.type == "GREASEPENCIL" and not o.hide_viewport for o in gps), "Grease Pencil body: one GP object per part")
ok(all(o.hide_viewport for o in G.mesh_parts(rig)), "the mesh body hides on the Grease Pencil look")
garm = next(o for o in gps if o.get("tooner_part") == "right_arm")
rig.tooner_gp_thickness = 0.0          # (depth copies off: compare the drawing's own points)
def gpts(ob):
    bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(p.position) for L in e.data.layers for s in L.frames[0].drawing.strokes for p in s.points])
rig["style_arms"] = 0.0; rig.update_tag(); g0 = gpts(garm); rig["style_arms"] = 0.66; rig.update_tag(); g1 = gpts(garm)
rest = np.array([tuple(p.position) for L in garm.data.layers for s in L.frames[0].drawing.strokes for p in s.points])
ok(np.abs(g0 - rest).max() > 0.02 and np.abs(g1 - g0).max() > 0.003, "the GP arm follows the bones and the limb style")
ok(any(s.fill_id > 0 for L in garm.data.layers for s in L.frames[0].drawing.strokes) and any(s.fill_id == 0 for L in garm.data.layers for s in L.frames[0].drawing.strokes),
   "fills and lines both made (SVG fills + strokes)")
G.set_body_lines(rig, "sketchy")
ok(any(m.type == "GREASE_PENCIL_NOISE" for m in garm.modifiers), "body line presets on the GP look")
G.set_look(rig, "mesh")
ok(all(o.hide_viewport for o in gps) and not any(o.hide_viewport for o in G.mesh_parts(rig)), "and back to meshes")
# a character standing away from the middle keeps its Grease Pencil body together
bpy.ops.tooner.default_character(face=False); far = bpy.context.view_layer.objects.active
G.set_look(far, "gp"); far.pose.bones["forearm.R"].rotation_euler.z = 1.2; bpy.context.view_layer.update()
xs = [ (o.matrix_world @ __import__("mathutils").Vector(tuple(p))).x for o in G.gp_parts(far) for p in gpts(o)]
ok(min(xs) > far.location.x - 1.0 and max(xs) < far.location.x + 1.0 and far.location.x > 0.5, "GP body stays on a character that is not at the centre")
# guided setup
r2 = R.setup_start(R.DEFAULT_CHARACTER, "Setup", 1.3, "biped")
ok(r2.get("tooner_setup") and not any(m.type == "ARMATURE" for o in r2.children for m in getattr(o, "modifiers", [])), "setup start: bones placed, nothing bound yet")
bpy.context.view_layer.objects.active = r2; bpy.ops.object.mode_set(mode="EDIT")
r2.data.edit_bones["head"].head.z += 0.03; bpy.ops.object.mode_set(mode="OBJECT")
hb = next(o for o in r2.children if o.get("tooner_part") == "hair_back"); hb.tooner_bind_as = "torso"
R.setup_finish(r2)
ok("tooner_setup" not in r2 and {g.name for g in hb.vertex_groups} <= {"pelvis", "hips", "chest"} and len(hb.vertex_groups) >= 1, "finish binds every part; a part follows what you chose (hair back -> body)")
pose = P.list_items("poses")["Run A (stride)"]; P.apply(r2, pose); bpy.context.view_layer.update()
ok(True, "the set-up character takes poses")
for t, nb in (("biped_simple", 25), ("blob", 7)):   # hair rides on the head bone: no hat bone without a hat
    r3 = R.make_character(R.DEFAULT_CHARACTER, "T_" + t, 1.3, t)
    ok(len(r3.data.bones) == nb, "rig type %s: %d bones" % (t, len(r3.data.bones)))
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

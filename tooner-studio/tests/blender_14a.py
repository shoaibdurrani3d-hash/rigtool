# Stage 14A tests (run with Blender's Python: `python3 tests/blender_14a.py` with the bpy module, or
# `blender -b -P tests/blender_14a.py`). Character from SVG, rig, limb styles, poses, library, in-betweens, presets.
import math, os, sys, json, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
from tooner import rig as R, poses as P, inbetween as IB
from tooner.compat import fcurves_of

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

SVG = os.path.join(HERE, "..", "examples", "assets", "rusty_rig.svg")
rg = R.make_character(SVG, "Rusty", 1.3)
parts = sorted({o["tooner_part"] for o in rg.children if "tooner_part" in o})
ok(parts == ["hat", "head", "left_arm", "left_leg", "right_arm", "right_leg", "torso"], "every named SVG group comes in: " + ", ".join(parts))
meshes = [o for o in rg.children if o.type == "MESH"]
ok(len(meshes) == 7 and sum(len(o.data.materials) for o in meshes) > 10, "one mesh per body part (%d meshes), every colour kept as a material" % len(meshes))
dg = bpy.context.evaluated_depsgraph_get()
zs = [ (o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices ]
ok(abs(min(zs)) < 0.01 and abs(max(zs) - 1.3) < 0.01, "sized to 1.3 m, standing on the ground (%.3f .. %.3f)" % (min(zs), max(zs)))
need = ["root", "hips", "head", "hat", "upper_arm.R", "forearm.R", "hand.R", "thigh.L", "shin.L", "foot.L"]
ok(all(b in rg.data.bones for b in need), "standard bones: " + ", ".join(need))
hose = next(o for o in rg.children if o.name.endswith("_hose"))
ok("hose_arm.R" in hose.data.bones and hose.data.bones["hose_arm.R"].bbone_segments >= 8 and hose.hide_viewport, "bendy hose bones for the rubber / elastic limbs (hidden helper)")

def arm_shape(style):
    rg["style_arms"] = style; rg.update_tag(); bpy.context.view_layer.update()
    ob = next(o for o in meshes if o["tooner_part"] == "right_arm")
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return [ev.matrix_world @ v.co for v in ev.data.vertices]
pb = rg.pose.bones
pb["upper_arm.R"].rotation_euler.z = math.radians(-40); pb["forearm.R"].rotation_euler.z = math.radians(-80)
bpy.context.view_layer.update()
a0, a66, a1 = arm_shape(0.0), arm_shape(0.66), arm_shape(1.0)
d01 = max((p - q).length for p, q in zip(a0, a66)); d12 = max((p - q).length for p, q in zip(a66, a1))
ok(d01 > 0.01 and d12 > 0.005, "the limb style changes the arm's shape (normal->rubber %.3f m, rubber->elastic %.3f m)" % (d01, d12))
P.reset(rg)

lib = P.list_items("poses")
ok(len(lib) >= 13 and "Arms up" in lib, "%d built-in poses" % len(lib))
P.apply(rg, lib["Arms up"])
d = (pb["upper_arm.R"].tail - pb["upper_arm.R"].head).normalized()
want = P._dir_of(lib["Arms up"]["bones"]["upper_arm.R"])
ok(d.dot(want) > 0.999, "a pose points each bone where the pose says (%.4f)" % d.dot(want))
cap = P.capture(rg, "x")
ok(abs(cap["bones"]["upper_arm.R"]["angle"] - (-125)) < 0.5, "capturing it gives the same pose back (%.1f°)" % cap["bones"]["upper_arm.R"]["angle"])
m = P.mirrored(cap)
ok(abs(m["bones"]["upper_arm.L"]["angle"] - 125) < 0.5, "mirror swaps sides")
P.reset(rg); P.apply(rg, lib["Jump"])
h = (rg.matrix_world @ pb["hips"].head).z
P.reset(rg); h0 = (rg.matrix_world @ pb["hips"].head).z
ok(abs((h - h0) - 0.16 * 1.3) < 0.01, "a pose moves the body (jump: +%.2f m)" % (h - h0))
P.reset(rg); P.apply(rg, lib["Wave A"], groups=["arms"])
ok((pb["hips"].matrix.translation - rg.data.bones["hips"].head_local).length < 1e-4, "a pose on some parts only leaves the rest alone")
P.reset(rg)
# saving to the user library
p = P.save_item("poses", P.capture(rg, "zz test pose"))
ok(os.path.exists(p) and "zz test pose" in P.list_items("poses"), "saved poses go to your library and show up in it")
os.remove(p)
# in-betweens
sc = bpy.context.scene
IB.key_pose(rg, lib["Stand"], 1, {"style": "smooth"})
IB.key_pose(rg, lib["Arms up"], 13, {"style": "elastic", "amount": 0.6, "overlap": 2, "hold": 0.3, "anticipate": 0.3})
kinds = {}
for fc in fcurves_of(rg):
    for k in fc.keyframe_points: kinds[k.interpolation] = kinds.get(k.interpolation, 0) + 1
ok(kinds.get("ELASTIC", 0) > 0, "elastic in-betweens are Blender keyframe settings: %s" % kinds)
fr = sorted({int(k.co[0]) for fc in fcurves_of(rg) if 'forearm.R' in fc.data_path for k in fc.keyframe_points})
fu = sorted({int(k.co[0]) for fc in fcurves_of(rg) if 'upper_arm.R' in fc.data_path for k in fc.keyframe_points})
ok(fr[-1] > fu[-1], "overlap: the forearm arrives after the upper arm (%d vs %d)" % (fr[-1], fu[-1]))
ok(len(fu) >= 4, "breaks and anticipation add the hold and wind-up keys (%s)" % fu)
sc.frame_set(5); hold_dir = (pb["upper_arm.R"].tail - pb["upper_arm.R"].head).normalized()
sc.frame_set(1); start_dir = (pb["upper_arm.R"].tail - pb["upper_arm.R"].head).normalized()
ok(hold_dir.dot(start_dir) > 0.999, "hold: the old pose waits before moving")
# presets play without flying off
rg.animation_data_clear(); P.reset(rg)
end = IB.apply_preset(rg, P.list_items("animations")["Surprised jump"], 1)
hz = []
for f in range(1, end + 6):
    sc.frame_set(f); hz.append((rg.matrix_world @ pb["hips"].head).z)
ok(max(hz) - h0 < 0.5 and min(hz) > 0.2, "an animation preset stays sane every frame (hips %.2f .. %.2f m)" % (min(hz), max(hz)))
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

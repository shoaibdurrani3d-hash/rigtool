# Stage 18A tests (bpy): rig 2.0 (pelvis carries the legs, IK/FK on every limb + spine, snap, pin, locks, limits,
# joint handles), quad-grid body parts (2D / box / tube), animation layers.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as _R
_R.DEFAULT_CHARACTER = DATA_TOONIE = os.path.join(HERE, "data", "toonie.svg")   # these tests use the earlier default (Toonie)
from tooner import ikfk as K, quadparts as Q, layers as LY, poses as P

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
pbs = rig.pose.bones; B = rig.data.bones
upd = lambda: bpy.context.view_layer.update()
ok(B["thigh.R"].parent.name == "pelvis" and B["hips"].parent.name == "pelvis" and B["upper_arm.R"].parent.name == "shoulder.R" and B["shoulder.R"].parent.name == "chest",
   "hierarchy: pelvis carries legs and spine, arms on the collar bones")
ok(all(n in B for n in ("hand_ik.R", "hand_ik.L", "foot_ik.R", "foot_ik.L", "elbow_pole.R", "knee_pole.L", "head_ik")), "IK controls and poles")
ok(all(p in rig for p in ("ik_arm.R", "ik_arm.L", "ik_leg.R", "ik_leg.L", "ik_spine", "limits")), "IK/FK switches on every limb + spine/head")
upd(); t0 = {b.name: b.tail.copy() for b in pbs}
for p in K.LIMB_IK: rig[p] = 1.0
rig["ik_spine"] = 1.0; upd()
ok(max((t0[b.name] - b.tail).length for b in pbs) < 1e-4, "switching to IK at rest changes nothing")
m = pbs["foot_ik.R"].matrix.copy(); m.translation += Vector((0.05, 0, 0.2)); pbs["foot_ik.R"].matrix = m; upd()
ok((pbs["shin.R"].tail - m.translation).length < 0.005, "dragging the foot control lifts the leg (IK)")
pbs["foot_ik.R"].location = (0, 0, 0); upd()
a0 = pbs["shin.L"].tail.copy(); pbs["pelvis"].location[1] = -0.1; upd()
ok((pbs["shin.L"].tail - a0).length < 0.002 and pbs["hips"].head.z < t0["pelvis"].z, "pelvis down: a crouch with the feet planted")
pbs["pelvis"].location[1] = 0; upd()
pbs["hand_ik.R"].location = (0.05, 0, 0.1); upd(); h = pbs["hand.R"].head.copy()
K.to_fk(rig, "ik_arm.R"); upd()
ok(rig["ik_arm.R"] == 0 and (pbs["hand.R"].head - h).length < 1e-4, "IK -> FK keeps the pose")
pbs["forearm.R"].rotation_euler[2] += 0.5; upd(); h = pbs["hand.R"].head.copy()
K.to_ik(rig, "ik_arm.R"); upd()
ok(rig["ik_arm.R"] == 1 and (pbs["hand.R"].head - h).length < 1e-4, "FK -> IK keeps the pose")
K.pin(rig, "ik_leg.L", 5)
from tooner.compat import fcurves_of
ok(any('foot_ik.L' in fc.data_path for fc in fcurves_of(rig)), "pin keys the foot control")
K.set_lock(rig, "forearm.R", True)
ok(K.is_locked(rig, "forearm.R") and pbs["forearm.R"].lock_ik_z, "joint lock (hand and IK)")
K.set_lock(rig, "forearm.R", False)
ok(sum(1 for p in pbs for c in p.constraints if c.name == "Tooner limits") >= 8, "natural limits on elbows, knees, hands, feet, head")
ok(sum(1 for p in pbs if p.custom_shape) >= 20 and rig.data.display_type == "OCTAHEDRAL", "clickable joint handles; joints to grab in edit mode")
# quad grids
parts = [o for o in rig.children if o.type == "MESH" and o.get("tooner_part")]
ok(parts and all(o.get("tooner_quad") and all(len(p.vertices) == 4 for p in o.data.polygons) for o in parts), "every body part is a quad grid")
arm = next(o for o in parts if o["tooner_part"] == "right_arm")
ok(arm["tq_ny"] >= 10 and any(g.name == "forearm.R" for g in arm.vertex_groups), "limb grid has rows along the arm, bound to its bones")
Q.rebuild(rig, [arm], nx=6, ny=24)
ok(len(arm.data.polygons) == 6 * 24, "rows / columns are yours (X 6 x Y 24)")
Q.rebuild(rig, parts, mode="box", depth=0.5)
ok(all(max(v.co.y for v in o.data.vertices) - min(v.co.y for v in o.data.vertices) > 1e-3 and any(p.material_index == 2 for p in o.data.polygons) for o in parts),
   "3D box: a back and walls along the drawing's outline")
Q.rebuild(rig, parts, mode="tube", depth=0.6)
ys = [v.co.y for v in arm.data.vertices]
ok(max(ys) - min(ys) > 0.01 and not arm.modifiers.get("Tooner depth"), "3D tube: round limbs")
Q.rebuild(rig, parts, mode="2d")
ok(all(abs(max(v.co.y for v in o.data.vertices) - min(v.co.y for v in o.data.vertices)) < 1e-6 for o in parts), "2D: one flat plane per part")
pbs["upper_arm.R"].rotation_euler[2] = 1.0; upd()
ev = arm.evaluated_get(bpy.context.evaluated_depsgraph_get())
ok(max((ev.matrix_world @ v.co - arm.matrix_world @ w.co).length for v, w in zip(ev.data.vertices, arm.data.vertices)) > 0.05, "the grid follows the bones")
pbs["upper_arm.R"].rotation_euler[2] = 0
# layers
for p in K.LIMB_IK: rig[p] = 0.0
rig["ik_spine"] = 0.0
a = P.list_items("animations")["Angry stomp"]
tr, end = LY.add_layer(rig, a, 1, 1.0, False, "REPLACE", 1.0, 3, 3)
vals = []
for f in range(2, end, 2):
    sc.frame_set(f); vals.append(round(pbs["upper_arm.R"].rotation_euler[2], 4))
ok(len(set(vals)) > 2 and tr.strips[0].blend_in > 0, "animation as a layer (own strip, blends in / out)")
tr.strips[0].influence = 0.0; sc.frame_set(8)
ok(abs(pbs["upper_arm.R"].rotation_euler[2]) < 1e-4, "layer influence slider mixes it out")
LY.remove(rig, tr.name)
ok(not LY.layers(rig), "remove a layer")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

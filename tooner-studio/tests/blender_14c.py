# Stage 14C tests (bpy): characters handling objects — reach (two-bone, picture plane), hold, pick, throw to a spot,
# throw + catch, pass hand to hand, drop, put down.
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
from tooner import hold as H, rig as R

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, 200
a = R.make_character(R.DEFAULT_CHARACTER, "Ann", 1.3)
b = R.make_character(R.DEFAULT_CHARACTER, "Bob", 1.3); b.location.x = 1.6
bpy.context.view_layer.update()
def at(ob, f):
    sc.frame_set(f); bpy.context.view_layer.update(); return ob.matrix_world.translation.copy()
def grip(r, s, f):
    sc.frame_set(f); bpy.context.view_layer.update(); return H.grip(r, s)
# reach
T = H._shoulder(a, "R", 1) + Vector((-0.15, 0, -0.22))
g = H.reach(a, "R", T, 1)
ok((Vector((g.x, g.z)) - Vector((T.x, T.z))).length < 0.01, "two-bone reach puts the hand on the point (%.4f)" % (Vector((g.x, g.z)) - Vector((T.x, T.z))).length)
a.animation_data.action = None
for pb in a.pose.bones: pb.rotation_euler = (0, 0, 0)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.06, location=(-0.45, -0.02, 0.06)); ball = bpy.context.active_object; ball.name = "ball"
mid, side = H.pick(a, ball, "auto", 10, 16)
ok(side == "R", "picks with the nearer hand")
ok((at(ball, 5) - Vector((-0.45, -0.02, 0.06))).length < 1e-3, "before the pick it stays where it is")
gm = grip(a, "R", mid)
ok((Vector((gm.x, gm.z)) - Vector((-0.45, 0.06))).length < 0.05, "the hand reaches down to it")
ok((at(ball, 30) - grip(a, "R", 30)).length < 0.03, "after the pick it is in the hand")
z_hold = at(ball, 30).z
ok(z_hold > 0.3, "carried up at the waist (%.2f m)" % z_hold)
# throw to Bob, who catches
arr = H.throw(a, ball, "R", 40, catcher=b, catch_side="L", flight=20)
rel = arr - 20
top = max(at(ball, f).z for f in range(rel, arr))
ok(top > max(at(ball, rel).z, at(ball, arr).z) + 0.15, "it flies in an arc (top %.2f m)" % top)
ok((at(ball, arr + 6) - grip(b, "L", arr + 6)).length < 0.03, "Bob catches it in his hand")
ok(at(ball, arr + 6).x > 1.0, "it ended up over at Bob")
# pass it back hand to hand
meet = H.pass_to(b, ball, a, "L", "R", arr + 20, 14)
ok((at(ball, meet + 10) - grip(a, "R", meet + 10)).length < 0.03, "passed hand to hand: Ann has it again")
# throw to a spot, it lands and rests on the ground
arr2 = H.throw(a, ball, "R", meet + 20, to=(-0.8, 0, 0), flight=16)
p = at(ball, arr2 + 40)
ok(abs(p.z - 0.06) < 0.02 and p.x < -0.4, "thrown to a spot: lands, bounces, rests on the ground (%.2f, %.2f)" % (p.x, p.z))
from tooner.compat import fcurves_of
ok(any(fc.data_path == "location" and len(fc.keyframe_points) > 50 for fc in fcurves_of(ball)), "the object is baked to keys (scrub, render, edit)")
# drop and put on new object
bpy.ops.mesh.primitive_cube_add(size=0.1, location=(-0.3, 0, 0.05)); box = bpy.context.active_object
H.hold(b, box, "R", 150)
ok((at(box, 152) - grip(b, "R", 152)).length < 0.03, "hold: in the hand from that frame")
H.drop(b, box, "R", 160)
ok(at(box, 162).z > at(box, 190).z and abs(at(box, 190).z - 0.05) < 0.02, "drop: it falls to the ground")
cup = bpy.data.objects.new("cup", None); sc.collection.objects.link(cup); cup.location = (0.3, 0, 0.0)
H.hold(a, cup, "L", 100)
H.put(a, cup, (0.15, -0.0, 0.5), "L", 120, 14)
ok((at(cup, 140) - Vector((0.15, 0, 0.5))).length < 0.01, "put down at a spot (stays there, e.g. a table)")
H.clear(cup)
ok("tooner_events" not in cup and not (cup.animation_data and cup.animation_data.action), "clear removes the events and keys")
# the sidebar buttons
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.05, location=(-0.4, 0, 0.05)); ap = bpy.context.active_object
for o in bpy.context.view_layer.objects: o.select_set(False)
bpy.context.view_layer.objects.active = a; a.select_set(True)
st = sc.tooner; st.hold_object = ap; st.hold_side = "auto"; st.hold_other = b
sc.frame_set(1); r1 = bpy.ops.tooner.hold(action="pick")
sc.frame_set(25); r2 = bpy.ops.tooner.hold(action="throw_to")
sc.frame_set(80); r3 = bpy.ops.tooner.hold(action="bake")
ok(r1 == r2 == r3 == {"FINISHED"} and len(H.events(ap)) == 3, "sidebar: pick, throw to a character, bake again")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

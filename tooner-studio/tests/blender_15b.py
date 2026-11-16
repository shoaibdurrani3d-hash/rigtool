# Stage 15B tests (bpy): no pose-mode lag from the face (controls on the character, not the head bone), the
# on-screen controls drive pack faces (look ball, blink lines, eyes / lips bars), panel library calls are cached.
import math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as _R
_R.DEFAULT_CHARACTER = DATA_TOONIE = os.path.join(HERE, "data", "toonie.svg")   # these tests use the earlier default (Toonie)
from tooner import facekit as F, poses as P, ui

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
face = next(o for o in bpy.data.objects if o.get("tooner_face"))
def tpose(n=30):
    t = time.time()
    for i in range(n):
        rig.pose.bones["upper_arm.R"].rotation_euler.z = math.radians(i)
        bpy.context.view_layer.update()
    return (time.time() - t) / n * 1000
with_face = tpose(); face.hide_viewport = True; without = tpose(); face.hide_viewport = False
ok(with_face < without * 3 + 1.0, "posing does not re-build the face (%.2f ms with it, %.2f ms without)" % (with_face, without))
py = [fc.driver.expression for o in bpy.data.objects if o.animation_data for fc in o.animation_data.drivers
      if fc.driver.type == "SCRIPTED" and not fc.driver.is_simple_expression]
ok(not py, "every driver is a simple expression (works with Python auto-run off, fast): %s" % py[:3])
board = F.control_ball(face, "look").parent
ok(board.parent == rig and board.parent_type == "OBJECT", "the control board hangs on the character, not the head bone")
vis = {n for n in face["tooner_controls"] if not F.control_ball(face, n).hide_viewport}
ok(vis == {"look", "blink_L", "blink_R", "eyes_bar", "lips_bar"}, "pack face shows its own controls: " + ", ".join(sorted(vis)))
def pts(layer="pk_eyes_ink"):
    face.update_tag(); bpy.context.view_layer.update()
    e = face.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(p.position) for s in e.data.layers[layer].frames[0].drawing.strokes for p in s.points])
lim = face["tooner_face_size"] * F.CTL
base = pts()
b = F.control_ball(face, "look"); b.location.x = lim; dx = pts()[:, 0].mean() - base[:, 0].mean(); b.location.x = 0
ok(dx > 0.002, "the look ball moves the pack pupils (%.4f m)" % dx)
for n in ("blink_L", "blink_R"): F.control_ball(face, n).location.z = lim
h = np.ptp(pts()[:, 2])
for n in ("blink_L", "blink_R"): F.control_ball(face, n).location.z = 0
ok(h < np.ptp(base[:, 2]) * 0.3, "the blink lines close the pack eyes")
bar = F.control_ball(face, "eyes_bar"); bar.location.z = lim * 0.5
mid = pts(); bar.location.z = lim * 0.25; mid2 = pts(); bar.location.z = -lim * 0.3; neg = pts(); bar.location.z = 0; back = pts()
ok(np.abs(mid - base).max() > 0.005 and np.abs(mid2 - mid).max() > 1e-5 and np.abs(neg - base).max() > 0.005 and np.abs(back - base).max() < 1e-6,
   "the eyes bar morphs through the drawings both ways from the current one, and its off notch gives the panel back")
lb = F.control_ball(face, "lips_bar"); m0 = pts("pk_mouth_ink"); lb.location.z = lim * 0.7; m1 = pts("pk_mouth_ink"); lb.location.z = 0
ok(np.abs(m1 - m0).max() > 0.003, "the lips bar changes the mouth")
s = bpy.context.scene.tooner
ui._items("poses")(s, bpy.context); t = time.time()
for _ in range(50):
    ui._items("poses")(s, bpy.context); ui._cats("poses")(s, bpy.context); P.find("poses", s.pose_cat, s.pose_filter)
ok((time.time() - t) / 50 * 1000 < 1.0, "the library lists are cached for panel redraws")
p = P.save_item("poses", P.capture(rig, "zz 15b pose"))
ok("zz 15b pose" in P.list_items("poses"), "a saved pose shows up straight away"); os.remove(p)
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

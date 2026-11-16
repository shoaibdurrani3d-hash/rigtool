# Stage 19 tests (bpy): Bob is the default character, the reference skeleton (pelvis, spine, chest, neck, head,
# collar bones), limbs sided by where they are drawn (poses line up), poses + animations on Bob and on an imported
# character, hand / foot pieces (pack slider at the wrists / ankles, follow / camera), Grease Pencil body (2D order,
# every stroke closed), box parts with walls along the outline.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as R, poses as P, inbetween as IB, endpieces as E, gpchar as G, quadparts as Q, packs as K

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
ok(os.path.basename(R.DEFAULT_CHARACTER) == "bob.svg" and os.listdir(os.path.dirname(R.DEFAULT_CHARACTER)) == ["bob.svg"], "Bob is the only built-in character")
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
B = rig.data.bones
ok(rig.get("tooner_character") == "Bob", "default character is Bob")
need = ["pelvis", "hips", "chest", "neck", "head", "shoulder.R", "shoulder.L", "upper_arm.R", "forearm.R", "thigh.L", "shin.L"]
ok(all(n in B for n in need), "reference skeleton: pelvis, spine, chest, neck, head, collar bones, arms, legs")
ok(B["upper_arm.R"].parent.name == "shoulder.R" and B["shoulder.R"].parent.name == "chest" and B["neck"].parent.name == "chest"
   and B["thigh.R"].parent.name == "pelvis", "hierarchy like the reference")
mid = B["hips"].head_local.x
ok(B["upper_arm.R"].head_local.x < mid < B["upper_arm.L"].head_local.x and B["thigh.R"].head_local.x < mid < B["thigh.L"].head_local.x,
   "the character's right limbs on the picture's left (sides from the drawing, not the names)")
ok(abs(B["neck"].head_local.z - B["upper_arm.R"].head_local.z) < 0.02 and B["thigh.R"].head_local.z < B["hips"].tail_local.z,
   "neck on the shoulder line, legs below the spine")
legs = [o for o in rig.children if o.type == "MESH" and o.get("tooner_limb", "").endswith("leg")]
ok(len(legs) == 2 and all(any(g.name.startswith("thigh.") for g in o.vertex_groups) for o in legs), "legs named just 'leg' are rigged as legs")
lib = P.list_items("poses")
upd = lambda: bpy.context.view_layer.update()
def hand(side): return rig.matrix_world @ rig.pose.bones["hand." + side].head
P.reset(rig); P.apply(rig, lib["Hands on hips"]); upd()
hipz = (rig.matrix_world @ rig.pose.bones["pelvis"].head).z
ok(hand("R").x < mid < hand("L").x and abs(hand("R").z - hipz) < 0.25 and abs(hand("L").z - hipz) < 0.25, "pose 'Hands on hips': each hand on its own hip")
P.reset(rig); P.apply(rig, lib["Arms up"]); upd()
ok(hand("R").z > (rig.matrix_world @ rig.pose.bones["head"].head).z and hand("L").z > (rig.matrix_world @ rig.pose.bones["head"].head).z, "pose 'Arms up': hands above the head")
P.reset(rig)
anim = P.list_items("animations")["Angry stomp"]
end = IB.apply_preset(rig, anim, 1)
from tooner.compat import fcurves_of
ok(end > 1 and any("upper_arm" in fc.data_path for fc in fcurves_of(rig)), "animation keys Bob")
vals = set()
for f in range(1, end, 3):
    sc.frame_set(f); vals.add(round(rig.pose.bones["upper_arm.R"].rotation_euler[2], 3))
ok(len(vals) > 2, "Bob moves through the animation")
rig.animation_data_clear(); P.reset(rig)
# ---- hand / foot pieces
cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -4, 0.9); cam.rotation_euler = (math.pi / 2, 0, 0)
ps = E.add_all(rig)
ok(len(ps) == 4 and all(o.get("pack_hands_n", 0) >= 10 or o.get("pack_feet_n", 0) >= 8 for o in ps), "hands and feet pieces with built-in drawings (16 hands, 11 feet)")
hR = next(o for o in ps if o["tooner_piece"] == "hand.R")
upd()
ok((hR.matrix_world.translation - hand("R")).length < 0.05, "the hand piece sits on the wrist")
ok(list(hR.get("piece_names", []))[:3] == ["Relaxed", "Open", "Fist"], "drawings named (Relaxed, Open, Fist …)")
E.set_shape(hR, 3, 10); sc.frame_set(14)
ok(K.showing(hR, "hands") == 3, "slider / shape buttons switch the hand (keyed, morphing)")
rig.pose.bones["upper_arm.R"].rotation_euler[2] = math.radians(-100); upd()
r1 = hR.matrix_world.to_euler()[1]
hR["follow"] = 0.0; hR.update_tag(); upd()
r0 = hR.matrix_world.to_euler()[1]
ok(abs(r1 - r0) > 0.3, "Follow wrist on / off")
ok((hR.matrix_world.translation - hand("R")).length < 0.05, "the hand stays on the wrist when the arm moves")
hR["follow"] = 1.0; rig.pose.bones["upper_arm.R"].rotation_euler[2] = 0; upd()
fR = next(o for o in ps if o["tooner_piece"] == "foot.R"); fL = next(o for o in ps if o["tooner_piece"] == "foot.L")
ok(fR.matrix_world.to_scale()[0] * fL.matrix_world.to_scale()[0] < 0 or fR.scale[0] < 0, "right foot mirrored (toes outward on both sides)")
hR["face_camera"] = 1.0; hR.update_tag(); cam.location = (2.5, -3, 0.9); cam.rotation_euler = (math.pi / 2, 0, math.radians(40)); upd()
fwd = hR.matrix_world.to_3x3() @ Vector((0, -1, 0))
ok(fwd.normalized().dot((cam.location - hR.matrix_world.translation).normalized()) > 0.8, "Face camera turns the hand toward the camera")
hR["face_camera"] = 0.0
E.remove_all(rig)
ok(not E.pieces(rig), "hands and feet are optional (remove)")
# ---- Grease Pencil body
G.set_look(rig, "gp")
gps = G.gp_parts(rig)
ok(gps and all(o.data.stroke_depth_order == "2D" for o in gps), "Grease Pencil body: 2D stroke order")
body_gp = next(o for o in gps if o.get("tooner_part") == "body")
ok(all(st.cyclic for L in body_gp.data.layers for st in L.frames[0].drawing.strokes), "a filled part (body): every stroke closed")
legp = next(o for o in gps if o.get("tooner_part") == "leg")
lst = [st for L in legp.data.layers for st in L.frames[0].drawing.strokes]
ok(lst and all(not st.cyclic for st in lst) and max(p.radius for st in lst for p in st.points) > 0.005,
   "a line part (leg) stays a real Grease Pencil stroke with its own width (round, visible in every view)")
G.set_look(rig, "mesh")
# ---- box parts
parts = [o for o in rig.children if o.type == "MESH" and o.get("tooner_part")]
Q.rebuild(rig, parts, mode="box", depth=0.5)
body = next(o for o in parts if o["tooner_part"] == "body")
ok(any(p.material_index == 2 for p in body.data.polygons) and all(len(p.vertices) == 4 for p in body.data.polygons), "box: walls along the outline, all quads")
Q.rebuild(rig, parts, mode="2d")
# ---- an imported character (Toonie) rigs and poses the same way
r2 = R.make_character(os.path.join(HERE, "data", "toonie.svg"), "Import", 1.3)
ok(all(n in r2.data.bones for n in need), "imported character gets the same skeleton")
P.apply(r2, lib["Hands on hips"]); upd()
m2 = r2.data.bones["hips"].head_local.x + r2.location.x
h = lambda s: (r2.matrix_world @ r2.pose.bones["hand." + s].head).x
ok(h("R") < m2 < h("L"), "imported character: poses line up too")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

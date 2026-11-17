# Stage 20C tests (bpy): Grease Pencil depth. Every GP part has a thickness (stacked copies: a slab from the side,
# unchanged from the front) and a place front-to-back in the drawing's order; the face sits on the head's front, the
# hands & feet drawings on their limb's front; live sliders (thickness, spacing), 2D / 3D stroke order; Bob, and an
# imported character, get it automatically; the mesh look puts the face back.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as R, gpchar as G, endpieces as E, poses as P

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
face = next(o for o in rig.children if o.get("tooner_face"))
face_rest = face.location.y
bpy.ops.tooner.look(look="gp")
parts = G.gp_parts(rig)
ok(rig.tooner_gp_thickness == 1.0 and all(o.modifiers["Tooner depth"].show_render for o in parts),
   "default: every part has depth (no flat parts)")
legp = next(o for o in parts if o["tooner_part"] == "leg")
ok(max(p.radius for L in legp.data.layers for st in L.frames[0].drawing.strokes for p in st.points) > 0.005,
   "legs / arms are real strokes with width")
rig.tooner_gp_thickness = 1.0
ok(parts and all(o.modifiers.get("Tooner depth") and o.modifiers["Tooner depth"].count >= 2 for o in parts), "every Grease Pencil part has a thickness (Tooner depth)")
d = {o["tooner_part"]: tuple(o["gp_depth"]) for o in parts}
span = max(b for b, f in d.values()) - min(f for b, f in d.values())
ok(0.05 < span < 0.5, "the character has real depth front to back (%.2f m)" % span)
ok(d["body"][0] - d["body"][1] > 0.02 and all(b > f for b, f in d.values()), "the body is a slab (%.3f m thick)" % (d["body"][0] - d["body"][1]))
ok(all(d[p][0] < d["body"][1] for p in ("right_hand", "left_hand")), "arms sit in front of the body")
ok(face.location.y < d["head"][1], "the face sits on the head's front")
ps = E.add_all(rig)
limb = {m.get("tooner_limb"): m.get("tooner_part") for m in G.mesh_parts(rig)}
hr = next(o for o in ps if o["tooner_piece"] == "hand.R")
ok(hr.location.y < d[limb["right_arm"]][1], "a hand drawing sits on its arm's front")
# front view unchanged, side view thick
cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 4
sc.render.resolution_x, sc.render.resolution_y = 160, 200
sc.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w"); sc.world = w; w.color = (0.25, 0.25, 0.27)
OUT = os.path.join(HERE, "..", "test-output", "blender_20c"); os.makedirs(OUT, exist_ok=True)
def shot(name, loc, rot):
    cam.location = loc; cam.rotation_euler = [math.radians(a) for a in rot]
    sc.frame_set(1); sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath, check_existing=False)
    px = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[..., :3]; bpy.data.images.remove(im)
    return px
FRONT = ((0, -5, 0.7), (90, 0, 0)); SIDE = ((5, 0, 0.7), (90, 0, 90))
thick_front = shot("thick_front", *FRONT); thick_side = shot("thick_side", *SIDE)
rig.tooner_gp_thickness = 0.0
flat_front = shot("flat_front", *FRONT); flat_side = shot("flat_side", *SIDE)
bg = np.array([0.25, 0.25, 0.27])
cover = lambda px: (np.abs(px - px[0, 0]).sum(axis=2) > 0.08).sum()
ok(cover(flat_side) > 40, "side view with no slab: the strokes keep their width (%d px), not a hairline" % cover(flat_side))
ok(cover(thick_side) > cover(flat_side) * 1.3, "side view: Thickness adds slabs (%d px vs %d px)" % (cover(thick_side), cover(flat_side)))
ok(abs(cover(thick_front) - cover(flat_front)) < cover(flat_front) * 0.12, "front view: the same drawing with or without thickness")
ok(all(not o.modifiers["Tooner depth"].show_render for o in parts), "thickness 0: no copies")
rig.tooner_gp_thickness = 1.0
rig.tooner_gp_spacing = 0.03
d2 = {o["tooner_part"]: tuple(o["gp_depth"]) for o in parts}
span2 = max(b for b, f in d2.values()) - min(f for b, f in d2.values())
ok(span2 > span + 0.02, "spacing slider spreads the parts (%.2f -> %.2f m)" % (span, span2))
rig.tooner_gp_spacing = 0.006
rig.tooner_gp_order = "3D"
ok(all(o.data.stroke_depth_order == "3D" for o in rig.children if o.type == "GREASEPENCIL"), "stroke order 3D on every Grease Pencil part (face, hands too)")
rig.tooner_gp_order = "2D"
ok(all(o.data.stroke_depth_order == "2D" for o in rig.children if o.type == "GREASEPENCIL"), "stroke order back to 2D")
# poses still work with depth
P.apply(rig, P.list_items("poses")["Hands on hips"]); bpy.context.view_layer.update()
ok(all(o.matrix_world.translation.y == o.location.y for o in parts), "posing does not move parts out of their depth")
# mesh look: face back where it was
bpy.ops.tooner.look(look="mesh")
ok(abs(face.location.y - face_rest) < 1e-6, "mesh look: the face back in its place")
bpy.ops.tooner.look(look="gp")
ok(face.location.y < d["head"][1] + 1e-6, "Grease Pencil look again: face on the head's front")
# an imported character gets it too
r2 = R.make_character(os.path.join(HERE, "data", "toonie.svg"), "Imp", 1.3)
G.set_look(r2, "gp")
p2 = G.gp_parts(r2)
d3 = {o["tooner_part"]: tuple(o["gp_depth"]) for o in p2}
ok(len(p2) >= 5 and all(o.modifiers.get("Tooner depth") for o in p2), "imported character: every Grease Pencil part has depth (%d parts)" % len(p2))
ok(d3["hair_front"][1] < d3["head"][1] and d3["hair_back"][0] > d3["head"][0], "imported: hair back behind the head, hair front in front")
# ---- per-part options (Depth & facing section): every part, the face and the hands & feet
G.set_look(rig, "gp")
rig.tooner_gp_thickness = 1.0
allgp = [o for o in rig.children if o.type == "GREASEPENCIL"]
ok(all(o.modifiers.get("Tooner line") and (o.modifiers.get("Tooner depth") or o.get("tooner_face")) for o in allgp),
   "every Grease Pencil object (parts, face, hands & feet) has depth + line options")
groups = [m for m in face.modifiers if m.name.startswith("Tooner depth ")]
ok(len(groups) >= 5 and all(m.use_layer_pass_filter for m in groups), "the face: depth per feature (eyes, brows, mouth, nose, ears …)")
eyes_layers = [L for L in face.data.layers if L.name.startswith(("pk_eyes", "eye_white", "iris", "pupil"))]
ok(eyes_layers and all(L.pass_index == face.modifiers["Tooner depth Eyes"].layer_pass_filter for L in eyes_layers), "eye layers belong to the Eyes depth")
sc.frame_set(2); sc.frame_set(1)
ok(face.modifiers["Tooner depth Eyes"].constant_offset[1] < -1e-4, "eyes have depth by default")
face["fd_on_Eyes"] = False; face.update_tag(); sc.frame_set(2); sc.frame_set(1)
ok(abs(face.modifiers["Tooner depth Eyes"].constant_offset[1]) < 1e-7 and face.modifiers["Tooner depth Mouth"].constant_offset[1] < -1e-4,
   "Eyes depth off: eyes flat, mouth keeps its depth")
face["fd_on_Eyes"] = True
face["fl_Mouth"] = 3.0; face.update_tag(); sc.frame_set(2); sc.frame_set(1)
ok(abs(face.modifiers["Tooner line Mouth"].thickness_factor - 3.0) < 1e-4, "Mouth line × 3 (lips wider)")
face["fl_Mouth"] = 1.0
body = next(o for o in parts if o["tooner_part"] == "body")
t_on = body["gp_depth"][0] - body["gp_depth"][1]
body.tooner_depth_on = False
t_off = body["gp_depth"][0] - body["gp_depth"][1]
ok(t_on > 0.01 and t_off < 1e-6 and not body.modifiers["Tooner depth"].show_render, "Depth off on one part: that part goes flat (others keep theirs)")
body.tooner_depth_on = True
body.tooner_depth_mul = 0.6
ok(body["gp_depth"][0] - body["gp_depth"][1] > t_on * 1.8, "Depth 0.6 on a part: twice as thick")
body.tooner_depth_mul = 0.3
legp = next(o for o in parts if o["tooner_part"] == "leg")
rig.tooner_gp_line = 2.0; rig.update_tag(); legp.update_tag(); sc.frame_set(2); sc.frame_set(1)
ok(abs(legp.modifiers["Tooner line"].thickness_factor - 2.0) < 1e-4, "Lines × 2: lines twice as wide")
legp.tooner_line_on = False; sc.frame_set(2); sc.frame_set(1)
ok(abs(legp.modifiers["Tooner line"].thickness_factor - 1.0) < 1e-4, "Line off on a part: drawn width")
legp.tooner_line_on = True; rig.tooner_gp_line = 1.0
bpy.context.view_layer.objects.active = rig
bpy.ops.tooner.depth_all(on=False)
ok(all(not o.tooner_depth_on and not o.tooner_line_on for o in allgp), "All off")
bpy.ops.tooner.depth_all(on=True)
ok(all(o.tooner_depth_on and o.tooner_line_on for o in allgp), "All on")
# facing the camera
cam.location = (5, 0, 0.7); cam.rotation_euler = (math.radians(90), 0, math.radians(90))
rig.tooner_face_camera = 1.0; sc.frame_set(1); bpy.context.view_layer.update()
fwd = rig.matrix_world.to_3x3() @ __import__("mathutils").Vector((0, -1, 0))
ok(fwd.x > 0.95, "Face camera 1: the character turns to the camera at the side (front now along +x: %.2f)" % fwd.x)
bpy.ops.tooner.face_cam_key()
ok(rig.animation_data and any(fc.data_path == "tooner_face_camera" for fc in __import__("tooner.compat", fromlist=["x"]).fcurves_of(rig)), "Face camera is keyable")
rig.animation_data_clear()
rig.tooner_face_camera = 0.0; bpy.context.view_layer.update()
face.tooner_cam_on = True; bpy.context.view_layer.update()
ff = face.matrix_world.to_3x3() @ __import__("mathutils").Vector((0, -1, 0))
ok(ff.x > 0.9 and face.constraints.get("Tooner face camera"), "the face on its own faces the camera (%.2f)" % ff.x)
face.tooner_cam_on = False
pc = next(o for o in rig.children if o.get("tooner_piece"))
pc.tooner_cam_on = True
ok(pc["face_camera"] == 1.0, "a hand / foot drawing faces the camera when turned on")
pc.tooner_cam_on = False
# ---- mesh look: depth = box parts, face features too
bpy.ops.tooner.look(look="mesh")
mp = G.mesh_parts(rig)
ok(face.modifiers.get("Tooner depth Eyes") is not None, "mesh look: the face keeps its per-feature depth")
headm = next(o for o in mp if o["tooner_part"] == "head")
bpy.context.view_layer.objects.active = rig
bpy.ops.tooner.mesh_depth(part=headm.name, on=True)
ys = [(headm.matrix_world @ v.co).y for v in headm.data.vertices]
ok(headm.get("tq_mode") == "box" and max(ys) - min(ys) > 0.01, "mesh look: Depth on the head makes it a box (%.3f m deep)" % (max(ys) - min(ys)))
bpy.ops.tooner.depth_all(on=True)
ok(all(o.get("tq_mode") == "box" for o in G.mesh_parts(rig)), "mesh look: All on gives every part depth")
bpy.ops.tooner.depth_all(on=False)
ok(all(o.get("tq_mode") == "2d" for o in G.mesh_parts(rig)), "mesh look: All off, flat again")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

# Stage 17B tests (bpy): your own bones (one bone, chains, nearest), Re-bind with added bones, skeleton templates,
# swim / wave; liquid fill 2.0 (gradient bands, edge modifiers, shine, lights, picture particles, rebuild).
import math, os, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as _R
_R.DEFAULT_CHARACTER = DATA_TOONIE = os.path.join(HERE, "data", "toonie.svg")   # these tests use the earlier default (Toonie)
from tooner import rig as R, moodfill as MF, gpchar as G

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
face = next(o for o in bpy.data.objects if o.get("tooner_face"))
def ev_pts(o):
    bpy.context.view_layer.update()
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(e.matrix_world @ v.co) for v in e.to_mesh().vertices])

bpy.ops.mesh.primitive_plane_add(size=1, location=(0.35, 0, 0.55))
tail = bpy.context.active_object; tail.name = "tail"; tail.scale = (0.5, 1, 0.06)
bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.subdivide(number_cuts=12); bpy.ops.object.mode_set(mode="OBJECT")
tail.rotation_euler = (math.pi / 2, 0, 0); bpy.ops.object.transform_apply(rotation=True)
for o in bpy.context.view_layer.objects: o.select_set(False)
tail.select_set(True); bpy.context.view_layer.objects.active = tail
bpy.ops.tooner.add_parts()
ok(tail.parent == rig and tail.get("tooner_part") == "tail", "a mesh you made becomes a part")
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
e = rig.data.edit_bones.new("tail"); e.head = (0.12, 0, 0.55); e.tail = (0.6, 0, 0.55); e.parent = rig.data.edit_bones["hips"]
bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.tooner.setup_finish()
ok("tail" in tail.vertex_groups and len(tail.vertex_groups) == 1, "Re-bind attaches a part to the bone you added (auto: same name)")
a = ev_pts(tail); rig.pose.bones["tail"].rotation_mode = "XYZ"; rig.pose.bones["tail"].rotation_euler[2] = 0.6; b = ev_pts(tail)
ok(np.abs(a - b).max() > 0.05, "the part moves with the added bone")
rig.pose.bones["tail"].rotation_euler[2] = 0
names = R.chain_for_part(rig, tail, 5); R.setup_finish(rig)
ok(len(names) == 5 and names[0].startswith("tail_chain.") and "tail" in rig.data.bones and tail.tooner_bind_as == "chain" and set(g.name for g in tail.vertex_groups) <= set(names) and len(tail.vertex_groups) >= 4,
   "bone chain along a part (5 bones), bound smoothly")
hips = rig.data.bones["hips"].head_local
ok(rig.data.bones[names[0]].parent is not None and (rig.data.bones[names[0]].head_local - hips).length < (rig.data.bones[names[-1]].tail_local - hips).length,
   "the chain starts at the body end and hangs from a body bone")
multi = sum(1 for v in tail.data.vertices if sum(1 for g in v.groups if g.weight > 0.05) > 1)
ok(multi > 5, "points between bones are blended (smooth bend, %d points)" % multi)
a = ev_pts(tail); rig.pose.bones[names[2]].rotation_euler[2] = 0.7; b = ev_pts(tail); rig.pose.bones[names[2]].rotation_euler[2] = 0
ok(np.abs(a - b).max() > 0.02, "bending a chain bone bends the part")
tail.tooner_bind_as = "bone"; tail.tooner_bone = "hips"; R.setup_finish(rig)
ok([g.name for g in tail.vertex_groups] == ["hips"], "follow one bone (picked)")
tail.tooner_bind_as = "nearest"; R.setup_finish(rig)
ok(len(tail.vertex_groups) >= 2, "nearest bones mode")
tail.tooner_bind_as = "chain"; tail.tooner_bone = "tail_chain"; R.setup_finish(rig)
bones = R.wave_chain(rig, "tail_chain", 20, 24, 0.2, start=1)
sc.frame_set(1); r1 = [rig.pose.bones[n].rotation_euler[2] for n in bones]; sc.frame_set(7); r2 = [rig.pose.bones[n].rotation_euler[2] for n in bones]
ok(len(bones) == 5 and max(abs(x - y) for x, y in zip(r1, r2)) > 0.1 and len(set(round(x, 3) for x in r2)) > 2, "swim / wave runs down the chain with a delay")
sc.frame_set(1)
bpy.ops.mesh.primitive_plane_add(size=0.3, location=(-0.3, 0, 0.3)); fin = bpy.context.active_object; fin.name = "fin_left"
fin.rotation_euler = (math.pi / 2, 0, 0); bpy.ops.object.transform_apply(rotation=True)
fin["tooner_part"] = "fin_left"; fin.parent = rig
made = R.creature_chains(rig, "fish"); R.setup_finish(rig)
ok("fin_left" in made and "tail" in made and any(g.name.startswith("fin_left.") for g in fin.vertex_groups), "skeleton template: chains for tail and fin by name")
arm = next(o for o in rig.children if o.type == "MESH" and R.classify(str(o.get("tooner_part")))[0] == "arm")
ok(any(g.name.startswith("upper_arm") for g in arm.vertex_groups), "biped parts keep their body-part binding")

ob = MF.add_fill(face, "T", ("bubble", "star"), 16)
ok(ob.data.stroke_depth_order == "2D", "fill drawn flat (no see-through stripes)")
bands = sorted([m for m in ob.data.materials if "band" in m], key=lambda m: m["band"])
ok(len(bands) == MF.NB, "gradient bands (%d)" % len(bands))
MF.set_colors(ob, {"liquid": (1, 0, 0, 1), "liquid2": (0, 0, 1, 1)})
c0, c1 = bands[0].grease_pencil.fill_color, bands[-1].grease_pencil.fill_color
ok(c0[0] > 0.9 and c1[2] > 0.9 and c0[2] < 0.1, "gradient runs liquid -> deep colour")
MF.set_gradient(ob, False)
ok(abs(bands[-1].grease_pencil.fill_color[0] - 1) < 1e-3, "gradient off: one colour")
MF.set_gradient(ob, True)
def drawing():
    ob.update_tag(); bpy.context.view_layer.update()
    return ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.layers["liquid"].frames[0].drawing
ob["level"] = 0.6; ob["mode"] = 0; ob["grad_depth"] = 0.5
dr = drawing()
P = [tuple(p.position) for s in dr.strokes for p in s.points]
bd = [a.value for a in dr.attributes["bd"].data]; fr = [a.value for a in dr.attributes["fr"].data]; lk = [a.value for a in dr.attributes["lk"].data]
ys = {}
for i in range(len(P)):
    if lk[i] == 0 and fr[i] > 0.5:
        ys.setdefault(round(bd[i], 3), []).append(P[i][2])
tops = [np.mean(ys[k]) for k in sorted(ys)]
ok(len(tops) == MF.NB and all(tops[i] > tops[i + 1] for i in range(len(tops) - 1)), "deeper bands sit lower, following the front")
before = np.array([tuple(p.position) for s in drawing().strokes for p in s.points])
ob["edge_noise"] = 0.3; ob["edge_noise_size"] = 1.0
after = np.array([tuple(p.position) for s in drawing().strokes for p in s.points])
ok(np.abs(after - before).max() > 1e-3, "edge noise changes the outside shape")
ob["edge_noise"] = 0.0
ok(any(m.type == "GREASE_PENCIL_SMOOTH" for m in ob.modifiers), "edge smooth modifier")
MF.set_lit(ob, True); ok(ob.use_grease_pencil_lights, "fill takes scene lights")
MF.set_clip(ob, False); ok(not ob.data.layers["liquid"].use_masks, "clip to head off"); MF.set_clip(ob, True)
ok(any(m.get("role") == "shine" for m in ob.data.materials), "particles have a shine")
ob["level"] = 0.77; ob.keyframe_insert('["level"]', frame=5)
pic = os.path.join(tempfile.gettempdir(), "tooner_tri.png")
from PIL import Image, ImageDraw
im = Image.new("RGB", (100, 100), "white"); ImageDraw.Draw(im).polygon([(50, 10), (90, 90), (10, 90)], fill=(0, 200, 0)); im.save(pic)
shp, col = MF.shape_from_image(pic)
ok(len(shp) >= 20 and col[1] > 0.5, "particle shape + colour traced from a picture")
MF.rebuild(ob, custom=[pic])
ok(abs(ob["level"] - 0.77) < 1e-6 and ob.animation_data.action is not None and list(ob["custom"]) == [pic], "rebuild keeps settings and keys, adds the picture particle")
ok(any(m.get("role") == "custom" or m.name.startswith(ob.name + "_custom") for m in ob.data.materials), "picture particle has its own colour")
py = [fc.driver.expression for fc in ob.animation_data.drivers if fc.driver.type == "SCRIPTED" and not fc.driver.is_simple_expression]
ok(not py, "fill drivers stay simple")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

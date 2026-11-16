# Stage 20A tests (bpy + Eevee): toon lighting on 2D characters. Puffed normal maps from each part's outline, one
# toon shader per character driven by keyable rig settings, real lights (colour, cast shadows on the ground), presets
# (Flat, Soft, Cel, Sunset, Night, Silhouette, Neon), rim from a direction, per-part "no light", Grease Pencil tint,
# box parts, an imported character, the Tooner Light panel's operators.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import rig as R, toonlight as T, quadparts as Q, endpieces as E

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
parts = [o for o in rig.children if o.type == "MESH" and o.get("tooner_quad")]
head = next(o for o in parts if o["tooner_part"] == "head")
body = next(o for o in parts if o["tooner_part"] == "body")
# ---- every quad part: puffed normals + the character's toon group, off by default
ng = bpy.data.node_groups.get(T.group_name(rig))
ok(ng is not None and all(any(n.type == "GROUP" and n.node_tree == ng for n in m.node_tree.nodes)
                          for o in parts for m in o.data.materials), "every part's materials use the character's toon shader")
nimg = bpy.data.images.get("TQN_TQ_" + head.name) or next((n.image for n in head.data.materials[0].node_tree.nodes
                                                          if n.type == "TEX_IMAGE" and n.image.name.startswith("TQN_")), None)
ok(nimg is not None and nimg.packed_file is not None and nimg.colorspace_settings.name == "Non-Color", "puffed normal map baked and packed")
ok(float(rig["toon_on"]) == 0.0 and not rig.get("tooner_toon"), "toon lighting is off until asked (the drawing as drawn)")
# the puffed surface: flat in the middle, turning outward at the edges
A = np.zeros((101, 101), np.float32); yy, xx = np.mgrid[:101, :101]; A[(xx - 50) ** 2 + (yy - 50) ** 2 < 40 ** 2] = 1
N = T.puff_normals(A) * 2 - 1
ok(N[50, 50, 2] > 0.95 and N[50, 88, 0] > 0.4 and N[50, 12, 0] < -0.4 and N[88, 50, 1] > 0.4, "normals point out at the edges (right, left, top), straight on in the middle")
# ---- camera + ground + Eevee
cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -5, 0.75); cam.rotation_euler = (math.radians(88), 0, 0)
ground = T.add_ground()
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 4
sc.render.resolution_x, sc.render.resolution_y = 240, 320
sc.view_settings.view_transform = "Standard"
OUT = os.path.join(HERE, "..", "test-output", "blender_20a"); os.makedirs(OUT, exist_ok=True)

def shot(name):
    rig.update_tag(); sc.frame_set(sc.frame_current)
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath, check_existing=False)
    px = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1, :, :3]   # row 0 = top
    bpy.data.images.remove(im)
    return px

def where(ob):
    """an object's middle in pixels (x, y from the top)"""
    from bpy_extras.object_utils import world_to_camera_view
    pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
    c = sum(pts, pts[0] * 0) / len(pts)
    p = world_to_camera_view(sc, cam, c)
    return int(p.x * 240), int((1 - p.y) * 320)

flat = shot("flat")
# where the head (white) and body (blue) are in the picture
hmask = flat.min(axis=2) > 0.85
ys, xs = np.nonzero(hmask); hx, hy = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2 - 8   # forehead
ys, xs = np.nonzero((flat[..., 2] > 0.6) & (flat[..., 0] < 0.3)); bx, by = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2
# ---- presets
bpy.context.view_layer.objects.active = rig
bpy.ops.tooner.toon_preset(preset="Cel")
key = bpy.data.objects.get("Tooner Key")
ok(rig.get("tooner_toon") and float(rig["toon_on"]) == 1.0 and key and key.data.type == "SUN" and key.data.use_shadow,
   "preset 'Cel': toon on, a key sun with shadows")
ok(bpy.data.objects.get("Tooner Rim") is not None and bpy.data.collections.get(T.LIGHTS) is not None, "a rim lamp behind, in 'Tooner Lights'")
rig["toon_band"] = 0.33; rig.update_tag(); sc.frame_set(1)
ok(abs(ng.nodes["toon_band"].outputs[0].default_value - 0.33) < 1e-4, "the shader follows the rig's settings (drivers)")
rig["toon_band"] = 0.5
cel = shot("cel")
cols = np.arange(240)[None, :]
lft, rgt = cel[hmask & (cols < hx)].mean(axis=0), cel[hmask & (cols > hx)].mean(axis=0)
ok(lft.mean() - rgt.mean() > 0.04, "Cel: light from the left, the head's right side in shadow (%.2f vs %.2f)" % (lft.mean(), rgt.mean()))
fl, fr = flat[hmask & (cols < hx)].mean(), flat[hmask & (cols > hx)].mean()
ok(abs(fl - fr) < 0.02, "Flat: no shading (the drawing as drawn)")
dark = cel[hmask & (cols > hx)]
dark = dark[dark.mean(axis=1) < 0.85]
ok(len(dark) > 20 and dark[:, 2].mean() > dark[:, 0].mean() + 0.02, "the shadow is the shadow colour (cool purple), not grey")
# cast shadow on the ground: darker near the feet than with the character hidden
feet_row = max(where(o)[1] for o in parts if o.get("tooner_limb", "").endswith("leg")) + 12
for o in parts: o.hide_render = True
bare = shot("bare")
for o in parts: o.hide_render = False
band = slice(max(0, feet_row - 6), min(319, feet_row + 10))
ok(cel[band].mean() < bare[band].mean() - 0.004, "the character casts a shadow on the ground")
# ---- silhouette: a dark figure with a bright rim
T.apply_preset(rig, "Silhouette")
sil = shot("silhouette")
ok(sil[by, bx].mean() < 0.12, "Silhouette: the body goes dark (%.2f)" % sil[by, bx].mean())
rim_seen = sil[by - 20:by + 20, bx:bx + 40]
ok((rim_seen[..., 0] - rim_seen[..., 2]).max() > 0.4, "Silhouette: a warm rim on the lit side")
# rim follows its angle
rig["toon_rim_angle"] = 180.0
sil2 = shot("silhouette_left")
L_ = sil2[by - 20:by + 20, bx - 40:bx]; R_ = sil2[by - 20:by + 20, bx:bx + 40]
ok((L_[..., 0] - L_[..., 2]).max() > 0.4 and (R_[..., 0] - R_[..., 2]).max() < (L_[..., 0] - L_[..., 2]).max(), "rim angle 180: the rim moves to the left side")
rig["toon_rim_angle"] = 30.0
# ---- per part: no light (glows as drawn)
bpy.ops.object.select_all(action="DESELECT"); head.select_set(True); bpy.context.view_layer.objects.active = head
bpy.ops.tooner.toon_skip(on=True)
sk = shot("skip_head")
ok(float(head["toon_skip"]) == 1.0 and sk[hy, hx].mean() > 0.8 and sk[by, bx].mean() < 0.12, "'No light' on the head: it keeps its drawn colour, the body stays dark")
T.set_skip(head, False)
# ---- Grease Pencil parts: tint
face = [o for o in T.gp_parts(rig)]
ok(face and all(o.modifiers.get("Tooner toon") for o in face), "face (Grease Pencil) gets the toon tint")
sc.frame_set(1)
fc = face[0].animation_data.drivers.find('modifiers["Tooner toon"].factor')
ok(fc is not None and fc.driver.expression == "t * g * (1 - s)" and float(rig["toon_gp"]) == 1.0,
   "Silhouette: the face tints all the way to the night colour (driven by the rig)")
bpy.context.view_layer.objects.active = rig
ps = E.add_all(rig)
ok(all(o.modifiers.get("Tooner toon") for o in ps), "hands & feet added later get the tint too")
E.remove_all(rig)
# ---- keyable: a sunset that turns to night
T.apply_preset(rig, "Sunset", frame=1)
T.apply_preset(rig, "Night", frame=40)
sc.frame_set(1); a = float(rig["toon_ambient"][2]); sc.frame_set(40); b = float(rig["toon_ambient"][2]); sc.frame_set(20); c = float(rig["toon_ambient"][2])
ok(abs(a - 0.82) < 1e-3 and abs(b - 1.0) < 1e-3 and a < c < b, "the light is keyable (sunset at 1, night at 40, in between at 20)")
rig.animation_data_clear()
# ---- box parts keep toon materials (sides lit by their own normals)
T.apply_preset(rig, "Cel", lights=False)
Q.rebuild(rig, [body], mode="box", depth=0.5)
ok(len(body.data.materials) == 3 and all(any(n.type == "GROUP" and n.node_tree == ng for n in m.node_tree.nodes) for m in body.data.materials),
   "box part: front, back and walls all toon-lit")
bx_img = shot("box")
ok(bx_img[by, bx].mean() > 0.1, "box part renders")
Q.rebuild(rig, [body], mode="2d")
# ---- an imported character
r2 = R.make_character(os.path.join(HERE, "data", "toonie.svg"), "Import", 1.3)
n2 = T.apply(r2)
ok(n2 >= 5 and bpy.data.node_groups.get(T.group_name(r2)) is not None and T.group_name(r2) != T.group_name(rig),
   "an imported character gets its own toon shader (%d parts)" % n2)
T.apply_preset(r2, "Neon", lights=False)
ok(float(r2["toon_rim"]) == 0.9 and float(rig["toon_rim"]) != 0.9, "each character has its own settings")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

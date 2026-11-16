# Stage 20B tests (bpy + Eevee): atmosphere. Fog box (density, colour, height, glow) driven by keyable scene settings,
# the compositor grade (bloom, exposure, contrast, saturation, gain / lift, vignette), light shafts, flickering
# lights, glowing parts, moods (toon look + fog + glow + grade), keyed moods, clear, the panel's operators.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import toonlight as T, atmos as A
from tooner.compat import fcurves_of

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
import importlib, collections
ids = collections.Counter()
for mn in ("ui", "ui_face", "ui_mood", "ui_light", "fx"):
    mod = importlib.import_module("tooner." + mn)
    for c in getattr(mod, "CLASSES", getattr(mod, "classes", ())):
        ids[getattr(c, "bl_idname", c.__name__)] += 1
dup = [k for k, v in ids.items() if v > 1]
print(("ok   " if not dup else "FAIL ") + "no two Tooner operators / panels share a name %s" % (dup or ""))
checks += 1; fails += bool(dup)
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
head = next(o for o in rig.children if o.get("tooner_part") == "head")
T.add_ground()
cd = bpy.data.cameras.new("C"); cam = bpy.data.objects.new("C", cd); sc.collection.objects.link(cam); sc.camera = cam
cam.location = (0, -5, 0.75); cam.rotation_euler = (math.radians(88), 0, 0)
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 4
sc.render.resolution_x, sc.render.resolution_y = 120, 160
sc.view_settings.view_transform = "Standard"
OUT = os.path.join(HERE, "..", "test-output", "blender_20b"); os.makedirs(OUT, exist_ok=True)

def shot(name):
    sc.update_tag(); sc.frame_set(sc.frame_current)
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath, check_existing=False)
    px = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1, :, :3]
    bpy.data.images.remove(im)
    return px

T.apply_preset(rig, "Soft")
clear = shot("clear")
# ---- setup: fog box + grade
bpy.ops.tooner.atmos(what="setup")
fog = bpy.data.objects.get(A.FOG)
ok(fog is not None and fog.data.materials[0].node_tree.nodes.get("atm_fog") is not None and sc.eevee.use_volumetric_shadows,
   "fog box with a volume driven by the scene, volumetric shadows on")
ng = bpy.data.node_groups.get(A.GRADE)
ok(ng is not None and sc.compositing_node_group == ng and ng.nodes["glare"].inputs["Type"].default_value == "Bloom",
   "compositor grade with bloom")
ok(all(n in sc for n, *_ in A.PROPS) and float(sc["atm_fog"]) == 0 and float(sc["atm_bloom"]) == 0,
   "settings on the scene, neutral to start")
same = shot("setup")
ok(np.abs(same - clear).mean() < 0.01, "neutral atmosphere changes nothing (%.4f)" % np.abs(same - clear).mean())
# ---- fog
sc["atm_fog"] = 0.15; sc["atm_fog_color"] = [0.9, 0.9, 0.95]
foggy = shot("fog")
ok(abs(fog.data.materials[0].node_tree.nodes["atm_fog"].outputs[0].default_value - 0.15) < 1e-4, "fog density follows the scene setting")
ok(np.abs(foggy - clear).mean() > 0.03, "fog changes the picture (%.3f)" % np.abs(foggy - clear).mean())
sc["atm_fog_height"] = 0.3
low = shot("fog_low")
top = slice(0, 50)
ok(np.abs(low[top] - clear[top]).mean() < np.abs(foggy[top] - clear[top]).mean() * 0.6, "low fog: mist on the ground, clear air higher up")
sc["atm_fog"] = 0.0; sc["atm_fog_height"] = 30.0
# ---- grade
sc["atm_saturation"] = 0.0
bw = shot("bw")
ok(np.abs(bw[..., 0] - bw[..., 2]).max() < 0.03, "saturation 0: black and white")
sc["atm_saturation"] = 1.0
sc["atm_exposure"] = 1.0
br = shot("bright")
ok(br.mean() > clear.mean() + 0.05, "exposure +1: brighter")
sc["atm_exposure"] = 0.0
sc["atm_gain"] = [1.2, 1.0, 0.8]
warm = shot("warm")
ok(warm[..., 0].mean() - warm[..., 2].mean() > clear[..., 0].mean() - clear[..., 2].mean() + 0.02, "warm gain tints the picture warm")
sc["atm_gain"] = [1.0, 1.0, 1.0]
sc["atm_vignette"] = 1.0
vg = shot("vignette")
ok(vg[:8, :8].mean() < clear[:8, :8].mean() - 0.02 and abs(vg[80, 60].mean() - clear[80, 60].mean()) < 0.05, "vignette darkens the corners, not the middle")
sc["atm_vignette"] = 0.0
# ---- glow: a part brighter than white + bloom
bpy.ops.object.select_all(action="DESELECT"); head.select_set(True); bpy.context.view_layer.objects.active = head
bpy.ops.tooner.glow(amount=6.0)
ok(float(head["toon_glow"]) == 6.0 and float(head["toon_skip"]) == 1.0 and float(sc["atm_bloom"]) > 0, "Glow on the head: glows, unshaded, bloom turned on")
sc["atm_bloom_threshold"] = 1.0; sc["atm_bloom"] = 1.0
gl = shot("glow")
ys, xs = np.nonzero(clear.min(axis=2) > 0.85)
hx, hy, r = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2, (xs.max() - xs.min()) // 2
ring = gl[hy, min(119, hx + r + 4)].mean() - clear[hy, min(119, hx + r + 4)].mean()
ok(ring > 0.05, "bloom: a halo just outside the glowing head (+%.2f)" % ring)
A.set_glow(head, 0); sc["atm_bloom"] = 0.0
# ---- flicker + shaft + fire
key = bpy.data.objects["Tooner Key"]
bpy.context.view_layer.objects.active = key
bpy.ops.tooner.flicker(amount=0.5, speed=3.0)
vals = set()
for f in range(1, 30, 2):
    sc.frame_set(f); vals.add(round(fcurves_of(key.data)[0].evaluate(f), 3))
ok(len(vals) > 5 and float(key["flicker"]) == 0.5, "flicker: the light's strength wobbles over time")
bpy.ops.tooner.flicker(amount=0.0)
ok(not any(m.type == "NOISE" for fc in fcurves_of(key.data) for m in fc.modifiers), "flicker 0 stops it")
bpy.context.view_layer.objects.active = rig
bpy.ops.tooner.atmos(what="shaft")
sh = bpy.data.objects.get("Tooner Shaft")
ok(sh and sh.data.type == "SPOT" and sh.data.volume_factor > 1 and float(sc["atm_fog"]) > 0, "light shaft: a spot that shows in the fog (fog turned on)")
bpy.ops.tooner.atmos(what="fire")
fi = bpy.data.objects.get("Tooner Fire")
ok(fi and fi.get("flicker", 0) > 0, "fire light: a warm flickering lamp")
# ---- moods
sc.frame_set(1)
for mood in A.MOODS:
    bpy.ops.tooner.light_mood(mood=mood)
ok(sc["atm_mood"] == "Neon city" and rig.get("toon_preset") == "Neon", "moods set the character's look too")
bpy.ops.tooner.light_mood(mood="Golden hour")
g = shot("golden")
ok(g[..., 0].mean() > g[..., 2].mean() + 0.03, "Golden hour reads warm")
bpy.ops.tooner.light_mood(mood="Moonlit night")
n = shot("moon")
ok(n[..., 2].mean() > n[..., 0].mean() and n.mean() < g.mean(), "Moonlit night reads cool and darker")
ok(bpy.data.objects["Tooner Shaft"].data.energy > 0, "Moonlit night: a moon shaft")
bpy.ops.tooner.light_mood(mood="Haunted")
ok(bpy.data.objects["Tooner Key"].get("flicker", 0) > 0 and bpy.data.objects["Tooner Shaft"].data.energy == 0, "Haunted: the key flickers, no shaft")
bpy.ops.tooner.light_mood(mood="Clear day")
ok(not bpy.data.objects["Tooner Key"].get("flicker"), "a calm mood stops the flicker")
bpy.ops.tooner.light_mood(mood="Campfire"); bpy.ops.tooner.light_mood(mood="Neon city"); sc.frame_set(5)
ok(bpy.data.objects["Tooner Fire"].data.energy == 0.0 and abs(bpy.data.objects["Tooner Key"].data.energy - 1.5) < 1e-4,
   "after a fire / flicker mood the next mood's lights hold (no stale keys)")
# keyed moods
A.apply_mood(sc, "Golden hour", frame=1)
A.apply_mood(sc, "Moonlit night", frame=50)
sc.frame_set(1); a = float(sc["atm_vignette"]); sc.frame_set(50); b = float(sc["atm_vignette"]); sc.frame_set(25); c = float(sc["atm_vignette"])
ok(abs(a - 0.3) < 1e-3 and abs(b - 0.45) < 1e-3 and a < c < b, "moods are keyable (golden hour at 1, moonlit at 50, between at 25)")
ok(any(fc.data_path == '["toon_ambient"]' for fc in fcurves_of(rig)), "a keyed mood keys the character's light too")
sc.animation_data_clear(); rig.animation_data_clear()
# ---- clear
bpy.ops.tooner.atmos(what="clear")
ok(bpy.data.objects.get(A.FOG) is None and sc.compositing_node_group is None and not sc.get("tooner_atmos"), "Clear: no fog, no grade")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

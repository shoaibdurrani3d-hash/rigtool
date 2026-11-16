# Stage 17A tests (bpy): liquid / mood fill (directions, shapes, morph, particles, level keys), emotion symbols
# (library, parts as layers, single and multipart animations), one-click moods.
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
from tooner import moodfill as MF, symbols as SY, moods as MO

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
face = next(o for o in bpy.data.objects if o.get("tooner_face"))
def pts(ob, layer):
    ob.update_tag(); bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return np.array([tuple(p.position) for s in e.data.layers[layer].frames[0].drawing.strokes for p in s.points])
ob = MF.add_fill(face, "T", ("bubble", "star", "heart"), 20)
ok(ob.parent == face and [L.name for L in ob.data.layers] == ["mask", "liquid", "particles"], "fill: mask, liquid and particle layers on the face")
ok(all(L.use_masks and L.mask_layers[0].name == "mask" for L in ob.data.layers[1:]), "liquid and particles are clipped to the head")
py = [fc.driver.expression for fc in ob.animation_data.drivers if fc.driver.type == "SCRIPTED" and not fc.driver.is_simple_expression]
ok(not py, "all fill drivers are simple (no Python needed)")
ob["mode"] = 0; ob["angle"] = 0
ob["level"] = 0.3; low = pts(ob, "liquid"); ob["level"] = 0.8; high = pts(ob, "liquid")
ok(high[:, 2].max() > low[:, 2].max() + 0.05, "level raises the liquid (top %.3f -> %.3f)" % (low[:, 2].max(), high[:, 2].max()))
ob["angle"] = 180; top = pts(ob, "liquid"); ob["angle"] = 0
cz = ob["head_center"][1]
ok(np.median(top[:, 2]) > np.median(high[:, 2]), "angle turns where it comes from (180 = from the top)")
ob["shape_a"] = 0; ob["shape_b"] = 1; ob["amplitude"] = 0.1
ob["morph"] = 0.0; a = pts(ob, "liquid"); ob["morph"] = 1.0; b = pts(ob, "liquid"); ob["morph"] = 0.5; m = pts(ob, "liquid")
ok(np.abs(a - b).max() > 0.005 and np.abs(m - (a + b) / 2).max() < 1e-4, "front shape morphs A -> B (halfway is exact)")
ob["mode"] = 1; ob["level"] = 0.5; r = pts(ob, "liquid")
ok(np.abs(r - high).max() > 0.01, "spread from a point mode")
ob["mode"] = 2; g = pts(ob, "liquid")
ok(np.abs(g - r).max() > 0.01, "close in from the edges mode")
ob["mode"] = 0
sc.frame_set(5); p1 = pts(ob, "particles"); sc.frame_set(25); p2 = pts(ob, "particles")
ok(np.abs(p1 - p2).max() > 0.005, "particles move over time")
ob["p_amount"] = 0.0; ob.update_tag(); bpy.context.view_layer.update()
ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
spread = max(np.ptp(np.array([tuple(p.position) for p in st.points]), axis=0).max() for st in ev.data.layers["particles"].frames[0].drawing.strokes)
ok(spread < 1e-6, "particle amount 0 hides them (each shrinks to nothing)")
ob["level"] = 0.0
MF.fill(ob, 10, 12, 1.0, {"style": "elastic", "amount": 0.5}); sc.frame_set(22)
ok(abs(ob["level"] - 1.0) < 1e-3, "fill() keys the level with an in-between")
MF.apply_preset(ob, "Gloom")
ok(ob["angle"] == 180 and ob["preset"] == "Gloom", "presets set direction / shape / colours")
bpy.data.objects.remove(ob)
# symbols
SY.write_library()
lib = SY.list_symbols()
ok(len(lib) >= 30 and all(n in lib for n in ("anger_vein", "sweat_drops", "zzz", "question", "hearts", "dizzy_stars", "lightbulb")), "symbol library (%d)" % len(lib))
s = SY.build(face, "sweat_drops")
ok([L.name for L in s.data.layers] == ["a", "b", "c"] and s.parent == face, "each SVG group is a part (layer)")
end = SY.animate(s, "drip_seq", 1, 36, 5)
from tooner.compat import fcurves_of
paths = {fc.data_path for fc in fcurves_of(s.data)}
ok(any('layers["c"]' in p for p in paths) and end == 37, "multipart animation keys every part")
first = {}
for fc in [f for f in fcurves_of(s.data) if f.data_path.startswith("layers[")]:
    nm = fc.data_path.split('"')[1]
    first[nm] = min(first.get(nm, 1e9), min(k.co[0] for k in fc.keyframe_points))
ok(first["b"] - first["a"] == 5 and first["c"] - first["b"] == 5, "parts start one after another (stagger)")
s2 = SY.build(face, "exclaim"); SY.animate(s2, "pop", 1, 30)
sc.frame_set(1); z0 = s2.scale[0]; sc.frame_set(15); z1 = s2.scale[0]
ok(z0 < 0.05 and abs(z1 - 1) < 0.05, "single animation pops the whole symbol in")
SY.clear(s2)
ok(not s2.animation_data, "re-animate clears first")
for o in (s, s2):
    bpy.data.objects.remove(o)
# moods
made = MO.apply_mood(face, "Furious", 1, 48)
ok(any(o.get("tooner_mood") for o in made) and sum(1 for o in made if o.get("tooner_symbol")) == 2, "a mood = fill + its symbols")
sc.frame_set(3)
ok(face["eyes_a"] == MO.MOODS["Furious"][2], "a mood switches the pack face drawings")
MO.apply_mood(face, "Sleepy", 50, 40)
ok(len(MO.mood_objects(face)) == 1, "a new mood replaces the old one (unless kept)")
MO.clear_mood(face)
ok(not MO.mood_objects(face), "remove moods")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

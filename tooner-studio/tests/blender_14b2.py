# Stage 14B.2 tests (bpy): smooth <-> wavy lines, face feature packs (sheet tracing, slot matching, switching and
# morphing on a face, lip sync with pack mouths), the new poses and animations from the pose sheets.
import json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import tooner
tooner.register()
from tooner import facekit as F, packs as K, gpwave as W, poses as P, inbetween as IB

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

def ev_layer(ob, name):
    ob.update_tag(); bpy.context.view_layer.update()
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    L = e.data.layers[name]
    return [[p.position.copy() for p in s.points] for s in L.frames[0].drawing.strokes]

# ---------------- wavy lines
face = F.build_face("Face", size=0.3)
ok(W.MOD in face.modifiers and [m.name for m in face.modifiers][:2] == ["Tooner face morph", W.MOD], "wave modifier right after the morph")
F.set_expression(face, "sad")
smooth = ev_layer(face, "mouth_line")
W.set_wave(face, "wavy"); wavy = ev_layer(face, "mouth_line")
ok(len(wavy[0]) > len(smooth[0]) * 1.5, "wavy lines get more points (%d -> %d)" % (len(smooth[0]), len(wavy[0])))
def flips(pts):         # how often the line turns up/down along it
    z = [p.z for p in pts]; d = np.sign(np.diff(z)); d = d[d != 0]
    return int((np.diff(d) != 0).sum())
ok(flips(wavy[0]) >= flips(smooth[0]) + 4, "the wavy mouth line ripples (%d turns vs %d)" % (flips(wavy[0]), flips(smooth[0])))
ok((wavy[0][0] - smooth[0][0]).length < 0.003 and (wavy[0][-1] - smooth[0][-1]).length < 0.003, "the corners of the mouth stay put")
eye = ev_layer(face, "eye_white")
W.set_wave(face, "smooth")
ok(len(eye[0]) == len(ev_layer(face, "eye_white")[0]), "parts with wave weight 0 (eye whites) are left alone")
W.set_wave(face, "ripple"); bpy.context.scene.frame_set(1); a = ev_layer(face, "mouth_line")[0]
bpy.context.scene.frame_set(7); b = ev_layer(face, "mouth_line")[0]
ok(max((p - q).length for p, q in zip(a, b)) > 1e-4, "ripple travels over time")
W.set_wave(face, "smooth")
bpy.context.scene.frame_set(1)

# ---------------- feature packs
ok("Doodle" in K.list_packs() and set(K.list_packs()["Doodle"]) == {"eyes", "mouth"}, "built-in pack 'Doodle' (eyes + lips)")
pe = K.load_pack("Doodle", "eyes"); pm = K.load_pack("Doodle", "mouth")
ok(len(pe["shapes"]) >= 45 and len(pm["shapes"]) >= 45, "45 eye drawings and 45 mouths traced from the sheets")
ok(all(len(sh["slots"]) == len(pe["slots"]) and all(len(s) == K.M_PTS for s in sh["slots"]) for sh in pe["shapes"]),
   "every drawing has the same slots and points (so any two morph)")
ok(any(k[0] == "color" for k in pe["slots"]) and any(k[0] == "hole" for k in pe["slots"]), "colour parts (tears, blush) and holes (rings, eye shine) kept")
# a sheet drawn here as SVG: 2 x 2 cells, ring eyes / dots / lines / a coloured drop
svg = os.path.join(bpy.app.tempdir, "sheet_test.svg")
open(svg, "w").write('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
<rect x="0" y="0" width="400" height="400" fill="#ffffff"/>
<g><circle cx="60" cy="100" r="22" fill="none" stroke="#111" stroke-width="8"/><circle cx="140" cy="100" r="22" fill="none" stroke="#111" stroke-width="8"/></g>
<g><circle cx="260" cy="100" r="10" fill="#111"/><circle cx="340" cy="100" r="10" fill="#111"/></g>
<g><path d="M40 300 L80 300 M120 300 L160 300" stroke="#111" stroke-width="8"/></g>
<g><circle cx="260" cy="300" r="10" fill="#111"/><circle cx="340" cy="300" r="10" fill="#111"/><path d="M255 320 Q262 345 268 320 Z" fill="#7cc8f0"/></g>
</svg>''')
pk, rgb = K.build_pack(svg, "eyes", "TestPack", rows=2, cols=2)
ok(len(pk["shapes"]) == 4, "SVG sheet: 4 cells found (%d)" % len(pk["shapes"]))
pools = [k[0] for k in pk["slots"]]
ok(pools.count("hole") >= 2 and "color" in pools, "SVG sheet: ring holes and the coloured drop traced (%s)" % sorted(set(pools)))
d = os.path.join(bpy.app.tempdir, "packs"); K.save_pack(pk, rgb, folder=d)
ok(os.path.isfile(os.path.join(d, "TestPack", "eyes.json")) and len(os.listdir(os.path.join(d, "TestPack", "thumbs_eyes"))) == 4, "pack saved with a thumbnail per drawing")
# on a face
K.apply_pack(face, "Doodle", "eyes"); K.apply_pack(face, "Doodle", "mouth")
ok(face.data.layers["eye_white"].hide and face.data.layers["mouth_line"].hide and not face.data.layers["pk_eyes_ink"].hide, "pack style replaces the default eyes + lips (kept, hidden)")
mods = [m.name for m in face.modifiers]
ok(mods.index("Tooner face morph") < mods.index(K.MOD) < mods.index(W.MOD), "modifier order: morph, pack, wave, line look")
def ink():
    return [p for s in ev_layer(face, "pk_eyes_ink") for p in s]
K.switch(face, "eyes", 4); a4 = ink()
K.switch(face, "eyes", 12); a12 = ink()
face["eyes_a"], face["eyes_b"], face["eyes_t"] = 4, 12, 0.5; mid = ink()
err = max((m - (p + q) / 2).length for m, p, q in zip(mid, a4, a12))
ok(max((p - q).length for p, q in zip(a4, a12)) > 0.01 and err < 1e-5, "switching changes the drawing; halfway = exact point-for-point morph (err %.1e)" % err)
sc = bpy.context.scene
K.switch(face, "eyes", 4, frame=1)
ok(face["eyes_a"] == 4 and face["eyes_b"] == 4 and face["eyes_t"] == 1.0, "the first keyed switch starts on that drawing (no morph from nothing)")
K.switch(face, "eyes", 20, frame=10, frames=4, behavior={"style": "smooth"})
sc.frame_set(9); s9 = K.showing(face, "eyes"); sc.frame_set(11); t11 = face["eyes_t"]; sc.frame_set(15); s15 = K.showing(face, "eyes")
ok(s9 == 4 and 0.0 < t11 < 1.0 and s15 == 20, "keyed switch: holds, morphs over the frames, lands (4 -> t %.2f -> 20)" % t11)
F.set_viseme(face, "A", 30); sc.frame_set(33)
ok(K.showing(face, "mouth") == pm["visemes"]["A"], "lip sync uses the pack's mouths")
face["eyes_scale"] = 1.5; big = ink(); face["eyes_scale"] = 1.0
ok(np.ptp([p.x for p in big]) > np.ptp([p.x for p in ink()]) * 1.3, "pack size / place are live controls")
K.remove_pack(face, "eyes")
ok(not face.data.layers["eye_white"].hide and not any(L.name.startswith("pk_eyes") for L in face.data.layers), "back to the default eyes")

# ---------------- poses + animations from the pose sheets
lib = P.list_items("poses"); anims = P.list_items("animations")
new = ["Run A (stride)", "Run C (pass)", "Star jump", "Leap", "Fight stance", "Punch", "High kick", "Side kick", "Sneak", "Cast", "Blast",
       "Blown back", "Sit cross-legged", "Kneel", "Squat", "Walk A"]
ok(all(n in lib for n in new) and len(lib) >= 40, "new poses in the library (%d poses)" % len(lib))
ok(all(n in anims for n in ("Run cycle", "Walk cycle", "Punch combo", "High kick", "Jump", "Magic blast", "Knocked back", "Sneak")), "new animations")
sw = P.swapped(lib["Run A (stride)"])
ok(sw["bones"]["thigh.L"]["angle"] == lib["Run A (stride)"]["bones"]["thigh.R"]["angle"], "swapped pose = the other step, same facing")
from tooner import rig as R
rg = R.make_character(os.path.join(HERE, "..", "examples", "assets", "rusty_rig.svg"), "Rusty", 1.3)
end = IB.apply_preset(rg, anims["Run cycle"], 1)
ok(end > 30, "run cycle loops (ends at frame %d)" % end)
bad = 0
for f in range(1, end + 1, 2):
    sc.frame_set(f)
    for pb in rg.pose.bones:
        if any(abs(v) > 50 for v in pb.location):
            bad += 1
ok(bad == 0, "run cycle stays sane every frame")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

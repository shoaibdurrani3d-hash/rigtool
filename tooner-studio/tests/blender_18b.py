# Stage 18B tests (bpy): effects (wobble / stretch / shake, live, presets), lip sync from a named PSD (+ template),
# 2D head turn, wave Key keeps your values + direction, Key buttons switch Auto Keying on, fill mask from a picture,
# a sprite sheet and a video.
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
from tooner import fx as FX, packs as K, turn as T, gpwave as W, moodfill as MF, maskmedia as MM, facekit as F
from tooner.compat import fcurves_of

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

TMP = tempfile.mkdtemp()
sc = bpy.context.scene
bpy.ops.tooner.default_character(); rig = bpy.context.view_layer.objects.active
face = next(o for o in bpy.data.objects if o.get("tooner_face"))
pb = rig.pose.bones
# ---- effects
e = FX.add(rig, "upper_arm.R", "wobble", 10, 24, amount=0.6, speed=3)
r = lambda f: (sc.frame_set(f), pb["upper_arm.R"].rotation_euler[2])[1]
ok(abs(r(5)) < 1e-6 and abs(r(12)) > 0.05 and abs(r(40)) < 1e-6, "wobble only within its frames")
a1 = abs(r(12)); e.amount = 1.2; a2 = abs(r(12))
ok(a2 > a1 * 1.8, "effect updates live when a slider changes (%.3f -> %.3f)" % (a1, a2))
early, late = abs(r(12)), max(abs(r(f)) for f in range(28, 34))
ok(late < early, "wobble settles (fades out)")
FX.add(rig, "hips", "stretch", 10, 20, amount=0.6, speed=2); sc.frame_set(13)
ok(pb["hips"].scale[1] > 1.05 and pb["hips"].scale[0] < 0.98, "stretch: longer and thinner")
lay = "pk_eyes_ink" if "pk_eyes_ink" in face.data.layers else face.data.layers[0].name
FX.add(face, lay, "shake", 10, 30, amount=0.6, speed=12, axis="both")
L = face.data.layers[lay]
v = []
for f in (12, 13, 14):
    sc.frame_set(f); v.append(tuple(L.translation))
ok(len(set(v)) == 3, "shake on a face part")
FX.save_preset(rig, "t18 preset"); n0 = len(rig.tooner_fx)
FX.load_preset(rig, "t18 preset", 60)
ok(len(rig.tooner_fx) == 2 * n0 and rig.tooner_fx[-1].start >= 60, "effect presets save and load")
ok("Jelly landing" in FX.list_presets(), "built-in effect presets")
for i in reversed(range(len(rig.tooner_fx))):
    FX.remove(rig, i)
ok(not any(m.name.startswith("TFX") for fc in fcurves_of(rig) for m in fc.modifiers), "removing effects leaves the keys clean")
# ---- lip sync from a named PSD
cell, cols = 200, 3
names = ["rest", "A", "O", "MBP", "E", "FV"]
W_, H_ = cols * cell, 2 * cell
comp = np.full((H_, W_, 3), 255, np.uint8); layers = []
yy, xx = np.mgrid[0:H_, 0:W_]
for k, n in enumerate(names):
    px = np.zeros((H_, W_, 4), np.uint8)
    cx, cy = (k % cols) * cell + cell // 2, (k // cols) * cell + cell // 2
    rx, ry = {"rest": (60, 6), "A": (50, 45), "O": (30, 40), "MBP": (55, 4), "E": (65, 20), "FV": (40, 12)}[n]
    m = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
    px[m] = (120, 20, 30, 255); comp[m] = (120, 20, 30); layers.append(("mouth_" + n, px))
psd = os.path.join(TMP, "mouths.psd"); K.write_psd(psd, W_, H_, layers, comp)
ok([n for n, _ in K.psd_layers(psd)] == ["mouth_" + n for n in names], "PSD layer names read")
pack, _ = K.import_sheet(psd, "mouth", "T18 mouths", 2, 3)
ok(pack.get("visemes") == {"rest": 0, "A": 1, "O": 2, "MBP": 3, "E": 4, "FV": 5}, "sounds matched by layer name")
K.apply_pack(face, "T18 mouths", "mouth")
F.set_viseme(face, "O", 20); sc.frame_set(24)
ok(K.showing(face, "mouth") == 2, "sound button shows that mouth (keyed)")
tpl = K.write_lipsync_template(os.path.join(TMP, "tpl.psd"))
ok([n for n, _ in K.psd_layers(tpl)][1:] == K.LIPSYNC_ORDER and bpy.data.images.load(tpl).size[0] > 0, "lip-sync PSD template (named layers, Blender reads it)")
# ---- head turn
T.setup(face)
lay = "pk_eyes_ink" if "pk_eyes_ink" in face.data.layers else "pupil"
face["turn"] = 1.0; face.update_tag(); bpy.context.view_layer.update()
tx = face.data.layers[lay].translation[0]
ok(tx > 0.01 and face.data.layers[lay].scale[0] < 1.0, "head turn slides and narrows the eyes")
ears = face.data.layers.get("ears")
ok(ears is None or ears.translation[0] < 0, "ears go the other way")
face["turn_on_Eyes"] = 0; face.update_tag(); bpy.context.view_layer.update()
ok(abs(face.data.layers[lay].translation[0]) < 1e-6, "feature list: a part can stay out of the turn")
face["turn_on_Eyes"] = 1; face["turn"] = 0
K.apply_pack(face, "T18 mouths", "mouth")
mls = [L.name for L in face.data.layers if L.name.startswith("pk_mouth")]
ok(mls and all(face.data.animation_data.drivers.find('layers["%s"].translation' % n, index=0) is not None for n in mls), "turn still drives a newly loaded mouth")
# ---- wave: Key keeps your values; direction
for o in bpy.context.view_layer.objects: o.select_set(False)
face.select_set(True); bpy.context.view_layer.objects.active = face
sc.tool_settings.use_keyframe_insert_auto = False
bpy.ops.tooner.face_wave(preset="wavy")
face["wave_size"] = 0.077; sc.frame_set(30)
bpy.ops.tooner.face_wave(preset="", key=True)
sc.frame_set(31)
ok(abs(face["wave_size"] - 0.077) < 1e-6 and any(fc.data_path == '["wave_size"]' for fc in fcurves_of(face)), "wave Key keeps the values you set (and keys them)")
ok(sc.tool_settings.use_keyframe_insert_auto, "Key switches Auto Keying on")
ok("wave_dir" in face, "wave direction slider")
# ---- fill masks: still picture, sprite sheet, video
fill = MF.add_fill(face, "Rage", ("bubble",), 10)
from PIL import Image, ImageDraw
im = Image.new("RGBA", (200, 200), (0, 0, 0, 0)); ImageDraw.Draw(im).polygon([(100, 10), (190, 190), (10, 190)], fill=(255, 120, 0, 255))
pth = os.path.join(TMP, "tri.png"); im.save(pth)
MM.set_mask(fill, pth, show=True)
ok(len(fill.data.layers["mask"].frames) == 1 and fill.get("mask_picture"), "mask from a picture (+ the picture shown)")
sheet = Image.new("RGBA", (400, 200), (0, 0, 0, 0)); d = ImageDraw.Draw(sheet)
for i in range(4):
    x = (i % 2) * 200; y = (i // 2) * 100
    d.ellipse((x + 20, y + 10, x + 120 + i * 20, y + 90), fill=(255, 0, 0, 255))
sp = os.path.join(TMP, "sheet.png"); sheet.save(sp)
MM.set_mask(fill, sp, rows=2, cols=2, show=False)
ok(len(fill.data.layers["mask"].frames) == 4 and fill.modifiers.get("Mask loop"), "mask from a sprite sheet (4 frames, looping)")
vid = None
try:
    import subprocess
    frames_dir = os.path.join(TMP, "fr"); os.makedirs(frames_dir)
    for i in range(6):
        f = Image.new("RGB", (160, 160), "black"); ImageDraw.Draw(f).ellipse((20 + i * 8, 30, 120 + i * 4, 140), fill=(255, 140, 0))
        f.save(os.path.join(frames_dir, "f_%02d.png" % i))
    vid = os.path.join(TMP, "v.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "12", "-i", os.path.join(frames_dir, "f_%02d.png"), "-pix_fmt", "yuv420p", vid], check=True)
except Exception as ex:
    print("(no ffmpeg here to make a test video)", ex); vid = None
if vid:
    MM.set_mask(fill, vid, key="black", show=True)
    ok(fill["mask_frames"] >= 5 and len(fill.data.layers["mask"].frames) >= 5, "mask from a video (%d frames)" % fill["mask_frames"])
fill["mask_scale"] = 1.5; bpy.context.view_layer.update()
ok(abs(fill.data.layers["mask"].scale[0] - 1.5) < 1e-4, "mask size control")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

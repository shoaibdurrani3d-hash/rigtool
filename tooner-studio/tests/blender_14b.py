# Stage 14B tests (bpy): the Grease Pencil face kit — parts, 35 expressions as morphs with matched points, halfway
# morphs, feature controls and on-screen balls, saving expressions, lip sync, line styles, attaching to a character.
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "blender"))
import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
from tooner import facekit as F, rig as R

fails = 0; checks = 0
def ok(c, m):
    global fails, checks
    checks += 1
    if not c: fails += 1
    print(("ok   " if c else "FAIL ") + m)

def pts(face):
    face.update_tag(); bpy.context.view_layer.update()
    ev = face.evaluated_get(bpy.context.evaluated_depsgraph_get())
    return {L.name: [p.position.copy() for s in L.frames[0].drawing.strokes for p in s.points] for L in ev.data.layers}

face = F.build_face("Face", size=0.3)
names = [L.name for L in face.data.layers]
need = ["ears", "eye_white", "iris", "pupil", "highlight", "lid_lo", "lid_up", "brow", "nose", "lips", "mouth_inside", "tongue", "teeth_lo", "teeth_up", "mouth_line", "folds"]
ok(names == need, "every face part is its own Grease Pencil layer: " + ", ".join(names))
ok(len(F.EXPRESSIONS) == 35, "35 expressions")
counts = {}
for n, e in F.EXPRESSIONS.items():
    g = F.generate(e)
    counts[n] = tuple(len(s) for p in F.PARTS for s in g[p])
ok(len(set(counts.values())) == 1, "every expression has exactly the same points in every part (so it can morph)")
ok(not face.use_grease_pencil_lights, "flat colours (not shaded by scene lights)")
dr = face.data.layers["iris"].frames[0].drawing
ok(all(s.fill_id > 0 for s in dr.strokes), "filled parts carry a fill id (Blender 5 fills)")
base = pts(face)
F.set_expression(face, "happy"); hap = pts(face)
F.set_expression(face, "bored"); bor = pts(face)
F.set_expression(face, "happy", 0.5); face["x_bored"] = 0.5; mid = pts(face)
err = max((m - (a + b) / 2).length for part in mid for m, a, b in zip(mid[part], hap[part], bor[part]))
moved = max((a - b).length for part in hap for a, b in zip(hap[part], bor[part]))
ok(moved > 0.01 and err < 1e-4, "halfway between happy and bored is exactly halfway for every point (moved %.3f m, error %.6f)" % (moved, err))
g = F.generate(F.EXPRESSIONS["shocked"]); F.set_expression(face, "shocked"); sh = pts(face)
e2 = max(abs(sh["mouth_inside"][i].z - g["mouth_inside"][0][i][1] * 0.3) for i in range(len(sh["mouth_inside"])))
ok(e2 < 1e-4, "an expression at full weight is exactly its shape (%.6f)" % e2)
op = max(p.z for p in sh["mouth_inside"]) - min(p.z for p in sh["mouth_inside"])
ok(op > 0.03, "shocked opens the mouth (%.3f m)" % op)
F.set_expression(face, "calm")
ctl = F.add_controls(face)
ball = bpy.data.objects["Face_look"]
p0 = pts(face)["pupil"][0].x
ball.location = (0.3 * 0.22, 0, 0); p1 = pts(face)["pupil"][0].x; ball.location = (0, 0, 0)
ok(p1 - p0 > 0.01, "dragging the eye ball moves the pupils (%.3f m)" % (p1 - p0))
lid0 = min(p.z for p in pts(face)["lid_up"][:40])
bpy.data.objects["Face_blink_L"].location = (0, 0, 0.3 * F.CTL)
lid1 = min(p.z for p in pts(face)["lid_up"][:40]); bpy.data.objects["Face_blink_L"].location = (0, 0, 0)
ok(lid0 - lid1 > 0.03, "the eyelid slider closes that eye (lid edge down %.3f m)" % (lid0 - lid1))
F.set_mix_pair(face, "calm", "angry")
mb = bpy.data.objects["Face_mix"]; mb.location = (0, 0, 0.3 * F.CTL)
F.set_expression(face, "calm", 0.0)
ang = pts(face); F.set_mix_pair(face, "calm", "calm"); mb.location = (0, 0, 0)
F.set_expression(face, "angry"); ang2 = pts(face)
ok(max((a - b).length for a, b in zip(ang["brow"], ang2["brow"])) < 1e-4, "the expression slider at the end shows the 'to' expression")
F.set_expression(face, "calm")
face["v_O"] = 1.0; face["v_rest"] = 0.0; vo = pts(face); face["v_O"] = 0.0; face["v_rest"] = 1.0
ok(max(p.z for p in vo["mouth_inside"]) - min(p.z for p in vo["mouth_inside"]) > 0.02, "lip-sync mouths (O opens the mouth)")
face["f_smile"] = 0.6; face["f_open"] = 0.3
path = F.save_expression(face, "zz grin")
ok("x_zz grin" in face.get("tooner_extra", []) and "x_zz grin" in face.keys(), "a saved expression becomes a new control on the face")
face["f_smile"] = 0.0; face["f_open"] = 0.0
F.set_expression(face, "zz grin"); gr = pts(face)
ok(max(p.z for p in gr["mouth_inside"]) - min(p.z for p in gr["mouth_inside"]) > 0.01, "…and plays back as its shape")
os.remove(path)
F.set_line_style(face, "rough")
ok(any(m.type == "GREASE_PENCIL_NOISE" for m in face.modifiers) and face.modifiers[0].name == "Tooner face morph", "line style = Grease Pencil modifiers after the morph")
# a blink closes the eye from any expression (it pulls the lids to closed instead of adding on top)
F.set_line_style(face, "crisp")
F.set_expression(face, "calm"); face["f_blink_L"] = face["f_blink_R"] = 1.0; shut = pts(face)
F.set_expression(face, "bored"); bshut = pts(face)
errb = max((a - b).length for part in ("lid_up", "lid_lo") for a, b in zip(shut[part], bshut[part]))
ok(errb < 1e-5, "blink from 'bored' closes the lids exactly like from calm (no overshoot, err %.1e)" % errb)
face["f_blink_L"] = face["f_blink_R"] = 0.0
# on a character
rg = R.make_character(os.path.join(HERE, "..", "examples", "assets", "rusty_rig.svg"), "Rusty", 1.3)
c, r = F.face_area(rg)
f2 = F.build_face("Rusty_face", size=r); F.attach_to_character(f2, rg)
bpy.context.view_layer.update()
head = [o for o in rg.children if o.get("tooner_part") == "head"]
vs = [o.matrix_world @ v.co for o in head for v in o.data.vertices]
fc = f2.matrix_world.translation.copy()
ok(min(v.x for v in vs) < fc.x < max(v.x for v in vs) and min(v.z for v in vs) < fc.z < max(v.z for v in vs) and fc.y < min(v.y for v in vs), "the face sits on the head, in front of it")
rg.pose.bones["head"].rotation_euler.z = math.radians(20); rg.update_tag(); bpy.context.view_layer.update(); bpy.context.scene.frame_set(bpy.context.scene.frame_current)
ok((f2.matrix_world.translation - fc).length > 0.005, "…and moves with the head bone")
print("\n%d/%d checks passed" % (checks - fails, checks))
sys.exit(1 if fails else 0)

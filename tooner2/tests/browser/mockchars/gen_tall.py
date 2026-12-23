# Base character "Tall man" (Character System step 1, owner 2026-12-23: "make the bodies exactly the same as the reference" - the tall
# bearded man of the owner's family sheet; third-party art = measurements only, nothing of it is copied into the repo). Built with the
# Max / Mia generator (gen.py): one 3D model -> every view (0, 45, 90, 135, 180) rendered and traced with the SAME points per region,
# exported in the app's base format (src/data/chars/tall.json, read by modes/baseChars.ts).
# Measurements: the front view of the sheet, 567 px from the shoe soles (y 602) to the hair top (y 35) = model 0 .. 177;
# k = 177 / 567 model units per px, x from the torso's middle (x 452).
# Usage: python3 gen_tall.py <out dir> app      (writes <out dir>/tall.json)
#        python3 gen_tall.py <out dir> svg      (writes <out dir>/Tall.json with one SVG per view, for the check sheets)
import math, json, sys, copy
import numpy as np
import gen
gen.S = 12; gen.W, gen.H = int((gen.X1 - gen.X0) * gen.S), int((gen.Y1 - gen.Y0) * gen.S)      # finer than Max: thin limbs trace smoothly
from gen import Char, I3, rotz, roty, shade, smooth

K = 177.0 / 567.0
BEARD_ON, BEARD_ID = [True], [0]       # off while the head's skin shell is exported: the face skin goes on under the beard (the app clips the mouth to it)
def px(xi, yi): return ((xi - 452) * K, (602 - yi) * K)

def build_tall(app=False):
    mx = gen.build("m", app)                                   # Max: his head (face features, ears, the app's per-side feature layers)
    ch = Char("Tall"); ch.mode = "full"; ch.layers = copy.deepcopy(mx.layers)
    lid = {l["name"]: i for i, l in enumerate(ch.layers)}
    def recolour(name, col, ink=None):
        for l in ch.layers:
            if l["name"] == name or l["name"].startswith(name + " "): l["color"] = col; l["ink"] = ink or shade(col, 0.6)
    INK = "#1f1d24"
    skin = "#f2c29c"
    for nm, col in (("skin", skin), ("ear", skin), ("skin shade", "#e2a985"), ("hair", "#5a4a40"), ("top", "#3f8e98"), ("top trim", "#3a7f88"),
                    ("trousers", "#e6ddc8"), ("hips", "#e6ddc8"), ("belt", "#e6ddc8"), ("shoe", "#7a3f2a"), ("sole", "#55291b"), ("toe cap", "#7a3f2a"),
                    ("heel tab", "#7a3f2a"), ("laces", "#7a3f2a"), ("back pocket", "#d9cfb8")):
        recolour(nm, col)
    ch.layers[lid["hips"]]["line"] = True                         # his hips show between the shirt's hem and the legs: outlined
    for l in ch.layers: l["ink"] = INK if l["line"] else l["ink"]
    SK, EAR, SHIRT, TRIM, PANTS, HIPS, SHOE, SOLE = (lid[n] for n in ("skin", "ear", "top", "top trim", "trousers", "hips", "shoe", "sole"))
    # new layers (after Max's, so his head keeps its layer numbers)
    BEARD = ch.L("hair", "#9a8a80", ink=INK); BEARD_ID[0] = BEARD                    # named "hair": the app takes every "hair" layer of the head as hair
    ROLL = ch.L("sleeve roll", "#4a9aa4", ink=INK)               # the rolled-up sleeve
    POCKET = ch.L("shirt pocket", "#3f8e98", ink=INK, over=SHIRT)
    BUTTON = ch.L("button", "#1f1d24", False, SHIRT)
    COLLAR = ch.L("collar", "#3f8e98", ink=INK)
    CUFF = ch.L("trouser cuff", "#ece5d3", ink=INK)
    FING = ch.L("skin", skin, ink=INK)                           # every other finger: its own region, so a line shows between fingers
    ch.layers[FING]["name"] = "skin"

    # ---- head: Max's head, scaled to this man's head (sheet: face 96 px wide, hair top y 30, chin y 200) ----
    sx, sy, sz = 1.12, 1.5, 1.12
    pm, pt = np.array([0, 143.0, 0.5]), np.array([0, 125.5, 0.5])
    D = np.diag([sx, sy, sz]); Di = np.diag([1 / sx, 1 / sy, 1 / sz])
    def wrap(f):
        def g(p, tt): mx.mode = ch.mode; return f((p - pt) @ Di + pm, tt)
        return g
    for c, r, R, layer, tt in mx.parts["head"]:
        ch.add("head", pt + D @ (c - pm), r * np.array([sx, sy, sz]), wrap(layer) if callable(layer) else layer, R, tt)
    # the beard: painted ON the jaw (like the face features: no separate volume to stick out or cross the skin), plus a tuft under the chin
    my = 125.5 + sy * (150.3 - 143.0)
    skinish = {lid["skin"], lid["skin shade"], lid["blush"]} | {i for i, l in enumerate(ch.layers) if l["name"].startswith("blush ")}
    def bearded(f):
        def g(p, tt):
            ids = f(p, tt); x, y, z = p[:, 0], p[:, 1], p[:, 2]
            if not BEARD_ON[0]: return ids
            m = np.isin(ids, list(skinish)) & (y < 142.5 - 0.022 * x * x) & (z > -1.5)
            m &= ~((z > 2) & ((x / 6.6) ** 2 + ((y - my) / 3.0) ** 2 < 1))          # an opening round the mouth: the app's mouth layer (lip-sync) shows through
            ids = ids.copy(); ids[m] = BEARD; return ids
        return g
    ch.parts["head"] = [(c, r, R, bearded(l) if callable(l) else l, tt) for c, r, R, l, tt in ch.parts["head"]]
    ch.loft("head", [((0, 121.3, 5.0), (7.4, 4.0, 5.6)), ((0, 127.2, 3.2), (12.6, 4.8, 9.6))], 14, BEARD)
    HAIR0 = lid["hair"]
    def backhair(p, tt):                                            # the hair down the back of the head (Max's ends higher: a bare nape)
        y, z = p[:, 1], p[:, 2]; return np.where((z < -2.0) & (y > 127.0), HAIR0, -1)
    ch.loft("head", [((0, 133.0, -2.6), (13.6, 8.0, 12.4)), ((0, 145.0, -1.2), (16.2, 10.0, 14.6))], 10, backhair)
    ch.anchor["head"] = dict(at=(0, 150, 0), key=lambda z: 100)

    # ---- body: torso (shirt), neck ----
    hem = px(0, 368)[1]
    def torso(p, tt):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]; ids = np.full(len(p), SHIRT)
        ids[(z > 0) & (y > 113.2 - 0.12 * x * x) & (np.abs(x) < 6.2)] = COLLAR
        ids[(z > 1) & (x > -6.4) & (x < -1.6) & (y > 101.5) & (y < 109.0)] = POCKET
        for by in (108.5, 100.0, 91.5, 83.0):
            ids[(z > 2) & ((x - 1.4) ** 2 + (y - by) ** 2 < 0.55)] = BUTTON
        if app: ids[y < hem] = -1                                   # the hips are their own part (on the hips bone)
        else: ids[y < hem] = HIPS
        return ids
    ch.loft("body", [((0, 70.0, 0), (8.3, 5.0, 5.3)), ((0, 80.0, 0), (8.4, 6.0, 5.2)), ((0, 98.0, 0.2), (8.6, 6.0, 5.6)),
                     ((0, 108.5, 0), (10.6, 5.0, 5.8)), ((0, 114.0, -0.2), (11.4, 2.6, 5.2)), ((0, 117.0, -0.3), (5.5, 2.0, 4.0))], 34, torso)
    ch.loft("body", [((0, 112.0, -0.5), 3.6), ((0, 126.0, 0.3), 3.4)], 10, SK)                     # neck (under the beard)
    def hips(p, tt): return np.full(len(p), HIPS)
    if app:
        ch.loft("hips", [((0, 67.5, 0), (8.0, 5.0, 5.3)), ((0, 75.0, 0), (8.45, 5.0, 5.35))], 12, hips)
        ch.add("hips", (0, 67.0, 0), (8.2, 5.2, 5.4), hips); ch.anchor["hips"] = dict(at=(0, 70, 0), key=lambda z: 0.5)
    ch.anchor["body"] = dict(at=(0, 95, 0), key=lambda z: 0)

    # ---- arms (almost straight down), hands, legs, feet ----
    for side, sgn in (("L", 1), ("R", -1)):
        tilt = math.radians(3) * sgn; dirv = np.array([math.sin(tilt), -math.cos(tilt), 0]); Ra = rotz(tilt)
        Sj = np.array([10.9 * sgn, 111.5, 0]); El = Sj + dirv * 21.0; Wr = El + dirv * 18.7
        def sleeve(p, tt, Sj=Sj, dirv=dirv): return np.where((p - Sj) @ dirv < 19.2, SHIRT, SK)
        ch.loft("arm_" + side, [(Sj, 3.1), (Sj + dirv * 6, 2.75), (El - dirv * 1.5, 2.6)], 48, sleeve)
        ch.loft("arm_" + side, [(Sj + dirv * 19.0, 3.55), (Sj + dirv * 21.2, 3.8), (Sj + dirv * 23.4, 3.55)], 6, ROLL)
        ch.loft("arm_" + side, [(El + dirv * 1.5, 2.1), (Wr, 1.85)], 44, SK)
        # hand: a palm, three long fingers and a thumb (the sheet's cartoon hand), turned so the back shows a little from the front
        Hm = Ra @ roty(math.radians(-78) * sgn); hp = lambda d, z=0.0, x=0.0: Wr + Hm @ np.array([x, -d, z])
        ch.loft("hand_" + side, [(hp(0.5), (1.7, 2.0, 2.4)), (hp(4.5), (1.9, 3.8, 4.0)), (hp(8.8), (1.75, 3.2, 4.3))], 10, SK, Hm)
        for i, (zf, L, r, lay) in enumerate(((-2.9, 11.2, 1.42, FING), (0.0, 12.4, 1.5, SK), (2.9, 11.0, 1.38, FING))):
            ch.loft("hand_" + side, [(hp(8.4, zf * 0.92), r), (hp(8.4 + L * 0.55, zf * 1.06), r * 0.97), (hp(8.4 + L, zf * 1.14, 0.35), r * 0.86)], 22, lay)
        ch.loft("hand_" + side, [(hp(2.6, 3.4, 0.7), 1.6), (hp(7.2, 4.9, 1.2), 1.4), (hp(10.4, 5.2, 1.4), 1.2)], 14, FING)
        ch.anchor["arm_" + side] = dict(at=Sj, key=lambda z: z + 3 if z > -5 else -60 + z * 0.1); ch.anchor["hand_" + side] = dict(at=Sj, key=lambda z: z + 3.5 if z > -5 else -59.5 + z * 0.1)
        # legs: very long and thin, a little wider toward the rolled-up cuffs; bare ankles; shoes turned far out (the sheet's duck stance)
        Hp = np.array([3.6 * sgn, 69.5, 0]); Kn = np.array([3.8 * sgn, 41.0, 0.3]); An = np.array([4.2 * sgn, 6.4, -0.3])
        ch.loft("leg_" + side, [(Hp, 2.45), (Kn, 2.3)], 70, PANTS)
        ch.loft("leg_" + side, [(Kn, 2.3), (np.array([4.3 * sgn, 19.5, 0]), 2.62)], 60, PANTS)
        ch.loft("leg_" + side, [(np.array([4.6 * sgn, 18.6, 0]), (3.75, 1.2, 3.4)), (np.array([4.9 * sgn, 15.4, 0]), (3.95, 2.0, 3.5)), (np.array([5.0 * sgn, 12.5, 0]), (3.8, 1.1, 3.3))], 6, CUFF)
        ch.loft("leg_" + side, [(np.array([4.3 * sgn, 12.6, -0.2]), 1.75), (An + np.array([0, 0.6, 0]), 1.6)], 16, SK)
        Rt = roty(math.radians(72) * sgn); piv = np.array([4.3 * sgn, 0, -0.3]); fp = lambda y, z: piv + Rt @ np.array([0, y, z])
        def shoe(p, tt, Rt=Rt, piv=piv):
            y = p[:, 1]; ids = np.full(len(p), SHOE); ids[y < 1.1] = SOLE; ids[y < 0] = -1; return ids
        ch.loft("foot_" + side, [(fp(3.2, -2.6), (3.3, 3.2, 2.8)), (fp(3.3, 3.5), (3.6, 3.3, 4.6)), (fp(3.0, 11.0), (3.5, 3.0, 5.0)), (fp(2.4, 17.2), (2.7, 2.3, 2.4))], 40, shoe, Rt)
        ch.pitch["foot_" + side] = (math.radians(14), An)
        ch.anchor["leg_" + side] = dict(at=Hp, key=lambda z: -50 + z * 0.1); ch.anchor["foot_" + side] = dict(at=Hp, key=lambda z: -50.5 + z * 0.1)
        J = ch.joints; J["shoulder_" + side], J["elbow_" + side], J["wrist_" + side], J["hand_" + side] = Sj, El, Wr, Wr + dirv * 21
        J["hip_" + side], J["knee_" + side], J["ankle_" + side], J["toe_" + side] = Hp, Kn, An, fp(1.5, 16.0)
    ch.joints.update(hips=(0, 70, 0), chest=(0, 95, 0), neck=(0, 116, 0), head=(0, 124, 0.5), top=(0, 178.4, 0.5))
    return ch

if __name__ == "__main__":
    out, mode = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "app"
    views = [0, 45, 90, 135, 180]
    if mode == "app":
        ch = build_tall(True); r = gen.export_app(ch, views, 300 / 177.0)
        BEARD_ON[0] = False; r2 = gen.export_app(ch, views, 300 / 177.0); BEARD_ON[0] = True
        r["head"]["shell"] = r2["head"]["shell"]; r["head"]["feats"] = r2["head"]["feats"]      # the whole face under the beard; features placed on it
        bc = ch.layers[BEARD_ID[0]]["color"]; r["head"]["beard"] = [q for q in r["head"]["hair"] if q["f"] == bc]; r["head"]["hair"] = [q for q in r["head"]["hair"] if q["f"] != bc]
        r["name"] = "Tall man"; r["boneHands"] = False                   # his drawn hands are the reference's; bone hands are one click away
        json.dump(r, open(f"{out}/tall.json", "w"), separators=(",", ":")); print({p: len(v) for p, v in r["parts"].items()}, "shell", len(r["head"]["shell"]), "hair", len(r["head"]["hair"]))
    else:
        ch = build_tall(False); res = {}
        for deg in views: res[str(deg)] = gen.render_view(ch, deg); print(deg, res[str(deg)]["order"], flush=True)
        json.dump(dict(name=ch.name, box=[gen.X0, 0, gen.X1 - gen.X0, gen.Y1 - gen.Y0], views=res), open(f"{out}/Tall.json", "w"))

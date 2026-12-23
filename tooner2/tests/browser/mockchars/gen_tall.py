# Base character "Tall man" (Character System step 1, owner 2026-12-23: "make the bodies exactly the same as the reference"; then "create
# the SDF vector method to make the character look real and not stupid dummies"). Rebuilt from a TRACE of the owner's family sheet:
# every part's outline is taken from the sheet's front view (colour regions split along the drawn ink lines), inflated into an SDF volume
# (sdf.py: medial disks -> height field -> signed distance, neighbours melted at the joints), and every view (0, 45, 90, 135, 180) is
# sphere traced from those volumes and exported in the app's base format (src/data/chars/tall.json, read by modes/baseChars.ts).
# The sheet is third-party art: it is READ here (measurements / outlines) and never copied into the repo; pass its path on the command line.
# Face features: Max's painted face system (the app's own face generator), placed on this head.
# Usage: python3 gen_tall.py <out dir> app <sheet.jpg>      (writes <out dir>/tall.json)
#        python3 gen_tall.py <out dir> svg <sheet.jpg>      (writes <out dir>/Tall.json with one SVG per view, for the check sheets)
import math, json, sys, copy
import numpy as np
import cv2
from scipy import ndimage as nd
import gen
gen.S = 12; gen.MIN_AREA = 6.0; gen.W, gen.H = int((gen.X1 - gen.X0) * gen.S), int((gen.Y1 - gen.Y0) * gen.S)
import sdf
from sdf import SDFPart, field_from_mask, blend
from gen import Char, shade

K = 177.0 / 567.0                      # model units per sheet pixel: soles (y 602) to hair top (y 35)
XC, YB = 452.0, 602.0                  # sheet x of the torso's middle, sheet y of the soles
UP = 4                                 # the sheet is read at 4x
G = 0.25                               # SDF cell (model units)
BEARD_ON, BEARD_ID = [True], [0]
def mx_(xi): return (xi - XC) * K
def my_(yi): return (YB - yi) * K
def px_(x): return x / K + XC
def py_(y): return YB - y / K

# ------------------------------------------------------------------ reading the sheet: the man's outline, colour classes, parts
def read_sheet(path):
    im = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB).astype(float)
    B = cv2.resize(im, (im.shape[1] * UP, im.shape[0] * UP), interpolation=cv2.INTER_CUBIC)
    r, g, b = B[..., 0], B[..., 1], B[..., 2]; l = B.mean(2)
    bg = (np.abs(r - 139) < 20) & (np.abs(g - 136) < 16) & (np.abs(b - 129) < 16) & ((r - b) < 17)
    fig = (~bg).astype(np.uint8)
    m = np.zeros_like(fig); m[22 * UP:606 * UP, 380 * UP:536 * UP] = fig[22 * UP:606 * UP, 380 * UP:536 * UP]
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    man = (lab == lab[290 * UP, 445 * UP]).astype(np.uint8)
    inv = 1 - man; n2, l2, s2, _ = cv2.connectedComponentsWithStats(inv)
    for i in range(1, n2):
        if s2[i, 4] < 60 * UP * UP: man[l2 == i] = 1
    # ink lines sit ON the outline: the drawn shape's edge is the middle of its line (1.2 px in from the outer edge)
    edge = cv2.dilate((1 - man).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    solid = man.astype(bool) & ~edge.astype(bool)
    cls = np.zeros(l.shape, np.uint8)            # 1 shirt 2 trousers 3 skin 4 shoe 5 hair 6 beard 7 white (eyes, teeth)
    cls[(b > r + 25) & (g > r + 15)] = 1
    cls[(r > 185) & (g > 178) & (b > 155) & (r - b < 45)] = 2
    cls[(r > 175) & (r - b > 38) & (l > 120)] = 3
    cls[(r > 85) & (g < 95) & (r - b > 35) & (l < 110) & (l >= 55)] = 4
    cls[(l < 100) & (l >= 62) & (r - b < 35) & (r > 70) & (r < 115)] = 5
    cls[(r - b >= 14) & (r - b < 35) & (l >= 112) & (l < 150)] = 6
    cls[(r > 205) & (g > 205) & (b > 200)] = 7
    ink = l < 62; cls[ink] = 0; cls[man == 0] = 0
    yy = np.arange(cls.shape[0])[:, None] / UP
    cls[(cls == 5) & (yy > 214)] = 0                 # hair brown below the head = the dark edge of an ink line
    known = cls > 0
    _, idx = cv2.distanceTransformWithLabels((~known).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lut = np.zeros(idx.max() + 1, np.uint8); lut[idx[known]] = cls[known]; full = lut[idx]; full[man == 0] = 0
    # smooth the colour regions (the sheet's JPEG noise): each pixel takes the class most present around it (Gaussian 0.75 px)
    votes = np.stack([cv2.GaussianBlur((full == k).astype(np.float32), (0, 0), 3.0) for k in range(8)]); full = votes.argmax(0).astype(np.uint8); full[man == 0] = 0
    # drawn regions (split by the ink lines): fingers etc.
    _, reg = cv2.connectedComponents((man.astype(bool) & ~ink).astype(np.uint8))
    kr = reg > 0; _, idx2 = cv2.distanceTransformWithLabels((~kr).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lut2 = np.zeros(idx2.max() + 1, np.int32); lut2[idx2[kr]] = reg[kr]; regf = lut2[idx2]
    return man.astype(bool), solid, full, regf

def split_parts(man, cls):
    H4, W4 = man.shape; yy, xx = np.mgrid[0:H4, 0:W4] / UP
    xL = np.interp(yy, [250, 253, 262, 271, 283, 295, 325, 334, 364, 380, 388], [430, 428, 427, 426, 425, 424, 424, 422, 421, 420, 423])
    xR = np.interp(yy, [250, 256, 262, 274, 295, 304, 313, 325, 334, 346, 358, 364, 372, 383], [474, 477, 478, 479, 480, 480, 481, 482, 483, 484, 485, 485, 481, 478])
    P = {}
    headz = man & ((yy < 214) | ((cls == 6) & (yy < 222)))
    ear = headz & (cls == 3) & (xx < 421) & (yy > 112) & (yy < 152)
    beard = headz & ((cls == 6) | (cls == 7) | (cls == 0)) & (yy > 140)
    beard = nd.binary_fill_holes(nd.binary_opening(beard, iterations=2)) & headz & (yy > 138)
    lab, n = nd.label(beard); sizes = nd.sum(beard, lab, range(1, n + 1)); beard = lab == (1 + int(np.argmax(sizes)))
    jaw = ((xx - 457) / 47.0) ** 2 + ((yy - 128) / 72.0) ** 2 < 1
    P["skull"] = headz & ~ear & ~(beard & ~jaw); P["ear_R"] = ear; P["beard"] = beard
    body = man & ~headz
    torso = body & (yy < 388) & ((yy < 250) | ((xx > xL) & (xx < xR)))
    hips = nd.binary_opening(torso & (cls == 2), iterations=6); lab, n = nd.label(hips)
    hips = lab == (1 + int(np.argmax(nd.sum(hips, lab, range(1, n + 1)))))   # the trousers' top under the shirt's hem (one clean piece)
    P["hips"] = hips; P["body"] = torso & ~hips
    lab, n = nd.label(man & (yy >= 383) & (yy < 447))
    hR = lab == lab[415 * UP, 410 * UP]; hL = lab == lab[415 * UP, 490 * UP]
    P["hand_R"] = hR & (yy >= 386) & (xx < 432.5); P["hand_L"] = hL & (yy >= 383) & (xx > 468.8)
    hR, hL = P["hand_R"], P["hand_L"]
    # the arms start at the top of the shoulder (over the torso there): no flat cut across the shoulder
    xLs = np.where(yy < 250, 429.0, xL); xRs = np.where(yy < 250, 475.0, xR)
    P["arm_R"] = body & (yy >= 230) & (xx <= xLs) & ~P["hand_R"] & (yy < 390) & ~(torso & (yy >= 250))
    P["arm_L"] = body & (yy >= 230) & (xx >= xRs) & ~P["hand_L"] & (yy < 390) & ~(torso & (yy >= 250))
    legs = body & (yy >= 386) & (yy < 580) & ~hR & ~hL & ~torso
    P["leg_R"] = legs & (xx < 449.6); P["leg_L"] = legs & (xx >= 449.6)
    feet = body & (yy >= 579)
    P["foot_R"] = feet & (xx < 447.0); P["foot_L"] = feet & (xx >= 447.0)
    return P

# ------------------------------------------------------------------ the character
def build_tall(path, app=False):
    man, solid, cls, regf = read_sheet(path)
    PM = split_parts(man, cls)
    def sampler(img):
        def at(x, y):                             # model x, y -> the sheet image value (nearest)
            u = np.clip(np.round(px_(x) * UP).astype(int), 0, img.shape[1] - 1); v = np.clip(np.round(py_(y) * UP).astype(int), 0, img.shape[0] - 1)
            return img[v, u]
        return at
    cls_at, reg_at = sampler(cls), sampler(regf)
    def maskfn(name, outer=True):                 # outer: pulled in from the background by half a line (not from the neighbour parts)
        m = (PM[name] & solid if outer else PM[name]).astype(np.float32)
        m = cv2.GaussianBlur(m, (0, 0), 3.0) > 0.5                  # smooth the sheet's pixel / JPEG edge (0.75 px of the sheet)
        at = sampler(m)
        return lambda X, Y: at(X, Y).astype(bool)

    mx = gen.build("m", app)                                    # Max: his face system (painted features, per-side layers for the app)
    ch = Char("Tall"); ch.mode = "full"; ch.layers = copy.deepcopy(mx.layers)
    lid = {l["name"]: i for i, l in enumerate(ch.layers)}
    INK = "#1f1d24"; skin = "#f2c29c"
    def recolour(name, col):
        for l in ch.layers:
            if l["name"] == name or l["name"].startswith(name + " "): l["color"] = col; l["ink"] = shade(col, 0.6)
    for nm, col in (("skin", skin), ("ear", skin), ("skin shade", "#e2a985"), ("hair", "#5a4a40"), ("top", "#3f8e98"), ("top trim", "#3a7f88"),
                    ("trousers", "#e6ddc8"), ("hips", "#e6ddc8"), ("belt", "#e6ddc8"), ("shoe", "#7a3f2a"), ("sole", "#55291b")):
        recolour(nm, col)
    ch.layers[lid["hips"]]["line"] = True
    for l in ch.layers: l["ink"] = INK if l["line"] else l["ink"]
    SK, EAR, HAIR, SK2, SHIRT, PANTS, HIPS, SHOE, SOLE = (lid[n] for n in ("skin", "ear", "hair", "skin shade", "top", "trousers", "hips", "shoe", "sole"))
    FEAT = [i for i, l in enumerate(ch.layers) if l.get("over") == SK and i != SK2]
    BEARD = ch.L("hair", "#9a8a80", ink=INK); BEARD_ID[0] = BEARD
    ROLL = ch.L("sleeve roll", "#4a9aa4", ink=INK)
    POCKET = ch.L("shirt pocket", "#3f8e98", ink=INK, over=SHIRT)
    BUTTON = ch.L("button", "#1f1d24", False, SHIRT)
    COLLAR = ch.L("collar", "#3f8e98", ink=INK)
    CUFF = ch.L("trouser cuff", "#ece5d3", ink=INK)
    FING = ch.L("skin", skin, ink=INK)

    def box(name, zr, pad=1.2):
        v, u = np.nonzero(PM[name]); xs, ys = mx_(u / UP), my_(v / UP)
        return (xs.min() - pad, xs.max() + pad, ys.min() - pad, ys.max() + pad, -zr, zr)

    # ---- head: skull (face + hair outline), beard in front of the jaw, ears; Max's face features painted on the skull
    face_fn = next(l for c, r, R, l, tt in mx.parts["head"] if callable(l))
    ex, ey = mx_(464.5), my_(110.5)                              # the middle between his eyes on the sheet
    skull = field_from_mask(maskfn("skull"), box("skull", 20.0), G, None, dz=0.92)
    zs = np.linspace(20, -20, 400); dd = skull.at(np.stack([np.full(400, ex + 5.8), np.full(400, ey), zs], 1)); zeye = float(zs[np.argmax(dd < 0)])
    zc = zeye - 5.8 / math.tan(0.41); sxy = math.hypot(5.8, zeye - zc) / 13.6; sy = (ey - my_(160.0)) / (160.4 - 150.3)
    def to_max(p):                                               # this head -> Max's head (his eyes at azimuth 0.41, y 160.4; mouth y 150.3)
        q = np.empty_like(p); q[:, 0] = (p[:, 0] - ex) / sxy; q[:, 1] = (p[:, 1] - ey) / sy + 160.4; q[:, 2] = (p[:, 2] - zc) / sxy + 0.5; return q
    NAPE = my_(150.0)
    def skull_layer(p, tt):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]; c = cls_at(x, y)
        ids = np.full(len(p), SK)
        ids[(c == 5) & (y > my_(118))] = HAIR                                    # his hair (dark brown) is above the eyes; lower = ink edges
        nape = my_(160) + 7.0 * ((x - mx_(458)) / 12.0) ** 2                    # the hair's lower edge at the back: lowest in the middle
        ids[(z < -1.5) & (y > nape)] = HAIR                                     # the back of the head
        ids[(z < 2.5) & (y > my_(62))] = HAIR                                     # the top, round to the sides
        if BEARD_ON[0]: ids[(c == 6) & (y < my_(138)) & (z > -4)] = BEARD
        if ch.mode != "shell":
            mx.mode = ch.mode; mf = face_fn(to_max(p), tt); f = np.isin(mf, FEAT) & (z > 0); ids[f] = mf[f]
        return ids
    skull.layer = skull_layer
    def beard_layer(p, tt): return np.full(len(p), BEARD if BEARD_ON[0] and ch.mode != "feat" else -1)        # set forward: from behind the jaw hides it
    beard = field_from_mask(maskfn("beard"), box("beard", 20.0), G, beard_layer, dz=0.45, z0=5.5)
    def ear_layer(p, tt): return np.full(len(p), EAR)
    earR = field_from_mask(maskfn("ear_R"), box("ear_R", 8.0), G, ear_layer, dz=0.45, z0=-1.0)
    # his other ear (hidden by the face from the front): the same ear mirrored about the face's middle and moved in, set back
    v, u = np.nonzero(PM["ear_R"]); mid = 457.0
    PM["ear_L"] = np.zeros_like(PM["ear_R"]); uu = np.clip(np.round(2 * mid * UP - u - 14 * UP).astype(int), 0, man.shape[1] - 1); PM["ear_L"][v, uu] = True
    PM["ear_L"] = nd.binary_closing(PM["ear_L"], iterations=2)
    earL = field_from_mask(maskfn("ear_L", False), box("ear_L", 10.0), G, ear_layer, dz=0.45, z0=-6.0)
    ch.parts["head"] = SDFPart([skull, beard, earR, earL])
    ch.anchor["head"] = dict(at=(0, my_(150), 0), key=lambda z: 100)

    # ---- body (shirt, collar, pocket, buttons, neck), hips
    hem_y = my_(362)
    def body_layer(p, tt):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]; c = cls_at(x, y); ids = np.full(len(p), SHIRT)
        ids[(c == 3) & ((z > 0) | (py_(y) < 222))] = SK                         # the open neck of the shirt (front only)
        cx = np.abs(px_(x) - 455.0); cy = py_(y)
        ids[(c == 1) & (cy < 250) & (cx < 23 - (cy - 222) * 0.55) & (z > 0)] = COLLAR
        ids[(z > 1) & (px_(x) > 431) & (px_(x) < 452) & (cy > 261) & (cy < 282)] = POCKET
        for bx, by in ((462, 268), (461, 305), (460, 331), (459, 356)):
            ids[(z > 1) & ((px_(x) - bx) ** 2 + (cy - by) ** 2 < 3.2)] = BUTTON
        return ids
    bodyF = field_from_mask(maskfn("body"), box("body", 12.0), G, body_layer, dz=0.72)
    neck = field_from_mask(lambda X, Y: ((np.abs(px_(X) - 455) < 9) & (py_(Y) > 205) & (py_(Y) < 236)), (mx_(440), mx_(470), my_(238), my_(203), -6, 6), G,
                           lambda p, tt: np.full(len(p), SK), dz=0.9, z0=-0.8)
    def hips_layer(p, tt): return np.full(len(p), HIPS)
    hipsF = field_from_mask(maskfn("hips"), box("hips", 10.0), G, hips_layer, dz=0.74)
    ch.parts["body"] = SDFPart([bodyF, neck]); ch.anchor["body"] = dict(at=(0, my_(300), 0), key=lambda z: 0)
    ch.parts["hips"] = SDFPart([hipsF]); ch.anchor["hips"] = dict(at=(0, my_(380), 0), key=lambda z: 0.5)

    # ---- arms, hands, legs, feet
    J = ch.joints
    sides = dict(R=dict(sh=(417, 250), el=(415, 318), wr=(414, 386), hd=(412, 443), hp=(440, 390), kn=(437, 470), an=(437, 575), toe=(385, 594)),
                 L=dict(sh=(484, 250), el=(487, 318), wr=(487, 383), hd=(490, 443), hp=(460, 390), kn=(460, 470), an=(457, 575), toe=(514, 594)))
    def arm_layer(p, tt):
        x, y = p[:, 0], p[:, 1]; c = cls_at(x, y); ids = np.where(c == 1, SHIRT, SK)
        cy = py_(y); ids[(c == 1) & (cy > 306) & (cy < 331)] = ROLL; return ids
    def hand_layer(p, tt):
        r = reg_at(p[:, 0], p[:, 1]); return np.where(r % 2 == 0, SK, FING)
    def leg_layer(p, tt):
        x, y = p[:, 0], p[:, 1]; c = cls_at(x, y); cy = py_(y)
        ids = np.where(cy > 560, SK, PANTS); ids[(cy > 541) & (cy <= 560)] = CUFF; return ids
    def foot_layer(p, tt): return np.where(p[:, 1] < 0.55, SOLE, SHOE)
    F = {}
    for side, s in sides.items():
        F["arm_" + side] = field_from_mask(maskfn("arm_" + side), box("arm_" + side, 8.0), G, arm_layer, dz=1.0)
        F["hand_" + side] = field_from_mask(maskfn("hand_" + side), box("hand_" + side, 8.0), G, hand_layer, dz=0.7)
        F["leg_" + side] = field_from_mask(maskfn("leg_" + side), box("leg_" + side, 8.0), G, leg_layer, dz=1.0)
        F["foot_" + side] = field_from_mask(maskfn("foot_" + side), box("foot_" + side, 10.0), G, foot_layer, dz=1.5)
        P3 = lambda q, z=0.0: np.array([mx_(q[0]), my_(q[1]), z])
        Sj, El, Wr, Hd, Hp, Kn, An, Toe = (P3(s[k]) for k in ("sh", "el", "wr", "hd", "hp", "kn", "an", "toe"))
        J["shoulder_" + side], J["elbow_" + side], J["wrist_" + side], J["hand_" + side] = Sj, El, Wr, Hd
        J["hip_" + side], J["knee_" + side], J["ankle_" + side], J["toe_" + side] = Hp, Kn, An, Toe
        ch.anchor["arm_" + side] = dict(at=Sj, key=lambda z: z + 3 if z > -5 else -60 + z * 0.1); ch.anchor["hand_" + side] = dict(at=Sj, key=lambda z: z + 3.5 if z > -5 else -59.5 + z * 0.1)
        ch.anchor["leg_" + side] = dict(at=Hp, key=lambda z: -50 + z * 0.1); ch.anchor["foot_" + side] = dict(at=Hp, key=lambda z: -50.5 + z * 0.1)
    # ---- melt neighbours together at the joints (each keeps its own part; the fillet is shared between them)
    own = lambda name: maskfn(name, False)
    for side in ("R", "L"):
        for a, b, k, j, reach in (("body", "arm_", 1.6, "shoulder_", 7.0), ("arm_", "hand_", 1.2, "wrist_", 4.0), ("hips", "leg_", 1.4, "hip_", 6.0), ("leg_", "foot_", 1.0, "ankle_", 3.5)):
            na = a if a in ("body", "hips") else a + side; nb = b + side
            fa = bodyF if na == "body" else hipsF if na == "hips" else F[na]; fb = F[nb]
            blend(fa, fb, k, J[j + side], reach, own(na)); blend(fb, fa, k, J[j + side], reach, own(nb))
    blend(bodyF, hipsF, 1.4, (0, hem_y, 0), 9.0, own("body")); blend(hipsF, bodyF, 1.4, (0, hem_y, 0), 9.0, own("hips"))
    for side in ("L", "R"):
        for k in ("arm_", "hand_", "leg_", "foot_"): ch.parts[k + side] = SDFPart([F[k + side]])
    ch.joints.update(hips=(0, my_(380), 0), chest=(0, my_(300), 0), neck=(0, my_(222), 0), head=(0, my_(205), 0.5), top=(0, my_(30), 0.5))
    return ch

if __name__ == "__main__":
    out, mode, sheet = sys.argv[1], sys.argv[2], sys.argv[3]
    views = [0, 45, 90, 135, 180]
    if mode == "app":
        ch = build_tall(sheet, True); r = gen.export_app(ch, views, 300 / 177.0)
        BEARD_ON[0] = False; r2 = gen.export_app(ch, views, 300 / 177.0); BEARD_ON[0] = True
        r["head"]["shell"] = r2["head"]["shell"]; r["head"]["feats"] = r2["head"]["feats"]      # the whole face under the beard; features placed on it
        bc = ch.layers[BEARD_ID[0]]["color"]; r["head"]["beard"] = [q for q in r["head"]["hair"] if q["f"] == bc]; r["head"]["hair"] = [q for q in r["head"]["hair"] if q["f"] != bc]
        r["name"] = "Tall man"; r["boneHands"] = False
        json.dump(r, open(f"{out}/tall.json", "w"), separators=(",", ":")); print({p: len(v) for p, v in r["parts"].items()}, "shell", len(r["head"]["shell"]), "hair", len(r["head"]["hair"]))
    else:
        ch = build_tall(sheet, False); res = {}
        for deg in views: res[str(deg)] = gen.render_view(ch, deg); print(deg, res[str(deg)]["order"], flush=True)
        json.dump(dict(name=ch.name, box=[gen.X0, 0, gen.X1 - gen.X0, gen.Y1 - gen.Y0], views=res), open(f"{out}/Tall.json", "w"))

# Character generator (mockup): a character = 3D volumes (lofts of ellipsoids) per part; each view = a z-buffer render per part with a
# layer id per pixel (colour regions; the face is painted on the head surface), traced into smooth vector paths. Same model -> every
# view matches. Output: one SVG per view (a <g> per part, parts in draw order) + the joints projected in that view.
import math, json, sys
import numpy as np

S = 6                                   # pixels per model unit while rasterising
X0, X1, Y0, Y1 = -50.0, 50.0, -8.0, 186.0
W, H = int((X1 - X0) * S), int((Y1 - Y0) * S)
INK = "#2b2430"
MIN_AREA = 0.0                          # export: colour regions smaller than this (model units^2) are dropped (0 = keep all, as Max / Mia)

def Rv(th):
    c, s = math.cos(th), math.sin(th)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def roty(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def shade(col, k): return "#" + "".join(f"{max(0, min(255, round(int(col[i:i + 2], 16) * k))):02x}" for i in (1, 3, 5))
def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
I3 = np.eye(3)

class Char:
    def __init__(self, name): self.name, self.layers, self.parts, self.anchor, self.joints, self.pitch = name, [], {}, {}, {}, {}
    def L(self, name, color, line=True, over=None, ink=None):     # over = painted on that layer's surface (always drawn after it)
        self.layers.append(dict(name=name, color=color, line=line, over=over, rank=0 if over is None else len(self.layers), ink=ink or shade(color, 0.6))); return len(self.layers) - 1
    def add(self, part, c, r, layer, R=I3, tt=0.0):          # one ellipsoid; layer = id or f(points Nx3, tt) -> ids (-1 = cut away)
        self.parts.setdefault(part, []).append((np.array(c, float), np.array(r, float), R, layer, tt))
    def loft(self, part, keys, n, layer, R=I3):              # keys: [(centre, radii)] interpolated: a smooth volume
        ks = [(np.array(c, float), np.array(r if hasattr(r, "__len__") else [r, r, r], float)) for c, r in keys]
        m = len(ks) - 1
        for i in range(n):
            t = i / (n - 1) * m; k = min(int(t), m - 1); f = t - k
            self.add(part, ks[k][0] * (1 - f) + ks[k + 1][0] * f, ks[k][1] * (1 - f) + ks[k + 1][1] * f, layer, R, i / (n - 1))

def part_view(ch, name, th):            # view matrix + shift of a part: yaw, then (feet) a look from a little above about its joint
    V = Rv(th); pt = ch.pitch.get(name)
    if not pt: return V, np.zeros(3)
    a, piv = pt; c, s = math.cos(a), math.sin(a); P = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return P @ V, (np.eye(3) - P) @ (V @ np.array(piv, float))
def render_part(ch, prims, th, name=""):
    V, sh = part_view(ch, name, th); depth = np.full((H, W), -1e9); lid = np.full((H, W), -1, np.int32)
    for c, r, Rp, layer, tt in prims:
        cv = V @ c + sh; ext = float(r.max()) + 0.5
        j0, j1 = max(0, int((cv[0] - ext - X0) * S)), min(W, int((cv[0] + ext - X0) * S) + 2)
        i0, i1 = max(0, int((Y1 - cv[1] - ext) * S)), min(H, int((Y1 - cv[1] + ext) * S) + 2)
        if j1 <= j0 or i1 <= i0: continue
        Xs = X0 + (np.arange(j0, j1) + 0.5) / S; Ys = Y1 - (np.arange(i0, i1) + 0.5) / S
        Xg, Yg = np.meshgrid(Xs, Ys)
        A = Rp.T @ V.T; b = Rp.T @ (V.T @ sh + c)
        u = [A[k, 0] * Xg + A[k, 1] * Yg - b[k] for k in range(3)]; d = A[:, 2]
        qa = sum(d[k] ** 2 / r[k] ** 2 for k in range(3)); qb = 2 * sum(u[k] * d[k] / r[k] ** 2 for k in range(3)); qc = sum(u[k] ** 2 / r[k] ** 2 for k in range(3)) - 1
        disc = qb * qb - 4 * qa * qc; hit = disc > 0
        if not hit.any(): continue
        t = (-qb + np.sqrt(np.where(hit, disc, 0))) / (2 * qa)
        sub_d = depth[i0:i1, j0:j1]; win = hit & (t > sub_d)
        if not win.any(): continue
        if callable(layer):
            loc = np.stack([u[k][win] + t[win] * d[k] for k in range(3)], 1); pts = loc @ Rp.T + c
            ids = layer(pts, tt); ok = ids >= 0
            ii, jj = np.nonzero(win); ii, jj = ii[ok], jj[ok]
            sub_d[ii, jj] = t[win][ok]; lid[i0:i1, j0:j1][ii, jj] = ids[ok]
        else:
            sub_d[win] = t[win]; lid[i0:i1, j0:j1][win] = layer
    return lid, depth

def trace(mask):                        # outer outlines of a pixel mask -> closed polylines (pixel corners), clockwise
    m = np.pad(mask, 1); out = []
    ys, xs = np.nonzero(m & ~(np.roll(m, 1, 0) & np.roll(m, -1, 0) & np.roll(m, 1, 1) & np.roll(m, -1, 1)))
    nxt = {}
    def seg(a, b): nxt.setdefault(a, []).append(b)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if not m[y - 1, x]: seg((x, y), (x + 1, y))
        if not m[y, x + 1]: seg((x + 1, y), (x + 1, y + 1))
        if not m[y + 1, x]: seg((x + 1, y + 1), (x, y + 1))
        if not m[y, x - 1]: seg((x, y + 1), (x, y))
    while nxt:
        a0 = next(iter(nxt)); p = a0; loop = []
        while True:
            loop.append(p); ends = nxt[p]; q = ends.pop()
            if not ends: del nxt[p]
            p = q
            if p == a0: break
        P = np.array(loop, float) - 1
        area = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
        if area > 5 * S * S / 36 * 6: out.append(P)          # outer loops only (holes are negative), no specks
    return out

def rdp(P, eps):
    if len(P) < 3: return P
    a, b = P[0], P[-1]; ab = b - a; n = np.hypot(*ab)
    d = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / n if n > 1e-9 else np.hypot(P[:, 0] - a[0], P[:, 1] - a[1])
    i = int(d.argmax())
    if d[i] <= eps: return np.array([a, b])
    return np.vstack([rdp(P[: i + 1], eps)[:-1], rdp(P[i:], eps)])

def to_path(P, fmt=None):               # smooth closed curve through a traced outline (model units, y down from the top; fmt = another output space)
    for _ in range(2): P = (np.roll(P, 2, 0) + 2 * np.roll(P, 1, 0) + 3 * P + 2 * np.roll(P, -1, 0) + np.roll(P, -2, 0)) / 9
    k = int(np.hypot(P[:, 0] - P[0, 0], P[:, 1] - P[0, 1]).argmax())
    Q = np.vstack([rdp(P[: k + 1], 0.45)[:-1], rdp(np.vstack([P[k:], P[:1]]), 0.45)[:-1]]) / S
    n = len(Q)
    if n < 3: return ""
    f = fmt or (lambda v: f"{v[0] + X0:.2f} {v[1]:.2f}")
    s = "M " + f(Q[0])
    def handle(a, b, c):                 # tangent handle at b (towards c), short at sharp corners and never longer than the segment allows
        t = c - a; L = np.hypot(*t); e1, e2 = b - a, c - b; l1, l2 = np.hypot(*e1), np.hypot(*e2)
        if L < 1e-9 or l1 < 1e-9 or l2 < 1e-9: return np.zeros(2)
        cosang = float(e1 @ e2) / (l1 * l2)
        if cosang < 0.5: return np.zeros(2)                  # a corner (turn of 60 deg or more) stays a corner
        return t / L * min(L / 6, 0.38 * min(l1, l2))
    for i in range(n):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[(i + 1) % n], Q[(i + 2) % n]
        s += " C " + f(p1 + handle(p0, p1, p2)) + " " + f(p2 - handle(p1, p2, p3)) + " " + f(p2)
    return s + " Z"

def render_view(ch, deg, lw=0.75):
    th = math.radians(deg); V = Rv(th); parts = []
    for name, prims in ch.parts.items():
        lid, depth = render_part(ch, prims, th, name); paths = []
        zs = {int(k): float(depth[lid == k].mean()) for k in np.unique(lid[lid >= 0])}
        for k in zs:
            L = ch.layers[k]; z = (zs.get(L["over"], zs[k]) if L["over"] is not None else zs[k], L["rank"])
            for P in trace(lid == k):
                d = to_path(P)
                if d: paths.append((z, f'<path d="{d}" fill="{L["color"]}"' + (f' stroke="{L["ink"]}" stroke-width="{lw}" stroke-linejoin="round"' if L["line"] else "") + f' data-layer="{L["name"]}"/>'))
        paths.sort(key=lambda q: q[0])
        zdep = float((V @ np.array(ch.anchor[name]["at"], float))[2])
        parts.append((ch.anchor[name]["key"](zdep), name, "".join(q[1] for q in paths)))
    parts.sort(key=lambda q: q[0])
    joints = {}
    for k, v in ch.joints.items():
        Vp, shp = part_view(ch, "foot_" + k[-1], th) if k.startswith("toe_") else (V, np.zeros(3)); q = Vp @ np.array(v, float) + shp
        joints[k] = [round(float(q[0]), 2), round(Y1 - float(q[1]), 2)]
    body = "".join(f'<g id="{n}">{p}</g>' for _, n, p in parts)
    return dict(svg=body, order=[n for _, n, _ in parts], joints=joints)

# ------------------------------------------------------------------ the two characters
def build(kind, app=False):
    F = kind == "f"; ch = Char("Mia" if F else "Max"); ch.mode = "full"
    skin = "#f3c9a5" if F else "#eebd97"; skin2 = "#e3ab86" if F else "#dba57f"
    hairc = "#8f3b25" if F else "#4b3427"
    SK = ch.L("skin", skin); EAR = ch.L("ear", skin); HAIR = ch.L("hair", hairc)
    BLUSH = ch.L("blush", "#f0a79a" if F else "#e7a88c", False, SK); SK2 = ch.L("skin shade", skin2, False, SK)
    MOUTH = ch.L("mouth", "#c4545a" if F else "#8a3d3a", False, SK); BROW = ch.L("brow", "#6b2a1b" if F else "#3a281e", False, SK)
    LASH = ch.L("lash", "#2a2026", False, SK); WHITE = ch.L("eye white", "#ffffff", True, SK, "#2a2026"); PUP = ch.L("pupil", "#2a2026", False, SK); HI = ch.L("eye light", "#ffffff", False, SK)
    SHIRT = ch.L("top", "#f2b134" if F else "#3f8fd2"); TRIM = ch.L("top trim", "#fff3d6" if F else "#e9f3fb", False, SHIRT)
    PANTS = ch.L("trousers", "#4f6fb3" if F else "#3a4160"); HIPS = ch.L("hips", "#4f6fb3" if F else "#3a4160", False); BELT = ch.L("belt", "#6b4a34" if F else "#2a2f45", False)
    SHOE = ch.L("shoe", "#ee6f68" if F else "#f1efe9"); SOLE = ch.L("sole", "#ffffff" if F else "#c9412f")
    TOE = ch.L("toe cap", "#ffffff" if F else "#d9d6cf", True, SHOE); HEEL = ch.L("heel tab", "#c9504b" if F else "#c9412f", False, SHOE); LACE = ch.L("laces", "#ffe9e6" if F else "#8f8b84", False, SHOE)
    POCKET = ch.L("back pocket", shade("#4f6fb3" if F else "#3a4160", 0.84), False, HIPS)
    # the app's head: the face features are their own layers per side (l = screen left from the front), drawn once (front) and moved per angle
    SIDED = {}
    if app:
        for base in (BLUSH, BROW, LASH, WHITE, PUP, HI):
            L0 = ch.layers[base]; SIDED[base] = [ch.L(L0["name"] + " " + sd, L0["color"], L0["line"], SK, L0["ink"]) for sd in ("l", "r")]
    k = 0.955 if F else 1.0                                  # she is a little shorter
    sh = 16.0 if F else 18.6; waist = 11.0 if F else 13.4; hipw = 15.0 if F else 14.4; chestw = 15.4 if F else 17.6
    arm_r = (4.7, 4.0, 3.9, 3.2) if F else (5.7, 4.8, 4.7, 3.7); leg_r = (8.2, 6.2, 6.0, 4.6) if F else (8.6, 6.7, 6.5, 5.0)

    # ---- head: a skull-to-jaw volume; the face is painted on its surface (azimuth a round the head, height y)
    hc = np.array([0, 161.0, 0.5]); Rf = 13.6
    eye_a, eye_y = 0.41, 160.4; ew, eh = (3.5, 4.4) if F else (3.2, 3.9)
    def face(p, tt):
        x, y, z = p[:, 0], p[:, 1], p[:, 2] - hc[2]; a = np.arctan2(x, z); ids = np.full(len(p), SK); front = z > 0
        da0 = np.abs(a) - eye_a; ex = da0 * Rf; ey = y - eye_y
        ids[front & (((np.abs(a) - 0.66) * Rf / 2.6) ** 2 + ((y - 154.6) / 1.5) ** 2 < 1)] = BLUSH
        ids[front & ((a * Rf / 1.5) ** 2 + ((y - 154.3) / 0.8) ** 2 < 1)] = SK2                                   # under the nose
        mw, mt = (3.6, 0.9) if F else (4.3, 0.62); my = 150.3 + 0.075 * (a * Rf) ** 2
        ids[front & (np.abs(a * Rf) < mw) & (np.abs(y - my) < mt * (1 - 0.55 * (a * Rf / mw) ** 2))] = MOUTH
        by = eye_y + eh + (2.3 if F else 2.0) - 0.05 * (ex - 0.4) ** 2 - (0.0 if F else 0.04 * ex)
        ids[front & (np.abs(ex - 0.2) < (3.4 if F else 3.9)) & (np.abs(y - by) < (0.55 if F else 0.95))] = BROW
        lash = front & ((ex / (ew + 0.75)) ** 2 + ((ey - 0.35) / (eh + 0.75)) ** 2 < 1) & (ey > eh * (0.15 if F else 0.42))
        if F: lash |= front & (ex > ew * 0.55) & (ex < ew + 1.9) & (np.abs(ey - eh * 0.55 - 0.35 * (ex - ew)) < 0.5)      # a little flick
        ids[lash] = LASH
        white = front & ((ex / ew) ** 2 + (ey / eh) ** 2 < 1); ids[white] = WHITE
        ids[white & (((ex + 0.35) / (2.05 if F else 1.8)) ** 2 + ((ey + 0.3) / (2.7 if F else 2.3)) ** 2 < 1)] = PUP
        ids[white & (((ex + 0.35 - 0.75 * np.sign(a) * 1) / 0.62) ** 2 + ((ey - 0.75) / 0.72) ** 2 < 1)] = HI
        if ch.mode == "shell": ids[(ids != SK) & (ids != SK2)] = SK                    # the head alone (the features are layers of their own)
        elif ch.mode == "feat":
            for base, (l, r) in SIDED.items(): m = ids == base; ids[m & (a < 0)] = l; ids[m & (a >= 0)] = r
        return ids
    ch.loft("head", [((0, 152.4, 3.0), (10.4, 9.4, 10.9)), ((0, 156.5, 1.6), (12.6, 12.0, 13.3)), (hc, (13.6, 14.8, 14.6))], 14, face)
    ch.add("head", (0, 155.6, 14.7), (2.0, 2.3, 2.9), face)                                                         # nose
    for sx in (-1, 1): ch.add("head", (13.3 * sx, 158.0, -0.8), (2.3, 4.0, 2.8), EAR)
    # hair: a shell over the skull, cut along a drawn hairline
    def hairline(a):
        aa = np.abs(a)
        if F: front = 166.0 + 4.2 * smooth(-a, -0.9, 0.7) - 1.0 * np.cos(a * 3.0)          # side-swept fringe, low over her right brow
        else: front = 169.6 - 1.3 * np.cos(a * 2.6 + 0.7) + 1.2 * smooth(aa, 0.2, 0.9)
        side, back = (159.5, 149.0) if F else (163.6, 151.0)
        w1, w2 = smooth(aa, 0.8, 1.12), smooth(aa, 1.85, 2.4)
        return front * (1 - w1) + side * w1 * (1 - w2) + back * w2
    def hair(p, tt):
        a = np.arctan2(p[:, 0], p[:, 2] - hc[2]); return np.where(p[:, 1] > hairline(a), HAIR, -1)
    ch.add("head", (0, 161.9, -0.7), (15.0, 15.9, 16.2) if not F else (15.3, 16.2, 16.6), hair)
    if not F: ch.loft("head", [((-3, 174.6, 6.5), (6.0, 3.6, 6.0)), ((3.5, 175.4, 3.0), (7.5, 3.4, 7.5))], 6, HAIR)   # a tuft on top
    else:
        ch.loft("head", [((0, 174.0, 1.0), (10.5, 4.2, 10.5)), ((0, 172.5, -7.0), (11.5, 5.0, 8.0))], 6, HAIR)
        # long hair down her back: its own part (behind the body from the front, over it from behind)
        ch.loft("hair_back", [((0, 166.0, -5.5), (14.6, 11.5, 12.5)), ((0, 152.0, -9.5), (14.2, 9.0, 8.6)), ((0, 138.0, -10.5), (13.0, 9.0, 6.4)), ((0, 127.0, -10.2), (9.5, 6.0, 5.0))], 22, HAIR)
        ch.anchor["hair_back"] = dict(at=(0, 150, -10), key=lambda z: -500 if z < -3 else (50 if z < 3 else 500))
    ch.anchor["head"] = dict(at=(0, 160, 0), key=lambda z: 100)

    # ---- body: torso + neck + hips
    def torso(p, tt):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]; ids = np.full(len(p), SHIRT)
        neck = (x / (6.6 if F else 6.0)) ** 2 + ((y - 141.2) / (6.2 if F else 4.6)) ** 2 < 1
        ids[neck & (z > 0)] = SK; ids[((x / (7.6 if F else 7.0)) ** 2 + ((y - 141.0) / (7.2 if F else 5.6)) ** 2 < 1) & ~neck & (z > 0)] = TRIM
        if app: ids[y < 94.0] = -1                                                      # the app: the hips are their own part (on the hips bone), over the shirt's hem
        else: ids[y < 97.5] = HIPS; ids[(y >= 97.5) & (y < 100.2)] = BELT
        return ids
    ch.loft("body", [((0, 91, 0), (hipw, 7, 9.6)), ((0, 103, 0), (waist, 7, 8.6 if F else 9.2)), ((0, 123, 0.4), (chestw, 7.5, 10.2 if F else 10.6)), ((0, 133.5, 0), (sh - 0.6, 5.2, 8.6 if F else 9.4)), ((0, 138.5, -0.4), (8.5, 3.6, 6.6))], 34, torso)
    if F:
        for sx in (-1, 1): ch.add("body", (5.3 * sx, 123.2, 6.6), (5.4, 5.2, 4.6), torso)
    ch.loft("body", [((0, 135, -0.5), 4.6 if F else 5.4), ((0, 150, 0.8), 4.3 if F else 5.1)], 10, SK)                 # neck
    def hips(p, tt):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        return np.where((z < 0) & (x > 3.2) & (x < 10.6) & (y > 84.5 + 0.25 * (x - 7)) & (y < 93.5), POCKET, HIPS)
    if app:
        def band(p, tt):
            y = p[:, 1]; return np.where(y < 97.5, HIPS, np.where(y < 100.2, BELT, -1))
        ch.loft("hips", [((0, 91, 0), (hipw + 0.15, 7, 9.75)), ((0, 103, 0), (waist + 0.15, 7, (8.6 if F else 9.2) + 0.15))], 14, band)
        ch.add("hips", (0, 89.5, 0), (hipw + 0.1, 8.6, 9.9), hips); ch.anchor["hips"] = dict(at=(0, 92, 0), key=lambda z: 0.5)
    else: ch.add("body", (0, 89.5, 0), (hipw + 0.1, 8.6, 9.9), hips)
    ch.anchor["body"] = dict(at=(0, 110, 0), key=lambda z: 0)

    # ---- arms, hands (an easy A-pose, 13 deg out), legs, feet
    for side, sx in (("L", 1), ("R", -1)):
        tilt = math.radians(13) * sx; dirv = np.array([math.sin(tilt), -math.cos(tilt), 0]); Ra = rotz(tilt)
        Sj = np.array([(sh - 1.2) * sx, 133.2, 0]); El = Sj + dirv * 28.5; Wr = El + dirv * 25.5
        def sleeve(p, tt, El=El, dirv=dirv, Sj=Sj):
            return np.where((p - Sj) @ dirv < (9.5 if F else 15.5), SHIRT, SK)
        ch.loft("arm_" + side, [(Sj, arm_r[0] + 0.3), (Sj + dirv * 10, arm_r[0]), (El, arm_r[1])], 16, sleeve)
        ch.loft("arm_" + side, [(El, arm_r[2] + 0.1), (Wr, arm_r[3])], 14, SK)
        hw = 0.88 if F else 1.0                                                  # hand: palm, fingers (a mitten), thumb forward
        Hm = Ra @ roty(math.radians(-38) * sx); hp = lambda d, z=0.0: Wr + Hm @ np.array([0, -d, z])        # turned a little: the back of the hand shows from the front
        ch.loft("hand_" + side, [(hp(1.5), (2.1 * hw, 3.0, 3.3 * hw)), (hp(7.0), (2.4 * hw, 5.2, 4.5 * hw)), (hp(12.4), (2.0 * hw, 4.6, 3.9 * hw)), (hp(15.4), (1.6 * hw, 2.6, 2.9 * hw))], 12, SK, Hm)
        ch.loft("hand_" + side, [(hp(4.6, 3.4 * hw), 1.8 * hw), (hp(10.4, 6.2 * hw), 1.45 * hw)], 7, SK)
        # the arm on the far side is behind the legs too (it hangs beyond the far leg); the near one over everything but the head
        ch.anchor["arm_" + side] = dict(at=Sj, key=lambda z: z + 3 if z > -5 else -60 + z * 0.1); ch.anchor["hand_" + side] = dict(at=Sj, key=lambda z: z + 3.5 if z > -5 else -59.5 + z * 0.1)
        Hp = np.array([(7.6 if F else 7.9) * sx, 90, 0]); Kn = np.array([8.1 * sx, 49.5, 0.6]); An = np.array([8.3 * sx, 9.5, -0.6])
        ch.loft("leg_" + side, [(Hp, leg_r[0]), (Kn, leg_r[1])], 18, PANTS); ch.loft("leg_" + side, [(Kn, leg_r[2]), (An + np.array([0, 2.2, 0]), leg_r[3])], 18, PANTS)
        fx = 8.4 * sx; Rt = roty(math.radians(14) * sx); piv = np.array([fx, 0, -0.6]); fp = lambda y, z: piv + Rt @ np.array([0, y, z + 0.6])   # toes a little out
        def shoe(p, tt, Rt=Rt, piv=piv):
            l = (p - piv) @ Rt; x, y, z = l[:, 0], p[:, 1], l[:, 2] - 0.6; ids = np.full(len(p), SHOE)
            ids[(z > 9.6) & (y < 5.2 + 0.25 * (z - 9.6))] = TOE                                              # rubber toe cap (front)
            ids[(z > 1.5) & (z < 9.0) & (np.abs(x) < 1.7) & (y > 5.4)] = LACE                                # laces on top
            ids[(z < -6.3) & (np.abs(x) < 2.3) & (y > 2.6)] = HEEL                                           # heel tab (back)
            ids[y < 1.9] = SOLE; ids[y < 0] = -1
            return ids
        ch.loft("foot_" + side, [(fp(4.9, -5.6), (4.6, 5.1, 4.5)), (fp(4.9, 2.0), (4.9, 5.1, 5.2)), (fp(4.1, 9.2), (5.1, 4.3, 4.7)), (fp(3.1, 14.0), (4.2, 3.3, 3.3))], 16, shoe, Rt)
        ch.add("foot_" + side, fp(9.0, -1.2), (4.7, 4.6, 5.2), shoe, Rt)
        ch.pitch["foot_" + side] = (math.radians(17), An)                                                   # drawn as seen from a little above
        ch.anchor["leg_" + side] = dict(at=Hp, key=lambda z: -50 + z * 0.1); ch.anchor["foot_" + side] = dict(at=Hp, key=lambda z: -50.5 + z * 0.1)
        J = ch.joints; J["shoulder_" + side], J["elbow_" + side], J["wrist_" + side], J["hand_" + side] = Sj, El, Wr, Wr + dirv * 15
        J["hip_" + side], J["knee_" + side], J["ankle_" + side], J["toe_" + side] = Hp, Kn, An, fp(2, 13)
    ch.joints.update(hips=(0, 92, 0), chest=(0, 108, 0), neck=(0, 138, 0), head=(0, 149, 0.5), top=(0, 177, 0.5))
    if k != 1:                                                                   # scale her down, feet on the ground
        for prims in ch.parts.values():
            for i, (c, r, R, l, tt) in enumerate(prims): prims[i] = (c * k, r * k, R, _scaled(l, k) if callable(l) else l, tt)
        for a in ch.anchor.values(): a["at"] = np.array(a["at"], float) * k
        ch.joints = {n: np.array(v, float) * k for n, v in ch.joints.items()}
        ch.pitch = {n: (a, np.array(pv, float) * k) for n, (a, pv) in ch.pitch.items()}
    return ch
def _scaled(f, k): return lambda p, tt: f(p / k, tt)

# ------------------------------------------------------------------ the app's data (src/data/chars/*.json, read by modes/baseChars.ts)
# Character space as the app has it: x right, y DOWN, the feet at y = 0, KA units per model unit. Per view: every part's colour shapes
# (its layers' visible regions), the part order, the joints. The head: its shell (skin, ears, shade) and hair per view (the 360 head's
# sprite elements), and each face feature drawn once from the front with its box + where its box is at every angle (the 360 head's moves).
FEATS = {"blush_l": ["blush l"], "blush_r": ["blush r"], "eye_l": ["eye white l", "lash l"], "eye_r": ["eye white r", "lash r"], "iris_l": ["pupil l", "eye light l"], "iris_r": ["pupil r", "eye light r"],
         "brow_l": ["brow l"], "brow_r": ["brow r"], "mouth": ["mouth"]}
def export_app(ch, views, KA, lw=0.75):
    # MORPHING DRAWINGS (owner 2026-12-19 fault: "the drawing swaps between angles"): every colour region is matched across the views by
    # where it is ON THE MODEL (its 3D centroid), then drawn with the SAME number of points in every view, starting at the point straight
    # above its middle, so the app turns it smoothly from one view to the next (same points = a true in-between, like the stick person).
    lname = [l["name"] for l in ch.layers]
    def regions(name, prims, deg, only=None):
        th = math.radians(deg); lid, depth = render_part(ch, prims, th, name); Vp, sh = part_view(ch, name, th); out = []
        for k in (int(q) for q in np.unique(lid[lid >= 0])):
            L = ch.layers[k]
            if only is not None and L["name"] not in only: continue
            m = lid == k; ii, jj = np.nonzero(m)
            for P in trace(m):
                a = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])
                if abs(a) < MIN_AREA * S * S: continue
                cx = np.sum((P[:, 0] + np.roll(P[:, 0], -1)) * (P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])) / (6 * a)
                cy = np.sum((P[:, 1] + np.roll(P[:, 1], -1)) * (P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1])) / (6 * a)
                n = int(np.argmin((jj - cx) ** 2 + (ii - cy) ** 2)); z = float(depth[ii[n], jj[n]])
                q = np.array([X0 + cx / S, Y1 - cy / S, z]); mc = Vp.T @ (q - sh)
                out.append(dict(k=k, P=P, mc=mc, area=abs(a)))
        return out
    def smooth_loop(P):
        for _ in range(2): P = (np.roll(P, 2, 0) + 2 * np.roll(P, 1, 0) + 3 * P + 2 * np.roll(P, -1, 0) + np.roll(P, -2, 0)) / 9
        return P
    def resample(P, N):                   # N points evenly along the loop, the first straight above the middle (clockwise kept)
        Q = np.vstack([P, P[:1]]); seg = np.hypot(*(np.diff(Q, axis=0).T)); cum = np.concatenate([[0], np.cumsum(seg)]); L = cum[-1]
        c = P.mean(0); ang = np.arctan2(P[:, 1] - c[1], P[:, 0] - c[0]); i0 = int(np.argmin(np.abs(((ang + math.pi / 2) + math.pi) % (2 * math.pi) - math.pi)))
        t = (cum[i0] + np.arange(N) / N * L) % L; x = np.interp(t, cum, Q[:, 0]); y = np.interp(t, cum, Q[:, 1])
        return np.stack([x, y], 1)
    def cubic(Q):                         # pixel points -> app path (character units, y down); corners stay corners
        Q = Q / S; n = len(Q); f = lambda v: f"{(v[0] + X0) * KA:.1f} {(v[1] - Y1) * KA:.1f}"
        def handle(a, b, c):
            t = c - a; L = np.hypot(*t); e1, e2 = b - a, c - b; l1, l2 = np.hypot(*e1), np.hypot(*e2)
            if L < 1e-9 or l1 < 1e-9 or l2 < 1e-9: return np.zeros(2)
            if float(e1 @ e2) / (l1 * l2) < 0.35: return np.zeros(2)
            return t / L * min(L / 6, 0.45 * min(l1, l2))
        s = "M " + f(Q[0])
        for i in range(n):
            p0, p1, p2, p3 = Q[i - 1], Q[i], Q[(i + 1) % n], Q[(i + 2) % n]
            s += " C " + f(p1 + handle(p0, p1, p2)) + " " + f(p2 - handle(p1, p2, p3)) + " " + f(p2)
        return s + " Z"
    def slots(name, prims, only=None, mode="full"):   # -> [{n, f, s, r, views: {deg: d | None}}]
        ch.mode = mode; per = {deg: regions(name, prims, deg, only) for deg in views}; ch.mode = "full"
        sl = []
        for deg in views:
            used = set()
            for rg in sorted(per[deg], key=lambda q: -q["area"]):
                best, bd = None, 1e9
                for i, q in enumerate(sl):
                    if q["k"] != rg["k"] or i in used or deg in q["v"]: continue
                    d = float(np.linalg.norm(q["mc"] - rg["mc"]))
                    if d < bd: best, bd = i, d
                # the visible surface's middle moves round a big region as it turns: allow more for big regions (~ its size)
                if best is None or bd > max(9.0, 1.1 * math.sqrt(rg["area"]) / S): sl.append(dict(k=rg["k"], mc=rg["mc"], v={})); best = len(sl) - 1
                sl[best]["v"][deg] = rg["P"]; sl[best]["mc"] = rg["mc"]; used.add(best)
        # one region seen in some views, the same layer's other region in the rest (a thin belt, a sole seen from below): the same piece
        merged = True
        while merged:
            merged = False
            for i in range(len(sl)):
                for j in range(i + 1, len(sl)):
                    if sl[i]["k"] == sl[j]["k"] and not (set(sl[i]["v"]) & set(sl[j]["v"])):
                        sl[i]["v"].update(sl[j]["v"]); del sl[j]; merged = True; break
                if merged: break
        out = []
        for i, q in enumerate(sl):
            L = ch.layers[q["k"]]; loops = {d: smooth_loop(P) for d, P in q["v"].items()}
            per_len = max(float(np.sum(np.hypot(*(np.diff(np.vstack([P, P[:1]]), axis=0).T)))) for P in loops.values()) / S
            N = int(max(16, min(160, round(per_len / 1.4))))
            idx = sum(1 for r in sl[:i] if r["k"] == q["k"])
            out.append(dict(n=f'{L["name"]}#{idx}', f=L["color"], s=L["ink"] if L["line"] else None, r=(0 if L["over"] is None else 1000) + q["k"],
                            views={str(d): (cubic(resample(loops[d], N)) if d in loops else None) for d in views}))
        out.sort(key=lambda q: (q["r"], q["n"]))
        return out
    res = dict(name=ch.name, lw=round(lw * KA, 2), views={}, parts={}, head=dict(shell=None, hair=None, feats={}), morph=True)
    res["parts_list"] = [n for n in ch.parts if n != "head"]
    for name, prims in ch.parts.items():
        if name == "head": continue
        res["parts"][name] = slots(name, prims)
    res["head"]["shell"] = slots("head", ch.parts["head"], ("skin", "ear", "skin shade"), "shell")
    res["head"]["hair"] = slots("head", ch.parts["head"], ("hair",), "shell")
    cen3 = {}
    for deg in views:
        th = math.radians(deg); V = Rv(th); order = []
        for name in ch.parts:
            zdep = float((V @ np.array(ch.anchor[name]["at"], float))[2]); order.append((ch.anchor[name]["key"](zdep), name))
        joints = {}
        for k, v in ch.joints.items():
            Vp, shp = part_view(ch, "foot_" + k[-1], th) if k.startswith("toe_") else (V, np.zeros(3)); q = Vp @ np.array(v, float) + shp
            joints[k] = [round(float(q[0]) * KA, 2), round(-float(q[1]) * KA, 2)]
        res["views"][str(deg)] = dict(order=[n for _, n in sorted(order)], joints=joints)
        ch.mode = "feat"; lid, depth = render_part(ch, ch.parts["head"], th, "head"); ch.mode = "full"
        for fn, lays in FEATS.items():
            ids = [lname.index(q) for q in lays]; m = np.isin(lid, ids); F = res["head"]["feats"].setdefault(fn, dict(shapes=[], at={}))
            if deg == 0:
                fmt = lambda v: f"{(v[0] + X0) * KA:.1f} {(v[1] - Y1) * KA:.1f}"; sh = []
                for k in sorted(set(ids), key=lambda q: (ch.layers[q]["rank"], q)):
                    for i2, P in enumerate(trace(lid == k)):
                        d = to_path(P, fmt)
                        if d: L = ch.layers[k]; sh.append(dict(n=f'{L["name"]}#{i2}', d=d, f=L["color"], s=L["ink"] if L["line"] else None, r=k))
                F["shapes"] = sh; F["at"]["0"] = fbox(m, KA)
                ii, jj = np.nonzero(m); cen3[fn] = np.array([X0 + (jj.mean() + 0.5) / S, Y1 - (ii.mean() + 0.5) / S, float(depth[ii, jj].mean())])
            else:
                b = fbox(m, KA); q = V @ cen3[fn]; a0 = F["at"]["0"][4]
                if b and b[4] >= (0.05 if fn == "mouth" else 0.22) * a0: F["at"][str(deg)] = b
                else: F["at"][str(deg)] = [round(float(q[0]) * KA, 2), round(-float(q[1]) * KA, 2), 0, 0, 0]
    return res
def fbox(mask, KA):
    ii, jj = np.nonzero(mask)
    if not len(ii): return None
    x0, x1 = X0 + jj.min() / S, X0 + (jj.max() + 1) / S; y0, y1 = ii.min() / S - Y1, (ii.max() + 1) / S - Y1
    return [round((x0 + x1) / 2 * KA, 2), round((y0 + y1) / 2 * KA, 2), round((x1 - x0) * KA, 2), round((y1 - y0) * KA, 2), int(len(ii))]

if __name__ == "__main__" and len(sys.argv) > 2 and sys.argv[2] == "app":
    out = sys.argv[1]
    for kind in ("m", "f"):
        ch = build(kind, True); r = export_app(ch, [0, 45, 90, 135, 180], 300 / 177.0)
        json.dump(r, open(f"{out}/{ch.name.lower()}.json", "w"), separators=(",", ":")); print(ch.name, {p: len(v) for p, v in r["parts"].items()}, "shell", len(r["head"]["shell"]), "hair", len(r["head"]["hair"]), flush=True)
elif __name__ == "__main__":
    out = sys.argv[1]; views = [0, 45, 90, 135, 180]
    for kind in ("m", "f"):
        ch = build(kind); res = {}
        for deg in views:
            res[str(deg)] = render_view(ch, deg); print(ch.name, deg, res[str(deg)]["order"], flush=True)
        json.dump(dict(name=ch.name, box=[X0, 0, X1 - X0, Y1 - Y0], views=res, parts=list(ch.parts.keys()), layers=[l["name"] for l in ch.layers]), open(f"{out}/{ch.name}.json", "w"))

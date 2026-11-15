# Tooner: stick-figure pictures for the pose and animation library.
#
# Every pose is drawn as a plain stick figure straight from its data (the same bone directions and hip move
# the add-on applies), so the picture shows exactly what you get on any character. Left limbs are blue,
# right limbs orange, so you can tell them apart. An animation's picture is an onion skin of its keys
# (earlier keys faded, the last one solid). Built-in pictures ship in library/thumbs; your own saved poses
# and animations get theirs when you save them. Pure numpy: no other libraries needed inside Blender.
import math
import os

import numpy as np

SIZE = 128
# standard stick body, in leg lengths (hip height = 1)
LEN = {"hips": 0.92, "neck": 0.1, "head": 0.25, "upper_arm": 0.46, "forearm": 0.42, "hand": 0.1,
       "thigh": 0.52, "shin": 0.48, "foot": 0.2}
COL = {"body": (0.12, 0.12, 0.14), "L": (0.13, 0.43, 0.92), "R": (0.91, 0.36, 0.05), "ground": (0.82, 0.84, 0.88)}
REST = {"hips": 180, "head": 180, "upper_arm.R": -20, "forearm.R": -10, "hand.R": -10, "upper_arm.L": 20, "forearm.L": 10,
        "hand.L": 10, "thigh.R": -4, "shin.R": -4, "foot.R": -85, "thigh.L": 4, "shin.L": 4, "foot.L": 85}


def _dir(spec, name):
    if spec is None:
        a = math.radians(REST.get(name, 0))
        return np.array([math.sin(a), -math.cos(a)])
    if "dir" in spec:
        d = spec["dir"]
        v = np.array([d[0], d[2]], float)
        n = np.linalg.norm(v)
        return v / n if n > 1e-6 else np.array([0.0, -1.0])
    a = math.radians(spec.get("angle", 0.0))
    return np.array([math.sin(a), -math.cos(a)])


def skeleton(pose):
    """-> list of (p0, p1, colour key, width) segments and the head (centre, radius), in leg units, y up"""
    B = pose.get("bones", {})
    mv = pose.get("move", [0, 0, 0])
    k = 1.0 if pose.get("move_unit") == "leg" else 2.4          # moves stored in character heights
    hip = np.array([mv[0] * k, 1.0 + mv[2] * k])
    seg = []
    chest = hip + _dir(B.get("hips"), "hips") * LEN["hips"]
    seg.append((hip, chest, "body", 1.0))
    hd = _dir(B.get("head"), "head")
    neck = chest + hd * LEN["neck"]
    seg.append((chest, neck, "body", 1.0))
    head = (neck + hd * LEN["head"], LEN["head"])
    for S in ("R", "L"):
        e = chest + _dir(B.get("upper_arm." + S), "upper_arm." + S) * LEN["upper_arm"]
        h = e + _dir(B.get("forearm." + S), "forearm." + S) * LEN["forearm"]
        f = h + _dir(B.get("hand." + S), "hand." + S) * LEN["hand"]
        seg += [(chest, e, S, 0.85), (e, h, S, 0.85), (h, f, S, 0.7)]
        kn = hip + _dir(B.get("thigh." + S), "thigh." + S) * LEN["thigh"]
        an = kn + _dir(B.get("shin." + S), "shin." + S) * LEN["shin"]
        to = an + _dir(B.get("foot." + S), "foot." + S) * LEN["foot"]
        seg += [(hip, kn, S, 1.0), (kn, an, S, 1.0), (an, to, S, 0.85)]
    return seg, head


def _bounds(figs):
    pts = []
    for seg, (c, r) in figs:
        for a, b, _, _ in seg:
            pts += [a, b]
        pts += [c + (r, r), c - (r, r)]
    P = np.array(pts)
    return P.min(0), P.max(0)


def draw(poses, size=SIZE, fades=None):
    """draw one or more poses (onion skin) -> size x size x 4 float RGBA image (top row first)"""
    figs = [skeleton(p) for p in poses]
    lo, hi = _bounds(figs)
    lo = np.minimum(lo, [-0.6, 0.0]); hi = np.maximum(hi, [0.6, 2.35])   # keep the ground and a standing height in view
    ss = 3
    W = size * ss
    span = max(hi[0] - lo[0], hi[1] - lo[1]) * 1.2
    sc = W / span
    cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
    to_px = lambda p: np.array([(p[0] - cx) * sc + W / 2, W / 2 - (p[1] - cy) * sc])
    img = np.ones((W, W, 3), np.float32) * np.array([0.97, 0.975, 0.985], np.float32)
    yy, xx = np.mgrid[0:W, 0:W] + 0.5
    gy = to_px((0, 0))[1]
    img[int(max(0, gy)):int(min(W, gy + 2 * ss))] = COL["ground"]
    lw = max(2.0, 0.065 * sc)
    fades = fades or [1.0] * len(figs)
    for (seg, (hc, hr)), fade in zip(figs, fades):
        def paint(mask, col):
            nonlocal img
            a = mask[..., None] * fade
            img = img * (1 - a) + np.array(col, np.float32) * a
        for a, b, ck, wk in seg:
            pa, pb = to_px(a), to_px(b)
            r = lw * wk / 2
            x0, x1 = int(max(0, min(pa[0], pb[0]) - r - 2)), int(min(W, max(pa[0], pb[0]) + r + 2))
            y0, y1 = int(max(0, min(pa[1], pb[1]) - r - 2)), int(min(W, max(pa[1], pb[1]) + r + 2))
            if x1 <= x0 or y1 <= y0:
                continue
            X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
            d = pb - pa
            L2 = float(d @ d)
            t = np.clip(((X - pa[0]) * d[0] + (Y - pa[1]) * d[1]) / L2, 0, 1) if L2 > 0 else np.zeros_like(X)
            dist = np.hypot(X - pa[0] - t * d[0], Y - pa[1] - t * d[1])
            m = np.zeros((W, W), np.float32)
            m[y0:y1, x0:x1] = np.clip(r + 0.5 - dist, 0, 1)
            paint(m, COL[ck])
        c = to_px(hc); rr = hr * sc
        dist = np.hypot(xx - c[0], yy - c[1])
        paint(np.clip(rr + 0.5 - dist, 0, 1), (1, 1, 1))                    # head: white with an outline
        paint(np.clip(lw / 2 + 0.5 - np.abs(dist - rr), 0, 1), COL["body"])
    img = img.reshape(size, ss, size, ss, 3).mean(axis=(1, 3))
    return np.concatenate([img, np.ones((size, size, 1), np.float32)], -1)


def anim_poses(anim, lib):
    keys = sorted(anim.get("keys", []), key=lambda k: k.get("at", 0))
    out = []
    for k in keys:
        p = k["pose"] if isinstance(k["pose"], dict) else lib.get(k["pose"])
        if p:
            out.append(p)
    return out


def draw_anim(anim, lib, size=SIZE, n=4):
    ps = anim_poses(anim, lib)
    if len(ps) > n:
        idx = [round(i * (len(ps) - 1) / (n - 1)) for i in range(n)]
        ps = [ps[i] for i in idx]
    fades = [0.22 + 0.78 * (i + 1) / len(ps) for i in range(len(ps))] if len(ps) > 1 else [1.0]
    fades[-1] = 1.0
    return draw(ps, size, fades)


def safe(name):
    return "".join(c if c.isalnum() or c in "-_" else "_" for c in name)[:80]


def save_png(rgba, path):
    import bpy
    h, w = rgba.shape[:2]
    img = bpy.data.images.new("tooner_thumb", w, h, alpha=True)
    img.pixels.foreach_set(rgba[::-1].astype(np.float32).ravel())
    img.filepath_raw = path; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)


def thumb_dirs(kind):
    from . import poses as P
    return [os.path.join(P.BUILTIN, "thumbs", kind), os.path.join(P.user_library(), "thumbs", kind)]


def thumb_path(kind, name):
    for d in thumb_dirs(kind):
        p = os.path.join(d, safe(name) + ".png")
        if os.path.isfile(p):
            return p
    return None


def make(kind, name, item, lib=None, user=True):
    """draw and save one item's picture (your library by default) -> path"""
    d = thumb_dirs(kind)[1 if user else 0]
    os.makedirs(d, exist_ok=True)
    rgba = draw([item]) if kind == "poses" else draw_anim(item, lib or {})
    p = os.path.join(d, safe(name) + ".png")
    save_png(rgba, p)
    return p

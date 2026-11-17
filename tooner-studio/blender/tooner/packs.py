# Tooner: face feature packs — eye and lip sheets (SVG, PSD, PNG, JPG ...) turned into Grease Pencil shapes that
# switch and morph on a face.
#
# A sheet is a grid of drawings (one eye pair with its brows per cell, or one mouth per cell). Importing it:
#   1. reads the picture (SVG drawn here at high resolution; PSD / PNG / JPG ... read by Blender),
#   2. finds the grid (drawn grid lines, empty gutters, or the rows x columns you give),
#   3. traces every drawing in every cell into smooth outlines: the dark ink (with its holes: an "O" eye is a ring)
#      and each coloured part (tears, blush, tongue ...) separately, with its colour,
#   4. gives every drawing the SAME set of shape slots (left eye, right eye, brows, holes, extras ... each outline
#      re-sampled to the same number of points), so any drawing can morph into any other one, point for point:
#      parts a drawing does not have shrink to a point inside a neighbouring part and grow out of it.
# The pack is saved in your library (face_packs/<name>/pack.json + thumbnails) and goes on any face:
#   apply_pack(face, "Doodle", "eyes") -> the face's eyes (and brows) become the pack's shapes,
#   switch(face, "eyes", 12, frame, frames=3, behavior) -> animated change from what is showing to shape 12,
#   face["eyes_a"], face["eyes_b"], face["eyes_t"] -> morph between any two shapes by hand (keyable),
#   eyes_x / eyes_y / eyes_scale (and mouth_*) place them. The default face parts stay as they are (style: Default).
import bpy, os, json, math
import numpy as np

M_PTS = 64                       # points per outline (every shape in a pack has the same)
FEATURES = ("eyes", "mouth", "brows", "nose", "ears", "hair")
PIECES = ("hands", "feet")                      # hand / foot pieces at the wrists and ankles (not on the face)
ALL_FEATURES = FEATURES + PIECES
FID = {f: i + 1 for i, f in enumerate(ALL_FEATURES)}
ANCHOR = {"hands": (0.5, 0.15), "feet": (0.25, 0.5)}   # where the wrist / ankle is in a cell (fractions) by default
POOLS = ("color", "ink", "hole", "inner", "hole2")      # draw order, bottom to top (an eye ring, its hole, the pupil, its shine)
DEFAULT_PART_LAYERS = {
    "eyes": ["eye_white", "iris", "pupil", "highlight", "lid_lo", "lid_up", "brow"],
    "mouth": ["lips", "mouth_inside", "tongue", "teeth_lo", "teeth_up", "mouth_line", "folds"],
    "brows": ["brow"], "nose": ["nose"], "ears": ["ears"], "hair": [], "hands": [], "feet": [],
}
LABELS = {"eyes": "Eyes", "mouth": "Lips", "brows": "Brows", "nose": "Nose", "ears": "Ears", "hair": "Hair", "hands": "Hands", "feet": "Feet"}
# where a pack's drawings sit on a face, in face sizes: centre and how wide one sheet cell is
PLACE = {"eyes": ((0.0, 0.12), 1.55), "mouth": ((0.0, -0.31), 1.3), "brows": ((0.0, 0.42), 1.55), "nose": ((0.0, -0.08), 0.8),
         "ears": ((0.0, 0.02), 2.3), "hair": ((0.0, 0.55), 2.4), "hands": ((0.0, 0.0), 1.0), "feet": ((0.0, 0.0), 1.0)}
MOD = "Tooner pack"


# ================================================================ reading the picture
def load_image(path, svg_px=2000):
    """-> H x W x 3 float array (0..1, sRGB as drawn, top row first), transparent parts over white"""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".svg":
        return raster_svg(path, svg_px)
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
    finally:
        bpy.data.images.remove(img)
    a = px.reshape(h, w, 4)[::-1]
    rgb = a[..., :3] * a[..., 3:4] + (1.0 - a[..., 3:4])
    return np.clip(rgb, 0, 1).astype(np.float32)


def _flatten(sub, n=12):
    pts = [sub["start"]]
    p0 = sub["start"]
    for c1, c2, p3 in sub["segs"]:
        for i in range(1, n + 1):
            t = i / n; u = 1 - t
            pts.append((u ** 3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * p3[0],
                        u ** 3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * p3[1]))
        p0 = p3
    return np.array(pts, dtype=np.float64)


def _fill_poly(cov, polys, rule="nonzero"):
    """scan-line fill of closed polygons (pixel units) into a coverage array (1 = inside)"""
    H, W = cov.shape
    edges = []
    for P in polys:
        Q = np.vstack([P, P[:1]])
        edges.append(np.hstack([Q[:-1], Q[1:]]))
    if not edges:
        return
    E = np.vstack(edges)
    E = E[E[:, 1] != E[:, 3]]
    if not len(E):
        return
    y0, y1 = max(0, int(np.floor(E[:, [1, 3]].min()))), min(H - 1, int(np.ceil(E[:, [1, 3]].max())))
    up = E[:, 3] > E[:, 1]
    ya, yb = np.minimum(E[:, 1], E[:, 3]), np.maximum(E[:, 1], E[:, 3])
    for y in range(y0, y1 + 1):
        yc = y + 0.5
        m = (ya <= yc) & (yb > yc)
        if not m.any():
            continue
        e = E[m]
        xs = e[:, 0] + (yc - e[:, 1]) * (e[:, 2] - e[:, 0]) / (e[:, 3] - e[:, 1])
        wd = np.where(up[m], 1, -1)
        o = np.argsort(xs); xs, wd = xs[o], wd[o]
        acc = np.cumsum(wd)
        inside = (acc != 0) if rule == "nonzero" else (np.cumsum(np.ones_like(wd)) % 2 == 1)
        for i in range(len(xs) - 1):
            if inside[i]:
                a, b = int(np.ceil(xs[i] - 0.5)), int(np.floor(xs[i + 1] - 0.5))
                if b >= a:
                    cov[y, max(a, 0):min(b + 1, W)] = 1.0


def _stroke_poly(cov, P, r, closed):
    H, W = cov.shape
    Q = np.vstack([P, P[:1]]) if closed else P
    for (ax, ay), (bx, by) in zip(Q[:-1], Q[1:]):
        x0, x1 = int(max(0, np.floor(min(ax, bx) - r - 1))), int(min(W - 1, np.ceil(max(ax, bx) + r + 1)))
        y0, y1 = int(max(0, np.floor(min(ay, by) - r - 1))), int(min(H - 1, np.ceil(max(ay, by) + r + 1)))
        if x1 < x0 or y1 < y0:
            continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = np.clip(((xx - ax) * dx + (yy - ay) * dy) / L2, 0, 1) if L2 > 0 else np.zeros_like(xx)
        d2 = (xx - ax - t * dx) ** 2 + (yy - ay - t * dy) ** 2
        cov[y0:y1 + 1, x0:x1 + 1] = np.maximum(cov[y0:y1 + 1, x0:x1 + 1], (d2 <= r * r).astype(np.float32))


def raster_svg(path, px=2000):
    """draw an SVG (fills and strokes, in order) to an RGB array, 2x super-sampled"""
    from .svgimport import read_svg, _bounds, _color, _num
    els = read_svg(path)
    x0, y0, x1, y1 = _bounds(els)
    pad = 0.02 * max(x1 - x0, y1 - y0)
    x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
    ss = 2
    s = px * ss / (x1 - x0)
    W, H = int(px * ss), int((y1 - y0) * s) + 1
    img = np.ones((H, W, 3), dtype=np.float32)
    for e in els:
        st = e.style
        polys = [(_flatten(sb) - (x0, y0)) * s for sb in e.subs]
        op = float(st.get("opacity", 1) or 1)
        fill = st.get("fill", "#000000")
        fc = _color(fill) if fill and fill != "none" else None
        if fc is not None:
            cov = np.zeros((H, W), np.float32)
            _fill_poly(cov, [p for p in polys if len(p) > 2], "evenodd" if st.get("fill-rule") == "evenodd" else "nonzero")
            a = cov[..., None] * op * float(st.get("fill-opacity", 1) or 1)
            img = img * (1 - a) + np.array(fc, np.float32) * a
        stroke = st.get("stroke")
        sc = _color(stroke) if stroke and stroke != "none" else None
        if sc is not None:
            r = max(_num(st.get("stroke-width", 1), 1.0) * s / 2, 0.5)
            cov = np.zeros((H, W), np.float32)
            for p, sb in zip(polys, e.subs):
                _stroke_poly(cov, p, r, sb["closed"])
            a = cov[..., None] * op * float(st.get("stroke-opacity", 1) or 1)
            img = img * (1 - a) + np.array(sc, np.float32) * a
    # 2x2 average -> anti-aliased
    H2, W2 = H // 2 * 2, W // 2 * 2
    img = img[:H2, :W2].reshape(H2 // 2, 2, W2 // 2, 2, 3).mean(axis=(1, 3))
    return img


# ================================================================ the grid of cells
def _runs(mask):
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i)); start = None
    return out


def find_cells(rgb, rows=0, cols=0):
    """-> [(x0, y0, x1, y1)] row by row. Uses the drawn grid lines; else empty gutters; or rows x cols given."""
    H, W = rgb.shape[:2]
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)

    def bounds(n, length, frac, axis_len):
        if n:
            return [round(i * length / n) for i in range(n + 1)]
        lines = [(a + b) / 2 for a, b in _runs(frac > 0.5) if b - a <= max(6, length * 0.01)]
        if len(lines) >= 1:
            cuts = [0] + [l for l in lines if 4 < l < length - 4] + [length]
            return sorted(set(int(round(c)) for c in cuts))
        return None

    dark = lum < 0.85
    bx = bounds(cols, W, dark.mean(axis=0), H)
    by = bounds(rows, H, dark.mean(axis=1), W)
    if bx is None or by is None:
        # no grid lines: split at empty gutters
        ink = (lum < 0.7) | ((rgb.max(-1) - rgb.min(-1)) > 0.2)
        def gut(profile, length, n):
            if n:
                return [round(i * length / n) for i in range(n + 1)]
            empty = _runs(profile == 0)
            gaps = [(a, b) for a, b in empty if b - a >= max(6, length * 0.012)]
            cuts = [0] + [(a + b) // 2 for a, b in gaps if a > 0 and b < length] + [length]
            return cuts
        if bx is None:
            bx = gut(ink.sum(axis=0), W, cols)
        if by is None:
            by = gut(ink.sum(axis=1), H, rows)
    cells = []
    for ya, yb in zip(by[:-1], by[1:]):
        for xa, xb in zip(bx[:-1], bx[1:]):
            if xb - xa > 12 and yb - ya > 12:
                cells.append((xa, ya, xb, yb))
    return cells


# ================================================================ tracing
_SEG = {1: ((3, 2),), 2: ((2, 1),), 3: ((3, 1),), 4: ((0, 1),), 6: ((0, 2),), 7: ((0, 3),), 8: ((0, 3),),
        9: ((0, 2),), 11: ((0, 1),), 12: ((3, 1),), 13: ((2, 1),), 14: ((3, 2),)}   # edges: 0 top 1 right 2 bottom 3 left


def contours(f, lv=0.5):
    """marching squares: closed outlines (N x 2 arrays of x, y pixel coordinates) where the field crosses lv"""
    f = np.pad(f.astype(np.float32), 1)
    H, W = f.shape
    b = f > lv
    case = (b[:-1, :-1] * 8 + b[:-1, 1:] * 4 + b[1:, 1:] * 2 + b[1:, :-1] * 1).astype(np.int8)
    ys, xs = np.nonzero((case > 0) & (case < 15))
    pos, adj = {}, {}

    def ep(y, x, e):
        if e == 0:
            k = (y * W + x) * 2; a, c = f[y, x], f[y, x + 1]; t = (lv - a) / (c - a); p = (x + t, y)
        elif e == 2:
            k = ((y + 1) * W + x) * 2; a, c = f[y + 1, x], f[y + 1, x + 1]; t = (lv - a) / (c - a); p = (x + t, y + 1)
        elif e == 3:
            k = (y * W + x) * 2 + 1; a, c = f[y, x], f[y + 1, x]; t = (lv - a) / (c - a); p = (x, y + t)
        else:
            k = (y * W + x + 1) * 2 + 1; a, c = f[y, x + 1], f[y + 1, x + 1]; t = (lv - a) / (c - a); p = (x + 1, y + t)
        pos[k] = p
        return k

    for y, x in zip(ys.tolist(), xs.tolist()):
        c = int(case[y, x])
        if c in (5, 10):
            centre = (f[y, x] + f[y, x + 1] + f[y + 1, x] + f[y + 1, x + 1]) / 4 > lv
            if c == 5:
                segs = ((3, 0), (2, 1)) if centre else ((3, 2), (0, 1))
            else:
                segs = ((0, 1), (3, 2)) if centre else ((0, 3), (2, 1))
        else:
            segs = _SEG[c]
        for e1, e2 in segs:
            k1, k2 = ep(y, x, e1), ep(y, x, e2)
            adj.setdefault(k1, []).append(k2); adj.setdefault(k2, []).append(k1)
    out, seen = [], set()
    for k0 in adj:
        if k0 in seen:
            continue
        loop = [k0]; seen.add(k0); prev, cur = None, k0
        while True:
            nx = [n for n in adj[cur] if n != prev and n not in seen]
            if not nx:
                break
            prev, cur = cur, nx[0]; seen.add(cur); loop.append(cur)
        if len(loop) >= 4:
            out.append(np.array([pos[k] for k in loop], np.float64) - 1.0)
    return out


def _area(P):
    x, y = P[:, 0], P[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


def _inside(pt, P):
    x, y = pt
    xs, ys = P[:, 0], P[:, 1]
    xn, yn = np.roll(xs, -1), np.roll(ys, -1)
    c = ((ys > y) != (yn > y)) & (x < (xn - xs) * (y - ys) / (yn - ys + 1e-12) + xs)
    return bool(c.sum() % 2)


def _smooth(P, it=2):
    for _ in range(it):
        P = 0.5 * P + 0.25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
    return P


def resample(P, n=M_PTS):
    """closed outline -> n points evenly along it, counter-clockwise (v up), starting at the top"""
    if _area(P) > 0:          # image y points down: positive area here is clockwise on screen
        P = P[::-1]
    Q = np.vstack([P, P[:1]])
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    if d[-1] <= 1e-9:
        return np.repeat(P[:1], n, 0)
    t = np.linspace(0, d[-1], n, endpoint=False)
    R = np.c_[np.interp(t, d, Q[:, 0]), np.interp(t, d, Q[:, 1])]
    i0 = int(np.argmin(R[:, 1] + 1e-3 * R[:, 0]))       # the top point first
    return np.roll(R, -i0, 0)


def _colour_classes(rgb):
    """the colours used besides ink: hue clusters of the saturated pixels -> [(hue, mean rgb)]"""
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = (mx - mn) / (mx + 1e-6)
    m = (sat > 0.18) & (mx > 0.3)
    if m.sum() < 30:
        return []
    px = rgb[m]
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    mxp, mnp = px.max(-1), px.min(-1)
    dl = mxp - mnp + 1e-6
    h = np.where(mxp == r, ((g - b) / dl) % 6, np.where(mxp == g, (b - r) / dl + 2, (r - g) / dl + 4)) * 60
    hist, edges = np.histogram(h, bins=36, range=(0, 360))
    peaks = []
    for i in np.argsort(-hist):
        if hist[i] < max(30, 0.02 * m.sum()):
            break
        hc = (edges[i] + edges[i + 1]) / 2
        if all(min(abs(hc - p), 360 - abs(hc - p)) > 30 for p in peaks):
            peaks.append(hc)
    out = []
    for hc in peaks:
        dh = np.minimum(abs(h - hc), 360 - abs(h - hc))
        sel = px[(dh < 20) & ((mxp - mnp) / (mxp + 1e-6) > 0.22)]
        out.append((hc, (sel.mean(0) if len(sel) else px[dh < 20].mean(0)).tolist()))
    return out


def _fields(rgb, classes):
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = (mx - mn) / (mx + 1e-6)
    colourful = np.clip((sat - 0.08) / 0.16, 0, 1) * (mx > 0.3)
    ink = np.clip(0.5 + (0.47 - lum) / 0.3, 0, 1) * (1 - colourful)
    fs = [("ink", ink, (0.05, 0.05, 0.05))]
    if classes:
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        dl = mx - mn + 1e-6
        h = np.where(mx == r, ((g - b) / dl) % 6, np.where(mx == g, (b - r) / dl + 2, (r - g) / dl + 4)) * 60
        for hc, col in classes:
            dh = np.minimum(abs(h - hc), 360 - abs(h - hc))
            fs.append(("color", colourful * np.clip((40 - dh) / 20, 0, 1), tuple(col)))
    return fs


def trace_cell(rgb, classes, min_area=8.0):
    """-> components: dict(pool, pts (dense, cell pixels), area, centre, colour)"""
    comps = []
    for kind, f, col in _fields(rgb, classes):
        cs = [_smooth(c) for c in contours(f) if abs(_area(c)) >= min_area]
        for i, c in enumerate(cs):
            depth = sum(1 for j, o in enumerate(cs) if j != i and abs(_area(o)) > abs(_area(c)) and _inside(c[0], o))
            if kind == "color":
                if depth % 2:
                    continue
                pool = "color"
            else:
                pool = "ink" if depth == 0 else ("inner" if depth % 2 == 0 else ("hole" if depth == 1 else "hole2"))
            comps.append({"pool": pool, "pts": c, "area": abs(_area(c)), "centre": c.mean(0), "colour": col})
    return comps


# ================================================================ a pack: every drawing on the same slots
def _side(cu, feature):
    if feature not in ("eyes", "brows", "ears"):
        return "C"
    return "L" if cu < -0.07 else ("R" if cu > 0.07 else "C")


def build_pack(path, feature="eyes", name=None, rows=0, cols=0, keep=None, anchor=None):
    """trace a sheet into a pack dict (not yet saved). keep: indices of the cells to use (default all with drawings)"""
    rgb = load_image(path)
    cells = find_cells(rgb, rows, cols)
    classes = _colour_classes(rgb)
    inset = 4
    traced = []
    for ci, (x0, y0, x1, y1) in enumerate(cells):
        if keep is not None and ci not in keep:
            continue
        sub = rgb[y0 + inset:y1 - inset, x0 + inset:x1 - inset]
        comps = trace_cell(sub, classes)
        if not comps:
            continue
        for c in comps:
            c["pts"] = c["pts"] + inset; c["centre"] = c["centre"] + inset
        traced.append((ci, (x0, y0, x1, y1), comps))
    if not traced:
        raise ValueError("no drawings found in " + path)
    cw = float(np.median([b[2] - b[0] for _, b, _ in traced]))
    # one centre for the whole pack (cell-relative), so every drawing keeps its place in its cell
    allp = np.vstack([c["pts"] for _, _, cs in traced for c in cs])
    cx, cy = (allp[:, 0].min() + allp[:, 0].max()) / 2, (allp[:, 1].min() + allp[:, 1].max()) / 2
    to_uv = lambda P: np.c_[(P[:, 0] - cx) / cw, -(P[:, 1] - cy) / cw]
    # slots: (pool, side, rank by size)
    per = []
    counts = {}
    for ci, box, comps in traced:
        groups = {}
        for c in comps:
            uv = to_uv(c["pts"]); c["uv"] = uv; c["cu"] = uv[:, 0].mean(); c["cv"] = uv[:, 1].mean()
            groups.setdefault((c["pool"], _side(c["cu"], feature)), []).append(c)
        for k, g in groups.items():
            g.sort(key=lambda c: -c["area"])
            counts[k] = max(counts.get(k, 0), len(g))
        per.append((ci, box, groups))
    slot_keys = [(pool, side, r) for pool in POOLS for side in ("L", "R", "C") for r in range(counts.get((pool, side), 0))]
    shapes = []
    for ci, box, groups in per:
        sl, cols_ = [], []
        for pool, side, r in slot_keys:
            g = groups.get((pool, side), [])
            if r < len(g):
                c = g[r]
                sl.append(resample(c["uv"] * [1, -1])[:, :] * [1, -1])   # resample in screen orientation, back to v-up
                cols_.append(list(c["colour"]) + [1.0])
            else:
                # not in this drawing: a point inside the nearest part of the same side (it grows out of there)
                same = [c for (pl, sd), gg in groups.items() if sd == side for c in gg] or [c for gg in groups.values() for c in gg]
                same.sort(key=lambda c: (0 if c["pool"] == ("ink" if pool in ("hole", "inner", "hole2") else pool) else 1, -c["area"]))
                a = (same[0]["cu"], same[0]["cv"]) if same else (0.0, 0.0)
                sl.append(np.tile(np.array(a), (M_PTS, 1)))
                cols_.append([0.0, 0.0, 0.0, 0.0])
        shapes.append({"cell": ci, "box": [int(v) for v in box],
                       "slots": [np.round(s, 5).tolist() for s in sl], "colors": [[round(v, 4) for v in c] for c in cols_]})
    out = {"name": name or os.path.splitext(os.path.basename(path))[0], "feature": feature, "points": M_PTS,
           "slots": [list(k) for k in slot_keys], "shapes": shapes, "source": os.path.basename(path)}
    anchor = anchor or ANCHOR.get(feature)
    if anchor:
        # the wrist / ankle point of a cell, in the pack's own units (the piece hangs from it)
        b = traced[0][1]
        ax, ay = anchor[0] * (b[2] - b[0]), anchor[1] * (b[3] - b[1])
        out["anchor"] = [round((ax - cx) / cw, 5), round(-(ay - cy) / cw, 5)]
    return out, rgb


# ================================================================ the library
def _lib():
    from .facekit import _lib as L
    return L("face_packs")


def builtin_dir():
    return os.path.join(os.path.dirname(__file__), "library", "face_packs")


def pack_dirs():
    return [builtin_dir(), _lib()]


SHEET_EXT = (".svg", ".psd", ".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".bmp", ".tga")


def _sheet_of(folder, feat):
    for ext in SHEET_EXT:
        p = os.path.join(folder, feat + ext)
        if os.path.isfile(p):
            return p
    return None


_PACKS = [None, None]


def list_packs():
    """-> {name: {feature: path}}: a traced pack (<feature>.json) or a raw sheet (<feature>.png / .svg / .psd ...)
    that is traced the first time it is used (the disk is looked at most every 2 s: panels redraw constantly)"""
    stamp = tuple(os.path.getmtime(d) if os.path.isdir(d) else 0 for d in pack_dirs())
    if _PACKS[1] is not None and _PACKS[0] == stamp:        # a pack added / removed changes its folder's time
        return _PACKS[1]
    out = {}
    for d in pack_dirs():
        if not os.path.isdir(d):
            continue
        for n in sorted(os.listdir(d)):
            folder = os.path.join(d, n)
            if not os.path.isdir(folder) or n.startswith(("_", ".")):
                continue
            for feat in ALL_FEATURES:
                p = os.path.join(folder, feat + ".json")
                if os.path.isfile(p):
                    out.setdefault(n, {})[feat] = p
                else:
                    sh = _sheet_of(folder, feat)
                    if sh:
                        out.setdefault(n, {})[feat] = sh
    _PACKS[0], _PACKS[1] = stamp, out
    return out


def _grid_hint(folder, feat):
    """optional pack.json in the pack folder: {"eyes": {"rows": 5, "cols": 9}, "mouth": {...}}"""
    try:
        meta = json.load(open(os.path.join(folder, "pack.json"), encoding="utf-8"))
        g = meta.get(feat, {})
        return int(g.get("rows", 0)), int(g.get("cols", 0)), meta
    except (OSError, ValueError):
        return 0, 0, {}


def load_pack(name, feature):
    p = list_packs().get(name, {}).get(feature)
    if not p:
        raise KeyError("no %s in face pack %r" % (feature, name))
    if not p.endswith(".json"):
        # a raw sheet: trace it once, save the result next to it (thumbnails too)
        folder = os.path.dirname(p)
        rows, cols, meta = _grid_hint(folder, feature)
        fm = meta.get(feature) or {}
        keep = list(range(len(fm["names"]))) if fm.get("names") else None      # named cells only (no stray empty cell)
        pack, rgb = build_pack(p, feature, name, rows, cols, keep=keep, anchor=fm.get("anchor"))
        if (meta.get(feature) or {}).get("names"):
            pack["names"] = list(meta[feature]["names"])[:len(pack["shapes"])]
        if meta.get("visemes") and feature == "mouth":
            pack["visemes"] = meta["visemes"]
        if meta.get("blink") is not None and feature == "eyes":
            pack["blink"] = meta["blink"]
        try:
            save_pack(pack, rgb, os.path.dirname(folder))
        except OSError:
            pass
        return pack
    return json.load(open(p, encoding="utf-8"))


def save_pack(pack, rgb=None, folder=None):
    """write <library>/face_packs/<name>/<feature>.json (+ a thumbnail per drawing for the picker)"""
    d = os.path.join(folder or _lib(), pack["name"])
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, pack["feature"] + ".json")
    _PACKS[1] = None
    json.dump(pack, open(p, "w", encoding="utf-8"), separators=(",", ":"))
    if rgb is not None:
        td = os.path.join(d, "thumbs_" + pack["feature"]); os.makedirs(td, exist_ok=True)
        for i, s in enumerate(pack["shapes"]):
            x0, y0, x1, y1 = s["box"]
            _save_png(rgb[y0 + 3:y1 - 3, x0 + 3:x1 - 3], os.path.join(td, "%02d.png" % i), 96)
    return p


def _save_png(rgb, path, size):
    h, w = rgb.shape[:2]
    s = size / max(h, w)
    nh, nw = max(1, int(h * s)), max(1, int(w * s))
    yi = (np.arange(nh) / s).astype(int).clip(0, h - 1); xi = (np.arange(nw) / s).astype(int).clip(0, w - 1)
    small = np.ones((size, size, 3), np.float32)
    oy, ox = (size - nh) // 2, (size - nw) // 2
    small[oy:oy + nh, ox:ox + nw] = rgb[yi][:, xi]
    img = bpy.data.images.new("tooner_thumb", size, size)
    px = np.concatenate([small[::-1], np.ones((size, size, 1), np.float32)], -1).ravel()
    img.pixels.foreach_set(px)
    img.filepath_raw = path; img.file_format = "PNG"; img.save()
    bpy.data.images.remove(img)


def import_sheet(path, feature="eyes", name=None, rows=0, cols=0, folder=None):
    """trace a sheet and save it as a pack in your library -> (pack, json path). Named PSD layers / SVG groups
    (A, E, O, U, MBP, FV, L, WQ, TH, rest ...) name the drawings: lip-sync sounds are then matched by name."""
    pack, rgb = build_pack(path, feature, name, rows, cols)
    try:
        labels = sheet_labels(path, rgb.shape[1], rgb.shape[0])
    except Exception as e:                     # names are a bonus: a sheet without them still works
        print("Tooner: no layer names in", path, e)
        labels = []
    if labels:
        cells = find_cells(rgb, rows, cols)
        names = []
        for sh in pack["shapes"]:
            x0, y0, x1, y1 = cells[sh["cell"]] if sh["cell"] < len(cells) else sh["box"]
            hit = [n for n, (cx, cy) in labels if x0 <= cx <= x1 and y0 <= cy <= y1]
            names.append(hit[0] if hit else "")
        pack["names"] = names
        if feature == "mouth":
            vm = {}
            for i, n in enumerate(names):
                v = sound_of(n)
                if v and v not in vm:
                    vm[v] = i
            if vm:
                pack["visemes"] = vm
    return pack, save_pack(pack, rgb, folder)


# lip-sync sounds and the names that mean them (layer / group names, any case; "A", "mouth_A", "A_ai" all work)
SOUNDS = {
    "rest": ("rest", "closed", "neutral", "idle", "x", "silence"),
    "A": ("a", "ai", "aa", "ah"), "E": ("e", "ee", "eh", "i", "ei"), "O": ("o", "oh", "ou"), "U": ("u", "oo", "uu", "w", "wq", "q"),
    "MBP": ("mbp", "m", "b", "p", "mb", "bmp"), "FV": ("fv", "f", "v"), "L": ("l", "th", "d", "t", "n", "ldn", "ltd"),
    "WQ": ("wq",), "TH": ("th",), "CDG": ("cdg", "c", "g", "k", "s", "z", "etc", "cdgknstxyz"),
}


def sound_of(name):
    import re
    if not name:
        return None
    toks = [t for t in re.split(r"[^a-z0-9]+", name.lower()) if t and t not in ("mouth", "lips", "lip", "viseme", "sound")]
    for t in toks or [name.lower()]:
        for v in ("rest", "MBP", "FV", "CDG", "WQ", "TH", "A", "E", "O", "U", "L"):
            if t == v.lower() or t in SOUNDS[v]:
                return {"WQ": "U", "TH": "L", "CDG": "E"}.get(v, v)
    return None


def sheet_labels(path, w, h):
    """[(name, (x, y) centre in the sheet's pixels)] from PSD layers or SVG groups"""
    ext = os.path.splitext(path)[1].lower()
    if ext == ".psd":
        return [(n, ((l + r) / 2, (t + b) / 2)) for n, (t, l, b, r) in psd_layers(path) if r > l and b > t]
    if ext == ".svg":
        from .svgimport import read_svg, _bounds
        els = read_svg(path)
        x0, y0, x1, y1 = _bounds(els)
        pad = 0.02 * max(x1 - x0, y1 - y0)
        x0, y0, x1, y1 = x0 - pad, y0 - pad, x1 + pad, y1 + pad
        k = w / (x1 - x0)
        out = {}
        for e in els:
            if not e.part:
                continue
            pts = [q for sub in e.subs for q in [sub["start"]] + [sg[2] for sg in sub["segs"]]]
            if not pts:
                continue
            bb = out.setdefault(e.part, [1e9, 1e9, -1e9, -1e9])
            for x, y in pts:
                bb[0] = min(bb[0], x); bb[1] = min(bb[1], y); bb[2] = max(bb[2], x); bb[3] = max(bb[3], y)
        return [(n, (((b[0] + b[2]) / 2 - x0) * k, ((b[1] + b[3]) / 2 - y0) * k)) for n, b in out.items()]
    return []


def psd_layers(path):
    """layer names and bounds (top, left, bottom, right) from a Photoshop file (no other library needed)"""
    import struct
    out = []
    with open(path, "rb") as f:
        d = f.read()
    if d[:4] != b"8BPS":
        return out
    ver = struct.unpack(">H", d[4:6])[0]
    big = ver == 2                              # PSB: 8-byte lengths
    o = 26
    n = struct.unpack(">I", d[o:o + 4])[0]; o += 4 + n          # colour mode data
    n = struct.unpack(">I", d[o:o + 4])[0]; o += 4 + n          # image resources
    o += 8 if big else 4                                         # layer and mask info length
    o += 8 if big else 4                                         # layer info length
    count = abs(struct.unpack(">h", d[o:o + 2])[0]); o += 2
    for _ in range(count):
        t, l, b, r = struct.unpack(">iiii", d[o:o + 16]); o += 16
        nch = struct.unpack(">H", d[o:o + 2])[0]; o += 2
        o += nch * (10 if big else 6)
        o += 4 + 4 + 4                                           # '8BIM', blend mode, opacity / clipping / flags / filler
        extra = struct.unpack(">I", d[o:o + 4])[0]; o += 4
        e0 = o
        mlen = struct.unpack(">I", d[o:o + 4])[0]; o += 4 + mlen  # mask data
        blen = struct.unpack(">I", d[o:o + 4])[0]; o += 4 + blen  # blending ranges
        nl = d[o]; name = d[o + 1:o + 1 + nl].decode("latin-1", "replace")
        o += ((1 + nl + 3) // 4) * 4
        # a unicode name ('luni') when there is one
        while o + 12 <= e0 + extra:
            sig, key = d[o:o + 4], d[o + 4:o + 8]
            ln = struct.unpack(">I", d[o + 8:o + 12])[0]
            if sig not in (b"8BIM", b"8B64"):
                break
            if key == b"luni":
                cnt = struct.unpack(">I", d[o + 12:o + 16])[0]
                name = d[o + 16:o + 16 + cnt * 2].decode("utf-16-be", "replace")
            o += 12 + ln + (ln % 2)
        o = e0 + extra
        out.append((name.strip(), (t, l, b, r)))
    return out


def thumbs(name, feature):
    for d in pack_dirs():
        td = os.path.join(d, name, "thumbs_" + feature)
        if os.path.isdir(td):
            return [os.path.join(td, f) for f in sorted(os.listdir(td)) if f.endswith(".png")]
    return []


# ================================================================ on a face
def _material(gp, name, rgb, holdout=False):
    from .facekit import _gp_material
    m = bpy.data.materials.get(name) or _gp_material(name, None, rgb)
    if holdout:
        m.grease_pencil.use_fill_holdout = True
    if m.name not in [x.name for x in gp.materials if x]:
        gp.materials.append(m)
    return [x.name if x else "" for x in gp.materials].index(m.name)


def eye_roles(pack):
    """for every eye drawing and slot: (blink weight, blink centre v, look weight). Blink squashes each eye flat
    toward its middle (brows, tears and blush stay); look moves the pupils (or a dot eye itself)."""
    slots = [tuple(s) for s in pack["slots"]]
    out = []
    for sh in pack["shapes"]:
        P = [np.array(s) for s in sh["slots"]]
        live = [np.ptp(p, axis=0).max() > 1e-4 for p in P]
        roles = [[0.0, 0.0, 0.0] for _ in slots]
        for side in ("L", "R"):
            ids = [i for i, k in enumerate(slots) if k[1] == side and live[i] and k[0] != "color"]
            if not ids:
                continue
            box = {i: (P[i][:, 0].min(), P[i][:, 0].max(), P[i][:, 1].min(), P[i][:, 1].max()) for i in ids}
            area = {i: abs(_area(P[i])) for i in ids}
            ink = [i for i in ids if slots[i][0] == "ink"] or ids
            # the eye: the biggest roundish ink part (a brow is long and thin)
            round_ = [i for i in ink if (box[i][1] - box[i][0]) < 2.4 * max(box[i][3] - box[i][2], 1e-6)]
            eye = max(round_ or ink, key=lambda i: area[i])
            x0, x1, y0, y1 = box[eye]
            h = max(y1 - y0, 1e-4)
            cv = (y0 + y1) / 2
            inner = [i for i in ids if slots[i][0] in ("inner", "hole2") and box[i][2] >= y0 - 0.2 * h and box[i][3] <= y1 + 0.2 * h]
            for i in ids:
                bx0, bx1, by0, by1 = box[i]
                c = (by0 + by1) / 2
                if y0 - 0.25 * h <= c <= y1 + 0.25 * h and not (i != eye and (bx1 - bx0) > 2.4 * (by1 - by0) and c > cv):
                    roles[i][0], roles[i][1] = 1.0, cv
                if i in inner or (not inner and i == eye) or (not inner and slots[i][0] in ("hole", "hole2") and box[i][2] >= y0 and box[i][3] <= y1):
                    roles[i][2] = 1.0
        out.append(roles)
    return out


def _apply_pack(ob, name, feature="eyes", pack=None, hide_nose=True):
    """put a pack's drawings on a face for one feature ('eyes' = eyes + brows, 'mouth' = lips): new layers
    pk_<feature>_<pool>, every drawing stored as p_<i> positions (+ c_<i> colours); the default parts hide"""
    pack = pack or load_pack(name, feature)
    gp = ob.data
    size = ob.get("tooner_face_size", 0.3)
    remove_pack(ob, feature, show_default=False)
    (pu, pv), cell = PLACE[feature]
    if feature in PIECES:
        a = pack.get("anchor", (0.0, 0.0))
        pu, pv = -a[0] * cell, -a[1] * cell           # the wrist / ankle at the object's origin
    k = cell * size
    fid = FID[feature]
    slots = [tuple(s) for s in pack["slots"]]
    mat = {"color": _material(gp, "pack_colour", (1, 1, 1)), "ink": _material(gp, "pack_ink", (0.05, 0.05, 0.05)),
           "hole": _material(gp, "pack_hole", (1, 1, 1), holdout=True), "inner": _material(gp, "pack_ink", (0.05, 0.05, 0.05))}
    mat["hole2"] = mat["hole"]
    roles = eye_roles(pack) if feature == "eyes" else []
    from .facekit import _lin
    for pool in POOLS:
        idx = [i for i, s in enumerate(slots) if s[0] == pool]
        if not idx:
            continue
        L = gp.layers.new("pk_%s_%s" % (feature, pool))
        dr = L.frames.new(1).drawing
        dr.add_strokes([M_PTS] * len(idx))
        for si, st in zip(idx, dr.strokes):
            st.cyclic = True
            st.material_index = mat[pool]
            st.fill_id = 1 + si
            first = pack["shapes"][0]["slots"][si]
            for p, (u, v) in zip(st.points, first):
                p.position = (pu * size + u * k, 0.0, pv * size + v * k)
                p.radius = size * 0.004
        npt = len(idx) * M_PTS
        if feature == "eyes":
            hl = dr.attributes.new("hl", "FLOAT", "POINT")
            hl.data.foreach_set("value", [1.0 if pool in ("hole", "hole2") else 0.0] * npt)
            sd = dr.attributes.new("sd", "FLOAT", "POINT")
            sd.data.foreach_set("value", [(-1.0 if slots[si][1] == "L" else (1.0 if slots[si][1] == "R" else 0.0)) for si in idx for _ in range(M_PTS)])
            for i, rl in enumerate(roles):
                for nm, j, scale_ in (("bw_%d" % i, 0, 1.0), ("bc_%d" % i, 1, k), ("lw_%d" % i, 2, 1.0)):
                    a_ = dr.attributes.new(nm, "FLOAT", "POINT")
                    a_.data.foreach_set("value", [rl[si][j] * scale_ + (pv * size if j == 1 else 0.0) for si in idx for _ in range(M_PTS)])
        for i, sh in enumerate(pack["shapes"]):
            at = dr.attributes.new("p_%d" % i, "FLOAT_VECTOR", "POINT")
            flat = [(pu * size + u * k, 0.0, pv * size + v * k) for si in idx for (u, v) in sh["slots"][si]]
            at.data.foreach_set("vector", [c for xyz in flat for c in xyz])
            if pool == "color":
                ca = dr.attributes.new("c_%d" % i, "FLOAT_COLOR", "CURVE")
                cl = []
                for si in idx:
                    r, g, b, a = sh["colors"][si]
                    lr, lg, lb = _lin((r, g, b))
                    cl += [lr, lg, lb, a]
                ca.data.foreach_set("color", cl)
        pk = dr.attributes.new("pk", "INT", "POINT")
        pk.data.foreach_set("value", [fid] * npt)
        ww = dr.attributes.new("wave_w", "FLOAT", "POINT")
        ww.data.foreach_set("value", [1.0] * npt)
    for part in DEFAULT_PART_LAYERS[feature]:
        if part in gp.layers:
            gp.layers[part].hide = True
    if feature == "eyes" and hide_nose and "nose" in gp.layers and not ob.get("pack_nose"):
        gp.layers["nose"].hide = True          # the sheet faces have no nose (show it again any time)
    if feature == "mouth":
        ob["pack_mouth_visemes"] = viseme_map(pack)
    n = len(pack["shapes"])
    ob["pack_" + feature] = pack["name"]
    ob["pack_%s_n" % feature] = n
    for p, dv, lo, hi in (("_a", 0, 0, n - 1), ("_b", 0, 0, n - 1), ("_t", 1.0, 0.0, 1.0),
                          ("_x", 0.0, -1.0, 1.0), ("_y", 0.0, -1.0, 1.0), ("_scale", 1.0, 0.1, 3.0), ("_rot", 0.0, -3.1416, 3.1416)):
        key = feature + p
        if key not in ob or p in ("_a", "_b"):
            ob[key] = dv if p not in ("_a", "_b") else 0
        if p in ("_a", "_b"):
            ob.id_properties_ui(key).update(min=lo, max=hi, soft_min=lo, soft_max=hi)
        else:
            ob.id_properties_ui(key).update(min=lo, max=hi, soft_min=lo, soft_max=hi)
    _pack_modifier(ob)
    from .facekit import update_board
    update_board(ob)
    if "line_wave" in ob:
        from . import gpwave
        gpwave.add_wave(ob, size, after=MOD)
    ob.update_tag()
    return ob


def _remove_pack(ob, feature, show_default=True):
    gp = ob.data
    for L in list(gp.layers):
        if L.name.startswith("pk_%s_" % feature):
            gp.layers.remove(L)
    if show_default:
        for part in DEFAULT_PART_LAYERS[feature]:
            if part in gp.layers:
                gp.layers[part].hide = (part == "lips" and ob.get("mouth_style", 0.0) == 0.0)
        if "pack_" + feature in ob:
            del ob["pack_" + feature]
        if feature == "eyes" and "nose" in gp.layers:
            gp.layers["nose"].hide = False
        if feature == "mouth" and "pack_mouth_visemes" in ob:
            del ob["pack_mouth_visemes"]
        if any(("pack_" + f) in ob for f in ALL_FEATURES):
            _pack_modifier(ob)
        else:
            m = ob.modifiers.get(MOD)
            if m:
                ob.modifiers.remove(m)
        from .facekit import update_board
        update_board(ob)


def _pack_modifier(ob):
    """geometry nodes: for each feature with a pack, position = mix(p_<a>, p_<b>, t) x scale + offset, and the
    fill colour = mix(c_<a>, c_<b>, t); a, b, t, x, y, scale are keyable properties on the face (drivers)"""
    old = ob.modifiers.get(MOD)
    if old:
        ng = old.node_group; ob.modifiers.remove(old)
        if ng and ng.users == 0:
            bpy.data.node_groups.remove(ng)
    if ob.animation_data:
        for fc in list(ob.animation_data.drivers):
            if fc.data_path.startswith('modifiers["%s"]' % MOD):
                ob.animation_data.drivers.remove(fc)
    feats = [f for f in ALL_FEATURES if ("pack_" + f) in ob]
    if not feats:
        return None
    size = ob.get("tooner_face_size", 0.3)
    ng = bpy.data.node_groups.new(ob.name + "_pack", "GeometryNodeTree")
    I = ng.interface
    I.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    I.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, Lk = ng.nodes, ng.links
    gi = N.new("NodeGroupInput"); go = N.new("NodeGroupOutput")
    geo = gi.outputs["Geometry"]
    wires = []
    for fi, feat in enumerate(feats):
        fid = FID[feat]
        socks = {}
        extra = ("blinkL", "blinkR", "lookx", "looky") if feat == "eyes" else ()
        for s in ("a", "b", "t", "x", "y", "scale", "rot") + extra:
            I.new_socket("%s_%s" % (feat, s), in_out="INPUT", socket_type="NodeSocketFloat")
            socks[s] = gi.outputs["%s_%s" % (feat, s)]
            wires.append(("%s_%s" % (feat, s), s))
        y0 = -fi * 900

        def name_of(prefix, v):
            vs = N.new("FunctionNodeValueToString"); vs.inputs["Decimals"].default_value = 0
            Lk.new(v, vs.inputs["Value"])
            j = N.new("GeometryNodeStringJoin")
            pre = N.new("FunctionNodeInputString"); pre.string = prefix
            # a multi-input socket lists its newest link first: link the number, then the prefix -> "p_" + "3"
            Lk.new(vs.outputs[0], j.inputs["Strings"]); Lk.new(pre.outputs[0], j.inputs["Strings"])
            order = [l.from_node for l in j.inputs["Strings"].links]
            if order and order[0] != pre:          # (older Blender versions add links at the end)
                for l in list(j.inputs["Strings"].links):
                    Lk.remove(l)
                Lk.new(pre.outputs[0], j.inputs["Strings"]); Lk.new(vs.outputs[0], j.inputs["Strings"])
            return j.outputs[0]
        attr = {}
        for which in ("a", "b"):
            na = N.new("GeometryNodeInputNamedAttribute"); na.data_type = "FLOAT_VECTOR"
            Lk.new(name_of("p_", socks[which]), na.inputs["Name"])
            nc = N.new("GeometryNodeInputNamedAttribute"); nc.data_type = "FLOAT_COLOR"
            Lk.new(name_of("c_", socks[which]), nc.inputs["Name"])
            attr[which] = (na.outputs["Attribute"], nc.outputs["Attribute"])
        mx = N.new("ShaderNodeMix"); mx.data_type = "VECTOR"
        Lk.new(socks["t"], mx.inputs[0]); Lk.new(attr["a"][0], mx.inputs[4]); Lk.new(attr["b"][0], mx.inputs[5])
        pos = mx.outputs[1]
        if feat == "eyes":
            def fattr(prefix):
                fa = N.new("GeometryNodeInputNamedAttribute"); fa.data_type = "FLOAT"; Lk.new(name_of(prefix, socks["a"]), fa.inputs["Name"])
                fb = N.new("GeometryNodeInputNamedAttribute"); fb.data_type = "FLOAT"; Lk.new(name_of(prefix, socks["b"]), fb.inputs["Name"])
                fm = N.new("ShaderNodeMix"); fm.data_type = "FLOAT"
                Lk.new(socks["t"], fm.inputs[0]); Lk.new(fa.outputs["Attribute"], fm.inputs[2]); Lk.new(fb.outputs["Attribute"], fm.inputs[3])
                return fm.outputs[0]
            def M(op, a_, b_=None):
                nd = N.new("ShaderNodeMath"); nd.operation = op
                for k_, v_ in enumerate((a_, b_)):
                    if v_ is None:
                        continue
                    if isinstance(v_, (int, float)):
                        nd.inputs[k_].default_value = v_
                    else:
                        Lk.new(v_, nd.inputs[k_])
                return nd.outputs[0]
            bw, bc, lw = fattr("bw_"), fattr("bc_"), fattr("lw_")
            sd = N.new("GeometryNodeInputNamedAttribute"); sd.data_type = "FLOAT"; sd.inputs["Name"].default_value = "sd"
            bl = M("ADD", M("MULTIPLY", socks["blinkL"], M("LESS_THAN", sd.outputs["Attribute"], 0.0)),
                   M("MULTIPLY", socks["blinkR"], M("GREATER_THAN", sd.outputs["Attribute"], 0.0)))
            b = M("MULTIPLY", M("MINIMUM", M("MAXIMUM", bl, 0.0), 1.0), bw)
            sep = N.new("ShaderNodeSeparateXYZ"); Lk.new(pos, sep.inputs[0])
            # blink: each eye squashes toward its middle line, ending as a closed-eye line (never thinner than a
            # pen line, so it stays visible); look: the pupils move
            d = M("SUBTRACT", sep.outputs["Z"], bc)
            hl = N.new("GeometryNodeInputNamedAttribute"); hl.data_type = "FLOAT"; hl.inputs["Name"].default_value = "hl"
            band = M("MULTIPLY", M("MULTIPLY", M("SIGN", d), M("MINIMUM", M("ABSOLUTE", d), 0.014 * size)),
                     M("SUBTRACT", 1.0, hl.outputs["Attribute"]))     # holes (an eye ring's inside) close all the way
            z = M("ADD", bc, M("ADD", M("MULTIPLY", d, M("SUBTRACT", 1.0, b)), M("MULTIPLY", band, b)))
            x = M("ADD", sep.outputs["X"], M("MULTIPLY", M("MULTIPLY", socks["lookx"], lw), 0.05 * size))
            z = M("ADD", z, M("MULTIPLY", M("MULTIPLY", socks["looky"], lw), 0.035 * size))
            cx_ = N.new("ShaderNodeCombineXYZ"); Lk.new(x, cx_.inputs[0]); Lk.new(sep.outputs["Y"], cx_.inputs[1]); Lk.new(z, cx_.inputs[2])
            pos = cx_.outputs[0]
        # scale and turn about the feature's own centre, then offset
        (pu, pv), _ = PLACE[feat]
        ctr = (pu * size, 0.0, pv * size)
        sub = N.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"; Lk.new(pos, sub.inputs[0]); sub.inputs[1].default_value = ctr
        scl = N.new("ShaderNodeVectorMath"); scl.operation = "SCALE"; Lk.new(sub.outputs[0], scl.inputs[0]); Lk.new(socks["scale"], scl.inputs["Scale"])
        rot = N.new("ShaderNodeVectorRotate"); rot.rotation_type = "Y_AXIS"; rot.inputs["Center"].default_value = (0, 0, 0)
        Lk.new(scl.outputs[0], rot.inputs["Vector"]); Lk.new(socks["rot"], rot.inputs["Angle"])
        off = N.new("ShaderNodeCombineXYZ"); Lk.new(socks["x"], off.inputs[0]); Lk.new(socks["y"], off.inputs[2])
        ad1 = N.new("ShaderNodeVectorMath"); ad1.operation = "ADD"; Lk.new(rot.outputs[0], ad1.inputs[0]); ad1.inputs[1].default_value = ctr
        ad2 = N.new("ShaderNodeVectorMath"); ad2.operation = "ADD"; Lk.new(ad1.outputs[0], ad2.inputs[0]); Lk.new(off.outputs[0], ad2.inputs[1])
        pk = N.new("GeometryNodeInputNamedAttribute"); pk.data_type = "INT"; pk.inputs["Name"].default_value = "pk"
        eq = N.new("FunctionNodeCompare"); eq.data_type = "INT"; eq.operation = "EQUAL"
        Lk.new(pk.outputs["Attribute"], eq.inputs["A"]); eq.inputs["B"].default_value = fid
        sp = N.new("GeometryNodeSetPosition")
        Lk.new(geo, sp.inputs["Geometry"]); Lk.new(eq.outputs[0], sp.inputs["Selection"]); Lk.new(ad2.outputs[0], sp.inputs["Position"])
        cm = N.new("ShaderNodeMix"); cm.data_type = "RGBA"
        Lk.new(socks["t"], cm.inputs[0]); Lk.new(attr["a"][1], cm.inputs[6]); Lk.new(attr["b"][1], cm.inputs[7])
        sa = N.new("GeometryNodeStoreNamedAttribute"); sa.data_type = "FLOAT_COLOR"; sa.domain = "CURVE"
        sa.inputs["Name"].default_value = "fill_color"
        Lk.new(sp.outputs[0], sa.inputs["Geometry"]); Lk.new(eq.outputs[0], sa.inputs["Selection"]); Lk.new(cm.outputs[2], sa.inputs["Value"])
        geo = sa.outputs[0]
        for q, nd in enumerate(N):
            pass
    Lk.new(geo, go.inputs[0])
    m = ob.modifiers.new(MOD, "NODES"); m.node_group = ng
    ids = {it.name: it.identifier for it in ng.interface.items_tree if getattr(it, "in_out", "") == "INPUT" and it.name != "Geometry"}
    from .facekit import control_ball, BAR_OFF, CTL
    lim = size * CTL
    for sock, s in wires:
        feat = sock.split("_", 1)[0]
        prop = {"blinkL": "f_blink_L", "blinkR": "f_blink_R", "lookx": "f_look_x", "looky": "f_look_y"}.get(s, "%s_%s" % (feat, s))
        if prop not in ob:
            ob[prop] = 0.0
        expr = {"x": "v * %r" % size, "y": "v * %r" % size, "rot": "-v"}.get(s, "v")
        fc = ob.driver_add('modifiers["%s"].properties.inputs.%s.value' % (MOD, ids[sock]))
        d = fc.driver; d.type = "SCRIPTED"
        for vv in list(d.variables):
            d.variables.remove(vv)
        v = d.variables.new(); v.name = "v"; v.type = "SINGLE_PROP"; v.targets[0].id = ob; v.targets[0].data_path = '["%s"]' % prop
        # the on-screen controls add to the panel values (blink lines, look ball) or take over (pack bars)
        ctl = {"blinkL": ("blink_L", "LOC_Z"), "blinkR": ("blink_R", "LOC_Z"), "lookx": ("look", "LOC_X"), "looky": ("look", "LOC_Z")}.get(s)
        bar = control_ball(ob, "eyes_bar" if feat == "eyes" else "lips_bar") if feat in ("eyes", "mouth") and s in ("a", "b", "t") else None

        def var(name, data_path, idb=ob):
            vv = d.variables.new(); vv.name = name; vv.type = "SINGLE_PROP"; vv.targets[0].id = idb; vv.targets[0].data_path = data_path
        if ctl and control_ball(ob, ctl[0]):
            b = d.variables.new(); b.name = "b"; b.type = "TRANSFORMS"; b.targets[0].id = control_ball(ob, ctl[0])
            b.targets[0].transform_type = ctl[1]; b.targets[0].transform_space = "LOCAL_SPACE"
            if "ctl_gain" in ob:
                var("g", '["ctl_gain"]'); expr = "v + b * g / %.6f" % lim
            else:
                expr = "v + b / %.6f" % lim
        if s in ("a", "b", "t"):
            N = ob["pack_%s_n" % feat] - 1
            base = "min(max(round(v), 0), %d)" % N if s != "t" else "v"
            if bar:
                # the bar moves through the drawings from the one the panel shows, both ways, without end (it
                # wraps round); between two drawings only the middle `zone` of the step morphs (no long in-between
                # shapes); bar at rest (0) = the panel's own values
                for k_, dv in (("_span", 12.0), ("_zone", 0.35)):
                    if feat + k_ not in ob:
                        ob[feat + k_] = dv
                ob.id_properties_ui(feat + "_span").update(min=0.0, max=1000.0, soft_min=1.0, soft_max=60.0,
                                                          description="Drawings per bar length (how fast the on-screen bar moves through them)")
                ob.id_properties_ui(feat + "_zone").update(min=0.0, max=1.0, soft_min=0.0, soft_max=1.0,
                                                          description="How much of each step morphs (0 = cut, 1 = always in between)")
                b = d.variables.new(); b.name = "r"; b.type = "TRANSFORMS"; b.targets[0].id = bar
                b.targets[0].transform_type = "LOC_Z"; b.targets[0].transform_space = "LOCAL_SPACE"
                var("p", '["%s_b"]' % feat); var("sp", '["%s_span"]' % feat); var("z", '["%s_zone"]' % feat)
                M = N + 1
                k = "(round(p) + r / %.6f * sp)" % lim
                wrap = lambda e: "fmod(fmod(%s, %d) + %d, %d)" % (e, M, M, M)
                live = {"a": wrap("floor(%s)" % k), "b": wrap("floor(%s) + 1" % k),
                        "t": "min(max((%s - floor(%s) - (0.5 - z / 2)) / max(z, 0.001), 0), 1)" % (k, k)}[s]
                expr = "%s if abs(r) < 0.000001 else %s" % (base, live)
            else:
                expr = base
        d.expression = expr
    # right after the expression morph, before the wave and the line look
    names = [md.name for md in ob.modifiers]
    want = names.index("Tooner face morph") + 1 if "Tooner face morph" in names else 0
    i = names.index(MOD)
    if i != want:
        ob.modifiers.move(i, want)
    return m


def showing(ob, feature):
    """the shape on screen now (b once the change is more than half way)"""
    return int(ob.get(feature + "_b", 0)) if ob.get(feature + "_t", 1.0) >= 0.5 else int(ob.get(feature + "_a", 0))


def switch(ob, feature, index, frame=None, frames=3, behavior=None):
    """change to drawing `index`: an animated morph from what is showing now over `frames` frames (keyed at
    `frame` with the in-between look: snappy / elastic / bounce / smooth ...), or at once when frame is None"""
    cur = showing(ob, feature)
    from .compat import fcurves_of
    first = not any(fc.data_path == '["%s_t"]' % feature for fc in fcurves_of(ob))
    if frame is not None and first:
        # nothing keyed yet for this feature: start on this drawing (nothing to morph from)
        ob[feature + "_a"] = ob[feature + "_b"] = int(index); ob[feature + "_t"] = 1.0
        for p in ("_a", "_b", "_t"):
            ob.keyframe_insert('["%s%s"]' % (feature, p), frame=frame)
        for fc in fcurves_of(ob):
            if fc.data_path.startswith('["%s_' % feature):
                for kp in fc.keyframe_points:
                    kp.interpolation = "CONSTANT"
        ob.update_tag()
        return
    if frame is None:
        ob[feature + "_a"] = cur; ob[feature + "_b"] = int(index); ob[feature + "_t"] = 1.0
        ob.update_tag()
        return
    if frame is not None and ob.animation_data and ob.animation_data.action:
        # what shows at `frame` given the keys already there
        bpy.context.scene.frame_set(int(frame))
        cur = showing(ob, feature)
    ob[feature + "_a"] = cur; ob[feature + "_b"] = int(index); ob[feature + "_t"] = 0.0
    for p in ("_a", "_b", "_t"):
        ob.keyframe_insert('["%s%s"]' % (feature, p), frame=frame)
    ob[feature + "_t"] = 1.0
    ob.keyframe_insert('["%s_t"]' % feature, frame=frame + max(1, frames))
    from .compat import fcurves_of
    from .inbetween import _set_segment
    for fc in fcurves_of(ob):
        if fc.data_path in ('["%s_a"]' % feature, '["%s_b"]' % feature):
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"
        elif fc.data_path == '["%s_t"]' % feature:
            kps = sorted(fc.keyframe_points, key=lambda k: k.co[0])
            for i, kp in enumerate(kps):
                if abs(kp.co[0] - frame) < 0.5 and i + 1 < len(kps):
                    _set_segment(kp, behavior or {"style": "snappy", "amount": 0.3}, 1.0)
                if abs(kp.co[0] - (frame + max(1, frames))) < 0.5:
                    kp.interpolation = "CONSTANT"   # holds until the next change
    ob.update_tag()


# ================================================================ lip sync with a pack's mouths
def viseme_map(pack):
    """pick a pack mouth for each lip-sync mouth shape from the drawings' size and shape:
    rest / MBP = thin closed line, A = biggest open, O = tall and round, U = small round, E = wide and low,
    FV = small filled, L = medium open"""
    if pack.get("visemes"):                      # chosen by hand in the pack file
        return dict(pack["visemes"])
    info = []
    for i, sh in enumerate(pack["shapes"]):
        P = [np.array(s) for s, k in zip(sh["slots"], pack["slots"]) if k[0] != "color" and np.ptp(np.array(s), axis=0).max() > 1e-4]
        if not P:
            continue
        A = np.vstack(P)
        w, h = np.ptp(A[:, 0]), np.ptp(A[:, 1])
        area = sum(abs(_area(p)) for p in P)
        fill = area / max(w * h, 1e-6)
        info.append((i, w, h, area, fill))
    if not info:
        return {}
    pick = lambda key, pool=info: min(pool, key=key)[0]
    lines = [t for t in info if t[4] < 0.45 and t[2] < 0.6 * t[1]]          # thin strokes, not filled shapes
    filled = [t for t in info if t[4] >= 0.45] or info
    m = {}
    m["rest"] = pick(lambda t: abs(t[2] / max(t[1], 1e-6)) + abs(t[1] - 0.15), lines or info)
    flat = [t for t in (lines or info) if t[2] < 0.25 * t[1]] or lines or info
    m["MBP"] = pick(lambda t: t[2] / max(t[1], 1e-6), flat)
    m["A"] = pick(lambda t: -t[3], filled)
    m["O"] = pick(lambda t: -(t[2] / max(t[1], 1e-6)) * t[3] ** 0.3, filled)
    m["E"] = pick(lambda t: -(t[1] / max(t[2], 1e-6)) * t[3] ** 0.5, filled)
    m["U"] = pick(lambda t: abs(t[2] / max(t[1], 1e-6) - 1.0) + 40 * t[3], filled)
    m["FV"] = pick(lambda t: t[3] + 0.02 * abs(t[1] / max(t[2], 1e-6) - 2.0), filled)
    mid = sorted(filled, key=lambda t: t[3])[len(filled) // 2]
    m["L"] = mid[0]
    return m


def set_viseme(ob, name, frame=None, frames=1):
    """lip sync on a face whose mouth is a pack: switch to the mouth mapped to that sound"""
    vm = ob.get("pack_mouth_visemes")
    if not vm:
        return False
    vm = dict(vm)
    if name in vm:
        switch(ob, "mouth", int(vm[name]), frame, frames, {"style": "smooth"})
    return True


# ================================================================ your own drawing -> a new item in a pack
def _srgb(c):
    return tuple((12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055) for x in c[:3])


def _raster_gp(face, src, feature, px=420):
    """draw a Grease Pencil object's strokes (as placed over the face) into an image in the pack's uv window
    -> (rgb, uv_of_pixel function)"""
    size = face.get("tooner_face_size", 0.3)
    (pu, pv), cell = PLACE[feature]
    k = cell * size
    inv = face.matrix_world.inverted()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = src.evaluated_get(dg)
    strokes = []
    for L in ev.data.layers:
        if L.hide:
            continue
        fr = L.current_frame() if hasattr(L, "current_frame") else (L.frames[0] if len(L.frames) else None)
        if fr is None:
            continue
        for st in fr.drawing.strokes:
            pts = [inv @ (src.matrix_world @ p.position) for p in st.points]
            uv = [((q.x - pu * size) / k, (q.z - pv * size) / k) for q in pts]
            m = ev.data.materials[st.material_index] if st.material_index < len(ev.data.materials) else None
            g = m.grease_pencil if m else None
            rad = (sum(p.radius for p in st.points) / max(1, len(st.points))) / k
            strokes.append((uv, st.cyclic, rad, g))
    allp = [q for uv, *_ in strokes for q in uv]
    if not allp:
        raise ValueError("the drawing is empty")
    span = 1.2
    W = px
    img = np.ones((W, W, 3), np.float32)
    to_px = lambda q: ((q[0] / span + 0.5) * W, (0.5 - q[1] / span) * W)
    for uv, closed, rad, g in strokes:
        P = np.array([to_px(q) for q in uv])
        if g is not None and g.show_fill and len(P) > 2 and (closed or True) and g.fill_color[3] > 0.05:
            cov = np.zeros((W, W), np.float32); _fill_poly(cov, [P])
            img = img * (1 - cov[..., None]) + np.array(_srgb(g.fill_color), np.float32) * cov[..., None]
        if g is None or (g.show_stroke and g.color[3] > 0.05):
            cov = np.zeros((W, W), np.float32)
            _stroke_poly(cov, P, max(1.5, rad / span * W), closed)
            col = _srgb(g.color) if g else (0.05, 0.05, 0.05)
            img = img * (1 - cov[..., None]) + np.array(col, np.float32) * cov[..., None]
    return img, (lambda P: np.c_[(P[:, 0] / W - 0.5) * span, (0.5 - P[:, 1] / W) * span])


def _raster_file(path, px=420):
    rgb = load_image(path)
    h, w = rgb.shape[:2]
    s = max(h, w)
    pad = np.ones((s, s, 3), np.float32)
    pad[(s - h) // 2:(s - h) // 2 + h, (s - w) // 2:(s - w) // 2 + w] = rgb
    return pad, (lambda P: np.c_[(P[:, 0] / s - 0.5), (0.5 - P[:, 1] / s)])


def add_drawing(face, feature, source, select=True):
    """add a drawing to the face's pack for `feature` (eyes, mouth, brows, nose, ears, hair) as a new item at the end
    of its slider. `source` is a Grease Pencil object drawn over the face, or an SVG / image file (one drawing, the
    same scale as a sheet cell). The pack is saved (to your library) and put back on the face; eyes get blink and
    look like every other drawing. -> the new item's index"""
    name = face.get("pack_" + feature)
    if not name:
        raise ValueError("this face has no %s pack: pick one first" % feature)
    pack = load_pack(name, feature)
    if isinstance(source, str):
        rgb, uv_of = _raster_file(source)
    else:
        rgb, uv_of = _raster_gp(face, source, feature)
    comps = trace_cell(rgb, _colour_classes(rgb))
    if not comps:
        raise ValueError("nothing found in the drawing")
    groups = {}
    for c in comps:
        uv = uv_of(c["pts"]); c["uv"] = uv; c["cu"] = uv[:, 0].mean(); c["cv"] = uv[:, 1].mean()
        groups.setdefault((c["pool"], _side(c["cu"], feature)), []).append(c)
    for g in groups.values():
        g.sort(key=lambda c: -c["area"])
    slots = [tuple(s) for s in pack["slots"]]
    # more parts of a kind than the pack has slots for: new slots for every drawing (collapsed in the old ones)
    for key, g in groups.items():
        have = sum(1 for s in slots if (s[0], s[1]) == key)
        for r in range(have, len(g)):
            slots.append((key[0], key[1], r))
            for sh in pack["shapes"]:
                pts = [np.array(p) for p in sh["slots"]]
                live = [p for p in pts if np.ptp(p, axis=0).max() > 1e-4] or pts
                anchor = live[0].mean(0)
                sh["slots"].append(np.round(np.tile(anchor, (M_PTS, 1)), 5).tolist())
                sh["colors"].append([0.0, 0.0, 0.0, 0.0])
    new = {"slots": [], "colors": [], "cell": -1, "box": [0, 0, 1, 1], "user": True}
    for pool, side, r in slots:
        g = groups.get((pool, side), [])
        if r < len(g):
            c = g[r]
            new["slots"].append(np.round(resample(c["uv"] * [1, -1]) * [1, -1], 5).tolist())
            new["colors"].append([round(v, 4) for v in (list(c["colour"]) + [1.0])])
        else:
            same = [c for (pl, sd), gg in groups.items() if sd == side for c in gg] or comps
            a = (same[0]["cu"], same[0]["cv"])
            new["slots"].append(np.round(np.tile(np.array(a), (M_PTS, 1)), 5).tolist())
            new["colors"].append([0.0, 0.0, 0.0, 0.0])
    pack["slots"] = [list(s) for s in slots]
    pack["shapes"].append(new)
    idx = len(pack["shapes"]) - 1
    # save to your library (a built-in pack is copied there with the new drawing; the original stays as it was)
    d = os.path.join(_lib(), pack["name"])
    os.makedirs(d, exist_ok=True)
    src_dir = os.path.dirname(list_packs().get(pack["name"], {}).get(feature, ""))
    tdst = os.path.join(d, "thumbs_" + feature)
    if src_dir and os.path.isdir(os.path.join(src_dir, "thumbs_" + feature)) and os.path.abspath(src_dir) != os.path.abspath(d):
        import shutil
        shutil.copytree(os.path.join(src_dir, "thumbs_" + feature), tdst, dirs_exist_ok=True)
    json.dump(pack, open(os.path.join(d, feature + ".json"), "w", encoding="utf-8"), separators=(",", ":"))
    os.makedirs(tdst, exist_ok=True)
    _save_png(rgb, os.path.join(tdst, "%02d.png" % idx), 96)
    _PACKS[1] = None
    keep = {k: face[k] for k in ("%s_x" % feature, "%s_y" % feature, "%s_scale" % feature, "%s_rot" % feature) if k in face}
    apply_pack(face, pack["name"], feature, pack=pack)
    for k_, v_ in keep.items():
        face[k_] = v_
    if select:
        switch(face, feature, idx)
    return idx


LIPSYNC_ORDER = ["rest", "A", "E", "O", "U", "MBP", "FV", "L", "WQ", "TH"]


def write_psd(path, w, h, layers, composite):
    """a minimal layered Photoshop file. layers: [(name, rgba uint8 H x W x 4)] bottom first; composite: H x W x 3"""
    import struct
    out = bytearray()
    out += b"8BPS" + struct.pack(">H6xHIIHH", 1, 3, h, w, 8, 3)
    out += struct.pack(">I", 0)              # colour mode data
    out += struct.pack(">I", 0)              # image resources
    recs, chans = bytearray(), bytearray()
    for name, px in layers:
        ys, xs = np.nonzero(px[..., 3] > 0)
        if len(xs):
            t, l, b, r = int(ys.min()), int(xs.min()), int(ys.max()) + 1, int(xs.max()) + 1
        else:
            t, l, b, r = 0, 0, 1, 1
        sub = px[t:b, l:r]
        data = []
        for ci, idx in ((-1, 3), (0, 0), (1, 1), (2, 2)):
            raw = struct.pack(">H", 0) + sub[..., idx].astype(np.uint8).tobytes()
            data.append((ci, raw))
        recs += struct.pack(">iiiiH", t, l, b, r, 4)
        for ci, raw in data:
            recs += struct.pack(">hI", ci, len(raw))
        nm = name.encode("latin-1", "replace")[:255]
        pn = bytes([len(nm)]) + nm
        pn += b"\0" * ((4 - len(pn) % 4) % 4)
        extra = struct.pack(">I", 0) + struct.pack(">I", 0) + pn
        recs += b"8BIM" + b"norm" + struct.pack(">BBBB", 255, 0, 8, 0) + struct.pack(">I", len(extra)) + extra
        for ci, raw in data:
            chans += raw
    linfo = struct.pack(">h", len(layers)) + recs + chans
    if len(linfo) % 2:
        linfo += b"\0"
    lmi = struct.pack(">I", len(linfo)) + linfo + struct.pack(">I", 0)
    out += struct.pack(">I", len(lmi)) + lmi
    out += struct.pack(">H", 0)
    for c in range(3):
        out += composite[..., c].astype(np.uint8).tobytes()
    with open(path, "wb") as f:
        f.write(out)


def write_lipsync_template(path, cell=256, cols=5, names=None):
    """an empty lip-sync sheet: a grid of equal cells with guide lines, one named layer per sound — draw each mouth on
    its layer inside its cell (centred, leaving a margin), save, load it as Lips."""
    names = names or LIPSYNC_ORDER
    rows = (len(names) + cols - 1) // cols
    W, H = cols * cell, rows * cell
    comp = np.full((H, W, 3), 255, np.uint8)
    guide = np.zeros((H, W, 4), np.uint8)
    for i in range(cols + 1):
        x = min(W - 1, i * cell); guide[:, max(0, x - 1):x + 1] = (200, 200, 200, 255)
    for j in range(rows + 1):
        y = min(H - 1, j * cell); guide[max(0, y - 1):y + 1, :] = (200, 200, 200, 255)
    comp[guide[..., 3] > 0] = guide[guide[..., 3] > 0][:, :3]
    layers = [("grid (keep)", guide)]
    for k, n in enumerate(names):
        px = np.zeros((H, W, 4), np.uint8)
        layers.append((n, px))
    write_psd(path, W, H, layers, comp)
    return path



def _turn_refresh(ob):
    if ob is not None and ob.get("tooner_turn"):
        from .turn import setup
        setup(ob)


def _depth_refresh(ob):
    """new pack layers join their feature's depth / line group"""
    if ob.get("tooner_face") and ob.parent is not None and ob.parent.type == "ARMATURE":
        from . import gpchar
        gpchar.face_features(ob.parent, ob)


def apply_pack(ob, name, feature="eyes", pack=None, hide_nose=True):
    r = _apply_pack(ob, name, feature, pack, hide_nose)
    _turn_refresh(ob)
    _depth_refresh(ob)
    return r


def remove_pack(ob, feature, show_default=True):
    r = _remove_pack(ob, feature, show_default)
    _turn_refresh(ob)
    _depth_refresh(ob)
    return r

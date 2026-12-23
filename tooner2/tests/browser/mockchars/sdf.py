# SDF bodies (owner 2026-12-23: "create the SDF vector method to make the character look real and not stupid dummies").
# A part = a 3D signed distance field on a voxel grid, made from a TRACED 2D outline (the front view of the reference): the outline is
# inflated (each point gets the thickness of the largest round section through it: medial-axis disks -> a height field), voxelised,
# turned into a signed distance (exact Euclidean distance transform), softened (a small blur), and neighbouring parts are melted
# together with a smooth minimum near their joint (shoulder, hips, wrist, ankle). Each view is rendered by sphere tracing the fields
# (orthographic, any angle) into the same per-pixel layer / depth maps the ellipsoid parts give (gen.render_part), so the app export
# (gen.export_app: same points per region in every view, vector paths) works unchanged. Front view = the traced outline.
import math
import numpy as np
from scipy import ndimage as nd
from skimage.morphology import medial_axis
import gen

class Field:
    """One closed volume: sdf[ix, iy, iz] in model units on a grid starting at o (model units), cell g; layer(pts Nx3, tt) -> ids."""
    def __init__(self, sdf, o, g, layer):
        self.sdf, self.o, self.g, self.layer = sdf.astype(np.float32), np.array(o, float), float(g), layer
        n = np.array(sdf.shape); self.hi = self.o + (n - 1) * self.g
    def at(self, P):                                  # trilinear distance at model points (outside the grid: distance to it + edge value)
        q = (P - self.o) / self.g; n = np.array(self.sdf.shape) - 1
        qc = np.clip(q, 0, n); out = np.linalg.norm((q - qc) * self.g, axis=1)
        v = nd.map_coordinates(self.sdf, qc.T, order=1, mode="nearest")
        return v + out

class SDFPart(list):
    """A part made of fields (drawn together with one depth buffer, like the ellipsoids of a part)."""
    pass

def height_field(mask, g, dz=1.0):
    """Inflate a 2D mask (on the grid's xy cells) -> half thickness per cell: max over medial disks of sqrt(r^2 - d^2), times dz."""
    skel, dist = medial_axis(mask, return_distance=True)
    h = np.zeros(mask.shape, np.float32); ys, xs = np.nonzero(skel); rs = dist[ys, xs]
    for y, x, r in zip(ys, xs, rs):
        if r < 0.75: continue
        R = int(math.ceil(r)); y0, y1, x0, x1 = max(0, y - R), min(mask.shape[0], y + R + 1), max(0, x - R), min(mask.shape[1], x + R + 1)
        yy, xx = np.mgrid[y0:y1, x0:x1]; d2 = (yy - y) ** 2 + (xx - x) ** 2
        v = np.sqrt(np.maximum(0, r * r - d2)).astype(np.float32)
        h[y0:y1, x0:x1] = np.maximum(h[y0:y1, x0:x1], v)
    h = np.where(mask, np.maximum(h, 0.5), 0)            # every cell of the outline is solid (thin bits too)
    return h * g * dz

def field_from_mask(mask_fn, box, g, layer, dz=1.0, z0=0.0, soften=1.2):
    """mask_fn(X, Y) -> bool (model coords, X/Y 2D arrays); box = (x0, x1, y0, y1, z0, z1); z0 = middle plane (number or f(X, Y))."""
    x0, x1, y0, y1, za, zb = box
    xs = np.arange(x0, x1 + g, g); ys = np.arange(y0, y1 + g, g); zs = np.arange(za, zb + g, g)
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    m = mask_fn(X, Y)
    h = height_field(m, g, dz)
    zc = z0(X, Y) if callable(z0) else np.full(X.shape, float(z0))
    Z = zs[None, None, :]
    occ = np.abs(Z - zc[:, :, None]) <= h[:, :, None]
    occ &= m[:, :, None]
    inside = nd.distance_transform_edt(occ); outside = nd.distance_transform_edt(~occ)
    sdf = (outside - inside + np.where(occ, 0.5, -0.5)) * g
    if soften: sdf = nd.gaussian_filter(sdf, soften)
    return Field(sdf, (x0, y0, za), g, layer)

def blend(A, B, k, at, reach, own):
    """Melt field B into field A near the joint `at` (smooth minimum, radius k), only inside A's own territory own(X, Y)."""
    n = np.array(A.sdf.shape); idx = np.stack(np.meshgrid(*[np.arange(s) for s in n], indexing="ij"), -1).reshape(-1, 3)
    P = A.o + idx * A.g; d = np.linalg.norm(P - np.array(at, float), axis=1)
    w = np.clip(1 - d / reach, 0, 1); w = w * w * (3 - 2 * w)
    near = w > 0
    if not near.any(): return
    a = A.sdf.reshape(-1).copy(); b = B.at(P[near]); kk = np.maximum(k * w[near], 1e-4); aa = a[near]
    hcoef = np.clip(0.5 + 0.5 * (b - aa) / kk, 0, 1); sm = b * (1 - hcoef) + aa * hcoef - kk * hcoef * (1 - hcoef)
    ok = own(P[near][:, 0], P[near][:, 1]); aa = np.where(ok, np.minimum(aa, sm), aa)
    a[near] = aa; A.sdf = a.reshape(A.sdf.shape)

def render_fields(ch, part, th, name=""):
    """Sphere-trace every field of a part from view angle th -> (lid, depth) like gen.render_part (depth = view z, bigger = nearer)."""
    V, sh = gen.part_view(ch, name, th); S, X0, Y1, W, H = gen.S, gen.X0, gen.Y1, gen.W, gen.H
    depth = np.full((H, W), -1e9); lid = np.full((H, W), -1, np.int32)
    for F in part:
        c = np.array([[[F.o[0], F.hi[0]][i & 1], [F.o[1], F.hi[1]][(i >> 1) & 1], [F.o[2], F.hi[2]][(i >> 2) & 1]] for i in range(8)])
        q = c @ V.T + sh
        j0, j1 = max(0, int((q[:, 0].min() - X0) * S)), min(W, int((q[:, 0].max() - X0) * S) + 2)
        i0, i1 = max(0, int((Y1 - q[:, 1].max()) * S)), min(H, int((Y1 - q[:, 1].min()) * S) + 2)
        if j1 <= j0 or i1 <= i0: continue
        Xs = X0 + (np.arange(j0, j1) + 0.5) / S; Ys = Y1 - (np.arange(i0, i1) + 0.5) / S
        Xg, Yg = np.meshgrid(Xs, Ys); xv, yv = Xg.ravel(), Yg.ravel()
        zt = np.full(len(xv), q[:, 2].max() + F.g); zmin = q[:, 2].min() - F.g
        live = np.ones(len(xv), bool); hit = np.zeros(len(xv), bool)
        for _ in range(160):
            ii = np.nonzero(live)[0]
            if not len(ii): break
            Pv = np.stack([xv[ii], yv[ii], zt[ii]], 1); Pm = (Pv - sh) @ V           # view -> model (V is a rotation)
            dd = F.at(Pm)
            done = dd < 0.01; hit[ii[done]] = True; live[ii[done]] = False
            step = np.maximum(0.85 * dd, 0.02); zt[ii[~done]] -= step[~done]
            gone = zt < zmin; live &= ~gone
        ii = np.nonzero(hit)[0]
        if not len(ii): continue
        Pv = np.stack([xv[ii], yv[ii], zt[ii]], 1); Pm = (Pv - sh) @ V
        ids = F.layer(Pm, 0.0); ok = ids >= 0
        r, cidx = np.divmod(ii[ok], j1 - j0); r += i0; cidx += j0; z = zt[ii[ok]]
        win = z > depth[r, cidx]; r, cidx, z = r[win], cidx[win], z[win]
        depth[r, cidx] = z; lid[r, cidx] = ids[ok][win]
    return lid, depth

_orig_render_part = gen.render_part
def render_part(ch, prims, th, name=""):
    if isinstance(prims, SDFPart): return render_fields(ch, prims, th, name)
    return _orig_render_part(ch, prims, th, name)
gen.render_part = render_part                         # gen.export_app / gen.render_view now draw SDF parts too

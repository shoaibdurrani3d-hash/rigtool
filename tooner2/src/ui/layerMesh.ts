// Bone Editor › Subdivision › Show Wireframe (owner 2026-12-10, Cartoon Animator "Smoothing with Subdivisions": "the density needs to show
// the mesh the shape of the object or png image like cartoon animator has"). Each layer's mesh hugs its picture / drawing: the layer is
// drawn small into a mask (picture pixels, vector fills and lines), Expand pushes the edge out, the edge is traced (Alignment = how
// closely it follows the outline - more points on the edge), and the triangle grid (Density) is cut to that edge (Area: Mask) or covers
// the layer's whole box (Area: Full Image). Everything is bent by the bones now, so the mesh moves as the art does.
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import type { Modifier } from "../core/mods";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { ffdParts, targetBox } from "../core/deform";
import { isBoneChar, restrictSkin, skinBindFor, skinPoint, wfOf, type FBone } from "../core/freeBones";
import { layersOf } from "../core/boneChar";
import { geomToPaths, toD } from "../core/paths";

type P = [number, number];
const R = 128, PAD = 12;      // mask pixels across the layer's longer side; room round it for Expand
const repaint = () => (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
const imgs = new Map<string, HTMLImageElement>();
const imgOf = (data: string): HTMLImageElement | null => {
  let i = imgs.get(data); if (!i) { i = new Image(); i.onload = () => { masks.clear(); repaint(); }; i.src = data; imgs.set(data, i); }
  return i.complete && i.naturalWidth ? i : null;
};
const leafs = (sc: Scene, id: Id): ShapeNode[] => { const out: ShapeNode[] = []; const eat = (n: SceneNode | undefined) => { if (!n || n.visible === false) return; if (n.kind === "group") n.children.forEach((c) => eat(sc.nodes[c])); else if (n.kind === "shape") out.push(n); }; eat(sc.nodes[id]); return out; };

// ---------------- the mask: the layer drawn small (its own coordinates) ----------------
interface LMask { w: number; h: number; m: Uint8Array; x0: number; y0: number; cell: number; sig: unknown[] }
const masks = new Map<Id, LMask>();
function maskOf(sc: Scene, layer: Id): LMask | null {
  const L = sc.nodes[layer]; if (!L) return null; const ls = leafs(sc, layer), sig: unknown[] = [L, ...ls], old = masks.get(layer);
  if (old && old.sig.length === sig.length && old.sig.every((v, i) => v === sig[i])) return old;
  const B = targetBox(sc, layer), bw = B.x1 - B.x0, bh = B.y1 - B.y0; if (!(bw > 0 && bh > 0)) return null;
  const cell = Math.max(bw, bh) / R, w = Math.ceil(bw / cell) + 2 * PAD, h = Math.ceil(bh / cell) + 2 * PAD;
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const x = cv.getContext("2d", { willReadFrequently: true })!;
  const Li = affInv(worldAff(sc, L, false)); let waiting = false;
  for (const q of ls) {
    const M = affMul(Li, worldAff(sc, q, false)); x.setTransform(1 / cell, 0, 0, 1 / cell, PAD - B.x0 / cell, PAD - B.y0 / cell); x.transform(M[0], M[1], M[2], M[3], M[4], M[5]);
    const path = new Path2D(toD(geomToPaths(q.geom))), f = q.fill, tex = f?.type === "texture" ? sc.textures?.[f.tex] : undefined;
    if (f && f.type === "texture" && tex?.kind === "image") { const im = imgOf(tex.data); if (!im) { waiting = true; continue; } x.save(); x.clip(path); x.drawImage(im, f.ox, f.oy, f.scale, (f.scale * tex.h) / Math.max(1, tex.w)); x.restore(); }
    else if (f) { x.fillStyle = "#000"; x.fill(path, (q.geom as { evenodd?: boolean }).evenodd ? "evenodd" : "nonzero"); }
    if (q.stroke && q.stroke.width > 0) { x.lineWidth = q.stroke.width; x.lineJoin = "round"; x.lineCap = "round"; x.strokeStyle = "#000"; x.stroke(path); }
  }
  const px = x.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = px[i * 4 + 3] > 24 ? 1 : 0;
  const out: LMask = { w, h, m, x0: B.x0 - PAD * cell, y0: B.y0 - PAD * cell, cell, sig: waiting ? [] : sig };      // a picture still loading: worked out again later
  masks.set(layer, out); return out;
}
// Expand: the mask grown by r pixels (an octagon: straight and diagonal steps in turn)
function grow(M: LMask, r: number): Uint8Array {
  let a = M.m; const { w, h } = M;
  for (let k = 0; k < r; k++) { const b = new Uint8Array(a), diag = k % 2 === 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (a[y * w + x]) continue; const at = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h && a[j * w + i];
      if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) || (diag && (at(x - 1, y - 1) || at(x + 1, y - 1) || at(x - 1, y + 1) || at(x + 1, y + 1)))) b[y * w + x] = 1; }
    a = b; }
  return a;
}
// the edge: closed loops round the mask's pixels (crack following), simplified (Alignment)
function loops(m: Uint8Array, w: number, h: number): P[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1, next = new Map<number, number[]>(), K = (x: number, y: number) => y * (w + 1) + x;
  const add = (ax: number, ay: number, bx: number, by: number) => { const k = K(ax, ay); const l = next.get(k); if (l) l.push(K(bx, by)); else next.set(k, [K(bx, by)]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!at(x, y)) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y); if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1); if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1); if (!at(x - 1, y)) add(x, y + 1, x, y); }
  const out: P[][] = [];
  for (const [k0, l0] of next) { while (l0.length) { const loop: P[] = []; let k = k0, guard = 0;
      do { const l = next.get(k)!; const n = l.pop()!; loop.push([k % (w + 1), Math.floor(k / (w + 1))]); k = n; } while (k !== k0 && next.get(k)?.length && guard++ < 100000);
      if (loop.length > 3) out.push(loop); } }
  return out;
}
function rdp(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts; const [a, b] = [pts[0], pts[pts.length - 1]]; let best = -1, bd = tol;
  for (let i = 1; i < pts.length - 1; i++) { const vx = b[0] - a[0], vy = b[1] - a[1], L = Math.hypot(vx, vy) || 1e-9, d = Math.abs((pts[i][0] - a[0]) * vy - (pts[i][1] - a[1]) * vx) / L; if (d > bd) { bd = d; best = i; } }
  return best < 0 ? [a, b] : [...rdp(pts.slice(0, best + 1), tol).slice(0, -1), ...rdp(pts.slice(best), tol)];
}
const edgeCache = new Map<string, { M: LMask; out: P[][] }>();
// the layer's edge in its own coordinates: Expand (0..10) and Alignment (0..10)
export function layerEdge(sc: Scene, layer: Id, expand: number, align: number): P[][] {
  const M = maskOf(sc, layer); if (!M) return []; const key = layer + "|" + expand + "|" + align, hit = edgeCache.get(key); if (hit && hit.M === M) return hit.out;
  const g = grow(M, Math.round(expand)), tol = 2.6 - align * 0.22, seg = (12 - align) * 1.6;
  const out = loops(g, M.w, M.h).map((l) => {
    const half = Math.floor(l.length / 2), s = [...rdp(l.slice(0, half + 1), tol).slice(0, -1), ...rdp([...l.slice(half), l[0]], tol).slice(0, -1)];
    const d: P[] = []; s.forEach((p, i) => { const q = s[(i + 1) % s.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / seg)); for (let k = 0; k < n; k++) d.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });      // more points on the edge = closer alignment
    return d.map(([x, y]) => [M.x0 + x * M.cell, M.y0 + y * M.cell] as P);
  }).filter((l) => l.length > 2);
  if (edgeCache.size > 60) edgeCache.clear(); edgeCache.set(key, { M, out }); return out;
}

// ---------------- drawing: every layer's mesh, bent by the bones now ----------------
export function drawLayerWire(x: CanvasRenderingContext2D, px: number, sc: Scene, m: Modifier, frame: number, cur: Id | null, onlyCur = false) {
  const target = m.targets[0]; if (!sc.nodes[target]) return; const P0 = ffdParts(sc, target, frame), Wt = worldAff(sc, sc.nodes[target]), Wt0 = worldAff(sc, sc.nodes[target], false), char = isBoneChar(sc.nodes[target]);
  for (const layer of layersOf(sc, target)) {
    if (onlyCur && cur && layer !== cur && char) continue;
    const ws = wfOf(m.p, char ? layer : null), B = targetBox(sc, layer); if (!(B.x1 > B.x0 && B.y1 > B.y0)) continue;
    const Lt: Aff = layer === target ? [1, 0, 0, 1, 0, 0] : affMul(affInv(Wt0), worldAff(sc, sc.nodes[layer], false)), fb = P0?.fb ? (char ? restrictSkin(P0.fb, skinBindFor(sc, target, layer, sc.nodes[layer].extra, P0.fb)) : P0.fb) : null;
    const pt = (lx: number, ly: number): P => { const t = affApply(Lt, lx, ly), r = fb ? skinPoint(fb, t[0], t[1]) : t; return affApply(Wt, r[0], r[1]) as P; };
    const edge = ws.a === "full" ? [[[B.x0, B.y0], [B.x1, B.y0], [B.x1, B.y1], [B.x0, B.y1]] as P[]] : layerEdge(sc, layer, ws.e, ws.g); if (!edge.length) continue;
    let ex0 = Infinity, ey0 = Infinity, ex1 = -Infinity, ey1 = -Infinity; for (const l of edge) for (const [a, b] of l) { ex0 = Math.min(ex0, a); ey0 = Math.min(ey0, b); ex1 = Math.max(ex1, a); ey1 = Math.max(ey1, b); }
    const n = ws.d >= 3 ? 24 : ws.d === 2 ? 16 : 10, step = Math.max(B.x1 - B.x0, B.y1 - B.y0) / n, gx0 = B.x0 + Math.floor((ex0 - B.x0) / step) * step, gy0 = B.y0 + Math.floor((ey0 - B.y0) / step) * step;
    const nx = Math.max(1, Math.ceil((ex1 - gx0) / step)), ny = Math.max(1, Math.ceil((ey1 - gy0) / step)), on = !char || layer === cur || !cur;
    const G: P[] = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) G.push(pt(gx0 + i * step, gy0 + j * step)); const g = (i: number, j: number) => G[j * (nx + 1) + i];
    const clip = new Path2D(); for (const l of edge) { l.forEach(([a, b], i) => { const q = pt(a, b); if (i) clip.lineTo(q[0], q[1]); else clip.moveTo(q[0], q[1]); }); clip.closePath(); }
    x.save(); x.clip(clip, "evenodd"); x.strokeStyle = on ? "rgba(120,200,255,0.6)" : "rgba(120,200,255,0.28)"; x.lineWidth = px; x.beginPath();
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const c = g(i, j); if (i < nx) { const r = g(i + 1, j); x.moveTo(c[0], c[1]); x.lineTo(r[0], r[1]); } if (j < ny) { const d = g(i, j + 1); x.moveTo(c[0], c[1]); x.lineTo(d[0], d[1]); } if (i < nx && j < ny) { const e = g(i + 1, j + 1); x.moveTo(c[0], c[1]); x.lineTo(e[0], e[1]); } }
    x.stroke(); x.restore();
    x.save(); x.strokeStyle = on ? "rgba(140,215,255,0.95)" : "rgba(140,215,255,0.45)"; x.lineWidth = 1.4 * px; x.stroke(clip);      // the edge, and its points (Alignment)
    if (on && ws.a !== "full") { x.fillStyle = "rgba(200,235,255,0.9)"; for (const l of edge) for (const [a, b] of l) { const q = pt(a, b); x.fillRect(q[0] - px, q[1] - px, 2 * px, 2 * px); } }
    x.restore();
  }
}
// for a test / the guide: how many edge points a layer's mesh has with these settings
export const edgePoints = (sc: Scene, layer: Id, expand: number, align: number) => layerEdge(sc, layer, expand, align).reduce((a, l) => a + l.length, 0);

// ---------------- P3 Auto Active Bone (CTA Layer Manager ▾ menu, on by default) ----------------
// a bone that is not on its layer's image map (no point along it lands on the picture / drawing) is made inactive (◉ off): it no longer
// bends the art; a bone on the art is active again. A picture still loading leaves the bone as it was.
export function autoActive(sc: Scene, target: Id, bones: FBone[]): FBone[] {
  const T = sc.nodes[target]; if (!T || !bones.length) return bones; const char = isBoneChar(T), Wt0 = worldAff(sc, T, false), back = new Map<Id, Aff>();
  const onArt = (b: FBone): boolean | null => {
    const layer = char ? b.l : target; if (!layer || !sc.nodes[layer] || sc.nodes[layer].visible === false) return null;      // a hidden layer: left as it is
    const M = maskOf(sc, layer); if (!M || !M.sig.length) return null;
    let Li = back.get(layer); if (!Li) { Li = layer === target ? [1, 0, 0, 1, 0, 0] : affInv(affMul(affInv(Wt0), worldAff(sc, sc.nodes[layer], false))); back.set(layer, Li); }      // target space -> the layer's own
    for (let k = 0; k <= 10; k++) { const u = k / 10, q = affApply(Li, b.h[0] + (b.t[0] - b.h[0]) * u, b.h[1] + (b.t[1] - b.h[1]) * u), i = Math.floor((q[0] - M.x0) / M.cell), j = Math.floor((q[1] - M.y0) / M.cell);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < M.w && y < M.h && M.m[y * M.w + x]) return true; } }      // a pixel of slack
    return false;
  };
  let changed = false; const out = bones.map((b) => { const on = onArt(b); if (on === null || !on === !!b.ia) return b; changed = true; const n = { ...b }; if (on) delete n.ia; else n.ia = true; return n; });
  return changed ? out : bones;
}

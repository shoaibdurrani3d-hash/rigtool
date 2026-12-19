// The layer's outline traced from its pixels (moved here from ui/layerMesh.ts so the renderer can use it): the layer drawn small into a mask
// (picture pixels, vector fills and lines), grown / shrunk (Expand), traced into closed loops, points spaced along them. And the
// Subdivision mesh of a layer (owner 2026-12-20, CTA's Density / Expand / Alignment, from the owner's CrazyTalk Animator 3 video): the
// mesh's border = the outline pushed out by Expand; Alignment adds rows of points that follow the art's own outline inside that band (at
// most the art's edge and rows between it and the border; one row just inside the art too) - the art's edge lies on mesh lines, so it
// bends cleanly; Density = the inner triangles' size. Registered as the free bones' mesh hook (core/freeBones setMeshHook).
import type { Id, Scene, SceneNode, ShapeNode } from "../core/types";
import { affApply, affInv, affMul, worldAff, type Aff } from "../core/geom";
import { targetBox } from "../core/deform";
import { geomToPaths, toD } from "../core/paths";
import { isBoneChar, setMeshHook, type WfSet } from "../core/freeBones";
import { buildSubMesh, subSize, type SubMesh } from "../core/subdiv";

type P = [number, number];
const R = 256, PAD = 24;      // mask pixels across the layer's longer side; room round it for Expand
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
export function maskOf(sc: Scene, layer: Id): LMask | null {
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
export function grow(M: LMask, r: number): Uint8Array {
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


// erode = grow the outside
function shrink(M: LMask, r: number): Uint8Array { const inv = { ...M, m: M.m.map((v) => (v ? 0 : 1)) as Uint8Array }; return grow(inv, r).map((v) => (v ? 0 : 1)) as Uint8Array; }
// one ring round the layer: the mask grown by off pixels (shrunk when off < 0), points every seg pixels; in the layer's own coordinates
const ringCache = new Map<string, { M: LMask; out: P[][] }>();
export function layerRing(sc: Scene, layer: Id, off: number, seg: number): P[][] {
  const M = maskOf(sc, layer); if (!M) return []; const key = layer + "|" + off + "|" + seg.toFixed(2), hit = ringCache.get(key); if (hit && hit.M === M) return hit.out;
  const g = off >= 0 ? grow(M, off) : shrink(M, -off), tol = Math.min(1.2, seg * 0.25);
  const out = loops(g, M.w, M.h).map((l) => {
    const half = Math.floor(l.length / 2), s = [...rdp(l.slice(0, half + 1), tol).slice(0, -1), ...rdp([...l.slice(half), l[0]], tol).slice(0, -1)];
    let per = 0; for (let i = 0; i < s.length; i++) { const q = s[(i + 1) % s.length]; per += Math.hypot(q[0] - s[i][0], q[1] - s[i][1]); }
    const n = Math.max(3, Math.round(per / Math.max(0.8, seg))), step = per / n, d: P[] = []; let acc = 0, i = 0, t = 0;
    for (let k = 0; k < n; k++) { const want = k * step; while (i < s.length) { const a = s[i], b = s[(i + 1) % s.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (acc + L >= want || i === s.length - 1) { t = L ? (want - acc) / L : 0; d.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); break; } acc += L; i++; } }
    return d.map(([x, y]) => [M.x0 + x * M.cell, M.y0 + y * M.cell] as P);
  }).filter((l) => l.length > 2);
  if (ringCache.size > 120) ringCache.clear(); ringCache.set(key, { M, out }); return out;
}
// the layer's Subdivision mesh in its target's space (the space the bones' skin works in)
const meshCache = new Map<string, { M: LMask | null; L: Aff; mesh: SubMesh | null }>();
export function layerSubMesh(sc: Scene, target: Id, layer: Id, ws: WfSet): SubMesh | null {
  const T = sc.nodes[target], N = sc.nodes[layer]; if (!T || !N) return null;
  const B = targetBox(sc, layer), span = Math.max(B.x1 - B.x0, B.y1 - B.y0); if (!(span > 0)) return null;
  const Lt: Aff = layer === target ? [1, 0, 0, 1, 0, 0] : affMul(affInv(worldAff(sc, T, false)), worldAff(sc, N, false));
  const M = ws.a === "full" ? null : maskOf(sc, layer); if (ws.a !== "full" && (!M || !M.sig.length)) return null;      // a picture still loading: none yet
  const key = [target, layer, ws.a, ws.d, ws.e, ws.g].join("|"), hit = meshCache.get(key); if (hit && hit.M === M && hit.L.every((v, i) => Math.abs(v - Lt[i]) < 1e-9)) return hit.mesh;
  const h = subSize(span, ws.d), tr = (ls: P[][]) => ls.map((l) => l.map(([x, y]) => affApply(Lt, x, y) as P));
  let outer: P[][], rings: P[][] = [];
  if (ws.a === "full" || !M) { const n = Math.max(2, Math.round((B.x1 - B.x0) / h)), m = Math.max(2, Math.round((B.y1 - B.y0) / h)), box: P[] = [];
    for (let i = 0; i < n; i++) box.push([B.x0 + ((B.x1 - B.x0) * i) / n, B.y0]); for (let j = 0; j < m; j++) box.push([B.x1, B.y0 + ((B.y1 - B.y0) * j) / m]);
    for (let i = n; i > 0; i--) box.push([B.x0 + ((B.x1 - B.x0) * i) / n, B.y1]); for (let j = m; j > 0; j--) box.push([B.x0, B.y0 + ((B.y1 - B.y0) * j) / m]); outer = tr([box]); }
  else {
    const e = Math.round(ws.e), a = ws.g, hp = h / M.cell, seg = Math.max(1.2, hp * (1.15 - a * 0.07));      // Alignment: closer points on the border and the rows
    outer = tr(layerRing(sc, layer, e, seg));
    const rowsN = a < 2 ? 0 : a < 5 ? 1 : a < 8 ? 2 : 3, offs = new Set<number>();
    for (let r = 0; r < rowsN; r++) { const o = Math.round((e * r) / Math.max(1, rowsN)); if (o < e) offs.add(o); }      // the art's edge, then rows out toward the border
    if (rowsN >= 2) offs.add(-Math.max(1, Math.round(Math.min(hp * 0.5, 4))));      // and one just inside the art
    for (const o of offs) rings.push(...tr(layerRing(sc, layer, o, seg)));
  }
  const mesh = buildSubMesh(outer, h, key, rings);
  if (meshCache.size > 80) meshCache.clear(); meshCache.set(key, { M, L: Lt, mesh }); return mesh;
}
setMeshHook((sc, target, layer, ws) => layerSubMesh(sc, target, layer, ws));
void isBoneChar;

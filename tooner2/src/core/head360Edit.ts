// F2 360 Head Creator - the edits (UI-free): make the head's 360 settings, pick a layout, a layer's Transform at a point, Reset /
// Clear, Copy / Paste a point, Mirror (a point, or one side onto the other), Average, the layer order at a point, Quick Head Turn Setup
// (the 4 directions made from a ball model: features slide round the face, squash at the edge, go under the face past it), and the head
// turn itself (rig.hx / rig.hy, keyable).
import type { Id, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, type Aff } from "./geom";
import { rigOf, setRig } from "./rig";
import { setKey } from "./anim";
import { autoMask, faceLayer, headLayers, orderHead, type HeadLayer } from "./headLayers";
import { boxInParent, dvGrid, dvLayers, full, gridOf, gridValue, resampleDv, restHandles, restoreHead, type HGrid, padPoints, padXs, padYs, pkey, pparse, QUICK_DEFAULT, refillOrder, xfLayers, DEPTH, DEPTH_V, type Full, type Head360, type HLayout, type HPoint, type HXf, type QuickSet } from "./head360";

export const h360Of = (s: Scene, charId: Id): Head360 | null => rigOf(s.nodes[charId])?.h360 ?? null;
const put360 = (s: Scene, charId: Id, f: (h: Head360) => Head360): Scene => setRig(s, charId, (r) => (r.h360 ? { ...r, h360: f(r.h360) } : r));
// the head's 360 settings (made the first time: the frame = the head part holding the Face)
export function ensure360(s: Scene, charId: Id): { scene: Scene; ok: boolean; why?: string } {
  if (h360Of(s, charId)) return { scene: s, ok: true };
  const rows = headLayers(s, charId), face = faceLayer(s, charId, rows), fr = rows.find((q) => q.id === face);
  if (!rows.length) return { scene: s, ok: false, why: "No head layers: attach the head's parts to the Head bone (🗂 Layer Manager)" };
  if (!fr) return { scene: s, ok: false, why: "No Face layer: name the face's own layer Face (🗂 Layer Manager)" };
  return { scene: setRig(s, charId, (r) => ({ ...r, h360: { layout: "9", frame: fr.part, pts: {} }, hx: 0, hy: 0 })), ok: true };
}
export const setLayout = (s: Scene, charId: Id, layout: HLayout) => put360(s, charId, (h) => ({ ...h, layout }));
// the head turn now (not keyed) / keyed at a frame
export const setHeadTurn = (s: Scene, charId: Id, hx: number, hy: number) => setRig(s, charId, (r) => ({ ...r, hx, hy }));
export function keyHeadTurn(s: Scene, charId: Id, f: number): Scene { const r = rigOf(s.nodes[charId]); if (!r) return s; return setKey(setKey(s, charId, "rig.hx", f, r.hx ?? 0), charId, "rig.hy", f, r.hy ?? 0); }
const hasAny = (p: HPoint) => !!(Object.keys(p.xf ?? {}).length || Object.keys(p.order ?? {}).length || Object.keys(p.dv ?? {}).length || Object.keys(p.spr ?? {}).length || p.w !== undefined);
const putPoint = (h: Head360, key: string, p: HPoint | null): Head360 => { const pts = { ...h.pts }; if (p && hasAny(p)) pts[key] = p; else delete pts[key]; return { ...h, pts }; };
// a layer's Transform at a point (patch merged; all back to as drawn = removed)
export function setXf(s: Scene, charId: Id, key: string, layer: Id, patch: HXf): Scene {
  return put360(s, charId, (h) => { const p = h.pts[key] ?? {}, cur = { ...(p.xf?.[layer] ?? {}), ...patch }, xf = { ...(p.xf ?? {}) };
    const f = full(cur); if (Math.abs(f.x) < 1e-6 && Math.abs(f.y) < 1e-6 && Math.abs(f.r) < 1e-6 && Math.abs(f.sx - 1) < 1e-6 && Math.abs(f.sy - 1) < 1e-6 && f.h < 1e-6) xf[layer] = { x: 0 }; else xf[layer] = cur;      // a point set back to the front: kept (it is set = the front)
    return putPoint(h, key, { ...p, xf }); });
}
// ↺ Reset = this layer's Transform at this point comes from its neighbours again; ✕ Clear = the whole point (every layer + its order)
export const resetXf = (s: Scene, charId: Id, key: string, layers: Id[]) => put360(s, charId, (h) => { const p = h.pts[key]; if (!p) return h; const xf = { ...(p.xf ?? {}) }; for (const l of layers) delete xf[l]; return putPoint(h, key, { ...p, xf }); });
export const clearPoint = (s: Scene, charId: Id, key: string) => put360(s, charId, (h) => putPoint(h, key, null));
export function discard360(s: Scene, charId: Id): Scene {      // every layer back to its own drawing / place / order / elements first
  const nodes = { ...s.nodes }; restoreHead((q) => nodes[q], (n) => { nodes[n.id] = n; }, charId);
  const ch = nodes[charId], c3 = (ch?.extra as { h3c?: { base: Id[]; at: Id[] } } | undefined)?.h3c;
  if (ch && ch.kind === "group" && c3) { const same = c3.at.length === ch.children.length && c3.at.every((q, i) => q === ch.children[i]); const { h3c: _c, ...rest } = ch.extra as Record<string, unknown>; void _c; nodes[charId] = { ...ch, children: same ? c3.base : ch.children, extra: rest as never }; }
  return setRig({ ...s, nodes }, charId, (r) => { const { h360: _h, hx: _x, hy: _y, ...rest } = r; void _h; void _x; void _y; return rest; });
}
// ⧉ Copy / Paste a point (every layer's Transform + the order)
export const copyPoint = (s: Scene, charId: Id, key: string): HPoint | null => { const p = h360Of(s, charId)?.pts[key]; return p ? JSON.parse(JSON.stringify(p)) : null; };
export const pastePoint = (s: Scene, charId: Id, key: string, p: HPoint) => put360(s, charId, (h) => putPoint(h, key, JSON.parse(JSON.stringify(p))));
// the layer order at a point: a container's children back to front (null = back to the drawing's order there)
export const setPointOrder = (s: Scene, charId: Id, key: string, container: Id, backToFront: Id[] | null) => put360(s, charId, (h) => { const p = h.pts[key] ?? {}, order = { ...(p.order ?? {}) }; if (backToFront) order[container] = backToFront; else delete order[container]; return putPoint(h, key, { ...p, order }); });

// ◫ Mirror: left <-> right partners (Eye L <-> Eye R by feature + side, else by name: _l / _r, Left / Right); others stay themselves
export function mirrorPairs(rows: HeadLayer[]): Map<Id, Id> {
  const m = new Map<Id, Id>(), swap = (nm: string) => nm.replace(/(^|[\s_.-])(l|r|left|right)([\s_.-]|$)/i, (_a, p: string, w: string, q: string) => p + ({ l: "r", r: "l", left: "right", right: "left" } as Record<string, string>)[w.toLowerCase()].replace(/^./, (c) => (w[0] === w[0].toUpperCase() ? c.toUpperCase() : c)) + q).replace(/([a-z])([LR])$/, (_a, c: string, s: string) => c + (s === "L" ? "R" : "L"));
  for (const q of rows) { if (m.has(q.id)) continue; const o = q.side ? rows.find((r) => r.id !== q.id && r.depth === q.depth && ((r.feature && r.feature === q.feature && r.side && r.side !== q.side) || r.name === swap(q.name))) : undefined; if (o) { m.set(q.id, o.id); m.set(o.id, q.id); } }
  return m;
}
const mirXf = (o: HXf): HXf => ({ ...o, ...(o.x !== undefined ? { x: -o.x } : {}), ...(o.r !== undefined ? { r: -o.r } : {}) });
// a lattice mirrored left <-> right (handle i <-> its mirror handle, moves flipped)
export function mirDv(g: HGrid, dv: number[]): number[] {
  const R = restHandles(g), out = new Array(dv.length).fill(0);
  R.forEach(([u, v], k) => { const m = R.findIndex(([a, b]) => Math.abs(a - (1 - u)) < 1e-6 && Math.abs(b - v) < 1e-6); out[2 * m] = -dv[2 * k] || 0; out[2 * m + 1] = dv[2 * k + 1]; });
  return out;
}
function mirrored(p: HPoint, pairs: Map<Id, Id>, h: Head360): HPoint {
  const id = (q: Id) => pairs.get(q) ?? q, xf: Record<Id, HXf> = {}, order: Record<Id, Id[]> = {}, dv: Record<Id, number[]> = {}, spr: Record<Id, number> = {};
  for (const [k, v] of Object.entries(p.xf ?? {})) xf[id(k)] = mirXf(v);
  for (const [c, list] of Object.entries(p.order ?? {})) order[id(c)] = list.map(id);
  for (const [k, v] of Object.entries(p.dv ?? {})) { const g = gridOf(h, k); if (gridOf(h, id(k)) === g) dv[id(k)] = mirDv(g, v); }      // (a partner with another lattice kind is left as it is)
  for (const [k, v] of Object.entries(p.spr ?? {})) spr[id(k)] = v;
  return { ...(Object.keys(xf).length ? { xf } : {}), ...(Object.keys(order).length ? { order } : {}), ...(Object.keys(dv).length ? { dv } : {}), ...(Object.keys(spr).length ? { spr } : {}), ...(p.w !== undefined ? { w: p.w } : {}) };
}
export function mirrorPoint(s: Scene, charId: Id, key: string): Scene {
  const [x, y] = pparse(key); if (Math.abs(x) < 1e-9) return s; const p = h360Of(s, charId)?.pts[key]; if (!p) return s;
  const pairs = mirrorPairs(headLayers(s, charId)); return put360(s, charId, (h) => putPoint(h, pkey(-x, y), mirrored(p, pairs, h)));
}
// every point of one side onto the other ("right" = the right side is copied onto the left)
export function mirrorSide(s: Scene, charId: Id, from: "right" | "left"): Scene {
  const h = h360Of(s, charId); if (!h) return s; const pairs = mirrorPairs(headLayers(s, charId)), sg = from === "right" ? 1 : -1;
  return put360(s, charId, (q) => { let out = q; for (const [k, p] of Object.entries(q.pts)) { const [x, y] = pparse(k); if (Math.sign(x) === sg) out = putPoint(out, pkey(-x, y), mirrored(p, pairs, q)); } return out; });
}
// ≈ Average: this point = the mix of the points above and below it (or left and right where it has no row above / below)
export function averagePoint(s: Scene, charId: Id, key: string): Scene {
  const h = h360Of(s, charId); if (!h) return s; const [x, y] = pparse(key), xs = padXs(h.layout), ys = padYs(h.layout);
  const yi = ys.indexOf(y), xi = xs.indexOf(x), vert = yi > 0 && yi < ys.length - 1, hor = xi > 0 && xi < xs.length - 1; if (!vert && !hor) return s;
  const [a, b]: [[number, number], [number, number]] = vert ? [[x, ys[yi - 1]], [x, ys[yi + 1]]] : [[xs[xi - 1], y], [xs[xi + 1], y]];
  const xf: Record<Id, HXf> = {}; for (const l of xfLayers(h)) { const A = gridValue(h, l, a[0], a[1]), B = gridValue(h, l, b[0], b[1]); xf[l] = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, r: (A.r + B.r) / 2, sx: (A.sx + B.sx) / 2, sy: (A.sy + B.sy) / 2, h: (A.h + B.h) / 2 }; }
  const dv: Record<Id, number[]> = {}; for (const l of dvLayers(h)) { const A = dvGrid(h, l, a[0], a[1]), B = dvGrid(h, l, b[0], b[1]); dv[l] = A.map((q, i) => (q + B[i]) / 2); }
  return put360(s, charId, (q) => putPoint(q, key, { ...(q.pts[key] ?? {}), xf, ...(Object.keys(dv).length ? { dv } : {}) }));
}

// ---- F2b: Deform (a lattice per layer: its kind for every point, its moves per point) ----
// the layer's lattice kind; the moves already made are re-sampled into the new kind (the shape stays)
export const setGrid = (s: Scene, charId: Id, layer: Id, g: HGrid) => put360(s, charId, (h) => {
  const old = gridOf(h, layer); if (old === g) return h; const pts: Record<string, HPoint> = {};
  for (const [k, p] of Object.entries(h.pts)) { const v = p.dv?.[layer]; pts[k] = v ? { ...p, dv: { ...p.dv, [layer]: resampleDv(old, v, g) } } : p; }
  return { ...h, pts, grid: { ...(h.grid ?? {}), [layer]: g } };
});
// the lattice moves of a layer at a point (all zero = kept: the point is set to "as drawn")
export const setDv = (s: Scene, charId: Id, key: string, layer: Id, dv: number[]) => put360(s, charId, (h) => { const p = h.pts[key] ?? {}; return putPoint(h, key, { ...p, dv: { ...(p.dv ?? {}), [layer]: dv } }); });
export const resetDv = (s: Scene, charId: Id, key: string, layers: Id[]) => put360(s, charId, (h) => { const p = h.pts[key]; if (!p?.dv) return h; const dv = { ...p.dv }; for (const l of layers) delete dv[l]; return putPoint(h, key, { ...p, dv }); });
// ---- Sprite: which element (child) a layer shows at a point; null = this point does not pick one ----
export const setSpr = (s: Scene, charId: Id, key: string, layer: Id, k: number | null) => put360(s, charId, (h) => { const p = h.pts[key] ?? {}, spr = { ...(p.spr ?? {}) }; if (k === null) delete spr[layer]; else spr[layer] = k; return putPoint(h, key, { ...p, spr }); });
// not a sprite layer any more (every element shows again)
export const clearSprite = (s: Scene, charId: Id, layer: Id) => put360(s, charId, (h) => { let o = h; for (const [k, p] of Object.entries(h.pts)) if (p.spr?.[layer] !== undefined) { const spr = { ...p.spr }; delete spr[layer]; o = putPoint(o, k, { ...p, spr }); } return o; });
// ---- Weight: how far a point's zone reaches for the order / sprite switch (1 = half way to the next point) ----
export const setWeight = (s: Scene, charId: Id, key: string, w: number) => put360(s, charId, (h) => { const p = h.pts[key] ?? {}; const q: HPoint = { ...p }; if (Math.abs(w - 1) < 1e-6) delete q.w; else q.w = Math.max(0.2, Math.min(4, w)); return { ...h, pts: { ...h.pts, [key]: q } }; });
// the points that hold something (for the pad's dots)
export const setPoints = (h: Head360): Set<string> => new Set(Object.entries(h.pts).filter(([, p]) => hasAny(p)).map(([k]) => k));
export { padPoints };

// ---- ⚡ Quick Head Turn Setup ----
// the drawing's own transform of a node (a turned head keeps it on the node)
const own = (n: SceneNode) => (n.extra as { h3?: { t: import("./types").Transform } } | undefined)?.h3?.t ?? n.t;
// a layer's centre and the frame it lives in, in the head part's space
export function centreIn(s: Scene, charId: Id, frame: Id, id: Id): [number, number] | null {
  const get = (q: Id) => s.nodes[q], n = s.nodes[id], H = s.nodes[frame]; if (!n || !H) return null;
  const Ai = affInv(affOf(own(H))), P = n.parent ? s.nodes[n.parent] : undefined;
  const F: Aff | null = n.parent === frame ? [1, 0, 0, 1, 0, 0] : n.parent === charId ? Ai : P && P.parent === charId ? affMul(Ai, affOf(own(P))) : null; if (!F) return null;
  const b = boxInParent(get, n, own(n)); return b ? affApply(F, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) : null;
}
export function boxIn(s: Scene, charId: Id, frame: Id, id: Id): { x0: number; y0: number; x1: number; y1: number } | null {
  const n = s.nodes[id]; if (!n) return null; const c = centreIn(s, charId, frame, id); const b = boxInParent((q) => s.nodes[q], n, own(n)); if (!c || !b) return null;
  const w = (b.x1 - b.x0) / 2, hh = (b.y1 - b.y0) / 2; return { x0: c[0] - w, y0: c[1] - hh, x1: c[0] + w, y1: c[1] + hh };
}
// the ball model: each feature's depth (1 = the front of the face, 0 = its rim, below 0 = behind it)
function depthOf(q: HeadLayer, u: number, v: number): number | null {
  const zf = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  switch (q.feature) {
    case "face": case "neck": case "hairF": case "hairB": return null;      // (the front hair wraps; the back hair is the head's outline: it stays)
    case "nose": return zf + 0.3;
    case "ear": return -0.25;
    default: return Math.max(zf, 0.15);
  }
}
// one direction: dir = right / left / up / down, a = degrees (the hair is not moved here: it wraps round the head, see wrapHair)
export function quickDirection(s: Scene, charId: Id, dir: "r" | "l" | "u" | "d", a: number): { xf: Record<Id, HXf>; behind: Id[] } {
  const h = h360Of(s, charId), rows = headLayers(s, charId), face = faceLayer(s, charId, rows), xf: Record<Id, HXf> = {}, behind: Id[] = []; if (!h || !face) return { xf, behind };
  const fb = boxIn(s, charId, h.frame, face); if (!fb) return { xf, behind };
  const cx = (fb.x0 + fb.x1) / 2, cy = (fb.y0 + fb.y1) / 2, R = (fb.x1 - fb.x0) / 2 || 1, Ry = (fb.y1 - fb.y0) / 2 || 1, th = ((dir === "r" ? a : dir === "l" ? -a : dir === "u" ? a : -a) * Math.PI) / 180, yaw = dir === "r" || dir === "l";
  for (const q of rows) {
    if (q.id === face || q.kids || q.id === h.frame || !q.bound) continue;      // (a part on another bone: put it on the Head first)
    if ((s.nodes[q.id]?.extra as { h3only?: number } | undefined)?.h3only === 1) continue;      // a layer only for a hand-made full turn (Ben's back covers, off the face, clipped by it): turning it like a feature slid it onto the face
    const c = centreIn(s, charId, h.frame, q.id); if (!c) continue;
    const u = (c[0] - cx) / R, v = (c[1] - cy) / Ry, z = depthOf(q, u, v); if (z === null) continue;
    const front = z > 0.05 && q.feature !== "nose", o: HXf = {};
    let z2: number;
    if (yaw) { const u2 = u * Math.cos(th) + DEPTH * z * Math.sin(th); z2 = -u * Math.sin(th) + z * Math.cos(th); o.x = (u2 - u) * R; if (front) o.sx = Math.max(0.3, Math.min(1.25, Math.max(z2, 0.12) / Math.max(z, 0.12))); }
    else { const v2 = v * Math.cos(th) - DEPTH_V * z * Math.sin(th); z2 = v * Math.sin(th) + z * Math.cos(th); o.y = (v2 - v) * Ry; if (front) o.sy = Math.max(0.3, Math.min(1.25, Math.max(z2, 0.12) / Math.max(z, 0.12))); }
    xf[q.id] = o;
    if ((z > 0 && z2 < -0.02) || (q.feature === "ear" && z2 < -0.5)) behind.push(q.id);      // past the rim: under the face at this point (Auto Layering)
  }
  return { xf, behind };
}
// the orders that put `ids` just under the face (in the face's part) or under the head part (a separate part); others as they are
function underFace(s: Scene, charId: Id, frame: Id, face: Id, ids: Id[]): Record<Id, Id[]> {
  const out: Record<Id, Id[]> = {}, H = s.nodes[frame], ch = s.nodes[charId];
  const sink = (list: Id[], below: Id, move: Id[]) => { const rest = list.filter((q) => !move.includes(q)), at = rest.indexOf(below); return at < 0 ? list : [...rest.slice(0, at), ...move.filter((q) => list.includes(q)), ...rest.slice(at)]; };
  const base = (n: SceneNode) => ((n.extra as { h3o?: { base: Id[] } } | undefined)?.h3o?.base ?? (n.kind === "group" ? n.children : []));
  const inH = ids.filter((q) => s.nodes[q]?.parent === frame), parts = ids.filter((q) => s.nodes[q]?.parent === charId);
  if (inH.length && H?.kind === "group" && s.nodes[face]?.parent === frame) out[frame] = sink(base(H), face, inH);
  if (parts.length && ch?.kind === "group") out[charId] = sink((ch.extra as { h3c?: { base: Id[] } } | undefined)?.h3c?.base ?? ch.children, frame, parts);
  return out;
}
// Auto Layering: the ears go under the face at every angle (they slide in behind its edge when the head turns, never onto the cheek)
function earsUnder(s: Scene, charId: Id, frame: Id, face: Id): Scene {
  const rows = headLayers(s, charId), ears = rows.filter((q) => q.feature === "ear" && q.bound && !q.kids).map((q) => q.id); if (!ears.length) return s;
  const move = (list: Id[], below: Id) => { const rest = list.filter((q) => !ears.includes(q)), at = rest.indexOf(below); return at < 0 ? list : [...rest.slice(0, at + 1), ...ears.filter((q) => list.includes(q)), ...rest.slice(at + 1)]; };      // front first: just after = under it
  let out = s;
  const inH = rows.filter((q) => q.depth === 1 && q.part === frame).map((q) => q.id); if (inH.some((q) => ears.includes(q)) && inH.includes(face)) out = orderHead(out, charId, frame, move(inH, face));
  const parts = headLayers(out, charId).filter((q) => q.depth === 0).map((q) => q.id); if (parts.some((q) => ears.includes(q))) out = orderHead(out, charId, charId, move(parts, frame));
  return out;
}
// ⚡ Apply: the 4 directions written as points (right / left / up / down at the layout's ±1), corners follow by themselves; Auto Masking
// (eyes + brows clipped by the Face), Auto Layering (features past the rim go under the face there)
export function quickSetup(s: Scene, charId: Id, q: QuickSet = QUICK_DEFAULT): Scene {
  const e = ensure360(s, charId); if (!e.ok) return s; let out = e.scene;
  const h = h360Of(out, charId)!, face = faceLayer(out, charId)!;
  if (q.layer) out = earsUnder(out, charId, h.frame, face);      // first: the points' orders start from it
  const dirs: ["r" | "l" | "u" | "d", number, string][] = [["r", q.r, pkey(1, 0)], ["l", q.l, pkey(-1, 0)], ["u", q.u, pkey(0, 1)], ["d", q.d, pkey(0, -1)]];
  let hh: Head360 = { ...h, quick: q };
  for (const [d, a, key] of dirs) {
    const r = quickDirection(out, charId, d, a), order = q.layer && r.behind.length ? underFace(out, charId, h.frame, face, r.behind) : undefined;
    hh = putPoint(hh, key, { xf: r.xf, ...(order && Object.keys(order).length ? { order } : {}) });
  }
  // Wrap hair: the front hair bends round the head at every angle (applyHead360); the back hair stays as the head's outline
  const hairF = headLayers(out, charId).filter((r) => r.feature === "hairF" && r.bound && !r.kids && r.id !== h.frame).map((r) => r.id);
  if (q.hair !== false && hairF.length) hh = { ...hh, wrap: { face, layers: hairF } }; else { const { wrap: _w, ...rest } = hh; void _w; hh = rest; }
  out = setRig(out, charId, (r) => ({ ...r, h360: hh }));      // (hh kept the frame / layout of h)
  if (q.mask) out = autoMask(out, charId).scene;
  return out;
}
export type { Full };
export { refillOrder };

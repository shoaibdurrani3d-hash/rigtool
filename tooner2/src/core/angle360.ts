// 3D-A (owner 2026-12-14 "yes build 3D-A as drawn", mockup sheets 3D-A 1 + 2): the 360 Angle Creator - Cartoon Animator's 360 system for
// EVERY part of a character that plays 3D motion, not only the head. Each part has an angle pad: columns = which side of the part faces
// the camera (0 front, 45, 90 side, 135, 180 back; the left side is the mirror), rows = where its bone points (▲ toward the camera,
// ● across, ▼ away). Each frame a part reads ITS OWN place on its pad from its bone's 3D direction seen from the camera (core/rig.ts
// boneFacing) - not the whole character's view - so a foot pointing away, an arm reaching at the camera or a knee coming at us use the
// drawing made for exactly that angle.
// At an angle point a part has (CTA's two 360 methods - owner 2026-12-14: "one is spritesheet drawing swap and other is path morphing
// via pen and FFD 2x2, 3x3, 4x4"):
//   〰 Smooth = path morphing: each shape's own outline at the point (edited with the pen / Edit points, kept on the shape: extra.a3d),
//     morphing point by point between points (same points; otherwise it swaps half way), plus a lattice (2×2 / 3×3 / 4×4 / Perspective,
//     the head creator's) blended between points;
//   🃏 Sprite = drawing swap: the point's drawing is used in its zone (Weight = how far the zone reaches), no morph;
// and, like the 360 Head Creator, a Transform (move / turn / size / hide round the joint), a layer place (above / below another part,
// with the Weight zone) and a Mask (the part clipped by another part, in every view).
// A point with no drawing of its own = the drawing the character shows there anyway (its drawn views / auto turn), so a pad works from
// the first click and ⚡ Generate only stores those starting drawings at every point.
// Pure maths + the passes applyRigs runs (no UI).
import type { Geom, Id, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, geomBox, type Aff } from "./geom";
import { geomToPaths, mapPaths, parseD, toD, type SubPath } from "./paths";
import { decomposeT, dvLen, full, isZero, latticeAt, lerpF, xfAff, ZERO, type Full, type HGrid, type HXf } from "./head360";
import { elOfShape, isSpriteSlot } from "./sprites";

export type ALayout = "quick" | "std" | "fine" | "full";
export type AMethod = "smooth" | "sprite";
export interface APoint { xf?: HXf; dv?: number[]; m?: AMethod; w?: number; lay?: { rel: "above" | "below"; part: Id }; gen?: 1 }      // gen = its drawings were made by ⚡ Generate (not edited yet)
export interface APad { layout: ALayout; method: AMethod; grid?: HGrid; pts: Record<string, APoint>; mask?: { by: Id; out?: boolean }; rowBy?: string }      // rowBy = the bone whose direction picks the row (a foot by its shin: on its toes behind a kneeling shin is not a standing foot); default its own
export interface A3Ed { part: Id; key: string }      // the point being edited in the creator (the part shows exactly that point; edits go there)
export const A3_LAYOUTS: ALayout[] = ["quick", "std", "fine", "full"];
export const A3_LAYOUT_NAME: Record<ALayout, string> = { quick: "Quick 5", std: "5 × 3 (+ toward / away)", fine: "9 × 3", full: "Full 360" };
export const colsOf = (l: ALayout): number[] => (l === "fine" || l === "full" ? [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180] : [0, 45, 90, 135, 180]);
export const rowsOf = (l: ALayout): number[] => (l === "quick" ? [0] : l === "full" ? [1, 0.5, 0, -0.5, -1] : [1, 0, -1]);      // top row first: ▲ toward
export const akey = (c: number, r: number) => `${+c.toFixed(1)}:${+r.toFixed(2)}`;
export const aparse = (k: string): [number, number] => { const [a, b] = k.split(":").map(Number); return [a, b]; };
export const rowName = (r: number) => (r > 0.75 ? "▲ toward" : r > 0.25 ? "▲ ½ toward" : r < -0.75 ? "▼ away" : r < -0.25 ? "▼ ½ away" : "● level");
export const colName = (c: number) => (c === 0 ? "0° front" : c === 90 ? "90° side" : c === 180 ? "180° back" : `${+c.toFixed(1)}°`);
export const pointName = (k: string) => { const [c, r] = aparse(k); return `${rowName(r)} · ${colName(c)}`; };
export const newPad = (layout: ALayout = "std", method: AMethod = "smooth"): APad => ({ layout, method, pts: {} });
export const gridOfPad = (p: APad): HGrid => p.grid ?? 4;
// a bone pointing straight at the camera (tow 1) is the ▲ row; 0.85 of the way already counts as fully toward
export const rowOf = (tow: number) => Math.max(-1, Math.min(1, tow / 0.85));

// ---- the cell of the pad a place falls in ----
function cell(v: number[], q: number): [number, number, number] {      // v sorted (either way): [i, j, u] between v[i] and v[j]
  const asc = v[0] <= v[v.length - 1], a = asc ? v : [...v].reverse(), x = Math.max(a[0], Math.min(a[a.length - 1], q));
  let i = 0; while (i < a.length - 2 && x > a[i + 1]) i++;
  const j = Math.min(a.length - 1, i + 1), u = a[j] === a[i] ? 0 : (x - a[i]) / (a[j] - a[i]), I = asc ? i : v.length - 1 - i, J = asc ? j : v.length - 1 - j;
  return [I, J, u];
}
interface Corner { k: string; c: number; r: number; w: number }      // a pad corner around the place and its bilinear weight
export function corners(pad: APad, col: number, row: number): Corner[] {
  const C = colsOf(pad.layout), R = rowsOf(pad.layout), [ci, cj, u] = cell(C, col), [ri, rj, v] = R.length > 1 ? cell(R, row) : [0, 0, 0];
  const out: Corner[] = [];
  for (const [c, wu] of [[C[ci], 1 - u], [C[cj], u]] as const) for (const [r, wv] of [[R[ri], 1 - v], [R[rj], v]] as const) { const w = wu * wv; if (w <= 1e-9) continue; const k = akey(c, r), q = out.find((o) => o.k === k); if (q) q.w += w; else out.push({ k, c, r, w }); }
  return out;
}
// the pad distance of two places (a column step of 45° = 1, the whole row range = 2)
const padDist = (c0: number, r0: number, c1: number, r1: number) => Math.hypot((c0 - c1) / 45, r0 - r1);
// the zone winner (Sprite / layer switches): the point whose zone (distance / its Weight) holds the place, among `ok` points (+ the
// place's own nearest corner when none qualifies)
export function zone(pad: APad, col: number, row: number, ok: (k: string, p: APoint | undefined) => boolean): string | null {
  let best: string | null = null, bd = Infinity;
  for (const c of colsOf(pad.layout)) for (const r of rowsOf(pad.layout)) { const k = akey(c, r), p = pad.pts[k]; if (!ok(k, p)) continue; const d = padDist(col, row, c, r) / (p?.w ?? 1); if (d < bd - 1e-9) { bd = d; best = k; } }
  return best;
}

// ---- Transform + Deform blended over the pad (a point not set = nothing) ----
export function xfAt(pad: APad, col: number, row: number): Full {
  // a point with Weight under 100 % SWITCHES its Transform in its zone (a kneeling foot turned under the knee, not half turned in a walk);
  // the others blend
  const sw = (p: APoint | undefined) => !!p?.xf && (p.w ?? 1) < 1, zk = Object.values(pad.pts).some(sw) ? zone(pad, col, row, () => true) : null;
  if (zk && sw(pad.pts[zk])) return full(pad.pts[zk]!.xf);
  let o: Full = { ...ZERO, sx: 0, sy: 0 }, tw = 0;
  for (const q of corners(pad, col, row)) { const f = full(sw(pad.pts[q.k]) ? undefined : pad.pts[q.k]?.xf); o = { x: o.x + f.x * q.w, y: o.y + f.y * q.w, r: o.r + f.r * q.w, sx: o.sx + f.sx * q.w, sy: o.sy + f.sy * q.w, h: o.h + f.h * q.w }; tw += q.w; }
  return tw > 0 ? { x: o.x / tw, y: o.y / tw, r: o.r / tw, sx: o.sx / tw, sy: o.sy / tw, h: o.h / tw } : ZERO;
}
export const xfPoint = (pad: APad, k: string): Full => full(pad.pts[k]?.xf);
export function dvAt(pad: APad, col: number, row: number): number[] {
  const n = dvLen(gridOfPad(pad)), out = new Array(n).fill(0);
  for (const q of corners(pad, col, row)) { const v = pad.pts[q.k]?.dv; if (!v || v.length !== n) continue; for (let i = 0; i < n; i++) out[i] += v[i] * q.w; }
  return out;
}
export const dvPoint = (pad: APad, k: string): number[] => { const n = dvLen(gridOfPad(pad)), v = pad.pts[k]?.dv; return v && v.length === n ? v : new Array(n).fill(0); };
export { lerpF };

// ---- path morph: two outlines with the same sub-paths and point counts morph point by point; else they swap half way ----
const PARSE = new Map<string, SubPath[]>();
const sp = (d: string): SubPath[] => { let v = PARSE.get(d); if (!v) { if (PARSE.size > 4000) PARSE.clear(); v = parseD(d); PARSE.set(d, v); } return v; };
export function canMorph(a: string, b: string): boolean { if (a === b) return true; if (!a || !b) return false; const A = sp(a), B = sp(b); return A.length === B.length && A.every((q, i) => q.nodes.length === B[i].nodes.length && q.closed === B[i].closed); }
export function morphD(a: string, b: string, u: number): string {
  if (u <= 1e-6 || a === b) return a; if (u >= 1 - 1e-6) return b;
  if (!canMorph(a, b)) return u < 0.5 ? a : b;
  const A = sp(a), B = sp(b), l = (x: number, y: number) => x + (y - x) * u;
  return toD(A.map((q, i) => ({ closed: q.closed, nodes: q.nodes.map((n, j) => { const m = B[i].nodes[j]; return { x: l(n.x, m.x), y: l(n.y, m.y), ix: l(n.ix, m.ix), iy: l(n.iy, m.iy), ox: l(n.ox, m.ox), oy: l(n.oy, m.oy) }; }) })));
}
export const dOf = (g: Geom): string => (g.type === "path" ? g.d : toD(geomToPaths(g)));
// a shape's outline at a place on the pad: its point drawings (extra.a3d; "" = not drawn there), the drawing it shows anyway (cur) for
// the points that have none; null = nothing to change (no point drawing anywhere near)
export interface ShapeA3 { a3d?: Record<string, string>; a3only?: 1 }
export function shapeAt(pad: APad, ex: ShapeA3 | undefined, cur: string, col: number, row: number): string | null {
  const own = ex?.a3d; if (!own || !Object.keys(own).length) return null;
  const cs = corners(pad, col, row), val = (k: string): string => (k in own ? own[k] : ex?.a3only ? "" : cur);
  if (!cs.some((q) => q.k in own) && !ex?.a3only) return null;
  const sprite = cs.some((q) => (pad.pts[q.k]?.m ?? pad.method) === "sprite");
  if (sprite) { const k = zone(pad, col, row, (kk) => cs.some((q) => q.k === kk)) ?? cs[0].k; return val(k); }      // Sprite: the zone's drawing, no morph
  // Smooth: mix along the column first (the two corners of each row), then the rows
  const rowsHere = [...new Set(cs.map((q) => q.r))];
  const perRow = rowsHere.map((r) => { const q = cs.filter((x) => x.r === r), tw = q.reduce((s, x) => s + x.w, 0); return { r, w: tw, d: q.length === 1 ? val(q[0].k) : morphD(val(q[0].k), val(q[1].k), q[1].w / tw) }; });
  if (perRow.length === 1) return perRow[0].d;
  const tw = perRow[0].w + perRow[1].w; return morphD(perRow[0].d, perRow[1].d, perRow[1].w / tw);
}

// ---- the passes applyRigs runs ----
interface A3G { geom: Geom; d: string; vis?: boolean }      // a shape the pass changed: its drawing before (put back first thing next time)
const SUBDIV = 6;
const shapesIn = (get: (id: Id) => SceneNode | undefined, id: Id): (SceneNode & { kind: "shape" })[] => { const out: (SceneNode & { kind: "shape" })[] = []; const w = (q: Id, dd: number) => { const n = get(q); if (!n || dd > 12) return; if (n.kind === "shape") { if (!isSpriteSlot(n)) out.push(n); } else if (n.kind === "group") n.children.forEach((c) => w(c, dd + 1)); }; w(id, 0); return out; };
const drop = (ex: Record<string, unknown> | undefined, k: string) => { if (!ex) return undefined; const { [k]: _x, ...rest } = ex; void _x; return Object.keys(rest).length ? rest : undefined; };
// 1) before the bones place the parts: every shape the last pass changed gets its drawing back (so the views / auto turn work from the
// real drawing); a shape the user edited since (its outline is not what the pass put) is an edit - while its part's point is being
// edited (A3Ed) it goes into that point, else it stays an ordinary edit
export function restore360(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, partIds: Id[], ed: A3Ed | undefined | null, markDerived: (g: Geom) => void = () => {}, untouched: (g: Geom) => boolean = () => false): void {
  for (const pid of partIds) {
    const pn = get(pid); if (pn && (pn.extra as { a3h?: 1 } | undefined)?.a3h) put({ ...pn, visible: true, extra: drop(pn.extra as Record<string, unknown>, "a3h") as never });
    for (const s of shapesIn(get, pid)) {
      const ex = s.extra as (ShapeA3 & { a3g?: A3G; a3e?: Record<string, 1> }) | undefined, g = ex?.a3g; if (!g) continue;
      const now = dOf(s.geom);
      markDerived(g.geom);
      if (now === g.d || untouched(s.geom)) { put({ ...s, geom: g.geom, visible: g.vis ?? s.visible, extra: drop(ex as Record<string, unknown>, "a3g") as never }); continue; }
      if (ed && ed.part === pid) { put({ ...s, geom: g.geom, visible: g.vis ?? s.visible, extra: { ...drop(ex as Record<string, unknown>, "a3g"), a3d: { ...(ex?.a3d ?? {}), [ed.key]: now }, a3e: { ...(ex?.a3e ?? {}), [ed.key]: 1 } } as never }); continue; }      // the pen edit -> this point
      put({ ...s, extra: drop(ex as Record<string, unknown>, "a3g") as never });      // edited outside the creator: an ordinary edit now
    }
  }
}
// 2) after the views / skin: the part at its place (col, row) on its pad. jx / jy = its joint in its own space (the Transform's pivot)
export function apply360(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, partId: Id, pad: APad, col: number, row: number, jx: number, jy: number, isDerived: (g: Geom) => boolean, markDerived: (g: Geom) => void, editing = false, stage: "all" | "outline" | "rest" = "all", pj?: [number, number], twin = false, force?: string | null, rowBy?: (bone: string) => number | undefined): void {      // 3D-7 force = this element drawing at every point (sprite key / Hands Facing / Auto Hand Flip; "-" = none)
  const pn = get(partId); if (!pn) return;
  const shapes = shapesIn(get, partId);
  // outlines (Smooth morph / Sprite swap) - before the skin, so a bending part bends its point drawing
  if (stage !== "rest") for (const s of shapes) {
    const ex = s.extra as (ShapeA3 & { a3g?: A3G }) | undefined; if (!ex?.a3d && !editing) continue;
    const rw = (ex as { a3by?: string } | undefined)?.a3by && rowBy ? rowBy((ex as { a3by: string }).a3by) ?? row : row;      // 3D-A finish: a drawing whose row follows another bone (Ben's seat: the thigh's)
    const cur = dOf(s.geom), el = force ? elOfShape(s) : null, want = el ? (el === force ? cur : "") : ex?.a3d ? (ex.a3only && !Object.keys(ex.a3d).length ? "" : shapeAt(pad, ex, cur, col, rw)) : null;      // a point-only drawing no point picks (an element only a key shows) stays hidden
    if (want === null || (want === cur && (s.visible || !ex?.a3only))) {      // shows what it shows anyway (a hidden point-only drawing still has to come up); while the point is edited, still mark it so a pen edit is caught
      if (editing) { markDerived(s.geom); put({ ...s, extra: { ...((ex as object) ?? {}), a3g: { geom: s.geom, d: cur, vis: s.visible } } as never }); }
      continue;
    }
    const base = { geom: s.geom, d: "", vis: s.visible } as A3G;
    if (want === "") { base.d = cur; put({ ...s, visible: false, extra: { ...ex, a3g: base } as never }); continue; }
    const g: Geom = { type: "path", d: want, ...(s.geom.type === "path" && s.geom.evenodd ? { evenodd: true } : {}) }; markDerived(g); base.d = want;
    put({ ...s, geom: g, visible: s.visible || !!ex?.a3only, extra: { ...ex, a3g: base } as never });
  }
  void isDerived; if (stage === "outline") return;
  // lattice (in the part's own space, on the box of what it shows now)
  const D = dvAt(pad, col, row);
  if (D.some((q) => Math.abs(q) > 1e-9)) {
    const toPart = (n: SceneNode): Aff | null => { let M: Aff = [1, 0, 0, 1, 0, 0]; for (let q: SceneNode | undefined = n, d = 0; q && q.id !== partId && d < 14; q = q.parent ? get(q.parent) : undefined, d++) M = affMul(affOf(q.t), M); return M; };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const live = shapes.map((s) => get(s.id) as SceneNode & { kind: "shape" }).filter((s) => s && s.visible);
    for (const s of live) { const M = toPart(s)!, b = geomBox(s.geom); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const [X, Y] = affApply(M, x, y); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y); } }
    if (x1 > x0 && y1 > y0) {
      const bw = x1 - x0, bh = y1 - y0, g = gridOfPad(pad);
      for (const s of live) {
        const M = toPart(s)!, Mi = affInv(M), ex = s.extra as { a3g?: A3G } | undefined;
        const d = toD(mapPaths(geomToPaths(s.geom), (x, y) => { const [X, Y] = affApply(M, x, y), q = latticeAt(g, D, (X - x0) / bw, (Y - y0) / bh); return affApply(Mi, X + q[0] * bw, Y + q[1] * bh); }, SUBDIV));
        const ng: Geom = { type: "path", d, ...(s.geom.type === "path" && s.geom.evenodd ? { evenodd: true } : {}) }; markDerived(ng);
        put({ ...s, geom: ng, extra: { ...((s.extra as object) ?? {}), a3g: { geom: ex?.a3g?.geom ?? s.geom, d, vis: ex?.a3g?.vis ?? s.visible } } as never });
      }
    }
  }
  // Transform round the joint (hide = the whole part out of sight here)
  const o = xfAt(pad, col, row), hk = zone(pad, col, row, () => true);      // Hide switches at the Weight line (like a sprite / the order), it does not blend
  if (hk && (pad.pts[hk]?.xf?.h ?? 0) >= 0.5) { const p2 = get(partId)!; if (p2.visible) put({ ...p2, visible: false, extra: { ...((p2.extra as object) ?? {}), a3h: 1 } as never }); return; }
  const up = !!hk && !!pad.pts[hk]?.xf?.u && (pad.pts[hk]?.w ?? 1) < 1;
  if (up) {      // Upright (a Weight point, xf.u): the drawing stands as drawn on the SCREEN (turned by r, moved by x / y there) whatever way its bone
    // points - a foot standing on its toes behind a kneeling knee keeps standing while the shin swings round to point away
    const p2 = get(partId)!, M = affOf(p2.t), det = M[0] * M[3] - M[1] * M[2], sg = det < 0 ? -1 : 1, rot = (Math.atan2(M[1], M[0]) * 180) / Math.PI;
    const th = sg > 0 ? o.r - rot : rot + o.r,      /* a mirrored view of a person draws the twin (left / right parts trade roles): the point's own screen move already is the mirrored one */ sx = sg < 0 && !twin ? -o.x : o.x, lx = (M[3] * sx - M[2] * o.y) / det, ly = (-M[1] * sx + M[0] * o.y) / det;      // the screen move back into the part's own space
    const hang = (pad.pts[hk]?.xf?.u ?? 0) >= 2 && pj ? [pj[0] - jx, pj[1] - jy] : [0, 0];      // u 2: moved from the parent's joint (a foot's drawing kept at the knee while the shin swings)
    put({ ...p2, t: decomposeT(affMul(M, xfAff({ ...o, r: th, x: lx + hang[0], y: ly + hang[1] }, jx, jy))) }); return;
  }
  if (!isZero({ ...o, h: 0 })) { const p2 = get(partId)!; put({ ...p2, t: decomposeT(affMul(affOf(p2.t), xfAff(o, jx, jy))) }); }
}
// 3) the draw order: a part placed above / below another part in the zone of the points that say so
export function layer360(pads: Record<Id, APad>, places: Map<Id, [number, number]>, kids: Id[]): Id[] {
  let out = kids;
  for (const [pid, pad] of Object.entries(pads)) {
    const at = places.get(pid); if (!at || !out.includes(pid)) continue;
    const k = zone(pad, at[0], at[1], () => true), lay = k ? pad.pts[k]?.lay : undefined; if (!lay) continue;      /* only in the zone of a point that says so */
    if (!out.includes(lay.part) || lay.part === pid) continue;
    const rest = out.filter((q) => q !== pid), i = rest.indexOf(lay.part); out = [...rest.slice(0, lay.rel === "above" ? i + 1 : i), pid, ...rest.slice(lay.rel === "above" ? i + 1 : i)];
  }
  return out;
}

// ---- edits (pure: a pad in, a pad out) ----
export const setPoint = (pad: APad, k: string, f: (p: APoint) => APoint | null): APad => { const p = f({ ...(pad.pts[k] ?? {}) }); const pts = { ...pad.pts }; if (!p || !Object.keys(p).length) delete pts[k]; else pts[k] = p; return { ...pad, pts }; };
export const mirrorXf = (o: HXf | undefined): HXf | undefined => (o ? { ...o, x: -(o.x ?? 0), r: -(o.r ?? 0) } : o);
export function mirrorDv(g: HGrid, dv: number[] | undefined): number[] | undefined {      // the lattice mirrored left <-> right (handle order + x moves)
  if (!dv) return dv; if (g === "p") { const map = [1, 0, 3, 2, 4, 7, 6, 5], out: number[] = []; map.forEach((m) => out.push(-dv[2 * m], dv[2 * m + 1])); return out; }
  const N = g, out = new Array(dv.length).fill(0); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const s = 2 * (j * N + (N - 1 - i)), t = 2 * (j * N + i); out[t] = -dv[s]; out[t + 1] = dv[s + 1]; } return out;
}
// the mix of two points (≈ Average): Transform / lattice halfway
export function averageOf(a: APoint | undefined, b: APoint | undefined): APoint {
  const fa = full(a?.xf), fb = full(b?.xf), m = lerpF(fa, fb, 0.5), out: APoint = {};
  if (!isZero(m)) out.xf = { x: m.x, y: m.y, r: m.r, sx: m.sx, sy: m.sy, h: m.h };
  if (a?.dv || b?.dv) { const n = Math.max(a?.dv?.length ?? 0, b?.dv?.length ?? 0); out.dv = Array.from({ length: n }, (_, i) => ((a?.dv?.[i] ?? 0) + (b?.dv?.[i] ?? 0)) / 2); }
  return out;
}

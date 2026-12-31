// Smooth binding ("skin", owner 2026-12-05: "attach the part working perfectly with bones, no glitches"). A part bound rigidly to one bone
// breaks at the joint (the elbow shows a gap / a hard corner). A skinned part follows SEVERAL bones: every outline point is moved by a blend
// of its nearby bones (weights from its distance to each bone in the rest pose, smoothness = how far the blend reaches), so a sleeve, a leg
// or a fish body bends round the joint in one piece. Straight edges are cut into short pieces first so they can bend.
// The part keeps its rigid transform from its own bone (so picking, outlines and z-order are unchanged); only its shapes' outlines are
// corrected. The undeformed outline is kept in `extra.skin0` (plus a hash of the last output, so a hand edit is noticed and becomes the
// new base). Pure: the same pose gives the same outline.
import type { Geom, Id, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, hashStr, type Aff } from "./geom";
import { geomToPaths, mapPaths, parseD, toD, type SubPath } from "./paths";
import { flat, inside, lineD, outside } from "./silhouette";
import { sameWarp, type BendWarp, type SkinWarp } from "./warp";
import { cleanLimb } from "./limbClean";
import { bendPoint, MESH0, pastJoint, prepare, upperPoint, type BendChain, type BendMesh, type BendShape } from "./bend";

// A1: how skinned parts bend. mesh = the GPU way (the shape keeps its outline and bitmap, carries a warp; the renderer moves a triangle
// grid - core/warp.ts); off = the outline is reshaped (exact lines; also what SVG / Blender export use). Status bar "Bend: mesh / outline"
export const skinMode = { mesh: true };
try { if (typeof localStorage !== "undefined" && localStorage.getItem("t2.bendMesh") === "0") skinMode.mesh = false; } catch { /* */ }

// bones: the bones the part follows (its own bone is always one of them); soft 0..1 (0 = short blend near the joint, 1 = very smooth)
// V3 (core/bend.ts): a part over a chain of bones bends along a curved centre line - shape (preset), zones (per joint, keyed by the
// joint's lower bone: above / below as fractions of the bones), smooth (how round), keep (width kept in sharp bends), mesh (grid rows)
// hideAway = a bone of the chain (the thigh too) pointing straight away from the camera shrinks into its joint (3D-A); hip = the part above its first bone's joint follows the parent bone (3D-A: the seat stays with the pelvis; fraction of the first bone); hipUp = how much of that part bends too (0.95 = nearly all of it); hipZone = the bend zone into the first bone seen from the side, hipZoneFront / hipZoneBack = from the front / the back (in between: blended by the view)
// cloth = a skirt over two legs: its edges follow the legs as they show on screen (core/rig.ts drape); seat = down to the hip joints it stays as wide as the hips are
export interface Skin { cloth?: boolean; seat?: boolean; hideAway?: boolean; hip?: number; hipUp?: number; hipZone?: number; hipZoneFront?: number; hipZoneBack?: number; bones: string[]; soft: number; shape?: BendShape | "custom"; zones?: Record<string, { a: number; b: number }>; smooth?: number; keep?: number; mesh?: Partial<BendMesh> }
export interface SkinBone { id: string; D: Aff; h: [number, number]; t: [number, number] }      // D = posed * rest^-1; h / t = the rest segment
const SKINNED = new WeakSet<object>();
export const isSkinned = (g: unknown) => typeof g === "object" && g !== null && SKINNED.has(g);

function segDist(px: number, py: number, h: [number, number], t: [number, number]) {
  const vx = t[0] - h[0], vy = t[1] - h[1], L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((px - h[0]) * vx + (py - h[1]) * vy) / L2));
  return Math.hypot(px - h[0] - vx * u, py - h[1] - vy * u);
}
// the weights of each bone at a rest point (normalised); k = falloff power (smooth = low)
export function weightsAt(x: number, y: number, bones: SkinBone[], k: number, eps: number): number[] {
  const w = bones.map((b) => 1 / Math.pow(segDist(x, y, b.h, b.t) + eps, k)), s = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((q) => q / s);
}
export function skinPoint(x: number, y: number, bones: SkinBone[], k: number, eps: number): [number, number] {
  const w = weightsAt(x, y, bones, k, eps); let ox = 0, oy = 0;
  bones.forEach((b, i) => { if (w[i] < 1e-5) return; const [qx, qy] = affApply(b.D, x, y); ox += qx * w[i]; oy += qy * w[i]; });
  return [ox, oy];
}
const pathsOf = (g: Geom): SubPath[] | null => (g.type === "path" ? parseD(g.d) : g.type === "text" ? null : geomToPaths(g));
const CACHE = new WeakMap<object, { key: string; out: Geom; P?: [number, number][] | null }>();
// one shape's outline bent: L = shape-local -> character rest space, Lp = shape-local -> character space as the part is now posed
export function skinGeom(g: Geom, L: Aff, Lp: Aff, bones: SkinBone[], soft: number, len: number, chain?: BendChain, mesh?: BendMesh, up?: { P: [number, number][] | null }, line = false): Geom {      // up = the upper half's own outline (character space), handed from a limb's shapes to the lines drawn on them
  const key = JSON.stringify([L, Lp, bones.map((b) => b.D), soft, chain ? [chain.z, chain.r, chain.keep, chain.fold ?? 0, mesh?.bend, chain.clean ?? 0, chain.line ?? 1, line] : 0]).replace(/(\.\d{4})\d+/g, "$1");
  const c = CACHE.get(g); if (c && c.key === key) { if (up && c.P) up.P = c.P; return c.out; }
  const sp = pathsOf(g); if (!sp) return g;
  if (chain?.clean) { const d = cleanLimb(sp, L, Lp, chain, line); if (d) { const res: Geom = { type: "path", d, ...(g.type === "path" && g.evenodd ? { evenodd: true } : {}) }; SKINNED.add(res); CACHE.set(g, { key, out: res }); return res; } }
  const { k, eps } = falloff(soft, len), Li = affInv(Lp);
  const out = mapPaths(sp, (x, y) => { const [rx, ry] = affApply(L, x, y), [px, py] = chain ? bendPoint(chain, rx, ry) : skinPoint(rx, ry, bones, k, eps); return affApply(Li, px, py); }, chain ? Math.max(4, Math.min(16, mesh?.bend ?? 8)) : 6);
  const ev = g.type === "path" && g.evenodd;
  if (chain?.fold) { const res = folded(g, sp, out, L, Lp, chain, up); SKINNED.add(res); CACHE.set(g, { key, out: res, P: up?.P }); return res; }
  const res: Geom = { type: "path", d: toD(out), ...(ev ? { evenodd: true } : {}) };
  SKINNED.add(res); CACHE.set(g, { key, out: res }); return res;
}
// a limb whose lower half points at / away from you: every outline is walked round on the outside (no torn marks where the halves cross), and
// a line on a lower half that is folded away is only drawn where the upper half does not hide it
function folded(g: Geom, rest: SubPath[], out: SubPath[], L: Aff, Lp: Aff, chain: BendChain, up?: { P: [number, number][] | null }): Geom {
  const past = (n: { x: number; y: number }) => { const [x, y] = affApply(L, n.x, n.y); return pastJoint(chain, x, y); }; let d = "";
  out.forEach((q, i) => {
    const r = rest[i], a = r.nodes.map(past), hi = Math.max(...a), lo = Math.min(...a), n = r.nodes, ring = q.closed || (hi > 0.1 && a[0] < 0 && a[a.length - 1] < 0);
    if (ring && hi > 0 && lo < 0) {
      if (up && chain.fold === -1) up.P = flat({ nodes: n, closed: true }, 6).map(([x, y]) => { const [rx, ry] = affApply(L, x, y); return upperPoint(chain, rx, ry); });
      const P = outside(flat(q), !q.closed); d += P ? lineD(P, q.closed) : toD([q]); return;
    }
    if (chain.fold === -1 && up?.P && hi > 0) {      // a hem, a cuff, a seam
      const U = up.P, F = flat(q, 2), vis = F.map(([x, y]) => { const [px, py] = affApply(Lp, x, y); return !inside(U, px, py); }); if (vis.every(Boolean)) { d += toD([q]); return; }
      if (q.closed) { if (vis.some(Boolean)) d += toD([q]); return; }
      let run: [number, number][] = []; F.forEach((p, k) => { if (vis[k]) run.push(p); else { if (run.length > 1) d += lineD(run, false); run = []; } }); if (run.length > 1) d += lineD(run, false); return;
    }
    d += toD([q]);
  });
  return { type: "path", d: d || "M0 0", ...(g.type === "path" && g.evenodd ? { evenodd: true } : {}) };
}
const hashGeom = (g: Geom) => hashStr(JSON.stringify(g));
/** the outline on this shape is a bend of its drawing, not a drawing of its own (also after the file was saved and opened again) */
export const isBent = (n: { geom: Geom; extra?: unknown }): boolean => { if (isSkinned(n.geom)) return true; const ex = n.extra as { skin0?: Geom; skinH?: string } | undefined; return !!ex?.skin0 && hashGeom(n.geom) === ex.skinH; };
const falloff = (soft: number, len: number) => ({ k: 2 + (1 - Math.max(0, Math.min(1, soft))) * 6, eps: Math.max(0.5, len * (0.04 + 0.2 * soft)) });
// the warp of one shape (mesh mode): its bones flattened, the falloff of skinGeom (so both modes bend the same)
export function skinWarp(Lr: Aff, Lp: Aff, bones: SkinBone[], soft: number, len: number): SkinWarp {
  const b: number[] = []; for (const q of bones) b.push(...q.D, q.h[0], q.h[1], q.t[0], q.t[1]);
  const { k, eps } = falloff(soft, len); return { kind: "skin", L: Lr, Li: affInv(Lp), b, k, eps };
}
// V3: the warp of one shape over a bone chain, with its mesh rows (zones in the shape's own units, on the axis the limb runs along)
export function bendWarp(Lr: Aff, Lp: Aff, chain: BendChain, mesh: BendMesh): BendWarp {
  const Li = affInv(Lp), Lri = affInv(Lr), c = chain.c, n = Math.floor(c.length / 10);
  const dx = c[(n - 1) * 10 + 8] - c[6], dy = c[(n - 1) * 10 + 9] - c[7], lx = Lri[0] * dx + Lri[2] * dy, ly = Lri[1] * dx + Lri[3] * dy, ax: 0 | 1 = Math.abs(lx) >= Math.abs(ly) ? 0 : 1;
  // (a limb drawn at a slant: the zone's ends cross the rows at that slant, so the dense rows reach a little further)
  const al = Math.abs(ax === 0 ? lx : ly), pad = Math.min(1, Math.abs(ax === 0 ? ly : lx) / (al || 1)) * (al / n) * 0.3;
  const zs: number[] = []; for (const p of prepare(chain).pieces) if (p.k === 2) { const a = affApply(Lri, p.A[0], p.A[1])[ax], b = affApply(Lri, p.B[0], p.B[1])[ax]; zs.push(Math.min(a, b) - pad, Math.max(a, b) + pad); }
  return { kind: "bend", L: Lr, Li, c: chain.c, z: chain.z, r: chain.r, keep: chain.keep, g: { ax, zs, bend: mesh.bend, rest: mesh.rest, across: mesh.across } };
}
// bend every shape of a part. partRest / partPose = the part node's matrix in character space (rest pose / now). Returns the changed nodes
export function skinPart(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, partId: Id, partRest: Aff, partPose: Aff, bones: SkinBone[], soft: number, chain?: BendChain, mesh: BendMesh = MESH0, outline: 0 | 1 | 2 | 3 = 0) {      // outline: 3 = this part's real outline is needed (it melts into another part, core/meltPass.ts), 2 = a sharp bend, 1 = the ✨ Smoother draws it. A gradient, a pattern, a picture only bends with the GPU way: a picture always takes it, the others up to a sharp bend
  const len = bones.reduce((a, b) => a + Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]), 0) / Math.max(1, bones.length);
  const up: { P: [number, number][] | null } = { P: null };
  const eat = (id: Id, Lr: Aff, Lp: Aff) => {
    const n = get(id); if (!n) return;
    if (n.kind === "group") { for (const c of n.children) { const q = get(c); if (q) eat(c, affMul(Lr, affOf(q.t)), affMul(Lp, affOf(q.t))); } return; }
    if (n.kind !== "shape" || (n.extra as { melt?: 1 } | undefined)?.melt) return;
    const ex = (n.extra ?? {}) as { skin0?: Geom; skinH?: string };
    // the undeformed outline: kept from before, unless the shape was changed by hand / by its view drawing since the last bend
    const base = ex.skin0 && (isSkinned(n.geom) || hashGeom(n.geom) === ex.skinH) ? ex.skin0 : n.geom;
    const ft = n.fill?.type ?? "solid"; if (skinMode.mesh && outline < (ft === "solid" ? 1 : ft === "texture" ? 3 : 2)) {      // the GPU way: the drawn outline stays, a warp says how to bend it
      const w = chain ? bendWarp(Lr, Lp, chain, mesh) : skinWarp(Lr, Lp, bones, soft, len);
      if (base === n.geom && !ex.skin0 && sameWarp(n.warp, w)) return;
      const { skin0, skinH, ...rest } = ex; void skin0; void skinH;
      put({ ...n, geom: base, warp: w, extra: (Object.keys(rest).length ? rest : undefined) as never }); return;
    }
    const out = skinGeom(base, Lr, Lp, bones, soft, len, chain, mesh, up, !n.fill);
    if (out === n.geom && ex.skin0 === base && !n.warp) return;
    const { warp, ...plain } = n; void warp;
    put({ ...plain, geom: out, extra: { ...(n.extra as object), skin0: base, skinH: hashGeom(out) } as never });
  };
  const n = get(partId); if (!n) return;
  if (n.kind === "group") { for (const c of n.children) { const q = get(c); if (q) eat(c, affMul(partRest, affOf(q.t)), affMul(partPose, affOf(q.t))); } }
  else eat(partId, partRest, partPose);
}
// undo a skin: every shape back to its undeformed outline
export function unskinPart(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, partId: Id) {
  const eat = (id: Id) => {
    const n = get(id); if (!n) return; if (n.kind === "group") { n.children.forEach(eat); return; }
    if (n.kind !== "shape") return; const ex = n.extra as { skin0?: Geom } | undefined; if (!ex?.skin0 && !n.warp) return;
    const { warp, ...plain } = n; void warp;
    if (ex?.skin0) { const { skin0, skinH, ...rest } = ex as { skin0: Geom; skinH?: string }; void skinH; put({ ...plain, geom: skin0, extra: rest as never }); } else put(plain);
  };
  eat(partId);
}

// V6b Free Bones + Spring (Cartoon Animator's Free-Bone tools and Spring editor, owner 2026-12-06: "complete the free animate, spring tool
// like cartoon animator have with all the spring preset and options").
// FREE BONES: a modifier of type "bones" on ANY target (an object, a group, a character part such as a tail or hair): a tree of bones drawn
// in the target's own space + pins (fixed areas). Every point of the art follows a blend of the nearby bones (weights from its distance to
// each bone's rest segment; pins hold their area still). A bone is posed by its keyable settings r_<id> (turn, degrees), s_<id> (length,
// 1 = rest) and x_<id> / y_<id> (move, target units) - ordinary modifier keys (anim tracks "mod:<id>", props "p.r_<id>"...), so the
// timeline, curves and copy / paste work on them as on everything else. The art is drawn on the GPU mesh (warp kind "cage", fb part).
// SPRING: spring groups on the bones (Bounciness, Speed, Gravity, Clockwise / Counterclockwise limits, Translate, Stretch, Squash; 10
// presets from stiff to rubbery, hefty to wispy) - each spring bone's tip lags behind where the keys + the target's own motion put it and
// bounces back (simulated frame by frame in world space, 4 sub-steps, cached per settings: scrub, play and export agree).
// FFD SPRING: an FFD layer's lattice points lag the same way (Spring on FFD: jelly on a jump).
import type { Id, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, affOf, type Aff } from "./geom";
import { MODK, applyPose, poseNode, rootOf, valueAt, type Key } from "./anim";
import { rigOf } from "./rig";
import type { Modifier } from "./mods";
import { skinAt } from "./skinMesh";
import type { SubMesh } from "./subdiv";

export interface FBone { id: string; n: string; par: string | null; h: [number, number]; t: [number, number]; l?: string; k?: boolean; ia?: boolean }      // P2: l = the layer that owns it (a bone character's child node), k = locked (Layer Manager); P3: ia = inactive (◉ off: it does not bend its layer)
export type FPin = [number, number] | [number, number, string] | [number, number, string, string];      // a pin; with a bone id it moves with that bone (CTA: Add Pin with a bone selected); 4th = its layer (a free pin of a bone character)
export interface FbDef { bones: FBone[]; pins: FPin[]; soft: number; sb: string[]; rb?: boolean }      // rb = a root bone BENDS along its length (CTA Single Bone Control: its base stays, the turn grows to its tip); false = it turns the art as one piece      // sb = P3 Stretch Bind: the layers that also hold on to the bone above them
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
const memo = new Map<string, unknown>();
function parsed<T>(v: unknown, d: T): T {
  if (typeof v !== "string" || !v) return d; const hit = memo.get(v); if (hit !== undefined) return hit as T;
  let out: T = d; try { out = JSON.parse(v) as T; } catch { out = d; } if (memo.size > 200) memo.clear(); memo.set(v, out); return out;
}
export function fbDef(p: Modifier["p"]): FbDef {
  const bones = parsed<FBone[]>(p.bones, []).filter((b) => b && b.id && Array.isArray(b.h) && Array.isArray(b.t)), pins = parsed<FPin[]>(p.pins, []).filter((q) => Array.isArray(q));
  return { bones, pins, soft: Math.max(0, Math.min(1, num(p.soft, 0.5))), sb: sbOf(p), rb: p.rb !== false && p.rb !== 0 };
}
// P3 (CTA Layer Manager ◇ Stretch Bind): stored on the bones modifier as a JSON list of layer ids; Auto Active Bone: p.autoAct (on unless false)
export const sbOf = (p: Modifier["p"]): string[] => parsed<string[]>(p.sb, []).filter((v) => typeof v === "string");
export const autoActOn = (p: Modifier["p"]) => p.autoAct !== false;
// 🔗 Link to › a bone (a prop in a hand): the prop layer rides that bone (it bends with it) - the bone stays in its own layer: { prop layer: bone }
export const rideOf = (p: Modifier["p"]): Record<string, string> => parsed<Record<string, string>>(p.ride, {});
const SB_ONLY = "\u0001sb";      // a skin entry kept only for a Stretch Bind (an inactive bone: it bends no layer of its own)
// parents before children (a bone whose parent is missing is a root)
export function boneOrder(bones: FBone[]): FBone[] {
  const by = new Map(bones.map((b) => [b.id, b])), out: FBone[] = [], seen = new Set<string>();
  const visit = (b: FBone, d = 0) => { if (seen.has(b.id) || d > 200) return; const P = b.par ? by.get(b.par) : undefined; if (P) visit(P, d + 1); seen.add(b.id); out.push(b); };
  bones.forEach((b) => visit(b)); return out;
}
export const connected = (b: FBone, P: FBone | undefined) => !!P && Math.hypot(b.h[0] - P.t[0], b.h[1] - P.t[1]) < 1e-3 * Math.max(1, Math.hypot(P.t[0] - P.h[0], P.t[1] - P.h[1]));

// ---------------- posing (FK) ----------------
// a bone's pose now: H / T = posed head / tip, a = posed angle, D = rest -> posed (target space). sp = spring offsets per bone
export interface BonePose { H: [number, number]; T: [number, number]; a: number; D: Aff }
export type SpringOff = Map<string, [number, number, number, number]>;      // dA (rad), length ratio, head dx, dy
export function poseFb(def: FbDef, p: Modifier["p"], sp?: SpringOff | null): Map<string, BonePose> {
  const out = new Map<string, BonePose>(), by = new Map(def.bones.map((b) => [b.id, b]));
  for (const b of boneOrder(def.bones)) { const P = b.par ? by.get(b.par) : undefined; out.set(b.id, poseOne(b, P, P ? out.get(P.id) : undefined, p, sp?.get(b.id), bendsKids(def, P, by))); }
  return out;
}
// one bone posed from its parent's pose (PP) - the FK step of poseFb (the spring stepper runs it bone by bone, parents first)
// a bending root bone (rb, see rootBend) carries the bones hanging from it along its arc: at its tip they take the arc's end direction
// (twice the bone's turn - the CTA pigeon's head tilts with the end of the neck), one hanging from its middle sits on the arc there
export const bendsKids = (def: FbDef, P: FBone | undefined, by: Map<string, FBone>) => !!def.rb && !!P && (!P.par || !by.has(P.par));
export function poseOne(b: FBone, P: FBone | undefined, PP: BonePose | undefined, p: Modifier["p"], o?: [number, number, number, number], bend?: boolean): BonePose {
  {
    const a0 = Math.atan2(b.t[1] - b.h[1], b.t[0] - b.h[0]), L0 = Math.max(1e-6, Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]));
    const pa0 = P ? Math.atan2(P.t[1] - P.h[1], P.t[0] - P.h[0]) : 0; let dAp = PP ? PP.a - pa0 : 0;
    let H: [number, number];
    if (bend && P && PP) { const r = onArc(P, PP, b.h); H = r.H; dAp = r.dA; }
    else if (P && PP && connected(b, P)) H = [PP.T[0], PP.T[1]];
    else if (P && PP) { const c = Math.cos(dAp), s = Math.sin(dAp), x = b.h[0] - P.h[0], y = b.h[1] - P.h[1]; H = [PP.H[0] + c * x - s * y, PP.H[1] + s * x + c * y]; }
    else H = [b.h[0], b.h[1]];
    H = [H[0] + num(p["x_" + b.id]) + (o?.[2] ?? 0), H[1] + num(p["y_" + b.id]) + (o?.[3] ?? 0)];
    const a = dAp + a0 + (num(p["r_" + b.id]) * Math.PI) / 180 + (o?.[0] ?? 0), len = L0 * num(p["s_" + b.id], 1) * (o?.[1] ?? 1), sc = len / L0;
    const T: [number, number] = [H[0] + Math.cos(a) * len, H[1] + Math.sin(a) * len];
    // D = T(H) R(a) Sx(sc) R(-a0) T(-h)
    const ca = Math.cos(a), sa = Math.sin(a), c0 = Math.cos(-a0), s0 = Math.sin(-a0);
    const S: Aff = [sc * c0, s0, -sc * s0, c0, 0, 0];      // Sx(sc) * R(-a0): columns
    const R: Aff = [ca, sa, -sa, ca, H[0], H[1]], M = affMul(R, S), D = affMul(M, [1, 0, 0, 1, -b.h[0], -b.h[1]]);
    return { H, T, a, D };
  }
}
// the skin data the warp blends with: 10 numbers per bone (D, rest head, rest tip) + the pins (identity, a zero-length segment);
// k = falloff power (Soft 1 = 2.5 smooth, 0 = 7 sharp), eps = softening
// ids / pars: per entry the bone (a pin: "pin" or "pin:" + its bone) and its parent - Character Mask parts bound to a bone use only theirs
export interface FbSkin { b: number[]; k: number; eps: number; ids?: string[]; pars?: string[]; lay?: string[]; mesh?: SubMesh }      // lay = per entry the layer it belongs to ("" = every layer)
export function fbSkin(def: FbDef, pose: Map<string, BonePose>, span: number): FbSkin | null {
  if (!def.bones.length) return null;
  const b: number[] = [], ids: string[] = [], pars: string[] = [], lay: string[] = [], layOf = new Map(def.bones.map((q) => [q.id, q.l ?? ""])), by = new Map(def.bones.map((q) => [q.id, q])), Lof = (q: FBone) => q.l ?? "";
  // P3 active bones (CTA ◉): an inactive bone does not bend its layer (it still poses and carries the bones below it); a layer whose bones
  // are all inactive moves stiffly with its top bone
  const live = new Set(def.bones.filter((q) => !q.ia).map(Lof)), stand = new Map<string, string>();
  for (const q of boneOrder(def.bones)) if (q.ia && !live.has(Lof(q)) && !stand.has(Lof(q))) stand.set(Lof(q), q.id);
  // P3 Stretch Bind (CTA ◇): a bound layer also holds on to the bone its top bones hang from (in the layer above): the picture stretches between
  // (its top bones pull from 30% along them, so the picture's first third blends from the bone above to its own: that band stretches)
  const sbPar = new Set<string>(), sbTop = new Set<string>(); for (const q of def.bones) if (q.par && def.sb.includes(Lof(q))) { const P = by.get(q.par); if (P && Lof(P) !== Lof(q)) { sbPar.add(P.id); sbTop.add(q.id); } }
  for (const q of def.bones) { const P = pose.get(q.id); if (!P) continue; const use = !q.ia || stand.get(Lof(q)) === q.id; if (!use && !sbPar.has(q.id)) continue;
    const h0 = sbTop.has(q.id) ? [q.h[0] + (q.t[0] - q.h[0]) * 0.3, q.h[1] + (q.t[1] - q.h[1]) * 0.3] : q.h;      // the weights only (where it pulls from); its move is the same
    if (def.rb && use && (!q.par || !by.has(q.par)) && !sbTop.has(q.id)) { rootBend(q, P, b); for (let k = 0; k <= ROOT_N; k++) { ids.push(q.id); pars.push(q.par ?? ""); lay.push(Lof(q)); } continue; }
    b.push(...P.D, h0[0], h0[1], q.t[0], q.t[1]); ids.push(q.id); pars.push(q.par ?? ""); lay.push(use ? Lof(q) : SB_ONLY); }
  for (const [x, y, bid, lid] of def.pins) { const D = (bid ? pose.get(bid)?.D : undefined) ?? [1, 0, 0, 1, 0, 0], L = bid ? layOf.get(bid) ?? "" : lid ?? ""; for (let k = 0; k < 4; k++) { b.push(...D, x, y, x, y); ids.push(bid ? "pin:" + bid : "pin"); pars.push(""); lay.push(L); } }      // a pin counts 4 x: its area stays put (or moves with its bone)
  return { b, k: 7 - def.soft * 4.5, eps: Math.max(1e-3, span * 0.01), ids, pars, lay };
}
// (owner 2026-12-20, CTA pigeon: "they just added one long and one small bone and their pigeon is working") a ROOT bone BENDS the art -
// CTA's Single Bone Control, matched frame by frame on the pigeon of the CTA video: the base keeps its place AND its direction (the feet
// stay planted, not turned), the body follows one smooth circular arc that leaves the base in the rest direction and ends exactly at the
// posed tip (where the head was dragged); the arc's length is the body's new length (dragged closer = it squashes, further = it stretches),
// and the width across the arc stays (the back bulges out instead of shearing). Done as ROOT_N short pieces along the rest bone, each
// mapping its rest piece onto its piece of the arc (rotation + stretch along it, joints meet exactly), plus the base held still; the skin
// blends between them. The bones hanging from the tip carry on from the posed tip as before.
const ROOT_N = 16;
export function rootArc(q: FBone, P: BonePose): (u: number) => [number, number] {
  const a0 = Math.atan2(q.t[1] - q.h[1], q.t[0] - q.h[0]), cx = P.T[0] - P.H[0], cy = P.T[1] - P.H[1], cl = Math.hypot(cx, cy);
  const dl = wrapR(Math.atan2(cy, cx) - a0), e0 = [Math.cos(a0), Math.sin(a0)], n0 = [-Math.sin(a0), Math.cos(a0)];
  if (Math.abs(dl) < 1e-4 || cl < 1e-9) return (u) => [P.H[0] + cx * u, P.H[1] + cy * u];
  const R = cl / (2 * Math.sin(dl)), Th = 2 * dl;
  return (u) => { const s = Math.sin(Th * u), c = 1 - Math.cos(Th * u); return [P.H[0] + R * (s * e0[0] + c * n0[0]), P.H[1] + R * (s * e0[1] + c * n0[1])]; };
}
// where a rest point x (a child bone's head) goes on a bending root bone q posed P: on the arc at its place along the bone, turned with the
// arc there; before the base it stays (moves with the base), past the tip it goes rigidly with the tip's end direction
export function onArc(q: FBone, P: BonePose, x: [number, number]): { H: [number, number]; dA: number } {
  const a0 = Math.atan2(q.t[1] - q.h[1], q.t[0] - q.h[0]), L0 = Math.max(1e-6, Math.hypot(q.t[0] - q.h[0], q.t[1] - q.h[1])), ex = Math.cos(a0), ey = Math.sin(a0);
  const dl = wrapR(Math.atan2(P.T[1] - P.H[1], P.T[0] - P.H[0]) - a0), rx = x[0] - q.h[0], ry = x[1] - q.h[1], along = rx * ex + ry * ey, side = -rx * ey + ry * ex;
  const u = Math.max(0, Math.min(1, along / L0)), C = rootArc(q, P)(u), th = 2 * dl * u, rest = along - u * L0, a = a0 + th, ca = Math.cos(a), sa = Math.sin(a);
  return { H: [C[0] + ca * rest - sa * side, C[1] + sa * rest + ca * side], dA: th };
}
function rootBend(q: FBone, P: BonePose, b: number[]) {
  const a0 = Math.atan2(q.t[1] - q.h[1], q.t[0] - q.h[0]), L0 = Math.max(1e-6, Math.hypot(q.t[0] - q.h[0], q.t[1] - q.h[1])), C = rootArc(q, P), c0 = Math.cos(-a0), s0 = Math.sin(-a0);
  const pt = (u: number): [number, number] => [q.h[0] + (q.t[0] - q.h[0]) * u, q.h[1] + (q.t[1] - q.h[1]) * u];
  const piece = (u0: number, u1: number): Aff => { const A = C(u0), B = C(u1), th = Math.atan2(B[1] - A[1], B[0] - A[0]), k = Math.hypot(B[0] - A[0], B[1] - A[1]) / (L0 * (u1 - u0)), p0 = pt(u0), ca = Math.cos(th), sa = Math.sin(th);
    return affMul(affMul([ca, sa, -sa, ca, A[0], A[1]], [k * c0, s0, -k * s0, c0, 0, 0]), [1, 0, 0, 1, -p0[0], -p0[1]]); };
  { const h = pt(0); b.push(1, 0, 0, 1, P.H[0] - q.h[0], P.H[1] - q.h[1], h[0], h[1], h[0], h[1]); }      // its base: still, not turned (moved only when the whole bone moves)
  for (let i = 0; i < ROOT_N; i++) { const u0 = i / ROOT_N, u1 = (i + 1) / ROOT_N, h = pt(u0), t = pt(u1); b.push(...piece(u0, u1), h[0], h[1], t[0], t[1]); }
}
const wrapR = (d: number) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
// Subdivision density (owner 2026-12-20 "density level needs to be high quality, ours has a fixed value"): 1..10 (was 3 steps: Low /
// Medium / High). Files saved before (p.dv not 2) hold 1..3: read as 3 / 6 / 9
export const normDens = (p: Modifier["p"], d: unknown): number => { const v = num(d, NaN); if (!Number.isFinite(v)) return 6; return Math.max(1, Math.min(10, p.dv === 2 ? v : v <= 3 ? v * 3 : v)); };
// Character Mask (owner 2026-12-09): a part cut from a picture follows only the bone it is bound to (and the bones below it): only = those
// bones; not = every bone except those (the rest of the picture once its parts are bound). Pins go with their bone; a free pin stays
// with "not" (the picture). Nothing left = the part does not bend (null).
// P2 (CTA layers): layer = a bone character's layer bends ONLY by the bones (and pins) of that layer - not by their children in other layers
export interface SkinBind { only?: string[]; not?: string[]; layer?: string; q?: number; also?: string[] }      // q = this layer's own Subdivision density (Affect All Layers off); also = P3 Stretch Bind: the bones above it it holds on to
const bindCache = new WeakMap<object, Map<string, FbSkin | null>>();
export function restrictSkin<T extends FbSkin>(sk: T, bind: SkinBind | undefined | null): T | null {
  if (!bind || (!bind.only?.length && !bind.not?.length && bind.layer === undefined) || !sk.ids) return sk;
  const key = JSON.stringify(bind); let m = bindCache.get(sk); if (!m) bindCache.set(sk, (m = new Map()));
  if (m.has(key)) return m.get(key) as T | null;
  const ids = sk.ids, pars = sk.pars ?? [], parOf = new Map<string, string>(); ids.forEach((id, i) => { if (!id.startsWith("pin")) parOf.set(id, pars[i]); });
  const under = (id: string, roots: string[]) => { let q: string | undefined = id, d = 0; while (q && d++ < 300) { if (roots.includes(q)) return true; q = parOf.get(q); } return false; };
  const keep = (id: string, i: number) => { if (bind.layer !== undefined) { const L = sk.lay?.[i] ?? ""; return L === bind.layer || L === "" || !!bind.also?.includes(id); }
    const bone = id.startsWith("pin") ? id.slice(4) : id; if (bind.only?.length) return !!bone && under(bone, bind.only); return bone ? !under(bone, bind.not!) : true; };
  const b: number[] = [], ni: string[] = [], np: string[] = [], nl: string[] = [];
  ids.forEach((id, i) => { if (keep(id, i)) { b.push(...sk.b.slice(i * 10, i * 10 + 10)); ni.push(id); np.push(pars[i] ?? ""); nl.push(sk.lay?.[i] ?? ""); } });
  const out = b.length ? ({ ...sk, b, ids: ni, pars: np, lay: nl, ...(bind.q ? { q: bind.q } : {}) } as T) : null; m.set(key, out); return out;
}
// ---------------- Subdivision (CTA "Smoothing with Subdivisions", owner 2026-12-10) ----------------
// per layer: d = Density 1..10 (the bend mesh; 1..3 in files before 2026-12-20, read as 3 / 6 / 9), a = Area (mask: the mesh hugs the picture / shape, full: the whole box), e = Expand (the
// mesh's edge pushed out past the picture's edge, 0..10), g = Alignment (how closely the edge follows the outline, 0..10). "*" = every
// layer; a layer's own values win (set with Affect All Layers off). Stored as JSON in p.wf; p.density stays the "*" density.
export interface WfSet { d: number; a: "mask" | "full"; e: number; g: number }
const wfAll = (p: Modifier["p"]): Record<string, Partial<WfSet>> => parsed<Record<string, Partial<WfSet>>>(p.wf, {});
export const wfOwn = (p: Modifier["p"], layer: string): Partial<WfSet> | undefined => wfAll(p)[layer];
export function wfOf(p: Modifier["p"], layer?: string | null): WfSet {
  const all = wfAll(p), star = all["*"] ?? {}, own = layer ? all[layer] ?? {} : {}, base: WfSet = { a: "mask", e: 2, g: 5, ...star, d: normDens(p, star.d ?? p.density ?? 6) };
  return { ...base, ...own, d: own.d !== undefined ? normDens(p, own.d) : base.d };
}
// change settings: every layer (Affect All Layers on: their own values of these settings are dropped) or one layer
export function wfPatch(p: Modifier["p"], layer: string | null, patch: Partial<WfSet>, everyLayer: boolean): Modifier["p"] {
  const all = JSON.parse(JSON.stringify(wfAll(p))) as Record<string, Partial<WfSet>>;
  if (p.dv !== 2) for (const k of Object.keys(all)) if (all[k].d !== undefined) all[k].d = normDens(p, all[k].d);      // the old 1..3 values -> 1..10 (once)
  const dv = { dv: 2, ...(p.dv !== 2 && p.density !== undefined ? { density: normDens(p, p.density) } : {}) };
  if (everyLayer || !layer) { all["*"] = { ...(all["*"] ?? {}), ...patch }; for (const k of Object.keys(all)) if (k !== "*") { for (const q of Object.keys(patch)) delete (all[k] as Record<string, unknown>)[q]; if (!Object.keys(all[k]).length) delete all[k]; }
    return { wf: JSON.stringify(all), ...dv, ...(patch.d !== undefined ? { density: patch.d } : {}) }; }
  all[layer] = { ...(all[layer] ?? {}), ...patch }; return { wf: JSON.stringify(all), ...dv };
}
// ---------------- P2: bone characters (Cartoon Animator: a character is made of layers, each layer owns its bones) ----------------
// a bone character = a group marked extra.bchar (Make Bone Character); its children are its layers. Any other object with bones is a
// one-layer character by itself.
export const isBoneChar = (n: SceneNode | undefined): boolean => n?.kind === "group" && !!(n.extra as { bchar?: boolean } | undefined)?.bchar;
// the bone character an object is (or is inside): the nearest one up the parents
export function charOf(s: Scene, id: Id | null | undefined): Id | null { let n = id ? s.nodes[id] : undefined, d = 0; while (n && d++ < 999) { if (isBoneChar(n)) return n.id; n = n.parent ? s.nodes[n.parent] : undefined; } return null; }
// the layer of a character an object belongs to: the character's child it is inside (null = the character itself / not inside)
export function layerOf(s: Scene, charId: Id, id: Id | null | undefined): Id | null { let n = id ? s.nodes[id] : undefined, d = 0; while (n && d++ < 999) { if (n.parent === charId) return n.id; n = n.parent ? s.nodes[n.parent] : undefined; } return null; }
// how a shape inside a bones target is bound: a bone character's layer = only its own bones; else a Character Mask part's binding
export function skinBindFor(s: Scene, target: Id, id: Id, extra: unknown, sk: FbSkin | null | undefined): SkinBind | undefined {
  if (sk?.lay?.some(Boolean) && isBoneChar(s.nodes[target])) { const L = layerOf(s, target, id); if (L) { const m = (s.mods ?? []).find((q) => q.type === "bones" && q.targets[0] === target), d0 = m ? wfOwn(m.p, L)?.d : undefined, d = d0 !== undefined && m ? normDens(m.p, d0) : undefined;
    const also = m && sbOf(m.p).includes(L) ? sbParents(sk, L) : [], rb = m ? rideOf(m.p)[L] : undefined; if (rb) also.push(rb);
    return { layer: L, ...(d ? { q: d } : {}), ...(also.length ? { also } : {}) }; } }
  return (extra as { fbBind?: SkinBind } | undefined)?.fbBind;
}
// the bones (in other layers) that layer L's top bones hang from - the ones a Stretch Bind holds on to
export function sbParents(sk: FbSkin, L: string): string[] {
  const ids = sk.ids ?? [], pars = sk.pars ?? [], lay = sk.lay ?? [], out: string[] = [];
  ids.forEach((id, i) => { const p = pars[i]; if (lay[i] !== L || !p || id.startsWith("pin") || out.includes(p)) return; const j = ids.indexOf(p); if (j >= 0 && lay[j] !== L) out.push(p); });
  return out;
}
export const skinPoint = (sk: FbSkin, x: number, y: number): [number, number] => skinAt(sk, x, y);      // owner 2026-12-11: core/skinFast (same result, faster); 2026-12-20: through the layer's Subdivision mesh
// the layer's Subdivision mesh (built from its pixels: render/layerEdge registers it - needs a canvas, so tests run without it)
export type MeshHook = (s: Scene, target: Id, layer: Id, ws: WfSet) => SubMesh | null;
let meshHook: MeshHook | null = null;
export const setMeshHook = (f: MeshHook | null) => { meshHook = f; };
const lsCache = new WeakMap<object, Map<SubMesh, FbSkin>>();
// the skin one shape / layer bends by: its own bones (restrictSkin + skinBindFor) and its layer's Subdivision mesh
export function layerSkin(s: Scene, target: Id, id: Id, extra: unknown, fb: FbSkin | null | undefined): FbSkin | null {
  if (!fb) return null; const bind = skinBindFor(s, target, id, extra, fb), sk = restrictSkin(fb, bind); if (!sk || !meshHook || bind?.only?.length || bind?.not?.length) return sk;      // a Character Mask part: the plain skin
  const T = s.nodes[target], char = isBoneChar(T), layer = char ? bind?.layer ?? layerOf(s, target, id) : target; if (!layer) return sk;
  const m = (s.mods ?? []).find((q) => q.type === "bones" && q.targets[0] === target); if (!m) return sk;
  const mesh = meshHook(s, target, layer, wfOf(m.p, char ? layer : null)); if (!mesh) return sk;
  let c = lsCache.get(sk); if (!c) lsCache.set(sk, (c = new Map())); let o = c.get(mesh); if (!o) { o = { ...sk, mesh }; c.set(mesh, o); } return o;
}

// ---------------- spring ----------------
export interface SpringSet { bounce: number; speed: number; gravity: number; cw: number; ccw: number; translate: boolean; stretch: number; squash: number }
export interface SpringGroup extends SpringSet { id: string; name: string; bones: string[]; preset?: string; color?: string }      // color = the group's swatch (CTA: red Default group)
export const GROUP_COLORS = ["#ff3b30", "#2f6fd0", "#2fb35a", "#ff9f0a", "#af52de", "#00b3c7", "#ff375f", "#8e8e93"];
// 10 presets, stiff -> rubbery, hefty -> wispy (Bounciness 0..100, Speed 0..100, Gravity -100..100, limits 0..180 deg, Stretch / Squash 0..100 %)
// Cartoon Animator's Spring Editor presets (owner 2026-12-09: "exactly the same, with its presets"): Default, Rubbery, Smooth, Fast, Slow,
// Stiff, Weighted, Light, Stretchy, Squashy (Bounciness 0..100, Speed 0..100, Gravity -100..100, Limit Angle 0..180 deg, Translate +
// Stretch / Squash 0..100 %)
export const SPRING_PRESETS: { id: string; name: string; note: string; s: SpringSet }[] = [
  { id: "default", name: "Default", note: "a natural follow-through", s: { bounce: 50, speed: 50, gravity: 0, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "rubbery", name: "Rubbery", note: "wobbles and stretches like rubber", s: { bounce: 80, speed: 40, gravity: 0, cw: 180, ccw: 180, translate: true, stretch: 35, squash: 30 } },
  { id: "smooth", name: "Smooth", note: "soft, one slow swing, no wobble", s: { bounce: 15, speed: 30, gravity: 0, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "fast", name: "Fast", note: "quick, small wobbles", s: { bounce: 50, speed: 85, gravity: 0, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "slow", name: "Slow", note: "big lazy swings", s: { bounce: 55, speed: 18, gravity: 0, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "stiff", name: "Stiff", note: "barely moves, snaps back", s: { bounce: 10, speed: 90, gravity: 0, cw: 30, ccw: 30, translate: false, stretch: 0, squash: 0 } },
  { id: "weighted", name: "Weighted", note: "heavy: droops and swings slowly", s: { bounce: 30, speed: 30, gravity: 60, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "light", name: "Light", note: "light, quick flutter that floats", s: { bounce: 65, speed: 70, gravity: -10, cw: 180, ccw: 180, translate: false, stretch: 0, squash: 0 } },
  { id: "stretchy", name: "Stretchy", note: "the bones stretch as they follow", s: { bounce: 60, speed: 45, gravity: 0, cw: 180, ccw: 180, translate: true, stretch: 60, squash: 10 } },
  { id: "squashy", name: "Squashy", note: "the bones squash as they follow", s: { bounce: 60, speed: 45, gravity: 0, cw: 180, ccw: 180, translate: true, stretch: 10, squash: 60 } },
];
// the FFD Editor's lattice Spring keeps its own 10 (jelly, hefty, floppy... - that one bends a lattice, not bones)
export const LATTICE_SPRING_PRESETS: { id: string; name: string; note: string; s: SpringSet }[] = [
  { id: "stiff", name: "Stiff", note: "barely moves, snaps back (antenna, stiff hat)", s: { bounce: 10, speed: 90, gravity: 0, cw: 25, ccw: 25, translate: false, stretch: 0, squash: 0 } },
  { id: "firm", name: "Firm", note: "a short follow-through (ears, short hair)", s: { bounce: 30, speed: 70, gravity: 10, cw: 45, ccw: 45, translate: false, stretch: 0, squash: 0 } },
  { id: "default", name: "Default", note: "a natural swing (tail, ponytail)", s: { bounce: 50, speed: 50, gravity: 20, cw: 70, ccw: 70, translate: false, stretch: 0, squash: 0 } },
  { id: "bouncy", name: "Bouncy", note: "bounces several times (spring toy, antenna ball)", s: { bounce: 85, speed: 65, gravity: 10, cw: 80, ccw: 80, translate: false, stretch: 10, squash: 10 } },
  { id: "rubbery", name: "Rubbery", note: "stretches and wobbles (rubber arm, noodle)", s: { bounce: 75, speed: 40, gravity: 15, cw: 120, ccw: 120, translate: false, stretch: 45, squash: 35 } },
  { id: "jelly", name: "Jelly", note: "soft, squashes and stretches (jelly, belly, slime)", s: { bounce: 90, speed: 35, gravity: 5, cw: 60, ccw: 60, translate: true, stretch: 35, squash: 35 } },
  { id: "heavy", name: "Hefty", note: "heavy, slow, droops (thick tail, sack, trunk)", s: { bounce: 25, speed: 20, gravity: 60, cw: 90, ccw: 90, translate: false, stretch: 5, squash: 5 } },
  { id: "floppy", name: "Floppy", note: "loose and droopy (long ears, sleeve, sock)", s: { bounce: 35, speed: 30, gravity: 70, cw: 150, ccw: 150, translate: false, stretch: 0, squash: 0 } },
  { id: "light", name: "Light", note: "light, quick flutter (ribbon, flag, cape)", s: { bounce: 60, speed: 75, gravity: 5, cw: 140, ccw: 140, translate: false, stretch: 0, squash: 0 } },
  { id: "wispy", name: "Wispy", note: "drifts and floats (feather, smoke, hair strands)", s: { bounce: 70, speed: 25, gravity: -15, cw: 170, ccw: 170, translate: false, stretch: 15, squash: 5 } },
];
export const springOf = (id: string): SpringSet => ({ ...(SPRING_PRESETS.find((q) => q.id === id) ?? SPRING_PRESETS[0]).s });
export const latticeSpringOf = (id: string): SpringSet => ({ ...(LATTICE_SPRING_PRESETS.find((q) => q.id === id) ?? LATTICE_SPRING_PRESETS[2]).s });
export function springGroups(p: Modifier["p"]): SpringGroup[] { return parsed<SpringGroup[]>(p.spr, []).filter((g) => g && Array.isArray(g.bones)); }
// the physics constants of a setting: w = angular frequency (1/s), z = damping ratio, g = gravity (bone lengths / s^2: a short strand and a
// long tail droop by the same angle)
export const physOf = (s: SpringSet) => ({ w: 2 * Math.PI * (0.35 + (Math.max(0, Math.min(100, s.speed)) / 100) * 5.6), z: 0.95 - (Math.max(0, Math.min(100, s.bounce)) / 100) * 0.9, g: (Math.max(-100, Math.min(100, s.gravity)) / 100) * 60 });
const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// the target's world matrix at frame k (keys of the target and its parents; no camera)
export function worldAt(s: Scene, id: Id, k: number): Aff {
  let n: SceneNode | undefined = s.nodes[id], m: Aff = [1, 0, 0, 1, 0, 0], d = 0;
  while (n && d++ < 999) { m = affMul(affOf(poseNode(s, n, k).t), m); n = n.parent ? s.nodes[n.parent] : undefined; }
  return m;
}
// owner 2026-12-19 ("add spring on the clothes of a character that already has bones and a walk"): bones on a PART of a rigged
// character - the part is placed by the rig's bones (the walk clip, the pose keys), not by keys of its own, so the springs read where
// the posed scene puts it (applyPose of that character alone, per frame of the sim)
const inRig = (s: Scene, id: Id): boolean => { for (let n = s.nodes[s.nodes[id]?.parent ?? ""], d = 0; n && d++ < 999; n = n.parent ? s.nodes[n.parent] : undefined!) if (rigOf(n)) return true; return false; };
// the posed character per frame is shared by all its springs (and the warm-up steps at frame 0): one applyPose per frame, not per spring
const posedCache = new WeakMap<object, Map<string, Scene>>();
function posedAt(s: Scene, root: Id, k: number): Scene {
  const A = s.anim ?? NOANIM; let m = posedCache.get(A); if (!m) posedCache.set(A, (m = new Map()));
  const key = root + "|" + k; let P = m.get(key); if (!P) { if (m.size > 600) m.clear(); P = applyPose(s, k, new Set([root])); m.set(key, P); }
  return P;
}
export function springWorldAt(s: Scene, id: Id, k: number): Aff {
  if (!inRig(s, id)) return worldAt(s, id, k);
  const P = posedAt(s, rootOf(s, id), k); let n: SceneNode | undefined = P.nodes[id], m: Aff = [1, 0, 0, 1, 0, 0], d = 0;
  while (n && d++ < 999) { m = affMul(affOf(n.t), m); n = n.parent ? P.nodes[n.parent] : undefined; }
  return m;
}
// owner 2026-12-10 (the timeline showed "? turn" rows): the keys of bones that are gone go with them
export function pruneBoneKeys(s: Scene, modId: string, bones: FBone[]): Scene {
  const tr = s.anim?.tracks[MODK + modId]; if (!tr) return s; const ids = new Set(bones.map((b) => b.id)), nt: typeof tr = {}; let gone = false;
  for (const k in tr) { const mm = /^p\.[rsxy]_(.+)$/.exec(k); if (mm && !ids.has(mm[1])) { gone = true; continue; } nt[k] = tr[k]; }
  return gone ? { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [MODK + modId]: nt } } } : s;
}
// a modifier's settings at frame k (its keyed settings applied)
export function modPAt(s: Scene, m: Modifier, k: number): Modifier["p"] {
  const tr = s.anim?.tracks[MODK + m.id]; if (!tr) return m.p; const p = { ...m.p };
  for (const key in tr) { const v = valueAt(tr[key], k); if (v !== undefined) p[key.slice(2)] = v; }
  return p;
}
// the cache key: the settings that do not change frame to frame + the keys + the target chain (WeakMap on the anim object)
const simCache = new WeakMap<object, Map<string, { out: Map<string, Float32Array>; n: number }>>();
const NOANIM = {};
function cacheFor(s: Scene, key: string, frames: number, run: () => Map<string, Float32Array>) {
  let m = simCache.get(s.anim ?? NOANIM); if (!m) simCache.set(s.anim ?? NOANIM, (m = new Map()));
  let hit = m.get(key); if (!hit || hit.n < frames) { if (m.size > 40) m.clear(); hit = { out: run(), n: frames }; m.set(key, hit); }
  return hit.out;
}
// owner 2026-12-10 (playback at 3 fps): the posed scene carries this frame's keyed values - they must not be in the key (the keys are, via
// the anim object the cache hangs on), or every frame re-simulated every frame
const chainKey = (s: Scene, id: Id) => { const ids: unknown[] = [], rigd = inRig(s, id); let n: SceneNode | undefined = s.nodes[id], d = 0; while (n && d++ < 99) { const tr = s.anim?.tracks[n.id]; if (rigd && inRig(s, n.id)) { ids.push(n.id); n = n.parent ? s.nodes[n.parent] : undefined; continue; } if (rigd && rigOf(n)) { ids.push(n.id, n.t.rot); n = n.parent ? s.nodes[n.parent] : undefined; continue; } ids.push(n.id, tr ? Object.entries(n.t).filter(([k]) => !tr["t." + k]?.length) : n.t); n = n.parent ? s.nodes[n.parent] : undefined; } return JSON.stringify(ids); };
const staticP = (p: Modifier["p"], s?: Scene, mid?: string) => { const tr = mid ? s?.anim?.tracks[MODK + mid] : undefined; return JSON.stringify(Object.entries(p).filter(([k]) => !/^(r|s|x|y)_/.test(k) && k !== "intensity" && !tr?.["p." + k]?.length)); };

// one step of every spring bone: the bones' world matrix W now and the settings p now -> the spring offsets (per bone [dA, length ratio,
// head dx, dy]); the state (tips / heads in world space) lives in the closure. The timeline sim steps it frame by frame; the Spring
// Editor's live Preview steps it with the object where your drag puts it (owner 2026-12-09: drag it, see the springs react)
export function springStepper(def: FbDef, groups: SpringGroup[]): (W: Aff, p: Modifier["p"], warm: boolean, fps: number) => SpringOff {
  const gOf = new Map<string, SpringGroup>(); for (const g of groups) for (const b of g.bones) gOf.set(b, g);
  const order = boneOrder(def.bones), by = new Map(def.bones.map((b) => [b.id, b])), SUB = 4;
  const st = new Map<string, { p: [number, number]; q: [number, number]; hp: [number, number]; hq: [number, number] }>();      // tip now / before, head now / before (world)
  return (W, p, warm, fps) => {
    const Wi = affInv(W), dt = 1 / fps / SUB; let last: SpringOff = new Map();

      for (let sub = 0; sub < (warm ? 1 : SUB); sub++) {
        const off: SpringOff = new Map(), posed = new Map<string, BonePose>();      // owner 2026-12-10 (playback crawled): each bone posed once per step, from its parent's sprung pose
        for (const b of order) {
          const P = b.par ? by.get(b.par) : undefined, PP = P ? posed.get(P.id) : undefined, g = gOf.get(b.id);
          const bk = bendsKids(def, P, by);
          if (!g) { posed.set(b.id, poseOne(b, P, PP, p, undefined, bk)); continue; }
          const pose = poseOne(b, P, PP, p, undefined, bk);      // driven by its (sprung) parents
          const Hd = affApply(W, pose.H[0], pose.H[1]), Td = affApply(W, pose.T[0], pose.T[1]), ad = Math.atan2(Td[1] - Hd[1], Td[0] - Hd[0]), Ld = Math.hypot(Td[0] - Hd[0], Td[1] - Hd[1]);
          let S = st.get(b.id); if (!S) { S = { p: [Td[0], Td[1]], q: [Td[0], Td[1]], hp: [Hd[0], Hd[1]], hq: [Hd[0], Hd[1]] }; st.set(b.id, S); }
          const ph = physOf(g), damp = Math.min(0.9, 2 * ph.z * ph.w * dt), w2 = ph.w * ph.w * dt * dt, gy = ph.g * Ld * dt * dt;
          // the head: fixed to where the keys put it, or (Translate) on its own spring
          let H: [number, number] = [Hd[0], Hd[1]];
          if (g.translate) { const hx = S.hp[0] + (S.hp[0] - S.hq[0]) * (1 - damp) + w2 * (Hd[0] - S.hp[0]), hy = S.hp[1] + (S.hp[1] - S.hq[1]) * (1 - damp) + w2 * (Hd[1] - S.hp[1]) + gy * 0.3; S.hq = S.hp; S.hp = [hx, hy]; H = [hx, hy]; }
          // the tip (Verlet): pulled to where the keys put it, damped, gravity; then the limits (angle from the keyed direction, length)
          let tx = S.p[0] + (S.p[0] - S.q[0]) * (1 - damp) + w2 * (Td[0] - S.p[0]), ty = S.p[1] + (S.p[1] - S.q[1]) * (1 - damp) + w2 * (Td[1] - S.p[1]) + gy;
          let rel = wrap(Math.atan2(ty - H[1], tx - H[0]) - ad); rel = Math.max((-g.ccw * Math.PI) / 180, Math.min((g.cw * Math.PI) / 180, rel));
          const L = Math.max(Ld * (1 - g.squash / 100), Math.min(Ld * (1 + g.stretch / 100), Math.hypot(tx - H[0], ty - H[1]))), a = ad + rel;
          tx = H[0] + Math.cos(a) * L; ty = H[1] + Math.sin(a) * L; S.q = S.p; S.p = [tx, ty];
          if (warm) S.q = S.p;
          const h0 = affApply(Wi, Hd[0], Hd[1]), h1 = affApply(Wi, H[0], H[1]);
          off.set(b.id, [rel, Ld > 1e-9 ? L / Ld : 1, h1[0] - h0[0], h1[1] - h0[1]]); posed.set(b.id, poseOne(b, P, PP, p, off.get(b.id), bk));
        }
        last = off;
      }
    return last;
  };
}
// simulate the spring groups of a free-bones modifier over frames 0..N: per spring bone per frame [dA, len ratio, head dx, dy]
export function springSim(s: Scene, m: Modifier, N: number, fps: number): Map<string, Float32Array> {
  const target = m.targets[0], key = m.id + "|" + staticP(m.p, s, m.id) + "|" + chainKey(s, target) + "|" + fps;
  return cacheFor(s, key, N, () => {
    const def = fbDef(m.p), groups = springGroups(m.p).filter((g) => g.bones.length), out = new Map<string, Float32Array>(); if (!groups.length || !def.bones.length) return out;
    // P4 spring on / off keys (CTA): off = the springs let go - the bones ease back onto their keyed pose (about 6 frames); on again = a
    // fresh spring from where the bones are then (no jump; gravity sags in as it would)
    let stepper = springStepper(def, groups), was = true, last: SpringOff = new Map();
    const step = (k: number, warm: boolean) => { const pk = modPAt(s, m, k), on = sprOnV(pk.sprOn);
      if (!on) { const off: SpringOff = new Map(); for (const id of out.keys()) { const v = last.get(id) ?? [0, 1, 0, 0]; off.set(id, [v[0] * 0.55, 1 + (v[1] - 1) * 0.55, v[2] * 0.55, v[3] * 0.55]); } last = off; was = false; for (const [id, v] of off) out.get(id)!.set(v, k * 4); return; }
      if (!was) { stepper = springStepper(def, groups); was = true; }
      const off = stepper(springWorldAt(s, target, k), pk, warm, fps); last = off; for (const [id, v] of off) out.get(id)!.set(v, k * 4); };
    for (const b of boneOrder(def.bones)) if (groups.some((g) => g.bones.includes(b.id))) out.set(b.id, new Float32Array((N + 1) * 4));
    for (let i = 0; i < 2 * fps; i++) step(0, true);      // settle at the first pose (gravity droop) before frame 0
    for (let k = 0; k <= N; k++) step(k, false);
    return out;
  });
}
// the spring offsets at frame f (between whole frames: blended)
// P4: springs on / off (p.sprOn: true / false, or 1 / 0 from its hold keys); keyed = the timeline turns them on and off
export const sprOnV = (v: unknown) => !(v === false || v === 0 || v === "0");
export const sprKeyed = (s: Scene, m: Modifier) => !!s.anim?.tracks[MODK + m.id]?.["p.sprOn"]?.length;
export const LIVE_SPRING = new Map<string, SpringOff>();      // the Spring Editor's live Preview: modifier id -> the offsets now
export function springAt(s: Scene, m: Modifier, f: number, fps: number): SpringOff | null {
  const live = LIVE_SPRING.get(m.id); if (live) return live;
  if (!springGroups(m.p).some((g) => g.bones.length) || (!sprKeyed(s, m) && !sprOnV(m.p.sprOn))) return null;      // keyed on / off: the sim eases out / in
  const N = Math.max(1, Math.ceil(Math.max(f, s.anim?.frames ?? 0))), sim = springSim(s, m, N, fps), out: SpringOff = new Map(), i0 = Math.max(0, Math.min(N, Math.floor(f))), i1 = Math.min(N, i0 + 1), t = Math.max(0, Math.min(1, f - i0));
  for (const [id, a] of sim) { const v = (j: number) => a[i0 * 4 + j] * (1 - t) + a[i1 * 4 + j] * t; out.set(id, [v(0), v(1), v(2), v(3)]); }
  return out;
}

// ---------------- Bake (owner 2026-12-11: "is there a way to bake it") ----------------
// The springs' motion becomes ordinary bone keys, one per frame (turn / length / move of each spring bone = its keys + the spring's
// offset - exact, as poseOne adds them), and the springs switch off. What the keys were before (and the on / off keys) is kept in
// p.baked, so Unbake gives the live springs back - after saving and reopening too.
export const isBaked = (p: Modifier["p"]) => typeof p.baked === "string" && p.baked.length > 0;
export function bakeSprings(s: Scene, modId: string): Scene {
  const m = (s.mods ?? []).find((q) => q.id === modId); if (!m || !s.anim || isBaked(m.p)) return s;
  const fps = s.anim.fps ?? 24, N = Math.max(1, s.anim.frames ?? 0), sim = springSim(s, m, N, fps); if (!sim.size) return s;
  const id = MODK + m.id, tr0 = s.anim.tracks[id] ?? {}, tr: Record<string, Key[]> = { ...tr0 }, kept: Record<string, Key[] | null> = {};
  const P: Modifier["p"][] = []; for (let f = 0; f <= N; f++) P.push(modPAt(s, m, f));
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  for (const [bid, a] of sim) {
    const put = (k: string, val: (f: number) => number, same: (f: number) => boolean) => {
      const key = "p." + k + bid; if (!tr0[key]?.length && Array.from({ length: N + 1 }, (_, f) => f).every(same)) return;      // nothing to bake (no spring move there, no keys)
      kept[key] = tr0[key] ?? null; tr[key] = Array.from({ length: N + 1 }, (_, f) => ({ f, v: r3(val(f)), i: "linear", o: "linear" }) as Key);
    };
    put("r_", (f) => num(P[f]["r_" + bid]) + (a[f * 4] * 180) / Math.PI, (f) => Math.abs(a[f * 4]) < 1e-6);
    put("s_", (f) => num(P[f]["s_" + bid], 1) * a[f * 4 + 1], (f) => Math.abs(a[f * 4 + 1] - 1) < 1e-6);
    put("x_", (f) => num(P[f]["x_" + bid]) + a[f * 4 + 2], (f) => Math.abs(a[f * 4 + 2]) < 1e-6);
    put("y_", (f) => num(P[f]["y_" + bid]) + a[f * 4 + 3], (f) => Math.abs(a[f * 4 + 3]) < 1e-6);
  }
  kept["p.sprOn"] = tr0["p.sprOn"] ?? null; delete tr["p.sprOn"];
  const baked = JSON.stringify({ tracks: kept, sprOn: m.p.sprOn ?? true, frames: N });
  return { ...s, anim: { ...s.anim, tracks: { ...s.anim.tracks, [id]: tr } }, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p: { ...q.p, sprOn: false, baked } } : q)) };
}
export function unbakeSprings(s: Scene, modId: string): Scene {
  const m = (s.mods ?? []).find((q) => q.id === modId); if (!m || !isBaked(m.p)) return s;
  const B = parsed<{ tracks: Record<string, Key[] | null>; sprOn: boolean | number }>(m.p.baked, { tracks: {}, sprOn: true }), id = MODK + m.id, tr = { ...(s.anim?.tracks[id] ?? {}) };
  for (const [k, v] of Object.entries(B.tracks)) { if (v && v.length) tr[k] = v; else delete tr[k]; }
  const p = { ...m.p, sprOn: B.sprOn } as Modifier["p"]; delete p.baked;
  return { ...s, anim: s.anim ? { ...s.anim, tracks: { ...s.anim.tracks, [id]: tr } } : s.anim, mods: (s.mods ?? []).map((q) => (q.id === m.id ? { ...q, p } : q)) };
}

// ---------------- spring on FFD ----------------
// per FFD layer: sprOn, sprPreset / sprB / sprS / sprG (Bounciness, Speed, Gravity), sprAnchor (bottom / top / left / right / centre /
// none: that side stays, the far side lags most), sprK (strength 0..2). The lattice points of the layer's grid lag in world space.
export interface FfdSpring { on: boolean; s: SpringSet; anchor: string; k: number }
export function ffdSpringOf(p: Modifier["p"]): FfdSpring | null {
  if (p.sprOn !== true && p.sprOn !== 1 && p.sprOn !== "1") return null;
  const s = latticeSpringOf(String(p.sprPreset ?? "jelly"));
  if (p.sprB !== undefined) s.bounce = num(p.sprB, s.bounce); if (p.sprS !== undefined) s.speed = num(p.sprS, s.speed); if (p.sprG !== undefined) s.gravity = num(p.sprG, s.gravity);
  return { on: true, s, anchor: String(p.sprAnchor ?? "bottom"), k: num(p.sprK, 1) };
}
const anchorW = (anchor: string, u: number, v: number) => anchor === "bottom" ? 1 - v : anchor === "top" ? v : anchor === "left" ? u : anchor === "right" ? 1 - u : anchor === "centre" ? Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2) : 1;
// one step of the lattice spring: the object's world matrix W now + the lattice points' moves from the keys now (d, box units) -> the
// spring's extra moves (box units, before strength k). The timeline sim steps it frame by frame; P5: the FFD Editor's live Preview
// steps it with the object where your drag puts it.
export function ffdSpringStepper(sp: FfdSpring, nx: number, ny: number, B: { x0: number; y0: number; x1: number; y1: number }): (W: Aff, d: number[], warm: boolean, fps: number) => Float32Array {
  const w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, n = nx * ny, ph = physOf(sp.s), SUB = 4;
  const P = new Float64Array(n * 2), Q = new Float64Array(n * 2), wt = new Float64Array(n); let init = false;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) wt[j * nx + i] = anchorW(sp.anchor, i / (nx - 1), j / (ny - 1));
  return (W, d, warm, fps) => {
    const dt = 1 / fps / SUB, Wi = affInv(W), sc = Math.sqrt(Math.abs(W[0] * W[3] - W[1] * W[2])) || 1, T = new Float64Array(n * 2), out = new Float32Array(n * 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, [x, y] = affApply(W, B.x0 + (i / (nx - 1) + (d[q * 2] ?? 0)) * w, B.y0 + (j / (ny - 1) + (d[q * 2 + 1] ?? 0)) * h); T[q * 2] = x; T[q * 2 + 1] = y; }
    if (!init) { P.set(T); Q.set(T); init = true; }
    for (let sub = 0; sub < (warm ? 1 : SUB); sub++) for (let q = 0; q < n; q++) {
      const a = wt[q]; if (a <= 1e-6) { P[q * 2] = Q[q * 2] = T[q * 2]; P[q * 2 + 1] = Q[q * 2 + 1] = T[q * 2 + 1]; continue; }
      const wq = ph.w * (1 + 1.5 * (1 - a)), damp = Math.min(0.9, 2 * ph.z * wq * dt), w2 = wq * wq * dt * dt, gy = ph.g * sc * h * dt * dt * a * 0.05;
      for (const c of [0, 1]) { const x = P[q * 2 + c] + (P[q * 2 + c] - Q[q * 2 + c]) * (1 - damp) + w2 * (T[q * 2 + c] - P[q * 2 + c]) + (c ? gy : 0); Q[q * 2 + c] = warm ? x : P[q * 2 + c]; P[q * 2 + c] = x; }
    }
    for (let q = 0; q < n; q++) { const a = affApply(Wi, P[q * 2], P[q * 2 + 1]), b = affApply(Wi, T[q * 2], T[q * 2 + 1]); out[q * 2] = (a[0] - b[0]) / w; out[q * 2 + 1] = (a[1] - b[1]) / h; }
    return out;
  };
}
export const LIVE_FFD = new Map<string, number[]>();      // P5 the FFD Editor's live Preview: FFD layer (modifier) id -> its spring moves now (strength applied)
// moves (box units) per lattice point at frame f; driven(k) = the lattice points' moves from the keys at frame k (box units)
export function ffdSpringPts(s: Scene, m: Modifier, nx: number, ny: number, B: { x0: number; y0: number; x1: number; y1: number }, f: number, fps: number, driven: (k: number) => number[]): number[] | null {
  const live = LIVE_FFD.get(m.id); if (live && live.length === nx * ny * 2) return live;
  const sp = ffdSpringOf(m.p); if (!sp || !sp.k) return null;
  const target = m.targets[0], N = Math.max(1, Math.ceil(Math.max(f, s.anim?.frames ?? 0))), key = "ffd|" + m.id + "|" + staticP(m.p) + "|" + chainKey(s, target) + "|" + fps + "|" + nx + "x" + ny + "|" + [B.x0, B.y0, B.x1, B.y1].join(",");
  const sim = cacheFor(s, key, N, () => {
    const n = nx * ny, out = new Float32Array((N + 1) * n * 2), step = ffdSpringStepper(sp, nx, ny, B);
    const run = (k: number, warm: boolean) => { out.set(step(springWorldAt(s, target, k), driven(k), warm, fps), k * n * 2); };
    for (let i = 0; i < 2 * fps; i++) run(0, true);
    for (let k = 0; k <= N; k++) run(k, false);
    return new Map([["pts", out]]);
  }).get("pts")!;
  const n = nx * ny, i0 = Math.max(0, Math.min(N, Math.floor(f))), i1 = Math.min(N, i0 + 1), t = Math.max(0, Math.min(1, f - i0)), out: number[] = new Array(n * 2);
  for (let q = 0; q < n * 2; q++) out[q] = (sim[i0 * n * 2 + q] * (1 - t) + sim[i1 * n * 2 + q] * t) * sp.k;
  return out;
}

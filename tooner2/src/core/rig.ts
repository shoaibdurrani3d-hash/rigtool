// Character rig (phase C1, TOONER2_CHARACTER_PLAN.md sections 1 + 4b). A character is a group node with `extra.rig`; its direct children
// are the PARTS (shapes or groups), each bound to a bone. Bones have a ROLE (what they are: upper arm, shin, tail...) and a SIDE, never a
// fixed name, so clips / poses work on any character.
// VIEWS: every view is a real drawing. Slots 0 front, 45 3/4 front, 90 side, 135 3/4 back, 180 back (facing screen right); 181..359 are
// the mirror (the whole character flipped). Per slot each bone has a rest layout (joint position, angle, length) and each part's shapes
// may have their own drawing (`extra.views[slot]`, null = hidden in that view). Between two drawn slots shapes MORPH when their outlines
// have the same points (made with "start from neighbour"), else they swap at the middle. Per slot the parts have a draw order.
// applyRigs(scene) poses every character: part transforms from the bones (FK), drawings from the view. Pure; reuses node objects when
// nothing changed (the renderer caches by node identity). A shape edited while the view sits exactly on a drawn slot writes back into it.
import { applyStage } from "./stage";
import type { Geom, Id, Scene, SceneNode } from "./types";
import { affInv, affMul, type Aff } from "./geom";
import { geomToPaths, parseD, toD, type SubPath } from "./paths";

export type Role = "root" | "spine" | "chest" | "neck" | "head" | "upperArm" | "forearm" | "hand" | "thigh" | "shin" | "foot" | "tail" | "wing" | "ear" | "antenna" | "jaw" | "extra";
export type Side = "L" | "R" | "C";
export const ROLES: Role[] = ["root", "spine", "chest", "neck", "head", "upperArm", "forearm", "hand", "thigh", "shin", "foot", "tail", "wing", "ear", "antenna", "jaw", "extra"];
export const SLOTS = [0, 45, 90, 135, 180] as const;
export type Slot = (typeof SLOTS)[number];
export const VIEW_NAMES: Record<number, string> = { 0: "Front", 45: "3/4 front", 90: "Side", 135: "3/4 back", 180: "Back" };
export interface BoneRest { x: number; y: number; ang: number; len: number }      // joint (head) in character space, angle (deg, 0 = +x, 90 = down), length
export interface Bone { id: string; name: string; parent: string | null; role: Role; side: Side; rest: Partial<Record<Slot, BoneRest>>; min?: number; max?: number; lock?: boolean }      // lock = it does not turn (posing skips it)
export interface RigPart { node: Id; bone: string; bind: Aff }      // bind = the part's matrix in its bone's rest frame
// pose = bone turns (deg); z = how far a bone swings toward the character's FRONT (-1 back .. 1 forward: drives front / behind and
// foreshortening, C2); vo = a bone's own turn on top of the view (deg: the head looks over the shoulder - its subtree is drawn in that view);
// shape = a part's shape-set value (0 = its base drawings, 1, 2... = its other sets, fractions morph: hand open -> fist)
// stage = standing in the 3D world (C2b, core/stage.ts); step = animate on ones / twos / threes (the pose holds for that many frames)
// root = the whole body moved (hips offset, character units); pins = hands / feet locked to a point (character space): the arm / leg
// bends (IK) to keep them there whatever the body does - crouch by lowering the hips, the feet stay planted
export interface Rig { root?: { x: number; y: number }; pins?: Record<string, { x: number; y: number }>; bones: Bone[]; parts: RigPart[]; view: number; pose: Record<string, number>; z?: Record<string, number>; vo?: Record<string, number>; shape?: Record<Id, number>; order?: Partial<Record<Slot, Id[]>>; template?: string; stage?: import("./stage").Stage; step?: number }
export type Views = Partial<Record<Slot, Geom | null>>;
// a shape's drawings: views = base set (right side), sets = more sets (hand shapes...), viewsL = own drawings for the LEFT side (details that
// must not be mirrored: a badge, a parting, a sword on one hip), noMirror = use them
export interface ShapeDraw { views?: Views; sets?: Views[]; setNames?: string[]; viewsL?: Views; noMirror?: boolean }
export const drawOf = (n: SceneNode | undefined): ShapeDraw | null => (n && n.kind === "shape" && (n.extra as { views?: Views } | undefined)?.views ? (n.extra as ShapeDraw) : null);

export const rigOf = (n: SceneNode | undefined): Rig | null => (n && n.kind === "group" ? ((n.extra as { rig?: Rig } | undefined)?.rig ?? null) : null);
export const viewsOf = (n: SceneNode | undefined): Views | null => (n && n.kind === "shape" ? ((n.extra as { views?: Views } | undefined)?.views ?? null) : null);
// the character a node belongs to (itself, or the nearest group above it with a rig)
export function charOf(s: Scene, id: Id | undefined): SceneNode | null { for (let n = id ? s.nodes[id] : undefined; n; n = n.parent ? s.nodes[n.parent] : undefined) if (rigOf(n)) return n; return null; }
// the part (direct child of the character) a node is in
export function partOf(s: Scene, id: Id | undefined): SceneNode | null { for (let n = id ? s.nodes[id] : undefined; n; n = n.parent ? s.nodes[n.parent] : undefined) if (n.parent && rigOf(s.nodes[n.parent])) return n; return null; }

// ---- views ----
export const normView = (v: number) => ((v % 360) + 360) % 360;
// a view as (angle 0..180 on the drawn side, mirrored?)
export function viewSide(v: number): { a: number; mirror: boolean } { const n = normView(v); return n > 180 ? { a: 360 - n, mirror: true } : { a: n, mirror: false }; }
export const nearestSlot = (a: number): Slot => SLOTS.reduce((b, q) => (Math.abs(q - a) < Math.abs(b - a) ? q : b), 0 as Slot);
// the two slots (among `have`) around angle a, and the blend between them
export function around(a: number, have: Slot[]): { s0: Slot; s1: Slot; u: number } | null {
  if (!have.length) return null;
  const lo = [...have].filter((q) => q <= a).sort((x, y) => y - x)[0], hi = [...have].filter((q) => q >= a).sort((x, y) => x - y)[0];
  if (lo === undefined) return { s0: hi, s1: hi, u: 0 };
  if (hi === undefined || hi === lo) return { s0: lo, s1: lo, u: 0 };
  return { s0: lo, s1: hi, u: (a - lo) / (hi - lo) };
}
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const lerpAng = (a: number, b: number, u: number) => { let d = ((b - a) % 360 + 540) % 360 - 180; return a + d * u; };
export function restAt(b: Bone, a: number): BoneRest {
  const have = SLOTS.filter((q) => b.rest[q]), r = around(a, have);
  if (!r) return { x: 0, y: 0, ang: 90, len: 10 };
  const p = b.rest[r.s0]!, q = b.rest[r.s1]!;
  return { x: lerp(p.x, q.x, r.u), y: lerp(p.y, q.y, r.u), ang: lerpAng(p.ang, q.ang, r.u), len: lerp(p.len, q.len, r.u) };
}
const T = (x: number, y: number): Aff => [1, 0, 0, 1, x, y];
const R = (deg: number): Aff => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; };
const restWorld = (r: BoneRest): Aff => affMul(T(r.x, r.y), R(r.ang));

// ---- forward kinematics ----
// a bone's effective view: the character's view + its own turn + its parents' (the head turned over the shoulder), folded to 0..180
// (mirrored = drawn as the other side)
export function effView(rig: Rig, a: number): Map<string, { a: number; mirror: boolean }> {
  const by = new Map(rig.bones.map((b) => [b.id, b])), out = new Map<string, { a: number; mirror: boolean }>(), raw = new Map<string, number>();
  const r = (b: Bone): number => { let v = raw.get(b.id); if (v !== undefined) return v; v = (b.parent && by.get(b.parent) ? r(by.get(b.parent)!) : a) + (rig.vo?.[b.id] ?? 0); raw.set(b.id, v); return v; };
  for (const b of rig.bones) { const v = r(b), n = ((v % 360) + 360) % 360; out.set(b.id, n > 180 ? { a: 360 - n, mirror: true } : { a: n, mirror: false }); }
  return out;
}
const restEff = (b: Bone, e: { a: number; mirror: boolean }): BoneRest => { const q = restAt(b, e.a); return e.mirror ? { x: -q.x, y: q.y, ang: 180 - q.ang, len: q.len } : q; };
// the limb's swing toward the front, inherited down the chain (hand follows forearm follows upper arm) until a centre bone
export function zOf(rig: Rig, boneId: string): number {
  const by = new Map(rig.bones.map((b) => [b.id, b]));
  for (let b = by.get(boneId); b; b = b.parent ? by.get(b.parent) : undefined) { const z = rig.z?.[b.id]; if (z) return z; if (b.side === "C") break; }
  return 0;
}
// every bone's posed matrix (character space, unmirrored) at view angle a. A limb swung toward / away from the camera is foreshortened
// along itself (its drawing and where its children start), never squashed across
export function poseBones(rig: Rig, a: number, pose = rig.pose): Map<string, Aff> {
  const by = new Map(rig.bones.map((b) => [b.id, b])), ev = effView(rig, a), rest = new Map<string, Aff>(), un = new Map<string, Aff>(), out = new Map<string, Aff>();
  const restOf = (b: Bone) => { let m = rest.get(b.id); if (!m) rest.set(b.id, (m = restWorld(restEff(b, ev.get(b.id)!)))); return m; };
  const fs = (b: Bone) => { if (b.side === "C") return 1; const z = zOf(rig, b.id); return z ? 1 - 0.35 * Math.min(1, Math.abs(z)) * Math.abs(Math.cos((ev.get(b.id)!.a * Math.PI) / 180)) : 1; };
  const posed = (b: Bone): Aff => {
    let m = un.get(b.id); if (m) return m;
    const rot = R(pose[b.id] ?? 0), P = b.parent ? by.get(b.parent) : undefined;
    if (P) { const L = affMul(affInv(restOf(P)), restOf(b)), f = fs(P); m = affMul(affMul(posed(P), [L[0], L[1], L[2], L[3], L[4] * f, L[5]]), rot); }
    else m = affMul(T(rig.root?.x ?? 0, rig.root?.y ?? 0), affMul(restOf(b), rot));      // the body moved
    un.set(b.id, m); const f = fs(b); out.set(b.id, f === 1 ? m : affMul(m, [f, 0, 0, 1, 0, 0])); return m;
  };
  rig.bones.forEach(posed);
  return out;
}
export const boneTip = (m: Aff, len: number): [number, number] => [m[4] + m[0] * len, m[5] + m[1] * len];
export const boneAngle = (m: Aff) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

// ---- IK: two bones (upper -> lower, e.g. thigh -> shin) reach toward a point (character space); returns the new pose ----
export function solveIK2(rig: Rig, upperId: string, lowerId: string, tx: number, ty: number, a = viewSide(rig.view).a): Record<string, number> {
  const up = rig.bones.find((b) => b.id === upperId), lo = rig.bones.find((b) => b.id === lowerId);
  if (!up || !lo) return { ...rig.pose };
  const L1 = restAt(up, a).len, L2 = restAt(lo, a).len, M0 = poseBones(rig, a, rig.pose), mu0 = M0.get(upperId)!, ml0 = M0.get(lowerId)!;
  const cur = ((boneAngle(ml0) - boneAngle(mu0)) % 360 + 540) % 360 - 180;
  // both ways a knee / elbow can bend; keep the one its limits allow (a knee only bends back), else the way it bends now
  const solve = (bend: number) => {
    const pose = { ...rig.pose };
    let M = poseBones(rig, a, pose); const mu = M.get(upperId)!;
    const sx = mu[4], sy = mu[5], dx = tx - sx, dy = ty - sy, d = Math.max(1e-6, Math.min(L1 + L2 - 1e-6, Math.hypot(dx, dy)));
    const base = (Math.atan2(dy, dx) * 180) / Math.PI, aIn = (Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))) * 180) / Math.PI;
    const want1 = base - bend * aIn, kx = sx + Math.cos((want1 * Math.PI) / 180) * L1, ky = sy + Math.sin((want1 * Math.PI) / 180) * L1, want2 = (Math.atan2(ty - ky, tx - kx) * 180) / Math.PI;
    const turn = (id: string, want: number, now: number) => { pose[id] = (pose[id] ?? 0) + (((want - now) % 360) + 540) % 360 - 180; };
    turn(upperId, want1, boneAngle(mu));
    M = poseBones(rig, a, pose); turn(lowerId, want2, boneAngle(M.get(lowerId)!));
    const over = [up, lo].reduce((e, b) => e + Math.max(0, (b.min ?? -1e9) - pose[b.id]) + Math.max(0, pose[b.id] - (b.max ?? 1e9)), 0);
    return { pose, over };
  };
  const pref = cur >= 0 ? 1 : -1, A = solve(pref), B = solve(-pref);
  return clampPose(rig, (B.over + 1e-6 < A.over ? B : A).pose);
}
export function clampPose(rig: Rig, pose: Record<string, number>): Record<string, number> {
  for (const b of rig.bones) if (pose[b.id] !== undefined && (b.min !== undefined || b.max !== undefined)) pose[b.id] = Math.max(b.min ?? -1e9, Math.min(b.max ?? 1e9, pose[b.id]));
  return pose;
}
// the chain IK drags from an end bone (hand -> forearm + upper arm, foot -> shin + thigh); else the bone and its parent
export function ikChain(rig: Rig, endId: string): [string, string] | null {
  const b = rig.bones.find((q) => q.id === endId); if (!b) return null;
  const P = b.parent ? rig.bones.find((q) => q.id === b.parent) : undefined, G = P?.parent ? rig.bones.find((q) => q.id === P.parent) : undefined;
  if ((b.role === "hand" || b.role === "foot") && P && G) return [G.id, P.id];
  return P ? [P.id, b.id] : null;
}

// ---- part drawings per view: morph or swap ----
const pathsOf = (g: Geom): SubPath[] => (g.type === "path" ? parseD(g.d) : geomToPaths(g));
const same = (a: SubPath[], b: SubPath[]) => a.length === b.length && a.every((s, i) => s.nodes.length === b[i].nodes.length && s.closed === b[i].closed);
export function morphGeom(g0: Geom, g1: Geom, u: number): Geom {
  if (u <= 0) return g0; if (u >= 1) return g1;
  const a = pathsOf(g0), b = pathsOf(g1);
  if (!same(a, b)) return u < 0.5 ? g0 : g1;      // different outlines: swap at the middle
  const m = a.map((s, i) => ({ closed: s.closed, nodes: s.nodes.map((p, j) => { const q = b[i].nodes[j]; return { x: lerp(p.x, q.x, u), y: lerp(p.y, q.y, u), ix: lerp(p.ix, q.ix, u), iy: lerp(p.iy, q.iy, u), ox: lerp(p.ox, q.ox, u), oy: lerp(p.oy, q.oy, u) }; }) }));
  const ev = (g0.type === "path" && g0.evenodd) || undefined;
  return { type: "path", d: toD(m), ...(ev ? { evenodd: true } : {}) };
}
// the drawing of a shape at view angle a (undefined = it has no views; null = hidden)
const GEO = new WeakMap<object, Map<number, Geom | null>>();
export function geomAt(v: Views, a: number): Geom | null | undefined {
  const have = SLOTS.filter((q) => q in v); if (!have.length) return undefined;
  const key = Math.round(a * 4) / 4; let c = GEO.get(v); if (!c) GEO.set(v, (c = new Map()));
  if (c.has(key)) return c.get(key)!;
  const r = around(a, have)!; const g0 = v[r.s0] ?? null, g1 = v[r.s1] ?? null;
  const g = !g0 || !g1 ? (r.u < 0.5 ? g0 : g1) : morphGeom(g0, g1, r.u);
  if (c.size > 400) c.clear(); c.set(key, g); return g;
}
export const isDrawnSlot = (v: Views, a: number) => SLOTS.some((q) => q === a && q in v);

// ---- pose every character in the scene ----
const decompose = (m: Aff) => { const sx = Math.hypot(m[0], m[1]), rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI, sy = sx > 1e-9 ? (m[0] * m[3] - m[1] * m[2]) / sx : 1; return { x: m[4], y: m[5], rot, sx, sy }; };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const FLIP: Aff = [-1, 0, 0, 1, 0, 0];
const DERIVED = new WeakSet<object>();      // geometries applyRigs produced (anything else on a shape = the user edited it)
// a shape's drawing at view a, shape-set value sv, side (left = own left drawings when it has them)
export function drawingAt(d: ShapeDraw, a: number, sv = 0, left = false): Geom | null | undefined {
  const tab = (i: number): Views | undefined => { if (i <= 0) { if (left && d.noMirror && d.viewsL && SLOTS.some((q) => q in d.viewsL!)) return { ...d.views, ...d.viewsL }; return d.views; } return d.sets?.[i - 1] ?? d.views; };
  const n = (d.sets?.length ?? 0), v = Math.max(0, Math.min(n, sv)), i0 = Math.floor(v), i1 = Math.min(n, i0 + 1), u = v - i0;
  const t0 = tab(i0); if (!t0) return undefined;
  const g0 = geomAt(t0, a); if (u < 1e-6 || i1 === i0) return g0;
  const g1 = geomAt(tab(i1) ?? t0, a);
  if (g0 === undefined) return g1; if (!g0 || !g1) return u < 0.5 ? g0 : g1;
  return morphGeom(g0, g1, u);
}
// where an edit goes: the table the current drawing comes from (only on a drawn slot and a whole shape-set value)
function editTarget(d: ShapeDraw, a: number, sv: number, left: boolean): { key: "views" | "viewsL" | "sets"; i: number } | null {
  if (!SLOTS.includes(a as Slot) || Math.abs(sv - Math.round(sv)) > 1e-6) return null;
  const i = Math.round(sv); if (i > 0) return d.sets?.[i - 1] ? { key: "sets", i: i - 1 } : null;
  return left && d.noMirror ? { key: "viewsL", i: 0 } : { key: "views", i: 0 };
}
const allGeoms = (d: ShapeDraw): unknown[] => [...Object.values(d.views ?? {}), ...Object.values(d.viewsL ?? {}), ...(d.sets ?? []).flatMap((q) => Object.values(q))];
// front / behind: a part bound to a limb that swings (z) is moved in front of the body (toward the camera) or behind it; the side of the
// body a limb is on counts in 3/4 views (near side toward the camera). Parts with no swing keep the view's own order
export function depthOrder(rig: Rig, a: number, kids: Id[]): Id[] {
  const bone = new Map(rig.parts.map((p) => [p.node, rig.bones.find((b) => b.id === p.bone)])), body = (id: Id) => { const b = bone.get(id); return !!b && b.side === "C" && (b.role === "root" || b.role === "spine" || b.role === "chest"); };
  const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180), moved = new Map<Id, number>();
  for (const id of kids) { const b = bone.get(id); if (!b) continue; const z = zOf(rig, b.id); if (!z) continue; const d = z * ca + (b.side === "R" ? 0.6 : b.side === "L" ? -0.6 : 0) * sa; if (Math.abs(d) > 0.15) moved.set(id, d); }
  if (!moved.size || !kids.some(body)) return kids;
  const rest = kids.filter((k) => !moved.has(k)), first = rest.findIndex(body), last = rest.length - 1 - [...rest].reverse().findIndex(body);
  const back = kids.filter((k) => (moved.get(k) ?? 0) < 0), front = kids.filter((k) => (moved.get(k) ?? 0) > 0);
  return [...rest.slice(0, first), ...back, ...rest.slice(first, last + 1), ...front, ...rest.slice(last + 1)];
}
// the pose with the pins held: each pinned hand / foot's limb bends (two-bone IK) so its end stays on the pin
export function withPins(rig: Rig, a: number): Rig {
  if (!rig.pins || !Object.keys(rig.pins).length) return rig;
  let r = rig;
  for (let k = 0; k < 2; k++) for (const [b, p] of Object.entries(rig.pins)) { const c = ikChain(r, b); if (c) r = { ...r, pose: solveIK2(r, c[0], c[1], p.x, p.y, a) }; }
  return r;
}
// where a pin holds an end bone now: the tip of its limb's lower bone (the wrist / ankle)
export function pinPoint(rig: Rig, endId: string): { x: number; y: number } | null {
  const c = ikChain(rig, endId); if (!c) return null; const a = viewSide(rig.view).a, lo = rig.bones.find((q) => q.id === c[1])!, m = poseBones(withPins(rig, a), a).get(c[1])!, [x, y] = boneTip(m, restAt(lo, a).len); return { x, y };
}
export function applyRigs(s0: Scene): Scene {
  const s = applyStage(s0);      // characters on the 3D stage: placed + turned by the world camera first
  let nodes: Record<Id, SceneNode> | null = null;
  const put = (n: SceneNode) => { nodes ??= { ...s.nodes }; nodes[n.id] = n; };
  const get = (id: Id) => (nodes ?? s.nodes)[id];
  for (const id in s.nodes) {
    const ch = s.nodes[id], rig0 = rigOf(ch); if (!rig0 || ch.kind !== "group") continue;
    const rig = withPins(rig0, viewSide(rig0.view).a);
    const { a, mirror } = viewSide(rig.view), M = poseBones(rig, a), ev = effView(rig, a);
    for (const p of rig.parts) {
      const n = get(p.node), bm = M.get(p.bone); if (!n || !bm || n.parent !== ch.id) continue;
      let m = affMul(bm, p.bind); if (ev.get(p.bone)?.mirror) m = affMul(m, FLIP); if (mirror) m = affMul(FLIP, m);
      const t = decompose(m);
      if (!(near(t.x, n.t.x) && near(t.y, n.t.y) && near(t.rot, n.t.rot) && near(t.sx, n.t.sx) && near(t.sy, n.t.sy))) put({ ...n, t });
    }
    // drawings by view (each part in its bone's view), shape set and side
    const partBone = new Map(rig.parts.map((p) => [p.node, p.bone]));
    const eat = (nid: Id, pa: { a: number; mirror: boolean }, sv: number) => {
      const n = get(nid); if (!n) return;
      if (n.kind === "group") { n.children.forEach((c) => eat(c, pa, sv)); return; }
      const d = drawOf(n); if (!d) return;
      const left = mirror !== pa.mirror, cur = editTarget(d, pa.a, sv, left);
      if (cur && n.visible && !DERIVED.has(n.geom) && !allGeoms(d).includes(n.geom)) {      // edited on its slot: keep it there
        const nd: ShapeDraw = cur.key === "sets" ? { ...d, sets: d.sets!.map((q, i) => (i === cur.i ? { ...q, [pa.a]: n.geom } : q)) } : { ...d, [cur.key]: { ...(d[cur.key] ?? {}), [pa.a]: n.geom } };
        put({ ...n, extra: { ...(n.extra as object), ...nd } as never }); return;
      }
      const g = drawingAt(d, pa.a, sv, left);
      if (g === undefined) return;
      if (g === null) { if (n.visible) put({ ...n, visible: false }); return; }
      if (g !== n.geom || !n.visible) { if (typeof g === "object") DERIVED.add(g); put({ ...n, geom: g, visible: true }); }
    };
    for (const c of ch.children) eat(c, ev.get(partBone.get(c) ?? "") ?? { a, mirror: false }, rig.shape?.[c] ?? 0);
    // draw order: the view's own order, then the limbs that swing in front of / behind the body
    const cur = get(id) as typeof ch, ord = rig.order?.[nearestSlot(a)];
    let kids = cur.children;
    if (ord?.length) { const rank = new Map(ord.map((q, i) => [q, i])); kids = [...kids].sort((x, y) => (rank.get(x) ?? -1) - (rank.get(y) ?? -1)); }
    kids = depthOrder(rig, a, kids);
    if (kids.some((k, i) => k !== cur.children[i])) put({ ...cur, children: kids });
  }
  return nodes ? { ...s, nodes } : s;
}
// the character's height in its own units (feet to the top of the head; animals / chains: their length)
export function rigHeight(r: Rig): number {
  let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const b of r.bones) { const q = restAt(b, 0), tx = q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, ty = q.y + Math.sin((q.ang * Math.PI) / 180) * q.len; y0 = Math.min(y0, q.y, ty); y1 = Math.max(y1, q.y, ty); x0 = Math.min(x0, q.x, tx); x1 = Math.max(x1, q.x, tx); }
  const head = r.bones.find((b) => b.role === "head"); if (head && r.template === "biped") y0 -= restAt(head, 0).len * 0.25;
  return Math.max(10, r.template === "quadruped" || r.template === "chain" ? x1 - x0 : y1 - y0);
}
// change a character's rig (pose, view, bones...) and re-pose it
export function setRig(s: Scene, charId: Id, f: (r: Rig) => Rig): Scene {
  const n = s.nodes[charId], r = rigOf(n); if (!n || !r) return s;
  return applyRigs({ ...s, nodes: { ...s.nodes, [charId]: { ...n, extra: { ...(n.extra as object), rig: f(r) } as never } } });
}
// keyable rig values (timeline): "rig.view", "rig.r.<bone>" (turn), "rig.z.<bone>" (toward the front), "rig.v.<bone>" (own view turn),
// "rig.s.<part>" (shape set)
const RK: Record<string, "pose" | "z" | "vo" | "shape"> = { r: "pose", z: "z", v: "vo", s: "shape" };
export function getRigProp(n: SceneNode, p: string): number | undefined {
  const r = rigOf(n); if (!r) return undefined;
  if (p === "rig.view") return r.view;
  if (p.startsWith("rig.stage.")) { const v = (r.stage as unknown as Record<string, number> | undefined)?.[p.slice(10)]; return typeof v === "number" ? v : undefined; }
  if (p === "rig.root.x" || p === "rig.root.y") return r.root?.[p.slice(9) as "x" | "y"] ?? 0;
  const k = RK[p.slice(4, 5)]; if (!k || p[5] !== ".") return undefined;
  return (r[k] as Record<string, number> | undefined)?.[p.slice(6)] ?? 0;
}
export function setRigProp(n: SceneNode, p: string, v: number): SceneNode {
  const r = rigOf(n); if (!r || typeof v !== "number") return n;
  let nr = r;
  if (p === "rig.view") nr = { ...r, view: v };
  else if (p.startsWith("rig.stage.")) { if (r.stage) nr = { ...r, stage: { ...r.stage, [p.slice(10)]: v } }; }
  else if (p === "rig.root.x" || p === "rig.root.y") nr = { ...r, root: { x: 0, y: 0, ...(r.root ?? {}), [p.slice(9)]: v } };
  else { const k = RK[p.slice(4, 5)]; if (k && p[5] === ".") nr = { ...r, [k]: { ...((r[k] as Record<string, number> | undefined) ?? {}), [p.slice(6)]: v } }; }
  return nr === r ? n : { ...n, extra: { ...(n.extra as object), rig: nr } as never };
}
// ---- binding ----
// bind a part to a bone where it is now (its current matrix in the bone's frame at the current view)
export function bindPart(s: Scene, charId: Id, partId: Id, boneId: string): Scene {
  const ch = s.nodes[charId], r = rigOf(ch), n = s.nodes[partId]; if (!ch || !r || !n) return s;
  const { a, mirror } = viewSide(r.view), bm = poseBones(r, a).get(boneId); if (!bm) return s;
  let pm: Aff = [Math.cos((n.t.rot * Math.PI) / 180) * n.t.sx, Math.sin((n.t.rot * Math.PI) / 180) * n.t.sx, -Math.sin((n.t.rot * Math.PI) / 180) * n.t.sy, Math.cos((n.t.rot * Math.PI) / 180) * n.t.sy, n.t.x, n.t.y];
  if (mirror) pm = affMul(FLIP, pm);
  const bind = affMul(affInv(bm), pm), parts = [...r.parts.filter((q) => q.node !== partId), { node: partId, bone: boneId, bind }];
  return setRig(s, charId, (q) => ({ ...q, parts }));
}
// automatic binding of every part: name hints first (head, arm_l, shin...), else the nearest bone segment to the part's centre
const HINTS: [RegExp, Role | Role[]][] = [[/head|face|skull|hat|hair/i, "head"], [/neck/i, "neck"], [/chest|torso|body|shirt/i, ["chest", "spine"]], [/hip|pelvis|waist|belly/i, "root"],
  [/fore.?arm|lower.?arm/i, "forearm"], [/upper.?arm|arm/i, "upperArm"], [/hand|fist|palm/i, "hand"], [/shin|calf|lower.?leg/i, "shin"], [/thigh|upper.?leg|leg/i, "thigh"],
  [/foot|shoe|boot/i, "foot"], [/tail/i, "tail"], [/wing/i, "wing"], [/ear/i, "ear"], [/antenna/i, "antenna"], [/jaw|mouth/i, "jaw"]];
const sideOfName = (nm: string): Side | null => (/(^|[\s_.-])(l|left)([\s_.-]|$)/i.test(nm) ? "L" : /(^|[\s_.-])(r|right)([\s_.-]|$)/i.test(nm) ? "R" : null);
export function autoBindPart(rig: Rig, name: string, cx: number, cy: number): string | null {
  const M = poseBones(rig, viewSide(rig.view).a), segD = (b: Bone) => { const m = M.get(b.id)!, L = restAt(b, viewSide(rig.view).a).len, [x1, y1] = boneTip(m, L), x0 = m[4], y0 = m[5], vx = x1 - x0, vy = y1 - y0, u = Math.max(0, Math.min(1, ((cx - x0) * vx + (cy - y0) * vy) / Math.max(1e-9, vx * vx + vy * vy))); return Math.hypot(cx - (x0 + vx * u), cy - (y0 + vy * u)); };
  const hint = HINTS.find(([re]) => re.test(name))?.[1], side = sideOfName(name);
  let pool = rig.bones; if (hint) { const hs = ([] as Role[]).concat(hint), q = pool.filter((b) => hs.includes(b.role) && (!side || b.side === side)); if (q.length) pool = q; }
  let best: Bone | null = null, bd = Infinity; for (const b of pool) { const d = segD(b); if (d < bd) { bd = d; best = b; } }
  return best?.id ?? null;
}

// ---- templates ----
// a chain of bones: each starts where the previous ends. start / angles per slot (angles: one per bone), lengths as part of the height H
type P2 = [number, number];
function chain(out: Bone[], H: number, ids: string[], names: string[], roles: Role[], side: Side, parent: string | null, start: Partial<Record<Slot, P2>>, angs: Partial<Record<Slot, number[]>>, lens: number[]) {
  ids.forEach((id, i) => {
    const rest: Bone["rest"] = {};
    for (const sl of SLOTS) {
      const st = start[sl], an = angs[sl]; if (!st || !an) continue;
      let x = st[0] * H, y = st[1] * H;
      for (let k = 0; k < i; k++) { const r = (an[k] * Math.PI) / 180; x += Math.cos(r) * lens[k] * H; y += Math.sin(r) * lens[k] * H; }
      rest[sl] = { x, y, ang: an[i], len: lens[i] * H };
    }
    out.push({ id, name: names[i], parent: i ? ids[i - 1] : parent, role: roles[i], side, rest });
  });
}
const all = <V>(v: V): Partial<Record<Slot, V>> => Object.fromEntries(SLOTS.map((q) => [q, v])) as never;
const per = <V>(f: V, q: V, s: V, qb: V, b: V): Partial<Record<Slot, V>> => ({ 0: f, 45: q, 90: s, 135: qb, 180: b });
// a person, feet at y = 0, height H (up = -y). Per view the joints move: shoulders / hips apart from the front, stacked from the side,
// right and left change sides from the back. R = the character's right: screen left from the front, the NEAR side from the side
// (facing screen right), screen right from the back
export function bipedBones(H = 300): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["hips", "chest", "neck", "head"], ["Hips", "Chest", "Neck", "Head"], ["root", "spine", "neck", "head"], "C", null, all<P2>([0, -0.5]), all([-90, -90, -90, -90]), [0.22, 0.04, 0.02, 0.22]);
  b[0].rest = Object.fromEntries(SLOTS.map((q) => [q, { ...b[0].rest[q]!, x: q === 90 ? 0.01 * H : 0 }])) as never;
  for (const [side, k] of [["R", -1], ["L", 1]] as const) {
    const sx = per(0.16 * k, side === "R" ? -0.09 : 0.13, side === "R" ? 0.015 : -0.015, side === "R" ? 0.13 : -0.09, -0.16 * k);
    const ax = per(90 - 10 * k, 90 - 5 * k, 90, 90 - 5 * k, 90 + 10 * k);
    chain(b, H, [`ua${side}`, `fa${side}`, `ha${side}`], [`Upper arm ${side}`, `Forearm ${side}`, `Hand ${side}`], ["upperArm", "forearm", "hand"], side, "chest",
      Object.fromEntries(SLOTS.map((q) => [q, [sx[q]!, -0.73] as P2])) as never, Object.fromEntries(SLOTS.map((q) => [q, [ax[q]!, ax[q]!, ax[q]!]])) as never, [0.16, 0.15, 0.04]);
    const hx = per(0.07 * k, side === "R" ? -0.03 : 0.06, side === "R" ? 0.01 : -0.01, side === "R" ? 0.06 : -0.03, -0.07 * k);
    chain(b, H, [`th${side}`, `sh${side}`, `ft${side}`], [`Thigh ${side}`, `Shin ${side}`, `Foot ${side}`], ["thigh", "shin", "foot"], side, "hips",
      Object.fromEntries(SLOTS.map((q) => [q, [hx[q]!, -0.5] as P2])) as never, all([90, 90, 0]), [0.25, 0.25, 0.04]);      // the foot bone points forward; its drawing per view does the rest
  }
  for (const x of b) if (x.role === "forearm") { x.min = -5; x.max = 150; }      // elbows / knees bend one way
  for (const x of b) if (x.role === "shin") { x.min = -150; x.max = 5; }
  return b;
}
// skeleton-only templates for your own art (same rest in every view until you set the views)
export function quadrupedBones(H = 200): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["hips", "chest"], ["Hips", "Chest"], ["root", "spine"], "C", null, all<P2>([-0.45, -0.6]), all([0, 0]), [0.9, 0.0001]);
  chain(b, H, ["neck", "head"], ["Neck", "Head"], ["neck", "head"], "C", "chest", all<P2>([0.45, -0.62]), all([-50, -10]), [0.25, 0.28]);
  chain(b, H, ["tail"], ["Tail"], ["tail"], "C", "hips", all<P2>([-0.47, -0.62]), all([200]), [0.35]);
  for (const [side, dx] of [["R", 0.03], ["L", -0.03]] as const) {
    chain(b, H, [`fl${side}`, `fs${side}`, `ff${side}`], [`Front leg ${side}`, `Front shin ${side}`, `Front paw ${side}`], ["upperArm", "forearm", "hand"], side, "chest", all<P2>([0.38 + dx, -0.55]), all([90, 90, 0]), [0.27, 0.27, 0.06]);
    chain(b, H, [`hl${side}`, `hs${side}`, `hf${side}`], [`Back leg ${side}`, `Back shin ${side}`, `Back paw ${side}`], ["thigh", "shin", "foot"], side, "hips", all<P2>([-0.4 + dx, -0.55]), all([80, 100, 0]), [0.27, 0.27, 0.06]);
  }
  return b;
}
export function birdBones(H = 120): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["body", "neck", "head"], ["Body", "Neck", "Head"], ["root", "neck", "head"], "C", null, all<P2>([-0.2, -0.5]), all([-10, -60, 0]), [0.5, 0.2, 0.18]);
  chain(b, H, ["tail"], ["Tail"], ["tail"], "C", "body", all<P2>([-0.2, -0.5]), all([170]), [0.4]);
  for (const side of ["R", "L"] as const) {
    chain(b, H, [`w1${side}`, `w2${side}`], [`Wing ${side}`, `Wing tip ${side}`], ["wing", "wing"], side, "body", all<P2>([0.05, -0.6]), all([-160, -170]), [0.3, 0.3]);
    chain(b, H, [`lg${side}`, `ft${side}`], [`Leg ${side}`, `Foot ${side}`], ["shin", "foot"], side, "body", all<P2>([0, -0.4]), all([90, 0]), [0.35, 0.1]);
  }
  return b;
}
export function insectBones(H = 80): Bone[] {
  const b: Bone[] = [];
  chain(b, H, ["thorax", "head"], ["Thorax", "Head"], ["root", "head"], "C", null, all<P2>([0, -0.5]), all([0, 0]), [0.3, 0.2]);
  chain(b, H, ["abdomen"], ["Abdomen"], ["tail"], "C", "thorax", all<P2>([0, -0.5]), all([180]), [0.5]);
  for (const side of ["R", "L"] as const) {
    chain(b, H, [`an${side}`], [`Antenna ${side}`], ["antenna"], side, "head", all<P2>([0.45, -0.55]), all([-45]), [0.4]);
    chain(b, H, [`wg${side}`], [`Wing ${side}`], ["wing"], side, "thorax", all<P2>([0.1, -0.6]), all([-150]), [0.6]);
    [-0.1, 0.1, 0.25].forEach((x, i) => chain(b, H, [`l${i}${side}`, `k${i}${side}`], [`Leg ${i + 1} ${side}`, `Lower leg ${i + 1} ${side}`], ["thigh", "shin"], side, "thorax", all<P2>([x, -0.45]), all([60 + i * 30, 100]), [0.25, 0.3]));
  }
  return b;
}
export function chainBones(H = 300, n = 6): Bone[] {
  const b: Bone[] = [], ids = Array.from({ length: n }, (_, i) => "c" + i);
  chain(b, H, ids, ids.map((_, i) => "Segment " + (i + 1)), ids.map((_, i) => (i === 0 ? "root" : i === n - 1 ? "head" : "spine")), "C", null, all<P2>([-0.5, -0.1]), all(ids.map(() => 0)), ids.map(() => 1 / n));
  return b;
}
export const TEMPLATES: { id: string; label: string; bones: (H: number) => Bone[] }[] = [
  { id: "biped", label: "Person (biped)", bones: bipedBones }, { id: "quadruped", label: "Animal (4 legs)", bones: quadrupedBones },
  { id: "bird", label: "Bird", bones: birdBones }, { id: "insect", label: "Insect (6 legs)", bones: insectBones }, { id: "chain", label: "Fish / snake (chain)", bones: chainBones },
];
// the biped's draw order per view (back to front); `ids` maps a part key (bone id) to the part node
export function bipedOrder(part: (bone: string) => Id | undefined): Partial<Record<Slot, Id[]>> {
  const L = (s: Side) => [`th${s}`, `sh${s}`, `ft${s}`], A = (s: Side) => [`ua${s}`, `fa${s}`, `ha${s}`];
  const keys: Record<Slot, string[]> = {
    0: [...L("L"), ...L("R"), "hips", "chest", "head", "face", ...A("L"), ...A("R")],
    45: [...A("L"), ...L("L"), "hips", "chest", ...L("R"), "head", "face", ...A("R")],
    90: [...A("L"), ...L("L"), "hips", "chest", ...L("R"), "head", "face", ...A("R")],
    135: [...A("L"), ...L("L"), "face", ...L("R"), "hips", "chest", "head", ...A("R")],
    180: ["face", ...A("L"), ...A("R"), ...L("L"), ...L("R"), "hips", "chest", "head"],
  };
  return Object.fromEntries(SLOTS.map((q) => [q, keys[q].map(part).filter((x): x is Id => !!x)])) as never;
}

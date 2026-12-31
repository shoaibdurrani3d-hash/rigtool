// The pose + animation library (phase C3), imported from Tooner Studio's StickRig library: 665 poses, 164 animations
// (src/data/stickrigLib.json, made by scripts/import-stickrig.cjs). A StickRig pose is drawn either from the FRONT ("f") or the SIDE
// ("s", facing right): b = whole body around the hips, s = spine, h = neck, a = [arm R upper, R lower, L upper, L lower], l = legs the
// same, f = feet; angles clockwise +, measured from straight down (spine / neck from straight up). A person rig (twoAngles) stores a
// front pose as its bones' SIDE TO SIDE angles and a side pose as their FORWARD / BACK angles - so each pose also reads right from
// the other views (a side walk is a walk toward the camera from the front). The hips' side value is the on-screen tilt of the whole body.
// Every pose stands on the ground (its lowest point at the feet line) unless it says not to (ng); lift raises it, x moves it.
import type { Id, Scene } from "./types";
import { boneTip, counterparts, poseBones, restAt, rigOf, setRig, twoAngles, viewSide, type Bone, type Rig } from "./rig";
import { easeKeys, fxKeys, setKey, valueAt } from "./anim";
import { aliasRig, boneMap, drivenBones, isIdentity, slotOf, STD, STD_PARENT, toReal, toStd } from "./boneMap";

export interface SRPose { hk?: "R" | "L" | "RL"; hko?: number; v?: "s" | "f"; b?: number; s?: number; h?: number; a?: number[]; l?: number[]; f?: number[]; fe?: string; x?: number; lift?: number; sq?: number[]; ng?: boolean; e?: number; o?: number; d3?: { k: "z" | "x"; v: Record<string, number> }; native?: MyPose["native"]; yaw?: number; go?: [number, number] }      // 3D-L: yaw = the body turned (deg, + = to its left), go = where the hips are [forward, sideways] (leg = 150 units) - true 3D motions (data/tooner3d.ts)      // d3 = the 3D library's depth per bone (core/lib3d.ts); native = a key of YOUR animation (K5: the rig's own angles, as a saved pose)
export interface LibPose extends SRPose { id: string; n: string; cat: string }
export interface LibAnim { id: string; n: string; cat: string; len: number; loop: boolean; travel?: { steps: number; key: number; factor?: number }; keys: [number, SRPose][]; cam?: number; z?: boolean; own?: boolean }      // 3D-L: cam = the projection it is made for (walk toward the camera = 0), z = Enable Z Axis on, own = our 3D library
export interface MotionLib { poses: LibPose[]; anims: LibAnim[] }

// the person bones a library pose drives (ids of bipedBones)
const LIMBS: [string, string, string | null, number, number, number | null][] = [      // upper, lower, end, index in a / l (upper, lower), foot index in f
  ["uaR", "faR", null, 0, 1, null], ["uaL", "faL", null, 2, 3, null],
];
const LEGS: [string, string, string, number, number, number][] = [["thR", "shR", "ftR", 0, 1, 0], ["thL", "shL", "ftL", 2, 3, 1]];
export const LIB_BONES = STD;
// the library drives the person skeleton's bones by id (hips, chest, uaR...). A skeleton missing some of them still works: the missing
// parts just don't move (a character without feet, a bone removed in the Character Editor); hips + chest are needed
// 3D-L: any biped skeleton works through its bone mapping (core/boneMap.ts): hips + an arm + a leg found (or the person skeleton's hips + chest)
export const canUseLibrary = (r: Rig | null): boolean => { if (!r) return false; if (["hips", "chest"].every((id) => r.bones.some((b) => b.id === id))) return true; const m = boneMap(r); return !!m.hips && !!(m.uaR || m.uaL) && !!(m.thR || m.thL); };
export const libMissing = (r: Rig | null): string[] => { if (!r) return LIB_BONES; const m = boneMap(r); return LIB_BONES.filter((id) => !m[id]); };
const libBones = (r: Rig) => LIB_BONES.filter((id) => r.bones.some((b) => b.id === id));
const legLen = (r: Rig) => { const th = r.bones.find((b) => b.id === "thR") ?? r.bones.find((b) => b.id === "thL"), sh = r.bones.find((b) => b.id === "shR") ?? r.bones.find((b) => b.id === "shL"); return th ? restAt(th, 0).len + (sh ? restAt(sh, 0).len : 0) : 150; };
// 3D-L: the pose math runs on the rig's alias (standard bone ids, core/boneMap.ts) and comes back to its own bones
function viaMap(r: Rig, f: (q: Rig) => Rig): Rig {
  const m = boneMap(r); if (isIdentity(r, m)) return f(r);
  const o = f(aliasRig(r, m));
  return { ...r, pose: toReal(r, m, o.pose, r.pose), fw: toReal(r, m, o.fw, r.fw ?? {}), root: o.root, pins: o.pins, view: o.view };
}

// the bones' values for a library pose (seen values: degrees on screen in the pose's own view, relative to the rest)
function seen(r: Rig, p: SRPose): Map<string, number> {
  const side = p.v !== "f", sl = side ? 90 : 0, by = new Map(r.bones.map((b) => [b.id, b])), out = new Map<string, number>(), A = p.a ?? [0, 0, 0, 0], L = p.l ?? [0, 0, 0, 0], F = p.f ?? [0, 0];
  const rest = (id: string) => { const b = by.get(id); return b ? restAt(b, sl).ang : 90; };
  out.set("hips", p.b ?? 0); out.set("chest", p.s ?? 0); out.set("neck", p.h ?? 0); out.set("head", 0);
  for (const [u, lo, , iu, il] of LIMBS) { out.set(u, 90 + A[iu] - rest(u)); out.set(lo, A[il]); out.set(u.replace("ua", "ha"), 0); }
  for (const [u, lo, ft, iu, il, fi] of LEGS) {
    out.set(u, 90 + L[iu] - rest(u)); out.set(lo, L[il]);
    if (!side) { out.set(ft, 0); continue; }
    const chain = (p.b ?? 0) + L[iu] + L[il], fR = p.fe === "abs" || p.fe === "rel" ? F[fi] : F[fi] - chain;      // flat feet: level on the ground + the offset
    out.set(ft, fR - (rest(ft) - 0));
  }
  // 3D-L: no chest (a stickman's one body line from the pelvis): the spine's bend turns the hips and the thighs take it back - the body
  // bows from the pelvis, the legs stay where they are
  if (by.has("hips") && !by.has("chest")) { const sp = out.get("chest") ?? 0; out.set("hips", (out.get("hips") ?? 0) + sp); for (const t of ["thR", "thL"]) if (out.has(t)) out.set(t, out.get(t)! - sp); out.set("chest", 0); }
  // a slot without a bone passes its turn to the next bone down (no neck: the head takes the nod, no shin: the foot hangs from the thigh)
  for (const k of LIB_BONES) { if (!by.has(k) || !out.has(k)) continue; let P = STD_PARENT[k], add = 0; while (P && !by.has(P)) { add += out.get(P) ?? 0; P = STD_PARENT[P]; } if (add) out.set(k, out.get(k)! + add); }
  return out;
}
const fwSignOf = (b: Bone) => (Math.sin((restAt(b, 90).ang * Math.PI) / 180) < -0.3 ? 1 : -1);
// a library pose on a rig: its bones' angles (front pose -> side to side, side pose -> forward / back), standing on the ground
// options (as in Tooner for Blender's pose panel): exaggerate = every bone further from its rest (1 = as drawn), mirror = the pose
// with left and right exchanged, groups = only these body parts take the pose (the others keep theirs)
export interface PoseOpt { exaggerate?: number; mirror?: boolean; groups?: Group[] }
export type Group = "body" | "head" | "arms" | "hands" | "legs" | "feet";
export const GROUPS: Record<Group, string[]> = { body: ["hips", "chest"], head: ["neck", "head"], arms: ["uaR", "faR", "uaL", "faL"], hands: ["haR", "haL"], legs: ["thR", "shR", "thL", "shL"], feet: ["ftR", "ftL"] };
export const GROUP_OF: Record<string, Group> = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, bs]) => bs.map((b) => [b, g as Group])));
function finish(r: Rig, nr: Rig, opt: PoseOpt): Rig {
  let out = nr;
  if (opt.exaggerate !== undefined && opt.exaggerate !== 1) { const k = opt.exaggerate, sc = (o: Record<string, number> | undefined) => Object.fromEntries(Object.entries(o ?? {}).map(([b, v]) => [b, LIB_BONES.includes(b) ? v * k : v])); out = { ...out, pose: sc(out.pose), fw: sc(out.fw) }; }
  if (opt.mirror) {      // left <-> right: side turns flip, forward / back stays
    const cp = counterparts(out), m = (id: string) => cp.get(id) ?? id, P = out.pose, F = out.fw ?? {};
    out = { ...out, pose: Object.fromEntries(Object.keys(P).map((b) => [b, -(P[m(b)] ?? 0)])), fw: Object.fromEntries(Object.keys(F).map((b) => [b, F[m(b)] ?? 0])), root: out.root ? { ...out.root, x: -out.root.x } : out.root };
  }
  return out;
}
function onlyGroups(r: Rig, nr: Rig, groups?: Group[]): Rig {
  if (!groups || groups.length === 6) return nr;
  const pose = { ...r.pose }, fw = { ...(r.fw ?? {}) };
  for (const b of LIB_BONES) if (groups.includes(GROUP_OF[b])) { pose[b] = nr.pose[b] ?? 0; fw[b] = nr.fw?.[b] ?? 0; }
  return { ...nr, pose, fw, root: groups.includes("body") || groups.includes("legs") ? nr.root : r.root, pins: r.pins };
}
// stand on the ground: the lowest point (any joint, the head's bottom) on the feet line, as seen in view sl
function ground(r: Rig, nr: Rig, sl: number): Rig {
  const M = poseBones({ ...nr, root: { x: 0, y: 0 } }, sl), M0 = poseBones({ ...r, pose: {}, sd: undefined, fw: {}, root: undefined, pins: undefined }, 0);
  const low = (MM: Map<string, number[]>, rr: Rig, a: number) => { let y = -Infinity; for (const b of rr.bones) { const m = MM.get(b.id)! as never, t = boneTip(m, restAt(b, a).len); y = Math.max(y, (m as number[])[5], t[1]); } const hd = rr.bones.find((q) => q.role === "head"); if (hd) { const m = MM.get(hd.id)!; y = Math.max(y, m[5] + restAt(hd, a).len * 0.1); } return y; };
  return { ...nr, root: { x: nr.root?.x ?? 0, y: low(M0 as never, r, 0) - low(M as never, nr, sl) } };
}
// the 3D directions -> the rig's two angles. Each bone's world direction = its drawn-view angle on screen (exact) + the depth (d3:
// front-drawn z = toward the viewer's front per on-screen length, side-drawn x = sideways); solved down the chain exactly as the rig
// builds it (core/rig.ts: world = parent's world * Rz(side turn) * Rx(forward swing), the rest direction of the drawn view), taking the
// swing nearest the 2D one (an arm raised overhead stays a side turn, it does not flip into a half-turn forward swing)
type M3 = number[];
const mul3 = (A: M3, B: M3): M3 => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));
const turn3 = (side: number, fw: number): M3 => { const a = (side * Math.PI) / 180, b = (fw * Math.PI) / 180, cz = Math.cos(a), sz = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b); return mul3([cz, -sz, 0, sz, cz, 0, 0, 0, 1], [1, 0, 0, 0, cx, sx, 0, -sx, cx]); };
const wrapD = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
function dirRig(nr: Rig, drawn: Rig, a: number, side: boolean, d3: { k: "z" | "x"; v: Record<string, number> }): Rig {
  const A = screenAngles(drawn, a), by = new Map(nr.bones.map((b) => [b.id, b])), lib = new Set(libBones(nr)), W = new Map<string, M3>(), rad = Math.PI / 180;
  const root = nr.bones.find((b) => !b.parent)!, tilt = nr.pose[root.id] ?? 0;      // the hips' side turn: an on-screen tilt of everything (undone here)
  const pose = { ...nr.pose }, fw = { ...(nr.fw ?? {}) }, legFw = new Map<string, number>();
  const wOf = (b: Bone): M3 => {
    let w = W.get(b.id); if (w) return w;
    const P = b.parent ? by.get(b.parent) : undefined;
    if (!P) { w = turn3(0, (fw[b.id] ?? 0) * fwSignOf(b)); W.set(b.id, w); return w; }      // the hips: their pitch only (as the rig)
    const WP = wOf(P);
    if (lib.has(b.id) && !/^ft/.test(b.id)) {
      const t = ((A.get(b.id) ?? 90) - tilt) * rad, c = Math.cos(t), s = Math.sin(t), dep = d3.v[b.id] ?? 0;
      const D = side ? [dep, s, c] : [c, s, dep], n = Math.hypot(D[0], D[1], D[2]);
      const v = [0, 1, 2].map((k) => (WP[k] * D[0] + WP[3 + k] * D[1] + WP[6 + k] * D[2]) / n);      // in the parent's frame (the transpose)
      const rh = restAt(b, a).ang * rad, u = [Math.cos(rh) * Math.cos(a * rad), Math.sin(rh), Math.cos(rh) * Math.sin(a * rad)];
      const R = Math.hypot(u[1], u[2]), dl = Math.atan2(u[1], u[2]), ac = Math.acos(Math.max(-1, Math.min(1, R > 1e-6 ? v[2] / R : 0)));      // Rx(phi) u has z = R cos(phi + dl)
      const prior = (fw[b.id] ?? 0) * fwSignOf(b) * rad, ph = [ac - dl, -ac - dl].reduce((p, q) => (Math.abs(wrapD((q - prior) / rad)) < Math.abs(wrapD((p - prior) / rad)) ? q : p));
      const wy = u[1] * Math.cos(ph) + u[2] * Math.sin(ph), th = Math.atan2(v[1], v[0]) - Math.atan2(wy, u[0]);
      // (owner 2026-12-19, Max / Mia "Sit down" fault) a bone pointing almost straight forward / back: its side turn is ill-defined there - a
      // small sideways spread (knees a little apart) came out as a ~90 deg side turn that swung the shin below it out sideways (crossed
      // shins from the front). Keep the forward swing, drop that side turn
      const sideTurn = side && /^(th|sh|ua|fa)/.test(b.id) && Math.abs(v[2]) > 0.85 && Math.abs(wrapD(th / rad)) > 75 ? 0 : wrapD(th / rad);      // (side-drawn poses: a front-drawn one is matched on screen after)
      pose[b.id] = sideTurn; fw[b.id] = wrapD(ph / rad) * fwSignOf(b);
    } else if (/^ft/.test(b.id) && !side) {      // a front-drawn foot stays as level as drawn: the leg's forward swings taken back off
      fw[b.id] = (fw[b.id] ?? 0) - (legFw.get(b.parent!) ?? 0);
    }
    if (/^(th|sh)/.test(b.id)) legFw.set(b.id, (legFw.get(b.parent!) ?? 0) + (fw[b.id] ?? 0));
    w = mul3(WP, turn3(pose[b.id] ?? 0, (fw[b.id] ?? 0) * fwSignOf(b))); W.set(b.id, w); return w;
  };
  nr.bones.forEach(wOf);
  return { ...nr, pose, fw };
}
// the bones' on-screen angles of `nr` in view a matched to those of `target` (front: their side turns, side: their forward swings), the
// hips first, then out along the limbs - a few rounds (a child's angle depends on its parent's)
const screenAngles = (q: Rig, a: number) => { const M = poseBones({ ...q, view: a, root: { x: 0, y: 0 } }, a), out = new Map<string, number>(); for (const [k, m] of M) out.set(k, (Math.atan2(m[1], m[0]) * 180) / Math.PI); return out; };
const wrapA = wrapD;
function matchView(nr: Rig, target: Rig, a: number, side: boolean): Rig {
  const T = screenAngles(target, a), ids = libBones(nr); let q = nr;
  for (let round = 0; round < 6; round++) {
    let worst = 0;
    for (const id of ids) {
      const tA = T.get(id); if (tA === undefined) continue; const cur = screenAngles(q, a).get(id)!, d = wrapA(tA - cur); worst = Math.max(worst, Math.abs(d)); if (Math.abs(d) < 0.02) continue;
      if (!side) { q = { ...q, pose: { ...q.pose, [id]: (q.pose[id] ?? 0) + d } }; continue; }
      const f0 = q.fw?.[id] ?? 0, t1 = { ...q, fw: { ...(q.fw ?? {}), [id]: f0 + 1 } }, slope = wrapA(screenAngles(t1, a).get(id)! - cur) || 1;      // which way a forward swing turns it on screen
      q = { ...q, fw: { ...(q.fw ?? {}), [id]: f0 + d / slope } };
    }
    if (worst < 0.05) break;
  }
  return q;
}
export const libPoseRig = (r: Rig, p: SRPose, opt: PoseOpt = {}): Rig => viaMap(r, (q) => libPoseStd(q, p, opt));
function libPoseStd(r: Rig, p: SRPose, opt: PoseOpt = {}): Rig {
  const two = twoAngles(r), side = p.v !== "f", vals = seen(r, p), by = new Map(r.bones.map((b) => [b.id, b]));
  const pose = { ...r.pose }, fw = { ...(r.fw ?? {}) };
  for (const [id, v] of vals) {
    const b = by.get(id); if (!b) continue;
    if (!two) { pose[id] = v; continue; }
    if (!side) { pose[id] = v; fw[id] = 0; }
    else if (!b.parent) { fw[id] = v * fwSignOf(b); pose[id] = 0; }      // the hips: a bow seen from the side
    else { fw[id] = v * fwSignOf(b); pose[id] = 0; }
  }
  const other = two && !!p.d3;      // G3: a 3D library pose
  const k = legLen(r) / 150;
  let base: Rig = { ...r, pose, fw, pins: undefined, root: { x: (p.x ?? 0) * k, y: 0 } };
  if (other) {      // G3: every bone's 3D direction = its drawn-view angle (exact) + the depth (d3), turned into the two angles; then the drawn view matched exactly
    const p2 = { ...p }; delete p2.d3; const r2 = libPoseStd(r, p2, {}), a = side ? 90 : 0;
    base = matchView(dirRig(base, r2, a, side, p.d3!), r2, a, side);
  }
  let nr: Rig = finish(r, base, opt);
  if (!p.ng) nr = ground(r, nr, side ? 90 : 0);
  if (p.lift) nr = { ...nr, root: { x: nr.root!.x, y: nr.root!.y - p.lift * k } };
  if (p.hk && two) nr = handsOnKnees(nr, p.hk, p.hko ?? 0);
  return onlyGroups(r, nr, opt.groups);
}
// owner 2026-12-14 (reference sheet: sitting / kneeling, the hands rest ON the knees in every view): hk = which hands. The arm reaches
// the wrist to just behind the top of its knee: one arm pose fitted to all five drawn views at once, so the result is the pose's own
// angles (plays, keys and turns like any pose) and the hand lies over the knee from every side
function handsOnKnees(r: Rig, hk: "R" | "L" | "RL", out = 0): Rig {
  const VIEWS = [0, 45, 90, 135, 180];
  let q = r;
  for (const sd of hk.split("") as ("R" | "L")[]) {
    const ua = "ua" + sd, fa = "fa" + sd, ha = "ha" + sd, th = "th" + sd, by = (id: string) => q.bones.find((b) => b.id === id);
    if (!by(ua) || !by(fa) || !by(th)) continue;
    const hl = by(ha) ? restAt(by(ha)!, 90).len : 0.4 * restAt(by(fa)!, 90).len;
    // the wrist goal in each view: on top of the knee (the hand drapes over its front); the legs do not move here
    const side = sd === "R" ? -1 : 1;      // the character's outward side seen from the front (out = on the outer side of the knee, in hand lengths)
    const goal = VIEWS.map((a) => { const m = poseBones(q, a).get(th)!, L = restAt(by(th)!, a).len, [kx, ky] = boneTip(m, L), s = Math.hypot(m[0], m[1]) || 1;
      return [kx - (m[0] / s) * s * 0.1 * hl + side * out * hl * Math.cos((a * Math.PI) / 180), ky - (m[1] / s) * s * 0.1 * hl - 0.6 * hl * (1 - 0.5 * Math.min(1, out))]; });
    const wrist = (x: Rig, a: number) => { const m = poseBones(x, a).get(fa)!; return boneTip(m, restAt(by(fa)!, a).len); };
    // one arm pose for all the views at once (a real 3D reach, not one per view): the side turn + forward swing of the upper arm and
    // forearm that bring the wrist nearest its goal in every view, kept near where the pose had it (no flailing); the elbow bends forward only
    const k0 = [q.pose[ua] ?? 0, q.fw?.[ua] ?? 0, q.pose[fa] ?? 0, q.fw?.[fa] ?? 0];
    const at = (k: number[]): Rig => ({ ...q, pose: { ...q.pose, [ua]: k[0], [fa]: k[2] }, fw: { ...(q.fw ?? {}), [ua]: k[1], [fa]: Math.max(0, k[3]) } });
    const cost = (k: number[]) => { const x = at(k); let e = 0; VIEWS.forEach((a, i) => { const [wx, wy] = wrist(x, a); e += (wx - goal[i][0]) ** 2 + (wy - goal[i][1]) ** 2;
        if (a === 0 || a === 180) { const M = poseBones(x, a), sh = M.get(ua)!, el = M.get(fa)!, out = Math.abs(el[4] - (sh[4] + wx) / 2) - 0.05 * restAt(by(ua)!, a).len; if (out > 0) e += 2 * out * out; } });      // from the front / back the elbow stays over the line shoulder - wrist (no chicken wings)
      return e + 0.05 * k.reduce((t, v, i) => t + (v - k0[i]) ** 2, 0); };
    const descend = (s0: number[]) => { let k = [...s0], c = cost(k);
      for (let step = 16; step >= 0.25; step /= 2) for (let it = 0, moved = true; moved && it < 60; it++) { moved = false;
        for (let i = 0; i < 4; i++) for (const d of [step, -step]) { const t = [...k]; t[i] += d; const ct = cost(t); if (ct < c) { k = t; c = ct; moved = true; } }
        for (const [i, j] of [[0, 1], [1, 3], [0, 2], [2, 3]]) for (const di of [step, -step]) for (const dj of [step, -step]) { const t = [...k]; t[i] += di; t[j] += dj; const ct = cost(t); if (ct < c) { k = t; c = ct; moved = true; } } }
      return { k, c }; };
    let best = descend(k0);      // a few starts (the pose's own, the arm swung forward, out to the side): the reach has more than one valley
    for (const s0 of [[k0[0], k0[1] + 40, k0[2], k0[3] + 20], [k0[0] + 25, k0[1] + 20, k0[2], k0[3]], [k0[0] - 25, k0[1] + 20, k0[2], k0[3]]]) { const b = descend(s0); if (b.c < best.c) best = b; }
    q = at(best.k);
    // the hand drapes over the knee: bent down at the wrist (seen from the side it hangs at about 70°, the fingers over the kneecap)
    const hb = by(ha); if (hb) { const fa90 = poseBones(q, 90).get(fa)!, ang = (Math.atan2(fa90[1], fa90[0]) * 180) / Math.PI, sg = fwSignOf(hb); q = { ...q, fw: { ...(q.fw ?? {}), [ha]: (70 - ang) * sg } }; }
  }
  return q;
}
// a pose of your own (saved from a character: its bones' values as they are)
export interface MyPose { id: string; n: string; cat: string; tags?: string; native: { pose: Record<string, number>; fw: Record<string, number>; root: { x: number; y: number } } }
// (3D-L: kept by standard slot - a pose saved on one skeleton plays on any other; a spine of several bones is kept as its whole bend)
export const capturePose = (r: Rig): MyPose["native"] => { const m = boneMap(r); return { pose: toStd(r, m, r.pose), fw: toStd(r, m, r.fw), root: { x: r.root?.x ?? 0, y: r.root?.y ?? 0 } }; };
export const myPoseRig = (r: Rig, m: MyPose, opt: PoseOpt = {}): Rig => viaMap(r, (q) => myPoseStd(q, m, opt));
function myPoseStd(r: Rig, m: MyPose, opt: PoseOpt = {}): Rig {
  const nr = finish(r, { ...r, pose: { ...r.pose, ...m.native.pose }, fw: { ...(r.fw ?? {}), ...m.native.fw }, root: { ...m.native.root }, pins: undefined }, opt);
  return onlyGroups(r, nr, opt.groups);
}
export const anyPoseRig = (r: Rig, p: SRPose | MyPose, opt: PoseOpt = {}): Rig => ("native" in p ? myPoseRig(r, p as MyPose, opt) : libPoseRig(r, p as SRPose, opt));

// ---- in-betweens (as in Tooner for Blender): how the character gets from the last key to this pose ----
// style: smooth | snappy (overshoots and settles) | elastic (wobbles) | bounce | stepped (pops) | linear; amount 0..1;
// hold 0..1 = "breaks": the old pose holds that share of the gap first; anticipate 0..1 = a small wind-up the other way; overlap =
// frames: parts further from the body arrive later (head / arms / thighs 1 step, forearms / shins 2, hands / feet 3); parts =
// a style per body part
export type InStyle = "smooth" | "snappy" | "elastic" | "bounce" | "stepped" | "linear";
export interface Behaviour { style: InStyle; amount: number; hold: number; anticipate: number; overlap: number; parts?: Partial<Record<Group, InStyle>> }
export const DEFAULT_BEH: Behaviour = { style: "snappy", amount: 0.5, hold: 0, anticipate: 0, overlap: 1.5 };
export const DEPTH: Record<string, number> = { hips: 0, chest: 0, neck: 1, head: 1, uaR: 1, uaL: 1, thR: 1, thL: 1, faR: 2, faL: 2, shR: 2, shL: 2, haR: 3, haL: 3, ftR: 3, ftL: 3 };
const propsOfBone = (b: string, two: boolean) => (two ? ["rig.r." + b, "rig.f." + b] : ["rig.r." + b]);
export function styleSegment(s: Scene, id: Id, p: string, from: number, st: InStyle, a: number): Scene {
  const sel = [{ id, p, f: from }];
  if (st === "stepped") return easeKeys(s, sel, "hold");
  if (st === "linear") return easeKeys(s, sel, "linear");
  if (st === "smooth") return easeKeys(easeKeys(s, sel, "ease"), sel, "ease");
  return fxKeys(s, sel, st === "snappy" ? { k: "overshoot", a: 0.3 + 1.7 * a } : st === "elastic" ? { k: "elastic", a: 0.4 + 1.2 * a, n: 3, d: 7 - 3 * a } : { k: "bounce", a: 0.3 + 0.6 * a, n: 3 });
}
// key a pose at frame f with the in-between behaviour from the character's previous key (pose = the target rig values)
export function keyPoseBehaved(s: Scene, id: Id, target: Rig, f: number, beh: Behaviour = DEFAULT_BEH, groups?: Group[]): Scene {
  const r = rigOf(s.nodes[id]); if (!r) return s;
  const two = twoAngles(r), tr = s.anim?.tracks[id] ?? {}, bm = boneMap(r), gOf = (b: string) => GROUP_OF[slotOf(r, b, bm) ?? ""], bones = drivenBones(r, bm).filter((b) => !groups || groups.length === 6 || groups.includes(gOf(b)));
  const hc = new Set([bm.hips, bm.chest].filter(Boolean));
  const all = bones.flatMap((b) => propsOfBone(b, two)).concat(["rig.root.x", "rig.root.y"]);
  // the last pose's frame: the body's keys (the parts further out may sit a few frames later - overlap)
  let prev: number | undefined; const body = all.filter((p) => /^rig\.root\./.test(p) || (/^rig\.(r|f)\./.test(p) && hc.has(p.slice(6)))), from = body.some((p) => tr[p]?.length) ? body : all;
  for (const p of from) for (const k of tr[p] ?? []) if (k.f < f - 0.5 && (prev === undefined || k.f > prev)) prev = k.f;
  const gap = prev === undefined ? 0 : f - prev, start = prev === undefined ? f : prev + gap * Math.min(0.9, beh.hold);
  const val = (p: string): number => { const b = p.slice(6), v = p.startsWith("rig.root.") ? (target.root as Record<string, number> | undefined)?.[p.slice(9)] ?? 0 : p.startsWith("rig.f.") ? target.fw?.[b] ?? 0 : target.pose[b] ?? 0; return v; };
  const old = (p: string): number | undefined => { const t = tr[p]; return t?.length && prev !== undefined ? Number(valueAt(t, prev)) : undefined; };
  let out = s;
  for (const p of all) {
    const bone = p.startsWith("rig.root.") ? "hips" : slotOf(r, p.slice(6), bm) ?? "", delay = prev === undefined ? 0 : Math.round(beh.overlap * (DEPTH[bone] ?? 1)), vNew = val(p), vOld = old(p);
    if (vOld !== undefined && prev !== undefined) {
      if (beh.hold > 0 && gap > 2) out = setKey(out, id, p, Math.round(start), vOld);
      if (beh.anticipate > 0 && gap > 3 && Math.abs(vNew - vOld) > 1e-6) out = setKey(out, id, p, Math.round(start + (f - start) * 0.35), vOld + (vOld - vNew) * beh.anticipate * 0.6);
    }
    out = setKey(out, id, p, f + delay, vNew);
    if (prev !== undefined) {      // the move into this pose gets the style (the part's own when set)
      const keys = out.anim!.tracks[id][p], into = [...keys].filter((k) => k.f < f + delay - 0.5).pop();
      if (into) out = styleSegment(out, id, p, into.f, beh.parts?.[GROUP_OF[bone]] ?? beh.style, beh.amount);
    }
  }
  return out;
}
// blend from the rig's pose toward a library pose (0 = as it is, 1 = the pose)
export function blendRig(r: Rig, to: Rig, u: number): Rig {
  if (u >= 1) return to; if (u <= 0) return r;
  const mix = (a: Record<string, number> | undefined, b: Record<string, number> | undefined) => { const o: Record<string, number> = { ...(a ?? {}) }; for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) o[k] = (a?.[k] ?? 0) + ((b?.[k] ?? 0) - (a?.[k] ?? 0)) * u; return o; };
  return { ...to, pose: mix(r.pose, to.pose), fw: mix(r.fw, to.fw), root: { x: (r.root?.x ?? 0) + ((to.root?.x ?? 0) - (r.root?.x ?? 0)) * u, y: (r.root?.y ?? 0) + ((to.root?.y ?? 0) - (r.root?.y ?? 0)) * u } };
}
// keys for every value a pose sets, at frame f
function keyRig(s: Scene, id: Id, r: Rig, f: number, groups?: Group[]): Scene {
  let out = s;
  const bm = boneMap(r);
  for (const b of drivenBones(r, bm)) { if (groups && groups.length < 6 && !groups.includes(GROUP_OF[slotOf(r, b, bm) ?? ""])) continue; out = setKey(out, id, "rig.r." + b, f, r.pose[b] ?? 0); if (twoAngles(r)) out = setKey(out, id, "rig.f." + b, f, r.fw?.[b] ?? 0); }
  out = setKey(out, id, "rig.root.x", f, r.root?.x ?? 0); out = setKey(out, id, "rig.root.y", f, r.root?.y ?? 0);
  return out;
}
// apply a pose to a character (blend u), keyed at frame f when key is on
export function applyLibPose(s: Scene, charId: Id, p: SRPose | MyPose, opt: { u?: number; key?: boolean; frame?: number; turn?: boolean; beh?: Behaviour } & PoseOpt = {}): Scene {
  const r = rigOf(s.nodes[charId]); if (!r) return s;
  let to = anyPoseRig(r, p, opt); if (opt.turn && !("native" in p)) to = { ...to, view: (p as SRPose).v === "f" ? 0 : 90 };
  const nr = blendRig(r, to, opt.u ?? 1); let out = setRig(s, charId, () => nr);
  if (opt.key) out = opt.beh ? keyPoseBehaved(out, charId, rigOf(out.nodes[charId])!, opt.frame ?? 0, opt.beh, opt.groups) : keyRig(out, charId, rigOf(out.nodes[charId])!, opt.frame ?? 0, opt.groups);
  return out;
}
// how far one cycle of a walking / running animation carries the character (side view, character units)
export function cycleTravel(r: Rig, a: LibAnim): number {
  if (!a.travel) return 0;
  const kp = a.keys.find((q) => q[0] === a.travel!.key)?.[1] ?? a.keys[0][1], pr = libPoseRig(r, kp), M = poseBones({ ...pr, root: { x: 0, y: 0 } }, 90), bm = boneMap(r);
  const ank = (k: string) => { const id = bm["sh" + k] ?? bm["th" + k], b = id ? pr.bones.find((q) => q.id === id) : undefined; return b ? boneTip(M.get(b.id)!, restAt(b, 90).len)[0] : 0; };
  return Math.abs(ank("R") - ank("L")) * a.travel.steps * (a.travel.factor ?? 1);
}
// put an animation on a character from frame `start`: every key of the clip (24 fps clips, scaled to the scene's fps and the speed),
// repeated `loops` times when it loops; travel = it moves forward (side views) by its stride
export function applyLibAnim(s: Scene, charId: Id, a: LibAnim, opt: { start?: number; loops?: number; speed?: number; travel?: boolean; beh?: Behaviour } & PoseOpt = {}): { scene: Scene; end: number } {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r) return { scene: s, end: opt.start ?? 0 };
  const fps = s.anim?.fps ?? 24, k = fps / 24 / Math.max(0.1, opt.speed ?? 1), start = opt.start ?? 0, loops = a.loop ? Math.max(1, Math.round(opt.loops ?? 2)) : 1;
  let out = s; const fr = (f: number) => Math.round(start + f * k);
  for (let c = 0; c < loops; c++) for (const [f, p] of a.keys) {
    if (c < loops - 1 && f >= a.len && a.loop) continue;      // the closing key of a cycle = the next cycle's first
    const tg = anyPoseRig(r, p, opt), at = fr(c * a.len + f);      // (K5: your own animations have native keys)
    out = opt.beh ? keyPoseBehaved(out, charId, tg, at, opt.beh, opt.groups) : keyRig(out, charId, tg, at, opt.groups);
  }
  const end = fr(loops * a.len);
  const dir = Math.sin((viewSide(r.view).a * Math.PI) / 180) * (viewSide(r.view).mirror ? -1 : 1);
  if (opt.travel !== false && a.travel && Math.abs(dir) > 0.3 && !r.stage?.on) {
    const d = cycleTravel(r, a) * Math.abs(ch.t.sx || 1) * Math.sign(dir), x0 = ch.t.x;
    for (let c = 0; c <= loops; c++) out = setKey(out, charId, "t.x", fr(c * a.len), x0 + d * c);
  }
  if (out.anim && out.anim.frames < end) out = { ...out, anim: { ...out.anim, frames: end } };
  return { scene: setRig(out, charId, (q) => q), end };
}

// a view turn as an animation preset: from the view at frame f0 to `to` (any angle: past 360 keeps turning) over len frames, with a style;
// via = a turn that goes there and comes back (look back over the shoulder)
export function keyTurn(s: Scene, id: Id, to: number, f0: number, len: number, style: InStyle, amount = 0.5, back = false): Scene {
  const r = rigOf(s.nodes[id]); if (!r) return s;
  const tr = s.anim?.tracks[id]?.["rig.view"], from = tr?.length ? Number(valueAt(tr, f0)) : r.view;
  let out = setKey(s, id, "rig.view", f0, from);
  if (back) { out = setKey(out, id, "rig.view", f0 + Math.round(len / 2), to); out = setKey(out, id, "rig.view", f0 + len, from); out = styleSegment(out, id, "rig.view", f0, style, amount); return styleSegment(out, id, "rig.view", f0 + Math.round(len / 2), style, amount); }
  out = setKey(out, id, "rig.view", f0 + len, to);
  return styleSegment(out, id, "rig.view", f0, style, amount);
}
// K5: the character's animation on the timeline (its bone keys) -> an animation of your own: one key per keyed frame, the rig's angles
// (as a saved pose) - it plays on any person skeleton (Library / 3D Motion, category "User Created")
export function captureAnim(s: Scene, charId: Id, name: string, poseAt: (s: Scene, f: number) => Scene): LibAnim | null {
  const tr = s.anim?.tracks[charId] ?? {}, fs = [...new Set(Object.entries(tr).filter(([k]) => /^rig\.(r|f|root)\./.test(k)).flatMap(([, ks]) => ks.map((q) => q.f)))].sort((a, b) => a - b);
  if (fs.length < 2) return null;
  const f0 = fs[0], keys = fs.map((f) => { const r = rigOf(poseAt(s, f).nodes[charId]); return [f - f0, { native: capturePose(r!) }] as [number, SRPose]; });
  return { id: "my_" + Date.now().toString(36), n: name.trim() || "My animation", cat: "User Created", len: fs[fs.length - 1] - f0, loop: false, keys };
}

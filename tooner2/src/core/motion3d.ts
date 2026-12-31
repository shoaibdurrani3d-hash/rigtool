// V5 3D Motion -> 2D (TOONER2_FEATURE_PLAN.md section 9 "V5 plan"; Cartoon Animator's "Import 3D Motion"): a motion - a library
// animation (two angles per bone already) or a BVH mocap file - seen from any side (the projection = the character's turn), written as
// ordinary keys: bones, view, body, size (Z depth), the scene camera (tracking). Foot contact: the standing foot drives the root motion
// (no sliding) and IK keeps planted feet on the ground (crouch / bounce with the ground offset); hand contact pins still hands.
import type { Id, Scene } from "./types";
import { CAMK, poseNode, removeKeys, setKey, valueAt, type Key } from "./anim";
import { fwSign, boneAngle, boneTip, counterparts, poseBones, restAt, rigOf, setRig, solveIK2, turnBone, twinRig, twoAngles, viewRig, viewSide, withPins, solvePose, type Aim, type Bone, type Rig } from "./rig";
import { anyPoseRig, cycleTravel, type LibAnim } from "./motionLib";
import { aliasRig, boneMap, drivenBones, isIdentity, slotOf, toReal, TOES, type BoneMap } from "./boneMap";
import { toeRollAt } from "./toes";
import { spriteSetOf, type SpriteRef } from "./sprites";
import { motionHands } from "./motionHands";
import { gestureOfName, type Curls } from "./boneHand";
const spriteRefName = (ref: SpriteRef): string => ("sheet" in ref ? ref.sheet : "lib" in ref ? `Hand ${ref.i + 1}` : ref.own.name);
import { affApply, affInv, affMul, affOf, worldAff, type Aff } from "./geom";

export interface M3Opts {
  proj: number; turnWith: boolean; lockHip: boolean; start: number; loops: number; blend: number;      // Projection tab + Apply
  ground: number; footContact: boolean; handContact: boolean; root: boolean; flip: boolean; speed: number;      // Motion tab (ground: % of the height, + = higher)
  neck: number; torso: number; hip: number; zOn: boolean; zAmount: number; footRot: boolean; backChar: boolean;      // Body tab (offsets in %)
  head?: number;      // how far the head's own turn of the recording is played (1 = as recorded, 0 = the head stays with the body): its row is the Facial Clip row, core/headRow.ts
  track: boolean; follow: "x" | "xy"; smooth: number; lead: number;      // Camera tab (smooth in seconds, lead in % of the height)
  mIn?: number; mOut?: number;      // 3D-1 mark in / out: the part of the motion used (its own frames; none = all of it)
  // 3D-2 Body tab (Cartoon Animator's set): offsets in DEGREES (+ = leaning forward; the old % neck / torso / hip stay for bands made
  // before), Z strength 0 - 600 (zAmount), Back Character auto / on / off, the toe: Toe Roll (+ bend %), Foot Contact on the toe tip
  pk?: import("./anim").Key[];      // 3D-9 projection keys inside a clip (the motion's own frames -> degrees): the projection blends between them
  nDeg?: number; tDeg?: number; hDeg?: number; back?: "auto" | "on" | "off"; toeRoll?: boolean; toeBend?: number; toeContact?: boolean;
}
// V5.1: a motion put on the timeline (a band): what it was made from and with which settings, so it can be opened and changed again
export interface M3Band { id: string; name: string; src: { kind: "lib"; id: string; d3?: boolean } | { kind: "bvh"; id: string; name: string }; o: M3Opts; start: number; end: number }
export const CAM3 = "rig.m3cam";      // V5.1: the keyable 3D camera (the projection angle) - a track on the character
export const M3_DEFAULT: M3Opts = { proj: 45, turnWith: true, lockHip: false, start: 0, loops: 2, blend: 4, ground: 0, footContact: true, handContact: false, root: true, flip: false, speed: 1, neck: 100, torso: 100, hip: 100, zOn: false, zAmount: 300, footRot: true, backChar: false, track: false, follow: "x", smooth: 0.4, lead: 0, head: 0 };      // head 0 (owner 2026-12-31: "make the face disconnected with 3d motion, it will work via head turn, puppet face and face expressions"): the recorded look of the head is kept in the clip but off
// a BVH clip, kept as the world positions of the joints the person skeleton needs (24 fps, BVH units, Y up)
export interface BvhClip { id: string; name: string; n: number; j: Record<string, number[]>; fc?: Record<string, number[]>; from?: string; look?: number[]; post?: { neck: number; head: number }; loop?: 1; hands?: string }      // post = how far this recording's neck and head lean forward in a person who just stands (its markers, not its acting); loop = first and last frame meet; hands = the hand shapes of this motion (a library motion's name) · 3D-9 fc: finger joint bends per frame ("L.index" -> [b1, b2, b3] x frames, 0..1 = 0..90 deg from rest); from = "fbx"
export type M3Source = { kind: "lib"; anim: LibAnim } | { kind: "bvh"; clip: BvhClip };
export const sourceName = (s: M3Source) => (s.kind === "lib" ? s.anim.n : s.clip.name);

// ---------------- BVH ----------------
interface BJ { name: string; parent: number; off: number[]; ch: string[]; end?: number[] }
export function parseBvh(text: string): { joints: BJ[]; frames: number[][]; dt: number } {
  const tk = text.split(/\s+/).filter(Boolean); let i = 0; const joints: BJ[] = [], stack: number[] = [];
  const num = () => parseFloat(tk[i++]);
  while (i < tk.length && tk[i].toUpperCase() !== "MOTION") {
    const t = tk[i++], T = t.toUpperCase();
    if (T === "ROOT" || T === "JOINT") { joints.push({ name: tk[i++], parent: stack.length ? stack[stack.length - 1] : -1, off: [0, 0, 0], ch: [] }); }
    else if (T === "END") { i++; joints.push({ name: "__end", parent: stack[stack.length - 1], off: [0, 0, 0], ch: [] }); }      // "End Site"
    else if (T === "{") stack.push(joints.length - 1);
    else if (T === "}") { const j = stack.pop()!; if (joints[j]?.name === "__end") { const p = joints[j].parent; joints[p].end = joints[j].off; joints.splice(j, 1); } }
    else if (T === "OFFSET") { const j = joints[joints.length - 1]; j.off = [num(), num(), num()]; }
    else if (T === "CHANNELS") { const n = Math.round(num()), j = joints[joints.length - 1]; j.ch = tk.slice(i, i + n); i += n; }
  }
  while (i < tk.length && !/^frames:$/i.test(tk[i])) i++; i++;
  const nf = Math.round(num()); while (i < tk.length && !/^time:$/i.test(tk[i])) i++; i++; const dt = num() || 1 / 30;
  const nc = joints.reduce((a, j) => a + j.ch.length, 0), frames: number[][] = [];
  for (let f = 0; f < nf && i + nc <= tk.length; f++) { const row: number[] = []; for (let c = 0; c < nc; c++) row.push(num()); frames.push(row); }
  return { joints, frames, dt };
}
type M4 = number[];      // 3 x 4 row-major [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]
const mm = (a: M4, b: M4): M4 => { const o: M4 = new Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c]; o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3]; } return o; };
const rot = (ax: string, d: number): M4 => { const r = (d * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return ax === "x" ? [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0] : ax === "y" ? [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0] : [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
const tr = (x: number, y: number, z: number): M4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const pt = (m: M4, p: number[]) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
// the joints the person skeleton needs, found by name (Mixamo, CMU, Truebones...)
const ALIAS: Record<string, string[]> = {
  hips: ["hips", "pelvis", "root", "hip"], spine: ["spine", "abdomen", "lowerback", "spine0", "spine01"], chest: ["spine2", "chest", "upperchest", "spine3", "spine1", "thorax", "spine02", "spine03"], neck: ["neck", "neck1", "neck01"], head: ["head"],
  sR: ["rightarm", "rightupperarm", "rshldr", "upperarmr", "rarm", "rightuparm", "upperarm_r"], eR: ["rightforearm", "rightlowerarm", "rforearm", "lowerarmr", "rightelbow", "forearmr", "lowerarm_r"], wR: ["righthand", "rhand", "handr", "rightwrist", "hand_r"],
  hR: ["rightupleg", "rightthigh", "rthigh", "upperlegr", "rightupperleg", "rhip", "thighr", "thigh_r"], kR: ["rightleg", "rightshin", "rshin", "lowerlegr", "rightlowerleg", "rightknee", "calfr", "calf_r"], aR: ["rightfoot", "rfoot", "footr", "rightankle", "foot_r"], tR: ["righttoebase", "righttoe", "rtoe", "toer", "rightball", "ball_r", "toes_r"],
};
for (const k of ["sR", "eR", "wR", "hR", "kR", "aR", "tR"]) ALIAS[k[0] + "L"] = ALIAS[k].map((q) => q.replace(/right/g, "left").replace(/^r(?=[a-z])/, "l").replace(/r$/, "l").replace(/_r$/, "_l"));
const NEED = ["hips", "chest", "neck", "head", "sR", "eR", "wR", "hR", "kR", "aR", "sL", "eL", "wL", "hL", "kL", "aL"];
export const bvhToClip = (text: string, name: string) => parsedToClip(parseBvh(text), name);
// 3D-9 the finger joints (Mixamo LeftHandIndex1, Unreal index_01_l, Character Creator CC_Base_L_Index1, Blender f_index.01.L / thumb.01.L):
// side, finger, joint 1..3 (knuckle -> tip; 4 = the end)
const FWORD: [RegExp, string][] = [[/thumb/, "thumb"], [/index|pointer/, "index"], [/middle/, "middle"], [/ring/, "ring"], [/pinky|little/, "pinky"]];
// the bend (deg) at each inner point of a polyline: wrist, joint 1, 2, 3, tip -> 3 bends
const bends = (p: number[][]): number[] => { const o: number[] = []; for (let k = 1; k < p.length - 1; k++) { const a = [p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1], p[k][2] - p[k - 1][2]], b = [p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1], p[k + 1][2] - p[k][2]], la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]); o.push(la < 1e-9 || lb < 1e-9 ? 0 : (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)))) * 180) / Math.PI); } return o; };
export function fingerOf(name: string): { side: "L" | "R"; f: string; i: number } | null {
  const n = name.toLowerCase().replace(/^.*:/, ""), fw = FWORD.find(([re]) => re.test(n)); if (!fw) return null;
  const side = /left/.test(n) ? "L" : /right/.test(n) ? "R" : /(^|[_.\s])l([_.\s\d]|$)|[_.]l$|\dl$/.test(n) ? "L" : /(^|[_.\s])r([_.\s\d]|$)|[_.]r$|\dr$/.test(n) ? "R" : null; if (!side) return null;
  const d = /(\d+)(?!.*\d)/.exec(n); const i = d ? parseInt(d[1], 10) : 0; return i >= 1 && i <= 4 ? { side, f: fw[1], i } : null;
}
export function parsedToClip(P: { joints: BJ[]; frames: number[][]; dt: number; rest?: number[] }, name: string): { clip: BvhClip; missing: string[] } {
  const { joints, frames, dt } = P, norm = (n: string) => n.toLowerCase().replace(/^.*:/, "").replace(/[^a-z0-9_]/g, "");
  const idx: Record<string, number> = {};
  for (const [k, al] of Object.entries(ALIAS)) { for (const a of al) { const j = joints.findIndex((q) => norm(q.name) === a); if (j >= 0) { idx[k] = j; break; } } }
  if (idx.chest === undefined && idx.spine !== undefined) idx.chest = idx.spine;
  const nOut = Math.max(1, Math.round(((frames.length - 1) * dt) * 24) + 1), out: Record<string, number[]> = {};
  const keys = [...Object.keys(ALIAS), "top", "fR", "fL", "tR2", "tL2"]; for (const k of keys) out[k] = [];
  const world = (row: number[]): M4[] => { const W: M4[] = []; let c = 0;
    joints.forEach((j, q) => { let m = tr(j.off[0], j.off[1], j.off[2]); let tx = 0, ty = 0, tz = 0; const rs: M4[] = [];
      for (const ch of j.ch) { const v = row[c++] ?? 0, L = ch.toLowerCase(); if (L === "xposition") tx = v; else if (L === "yposition") ty = v; else if (L === "zposition") tz = v; else rs.push(rot(L[0], v)); }
      if (tx || ty || tz) m = tr(j.off[0] + tx, j.off[1] + ty, j.off[2] + tz);
      for (const r of rs) m = mm(m, r); W[q] = j.parent >= 0 ? mm(W[j.parent], m) : m; });
    return W; };
  // 3D-9 fingers: each finger's 3 joints (+ its end), their bends at rest (BVH: no turns; FBX: its bind pose) taken off
  const fcOut: Record<string, number[]> = {}, fj: { side: "L" | "R"; f: string; q: number[]; tip: (W: M4[]) => number[]; rest: number[] }[] = [];
  { const by = new Map<string, number>(); joints.forEach((j, q) => { const g = fingerOf(j.name); if (g) by.set(`${g.side}.${g.f}.${g.i}`, q); });
    const R0 = world(P.rest ?? new Array(frames[0]?.length ?? 0).fill(0));
    for (const side of ["L", "R"] as const) for (const [, f] of FWORD) { const q = [1, 2, 3].map((i) => by.get(`${side}.${f}.${i}`)); if (q.some((x) => x === undefined)) continue; const qs = q as number[], q4 = by.get(`${side}.${f}.4`);
      const tip = (W: M4[]) => q4 !== undefined ? pt(W[q4], [0, 0, 0]) : joints[qs[2]].end ? pt(W[qs[2]], joints[qs[2]].end!) : (() => { const a = pt(W[qs[1]], [0, 0, 0]), b = pt(W[qs[2]], [0, 0, 0]); return [2 * b[0] - a[0], 2 * b[1] - a[1], 2 * b[2] - a[2]]; })();
      const w = idx[side === "L" ? "wL" : "wR"]; if (w === undefined) continue; const pts0 = [pt(R0[w], [0, 0, 0]), ...qs.map((x) => pt(R0[x], [0, 0, 0])), tip(R0)];
      fj.push({ side, f, q: qs, tip, rest: bends(pts0) }); } }
  for (let f = 0; f < nOut; f++) {
    const src = Math.min(frames.length - 1, (f / 24) / dt), f0 = Math.floor(src), u = src - f0, A = world(frames[f0]), B = world(frames[Math.min(frames.length - 1, f0 + 1)]);
    const P = (q: number, local = [0, 0, 0]) => { const a = pt(A[q], local), b = pt(B[q], local); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
    for (const [k, q] of Object.entries(idx)) out[k].push(...P(q).map((v) => Math.round(v * 100) / 100));
    const endOf = (q: number | undefined, key: string) => { if (q === undefined) return; const e = joints[q].end ?? joints.find((x) => x.parent === q)?.off; if (e) out[key].push(...P(q, e).map((v) => Math.round(v * 100) / 100)); };
    endOf(idx.head, "top"); endOf(idx.wR, "fR"); endOf(idx.wL, "fL"); endOf(idx.tR ?? idx.aR, idx.tR !== undefined ? "tR2" : "tR"); endOf(idx.tL ?? idx.aL, idx.tL !== undefined ? "tL2" : "tL");
    if (fj.length) { const W0 = A, Pq = (q: number) => pt(W0[q], [0, 0, 0]);
      for (const g of fj) { const w = idx[g.side === "L" ? "wL" : "wR"]; if (w === undefined) continue; const pts = [Pq(w), ...g.q.map(Pq), g.tip(W0)]; const b = bends(pts).map((v, k) => Math.max(0, Math.min(1, (v - g.rest[k]) / 90)));
        (fcOut[g.side + "." + g.f] ??= []).push(...b.map((v) => Math.round(v * 100) / 100)); } }
  }
  for (const k of Object.keys(out)) if (!out[k].length) delete out[k];
  return { clip: { id: "bvh_" + Date.now().toString(36), name, n: nOut, j: out, ...(Object.keys(fcOut).length ? { fc: fcOut } : {}) }, missing: NEED.filter((k) => !out[k]) };
}

// ---------------- the motion as per-frame values on a rig ----------------
interface Fr { pose: Record<string, number>; fw: Record<string, number>; rx: number; ry: number; fwd: number; lat: number; yaw: number; look?: number; aim?: Record<string, Aim>; feet?: { R: [number, number]; L: [number, number] } }      // feet = where the toes are from the hips on the ground (sideways, forward, as lat / fwd); look = the head turned from the way the hips face (deg, + = its left)
const wrapD = (d: number) => ((d % 360) + 540) % 360 - 180;
const lerpAim = (a: Record<string, Aim>, b: Record<string, Aim>, u: number): Record<string, Aim> => Object.fromEntries(Object.entries(a).map(([k, p]) => { const q = b[k]; if (!q) return [k, p]; if ("dir" in p && "dir" in q) { const v = [0, 1, 2].map((i) => p.dir[i] + (q.dir[i] - p.dir[i]) * u), l = Math.hypot(v[0], v[1], v[2]) || 1; return [k, { dir: [v[0] / l, v[1] / l, v[2] / l] }]; } if ("pitch" in p && "pitch" in q) return [k, { pitch: p.pitch + (q.pitch - p.pitch) * u }]; return "turn" in p && "turn" in q ? [k, { turn: [0, 1, 2].map((i) => p.turn[i] + wrapD(q.turn[i] - p.turn[i]) * u) as [number, number, number] }] : [k, p]; }));
const lerpFr = (a: Fr, b: Fr, u: number): Fr => {
  const mix = (p: Record<string, number>, q: Record<string, number>) => { const o: Record<string, number> = {}; for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) o[k] = (p[k] ?? 0) + ((q[k] ?? 0) - (p[k] ?? 0)) * u; return o; };
  return { pose: mix(a.pose, b.pose), fw: mix(a.fw, b.fw), rx: a.rx + (b.rx - a.rx) * u, ry: a.ry + (b.ry - a.ry) * u, fwd: a.fwd + (b.fwd - a.fwd) * u, lat: a.lat + (b.lat - a.lat) * u, yaw: a.yaw + wrapD(b.yaw - a.yaw) * u, ...(a.look !== undefined && b.look !== undefined ? { look: a.look + (b.look - a.look) * u } : {}), ...(a.aim && b.aim ? { aim: lerpAim(a.aim, b.aim, u) } : {}), ...(a.feet && b.feet ? { feet: { R: [0, 1].map((i) => a.feet!.R[i] + (b.feet!.R[i] - a.feet!.R[i]) * u) as [number, number], L: [0, 1].map((i) => a.feet!.L[i] + (b.feet!.L[i] - a.feet!.L[i]) * u) as [number, number] } } : {}) };
};
export const legOf = (r: Rig) => { const m = boneMap(r), th = r.bones.find((b) => b.id === (m.thR ?? m.thL)), sh = r.bones.find((b) => b.id === (m.shR ?? m.shL)); return th ? restAt(th, 90).len + (sh ? restAt(sh, 90).len : 0) : 150; };
// a library animation: its keys (each a pose already on the ground), linear between them; `keys` = the motion frames that hold a key
// 3D-1 mark in / out: only frames [a, b] of a motion, starting at its own frame 0 (the travel / turn counted from the mark in)
export function trimFrames(M: { at: (t: number) => Fr; len: number; keys: number[] }, a?: number, b?: number): { at: (t: number) => Fr; len: number; keys: number[] } {
  const A = Math.max(0, Math.min(M.len - 1, a ?? 0)), B = Math.max(A + 1, Math.min(M.len, b ?? M.len)); if (A <= 0 && B >= M.len) return M;
  const f0 = M.at(A), at = (t: number): Fr => { const f = M.at(A + Math.max(0, Math.min(B - A, t))); return { ...f, fwd: f.fwd - f0.fwd, lat: f.lat - f0.lat, yaw: f.yaw - f0.yaw }; };
  return { at, len: B - A, keys: [0, ...M.keys.filter((k) => k > A && k < B).map((k) => k - A), B - A] };
}
function libFrames(r: Rig, a: LibAnim, flip: boolean): { at: (t: number) => Fr; len: number; keys: number[] } {
  const kL = legOf(r) / 150;      // 3D-L: a true 3D motion's body turn (yaw) + where it goes (go) per key
  const ks = a.keys.map(([f, p]) => { const q = anyPoseRig(r, p, { mirror: flip }); return { f, v: { pose: { ...q.pose }, fw: { ...(q.fw ?? {}) }, rx: q.root?.x ?? 0, ry: q.root?.y ?? 0, fwd: (p.go?.[0] ?? 0) * kL, lat: (p.go?.[1] ?? 0) * kL, yaw: p.yaw ?? 0 } as Fr }; });
  const at = (t: number): Fr => { if (t <= ks[0].f) return ks[0].v; const L = ks[ks.length - 1]; if (t >= L.f) return L.v; let i = 1; while (ks[i].f < t) i++; const A = ks[i - 1], B = ks[i]; return lerpFr(A.v, B.v, (t - A.f) / (B.f - A.f || 1)); };
  return { at, len: a.len, keys: ks.map((k) => k.f) };
}
// a BVH clip on a rig: each bone's 3D direction (in the body's own frame) -> its side turn (seen from the front) + forward swing (from
// the side), exactly the two angles the rig draws with; the body's turn -> yaw; the hips' path -> forward / sideways / height
// (3D-L: worked out on the rig's alias - standard bone ids - and given back to its own bones: any biped skeleton)
function bvhFrames(r: Rig, c: BvhClip, o: M3Opts): { at: (t: number) => Fr; len: number; keys: number[] } {
  const m = boneMap(r); if (isIdentity(r, m)) return bvhFramesStd(r, c, o);
  const R = bvhFramesStd(aliasRig(r, m), c, o); return { ...R, at: (t) => { const f = R.at(t); return { ...f, pose: toReal(r, m, f.pose), fw: toReal(r, m, f.fw) }; } };
}
/** when each foot of a recording stands on the ground: low and (nearly) still (1 / 0 per frame) */
export function contactsOf(c: BvhClip): { R: number[]; L: number[] } {
  const hit = CONTACT.get(c); if (hit) return hit; const leg = (() => { const g = (k: string) => c.j[k]?.slice(0, 3); const h = g("hR"), k = g("kR"), a = g("aR"), d = (p?: number[], q?: number[]) => (p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : 0); return d(h, k) + d(k, a) || 80; })();
  const one = (S: "R" | "L"): number[] => { const A = c.j["a" + S], T = c.j["t" + S] ?? A; if (!A || !T) return new Array(c.n).fill(0); const y = (P: number[], f: number) => P[f * 3 + 1], v = (P: number[], f: number) => { const a = Math.max(0, f - 1), b = Math.min(c.n - 1, f + 1); return Math.hypot(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]) / Math.max(1, b - a); };
    const low = (P: number[]) => { const q = Array.from({ length: c.n }, (_, f) => y(P, f)).sort((a, b) => a - b); return q[Math.floor(q.length * 0.06)]; }, lA = low(A), lT = low(T);
    const o = Array.from({ length: c.n }, (_, f) => ((y(T, f) < lT + 0.045 * leg && v(T, f) < 0.022 * leg) || (y(A, f) < lA + 0.045 * leg && v(A, f) < 0.022 * leg) ? 1 : 0));
    for (let f = 1; f < c.n - 1; f++) if (!o[f] && o[f - 1] && o[f + 1]) o[f] = 1; for (let f = 0; f < c.n; ) { let e = f; while (e < c.n && o[e] === o[f]) e++; if (o[f] && e - f < 3 && f > 0 && e < c.n) for (let k = f; k < e; k++) o[k] = 0; f = e; } return o; };
  const out = { R: one("R"), L: one("L") }; CONTACT.set(c, out); return out;
}
const CONTACT = new WeakMap<BvhClip, { R: number[]; L: number[] }>();
/** a recording whose head hangs forward all the time (head markers sit on the forehead): most of that is taken off; a real nod stays */
export function postureOf(c: BvhClip): { neck: number; head: number } {
  const lean = (a: string, b: string): number => { const A = c.j[a], B = c.j[b], R = c.j.hR, L = c.j.hL, H = c.j.hips, C = c.j.neck; if (!A || !B || !R || !L || !H || !C) return 0; const q: number[] = [];
    for (let f = 0; f < c.n; f++) { const i = f * 3; let rx = R[i] - L[i], rz = R[i + 2] - L[i + 2]; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l; const ux = C[i] - H[i], uy = C[i + 1] - H[i + 1], uz = C[i + 2] - H[i + 2]; if (uy < 0.8 * Math.hypot(ux, uy, uz)) continue;      // (only while the body is upright)
      q.push((Math.atan2((B[i] - A[i]) * rz - (B[i + 2] - A[i + 2]) * rx, B[i + 1] - A[i + 1]) * 180) / Math.PI); }
    if (q.length < 6) return 0; q.sort((x, y) => x - y); const m = q[q.length >> 1]; return m > 10 ? (m - 8) * 0.8 : m < -8 ? (m + 6) * 0.8 : 0; };
  return { neck: lean("neck", "head"), head: c.look ? 0 : lean("head", "top") };
}
/** the lean the head keeps through the whole recording, the way it looks (deg: forward, to its left) */
const OWN = new WeakMap<BvhClip, { fwd: number; side: number }>();
function ownLean(c: BvhClip): { fwd: number; side: number } {
  const had = OWN.get(c); if (had) return had; const B = c.j.head, T = c.j.top, R = c.j.hR, L = c.j.hL, F: number[] = [], S: number[] = [];
  for (let f = 0; f < c.n; f++) { const i = f * 3; let rx = R[i] - L[i], rz = R[i + 2] - L[i + 2]; const l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l; const ang = (P: number[], Q: number[]) => { const dx = Q[i] - P[i], dy = Q[i + 1] - P[i + 1], dz = Q[i + 2] - P[i + 2]; return [(Math.atan2(-(dx * rx + dz * rz), dy) * 180) / Math.PI, (Math.atan2(dx * rz - dz * rx, dy) * 180) / Math.PI]; };
    const h = ang(B, T), s = h[0], w = h[1], k = ((c.look?.[f] ?? 0) * Math.PI) / 180; S.push(s * Math.cos(k) - w * Math.sin(k)); F.push(w * Math.cos(k) + s * Math.sin(k)); }
  const mid = (q: number[]) => q.sort((a, b) => a - b)[q.length >> 1] ?? 0, o = { fwd: mid(F), side: mid(S) }; OWN.set(c, o); return o;
}
function flatFeet(c: BvhClip): { R: number; L: number } {
  const C = contactsOf(c), one = (S: "R" | "L"): number | null => { const A = c.j["a" + S], T = c.j["t" + S + "2"] ?? c.j["t" + S]; if (!A || !T) return null;
    const q: number[] = []; for (let f = 0; f < c.n; f++) { if (!C[S][f]) continue; const dx = T[f * 3] - A[f * 3], dy = T[f * 3 + 1] - A[f * 3 + 1], dz = T[f * 3 + 2] - A[f * 3 + 2]; q.push((Math.atan2(-dy, Math.hypot(dx, dz)) * 180) / Math.PI); }
    if (q.length < 3) return null; q.sort((a, b) => a - b); return q[Math.floor(q.length * 0.35)]; };      // (a heel that lifts makes the slope steeper: take a flat one)
  const R = one("R"), L = one("L"); return { R: Math.max(-10, Math.min(65, R ?? L ?? 25)), L: Math.max(-10, Math.min(65, L ?? R ?? 25)) };
}
/** A recording without its tremor: markers shake a little in every frame, and a drawn outline shows it (owner 2026-12-31: "why is there vibration").
 *  Every joint is laid on a smooth curve (a parabola through the frames round it): over 11 frames while it is slow, over 5 while it is fast, so a punch keeps
 *  its snap. The ends of a loop still meet. */
const STEADY = new WeakMap<BvhClip, BvhClip>(), SG = (m: number) => Array.from({ length: 2 * m + 1 }, (_, i) => { const k = i - m; return (3 * (3 * m * m + 3 * m - 1 - 5 * k * k)) / ((4 * m * m - 1) * (2 * m + 3)); });
export function steadyClip(c: BvhClip): BvhClip {
  const had = STEADY.get(c); if (had) return had; const n = c.n, H = c.j.hips; if (n < 8 || !H) return c;
  const run = (P: number[], d: number, off: number[], m: number): number[] => { const w = SG(m), o = new Array<number>(P.length), at = (f: number, i: number): number => { if (f >= 0 && f < n) return P[f * d + i]; if (c.loop) { const t = f < 0 ? -1 : 1; return P[(f - t * (n - 1)) * d + i] + t * off[i]; } const e = f < 0 ? 0 : n - 1, q = 2 * e - f; return 2 * P[e * d + i] - P[Math.max(0, Math.min(n - 1, q)) * d + i]; }; for (let f = 0; f < n; f++) for (let i = 0; i < d; i++) { let v = 0; for (let k = -m; k <= m; k++) v += w[k + m] * at(f + k, i); o[f * d + i] = v; } return o; };
  const T = [0, 1, 2].map((i) => H[(n - 1) * 3 + i] - H[i]), leg = legCm(c), j: Record<string, number[]> = {};
  for (const [key, P] of Object.entries(c.j)) { if (P.length < n * 3) { j[key] = P; continue; } const slow = run(run(P, 3, T, 5), 3, T, 3), fast = run(P, 3, T, 2), mid = run(P, 3, T, 4), o = new Array<number>(P.length), rel = (f: number, i: number) => mid[f * 3 + i] - (key === "hips" ? 0 : H[f * 3 + i]);
    const v = Array.from({ length: n }, (_, f) => { const a = Math.max(0, f - 2), b = Math.min(n - 1, f + 2); return Math.hypot(rel(b, 0) - rel(a, 0), rel(b, 1) - rel(a, 1), rel(b, 2) - rel(a, 2)) / (b - a) / leg; });
    for (let f = 0; f < n; f++) { let u = 0, z = 0; for (let k = Math.max(0, f - 3); k <= Math.min(n - 1, f + 3); k++) { u = Math.max(u, v[k]); z++; } void z; const t = Math.max(0, Math.min(1, (u - 0.012) / 0.05)), w = t * t * (3 - 2 * t); for (let i = 0; i < 3; i++) o[f * 3 + i] = slow[f * 3 + i] + (fast[f * 3 + i] - slow[f * 3 + i]) * w; }
    j[key] = o; }
  const out: BvhClip = { ...c, j, ...(c.look ? { look: run(run(c.look, 1, [c.look[n - 1] - c.look[0]], 6), 1, [c.look[n - 1] - c.look[0]], 4) } : {}) }; STEADY.set(c, out); STEADY.set(out, out); return out;
}
const legCm = (c: BvhClip): number => { const g = (k: string) => c.j[k]?.slice(0, 3), d = (p?: number[], q?: number[]) => (p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : 0), h = g("hR"), k = g("kR"), a = g("aR"); return d(h, k) + d(k, a) || 80; };
function bvhFramesStd(r: Rig, c: BvhClip, o: M3Opts): { at: (t: number) => Fr; len: number; keys: number[] } {
  const J = (k: string, f: number) => { const a = c.j[k]; return a ? [a[f * 3], a[f * 3 + 1], a[f * 3 + 2]] : null; };
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len3 = (a: number[]) => Math.hypot(a[0], a[1], a[2]);
  const bvhLeg = (() => { const h = J("hR", 0), k = J("kR", 0), a = J("aR", 0); return h && k && a ? len3(sub(h, k)) + len3(sub(k, a)) : 1; })(), K = legOf(r) / Math.max(1e-6, bvhLeg);
  const hipsC = (f: number) => J("hips", f)!;
  const rightDir = (f: number) => { const R = J("hR", f), L = J("hL", f); const v = R && L ? sub(R, L) : sub(J("sR", f) ?? [1, 0, 0], J("sL", f) ?? [0, 0, 0]); const l = Math.hypot(v[0], v[2]) || 1; return [v[0] / l, 0, v[2] / l]; };
  const yawRaw: number[] = []; const f0 = rightDir(0);
  for (let f = 0; f < c.n; f++) { const v = rightDir(f); yawRaw.push((Math.atan2(f0[2] * v[0] - f0[0] * v[2], f0[0] * v[0] + f0[2] * v[2]) * 180) / Math.PI); }
  for (let f = 1; f < c.n; f++) yawRaw[f] = yawRaw[f - 1] + wrapD(yawRaw[f] - yawRaw[f - 1]);      // continuous (a spin keeps counting)
  const yaw = o.lockHip ? yawRaw : yawRaw.map((_, f) => { const w = Math.min(6, f, c.n - 1 - f); let s = 0, n = 0; for (let k = f - w; k <= f + w; k++) { s += yawRaw[k]; n++; } return s / n; });      // the window shrinks evenly at the ends: the first / last frame keep their own turn      // not locked: the hips' sway smoothed away
  const byId = new Map(r.bones.map((b) => [b.id, b])), fs = (b: Bone) => (Math.sin((restAt(b, 90).ang * Math.PI) / 180) < -0.3 ? 1 : -1);
  const PAIR: Record<string, [string, string]> = { hips: ["hips", "chest"], chest: ["chest", "neck"], neck: ["neck", "head"], head: ["head", "top"], uaR: ["sR", "eR"], faR: ["eR", "wR"], haR: ["wR", "fR"], uaL: ["sL", "eL"], faL: ["eL", "wL"], haL: ["wL", "fL"], thR: ["hR", "kR"], shR: ["kR", "aR"], ftR: ["aR", "tR2"], thL: ["hL", "kL"], shL: ["kL", "aL"], ftL: ["aL", "tL2"] };
  const flat = flatFeet(c), post = c.post ?? postureOf(c);      // the recorded foot's slope when it stands flat (its toe joint lies lower than its ankle): that is the drawn foot's rest
  const prevF: Record<string, number> = {}, prevS: Record<string, number> = {}, frames: Fr[] = [];
  const y0 = J("hips", 0)![1], h0 = hipsC(0), r0 = rightDir(0), fw0 = [r0[2], 0, -r0[0]];      // forward = up x right
  for (let f = 0; f < c.n; f++) {
    const yr = (yaw[f] * Math.PI) / 180, cs = Math.cos(yr), sn = Math.sin(yr);      // the body's frame turned by its yaw (about +Y: + = turned to its left)
    const right = [r0[0] * cs + r0[2] * sn, 0, -r0[0] * sn + r0[2] * cs], left = [-right[0], 0, -right[2]], fwd = [right[2], 0, -right[0]], hc = hipsC(f);
    const body = (p: number[]) => { const d = sub(p, hc); return [d[0] * left[0] + d[2] * left[2], -d[1], d[0] * fwd[0] + d[2] * fwd[2]]; };
    const ext = (a: string, b: string, k: number) => { const A = J(a, f), B = J(b, f); return A && B ? [A[0] + (A[0] - B[0]) * k, A[1] + (A[1] - B[1]) * k, A[2] + (A[2] - B[2]) * k] : null; };
    const pos = (k: string): number[] | null => J(k, f) ?? (k === "top" ? (J("head", f) ? [J("head", f)![0], J("head", f)![1] + bvhLeg * 0.25, J("head", f)![2]] : null) : k === "fR" ? ext("wR", "eR", 0.3) : k === "fL" ? ext("wL", "eL", 0.3) : k === "tR2" ? (J("tR", f) ?? (J("aR", f) ? [J("aR", f)![0] + fwd[0] * bvhLeg * 0.15, J("aR", f)![1] - bvhLeg * 0.05, J("aR", f)![2] + fwd[2] * bvhLeg * 0.15] : null)) : k === "tL2" ? (J("tL", f) ?? (J("aL", f) ? [J("aL", f)![0] + fwd[0] * bvhLeg * 0.15, J("aL", f)![1] - bvhLeg * 0.05, J("aL", f)![2] + fwd[2] * bvhLeg * 0.15] : null)) : null);
    const F: Record<string, number> = {}, S: Record<string, number> = {};
    for (const [bid, [a, b]] of Object.entries(PAIR)) {
      const bn = byId.get(bid), A = pos(a), B = pos(b); if (!bn || !A || !B) continue;
      const d = sub(body(B), body(A)), L = Math.hypot(d[0], d[1], d[2]) || 1;
      const fr = Math.hypot(d[0], d[1]), sd = Math.hypot(d[2], d[1]);
      F[bid] = fr > 0.3 * L ? (Math.atan2(d[1], d[0]) * 180) / Math.PI : prevF[bid] ?? restAt(bn, 0).ang;      // pointing at the camera from the front: keep the last angle
      S[bid] = sd > 0.3 * L ? (Math.atan2(d[1], d[2]) * 180) / Math.PI : prevS[bid] ?? restAt(bn, 90).ang;
      if (prevF[bid] !== undefined) F[bid] = prevF[bid] + wrapD(F[bid] - prevF[bid]); if (prevS[bid] !== undefined) S[bid] = prevS[bid] + wrapD(S[bid] - prevS[bid]);
      prevF[bid] = F[bid]; prevS[bid] = S[bid];
      if (bid === "neck" || bid === "head") S[bid] -= post[bid];
      if (bid === "ftR" || bid === "ftL") { F[bid] = restAt(bn, 0).ang; S[bid] -= flat[bid === "ftR" ? "R" : "L"]; }      // (prevS keeps the recorded angle, so it stays continuous)
    }
    const pose: Record<string, number> = {}, fwv: Record<string, number> = {};
    for (const b of r.bones) {
      if (F[b.id] === undefined) continue; const p = b.parent ? byId.get(b.parent) : undefined;
      const dF = (q: Bone) => (q.parent ? F[q.id] - restAt(q, 0).ang : 0), dS = (q: Bone) => S[q.id] - restAt(q, 90).ang;      // the hips: no on-screen tilt
      pose[b.id] = b.parent ? wrapD(dF(b) - (p && p.parent && F[p.id] !== undefined ? dF(p) : 0)) : 0;
      fwv[b.id] = wrapD(dS(b) - (p && S[p.id] !== undefined ? dS(p) : 0)) * fs(b);
    }
    // where every bone points, in the body's frame (solved exactly for the view it is seen in: solvePose)
    const aim: Record<string, Aim> = {}, lk = c.look ? (c.look[f] ?? 0) + yawRaw[f] - yaw[f] : 0, DG = 180 / Math.PI;
    for (const [bid, [p0, p1]] of Object.entries(PAIR)) { const A = pos(p0), B = pos(p1); if (!A || !B || bid === "hips") continue; const d = sub(body(B), body(A)), l = len3(d); if (l < 1e-6) continue; const v = d.map((q) => q / l);
      if (bid === "ftR" || bid === "ftL") aim[bid] = { pitch: Math.max(-60, Math.min(95, Math.atan2(v[1], Math.hypot(v[0], v[2]) * (v[2] < -0.5 && v[1] > 0.5 ? -1 : 1)) * DG - flat[bid === "ftR" ? "R" : "L"])) };
      else if (bid === "head" && c.look) { const P = ownLean(c), t = (lk * Math.PI) / 180, lean = (q: number[]) => [Math.atan2(q[0], -q[1]) * DG, Math.atan2(q[2], -q[1]) * DG], h = lean(v); const s1 = h[0] * Math.cos(t) - h[1] * Math.sin(t), f1 = h[1] * Math.cos(t) + h[0] * Math.sin(t); 
        // a head goes only as far from the chest as a neck lets it (the marks on a cap slip: a head was seen lying on its back)
        const nk = pos("neck"), ch = pos("chest"), cv = nk && ch ? sub(body(nk), body(ch)) : null, cl = cv ? lean(cv) : [0, 0], cs = cl[0] * Math.cos(t) - cl[1] * Math.sin(t), cf = cl[1] * Math.cos(t) + cl[0] * Math.sin(t), soft = (v: number, lo: number, hi: number) => { const w = wrapD(v), m = w < 0 ? lo : hi, a = Math.abs(w), k = m * 0.6; return a <= k ? w : Math.sign(w) * (k + (m - k) * Math.tanh((a - k) / (m - k))); };
        aim.head = { turn: [(cs + soft(s1 - P.side - cs, 32, 32)) * 0.8, cf + soft(f1 - (c.post ? c.post.head : P.fwd) - cf, 34, 48), lk] }; }
      else if (bid === "neck" || bid === "head") { const p = (post[bid] * Math.PI) / 180; aim[bid] = { dir: [v[0], v[1] * Math.cos(p) - v[2] * Math.sin(p), v[2] * Math.cos(p) + v[1] * Math.sin(p)] }; }
      else aim[bid] = { dir: [v[0], v[1], v[2]] }; }
    for (const S of ["R", "L"] as const) { const h = aim["ha" + S], a = aim["fa" + S]; if (!h || !a || !("dir" in h) || !("dir" in a)) continue; const w = [0, 1, 2].map((i) => a.dir[i] + (h.dir[i] - a.dir[i]) * 0.7), l = len3(w) || 1, u = w.map((q) => q / l), c0 = Math.max(-1, Math.min(1, u[0] * a.dir[0] + u[1] * a.dir[1] + u[2] * a.dir[2])), g = Math.acos(c0), mx = 0.7; const k = g > mx ? mx / g : 1, d = u.map((q, i) => a.dir[i] + (q - a.dir[i]) * k), m = len3(d) || 1; h.dir = [d[0] / m, d[1] / m, d[2] / m]; }      // (a wrist bends so far and no further; hand markers are the least sure ones)
    const dh = sub(hc, h0), toeAt = (k: string): [number, number] | null => { const q = J("t" + k, f) ?? J("a" + k, f); if (!q) return null; const d = sub(q, hc); return [-(d[0] * r0[0] + d[2] * r0[2]) * K, (d[0] * fw0[0] + d[2] * fw0[2]) * K]; }, tR = toeAt("R"), tL = toeAt("L");
    frames.push({ aim, ...(tR && tL ? { feet: { R: tR, L: tL } } : {}), pose, fw: fwv, rx: 0, ry: -(hc[1] - y0) * K, fwd: (dh[0] * fw0[0] + dh[2] * fw0[2]) * K, lat: -(dh[0] * r0[0] + dh[2] * r0[2]) * K, yaw: yaw[f] - yaw[0], ...(c.look ? { look: (c.look[f] ?? 0) + yawRaw[f] - yaw[f] } : {}) });
  }
  const at = (t: number): Fr => { const i = Math.max(0, Math.min(c.n - 1, t)), a = Math.floor(i), u = i - a; return u < 1e-6 ? frames[a] : lerpFr(frames[a], frames[Math.min(c.n - 1, a + 1)], u); };
  return { at, len: c.n - 1, keys: frames.map((_, i) => i) };
}

// ---------------- apply ----------------
export const PROPS = (r: Rig) => drivenBones(r).flatMap((b) => (twoAngles(r) ? ["rig.r." + b, "rig.f." + b] : ["rig.r." + b]));
const OFFS: Record<string, keyof M3Opts> = { neck: "neck", head: "neck", chest: "torso", hips: "hip" };
// the ankles / wrists where a frame shows them: [x, y] in the character's space as drawn (mirrored views flipped back) + the side view
export function ends(r: Rig, ids: string[]): { view: Record<string, [number, number]>; side: Record<string, [number, number]> } {
  const { a, mirror } = viewSide(r.view), cp = counterparts(r), tw = withPins(viewRig(r), a), M = poseBones(tw, a), MS = poseBones(withPins(r, 90), 90), view: Record<string, [number, number]> = {}, side: Record<string, [number, number]> = {};
  for (const id of ids) {
    const tid = mirror ? cp.get(id) ?? id : id, b = r.bones.find((q) => q.id === tid), m = M.get(tid); if (b && m) { const p = boneTip(m, restAt(b, a).len); view[id] = [mirror ? -p[0] : p[0], p[1]]; }
    const bs = r.bones.find((q) => q.id === id), ms = MS.get(id); if (bs && ms) side[id] = boneTip(ms, restAt(bs, 90).len);
  }
  return { view, side };
}
// IK in whatever view the rig is in: the limb (upper, lower) reaches (x, y) given in the character's space as drawn
function reach(r: Rig, up: string, lo: string, x: number, y: number): Rig {
  const { a, mirror } = viewSide(r.view);
  if (!mirror || !twoAngles(r)) return solveIK2(r, up, lo, x, y, a);
  const cp = counterparts(r), t = solveIK2(viewRig(r), cp.get(up) ?? up, cp.get(lo) ?? lo, -x, y, a); return twinRig(t);
}
const groundY = (r: Rig) => { let y = -Infinity; const M = poseBones({ ...r, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined }, 0); for (const b of r.bones) { const m = M.get(b.id); if (m) y = Math.max(y, m[5], boneTip(m, restAt(b, 0).len)[1]); } return y; };
export function applyMotion3D(s0: Scene, charId: Id, src0: M3Source, o: M3Opts): { scene: Scene; start: number; end: number; turns: boolean } {
  const src: M3Source = src0.kind === "bvh" ? { kind: "bvh", clip: steadyClip(src0.clip) } : src0;
  const ch0 = s0.nodes[charId], r9 = rigOf(ch0), r0 = r9?.sd ? { ...r9, sd: undefined } : r9; if (!ch0 || !r0) return { scene: s0, start: o.start, end: o.start, turns: false };
  const fps = s0.anim?.fps ?? 24, k = fps / 24 / Math.max(0.1, o.speed), st = Math.max(0, Math.round(o.start)), m0 = st + Math.max(0, Math.round(o.blend));
  const M = trimFrames(src.kind === "lib" ? libFrames(r0, src.anim, o.flip) : bvhFrames(r0, src.clip, o), o.mIn, o.mOut), loops = src.kind === "lib" && src.anim.loop ? Math.max(1, Math.round(o.loops)) : Math.max(1, Math.round(o.loops));
  const total = M.len * loops, end = m0 + Math.round(total * k), H = legOf(r0) / 0.47, fr = (t: number) => m0 + t * k;      // H = about the character's height
  const sampleT = (t: number): Fr => { const c = Math.min(loops - 1, Math.floor(t / Math.max(1e-6, M.len))), u = t - c * M.len, f = M.at(u); if (!c) return f; const L = M.at(M.len); return { ...f, fwd: f.fwd + L.fwd * c, lat: f.lat + L.lat * c, yaw: f.yaw + L.yaw * c }; };
  const turns = src.kind === "bvh" && Math.abs(sampleT(total).yaw) + Math.abs(M.at(M.len / 2).yaw) > 20;
  // clear the props this writes over [st, end]
  let s = clearMotion3D(s0, charId, st, end, o.track); const props = PROPS(r0), bm: BoneMap = boneMap(r0), slot = new Map(props.map((p) => [p, slotOf(r0, p.slice(6), bm) ?? ""]));
  const footOf = (lo: string) => (lo === bm.shR ? bm.ftR : lo === bm.shL ? bm.ftL : undefined), legEnd = { R: bm.shR ?? bm.thR, L: bm.shL ?? bm.thL };
  if (!s.anim) s = { ...s, anim: { fps: 24, frames: Math.max(48, end), tracks: {} } };
  // V5.1 the keyable 3D camera: with keys on the character's "3D camera" row each frame is seen from its keyed angle (else the band's)
  const camK = (s0.anim?.tracks[charId]?.[CAM3] ?? []) as Key[], camOn = camK.length > 0, pk = o.pk?.length ? o.pk : null, projAt = (f: number) => (camOn ? Number(valueAt(camK, f)) : pk ? Number(valueAt(pk, f - st)) : o.proj);      // 3D-9: a clip's own projection keys
  const backOn = o.back ? o.back === "on" : o.backChar, pAt = (f: number) => (o.flip ? -projAt(f) : projAt(f)) + (backOn ? 180 : 0);
  // 3D-2 Back Character Off: the character never shows its back - views past the side fold back to the front half (a character drawn
  // only from the front); Auto (default) = the view follows the camera, the back views from 135 to 180 as drawn / turned
  const fold = (v: number) => { if (o.back !== "off") return v; const n = ((v % 360) + 540) % 360 - 180; return Math.abs(n) <= 90 ? v : v - n + Math.sign(n) * (180 - Math.abs(n)); };
  // 3D-2 offsets in degrees: + leans forward (the side view's front), on the neck (or head), the chest and the hips (the legs keep their
  // angle: the upper body leans from the pelvis); which way a bone's forward swing leans is read off the rig (a probe in the side view)
  const leanOf = (() => { const R0: Rig = { ...r0, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined }, M0 = poseBones(R0, 90), memo = new Map<string, number>();
    return (id: string): number => { let v = memo.get(id); if (v !== undefined) return v; const b = r0.bones.find((q) => q.id === id); if (!b) return 0;
      const tipOf = (M: Map<string, number[]>) => { const kid = r0.bones.find((q) => q.parent === id) ?? b, m = M.get(kid.id)!; return boneTip(m as never, restAt(kid, 90).len)[0]; };
      const M1 = poseBones({ ...R0, fw: { [id]: 10 / fwSign(b) } }, 90), d = tipOf(M1 as never) - tipOf(M0 as never); v = (d >= 0 ? 1 : -1) / fwSign(b); memo.set(id, v); return v; }; })();
  const degAdd: Record<string, number> = {}; { const add = (id: string | undefined, d: number) => { if (id && d) degAdd[id] = (degAdd[id] ?? 0) + d * leanOf(id); };
    add(bm.neck ?? bm.head, o.nDeg ?? 0); add(bm.chest, o.tDeg ?? 0);
    if (o.hDeg && bm.hips) { const hb = r0.bones.find((q) => q.id === bm.hips)!, w = o.hDeg * leanOf(bm.hips) * fwSign(hb); degAdd[bm.hips] = (degAdd[bm.hips] ?? 0) + w / fwSign(hb); for (const t of [bm.thR, bm.thL]) { const tb = t ? r0.bones.find((q) => q.id === t) : undefined; if (tb) degAdd[tb.id] = (degAdd[tb.id] ?? 0) - w / fwSign(tb); } } }
  // blend in: the character as it is now, at the start
  const cur = rigOf(poseNode(s0, ch0, st))!, view0 = cur.view, p0 = pAt(st), turnK = 360 * Math.round((view0 - p0) / 360), vAt = (f: number) => pAt(f) + turnK, vBase = vAt(st);
  if (m0 > st) { for (const p of props) { const b = p.slice(6), v = p.startsWith("rig.f.") ? cur.fw?.[b] ?? 0 : cur.pose[b] ?? 0; s = setKey(s, charId, p, st, v); } if (src.kind === "bvh" && src.clip.look && bm.head) s = setKey(s, charId, "rig.v." + bm.head, st, cur.vo?.[bm.head] ?? 0); s = setKey(setKey(setKey(s, charId, "rig.view", st, view0), charId, "rig.root.x", st, cur.root?.x ?? 0), charId, "rig.root.y", st, cur.root?.y ?? 0); }
  // the motion's keys (the library's own key frames per loop; a BVH every frame), with the body offsets / flat feet / ground offset
  const kts = new Set<number>(); if (M.at(0).aim) { for (let i = 0; i <= end - m0; i++) kts.add(Math.min(total, i / k)); } else for (let c = 0; c < loops; c++) for (const q of M.keys) if (!(c > 0 && q === 0)) kts.add(c * M.len + q);
  const gOff = -(o.ground / 100) * H;
  // a recording: the pose solved exactly for the view each frame is seen in (its aims on this rig's own bones; flipped = the mirror person)
  const swapS = (q: string) => (/R$/.test(q) ? q.slice(0, -1) + "L" : /L$/.test(q) ? q.slice(0, -1) + "R" : q), aimOf = (v: Fr): Record<string, Aim> | null => { if (!v.aim || !twoAngles(r0)) return null; const o2: Record<string, Aim> = {}; for (const [sl, q] of Object.entries(v.aim)) { const id = (bm as Record<string, string | undefined>)[o.flip ? swapS(sl) : sl]; if (id) o2[id] = !o.flip ? q : "dir" in q ? { dir: [-q.dir[0], q.dir[1], q.dir[2]] } : "turn" in q ? { turn: [-q.turn[0], q.turn[1], -q.turn[2]] } : q; } return o2; };
  const viewRaw = (f: number, v: Fr) => fold((camOn || pk ? vAt(f) : vBase) + (o.turnWith ? (o.flip ? -v.yaw : v.yaw) : 0));
  // a body that sways a few degrees past exactly front (or back) would show its mirrored drawing for a moment: the jacket's buttons and the shoes jump
  // to the other side and back. Such a small swing stops at the front; a real turn goes through (owner 2026-12-31: "why is there vibration")
  const still = new Map<number, number>(); if (src.kind === "bvh") { const Z = 9, d: number[] = [], back: boolean[] = []; for (let f = m0; f <= end; f++) { const q = viewRaw(f, sampleT((f - m0) / k)); const w = Math.round(q / 180); d.push(q - 180 * w); back.push(w % 2 !== 0); }
    for (let a = 0; a < d.length; ) { if (Math.abs(d[a]) >= Z) { a++; continue; } let b = a; while (b + 1 < d.length && Math.abs(d[b + 1]) < Z) b++; const A = a ? Math.sign(d[a - 1]) : 0, B = b + 1 < d.length ? Math.sign(d[b + 1]) : 0; let sum = 0; for (let i = a; i <= b; i++) sum += d[i];
      const side = A && B ? (A === B ? A : 0) : A || B || (sum < 0 ? -1 : 1); if (side) for (let i = a; i <= b; i++) { const lo = (side > 0) !== back[i] ? 0 : 0.05; if (d[i] * side < lo) still.set(m0 + i, side * lo - d[i]); } a = b + 1; } }
  const viewAt = (f: number, v: Fr) => viewRaw(f, v) + (still.get(f) ?? 0), lookOf = (v: Fr) => Math.round(Math.max(-75, Math.min(75, o.flip ? -(v.look ?? 0) : v.look ?? 0)) * 10) / 10;
  const solved = (v: Fr, view: number, prev?: { pose: Record<string, number>; fw: Record<string, number> }, am = aimOf(v)) => { return am ? solvePose({ ...r0, pose: { ...v.pose }, fw: { ...v.fw }, z: {}, root: undefined, pins: undefined, vo: bm.head && v.look !== undefined ? { [bm.head]: lookOf(v) } : {} }, am, view, prev) : { pose: v.pose, fw: v.fw }; };
  let was: { pose: Record<string, number>; fw: Record<string, number> } | undefined;
  for (const t of [...kts].sort((x, y) => x - y)) {
    const v0 = sampleT(t), f = Math.round(fr(t)), v = v0.aim ? { ...v0, ...(was = solved(v0, viewAt(f, v0), was)) } : v0;
    for (const p of props) { const b = p.slice(6), isF = p.startsWith("rig.f."), sl = slot.get(p)!, kk = OFFS[sl] ? (o[OFFS[sl]] as number) / 100 : 1; let val = (isF ? v.fw[b] : v.pose[b]) ?? 0; if (!o.footRot && (sl === "ftR" || sl === "ftL")) val = 0; s = setKey(s, charId, p, f, val * kk + (isF ? degAdd[b] ?? 0 : 0)); }
    if (v0.aim) { const am = aimOf(v0); for (const ft of [bm.ftR, bm.ftL]) { const q = ft ? am?.[ft] : undefined; if (q && "pitch" in q) { s = setKey(s, charId, "rig.fq." + ft, f, o.footRot ? Math.round(q.pitch * 10) / 10 : 0); } } }      // 👟 the foot's own turn, for the views where its side drawing would be wrong
    s = setKey(setKey(s, charId, "rig.root.x", f, v.rx), charId, "rig.root.y", f, v.ry + gOff);
    if (v.look !== undefined && bm.head) s = setKey(s, charId, "rig.v." + bm.head, f, lookOf(v));      // the head looks where the person looked
    if (!camOn && !pk) s = setKey(s, charId, "rig.view", f, viewAt(f, v));
  }
  if (camOn || pk) for (let f = m0; f <= end; f++) { const v = sampleT((f - m0) / k); s = setKey(s, charId, "rig.view", f, viewAt(f, v)); }      // the camera moves: a view key every frame
  // 3D-9 fingers (FBX / BVH with finger joints): a bone hand gets finger + joint keys, a sprite hand the nearest gesture by name
  if (src.kind === "bvh" && src.clip.fc) s = fingerKeys(s, charId, r0, bm, src.clip, o, (f) => { const t = (f - m0) / k, L = Math.max(1e-6, M.len), u = t <= 0 ? 0 : t - Math.floor((t - 1e-9) / L) * L; return Math.round((o.mIn ?? 0) + u); }, m0, end);
  if (src.kind === "bvh" && src.clip.look && bm.head) s = steadyHead(s, charId, "rig.v." + bm.head, m0, end, Math.max(4, Math.round(fps * 0.4)));
  if (!(src.kind === "bvh" && src.clip.look) && bm.head && s.anim?.tracks[charId]?.["rig.v." + bm.head]?.length) s = setKey(s, charId, "rig.v." + bm.head, m0, 0);      // (after a recording: the head straight again)
  // BVH: ground the clip (its lowest foot over the motion stands on the ground line)
  if (src.kind === "bvh") {
    const gy = groundY(r0), idsF = [bm.ftR, bm.ftL, legEnd.R, legEnd.L].filter((q): q is string => !!q); let lowMax = -Infinity; const C = contactsOf(src.clip), restS = ends({ ...r0, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined, view: 90 } as unknown as Rig, idsF).side, deepS: number[] = [];
    for (let t = 0; t <= total; t += Math.max(1, total / 90)) { const v0 = sampleT(t), v = v0.aim ? { ...v0, ...solved(v0, 90) } : v0, rr: Rig = { ...r0, pose: v.pose, fw: v.fw, root: { x: 0, y: v.ry } }, e = ends(rr, idsF).side; lowMax = Math.max(lowMax, ...Object.values(e).map((q) => q[1]));
      const fi = Math.min(src.clip.n - 1, Math.round((o.mIn ?? 0) + (t % Math.max(1e-6, M.len || 1)))); if (C.R[fi] || C.L[fi]) deepS.push(Math.max(...idsF.map((q) => (e[q] && restS[q] ? e[q][1] - restS[q][1] : -Infinity)))); }
    deepS.sort((x, y) => x - y);      // the standing foot (of most of its stands) is what the ground is: one pointed toe does not lift or sink the whole body
    const dy = deepS.length > 2 ? -deepS[Math.floor(deepS.length * 0.6)] : gy - lowMax; if (Number.isFinite(dy) && Math.abs(dy) > 1e-6) { const T = s.anim!.tracks[charId]["rig.root.y"]; s = { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [charId]: { ...s.anim!.tracks[charId], "rig.root.y": T.map((q) => (q.f >= m0 ? { ...q, v: (q.v as number) + dy } : q)) } } } }; }
  }
  // root motion: where the body goes (forward / sideways in its own frame) seen from the camera, and its depth (Z)
  const legL = legOf(r0), nodeAt = (f: number) => poseNode(s, s.nodes[charId], f), N = end - m0;
  const fwdT: number[] = [], latT: number[] = [];
  for (let i = 0; i <= N; i++) { const v = sampleT(i / k); fwdT.push(v.fwd); latT.push(o.flip ? -v.lat : v.lat); }
  if (o.root && src.kind === "lib" && src.anim.travel) {      // a library walk / run: the standing foot drives the body (no sliding); without foot contact: the even stride
    if (o.footContact && legEnd.R && legEnd.L) {
      const sideX: Record<string, number[]> = { ftR: [], ftL: [] }, sideY: Record<string, number[]> = { ftR: [], ftL: [] };
      for (let i = 0; i <= N; i++) { const e = ends(rigOf(nodeAt(m0 + i))!, [legEnd.R, legEnd.L]).side, eR = e[legEnd.R] ?? [0, 0], eL = e[legEnd.L] ?? [0, 0]; sideX.ftR.push(eR[0]); sideX.ftL.push(eL[0]); sideY.ftR.push(eR[1]); sideY.ftL.push(eL[1]); }
      const low = Math.max(...sideY.ftR, ...sideY.ftL); let vel = 0, acc = 0;
      for (let i = 0; i <= N; i++) {
        if (i > 0) { const down = (["ftR", "ftL"] as const).filter((q) => sideY[q][i] > low - 0.06 * legL && sideY[q][i - 1] > low - 0.06 * legL);
          if (down.length) { const lowest = down.reduce((a, q) => (sideY[q][i] > sideY[a][i] ? q : a), down[0]); vel = -(sideX[lowest][i] - sideX[lowest][i - 1]); } acc += vel; }
        fwdT[i] = acc;
      }
    } else { const tv = cycleTravel(r0, src.anim);
      for (let i = 0; i <= N; i++) fwdT[i] = (tv * (i / k)) / M.len; }
  }
  if (o.root && (src.kind === "bvh" || (src.kind === "lib" && (src.anim.travel || src.anim.keys.some(([, p]) => p.go))))) {
    const t0 = ch0.t, gs = Math.abs(t0.sx || 1), D = (H * 3000) / Math.max(1, o.zAmount), zOn = o.zOn && o.zAmount > 0;      // 3D-2: strength 0 = flat
    for (let i = 0; i <= N; i++) {
      const pr = (pAt(m0 + i) * Math.PI) / 180, c = Math.cos(pr), sn = Math.sin(pr), sx = latT[i] * c + fwdT[i] * sn, depth = -latT[i] * sn + fwdT[i] * c, sc = zOn ? Math.max(0.2, Math.min(5, D / Math.max(1e-6, D - depth))) : 1, f = m0 + i;
      s = setKey(s, charId, "t.x", f, t0.x + sx * gs * sc);
      if (zOn) { s = setKey(setKey(setKey(s, charId, "t.sx", f, t0.sx * sc), charId, "t.sy", f, t0.sy * sc), charId, "t.y", f, t0.y + H * gs * (sc - 1)); }
    }
    if (m0 > st) { s = setKey(s, charId, "t.x", st, t0.x); if (zOn) s = setKey(setKey(setKey(s, charId, "t.sx", st, t0.sx), charId, "t.sy", st, t0.sy), charId, "t.y", st, t0.y); }
  }
  // contact: planted feet stay where they stand (IK; never below the ground - a lowered body crouches), still hands stay put
  const W = (f: number): Aff => { const n = nodeAt(f), P = n.parent ? worldAff(s, s.nodes[n.parent], false) : ([1, 0, 0, 1, 0, 0] as Aff); return affMul(P, affOf(n.t)); };
  const limbs: [string, string, string][] = [], add = (u?: string, l?: string, kd = "foot") => { if (u && l) limbs.push([u, l, kd]); };
  if (o.footContact || o.ground) { add(bm.thR, bm.shR); add(bm.thL, bm.shL); } if (o.handContact) { add(bm.uaR, bm.faR, "hand"); add(bm.uaL, bm.faL, "hand"); }
  if (limbs.length && twoAngles(r0)) {
    const gy = groundY(r0), info: { r: Rig; w: Aff; e: Record<string, [number, number]>; side: Record<string, [number, number]> }[] = [];
    for (let i = 0; i <= N; i++) { const r = rigOf(nodeAt(m0 + i))!, e = ends(r, limbs.map((q) => q[1])); info.push({ r, w: W(m0 + i), e: e.view, side: e.side }); }
    const toW = (i: number, p: [number, number]) => affApply(info[i].w, p[0], p[1]) as [number, number], toL = (i: number, p: [number, number]) => affApply(affInv(info[i].w), p[0], p[1]) as [number, number];
    const out: Rig[] = info.map((q) => q.r);
    const aims: (Record<string, Aim> | null)[] = src.kind === "bvh" && o.footContact ? out.map((_, i) => { const q = aimOf(sampleT(i / k)); return q && { ...q }; }) : [];
    if (src.kind === "bvh" && o.footContact) plantFeet(src.clip);
    for (const [up, lo, kind] of limbs) {
      if (src.kind === "bvh" && kind === "foot" && o.footContact) continue;
      const foot = kind === "foot", lowS = Math.max(...info.map((q) => q.side[lo]?.[1] ?? -Infinity));
      let anchor: [number, number] | null = null, still = 0;
      for (let i = 0; i <= N; i++) {
        const nat = info[i].e[lo]; if (!nat) continue; const wn = toW(i, nat), gw = toW(i, [0, gy])[1];
        let tgt: [number, number] = wn;
        if (foot) {
          const down = o.footContact && info[i].side[lo][1] > lowS - 0.06 * legL && (i === 0 || Math.abs(info[i].side[lo][0] - info[i - 1].side[lo][0]) < 0.05 * legL || o.root);
          if (down) { if (!anchor) anchor = [wn[0], Math.min(wn[1], gw)]; tgt = [o.root ? anchor[0] : wn[0], gw]; } else anchor = null;
          if (tgt[1] > gw) tgt = [tgt[0], gw];
        } else {
          const prev = i > 0 && info[i - 1].e[lo] ? toW(i - 1, info[i - 1].e[lo]) : wn; still = Math.hypot(wn[0] - prev[0], wn[1] - prev[1]) < 0.012 * legL * Math.abs(info[i].w[0] || 1) ? still + 1 : 0;
          if (still >= 3) { if (!anchor) anchor = wn; tgt = anchor; } else anchor = null;
        }
        if (Math.hypot(tgt[0] - wn[0], tgt[1] - wn[1]) < 0.25) continue;
        const ftAng = foot && footOf(lo) ? (() => { const { a, mirror } = viewSide(out[i].view), cp = counterparts(out[i]), id = mirror ? cp.get(footOf(lo)!) ?? footOf(lo)! : footOf(lo)!, m = poseBones(withPins(viewRig(out[i]), a), a).get(id); return m ? boneAngle(m) : null; })() : null;
        const L = toL(i, tgt); let nr = reach(out[i], up, lo, L[0], L[1]);
        if (foot && ftAng !== null) { const fid = footOf(lo)!, { a, mirror } = viewSide(nr.view), cp = counterparts(nr), id = mirror ? cp.get(fid) ?? fid : fid, m = poseBones(withPins(viewRig(nr), a), a).get(id); if (m) { const d = wrapD(ftAng - boneAngle(m)); nr = mirror ? twinRig(turnBone(viewRig(nr), id, d, a)) : turnBone(nr, id, d, a); } }
        out[i] = nr;
      }
    }
    // a recording says itself when a foot stands: over each stand the toes (or the heel) keep one place on the ground, and the small correction
    // this takes comes and goes softly before and after it, so no knee jumps
    function plantFeet(clip: BvhClip) {
      const C = contactsOf(clip), Lp = Math.max(1e-6, M.len), srcF = (i: number) => { const t = i / k, u = t <= 0 ? 0 : t - Math.floor((t - 1e-9) / Lp) * Lp; return Math.max(0, Math.min(clip.n - 1, Math.round((o.mIn ?? 0) + u))); };
      const all = Array.from({ length: N + 1 }, (_, i) => ends(info[i].r, [bm.shR, bm.shL, bm.ftR, bm.ftL].filter((q): q is string => !!q)).view), R0 = { ...r0, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined, view: 90 } as unknown as Rig, rest = ends(R0, [bm.shR, bm.shL, bm.ftR, bm.ftL].filter((q): q is string => !!q)).side;
      const legs: { up: string; lo: string; ft?: string; on: number[]; ank: [number, number][]; dx: number[]; dy: number[] }[] = [];
      for (const S of ["R", "L"] as const) {
        const up = bm["th" + S], lo = bm["sh" + S], ft = bm["ft" + S]; if (!up || !lo) continue; const on = Array.from({ length: N + 1 }, (_, i) => C[o.flip ? (S === "R" ? "L" : "R") : S][srcF(i)]);
        const ank = Array.from({ length: N + 1 }, (_, i) => toW(i, all[i][lo])), toe = Array.from({ length: N + 1 }, (_, i) => (ft && all[i][ft] ? toW(i, all[i][ft]) : ank[i])), gA = (i: number) => toW(i, [0, rest[lo][1]])[1], gT = (i: number) => (ft && rest[ft] ? toW(i, [0, rest[ft][1]])[1] : gA(i));
        const deepAt = (i: number) => Math.max(ank[i][1] - gA(i), toe[i][1] - gT(i));
        // seen from the front or the back a drawn foot points to one side and turns over as the body passes that view: its ankle counts there, not its toes
        // a loop is looked at with the pass before and after it, so its last frame hands over to its first one
        const ring = !!clip.loop && loops === 1 && N > 4, E0 = ring ? -N : 0, E1 = ring ? 2 * N : N, T = info[N].w[4] - info[0].w[4], at = (e: number): [number, number] => { if (!ring) return [e, 0]; const q = Math.floor(e / N); return e === E1 ? [N, T] : [e - q * N, q * T]; };
        const on2 = (e: number) => on[at(e)[0]] === 1, tx = (e: number) => { const [i, q] = at(e), z = Math.min(1, Math.abs(Math.sin((info[i].r.view * Math.PI) / 180)) / 0.5); return ank[i][0] + (toe[i][0] - ank[i][0]) * z * z * (3 - 2 * z) + q; }, deep = (e: number) => deepAt(at(e)[0]), len = E1 - E0 + 1, X = (e: number) => e - E0, dxe = new Array<number>(len).fill(0), dye = new Array<number>(len).fill(0), known = new Array<boolean>(len).fill(false);
        for (let a = E0; a <= E1; ) { if (!on2(a)) { a++; continue; } let b = a; while (b < E1 && on2(b + 1)) b++;
          if (o.root) {      // it stands where the recorded foot stood: still when that one is still, turning on the ball when that one turns. A drawn body is not as wide at the hips as a person: while the body turns, that difference goes slowly along with it (held fast it pulled both legs onto one spot)
            const er: number[] = [], vw: number[] = []; for (let e = a; e <= b; e++) { const [i, q] = at(e), v = sampleT(i / k), pr = (pAt(m0 + i) * Math.PI) / 180, ft2 = v.feet ? (o.flip ? { R: [-v.feet.L[0], v.feet.L[1]], L: [-v.feet.R[0], v.feet.R[1]] } : v.feet)[S] : null; er.push(ft2 ? info[i].w[4] + q + (ft2[0] * Math.cos(pr) + ft2[1] * Math.sin(pr)) * Math.abs(info[i].w[0]) - tx(e) : -tx(e)); vw.push(info[i].r.view); }
            const n = er.length, range = Math.max(...vw) - Math.min(...vw), w = range < 12 ? n : Math.max(5, Math.round((n * 12) / range)), sorted = [...er].sort((p, q) => p - q), med = sorted[n >> 1]; for (let i = 0; i < n; i++) { let m = med; if (w < n) { let z = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { const h = 1 + Math.cos((Math.PI * (j - i)) / (w + 1)); z += er[j] * h; c += h; } m = z / c; } dxe[X(a + i)] = er[i] - m; } }
          for (let i = a; i <= b; i++) { dye[X(i)] = -deep(i); known[X(i)] = true; } a = b + 1; }
        const soft = Math.max(3, Math.round(5 * k)), ease = (t: number) => t * t * (3 - 2 * t), dx = new Array<number>(N + 1).fill(0), dy = new Array<number>(N + 1).fill(0);
        for (let i = 0; i <= N; i++) { if (known[X(i)]) { dx[i] = dxe[X(i)]; dy[i] = dye[X(i)]; continue; } let a = i, b = i; while (a >= E0 && !known[X(a)]) a--; while (b <= E1 && !known[X(b)]) b++; const g = b - a, wa = a >= E0 ? ease(Math.max(0, 1 - (i - a) / Math.min(soft * 2, g))) : 0, wb = b <= E1 ? ease(Math.max(0, 1 - (b - i) / Math.min(soft * 2, g))) : 0;
          dx[i] = (a >= E0 ? dxe[X(a)] * wa : 0) + (b <= E1 ? dxe[X(b)] * wb : 0); dy[i] = (a >= E0 ? dye[X(a)] * wa : 0) + (b <= E1 ? dye[X(b)] * wb : 0); if (deep(i) + dy[i] > 0) dy[i] = -deep(i); }
        for (const q of [dx, dy]) for (let pass = 0; pass < 2; pass++) { const o0 = [...q], g = (i: number) => (i >= 0 && i <= N ? o0[i] : ring ? o0[(i + N * 2) % N] : o0[i < 0 ? 0 : N]); for (let i = 0; i <= N; i++) q[i] = 0.12 * g(i - 2) + 0.23 * g(i - 1) + 0.3 * g(i) + 0.23 * g(i + 1) + 0.12 * g(i + 2); }      // (a step comes down softly: a corner here is a knee that twitches)
        legs.push({ up, lo, ft, on, ank, dx, dy });
      }
      // drawn legs are thicker than a person's: feet that stand as close as recorded lie on one another, and seen from the front or the back the two legs
      // look like one. Standing, they keep most of the drawn body's own stance; a foot put across on purpose stays across
      if (o.root && legs.length === 2) { const [R, L] = legs, z = ends({ ...R0, view: 0 } as unknown as Rig, [R.lo, L.lo]).view, st0 = z[R.lo][0] - z[L.lo][0], need = new Array<number>(N + 1).fill(0), both = need.map((_, i) => { let q = 0, c = 0; for (let j = Math.max(0, i - 8); j <= Math.min(N, i + 8); j++) { const h = 1 + Math.cos((Math.PI * (j - i)) / 9); q += R.on[j] && L.on[j] ? h : 0; c += h; } return Math.max(0.7, q / c); });
        for (let i = 0; i <= N; i++) { const own = st0 * Math.cos((info[i].r.view * Math.PI) / 180) * Math.abs(info[i].w[0]), sg = Math.sign(own) || 1, sep = (R.ank[i][0] + R.dx[i] - L.ank[i][0] - L.dx[i]) * sg, t = Math.max(0, Math.min(1, sep / Math.max(1e-6, Math.abs(st0 * info[i].w[0])) / 0.5 + 1)); need[i] = sg * Math.max(0, 0.95 * Math.abs(own) - sep) * t * t * (3 - 2 * t) * both[i]; }
        for (let i = 0; i <= N; i++) { let q = 0, c = 0; for (let j = Math.max(0, i - 4); j <= Math.min(N, i + 4); j++) { const h = 1 + Math.cos((Math.PI * (j - i)) / 5); q += need[j] * h; c += h; } R.dx[i] += q / c / 2; L.dx[i] -= q / c / 2; } }
      for (const { up, lo, ft, ank, dx, dy } of legs) {
        for (let i = 0; i <= N; i++) { if (Math.hypot(dx[i], dy[i]) < 0.15 && !aims[i]) continue; if (aims[i]) { const A = toL(i, ank[i]), B = toL(i, [ank[i][0] + dx[i], ank[i][1] + dy[i]]); moveFoot(i, up, lo, B[0] - A[0], B[1] - A[1]); continue; }
          const keep = ft ? angOf(out[i], ft) : null, L = toL(i, [ank[i][0] + dx[i], ank[i][1] + dy[i]]); let nr = reach(out[i], up, lo, L[0], L[1]); if (ft && keep !== null) nr = turnTo(nr, ft, keep); out[i] = nr; }
      }
    }
    // the ankle moved by (dx, dy) as seen, at its own depth: thigh and shin are laid out again in 3D, the knee stays on its side
    function moveFoot(i: number, up: string, lo: string, dx: number, dy: number) {
      const am = aims[i]!, T = am[up], S = am[lo]; if (!T || !S || !("dir" in T) || !("dir" in S)) return; const view = out[i].view, w = (view * Math.PI) / 180, a = viewSide(view).a, L = (id: string) => restAt(r0!.bones.find((q) => q.id === id)!, a).len, l1 = L(up), l2 = L(lo), t = T.dir, q = S.dir, D0 = [0, 1, 2].map((n) => t[n] * l1 + q[n] * l2), D = [D0[0] + dx * Math.cos(w), D0[1] + dy, D0[2] + dx * Math.sin(w)], len = Math.hypot(D[0], D[1], D[2]) || 1, d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min((l1 + l2) * 0.9995, len)), n = D.map((x) => x / len);
      const along = t[0] * n[0] + t[1] * n[1] + t[2] * n[2], k0 = t.map((x, j) => x - along * n[j]), kl = Math.hypot(k0[0], k0[1], k0[2]), kn = kl > 0.03 ? k0.map((x) => x / kl) : (() => { const z = [0, 0, 1].map((x, j) => x - n[2] * n[j]), zl = Math.hypot(z[0], z[1], z[2]) || 1; return z.map((x) => x / zl); })();
      const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), s1 = Math.sqrt(Math.max(0, 1 - c * c)), t1 = n.map((x, j) => x * c + kn[j] * s1), e = n.map((x, j) => (x * d - t1[j] * l1) / l2), el = Math.hypot(e[0], e[1], e[2]) || 1;
      am[up] = { dir: [t1[0], t1[1], t1[2]] }; am[lo] = { dir: [e[0] / el, e[1] / el, e[2] / el] };
    }
    if (src.kind === "bvh" && o.footContact && aims[0]) for (let i = 0, prev: { pose: Record<string, number>; fw: Record<string, number> } | undefined; i <= N; i++) { const v = sampleT(i / k); prev = solved(v, out[i].view, prev, aims[i]); out[i] = { ...out[i], pose: { ...out[i].pose }, fw: { ...(out[i].fw ?? {}) } }; for (const b of [bm.thR, bm.shR, bm.ftR, bm.thL, bm.shL, bm.ftL]) if (b) { out[i].pose[b] = prev.pose[b]; out[i].fw![b] = !o.footRot && (b === bm.ftR || b === bm.ftL) ? 0 : prev.fw[b]; } }
    function angOf(q: Rig, id0: string): number | null { const { a, mirror } = viewSide(q.view), id = mirror ? counterparts(q).get(id0) ?? id0 : id0, m = poseBones(withPins(viewRig(q), a), a).get(id); return m ? boneAngle(m) : null; }
    function turnTo(q: Rig, id0: string, ang: number): Rig { const { a, mirror } = viewSide(q.view), id = mirror ? counterparts(q).get(id0) ?? id0 : id0, now = angOf(q, id0); if (now === null) return q; const d = wrapD(ang - now); return mirror ? twinRig(turnBone(viewRig(q), id, d, a)) : turnBone(q, id, d, a); }
    const bonesTouched = limbs.flatMap(([u, l, kd]) => (kd === "foot" && footOf(l) ? [u, l, footOf(l)!] : [u, l]));
    for (const b of bonesTouched) for (let i = 0; i <= N; i++) { s = setKey(s, charId, "rig.r." + b, m0 + i, out[i].pose[b] ?? 0); s = setKey(s, charId, "rig.f." + b, m0 + i, out[i].fw?.[b] ?? 0); }
  }
  // 3D-2 Toe Roll: the toes stay flat on the floor while the heel lifts (Toe bend %), with toe bones (Bones tab / ＋ Add toe bones)
  if (o.toeRoll !== false && twoAngles(r0)) {
    const R0: Rig = { ...r0, pose: {}, sd: undefined, fw: {}, z: {}, root: undefined, pins: undefined }, MR = poseBones({ ...R0, view: 90 }, 90), bend = (o.toeBend ?? 60) / 100;
    for (const sd of ["R", "L"]) {
      const ft = bm["ft" + sd], toe = bm["toe" + sd]; if (!ft || !toe) continue; const tb = r0.bones.find((q) => q.id === toe)!, mt = MR.get(toe); if (!mt) continue;
      const ground = boneTip(mt, restAt(tb, 90).len)[1], tol = (o.toeContact === false ? 0.02 : 0.08) * legL;
      for (let i = 0; i <= N; i++) { const v = toeRollAt(rigOf(nodeAt(m0 + i))!, ft, toe, ground, tol, bend); s = setKey(s, charId, "rig.f." + toe, m0 + i, Math.round(v * 100) / 100); }
      if (m0 > st) s = setKey(s, charId, "rig.f." + toe, st, 0);
    }
  }
  // camera tracking: the scene camera follows the character (smoothed; lead = looks ahead where it goes)
  if (o.track) {
    const X = (f: number) => { const w = W(f); return [w[4], w[5]]; }, a0 = X(st), dtc = 1 / fps, al = o.smooth > 0 ? 1 - Math.exp(-dtc / o.smooth) : 1, cam0 = s.camera;
    let cx = cam0.x, cy = cam0.y; s = setKey(s, CAMK, "x", st, cx); if (o.follow === "xy") s = setKey(s, CAMK, "y", st, cy);
    for (let f = st + 1; f <= end; f++) { const p = X(f), q = X(f - 1), lead = (o.lead / 100) * H * Math.sign(p[0] - q[0]); cx += (cam0.x + p[0] - a0[0] + lead - cx) * al; s = setKey(s, CAMK, "x", f, cx); if (o.follow === "xy") { cy += (cam0.y + p[1] - a0[1] - cy) * al; s = setKey(s, CAMK, "y", f, cy); } }
  }
  if (src.kind === "lib") s = motionHands(s, charId, src.anim.id, st, end, loops, o.flip); else if (src.clip.hands) s = motionHands(s, charId, src.clip.hands, st, end, loops, o.flip);
  if (s.anim && s.anim.frames < end) s = { ...s, anim: { ...s.anim, frames: end } };
  return { scene: setRig(s, charId, (q) => q), start: st, end, turns };
}
// the keys a 3D motion writes over [f0, f1] on one character (+ the scene camera's when it tracked) - cleared before (re)making a band
/** A head that wobbles about the angle where its drawing changes (3/4 to side...) would flicker between the two: a change shorter than
 *  `n` frames that comes back is held just before the angle. Real turns pass through as they are. */
export function steadyHead(s: Scene, charId: Id, key: string, f0: number, f1: number, n: number): Scene {
  const tr = s.anim?.tracks[charId], look = tr?.[key], vw = tr?.["rig.view"]; if (!look?.length || !vw?.length) return s; const V: number[] = [], K = look.filter((q) => q.f >= f0 && q.f <= f1);
  const A = K.map((q) => { const v = wrapD(Number(valueAt(vw as Key[], q.f)) + Number(q.v)); V.push(v); return v; }), EDGE = [67.5, 112.5, 157.5], slotAt = (v: number) => { const a = Math.abs(v), i = EDGE.filter((e) => a >= e).length; return i === 0 || i === 3 ? i : v < 0 ? -i : i; };
  const S = A.map(slotAt), out = new Map<number, number>();
  for (let guard = 0; guard < 4; guard++) { let any = false;
    for (let i = 0; i < S.length; ) { let e = i; while (e < S.length && S[e] === S[i]) e++;
      if (i > 0 && e < S.length && S[i - 1] === S[e] && K[e - 1].f - K[i].f + 1 < n) { any = true; const to = S[e], k = Math.abs(to), lo = k ? EDGE[k - 1] + 0.6 : 0, hi = k < 3 ? EDGE[k] - 0.6 : 180; for (let q = i; q < e; q++) { const sg = Math.sign(to || V[q]) || 1, a = Math.max(lo, Math.min(hi, Math.abs(V[q]))); V[q] = (k === 3 ? Math.sign(V[q]) || 1 : sg) * a; S[q] = to; out.set(q, V[q]); } }
      i = e; }
    if (!any) break; }
  if (!out.size) return s; const at = new Map([...out].map(([i, v]) => [K[i].f, Math.round((Number(K[i].v) + wrapD(v - A[i])) * 10) / 10]));
  return { ...s, anim: { ...s.anim!, tracks: { ...s.anim!.tracks, [charId]: { ...tr, [key]: look.map((q) => (at.has(q.f) ? { ...q, v: at.get(q.f)! } : q)) } } } };
}
export function clearMotion3D(s: Scene, charId: Id, f0: number, f1: number, track: boolean): Scene {
  const r0 = rigOf(s.nodes[charId]); if (!r0) return s;
  const tr0 = s.anim?.tracks[charId] ?? {}, sel: { id: Id; p: string; f: number }[] = [];
  const bmc = boneMap(r0), toeP = TOES.map((k) => bmc[k]).filter(Boolean).map((t) => "rig.f." + t);
  for (const p of [...PROPS(r0), ...toeP, ...[bmc.ftR, bmc.ftL].filter(Boolean).map((t) => "rig.fq." + t), "rig.view", ...(bmc.head ? ["rig.v." + bmc.head] : []), "rig.root.x", "rig.root.y", "t.x", "t.y", "t.sx", "t.sy"]) for (const q of tr0[p] ?? []) if (q.f >= f0 && q.f <= f1) sel.push({ id: charId, p, f: q.f });
  if (track) for (const p of ["x", "y"]) for (const q of s.anim?.tracks[CAMK]?.[p] ?? []) if (q.f >= f0 && q.f <= f1) sel.push({ id: CAMK, p, f: q.f });
  return sel.length ? removeKeys(s, sel) : s;
}
// V5.1 Motion record: thin recorded keys to the fewest that keep the curve within tol (deg / units) - per track, inside [f0, f1]
export function reduceKeys(s: Scene, id: Id, props: string[], f0: number, f1: number, tol: number): Scene {
  if (tol <= 0 || !s.anim?.tracks[id]) return s;
  const tr = { ...s.anim.tracks[id] };
  for (const p of props) {
    const ks = tr[p]; if (!ks?.length) continue;
    const inside = ks.filter((q) => q.f >= f0 && q.f <= f1 && typeof q.v === "number"); if (inside.length < 3) continue;
    const keep = new Set<number>([0, inside.length - 1]);
    const rdp = (a: number, b: number) => {      // Ramer-Douglas-Peucker on (frame, value)
      let worst = -1, wd = tol; const A = inside[a], B = inside[b];
      for (let i = a + 1; i < b; i++) { const u = (inside[i].f - A.f) / Math.max(1e-9, B.f - A.f), v = (A.v as number) + ((B.v as number) - (A.v as number)) * u, d = Math.abs((inside[i].v as number) - v); if (d > wd) { wd = d; worst = i; } }
      if (worst >= 0) { keep.add(worst); rdp(a, worst); rdp(worst, b); }
    };
    rdp(0, inside.length - 1);
    const drop = new Set(inside.filter((_, i) => !keep.has(i)).map((q) => q.f));
    tr[p] = ks.filter((q) => !drop.has(q.f));
  }
  return { ...s, anim: { ...s.anim, tracks: { ...s.anim.tracks, [id]: tr } } };
}
// the motion's 3D dummy at a frame: each joint from the rig's own two views (front gives x / y, side gives depth) - what the 3D view shows
export function dummy3D(r: Rig): { bones: { id: string; side: string; a: number[]; b: number[] }[] } {
  const r0: Rig = { ...r, root: { x: 0, y: r.root?.y ?? 0 } }, F = poseBones(withPins(r0, 0), 0), Sd = poseBones(withPins(r0, 90), 90), out: { id: string; side: string; a: number[]; b: number[] }[] = [];
  for (const b of r.bones) { const f = F.get(b.id), sd = Sd.get(b.id); if (!f || !sd) continue; const ft = boneTip(f, restAt(b, 0).len), st = boneTip(sd, restAt(b, 90).len); out.push({ id: b.id, side: b.side, a: [f[4], (f[5] + sd[5]) / 2, sd[4]], b: [ft[0], (ft[1] + st[1]) / 2, st[0]] }); }
  return { bones: out };
}

// 3D-1: a motion's own length in frames (mark in / out work in these)
export const sourceLen = (src: M3Source) => (src.kind === "lib" ? src.anim.len : src.clip.n - 1);

// ---- 3D-9 finger keys from a clip's finger joints ----
function fingerKeys(s0: Scene, charId: Id, r: Rig, bm: BoneMap, c: BvhClip, o: M3Opts, clipF: (f: number) => number, m0: number, end: number): Scene {
  let s = s0; const fc = c.fc!, FG = ["thumb", "index", "middle", "ring", "pinky"];
  for (const side of ["L", "R"] as const) {
    const src = o.flip ? (side === "L" ? "R" : "L") : side, hb = bm[side === "L" ? "haL" : "haR"], part = hb ? r.parts.find((q) => q.bone === hb)?.node : undefined; if (!part || !FG.some((f) => fc[src + "." + f])) continue;
    const at = (f: number, fi: string): number[] | null => { const a = fc[src + "." + fi]; if (!a) return null; const q = Math.max(0, Math.min(c.n - 1, clipF(f))) * 3; return [a[q] ?? 0, a[q + 1] ?? 0, a[q + 2] ?? 0]; };
    if (r.bh?.[part]) {
      for (let f = m0; f <= end; f += 2) for (const fi of FG) { const b = at(f, fi); if (!b) continue; const cu = (b[0] + b[1] + b[2]) / 3;
        s = setKey(s, charId, `rig.fc.${part}.${fi}`, f, Math.round(cu * 100)); for (let i = 0; i < 3; i++) s = setKey(s, charId, `rig.fc.${part}.${fi}.${i + 1}`, f, Math.round((b[i] - cu) * 100)); }
    } else {
      const list = spriteSetOf(s.nodes[part])?.list ?? [], cand = list.map((ref, i) => ({ i: i + 1, g: gestureOfName(spriteRefName(ref)) })).filter((q): q is { i: number; g: Curls } => !!q.g); if (!cand.length) continue;
      let last = -1;
      for (let f = m0; f <= end; f += 2) { const cu: Record<string, number> = {}; for (const fi of FG) { const b = at(f, fi); cu[fi] = b ? (b[0] + b[1] + b[2]) / 3 : 0.3; }
        const best = cand.reduce((a, q) => { const d = FG.reduce((x, fi) => x + (q.g[fi as keyof Curls] as number - cu[fi]) ** 2, 0); return d < a.d ? { i: q.i, d } : a; }, { i: 0, d: Infinity }).i;
        if (best !== last) { s = setKey(s, charId, "rig.p." + part, f, best); last = best; } }
    }
  }
  return s;
}

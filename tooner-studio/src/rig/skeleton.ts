// Custom skeletons for any creature: forward kinematics with per-bone rotation /
// length tracks, CCD inverse kinematics, elastic follow-through (a damped spring
// driven by the parent's motion, deterministic so exports match), procedural
// waves for tails / fins / snakes, and templates.
import type { RigLayer, RigPart, SkBone } from "../engine/types";
import { trackAt } from "../engine/tracks";
import { evalKeys } from "../engine/keys";
import { itemPoints, partsBox, waistOf, WAIST_AT } from "./bones";
import { groundOf, rigSkeleton } from "./rigpose";
import { isPosed, lifeWaves, poseAt } from "../engine/timeline";

type P2 = [number, number];
const D = 180 / Math.PI;
const rot = (v: P2, deg: number): P2 => { const a = deg / D, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
const ang = (v: P2) => Math.atan2(v[1], v[0]) * D;
const wrap = (a: number) => ((a + 540) % 360) - 180;

export interface PosedBone { head: P2; tail: P2; rot: number }      // art space, world rotation offset (deg)
// bones ordered parents first
export function ordered(bones: SkBone[]): SkBone[] {
  const out: SkBone[] = [], seen = new Set<string>();
  const visit = (b: SkBone) => { if (seen.has(b.id)) return; if (b.parent) { const p = bones.find((q) => q.id === b.parent); if (p) visit(p); } seen.add(b.id); out.push(b); };
  bones.forEach(visit);
  return out;
}
export const chainIndex = (bones: SkBone[], b: SkBone) => { let i = 0, p = b.parent; while (p) { i++; p = bones.find((q) => q.id === p)?.parent || null; } return i; };

// ------------------------------------------------------------ the library on a humanoid skeleton (14G)
// A humanoid custom skeleton (bones named like humanoidFromJoints makes them) plays the same 665 poses / 164 animations as
// the human rig: the library pose is solved with the human rig's own arm / leg solver (wide-shoulder pivots included) and every
// bone is turned to the direction of its joint pair there, so both rigs give the same joint angles. Bones with other names keep
// their own tracks; the rotation tracks are added on top.
// 14M: bones drawn by hand are called all sorts of things (leg_R, upper_arm_L, hips, Forearm R ...). canonName turns the usual spellings into
// the names humanoidFromJoints makes ("Arm R 1", "Leg L 2", "Upper torso", ...). A whole one-bone leg / arm is "Leg R" / "Arm R" (no number).
export function canonName(name: string): string | null {
  const t = name.trim().toLowerCase().replace(/[_\-.\s]+/g, " ").split(" ").filter(Boolean);
  if (!t.length) return null;
  let side = "", seg = "";
  const rest: string[] = [];
  for (const w of t) {
    if (w === "r" || w === "right") side = "R"; else if (w === "l" || w === "left") side = "L"; else if (w === "1" || w === "2") seg = w; else rest.push(w);
  }
  const base = rest.join(" ");
  if (!side) {
    if (seg) return null;
    if (base === "lower torso" || base === "hips" || base === "hip" || base === "pelvis" || base === "lower spine") return "Lower torso";
    if (base === "upper torso" || base === "upper spine" || base === "chest") return "Upper torso";
    if (base === "torso" || base === "spine" || base === "trunk") return "Torso";
    if (base === "neck") return "Neck";
    if (base === "head") return "Head";
    return null;
  }
  const S = side;
  if (base === "shoulder" || base === "clavicle") return seg ? null : "Shoulder " + S;
  if (base === "arm") return "Arm " + S + (seg ? " " + seg : "");
  if (base === "upper arm" || base === "uparm") return "Arm " + S + " 1";
  if (base === "lower arm" || base === "forearm" || base === "fore arm") return "Arm " + S + " 2";
  if (base === "hand") return seg ? null : "Hand " + S;
  if (base === "leg") return "Leg " + S + (seg ? " " + seg : "");
  if (base === "upper leg" || base === "thigh") return "Leg " + S + " 1";
  if (base === "lower leg" || base === "shin" || base === "calf") return "Leg " + S + " 2";
  if (base === "foot") return seg ? null : "Foot " + S;
  return null;
}
export function humanoidJoints(name: string): [string, string] | null {
  const c = canonName(name);
  if (!c) return null;
  const n = c.toLowerCase();
  const fixed: Record<string, [string, string]> = { torso: ["hip", "chest"], "lower torso": ["hip", "waist"], "upper torso": ["waist", "chest"], neck: ["chest", "neck"], head: ["neck", "headTop"] };
  if (fixed[n]) return fixed[n];
  const m = /^(shoulder|arm|hand|leg|foot) ([rl])(?: ([12]))?$/.exec(n);
  if (!m) return null;
  const S = m[2].toUpperCase(), part = m[1], seg = m[3];
  if (part === "shoulder" && !seg) return ["chest", "shoulder" + S];
  if (part === "arm" && seg === "1") return ["shoulder" + S, "elbow" + S];
  if (part === "arm" && seg === "2") return ["elbow" + S, "wrist" + S];
  if (part === "hand" && !seg) return ["wrist" + S, "hand" + S];
  if (part === "leg" && seg === "1") return ["hip" + S, "knee" + S];
  if (part === "leg" && seg === "2") return ["knee" + S, "ankle" + S];
  if (part === "foot" && !seg) return ["ankle" + S, "toe" + S];
  return null;
}
export const isHumanoid = (bones: SkBone[]) => !!(bones.some((b) => /torso$/i.test(canonName(b.name) || "")) && bones.some((b) => canonName(b.name) === "Head") && bones.filter((b) => humanoidJoints(b.name)).length >= 8);
export interface LibraryDrive { own: Record<string, number>; world: Record<string, number>; root: P2 }
export function libraryDrive(r: RigLayer, t: number): LibraryDrive | null {
  const bones = r.skeleton?.bones || [];
  if (!bones.length || r.skeleton?.library === false || !isHumanoid(bones) || !isPosed(r)) return null;
  const sk = rigSkeleton(r, poseAt(r, t), { x: 0, y: 0, z: 0, yaw: 0, scale: 1 }, true, (k) => trackAt(r, k, t), r.tracks);
  const J = sk.j, world: Record<string, number> = {}, own: Record<string, number> = {};
  for (const b of bones) {
    const jj = humanoidJoints(b.name);
    if (!jj || !J[jj[0]] || !J[jj[1]]) continue;
    const posed = ang([J[jj[1]][0] - J[jj[0]][0], J[jj[1]][1] - J[jj[0]][1]]), rest = ang(sub(b.tail, b.head));
    world[b.id] = wrap(posed - rest);
  }
  for (const b of bones) if (b.id in world) own[b.id] = wrap(world[b.id] - (b.parent && b.parent in world ? world[b.parent] : 0));
  const root = bones.find((b) => !b.parent) || bones[0];
  const hip = J.hip, art = r.joints.hip;
  return { own, world, root: [hip[0] + art[0] - root.head[0], groundOf(r.parts, r.joints.ankleR[1]) + hip[1] - root.head[1]] };
}

// ------------------------------------------------------------ idle life on any skeleton (14J)
// A skeleton the library does not drive (an animal, a bird, a humanoid with library: false) still breathes and sways while idle:
// the same signals as the human rig's Idle life (lifeWaves), turned into small rotations by what the bone is called.
// Returns the rotation (deg, own) added to each bone, and the bone the chest breathes in.
export interface LifeDrive { own: Record<string, number>; chest: string | null }
export function lifeDrive(r: RigLayer, t: number): LifeDrive | null {
  const bones = r.skeleton?.bones || [];
  if (!bones.length || !r.life?.on) return null;
  const { breath, sway, drift, L } = lifeWaves(r, t);
  const root = bones.find((b) => !b.parent) || bones[0], own: Record<string, number> = {};
  const nm = (b: SkBone) => b.name.toLowerCase();
  const seg = (b: SkBone) => { const m = /(\d+)\s*$/.exec(b.name); return m ? Number(m[1]) : 1; };
  const side = (b: SkBone) => (/ r\b|right|_r$/i.test(b.name) ? 1 : / l\b|left|_l$/i.test(b.name) ? -1 : b.head[0] < root.head[0] ? 1 : -1);
  const add2 = (id: string, v: number) => { own[id] = (own[id] || 0) + v; };
  let chest: string | null = null;
  for (const b of bones) {
    const n = nm(b);
    if (/head|skull/.test(n)) add2(b.id, 1.4 * L.head * Math.sin(Math.asin(breath) + 0.7) + 1.2 * L.head * drift);
    else if (/arm|wing|fin\b/.test(n) && seg(b) === 1 && !/hand/.test(n)) { const sg = side(b); add2(b.id, sg * (1.6 * L.arms * breath + 1.2 * L.arms * drift) + -sg * 1.5 * L.arms * sway * 0.5); }
    else if (/leg/.test(n) && seg(b) === 1) add2(b.id, 2.2 * L.legs * sway);
    else if (/leg/.test(n) && seg(b) === 2) add2(b.id, 1.8 * L.legs * (0.5 + 0.5 * sway) * (side(b) > 0 ? 1 : -1));
  }
  // the body (root) sways; a two-bone torso sways in the lower bone, the upper one follows with its own lag
  const upper = bones.find((b) => canonName(b.name) === "Upper torso");
  add2(root.id, 1.3 * L.sway * sway);
  if (upper) add2(upper.id, 0.9 * L.breath * breath + 0.6 * L.sway * Math.sin(Math.asin(Math.max(-1, Math.min(1, sway))) - 0.35));
  chest = (upper || bones.find((b) => /torso|body|chest|spine|trunk/.test(nm(b))) || root).id;
  return { own, chest };
}

// FK at time t; extra: added rotation per bone (IK previews / elastic)
export function fk(r: RigLayer, t: number, extra?: Record<string, number>, withDyn = true): Record<string, PosedBone> {
  const bones = r.skeleton?.bones || [];
  const out: Record<string, PosedBone> = {};
  const drive = libraryDrive(r, t), life = drive ? null : lifeDrive(r, t);
  const rootOff: P2 = [trackAt(r, "root.x", t) + (drive ? drive.root[0] : 0), trackAt(r, "root.y", t) + (drive ? drive.root[1] : 0)];
  const rootRot = trackAt(r, "root.rot", t);
  for (const b of ordered(bones)) {
    const owned = !!(drive && r.skeleton?.clipOwns && b.id in drive.own && r.clips.some((c) => t >= c.start - 1e-6 && t < c.start + c.dur + 1e-6));   // 14N: the clip, not the shot pack's own angles, bends these bones
    let own = (owned ? 0 : trackAt(r, "rot." + b.id, t)) + (extra?.[b.id] || 0) + (drive?.own[b.id] || 0) + (life?.own[b.id] || 0);
    if (withDyn && b.wave && b.wave.amp) own += b.wave.amp * Math.sin(2 * Math.PI * (b.wave.speed * t - b.wave.lag * chainIndex(bones, b)));
    if (withDyn && b.elastic) own += elasticOffset(r, b, t);
    const len = trackAt(r, "len." + b.id, t);
    const p = b.parent ? out[b.parent] : null, pb = b.parent ? bones.find((q) => q.id === b.parent) : null;
    let head: P2, world: number;
    if (p && pb) {
      world = p.rot + own;
      head = add(p.head, rot(sub(b.head, pb.head), p.rot));
      // a child that starts at the parent's tip follows the parent's length too
      if (Math.hypot(b.head[0] - pb.tail[0], b.head[1] - pb.tail[1]) < 1e-3) head = p.tail;
    } else {
      world = own + rootRot;
      const pivot = bones.find((q) => !q.parent)?.head || b.head;
      head = add(add(pivot, rot(sub(b.head, pivot), rootRot)), rootOff);
    }
    const tail = add(head, rot([(b.tail[0] - b.head[0]) * len, (b.tail[1] - b.head[1]) * len], world));
    out[b.id] = { head, tail, rot: world };
  }
  return out;
}

// elastic follow-through: impulse response of a damped spring to the parent's
// angular velocity and the root's travel over the last second
export function elasticOffset(r: RigLayer, b: SkBone, t: number): number {
  const amt = b.elastic || 0, w = 2 * Math.PI * (b.stiff || 2.2), z = 0.25, dt = 1 / 60, N = 72;
  if (!amt || !b.parent) return 0;
  const parentRot = (tt: number) => fk(r, Math.max(0, tt), undefined, false)[b.parent!]?.rot || 0;
  const travel = (tt: number) => evalKeys(r.x, Math.max(0, tt), 0) + trackAt(r, "root.x", Math.max(0, tt));
  let acc = 0, prevA = parentRot(t), prevX = travel(t);
  for (let i = 1; i <= N; i++) {
    const tt = t - i * dt;
    if (tt < -dt) break;
    const a = parentRot(tt), x = travel(tt);
    const omega = wrap(prevA - a) / dt, vx = (prevX - x) / dt;
    const tau = (i - 0.5) * dt, h = Math.exp(-z * w * tau) * Math.sin(w * tau);
    acc += h * (omega + vx * 0.25) * dt;
    prevA = a; prevX = x;
  }
  return -acc * amt * 1.6;
}

// CCD IK: rotate the chain ending at `tip` so its tail reaches target (art space)
export function solveIK(r: RigLayer, t: number, tip: string, target: P2, chainLen: number): Record<string, number> {
  const bones = r.skeleton?.bones || [];
  const chain: string[] = [];
  let cur: SkBone | undefined = bones.find((b) => b.id === tip);
  while (cur && chain.length < Math.max(1, chainLen)) { chain.push(cur.id); cur = cur.parent ? bones.find((b) => b.id === cur!.parent) : undefined; }
  const extra: Record<string, number> = {};
  for (let it = 0; it < 14; it++) {
    for (const id of chain) {
      const P = fk(r, t, extra, false);
      const end = P[tip].tail, h = P[id].head;
      const d = wrap(ang(sub(target, h)) - ang(sub(end, h)));
      extra[id] = (extra[id] || 0) + d;
    }
  }
  return extra;
}

// rest-to-posed affine for a bone (art space -> art space): rotation + stretch
// along the bone (width across it is kept)
export function boneMap(b: SkBone, pb: PosedBone): [number, number, number, number, number, number] {
  const L = Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1]) || 1;
  const u: P2 = [(b.tail[0] - b.head[0]) / L, (b.tail[1] - b.head[1]) / L], v: P2 = [-u[1], u[0]];
  const dx = pb.tail[0] - pb.head[0], dy = pb.tail[1] - pb.head[1], Lp = Math.hypot(dx, dy) || 1e-6;
  const u2: P2 = [dx / Lp, dy / Lp], v2: P2 = [-u2[1], u2[0]], s = Lp / L;
  // M = s * u2 u^T + v2 v^T
  const A = s * u2[0] * u[0] + v2[0] * v[0], C = s * u2[0] * u[1] + v2[0] * v[1];
  const B = s * u2[1] * u[0] + v2[1] * v[0], Dd = s * u2[1] * u[1] + v2[1] * v[1];
  return [A, B, C, Dd, pb.head[0] - (A * b.head[0] + C * b.head[1]), pb.head[1] - (B * b.head[0] + Dd * b.head[1])];
}
// smooth curve through posed chain points (Catmull-Rom), sampled by arc length
export function chainCurve(pts: P2[]): { pts: P2[]; cum: number[]; len: number } {
  const out: P2[] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < 16; k++) {
      const t = k / 16, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  out.push(pts[n - 1]);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return { pts: out, cum, len: cum[cum.length - 1] || 1e-6 };
}
// the single-child chain that starts at a bone (for bending parts)
export function chainFrom(bones: SkBone[], id: string): SkBone[] {
  const out: SkBone[] = [];
  let cur = bones.find((b) => b.id === id);
  while (cur) { out.push(cur); const kids = bones.filter((b) => b.parent === cur!.id); cur = kids.length === 1 ? kids[0] : undefined; }
  return out;
}

// ------------------------------------------------------------ templates
let seq = 0;
const bid = () => "b" + Date.now().toString(36) + (seq++).toString(36);
export const TEMPLATES = ["Quadruped", "Bird", "Fish", "Snake / worm", "Tail / chain", "Humanoid (free)"] as const;
export function templateBones(kind: string, box: { x0: number; y0: number; x1: number; y1: number }): SkBone[] {
  const W = box.x1 - box.x0, H = box.y1 - box.y0, X = (u: number) => box.x0 + u * W, Y = (v: number) => box.y0 + v * H;
  const out: SkBone[] = [];
  const mk = (name: string, parent: SkBone | null, h: P2, tl: P2, extra: Partial<SkBone> = {}) => { const b: SkBone = { id: bid(), name, parent: parent ? parent.id : null, head: h, tail: tl, ...extra }; out.push(b); return b; };
  const chain = (name: string, parent: SkBone | null, pts: P2[], extra: Partial<SkBone> = {}) => { let p = parent; pts.slice(1).forEach((q, i) => { p = mk(name + " " + (i + 1), p, pts[i], q, extra); }); return p!; };
  if (kind === "Quadruped") {
    const hips = mk("Hips", null, [X(0.3), Y(0.4)], [X(0.68), Y(0.38)]);
    const neck = mk("Neck", hips, [X(0.68), Y(0.38)], [X(0.8), Y(0.2)]);
    mk("Head", neck, [X(0.8), Y(0.2)], [X(0.97), Y(0.24)]);
    chain("Tail", hips, [[X(0.3), Y(0.4)], [X(0.18), Y(0.33)], [X(0.08), Y(0.3)], [X(0.0), Y(0.32)]], { elastic: 0.6 });
    for (const [n, x] of [["Front leg R", 0.62], ["Front leg L", 0.66], ["Back leg R", 0.32], ["Back leg L", 0.36]] as [string, number][]) {
      chain(n, hips, [[X(x), Y(0.45)], [X(x), Y(0.72)], [X(x), Y(0.95)], [X(x + 0.05), Y(1)]], { ik: 0 });
    }
    out.filter((b) => / 3$/.test(b.name) && /leg/.test(b.name)).forEach((b) => { b.ik = 3; });
  } else if (kind === "Bird") {
    const body = mk("Body", null, [X(0.35), Y(0.55)], [X(0.62), Y(0.45)]);
    const neck = chain("Neck", body, [[X(0.62), Y(0.45)], [X(0.7), Y(0.3)], [X(0.74), Y(0.18)]]);
    mk("Head", neck, [X(0.74), Y(0.18)], [X(0.92), Y(0.16)]);
    for (const [n, dy] of [["Wing R", -0.02], ["Wing L", 0.02]] as [string, number][]) chain(n, body, [[X(0.5), Y(0.45 + dy)], [X(0.4), Y(0.25 + dy)], [X(0.25), Y(0.12 + dy)], [X(0.08), Y(0.05 + dy)]], { elastic: 0.35 });
    chain("Tail", body, [[X(0.35), Y(0.55)], [X(0.18), Y(0.62)], [X(0.02), Y(0.66)]], { elastic: 0.5 });
    for (const [n, x] of [["Leg R", 0.47], ["Leg L", 0.52]] as [string, number][]) chain(n, body, [[X(x), Y(0.62)], [X(x), Y(0.82)], [X(x + 0.04), Y(1)]]);
    out.filter((b) => /Leg . 2$/.test(b.name)).forEach((b) => { b.ik = 2; });
  } else if (kind === "Fish") {
    const pts: P2[] = [[X(0.85), Y(0.5)], [X(0.62), Y(0.5)], [X(0.42), Y(0.5)], [X(0.24), Y(0.5)], [X(0.0), Y(0.5)]];
    const spine = chain("Spine", null, pts, { wave: { amp: 10, speed: 1.2, lag: 0.18 } });
    out[0].wave = undefined;
    mk("Dorsal fin", out[1], [X(0.55), Y(0.4)], [X(0.45), Y(0.1)], { elastic: 0.5 });
    mk("Fin R", out[0], [X(0.7), Y(0.6)], [X(0.6), Y(0.85)], { elastic: 0.5 });
    void spine;
  } else if (kind === "Snake / worm") {
    const n = 8, pts: P2[] = [];
    for (let i = 0; i <= n; i++) pts.push([X(1 - i / n), Y(0.5)]);
    chain("Segment", null, pts, { wave: { amp: 14, speed: 0.8, lag: 0.12 } });
  } else if (kind === "Tail / chain") {
    const n = 5, pts: P2[] = [];
    for (let i = 0; i <= n; i++) pts.push([X(0.5), Y(i / n)]);
    chain("Link", null, pts, { elastic: 0.7 });
    out.forEach((b, i) => { if (i === 0) b.elastic = 0; });
  } else {
    const hips = mk("Hips", null, [X(0.5), Y(0.55)], [X(0.5), Y(0.3)]);
    const neck = mk("Neck", hips, [X(0.5), Y(0.3)], [X(0.5), Y(0.22)]);
    mk("Head", neck, [X(0.5), Y(0.22)], [X(0.5), Y(0.02)]);
    for (const [n, x] of [["Arm R", 0.32], ["Arm L", 0.68]] as [string, number][]) chain(n, hips, [[X(0.5 + (x - 0.5) * 0.5), Y(0.3)], [X(x), Y(0.42)], [X(x), Y(0.55)]]);
    for (const [n, x] of [["Leg R", 0.42], ["Leg L", 0.58]] as [string, number][]) chain(n, hips, [[X(x), Y(0.55)], [X(x), Y(0.78)], [X(x), Y(1)]]);
    out.filter((b) => / 2$/.test(b.name)).forEach((b) => { b.ik = 2; });
  }
  return out;
}
// a free humanoid skeleton built on the pivots the auto-rig found (bones sit on the art)
export function humanoidFromJoints(J: Record<string, [number, number]>): SkBone[] {
  const out: SkBone[] = [];
  J = { ...J, waist: waistOf(J) };
  const mk = (name: string, parent: SkBone | null, a: string, b: string, extra: Partial<SkBone> = {}) => { const bo: SkBone = { id: bid(), name, parent: parent ? parent.id : null, head: J[a], tail: J[b], ...extra }; out.push(bo); return bo; };
  // 14J: two-bone spine: Lower torso (pelvis -> waist, the root: legs hang on it) and Upper torso (waist -> chest: neck, head, arms)
  const lower = mk("Lower torso", null, "hip", "waist");
  const torso = mk("Upper torso", lower, "waist", "chest");
  const neck = mk("Neck", torso, "chest", "neck");
  mk("Head", neck, "neck", "headTop");
  for (const s of ["R", "L"]) {
    const sh = { id: bid(), name: "Shoulder " + s, parent: torso.id, head: J.chest, tail: J["shoulder" + s] } as SkBone;
    if (Math.hypot(J.chest[0] - J["shoulder" + s][0], J.chest[1] - J["shoulder" + s][1]) > 2) out.push(sh);
    const up = mk("Arm " + s + " 1", out.includes(sh) ? sh : torso, "shoulder" + s, "elbow" + s);
    const lo = mk("Arm " + s + " 2", up, "elbow" + s, "wrist" + s, { ik: 2 });
    mk("Hand " + s, lo, "wrist" + s, "hand" + s);
    const th = mk("Leg " + s + " 1", lower, "hip" + s, "knee" + s);
    const sn = mk("Leg " + s + " 2", th, "knee" + s, "ankle" + s, { ik: 2 });
    mk("Foot " + s, sn, "ankle" + s, "toe" + s);
  }
  return out;
}
// 14M: a torso part that crosses the waist bends along lower + upper torso (rotating the upper bone turns the chest / arms / head only and
// bends the art at the waist, the hips stay); one that sits above the waist rides the upper bone, one below it the lower bone.
export function bindTorsoPart(p: RigPart, lower: SkBone, upper: SkBone) {
  const pts = itemPoints(p.items);
  if (!pts.length) return;
  const w = lower.tail, ax = sub(upper.tail, upper.head), l = Math.hypot(ax[0], ax[1]) || 1;
  const above = pts.filter((q) => ((q[0] - w[0]) * ax[0] + (q[1] - w[1]) * ax[1]) / l > 0).length / pts.length;
  delete p.chain;
  if (above >= 0.8) { p.bone = upper.id; p.mode = "rigid"; }
  else if (above <= 0.2) { p.bone = lower.id; p.mode = "rigid"; }
  else { p.bone = lower.id; p.mode = "bend"; p.chain = [lower.id, upper.id]; }
}
// the first bone of a limb the part spans (>= 20 % of its points on each of >= 2 neighbouring bones of a single-child chain), or null
function limbBendBone(pts: P2[], bones: SkBone[]): SkBone | null {
  const nearest = (c: P2) => {
    let best = bones[0], bd = Infinity;
    for (const b of bones) {
      const v = sub(b.tail, b.head), l2 = v[0] * v[0] + v[1] * v[1] || 1;
      const u = Math.max(0, Math.min(1, ((c[0] - b.head[0]) * v[0] + (c[1] - b.head[1]) * v[1]) / l2));
      const d = Math.hypot(c[0] - (b.head[0] + v[0] * u), c[1] - (b.head[1] + v[1] * u));
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const count: Record<string, number> = {};
  for (const q of pts) { const b = nearest(q); count[b.id] = (count[b.id] || 0) + 1; }
  const covered = (id: string) => (count[id] || 0) / pts.length >= 0.2;
  for (const b of bones) {
    const ch = chainFrom(bones, b.id);
    if (ch.length < 2 || !ch[0].parent) continue;
    const own = ch.filter((q) => covered(q.id));
    if (own.length >= 2 && own[0].id === b.id && ch.indexOf(own[1]) === 1 && own.length === ch.indexOf(own[own.length - 1]) + 1) {
      const pb = bones.find((q) => q.id === b.parent);
      if (pb && (bones.filter((q) => q.parent === pb.id).length > 1 || !pb.parent)) return b;
    }
  }
  return null;
}
// 14M: bring a saved humanoid skeleton up to date (idempotent; run when a project is opened).
//  - a one-bone leg (hip -> ankle) gets a knee: thigh + shin
//  - ONE torso bone becomes lower torso (hips -> waist) + upper torso (waist -> chest, carries neck / shoulders / arms / head)
//  - art that spans a limb (a whole leg) or the waist (the torso) is bound to bend through the joint instead of riding one bone
// Returns true when something changed.
export function upgradeRig(r: RigLayer): boolean {
  const sk = r.skeleton;
  if (!sk || !sk.bones.length) return false;
  const bones = sk.bones, canon = (b: SkBone) => canonName(b.name);
  if (!bones.some((b) => canon(b) === "Head") || !bones.some((b) => /torso$/i.test(canon(b) || ""))) return false;
  const J = r.joints || {};
  let changed = false;
  // (a) knees
  for (const S of ["R", "L"]) {
    const leg = bones.find((b) => canon(b) === "Leg " + S);
    if (!leg) continue;
    const mid: P2 = [(leg.head[0] + leg.tail[0]) / 2, (leg.head[1] + leg.tail[1]) / 2], k = J["knee" + S] as P2 | undefined, L = Math.hypot(leg.tail[0] - leg.head[0], leg.tail[1] - leg.head[1]);
    const knee: P2 = k && Math.hypot(k[0] - mid[0], k[1] - mid[1]) < 0.35 * L ? [k[0], k[1]] : mid;
    const shin: SkBone = { id: bid(), name: "Leg " + S + " 2", parent: leg.id, head: knee, tail: leg.tail, ik: 2 };
    for (const o of bones) if (o.parent === leg.id) o.parent = shin.id;
    leg.name = "Leg " + S + " 1"; leg.tail = knee; delete leg.ik;
    bones.push(shin); changed = true;
  }
  // (b) the waist
  const tor = bones.filter((b) => canon(b) === "Torso");
  if (tor.length === 1 && !bones.some((b) => canon(b) === "Lower torso" || canon(b) === "Upper torso")) {
    const t = tor[0], waist: P2 = J.hip && J.chest && Math.hypot(J.hip[0] - t.head[0], J.hip[1] - t.head[1]) < 0.3 * Math.hypot(t.tail[0] - t.head[0], t.tail[1] - t.head[1]) ? waistOf(J) : [t.head[0] + (t.tail[0] - t.head[0]) * WAIST_AT, t.head[1] + (t.tail[1] - t.head[1]) * WAIST_AT];
    const ax = sub(t.tail, t.head), l2 = ax[0] * ax[0] + ax[1] * ax[1] || 1;
    const upper: SkBone = { id: bid(), name: "Upper torso", parent: t.id, head: waist, tail: t.tail };
    for (const o of bones) if (o.parent === t.id && ((o.head[0] - t.head[0]) * ax[0] + (o.head[1] - t.head[1]) * ax[1]) / l2 > WAIST_AT) o.parent = upper.id;     // legs hang on the lower bone, neck / shoulders / arms on the upper one
    t.name = "Lower torso"; t.tail = waist;
    bones.push(upper); changed = true;
  }
  // (c) re-bind the art
  const lower = bones.find((b) => canon(b) === "Lower torso"), up = bones.find((b) => canon(b) === "Upper torso");
  for (const p of r.parts) {
    if (p.chain) continue;
    const cur = bones.find((b) => b.id === p.bone);
    if (!cur || p.mode !== "rigid") continue;
    const pts = itemPoints(p.items);
    if (!pts.length) continue;
    if (lower && up && (cur.id === lower.id || cur.id === up.id)) {
      const before = p.bone + p.mode; bindTorsoPart(p, lower, up);
      if (p.bone + p.mode !== before || p.chain) changed = true;
      continue;
    }
    const b = limbBendBone(pts, bones);
    if (b) { p.bone = b.id; p.mode = "bend"; changed = true; }
  }
  return changed;
}
// attach every part to the bone nearest its centre. 14J: a part that spans two or more bones of one limb (a whole leg / arm
// drawn as one piece) is bound to the FIRST bone of that limb in "bend" mode, so the knee / elbow bends through it. (Binding it
// rigidly to the nearest single bone, the shin, left the thigh stuck to the shin and the leg looked straight.)
export function autoBind(parts: RigPart[], bones: SkBone[]) {
  const nearest = (c: P2) => {
    let best = bones[0], bd = Infinity;
    for (const b of bones) {
      const v = sub(b.tail, b.head), l2 = v[0] * v[0] + v[1] * v[1] || 1;
      const u = Math.max(0, Math.min(1, ((c[0] - b.head[0]) * v[0] + (c[1] - b.head[1]) * v[1]) / l2));
      const d = Math.hypot(c[0] - (b.head[0] + v[0] * u), c[1] - (b.head[1] + v[1] * u));
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const upper = bones.find((b) => canonName(b.name) === "Upper torso"), lowerB = bones.find((b) => canonName(b.name) === "Lower torso");
  for (const p of parts) {
    // 14J: art mapped to the torso goes to the upper torso bone, hips to the lower one. 14M: torso art that crosses the waist bends along both bones
    if (upper && lowerB && (p.bone === "TORSO" || p.bone === "HIPS")) { p.bone = p.bone === "TORSO" ? upper.id : lowerB.id; p.mode = "rigid"; delete p.chain; if (p.bone === upper.id) bindTorsoPart(p, lowerB, upper); continue; }
    const pts = itemPoints(p.items);
    if (!pts.length) continue;
    const c: P2 = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
    const best = nearest(c);
    if (!best) continue;
    const wasBend = p.mode === "bend";      // the importer marked it a whole limb (a leg / arm drawn as one piece)
    p.bone = best.id; p.mode = "rigid";
    if (!wasBend) continue;
    // which bones do the part's points fall on?
    const count: Record<string, number> = {};
    for (const q of pts) { const b = nearest(q); count[b.id] = (count[b.id] || 0) + 1; }
    const covered = (id: string) => (count[id] || 0) / pts.length >= 0.2;
    for (const b of bones) {
      const ch = chainFrom(bones, b.id);
      if (ch.length < 2 || !ch[0].parent) continue;
      const own = ch.filter((q) => covered(q.id));
      // the part covers two or more neighbouring bones of this chain, starting at its first bone: bend it along the limb
      if (own.length >= 2 && own[0].id === b.id && ch.indexOf(own[1]) === 1 && own.length === ch.indexOf(own[own.length - 1]) + 1) {
        const pb = bones.find((q) => q.id === b.parent);
        // the limb must be a branch (an arm / leg / tail), not the main trunk: its parent has other children or is the root
        if (pb && (bones.filter((q) => q.parent === pb.id).length > 1 || !pb.parent)) { p.bone = b.id; p.mode = "bend"; break; }
      }
    }
  }
}
// ------------------------------------------------------------ unbound / wrongly bound art (14N)
// A part is "unbound" when its bone does not exist in the skeleton (the renderer then pins it to the root bone: it stays put or turns about the wrong pivot),
// "wrong" when its name says another side / limb than its bone (hand_L on Arm R), "far" when its art sits much farther from its bone than from another bone.
export interface BindIssue { part: string; name: string; why: "unbound" | "wrong" | "far"; bone: string | null; nearest: string }
export function nearestBone(p: RigPart, bones: SkBone[]): SkBone | null {
  const pts = itemPoints(p.items);
  if (!pts.length || !bones.length) return null;
  const c: P2 = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
  const dist = (b: SkBone) => { const v = sub(b.tail, b.head), l2 = v[0] * v[0] + v[1] * v[1] || 1, u = Math.max(0, Math.min(1, ((c[0] - b.head[0]) * v[0] + (c[1] - b.head[1]) * v[1]) / l2)); return Math.hypot(c[0] - (b.head[0] + v[0] * u), c[1] - (b.head[1] + v[1] * u)); };
  return bones.reduce((best, b) => (dist(b) < dist(best) ? b : best), bones[0]);
}
export function bindReport(r: RigLayer): BindIssue[] {
  const bones = r.skeleton?.bones || [], out: BindIssue[] = [];
  const kind = (c: string | null) => { const m = c && /^(arm|hand|shoulder|leg|foot) ([rl])/i.exec(c); return m ? { limb: /leg|foot/i.test(m[1]) ? "leg" : "arm", side: m[2].toUpperCase() } : null; };
  for (const p of r.parts) {
    const b = bones.find((q) => q.id === p.bone), nb = nearestBone(p, bones);
    if (!nb) continue;
    if (!b) { out.push({ part: p.id, name: p.name, why: "unbound", bone: null, nearest: nb.id }); continue; }
    const pk = kind(canonName(p.name)), bk = kind(canonName(b.name));
    if (pk && bk && (pk.limb !== bk.limb || pk.side !== bk.side)) { out.push({ part: p.id, name: p.name, why: "wrong", bone: b.id, nearest: nb.id }); continue; }
    if (nb.id !== b.id && p.mode !== "bend") {
      const pts = itemPoints(p.items), c: P2 = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
      const d = (x: SkBone) => { const v = sub(x.tail, x.head), l2 = v[0] * v[0] + v[1] * v[1] || 1, u = Math.max(0, Math.min(1, ((c[0] - x.head[0]) * v[0] + (c[1] - x.head[1]) * v[1]) / l2)); return Math.hypot(c[0] - (x.head[0] + v[0] * u), c[1] - (x.head[1] + v[1] * u)); };
      if (d(b) > 60 && d(b) > 2.5 * d(nb)) out.push({ part: p.id, name: p.name, why: "far", bone: b.id, nearest: nb.id });
    }
  }
  return out;
}
export function bindNearest(p: RigPart, bones: SkBone[]) { const want = canonName(p.name), b = (want && bones.find((q) => canonName(q.name) === want)) || nearestBone(p, bones);   // a part named hand_R goes to Hand R, else the nearest bone
   if (b) { p.bone = b.id; p.mode = "rigid"; delete p.chain; } }
// bind only the parts that have a problem (the others keep their binding, incl. bend chains)
export function autoBindUnbound(r: RigLayer): number { const bad = bindReport(r); for (const i of bad) { const p = r.parts.find((q) => q.id === i.part); if (p) bindNearest(p, r.skeleton!.bones); } return bad.length; }
export function artBox(r: RigLayer) { return partsBox(r.parts); }
export const newBoneId = bid;

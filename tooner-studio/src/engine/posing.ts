// Direct posing in the viewport: screen point -> the character's pose plane,
// FK (rotate one part toward the mouse), two-bone IK (drag a hand / foot) and
// pins (keep hands / feet in place while the body moves). Results are deltas for
// the part tracks, so they work on top of clips and in keyframe mode alike.
import { SR, type CharType, type Pose, type Solved } from "../core/sr";
import type { Projector, V3 } from "./camera";
import { frontWeight, frontYaw, lerpAngle } from "./skeleton3d";
import { poseAt } from "./timeline";
import type { Animated, Project } from "./types";
import { charTypeOf, placementOf } from "./render";
import { rigMetrics } from "../rig/rigpose";

type P2 = [number, number];
const D = 180 / Math.PI, R = Math.PI / 180;
const rot = (v: P2, deg: number): P2 => { const a = deg * R, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: P2, b: P2, k = 1): P2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const fromDown = (v: P2) => Math.atan2(-v[0], v[1]) * D;
const fromUp = (v: P2) => Math.atan2(v[0], -v[1]) * D;
const wrap = (a: number) => ((a + 540) % 360) - 180;

export interface PoseCtx { layer: Animated; P: CharType; pose: Pose; sol: Solved; opt: Record<string, number>; origin: V3; ph: V3; sc: number; flat: boolean; wf: number }

export function solveOpts(layer: Animated): Record<string, number> {
  if (layer.kind === "rig") return { headScale: 1, stroke: rigMetrics(layer).sole * 2 };
  return { headScale: layer.look.headScale, stroke: layer.look.lineWidth };
}
// the plane the pose lives in: origin (ground under the character) + horizontal axis
export function poseCtx(layer: Animated, project: Project, t: number): PoseCtx {
  const P = charTypeOf(layer), pose = poseAt(layer, t), opt = solveOpts(layer);
  const place = placementOf(layer, project, t);
  const flat = layer.kind === "rig" && layer.depth !== "3d";
  const wf = flat ? 1 : Math.max(0, Math.min(1, frontWeight(pose)));
  const yaw = (flat ? place.yaw : lerpAngle(place.yaw, frontYaw(place.yaw), wf)) * R;
  const F: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], Lt: V3 = flat ? F : [Math.sin(yaw), 0, -Math.cos(yaw)];
  const ph: V3 = [(1 - wf) * F[0] + wf * Lt[0], 0, (1 - wf) * F[2] + wf * Lt[2]];
  return { layer, P, pose, sol: SR.solve(pose, P, opt), opt, origin: [place.x, place.y, place.z], ph, sc: place.scale, flat, wf };
}
// comp-space screen point -> pose 2D (same space as SR.solve points)
export function toPose2D(c: PoseCtx, cam: Projector, W: number, H: number, sx: number, sy: number): P2 | null {
  const dx = (sx - W / 2) / cam.focal, dy = (sy - H / 2) / cam.focal;
  const dir: V3 = [cam.forward[0] + cam.right[0] * dx + cam.down[0] * dy, cam.forward[1] + cam.right[1] * dx + cam.down[1] * dy, cam.forward[2] + cam.right[2] * dx + cam.down[2] * dy];
  const n: V3 = [-c.ph[2], 0, c.ph[0]];                 // plane normal: horizontal axis x down
  const den = dir[0] * n[0] + dir[1] * n[1] + dir[2] * n[2];
  if (Math.abs(den) < 1e-6) return null;
  const k = ((c.origin[0] - cam.pos[0]) * n[0] + (c.origin[1] - cam.pos[1]) * n[1] + (c.origin[2] - cam.pos[2]) * n[2]) / den;
  if (k <= 0) return null;
  const p: V3 = [cam.pos[0] + dir[0] * k, cam.pos[1] + dir[1] * k, cam.pos[2] + dir[2] * k];
  const l2 = c.ph[0] * c.ph[0] + c.ph[2] * c.ph[2] || 1;
  return [((p[0] - c.origin[0]) * c.ph[0] + (p[2] - c.origin[2]) * c.ph[2]) / (c.sc * l2), (p[1] - c.origin[1]) / c.sc];
}

// joints before the body lean / squash (SR.solve's internal space)
function internals(c: PoseCtx) {
  const q = SR.norm(c.pose), P = c.P, sol = c.sol;
  const sx = q.sq[0] / 100 || 1, sy = q.sq[1] / 100 || 1;
  const pre = (p: P2): P2 => { const v = rot(sub(p, sol.hip), -q.b); return [v[0] / sx, v[1] / sy]; };
  const sp = q.s;
  const chest = rot([0, -P.spine], sp);
  const el = (i: number) => add(chest, rot([0, 1], sp + q.a[i * 2]), P.ua);
  const kn = (i: number) => rot([0, P.ul], q.l[i * 2]);
  const an = (i: number) => add(kn(i), rot([0, 1], q.l[i * 2] + q.l[i * 2 + 1]), P.ll);
  return { q, pre, sp, chest, el, kn, an };
}
// rig shoulders / hips sit beside the body: their in-plane share of the offset
function limbShift(c: PoseCtx, side: number, arm: boolean): P2 {
  if (c.layer.kind !== "rig") return [0, 0];
  const M = rigMetrics(c.layer), q = SR.norm(c.pose);
  const sp = c.layer.spacing;
  const o = (side === 0 ? -1 : 1) * (arm ? M.sw + (sp?.arms || 0) : M.hw + (sp?.legs || 0)) * c.wf;
  return rot([o, 0], arm ? q.b + q.s : q.b);
}

export type Deltas = Record<string, number>;
// FK: aim one part at the target (pose 2D). part: b, s, h, a0..a3, l0..l3, f0, f1
export function aimPart(c: PoseCtx, part: string, T: P2): Deltas {
  const I = internals(c), q = I.q;
  const side = Number(part[1] || 0) >= 2 ? 1 : 0;
  if (part === "b") {
    const hip = c.sol.hip, ch = c.sol.pts.chest;
    return { b: wrap(Math.atan2(T[1] - hip[1], T[0] - hip[0]) * D - Math.atan2(ch[1] - hip[1], ch[0] - hip[0]) * D) };
  }
  if (part === "x") return {};
  let t = I.pre(T);
  if (part === "s") return { s: wrap(fromUp(t) - q.s) };
  if (part === "h") return { h: wrap(fromUp(sub(t, I.chest)) - I.sp - q.h) };
  if (part[0] === "a") {
    const i = Number(part[1]), s2 = i >= 2 ? 1 : 0;
    t = I.pre(sub(T, limbShift(c, s2, true)));
    if (i % 2 === 0) return { [part]: wrap(fromDown(sub(t, I.chest)) - I.sp - q.a[i]) };
    return { [part]: wrap(fromDown(sub(t, I.el(s2))) - I.sp - q.a[i - 1] - q.a[i]) };
  }
  if (part[0] === "l") {
    const i = Number(part[1]), s2 = i >= 2 ? 1 : 0;
    t = I.pre(sub(T, limbShift(c, s2, false)));
    if (i % 2 === 0) return { [part]: wrap(fromDown(t) - q.l[i]) };
    return { [part]: wrap(fromDown(sub(t, I.kn(s2))) - q.l[i - 1] - q.l[i]) };
  }
  if (part[0] === "f") {
    const s2 = part === "f1" ? 1 : 0;
    t = I.pre(sub(T, limbShift(c, s2, false)));
    const v = sub(t, I.an(s2));
    const want = Math.atan2(v[1], v[0]) * D - q.l[s2 * 2] - q.l[s2 * 2 + 1];
    return { [part]: wrap(want - c.sol.foot[s2]) };
  }
  void side;
  return {};
}

// two-bone IK: hand (arm) or ankle (leg) to the target; keeps the current bend direction
export function reachLimb(c: PoseCtx, limb: "armR" | "armL" | "legR" | "legL", T: P2): Deltas {
  const I = internals(c), q = I.q, P = c.P;
  const arm = limb.startsWith("arm"), s2 = limb.endsWith("L") ? 1 : 0, i = s2 * 2;
  const t = I.pre(sub(T, limbShift(c, s2, arm)));
  const root = arm ? I.chest : ([0, 0] as P2);
  const L1 = arm ? P.ua : P.ul, L2 = arm ? P.la : P.ll;
  const v = sub(t, root);
  const d = Math.max(Math.abs(L1 - L2) + 1e-3, Math.min(L1 + L2 - 1e-3, Math.hypot(v[0], v[1])));
  const th = fromDown(v);
  const al = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)))) * D;
  const be = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)))) * D;
  const cur = arm ? q.a : q.l;
  const k0 = (arm ? "a" : "l") + i, k1 = (arm ? "a" : "l") + (i + 1);
  const locks = c.layer.locks || [];
  const base = arm ? I.sp : 0;
  if (locks.includes(k0) && locks.includes(k1)) return {};
  // locked middle joint (knee / elbow): the limb swings as one rigid piece
  if (locks.includes(k1)) {
    const end = add(root, add(rot([0, L1], base + cur[i]), rot([0, L2], base + cur[i] + cur[i + 1])));
    return { [k0]: wrap(th - fromDown(sub(end, root))) };
  }
  // locked first joint: only the lower bone aims at the target
  if (locks.includes(k0)) return aimPart(c, k1, T);
  // natural bend direction (knees forward, elbows back) when limits are on in side poses
  const side = c.wf < 0.5 && c.layer.limits !== false;
  const sign = side ? (arm ? -1 : 1) : Math.abs(cur[i + 1]) > 1 ? Math.sign(cur[i + 1]) : arm ? -1 : 1;
  // bend +: second angle positive, the first bone swings the other way
  const n0 = th - base + (sign > 0 ? -al : al), n1 = sign * (180 - be);
  return { [k0]: wrap(n0 - cur[i]), [k1]: n1 - cur[i + 1] };
}
// joint locks and natural limits applied to any set of deltas
export function constrain(c: PoseCtx, d: Deltas): Deltas {
  const q = SR.norm(c.pose), locks = c.layer.locks || [];
  const out: Deltas = {};
  const side = c.wf < 0.5 && c.layer.limits !== false;
  for (const [k, v] of Object.entries(d)) {
    if (locks.includes(k)) continue;
    let nv = v;
    if (side && /^[al][13]$/.test(k)) {
      const cur = (k[0] === "a" ? q.a : q.l)[Number(k[1])];
      const want = cur + v;
      // knees bend forward only, elbows backward only (a little give for style)
      const lim = k[0] === "l" ? Math.max(-5, want) : Math.min(5, want);
      nv = lim - cur;
    }
    out[k] = nv;
  }
  return out;
}
// pose 2D end point of a limb now (hand / ankle)
export function limbEnd(c: PoseCtx, limb: "armR" | "armL" | "legR" | "legL"): P2 {
  const pts = c.sol.pts;
  const s = limb.endsWith("L") ? "L" : "R";
  const base: P2 = limb.startsWith("arm") ? pts["hand" + s] : pts["ankle" + s];
  return add(base, limbShift(c, s === "L" ? 1 : 0, limb.startsWith("arm")));
}
// apply deltas to a pose (for chained solves)
export function withDeltas(p: Pose, d: Deltas): Pose {
  const q: Pose = { ...SR.norm(p), fv: p.fv, hg: p.hg };
  const r = q as Record<string, unknown>;
  for (const [k, v] of Object.entries(d)) {
    if (/^[al]\d$/.test(k)) (r[k[0]] as number[])[Number(k[1])] += v;
    else if (/^f\d$/.test(k)) (r.f as number[])[Number(k[1])] += v;
    else r[k] = ((r[k] as number) || 0) + v;
  }
  return q;
}
// move the hips (pose 2D target); pinned limbs keep their end points
export function moveHips(c: PoseCtx, T: P2, pins: string[]): Deltas {
  const ls = (c.P.ul + c.P.ll) / 150;
  const hip = c.sol.hip;
  const keep = pins.map((p) => ({ limb: p.replace("foot", "leg").replace("hand", "arm") as "armR" | "armL" | "legR" | "legL", at: limbEnd(c, p.replace("foot", "leg").replace("hand", "arm") as "legR") }));
  const total: Deltas = { x: (T[0] - hip[0]) / ls };
  const legsPinned = keep.some((k) => k.limb.startsWith("leg"));
  if (!legsPinned) total.lift = -(T[1] - hip[1]) / ls;
  let pose = withDeltas(c.pose, total);
  // pinned feet keep their spot relative to where the hips should be (the ground
  // contact then sets the height = crouch); pinned hands keep their absolute spot
  for (let it = 0; it < 4; it++) {
    const cc: PoseCtx = { ...c, pose, sol: SR.solve(pose, c.P, c.opt) };
    for (const k of keep) {
      const goal: P2 = k.limb.startsWith("leg") ? add(sub(k.at, T), cc.sol.hip) : k.at;
      const d = reachLimb(cc, k.limb, goal);
      for (const [n, v] of Object.entries(d)) total[n] = (total[n] || 0) + v;
      pose = withDeltas(pose, d);
    }
  }
  return total;
}

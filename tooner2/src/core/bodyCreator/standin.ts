// Character Creator (C1): sliders -> hidden 3D stand-in. Head and torso are ring stacks; arms and legs are chains of 5 points with a
// width at each point. The joint names are the stick person rig's bone names, so C3 can rebuild that rig from them.
import { add, lvAt, mix, nrm, type Stack, type V3 } from "./geom3";
import type { BodyParams } from "./params";

export interface Chain { pts: V3[]; w: number[]; dir: V3 }      // dir = direction of the last segment (forearm / shin)
export interface StandIn {
  H: number; hh: number; top: number; chin: number; shY: number; crY: number; T: number;
  head: Stack; torso: Stack; arms: { R: Chain; L: Chain }; legs: { R: Chain; L: Chain };
  joints: Record<string, V3>;                                     // the start of every bone (+ "headTop")
}
const R = Math.PI / 180;
const HEAD_PROF: Record<string, (t: number) => number> = {
  round: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
  box: (t) => Math.pow(Math.max(0, 1 - Math.abs(2 * t - 1) ** 5), 0.2) * (1 - 0.12 * t),
  egg: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (1.08 - 0.35 * t * t),
  long: (t) => Math.pow(Math.max(0, 1 - Math.abs(2 * t - 1) ** 3), 1 / 3) * (0.95 - 0.1 * t),
  pear: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (0.78 + 0.42 * t),
  bean: (t) => Math.pow(Math.max(0, 1 - Math.abs(2 * t - 1) ** 2.5), 0.4) * (1 - 0.15 * t),
};
const SHAPE_ENV: Record<string, (t: number) => number> = {
  ball: (t) => 0.25 + 0.75 * Math.sin(Math.PI * (0.08 + 0.86 * t)),
  pear: (t) => Math.pow(Math.sin(Math.PI * (0.04 + 0.93 * t)), 0.4) * (0.42 + 0.6 * t),
  box: (t) => Math.pow(1 - Math.abs(2 * t - 1) ** 6, 1 / 6) * (0.9 + 0.1 * t),
  bean: (t) => 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * t)), 0.6),
  vshape: (t) => Math.pow(Math.sin(Math.PI * (0.04 + 0.93 * t)), 0.35) * (1 - 0.45 * t),
};
export const HEAD_LEVELS = [0, 0.03, 0.08, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.84, 0.91, 0.96, 1];
export const SHAPE_LEVELS = [0, 0.04, 0.1, 0.2, 0.32, 0.45, 0.58, 0.7, 0.8, 0.88, 0.94, 0.98, 1];

export function buildStandin(P: BodyParams): StandIn {
  const H = P.H, hh = H / P.heads, hw = hh * 0.5 * P.head.w, top = -H, chin = top + hh, prof = HEAD_PROF[P.head.shape] ?? HEAD_PROF.round;
  const head: Stack = { n: P.head.n, lv: HEAD_LEVELS.map((t) => {
    const w = hw * prof(t);
    return { y: mix(top, chin, t), hw: w, df: w * P.head.df * (t > 0.7 ? 1 + P.head.chin * (t - 0.7) : 1), db: w * P.head.db, x0: 0, z0: 0 };
  }) };
  const shY = chin + P.neck.len * hh, crY = -P.legF * H, T = crY - shY;
  let torso: Stack;
  if (P.mode === "shape") {
    const B = P.shape, env = SHAPE_ENV[B.type] ?? SHAPE_ENV.ball, y0 = shY - 0.06 * T, y1 = crY + B.drop * T;
    torso = { n: B.n, lv: SHAPE_LEVELS.map((t) => {
      const w = B.W * env(t), bl = B.belly * Math.sin(Math.PI * t);
      return { y: mix(y0, y1, t), hw: w, df: w * B.d * (1 + bl), db: w * B.d * 0.9, x0: 0, z0: bl * w * 0.25 };
    }) };
  } else {
    const B = P.anat;
    const L: [number, number, number, number][] = [[-0.05, B.sh * 0.45, 0.45, 0.45], [0.03, B.sh * 0.85, 0.55, 0.5], [0.1, B.sh, B.chD * 0.9, 0.55], [0.28, B.ch, B.chD, 0.6],
      [0.5, B.wa, B.beD, 0.55], [0.7, B.hp, 0.55 + B.beD * 0.2, B.buD], [0.88, B.hp * 0.98, 0.55, B.buD * 0.95], [0.97, B.hp * 0.8, 0.5, 0.55], [1.01, B.hp * 0.45, 0.4, 0.4]];
    torso = { n: 2.1, lv: L.map(([t, w, a, b]) => ({ y: shY + t * T, hw: w, df: w * a, db: w * b, x0: 0, z0: 0 })) };
  }
  const sf = P.mode === "shape" ? 0.12 : 0.1, shX = lvAt(torso, shY + sf * T).hw * (P.mode === "shape" ? 0.82 : 0.86), shPY = shY + sf * T;
  const hipX = lvAt(torso, crY - 0.15 * T).hw * P.leg.gap, hipY = crY - 0.1 * T;
  const arm = (sd: number): Chain => {
    const sh: V3 = [sd * shX, shPY, 0], len = (crY - shPY) * P.arm.len, sp = P.arm.spread * R, eb = P.arm.elbow * R;
    const u = nrm([sd * Math.sin(sp), Math.cos(sp), Math.sin(-4 * R)]), l = nrm([sd * Math.sin(sp) * 0.4, Math.cos(eb), Math.sin(eb)]);
    const el = add(sh, u, len * 0.5), wr = add(el, l, len * 0.47);
    return { pts: [sh, add(sh, u, len * 0.22), el, add(el, l, len * 0.25), wr], w: P.arm.w.slice(0, 5), dir: l };
  };
  const leg = (sd: number): Chain => {
    const hip: V3 = [sd * hipX, hipY, 0], ank: V3 = [sd * (hipX + P.leg.spread), -P.shoe.h * 0.9, 0], v: V3 = [ank[0] - hip[0], ank[1] - hip[1], 0];
    const kn = add(add(hip, v, 0.5), [0, 0, P.leg.knee]);
    return { pts: [hip, add(hip, v, 0.25), kn, add(kn, v, 0.16), ank], w: P.leg.w.slice(0, 5), dir: nrm([ank[0] - kn[0], ank[1] - kn[1], ank[2] - kn[2]]) };
  };
  // the character's right side (R) is on screen-left in the front view, as in the stick person rig
  const arms = { R: arm(-1), L: arm(1) }, legs = { R: leg(-1), L: leg(1) };
  const joints: Record<string, V3> = { hips: [0, crY - 0.05 * T, 0], chest: [0, mix(crY, shY, 0.55), 0], neck: [0, shY, -2], head: [0, chin - hh * 0.1, 0], headTop: [0, top, 0] };
  for (const s of ["R", "L"] as const) {
    const a = arms[s].pts, g = legs[s].pts;
    joints[`ua${s}`] = a[0]; joints[`fa${s}`] = a[2]; joints[`ha${s}`] = a[4];
    joints[`th${s}`] = g[0]; joints[`sh${s}`] = g[2]; joints[`ft${s}`] = g[4];
  }
  return { H, hh, top, chin, shY, crY, T, head, torso, arms, legs, joints };
}

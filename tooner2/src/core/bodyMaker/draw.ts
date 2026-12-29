// 🧍 Body Creator: a body spec -> its parts as outlines, drawn once from the front. The turn is worked out from that ONE drawing (the
// idea of "Animating Childlike Drawings with 2.5D Character Rigs", arXiv 2502.17866: a front drawing reads right from every side when the
// parts that tell the direction change - feet and hands point the way he faces, front details go round the edge, left and right limbs trade
// places from behind - and the limbs just follow the bones). So nothing is morphed between hand-made side drawings.
// Limbs are drawn along their own bones (t = down the limb, a = across it, + = outer side), so they bend as one piece.
import { SLOTS, type Slot } from "../rig";
import type { Paint as Fill } from "../types";
import { applyEdits } from "./edit";
import { measure, type BodyCols, type BodySpec, type HandKind, type Meas } from "./styles";

export type P = [number, number, number?];      // x, y, how round (1 = smooth .. 0 = a corner)
export type XY = [number, number];
export type Paint = keyof BodyCols | "collar" | "sole" | "dot";
export type DrawV = Partial<Record<Slot, string | null>>;
export interface Prim { key: string; name: string; v: DrawV; fill?: Paint; line?: number; ink?: Paint; tw: "curve" | "snap"; jm?: "arm" | "neck"; paint?: Fill; inkc?: string; mask?: string; edge?: { op: number; wid: number; blur: number; ang: number; color: string }; shade?: { op: number; blur: number; mode: "normal" | "multiply" | "screen" } }      // line = stroke width (no fill then)
export interface Sprite0 { name: string; prims: { d: string; fill?: Paint; line?: number; paint?: Fill }[] }
export interface Part0 { key: string; name: string; bone: string; prims: Prim[]; bend?: string[]; cover?: boolean; sheet?: Sprite0[] }
export interface Body0 { m: Meas; parts: Part0[]; order: Record<Slot, string[]>; J: Record<string, Record<Slot, XY>>; chin: number }

const r2 = (n: number) => Math.round(n * 100) / 100, L2 = (a: number, b: number, t: number) => a + (b - a) * t;
/** a smooth line through points; a point's third number: 1 = round, 0 = corner */
export function curve(pts: P[], closed = true): string {
  const n = pts.length, T = pts.map((p, i): XY => { if (!closed && (i === 0 || i === n - 1)) return [0, 0]; const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n, p = pts[i], q = pts[j], l = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.36, a = l * (p[2] ?? 1), b = l * (q[2] ?? 1); d += `C${r2(p[0] + T[i][0] * a)} ${r2(p[1] + T[i][1] * a)} ${r2(q[0] - T[j][0] * b)} ${r2(q[1] - T[j][1] * b)} ${r2(q[0])} ${r2(q[1])}`; }
  return d + (closed ? "Z" : "");
}
const circle = (x: number, y: number, r: number): string => curve([[x, y - r], [x + r, y], [x, y + r], [x - r, y]].map((q) => [q[0], q[1], 1.53] as P));
const same = (d: string | null): DrawV => Object.fromEntries(SLOTS.map((s) => [s, d])) as DrawV;

// ---- where the joints are at the five angles (from the front drawing alone) ----
const NEAR: Record<Slot, [number, number]> = { 0: [-1, 1], 45: [-0.66, 0.8], 90: [0.1, -0.1], 135: [0.8, -0.66], 180: [1, -1] };      // how far out the right / left shoulder or hip is seen
/** how wide the body is seen at each angle */
const WIDE: Record<Slot, number> = { 0: 1, 45: 0.9, 90: 0.68, 135: 0.9, 180: 1 };
const LEAN_A = 11, LEAN_L = 2.4, LEAN: Record<Slot, number> = { 0: 1, 45: 0.6, 90: 0, 135: -0.6, 180: -1 };

// ---- the hands of the sheet: made from finger values (our own hand maker of the Shapes builder), so every style has all of them ----
const ROOT4: XY[] = [[35, 47], [27, 57], [16, 63], [5, 61]];
interface HandQ { n: string; a: number[]; l: number[]; th: [number, number]; cu: number[]; fold: number }
const HQ = (n: string, a: number[], l: number[], th: [number, number], cu = [0, 0, 0, 0], fold = 0): HandQ => ({ n, a, l, th, cu, fold });
export const HANDS: HandQ[] = [HQ("Relaxed", [26, 18, 8, -2], [30, 36, 38, 34], [-34, 34]), HQ("Open", [44, 24, 4, -16], [34, 42, 44, 40], [-62, 40]), HQ("Spread", [64, 34, 6, -24], [36, 44, 46, 42], [-82, 42]), HQ("Half closed", [26, 17, 7, -5], [20, 24, 25, 22], [-26, 28], [0.5, 0.5, 0.5, 0.5]), HQ("Fist", [44, 30, 14, 0], [9, 11, 11, 10], [4, 15], [1, 1, 1, 1], 1), HQ("Point", [44, 30, 14, -6], [9, 11, 12, 46], [0, 15], [1, 1, 1, 0], 1), HQ("Two", [44, 28, 14, -14], [9, 11, 46, 44], [2, 15], [1, 1, 0, 0], 1), HQ("Three", [46, 20, 4, -14], [9, 42, 46, 42], [2, 15], [1, 0, 0, 0], 1), HQ("Thumb up", [44, 30, 14, 0], [9, 11, 11, 10], [-104, 42], [1, 1, 1, 1]), HQ("Horns", [38, 24, 10, -12], [40, 11, 11, 44], [2, 15], [0, 1, 1, 0], 1), HQ("Pinch", [30, 20, 6, -34], [32, 38, 36, 24], [-14, 36], [0, 0, 0, 0.3]), HQ("Grab", [30, 18, 4, -12], [22, 26, 27, 24], [-58, 32], [0.35, 0.35, 0.35, 0.35]), HQ("Flat", [21, 13, 5, -3], [34, 42, 44, 40], [-14, 38]), HQ("Pointed", [30, 18, 6, -4], [34, 42, 44, 40], [-32, 36])];
/** outline (open at the wrist) and fold lines, wrist at (0, 0), fingers down (+y), thumb to the left (-x), about 100 long */
/** the same hand with three fingers: which of the four stay (a pointing hand keeps its pointing finger) */
const three = (q: HandQ): number[] => (q.cu[0] > 0.6 && q.cu[1] < 0.4 ? [1, 2, 3] : q.cu[1] > 0.6 && q.cu[2] < 0.4 ? [0, 2, 3] : [0, 1, 3]);
const ROOT3: XY[] = [[33, 49], [20, 61], [5, 61]];
function handPts(q0: HandQ, m: Meas, kind: HandKind): { out: P[]; folds: XY[][] } {
  const few = kind === "round" || kind === "point" || kind === "mitt", ix = few ? three(q0) : [0, 1, 2, 3], q: HandQ = { ...q0, a: ix.map((i, k) => (few ? L2(q0.a[i], [30, 10, -8][k], 0.35) : q0.a[i])), l: ix.map((i) => q0.l[i] * (kind === "mitt" ? L2(0.62, 1, q0.cu[i]) : 1)), cu: ix.map((i) => q0.cu[i]) }, ROOT = few ? ROOT3 : ROOT4, last = ix.length - 1, FW = kind === "round" ? 16.6 : kind === "point" ? 13 : kind === "mitt" ? 17 : kind === "block" ? 12.4 : 11.5, sq = kind === "block";
  const D = (a: number, l: number): XY => { const r = (a * Math.PI) / 180; return [Math.sin(r) * l, Math.cos(r) * l]; }, tip = kind === "point" ? Math.max(0.85, m.tip) : few ? 0 : m.tip, fl = m.finger, out: P[] = [[11.4, -17, 0], [14, 2], [22, 19], [33, 35]], C: XY[] = [], cr = (i: number): XY => [(ROOT[i][0] + ROOT[i + 1][0]) / 2, (ROOT[i][1] + ROOT[i + 1][1]) / 2];
  const FG = ROOT.map((R, i) => { const cu = q.cu[i], w = FW - cu * 0.4, l = q.l[i] * L2(fl, 1, cu), d = D(q.a[i], 1), n: XY = [d[1], -d[0]], b = Math.max(2, l - w * 0.62), e = L2(0.95, 0.45, tip * (1 - cu)), side = L2(0.9, 1, 1 - tip), ex = l + tip * 3 * (1 - cu);
    if (sq) { const z = l - 1.5, h = w * 0.5; return { d, p: [[R[0] + d[0] * z + n[0] * h, R[1] + d[1] * z + n[1] * h, 0.3], [R[0] + d[0] * (z + 1.2), R[1] + d[1] * (z + 1.2), 1], [R[0] + d[0] * z - n[0] * h, R[1] + d[1] * z - n[1] * h, 0.3]] as P[] }; }
    return { d, p: [[R[0] + d[0] * b + n[0] * w * 0.52, R[1] + d[1] * b + n[1] * w * 0.52, side], [R[0] + d[0] * ex, R[1] + d[1] * ex, e], [R[0] + d[0] * b - n[0] * w * 0.52, R[1] + d[1] * b - n[1] * w * 0.52, side]] as P[] }; });
  FG.forEach((F, i) => { out.push(...F.p); if (i < last) { const c = cr(i), k = 2 + Math.min(q.l[i], q.l[i + 1]) * 0.12, u = Math.max(q.cu[i], q.cu[i + 1]), a = F.p[2], b = FG[i + 1].p[0], z = q.cu[i] > 0.6 && q.cu[i + 1] > 0.6 ? u : 0, X: XY = [L2(c[0] + 1, (a[0] + b[0]) / 2 - F.d[0] * 4, z), L2(c[1] + k - u * 2, (a[1] + b[1]) / 2 - F.d[1] * 4, z)]; C.push(X); out.push([X[0], X[1], 0]); } });
  const T: XY = [-15, 32], d = D(q.th[0], 1), n: XY = [d[1], -d[0]], w = few ? 15.5 : 13, l = q.th[1] * L2(1, fl, 0.6), b = Math.max(3, l - w * 0.55), fo = (x: number, y: number, X: number, Y: number): P => [L2(x, X, q.fold), L2(y, Y, q.fold), 0.9];
  out.push([-1, L2(54, 57, q.fold), 1 - q.fold], [L2(-7, -6, q.fold), L2(46, 55, q.fold), q.fold], fo(T[0] + d[0] * b + n[0] * w * 0.5, T[1] + d[1] * b + n[1] * w * 0.5, -12, 51), fo(T[0] + d[0] * l, T[1] + d[1] * l, -17.5, 45), fo(T[0] + d[0] * b - n[0] * w * 0.5, T[1] + d[1] * b - n[1] * w * 0.5, -21.5, 36), [-22, 26], [-15.5, 6], [-11.4, -17, 0]);
  const folds: XY[][] = []; for (let i = 0; i < last; i++) { const k = Math.min(q.cu[i], q.cu[i + 1]); if (k < 0.15) continue; const e = D((q.a[i] + q.a[i + 1]) / 2, 1), z = (t: number): XY => [C[i][0] + e[0] * t, C[i][1] + e[1] * t]; folds.push([z(0.5), z(-4 * k), z(-11 * k)]); }
  if (q.fold > 0.3) folds.push([[-20, 23], [-6, 25], [10, 35], [19, 46], [15, 53], [5, 51], [-8, 44]]);
  return { out, folds };
}

/** the whole body, with your own changes on it */
export function drawBody(spec: BodySpec): Body0 { return applyEdits(drawPlain(spec), spec.ed, spec.hand | 0, spec.hk ?? "natural"); }
/** the body as the sliders draw it */
export function drawPlain(spec: BodySpec): Body0 {
  const m = measure(spec), plain = m.plain, ln = m.line, clothes = !plain, hem = m.footH * 0.2;
  const hipY = -(m.footH * 0.92 + m.leg * Math.cos((LEAN_L * Math.PI) / 180)), nY = hipY - m.torso, chin = nY - m.neckL, w0 = m.armW[0];
  const shX = Math.max(plain ? m.sh : w0 * 0.6, m.sh - (plain ? 0 : w0 * 0.72)), shY = nY + m.slope + (plain ? 0 : w0 * 0.92), hpX = plain ? m.hip : m.legX || Math.max(m.legW[0] * 0.5, m.hip - m.legW[0] + 0.4);
  const chest = plain ? m.chest : Math.max(m.chest, shX - w0 * 0.3), waist = m.waist, hipW = plain ? m.hip : Math.max(m.hip, hpX + m.legW[0] * 0.96), c = m.corner, k1 = (h: number) => 1 - c * h;
  // ---- joints
  const J: Body0["J"] = {}, put = (n: string, f: (s: Slot) => XY) => { J[n] = Object.fromEntries(SLOTS.map((s) => [s, f(s)])) as Record<Slot, XY>; };
  put("hips", () => [0, hipY]); put("chest", () => [0, hipY - m.torso * 0.3]); put("neck", () => [0, nY]); put("head", () => [0, chin]); put("top", () => [0, chin - m.headH]);
  const dir = (S: "R" | "L", s: Slot, lean: number): XY => { const a = ((90 + (S === "R" ? 1 : -1) * lean * LEAN[s]) * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; }, go = (p: XY, d: XY, l: number): XY => [p[0] + d[0] * l, p[1] + d[1] * l];
  for (const S of ["R", "L"] as const) { const i = S === "R" ? 0 : 1, sh = (s: Slot): XY => [NEAR[s][i] * shX, shY], hp = (s: Slot): XY => [NEAR[s][i] * hpX, hipY], da = (s: Slot) => dir(S, s, LEAN_A), dl = (s: Slot) => dir(S, s, LEAN_L);
    put("shoulder_" + S, sh); put("elbow_" + S, (s) => go(sh(s), da(s), m.arm * 0.52)); put("wrist_" + S, (s) => go(sh(s), da(s), m.arm)); put("hand_" + S, (s) => go(sh(s), da(s), m.arm + 60 * m.hand));
    put("hip_" + S, hp); put("knee_" + S, (s) => go(hp(s), dl(s), m.leg * 0.5)); put("ankle_" + S, (s) => go(hp(s), dl(s), m.leg)); put("toe_" + S, (s) => { const a = go(hp(s), dl(s), m.leg); return [a[0] + m.foot * 0.45, a[1]]; }); }

  // ---- a limb: stations [down the limb, outer half width, inner half width, round] -> its outline at every angle, in the front drawing's place
  type Stn = [number, number, number, number?];
  const limb = (S: "R" | "L", joint: string, lean: number, front: Stn[], side: Stn[] | null, cap: "round" | "flat", open: boolean): DrawV => {
    const o = J[joint][0], d = dir(S, 0, lean), out: XY = S === "R" ? [-d[1], d[0]] : [d[1], -d[0]], at = (t: number, a: number): XY => [o[0] + d[0] * t + out[0] * a, o[1] + d[1] * t + out[1] * a];
    const make = (st: Stn[], flip: number): string => { const A: P[] = [], B: P[] = []; for (const [t, wo, wi, r] of st) { const p = at(t, flip > 0 ? wo : wi), q = at(t, -(flip > 0 ? wi : wo)); A.push([p[0], p[1], r ?? 1]); B.push([q[0], q[1], r ?? 1]); }
      const t0 = st[0][0], w = (st[0][1] + st[0][2]) / 2, top: P[] = cap === "round" ? [[...at(t0 - w * 0.93, w * 0.12 * flip), 1.1] as P] : [], P0 = [...A.reverse(), ...top, ...B]; return curve(P0, !open); };
    // seen from the side: [front of the limb, back of it] = side's [outer, inner]; which side of the front drawing that is depends on the limb
    const sd = side ?? front.map(([t, a, b, r]) => [t, (a + b) / 2, (a + b) / 2, r] as Stn), sFlip = S === "R" ? -1 : 1, mid = front.map(([t, a, b, r], i) => [t, (a + (sFlip > 0 ? sd[i][1] : sd[i][2])) / 2, (b + (sFlip > 0 ? sd[i][2] : sd[i][1])) / 2, r] as Stn), bk = front.map(([t, a, b, r], i) => [t, (b + (sFlip > 0 ? sd[i][1] : sd[i][2])) / 2, (a + (sFlip > 0 ? sd[i][2] : sd[i][1])) / 2, r] as Stn);
    return { 0: make(front, 1), 45: make(mid, 1), 90: make(sd, sFlip), 135: make(bk, 1), 180: make(front, -1) };
  };
  const across = (S: "R" | "L", joint: string, lean: number, t: number, a: number, b: number, sag = 0): DrawV => { const o = J[joint][0], d = dir(S, 0, lean), out: XY = S === "R" ? [-d[1], d[0]] : [d[1], -d[0]], at = (u: number, w: number): P => [o[0] + d[0] * u + out[0] * w, o[1] + d[1] * u + out[1] * w]; const q = curve([at(t, a), at(t + sag, (a - b) / 2), at(t, -b)], false), z = curve([at(t, b), at(t + sag, (b - a) / 2), at(t, -a)], false); return { 0: q, 45: q, 90: q, 135: z, 180: z }; };
  const parts = new Map<string, Part0>(), part = (key: string, name: string, bone: string, more: Partial<Part0> = {}): Part0 => { const p: Part0 = { key, name, bone, prims: [], ...more }; parts.set(key, p); return p; };
  const add = (p: Part0, key: string, name: string, v: DrawV, o: Partial<Prim>) => p.prims.push({ key, name, v, tw: "curve", ...o });
  const shape = (p: Part0, key: string, name: string, v: DrawV, fill: Paint, lineV: DrawV | null = v, jm?: Prim["jm"]) => { add(p, key, name, v, { fill }); if (ln && lineV) add(p, key + "_line", name + " line", lineV, { line: ln, ink: "ink", ...(jm ? { jm } : {}) }); };

  // ---- arms
  const A = m.arm, mu = m.muscle, [a0, a1, a2] = m.armW;
  const armSt: Stn[] = [[0, a0 * 0.98, a0 * 0.94], [A * 0.2, a0 * (0.98 + 0.2 * mu), a0 * (0.86 + 0.12 * mu)], [A * 0.4, L2(a0, a1, 0.7), L2(a0, a1, 0.8) * 0.96], [A * 0.52, a1 * 0.98, a1 * 0.92, k1(0.5)], [A * 0.66, a1 * (1.02 + 0.24 * mu), a1 * (0.94 + 0.16 * mu)], [A * 0.86, L2(a1, a2, 0.72), L2(a1, a2, 0.76)], [A * 1.005, a2, a2, 0]];
  const cutAt = (st: Stn[], t: number, grow: (u: number) => number): Stn[] => { const o: Stn[] = []; for (let i = 0; i < st.length; i++) { const q = st[i]; if (q[0] < t - 1) { o.push([q[0], q[1] + grow(q[0] / t), q[2] + grow(q[0] / t), q[3]]); continue; } const p = st[i - 1], u = p ? (t - p[0]) / (q[0] - p[0] || 1) : 0; o.push([t, L2(p?.[1] ?? q[1], q[1], u) + grow(1), L2(p?.[2] ?? q[2], q[2], u) + grow(1), 0]); break; } return o; };
  const sleeved = clothes && spec.top !== "tank", longS = spec.top === "long" || spec.top === "shirt";
  for (const S of ["R", "L"] as const) {
    const p = part("arm_" + S, "arm_" + S, "ua" + S, { bend: ["ua" + S, "fa" + S] }), j = "shoulder_" + S, sl = longS ? A * 0.965 : A * 0.31;
    if (!(sleeved && longS)) shape(p, "arm", "Arm", limb(S, j, LEAN_A, armSt, null, "round", false), "skin", limb(S, j, LEAN_A, armSt, null, "round", true), sleeved ? undefined : "arm");
    if (sleeved) { const st = cutAt(armSt, sl, longS ? (u) => 1 + 0.8 * u : (u) => 0.7 + 1.5 * u), e = st[st.length - 1], v = limb(S, j, LEAN_A, st, null, "round", false); shape(p, "sleeve", "Sleeve", v, "top", v, "arm");
      if (ln) add(p, "cuff", "Cuff", across(S, j, LEAN_A, sl - (longS ? 6.5 : 3), e[1] - 0.2, e[2] - 0.2, 0.4), { line: ln * 0.55, ink: "ink" }); }
    if (plain && m.dots) for (const [n, t] of [["shoulder", 0], ["elbow", A * 0.52]] as const) { const o = J[j][0], d = dir(S, 0, LEAN_A); add(p, n + "_dot", "Joint dot", same(circle(o[0] + d[0] * t, o[1] + d[1] * t, a0 * (1.1 + 1.1 * m.dots))), { fill: "dot" }); }
  }
  // ---- hands
  const hk: HandKind = spec.hk ?? "natural", fk = spec.fk ?? "shoe";
  const hs = m.hand, handD = (S: "R" | "L", q: HandQ, thumb: 1 | -1): { d: string; line: string; folds: string[] } => {      // thumb: 1 = toward the inner side of the front drawing
    const o = J["wrist_" + S][0], d = dir(S, 0, LEAN_A), inn: XY = S === "R" ? [d[1], -d[0]] : [-d[1], d[0]], fit = (y: number) => { const u = Math.max(0, Math.min(1, (y + 2) / 26)), e = u * u * (3 - 2 * u); return L2(a2 / hs / 11.4, 1, e); }, H = handPts(q, m, hk), at = (x: number, y: number): XY => { const X = -x * hs * fit(y) * thumb, Y = y * hs; return [o[0] + d[0] * Y + inn[0] * X, o[1] + d[1] * Y + inn[1] * X]; };
    const pts = H.out.map(([x, y, r]) => [...at(x, Math.max(y, -4 / hs)), r] as P); return { d: curve(pts), line: curve(pts, false), folds: H.folds.map((f) => curve(f.map(([x, y]) => at(x, y) as P), false)) }; };
  for (const S of ["R", "L"] as const) {
    const p = part("hand_" + S, "hand_" + S, "ha" + S), q = HANDS[Math.max(0, Math.min(HANDS.length - 1, spec.hand | 0))], side: Record<Slot, 1 | -1> = S === "R" ? { 0: 1, 45: 1, 90: 1, 135: -1, 180: -1 } : { 0: 1, 45: 1, 90: -1, 135: -1, 180: -1 }, H = Object.fromEntries(SLOTS.map((s) => [s, handD(S, q, side[s])])) as Record<Slot, ReturnType<typeof handD>>, v = (f: (h: ReturnType<typeof handD>) => string | null): DrawV => Object.fromEntries(SLOTS.map((s) => [s, f(H[s])])) as DrawV;
    add(p, "hand", "Hand", v((h) => h.d), { fill: "skin", tw: "snap" }); if (ln) { add(p, "hand_line", "Hand line", v((h) => h.line), { line: ln, ink: "ink", tw: "snap" }); H[0].folds.forEach((_, i) => add(p, "fold_" + i, "Fold", v((h) => h.folds[i] ?? null), { line: ln * 0.6, ink: "ink", tw: "snap" })); }
    p.sheet = HANDS.map((h) => { const z = handD(S, h, 1); return { name: h.n, prims: [{ d: z.d, fill: "skin" as Paint }, ...(ln ? [{ d: z.line, line: ln }, ...z.folds.map((f) => ({ d: f, line: ln * 0.6 }))] : [])] }; });
  }
  // ---- legs (skin, then trousers / shorts, a boot's shaft)
  const Lg = m.leg, [l0, l1, l2] = m.legW, cf = m.calf, up = l0 * 0.55;
  const legSt: Stn[] = [[-up, l0 * 0.9, l0 * 0.8], [Lg * 0.12, l0 * 0.98, l0 * 0.9], [Lg * 0.34, L2(l0, l1, 0.6), L2(l0, l1, 0.62) * 0.96], [Lg * 0.5, l1 * 0.94, l1 * 0.92, k1(0.5)], [Lg * 0.64, l1 * (0.96 + 0.16 * cf), l1 * (0.94 + 0.2 * cf)], [Lg * 0.84, L2(l1, l2, 0.75), L2(l1, l2, 0.78)], [Lg + hem, l2, l2, 0]];
  const legSd: Stn[] = [[-up, l0 * 0.88, l0 * 0.9], [Lg * 0.12, l0 * 1.02, l0 * 0.92], [Lg * 0.34, L2(l0, l1, 0.45), L2(l0, l1, 0.75)], [Lg * 0.5, l1 * 1.02, l1 * 0.86, k1(0.5)], [Lg * 0.64, l1 * 0.86, l1 * (1.02 + 0.32 * cf)], [Lg * 0.84, L2(l1, l2, 0.82), L2(l1, l2, 0.7)], [Lg + hem, l2, l2, 0]];
  const trou = (st: Stn[]): Stn[] => st.map(([t, a, b, r], i) => { const e = [0.4, 0.4, 0.7, 0.9, 1.2, 1.5, 1.8][i], str = [0, 0, 0.1, 0.18, 0.26, 0.34, 0.36][i], w = L2(l0, l2 + 1.5, i / 6); return [i === 6 ? Lg - m.footH * 0.1 : t, L2(a, w, str) + e, L2(b, w, str) + e, r]; });
  for (const S of ["R", "L"] as const) {
    const p = part("leg_" + S, "leg_" + S, "th" + S, { bend: ["th" + S, "sh" + S] }), j = "hip_" + S, full = clothes && spec.bottom === "trousers";
    if (!full) shape(p, "leg", "Leg", limb(S, j, LEAN_L, legSt, legSd, "round", false), plain ? "bottom" : "skin", limb(S, j, LEAN_L, legSt, legSd, "round", true));
    if (clothes && spec.shoe === "boot" && !full) { const pick = (st: Stn[]): Stn[] => [[Lg * 0.7, L2(st[4][1], st[5][1], 0.35) + 1.7, L2(st[4][2], st[5][2], 0.35) + 1.7, 0.1], [Lg * 0.84, st[5][1] + 1.6, st[5][2] + 1.6], [Lg + hem + 1, l2 + 1.7, l2 + 1.7, 0]]; const v = limb(S, j, LEAN_L, pick(legSt), pick(legSd), "flat", false); shape(p, "shaft", "Boot", v, "shoe"); }
    if (full) { const a = trou(legSt), b = trou(legSd), v = limb(S, j, LEAN_L, a, b, "round", false); shape(p, "trouser", "Trouser leg", v, "bottom"); if (ln) add(p, "hem", "Hem", across(S, j, LEAN_L, Lg - m.footH * 0.1 - 3.4, a[6][1] - 0.2, a[6][2] - 0.2, 0.3), { line: ln * 0.5, ink: "ink" }); }
    if (clothes && spec.bottom === "shorts") { const g = (u: number) => 0.6 + 2.6 * Math.max(0, u), a = cutAt(legSt, Lg * 0.4, g), b = cutAt(legSd, Lg * 0.4, g), v = limb(S, j, LEAN_L, a, b, "round", false); shape(p, "short", "Short leg", v, "bottom"); if (ln) add(p, "hem", "Hem", across(S, j, LEAN_L, Lg * 0.4 - 3, a[a.length - 1][1] - 0.2, a[a.length - 1][2] - 0.2, 0.3), { line: ln * 0.5, ink: "ink" }); }
    if (plain && m.dots) for (const [n, t] of [["hip", 0], ["knee", Lg * 0.5]] as const) { const o = J[j][0], d = dir(S, 0, LEAN_L); add(p, n + "_dot", "Joint dot", same(circle(o[0] + d[0] * t, o[1] + d[1] * t, l0 * (1.05 + 1.05 * m.dots))), { fill: "dot" }); }
  }
  // ---- feet: the way he faces is told by them, so they have their own drawing at every angle and in the sheet
  const F = m.foot, fh = m.footH, soleH = spec.shoe === "flat" ? fh * 0.16 : fh * 0.27, topY = -fh * (spec.shoe === "flat" ? 0.12 : 0.42), tw = Math.max(l2 + 1.4, F * 0.15);
  interface FD { up: P[]; sole: P[]; det: P[][] }
  // the top line of the shoe from the ankle to the toe, by kind: [place along, height, round] x3, then where the toe ends
  const TOE = { shoe: { l: [[0.34, 0.24, 1], [0.6, 0.36, 1], [0.7, 0.6, 1]], e: 0.7, sq: 0.2 }, loaf: { l: [[0.22, 0.2, 1], [0.56, 0.04, 1.1], [0.84, 0.42, 1.1]], e: 0.84, sq: 0.6 }, point: { l: [[0.26, 0.34, 1], [0.58, 0.66, 0.9], [0.9, 0.9, 0.2]], e: 0.94, sq: 0.1 }, block: { l: [[0.26, 0.14, 0.4], [0.64, 0.14, 0.25], [0.74, 0.3, 0.25]], e: 0.76, sq: 0.05 }, oval: { l: [[0.24, 0.24, 1], [0.6, 0.3, 1], [0.9, 0.62, 1]], e: 0.92, sq: 0.9 } }[fk];
  const footSide = (k: number, lift = 0): FD => { const x = (u: number) => u * F * k, G = (px: number, py: number, r?: number): P => { if (!lift) return [px, py, r]; const pv = x(0.44), u = Math.max(0, Math.min(1, (pv - px) / x(0.5))); return [px, py - lift * u, r]; };
      const h1 = fh - soleH, T = TOE.l, e = TOE.e, heel = fk === "point" ? 0.22 : 0.3; return { up: [G(-tw, topY, 0.2), G(tw * 0.95, topY, 0.2), ...T.map((q) => G(x(q[0]), Math.min(h1, fh * q[1]), q[2])), G(x(e), h1 + 0.3, 0), G(-x(heel), h1 + 0.3, 0), G(-x(heel + 0.01), fh * 0.3, fk === "block" ? 0.3 : 1)], sole: [G(-x(heel + 0.01), h1, 0.2), G(x(e), h1, 0.2), G(x(e + 0.025), fh * 0.9, 0.7), G(x(e - 0.02), fh, TOE.sq), G(-x(heel), fh, 0.2), G(-x(heel + 0.03), fh * 0.88, 0.7)], det: spec.shoe === "sneaker" ? [[G(tw * 0.75, topY + fh * 0.32), G(x(0.24), fh * 0.36)], [G(tw * 1.05, topY + fh * 0.52), G(x(0.33), fh * 0.5)], [G(x(e - 0.2), fh * (fk === "loaf" ? 0.12 : 0.4)), G(x(e - 0.17), h1)]] : spec.shoe === "boot" ? [[G(-x(0.3), fh * 0.36), G(-x(0.12), fh * 0.44), G(-x(0.06), h1)]] : [] }; };
  const footFront0 = (S: "R" | "L", back: boolean): FD => { const o = (S === "R" ? -1 : 1) * F * (back ? 0.02 : 0.1), w = F * (back ? 0.2 : 0.25) * (fk === "point" ? 0.72 : 1), h1 = fh - soleH, cr = fk === "block" ? 0.2 : 1, q = (px: number, py: number, r?: number): P => [px, py, r]; return { up: [q(-tw, topY, 0.2), q(tw, topY, 0.2), q(tw * 1.04 + o * 0.35, fh * 0.12), q(w + o, fh * (fk === "block" ? 0.24 : 0.5), cr), q(w + o, h1 + 0.3, 0), q(-w + o, h1 + 0.3, 0), q(-w + o, fh * (fk === "block" ? 0.24 : 0.5), cr), q(-tw * 1.04 + o * 0.35, fh * 0.12)], sole: [q(-w + o - 0.4, h1, 0.2), q(w + o + 0.4, h1, 0.2), q(w + o + 0.7, fh * 0.9, 0.7), q(w + o - 0.6, fh, 0.2), q(-w + o + 0.6, fh, 0.2), q(-w + o - 0.7, fh * 0.9, 0.7)], det: back ? [[q(o * 0.6, topY + 1), q(o, h1)]] : spec.shoe === "sneaker" ? [[q(-w * 0.86 + o, fh * 0.56), q(o, fh * 0.34), q(w * 0.86 + o, fh * 0.56)], [q(-tw * 0.5 + o * 0.5, fh * 0.02), q(tw * 0.5 + o * 0.5, fh * 0.02)], [q(-tw * 0.55 + o * 0.7, fh * 0.2), q(tw * 0.55 + o * 0.7, fh * 0.2)]] : [] }; };
  // (the flat cartoon way: standing to the front, the feet are drawn from the side, toes out)
  const toesOut = fk === "loaf" || fk === "point" || fk === "oval", footFront = (S: "R" | "L", back: boolean): FD => (toesOut ? (S === "R" ? mirF(footSide(0.8)) : footSide(0.8)) : footFront0(S, back));
  const mirF = (f: FD): FD => { const z = (l: P[]) => l.map((p) => [-p[0], p[1], p[2]] as P).reverse(); return { up: z(f.up), sole: z(f.sole), det: f.det.map(z) }; };
  for (const S of ["R", "L"] as const) {
    const p = part("foot_" + S, "shoe_" + S, "ft" + S), o = J["ankle_" + S][0], mv = (l: P[], closed = true) => curve(l.map((q) => [q[0] + o[0], q[1] + o[1], q[2] ?? 1] as P), closed), V: Record<Slot, FD> = { 0: footFront(S, false), 45: footSide(0.78), 90: footSide(1), 135: footSide(0.7), 180: footFront(S === "R" ? "L" : "R", true) }, v = (f: (q: FD, s: Slot) => string | null): DrawV => Object.fromEntries(SLOTS.map((s) => [s, f(V[s], s)])) as DrawV;
    const fillF: Paint = plain ? "bottom" : "shoe"; add(p, "shoe", "Shoe", v((q) => mv(q.up)), { fill: fillF, tw: "snap" }); if (ln) add(p, "shoe_line", "Shoe line", v((q) => mv(q.up)), { line: ln, ink: "ink", tw: "snap" });
    if (clothes) { add(p, "sole", "Sole", v((q) => mv(q.sole)), { fill: "sole", tw: "snap" }); if (ln) add(p, "sole_line", "Sole line", v((q) => mv(q.sole)), { line: ln, ink: "ink", tw: "snap" }); if (ln) for (let i = 0; i < 3; i++) if (SLOTS.some((s) => V[s].det[i])) add(p, "stitch_" + i, "Stitch", v((q, s) => (q.det[i] && !(i < 2 && s === 135 && spec.shoe === "sneaker") ? mv(q.det[i], false) : null)), { line: ln * 0.6, ink: "ink", tw: "snap" }); }
    const sp = (name: string, f: FD): Sprite0 => ({ name, prims: [{ d: mv(f.up), fill: fillF }, ...(ln ? [{ d: mv(f.up), line: ln }] : []), ...(clothes ? [{ d: mv(f.sole), fill: "sole" as Paint }, ...(ln ? [{ d: mv(f.sole), line: ln }, ...f.det.map((q) => ({ d: mv(q, false), line: ln * 0.6 }))] : [])] : [])] });
    const out = (f: FD) => (S === "R" ? mirF(f) : f); p.sheet = [sp("Front", footFront(S, false)), sp("Outward", out(footSide(0.8))), sp("Side", footSide(1)), sp("Side, other way", mirF(footSide(1))), sp("Tiptoe", footSide(0.92, fh * 0.75)), sp("Back", footFront(S, true))];
  }
  // ---- the body: hips, neck, torso
  const order = ["hips", "neck", "torso"], turnX = (s: Slot, x: number, y: number): number => { const f = WIDE[s], front = s === 45 ? 0.55 : s === 90 ? 1 : s === 135 ? 0.5 : 0, u = Math.max(0, 1 - Math.abs((y - (hipY - m.torso * 0.24)) / (m.torso * 0.34))), v = Math.max(0, 1 - Math.abs((y - (nY + m.torso * 0.34)) / (m.torso * 0.3))); return x * f + front * (x > 0 ? 1 : 0.25) * (m.belly * 0.75 * u * u * (3 - 2 * u) + chest * 0.12 * v * v * (3 - 2 * v)); };
  const seen = (pts: P[], closed = true, back?: (p: P) => P): DrawV => Object.fromEntries(SLOTS.map((s) => [s, curve(pts.map((p) => { const q = back && s >= 135 ? back(p) : p; return [turnX(s, q[0], q[1]), q[1], q[2] ?? 1] as P; }), closed)])) as DrawV;
  /** a detail on the front: it goes round toward the edge and is gone from the side on */
  const frontOnly = (pts: P[], closed: boolean, round = chest): DrawV => ({ 0: curve(pts, closed), 45: curve(pts.map((p) => [p[0] * 0.8 + round * 0.42, p[1], p[2] ?? 1] as P), closed), 90: null, 135: null, 180: null });
  if (plain) {
    const w = m.waist, t = part("torso", "torso", "chest", { bend: ["hips", "chest"] }), b = part("hips", "hips", "hips"), nk = part("neck", "neck", "neck");
    const bar = (y: number, h: number, r: number, s: Slot): string => { const q = h * Math.max(0.12, Math.abs(NEAR[s][0])); return curve([[-q, y - r], [q, y - r], [q + r, y], [q, y + r], [-q, y + r], [-q - r, y]] as P[]); };
    add(t, "spine", "Spine", same(curve([[0, nY - 2], [w, nY + 3], [w, hipY - 2], [0, hipY + w], [-w, hipY - 2], [-w, nY + 3]])), { fill: "top" }); add(t, "shoulders", "Shoulders", Object.fromEntries(SLOTS.map((s) => [s, bar(shY, shX, a0, s)])) as DrawV, { fill: "top" });
    add(b, "hipbar", "Hips", Object.fromEntries(SLOTS.map((s) => [s, bar(hipY, hpX, l0, s)])) as DrawV, { fill: "bottom" });
    add(nk, "neck", "Neck", same(curve([[-m.neckW, nY + 4], [m.neckW, nY + 4], [m.neckW, chin - 3], [-m.neckW, chin - 3]].map((q) => [q[0], q[1], 0.2] as P))), { fill: "skin" });
  } else {
    const nw = m.neckW, nk = part("neck", "neck", "neck"), nb = nw + 2.2, tuck = !!spec.tuck && spec.bottom !== "skirt" || (spec.bottom === "skirt" && !!spec.tuck);
    const nP: P[] = [[-nw * 0.96, chin - 7, 0], [-nw * 0.92, L2(chin, nY, 0.45)], [-nw * 1.12, nY + 3], [-nw * 0.8, nY + 14, 0.4], [nw * 0.8, nY + 14, 0.4], [nw * 1.12, nY + 3], [nw * 0.92, L2(chin, nY, 0.45)], [nw * 0.96, chin - 7, 0]];
    const nv = (l: P[], cl: boolean): DrawV => Object.fromEntries(SLOTS.map((s) => [s, curve(l.map((p) => [p[0] * L2(1, 0.92, 1 - Math.abs(s - 90) / 90), p[1], p[2] ?? 1] as P), cl)])) as DrawV;
    add(nk, "neck", "Neck", nv(nP, true), { fill: "skin" }); if (ln) { add(nk, "neck_line_l", "Neck line", nv(nP.slice(0, 3), false), { line: ln, ink: "ink", jm: "neck" }); add(nk, "neck_line_r", "Neck line", nv(nP.slice(5), false), { line: ln, ink: "ink", jm: "neck" }); }
    // hips: one piece over the top of both legs, so the seat stays with the pelvis when a leg swings
    const h = part("hips", "hips", "hips"), wy = hipY - m.torso * 0.14, wH = L2(hipW, waist, 0.3) , crotch = hipY + l0 * 0.72 * m.seat, inn = Math.max(0.6, hpX - l0 * 0.5), legE = hpX + l0 * 0.99;
    if (spec.bottom === "skirt") {
      const sy = hipY + Lg * m.skL, fl = hipW * m.skF + 3; h.cover = true; h.bend = ["hips", "thR", "thL"]; const P0: P[] = [[-wH, wy, 0.1], [wH, wy, 0.1], [hipW + 1.6, hipY - 1], [fl, sy, 0.1], [fl * 0.35, sy + 2.6], [-fl * 0.35, sy + 2.6], [-fl, sy, 0.1], [-hipW - 1.6, hipY - 1]]; const v = seen(P0); shape(h, "skirt", "Skirt", v, "bottom"); if (ln) { add(h, "pleat_1", "Pleat", seen([[-fl * 0.32, sy - 1], [-hipW * 0.3, hipY + 6]], false), { line: ln * 0.6, ink: "ink" }); add(h, "pleat_2", "Pleat", seen([[fl * 0.36, sy - 1], [hipW * 0.34, hipY + 8]], false), { line: ln * 0.6, ink: "ink" }); }
    } else {
      const P0: P[] = [[-wH, wy, 0.1], [wH, wy, 0.1], [hipW + 0.2, hipY - 3], [legE, hipY + l0 * 0.4, 0.5], [hpX + l0 * 0.5, crotch], [inn, crotch + 1], [0, crotch - l0 * 0.12, 0.4], [-inn, crotch + 1], [-hpX - l0 * 0.5, crotch], [-legE, hipY + l0 * 0.4, 0.5], [-hipW - 0.2, hipY - 3]];
      add(h, "seat", "Seat", seen(P0), { fill: "bottom" });
      if (ln) { add(h, "seat_line_r", "Seat line", seen([P0[1], P0[2], [L2(hipW, legE, 0.5), hipY + 1]], false), { line: ln, ink: "ink" }); add(h, "seat_line_l", "Seat line", seen([P0[0], P0[10], [-L2(hipW, legE, 0.5), hipY + 1]], false), { line: ln, ink: "ink" }); add(h, "fly", "Fly", { ...frontOnly([[0, wy + 6], [0.4, crotch - 3], [0, crotch + l0 * 0.35]], false), 180: curve([[0, wy + 8], [0, crotch + l0 * 0.35]], false), 135: curve([[-hipW * 0.4, wy + 8], [-hipW * 0.36, crotch + l0 * 0.35]], false) }, { line: ln * 0.65, ink: "ink" }); }
    }
    if (tuck) { const by = wy + 1.2, bh = 5.2, b = seen([[-wH - 0.5, by - bh / 2, 0], [wH + 0.5, by - bh / 2, 0], [wH + 0.9, by + bh / 2, 0], [-wH - 0.9, by + bh / 2, 0]]); shape(h, "belt", "Belt", b, "shoe"); shape(h, "buckle", "Buckle", frontOnly([[-3.2, by - 2, 0.1], [3.2, by - 2, 0.1], [3.2, by + 2, 0.1], [-3.2, by + 2, 0.1]], true), "trim", null); }
    const t = part("torso", "torso", "chest", { bend: ["hips", "chest"] }), tank = spec.top === "tank", bot = tuck ? wy + 3 : hipY + l0 * 0.36, botW = tuck ? wH - 0.4 : hipW * m.hemW + 1.5, dip = tank ? 15 : spec.top === "shirt" ? 7 : 5.5, shPx = m.sh - w0 * 0.95, bk = (p: P): P => p, sy2 = nY + m.slope;
    // (the shirt covers the round tops of the legs: a small waist must not leave the hips showing beside it)
    const hy = tuck ? L2(hipY - m.torso * 0.24, bot, 0.6) : hipY - up * 0.75, hw = tuck ? L2(waist, botW, 0.6) : Math.max(L2(waist, botW, 0.7), hpX + l0 * 0.86 + 1.4), hr = tuck ? 0.6 : 0.8;
    const bodyP = (neckIn: number, d: number, sw: number, sy: number, armpit: number): P[] => [[-neckIn, nY - 1, 0.1], [-sw, sy, k1(0.9)], [-L2(sw, chest, 0.72), L2(sy, armpit, 0.55)], [-chest, armpit, k1(0.7)], [-waist, hipY - m.torso * 0.24, k1(0.3)], [-hw, hy, hr], [-botW, bot, 0.12], [botW, bot, 0.12], [hw, hy, hr], [waist, hipY - m.torso * 0.24, k1(0.3)], [chest, armpit, k1(0.7)], [L2(sw, chest, 0.72), L2(sy, armpit, 0.55)], [sw, sy, k1(0.9)], [neckIn, nY - 1, 0.1], [neckIn * 0.5, nY - 1 + d * 0.8, 0.9], [-neckIn * 0.5, nY - 1 + d * 0.8, 0.9]];
    const back = (d: number) => (p: P): P => (Math.abs(p[0]) < nb && p[1] > nY - 0.9 && p[1] < nY + 30 ? [p[0], nY - 1 + (p[1] - nY + 1) * (2 / Math.max(2, d)), p[2]] : bk(p)); const arm = nY + m.torso * 0.36;
    if (tank) shape(t, "skin", "Body", seen(bodyP(nb - 1, 2, shPx, sy2, arm)), "skin", seen([...bodyP(nb - 1, 2, shPx, sy2, arm).slice(13, 14), ...bodyP(nb - 1, 2, shPx, sy2, arm).slice(9, 13).reverse()], false)); if (tank && ln) add(t, "skin_line2", "Body line", seen(bodyP(nb - 1, 2, shPx, sy2, arm).slice(0, 5), false), { line: ln, ink: "ink", jm: "arm" });
    const st = Math.max(nb + 3.4, m.sh * 0.52), G: P[] = tank ? [[-nb - 0.4, nY + 0.4, 0.1], [-st, nY + m.slope * 0.55, 0.1], [-st - 0.6, nY + m.torso * 0.16], [-chest - 0.5, arm + 2, 0.5], [-waist - 0.5, hipY - m.torso * 0.24], [-hw, hy, hr], [-botW, bot, 0.12], [botW, bot, 0.12], [hw, hy, hr], [waist + 0.5, hipY - m.torso * 0.24], [chest + 0.5, arm + 2, 0.5], [st + 0.6, nY + m.torso * 0.16], [st, nY + m.slope * 0.55, 0.1], [nb + 0.4, nY + 0.4, 0.1], [nb * 0.62, nY + dip], [-nb * 0.62, nY + dip]] : bodyP(nb, dip, shPx, sy2, arm), v = seen(G, true, back(dip)); shape(t, "top", "Top", v, "top", v, "arm");
    if (ln && !tank && spec.top !== "shirt") add(t, "collar", "Collar", seen([[-nb - 1.6, nY + 1.4], [-nb * 0.52, nY + 2 + dip * 0.95], [nb * 0.52, nY + 2 + dip * 0.95], [nb + 1.6, nY + 1.4]], false, back(dip + 2)), { line: ln * 0.55, ink: "ink" });
    if (ln && !tuck) add(t, "hem", "Hem", seen([[-botW + 0.3, bot - 3.2], [0, bot - 2.8], [botW - 0.3, bot - 3.2]], false), { line: ln * 0.5, ink: "ink" });
    if (spec.top === "shirt") {
      const cl = (x: 1 | -1): P[] => [[x * (nb + 0.6), nY - 3, 0.1], [x * (nb + 3.2), nY + 5, 0.1], [x * nb * 0.55, nY + 12.5, 0.1], [0, nY + dip + 0.5, 0.1]]; const Y = [0.3, 0.48, 0.66, 0.84].map((u) => L2(nY + dip, bot, u));
      if (ln) add(t, "placket", "Button line", frontOnly([[0, nY + dip], [0, bot - 1]], false), { line: ln * 0.55, ink: "ink" });
      Y.forEach((y, i) => add(t, "button_" + i, "Button", frontOnly([[2.6, y - 1.1], [3.7, y], [2.6, y + 1.1], [1.5, y]], true), { fill: "ink" }));
      for (const x of [-1, 1] as const) { const n = x < 0 ? "l" : "r"; shape(t, "collar_" + n, "Collar", { ...frontOnly(x < 0 ? cl(x).reverse() : cl(x), true, L2(chest, nb, 0.75)), 90: null }, "collar"); }
      const bc: P[] = [[-nb - 0.8, nY - 3.4, 0.1], [nb + 0.8, nY - 3.4, 0.1], [nb + 2.2, nY + 3.4, 0.2], [-nb - 2.2, nY + 3.4, 0.2]]; shape(t, "collar_back", "Collar back", { ...Object.fromEntries(SLOTS.map((s) => [s, s < 90 ? null : curve(bc.map((p) => [turnX(s, p[0], p[1]), p[1], p[2]] as P))])) } as DrawV, "collar");
    }
    if (tuck) order.splice(0, 3, "neck", "torso", "hips");
  }
  // ---- who is in front, at each angle (left and right trade places from behind; the far arm behind the body)
  const bareHand = !(sleeved && longS), limbA = (S: string) => (bareHand ? ["arm_" + S, "hand_" + S] : ["hand_" + S, "arm_" + S]), limbL = (S: string) => ["foot_" + S, "leg_" + S], legs = (a: string, b: string) => (spec.bottom === "trousers" || plain ? [...limbL(a), ...limbL(b)] : ["leg_" + a, "foot_" + a, "leg_" + b, "foot_" + b]);
  const ord = (s: Slot): string[] => (s === 0 || s === 180 ? [...legs(s ? "L" : "R", s ? "R" : "L"), ...order, ...limbA(s ? "L" : "R"), ...limbA(s ? "R" : "L")] : [...limbA("L"), ...legs("L", "R"), ...order, ...limbA("R")]);
  return { m, parts: [...parts.values()], order: Object.fromEntries(SLOTS.map((s) => [s, ord(s)])) as Body0["order"], J, chin };
}

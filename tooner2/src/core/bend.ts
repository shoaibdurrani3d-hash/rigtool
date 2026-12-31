// V3 bend model (owner 2026-12-05, TOONER2_FEATURE_PLAN.md section 9 "V3 plan"): a part over a CHAIN of bones (upper arm + forearm,
// thigh + shin...) bends along a centre line: the bones, with a smooth curve at each joint from (joint - above) to (joint + below).
// Every point of the drawing gets (along, across) on the REST centre line; posed = the same curve built from the posed bones, and the
// point goes to curve(along) + across x normal. So: nothing moves at rest; outside the bend zones the part is exactly rigid with its
// bone (no softening, the hand still meets the forearm's end); inside a zone the width is kept - a round elbow, no pinch. keep < 1 lets
// the inside of a sharp bend squash instead of folding over. Pure maths, shared by the mesh warp (core/warp.ts) and outline mode.
import type { Aff } from "./geom";
import type { Skin } from "./skin";

export type BendShape = "elbow" | "round" | "rubber";
// zone = the part of each bone the bend takes (above / below the joint), smooth 0..1 = how round the curve is
export const BEND_PRESETS: Record<BendShape, { zone: number; smooth: number; keep: number; label: string }> = {
  elbow: { zone: 0.2, smooth: 0.4, keep: 1, label: "Elbow" }, round: { zone: 0.45, smooth: 0.8, keep: 1, label: "Round" }, rubber: { zone: 0.9, smooth: 1, keep: 1, label: "Rubber" },
};
// a preset's settings for a skin over these bones (every joint the same zone)
export function bendPreset(shape: BendShape, bones: string[]): { shape: BendShape; zones: Record<string, { a: number; b: number }>; smooth: number; keep: number } {
  const P = BEND_PRESETS[shape]; return { shape, zones: Object.fromEntries(bones.map((b) => [b, { a: P.zone, b: P.zone }])), smooth: P.smooth, keep: P.keep };
}
export interface BendMesh { bend: number; rest: number; across: number }
export const MESH0: BendMesh = { bend: 8, rest: 2, across: 4 };
export interface BendOpts { shape: BendShape | "custom"; zones: Record<string, { a: number; b: number }>; smooth: number; keep: number; mesh: BendMesh }
// a skin's bend settings (zones are fractions of the bone lengths, keyed by the joint's LOWER bone); skins made before V3 (soft only) convert
export function bendOpts(sk: Skin): BendOpts {
  const soft = Math.max(0, Math.min(1, sk.soft ?? 0.5)), z0 = sk.shape && sk.shape !== "custom" ? BEND_PRESETS[sk.shape].zone : 0.1 + 0.4 * soft;
  const zones: Record<string, { a: number; b: number }> = {};
  for (const b of sk.bones) zones[b] = { a: sk.zones?.[b]?.a ?? z0, b: sk.zones?.[b]?.b ?? z0 };
  return { shape: sk.shape ?? "custom", zones, smooth: sk.smooth ?? (sk.shape && sk.shape !== "custom" ? BEND_PRESETS[sk.shape].smooth : 0.4 + 0.5 * soft), keep: sk.keep ?? 1, mesh: { ...MESH0, ...(sk.mesh ?? {}) } };
}
// the bones as one chain (each one's parent is the one before), or null (branches / gaps: the part bends the old way)
export function chainOf(bones: { id: string; parent: string | null }[], ids: string[]): string[] | null {
  const set = new Set(ids); if (set.size < 2) return null;
  const inSet = bones.filter((b) => set.has(b.id)); if (inSet.length !== set.size) return null;
  const top = inSet.filter((b) => !b.parent || !set.has(b.parent)); if (top.length !== 1) return null;
  const out = [top[0].id];
  while (out.length < set.size) { const kids = inSet.filter((b) => b.parent === out[out.length - 1]); if (kids.length !== 1) return null; out.push(kids[0].id); }
  return out;
}

// ---- the packed chain (plain numbers, so it lives in the warp and clones / compares cheaply) ----
// c: per bone D (6, posed * rest^-1), rest head (2), rest tip (2); z: per joint above / below (absolute rest lengths); r: curve handle
// factor (0.3 round .. 1 tight); keep 0..1; fold = the last bone points away from you (-1) or toward you (1), so it can lie behind / in front of the one before it: the limb is drawn as ONE outline round both (core/silhouette.ts)
// clean = the outline is made new round the bend (core/limbClean.ts; the number = how round inside): nothing is pressed onto a fold line here; line = how much of the fold line shows
export interface BendChain { c: number[]; z: number[]; r: number; keep: number; fold?: 1 | -1; clean?: number; line?: number }
export const roundOf = (smooth: number) => 1 - 0.7 * Math.max(0, Math.min(1, smooth));
// fractions -> absolute zone lengths, never more than 95 % of a bone in all (a bone between two joints shares itself)
export function zoneLengths(lens: number[], fr: { a: number; b: number }[]): number[] {
  const z: number[] = []; for (let j = 0; j < lens.length - 1; j++) z.push(Math.max(0, fr[j]?.a ?? 0.3) * lens[j], Math.max(0, fr[j]?.b ?? 0.3) * lens[j + 1]);
  for (let i = 0; i < lens.length; i++) { const before = i > 0 ? z[2 * (i - 1) + 1] : 0, after = i < lens.length - 1 ? z[2 * i] : 0, cap = 0.95 * lens[i];
    if (before + after > cap && before + after > 0) { const k = cap / (before + after); if (i > 0) z[2 * (i - 1) + 1] *= k; if (i < lens.length - 1) z[2 * i] *= k; } }
  return z;
}
type V = [number, number];
const ap = (m: ArrayLike<number>, o: number, x: number, y: number): V => [m[o] * x + m[o + 2] * y + m[o + 4], m[o + 1] * x + m[o + 3] * y + m[o + 5]];
// the posed bone's direction, as long as the bone is ON SCREEN (1 = full length; a bone swung toward the camera is shorter): the joint
// curve's handles shrink with it, so an arm pointing at the camera does not loop / balloon at the elbow (owner 2026-12-07, jump f9)
const dirOf = (m: ArrayLike<number>, o: number, ux: number, uy: number): V => { const x = m[o] * ux + m[o + 2] * uy, y = m[o + 1] * ux + m[o + 3] * uy, l = Math.hypot(x, y) || 1, k = Math.min(1, l); return [(x / l) * k, (y / l) * k]; };
// a piece of the rest centre line: 0 = the ray before the first bone, 1 = a straight stretch of a bone, 2 = a joint curve, 3 = the ray after
// (fold = a joint bent nearly shut: [start angle, turn, how much 0..1] - there the curve is a hairpin, the drawing fans round the joint instead)
interface Piece { k: 0 | 1 | 2 | 3; bone: number; A: V; B: V; P?: V[]; Q?: V[]; fold?: [number, number, number] }
interface Prep { pieces: Piece[]; c: number[]; keep: number; key: string }
const bez = (P: V[], t: number): V => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]]; };
const bez1 = (P: V[], t: number): V => { const u = 1 - t; return [3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]), 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1])]; };
const bez2 = (P: V[], t: number): V => { const u = 1 - t; return [6 * u * (P[2][0] - 2 * P[1][0] + P[0][0]) + 6 * t * (P[3][0] - 2 * P[2][0] + P[1][0]), 6 * u * (P[2][1] - 2 * P[1][1] + P[0][1]) + 6 * t * (P[3][1] - 2 * P[2][1] + P[1][1])]; };
const PREP = new WeakMap<object, Prep>();
export function prepare(ch: BendChain): Prep {
  const hit = PREP.get(ch); if (hit) return hit;
  const c = ch.c, n = Math.floor(c.length / 10), pieces: Piece[] = [], h = (i: number): V => [c[i * 10 + 6], c[i * 10 + 7]], t = (i: number): V => [c[i * 10 + 8], c[i * 10 + 9]];
  const u = (i: number): V => { const a = h(i), b = t(i), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) {
    const ui = u(i), a = i > 0 ? ch.z[2 * (i - 1) + 1] : 0, b = i < n - 1 ? ch.z[2 * i] : 0, H = h(i), T = t(i);
    const s0: V = [H[0] + ui[0] * a, H[1] + ui[1] * a], s1: V = [T[0] - ui[0] * b, T[1] - ui[1] * b];
    if (i === 0) pieces.push({ k: 0, bone: 0, A: H, B: [H[0] - ui[0], H[1] - ui[1]] });
    pieces.push({ k: 1, bone: i, A: s0, B: s1 });
    if (i < n - 1) {      // the joint curve: from s1 (on this bone) to the next bone's zone start, handles along both bones
      const un = u(i + 1), bn = ch.z[2 * i + 1], Hn = h(i + 1), e: V = [Hn[0] + un[0] * bn, Hn[1] + un[1] * bn];
      const P: V[] = [s1, [s1[0] + ui[0] * ch.r * b, s1[1] + ui[1] * ch.r * b], [e[0] - un[0] * ch.r * bn, e[1] - un[1] * ch.r * bn], e];
      // posed: the same ends carried by their own bones, the handles along the posed bones
      const Q0 = ap(c, i * 10, s1[0], s1[1]), Q3 = ap(c, (i + 1) * 10, e[0], e[1]), pu = dirOf(c, i * 10, ui[0], ui[1]), pn = dirOf(c, (i + 1) * 10, un[0], un[1]);
      const Q: V[] = [Q0, [Q0[0] + pu[0] * ch.r * b, Q0[1] + pu[1] * ch.r * b], [Q3[0] - pn[0] * ch.r * bn, Q3[1] - pn[1] * ch.r * bn], Q3];
      const a0 = Math.atan2(pu[1], pu[0]), dA = Math.atan2(pu[0] * pn[1] - pu[1] * pn[0], pu[0] * pn[0] + pu[1] * pn[1]), wf = Math.max(0, Math.min(1, (Math.abs(dA) - 1.9) / 0.7)), w = wf * wf * (3 - 2 * wf);
      pieces.push({ k: 2, bone: i, A: s1, B: e, P, Q, ...(w > 0 ? { fold: [a0, dA, w] as [number, number, number] } : {}) });
    } else pieces.push({ k: 3, bone: i, A: T, B: [T[0] + ui[0], T[1] + ui[1]] });
  }
  const restKey = [ch.z.map((q) => q.toFixed(3)).join(","), ch.r.toFixed(3), ...Array.from({ length: n }, (_, i) => [h(i), t(i)].flat().map((q) => q.toFixed(3)).join(","))].join("|");
  const out: Prep = { pieces, c, keep: ch.keep, key: restKey }; PREP.set(ch, out); return out;
}
// where a rest point sits on the rest centre line: piece, curve parameter, signed distance across
interface Proj { i: number; t: number; n: number }
const PROJ = new Map<string, Map<string, Proj>>();
function project(pr: Prep, x: number, y: number): Proj {
  let m = PROJ.get(pr.key); if (!m) { if (PROJ.size > 64) PROJ.clear(); PROJ.set(pr.key, (m = new Map())); }
  const k = x.toFixed(3) + "," + y.toFixed(3), hit = m.get(k); if (hit) return hit;
  let best: Proj = { i: 0, t: 0, n: 0 }, bd = Infinity;
  pr.pieces.forEach((p, i) => {
    if (p.k !== 2) {
      const vx = p.B[0] - p.A[0], vy = p.B[1] - p.A[1], L2 = vx * vx + vy * vy || 1e-9; let u = ((x - p.A[0]) * vx + (y - p.A[1]) * vy) / L2;
      u = p.k === 1 ? Math.max(0, Math.min(1, u)) : Math.max(0, u);
      const cx = p.A[0] + vx * u, cy = p.A[1] + vy * u, d = Math.hypot(x - cx, y - cy);
      // a ray only takes the points past its end of the chain (a tie with the bone's own stretch goes to the stretch)
      if (d < bd - 1e-9 && (p.k === 1 || u > 1e-6)) { bd = d; const l = Math.sqrt(L2), tx = vx / l, ty = vy / l; best = { i, t: u, n: (tx * (y - cy) - ty * (x - cx)) * (p.k === 0 ? -1 : 1) }; }
      return;
    }
    const P = p.P!; let tb = 0, db = Infinity;
    for (let s = 0; s <= 16; s++) { const q = bez(P, s / 16), d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < db) { db = d; tb = s / 16; } }
    for (let it = 0; it < 4; it++) {      // Newton on (B(t) - p) . B'(t) = 0
      const q = bez(P, tb), d1 = bez1(P, tb), d2 = bez2(P, tb), f = (q[0] - x) * d1[0] + (q[1] - y) * d1[1], fp = d1[0] * d1[0] + d1[1] * d1[1] + (q[0] - x) * d2[0] + (q[1] - y) * d2[1];
      if (Math.abs(fp) < 1e-12) break; tb = Math.max(0, Math.min(1, tb - f / fp));
    }
    const q = bez(P, tb), d = Math.hypot(q[0] - x, q[1] - y);
    if (d < bd - 1e-9) { bd = d; const d1 = bez1(P, tb), l = Math.hypot(d1[0], d1[1]) || 1; best = { i, t: tb, n: (d1[0] * (y - q[1]) - d1[1] * (x - q[0])) / l }; }
  });
  if (m.size > 20000) m.clear();
  m.set(k, best); return best;
}
// The inside of a bend (owner 2026-12-30: holes and torn lines in bent elbows): the two halves of a limb never go through each other. The
// line that halves the angle of the joint is the crease: what the upper half would push past it lies on it, and the same for the lower
// half, so both inner outlines meet in one line. Far from the joint (the wrist, the ankle) the halves may lie over each other.
interface Crease { J: V; m: V; q: V; w: number; wu: number; la: number; lb: number }      // J = the joint (posed), m = into the angle, q = toward the upper half's side, w = how much (by the angle), wu = the same for the upper half: less when the lower bone points at or away from you (a forearm raised toward you lies over the arm, it does not press into it), la / lb = the bones' lengths at rest
const CREASE = new WeakMap<Prep, Map<number, Crease | null>>();
function creaseOf(pr: Prep, i: number): Crease | null {      // i = the upper bone
  let M = CREASE.get(pr); if (!M) CREASE.set(pr, (M = new Map())); const hit = M.get(i); if (hit !== undefined) return hit;
  const c = pr.c, n = Math.floor(c.length / 10); let out: Crease | null = null;
  if (i >= 0 && i < n - 1) {
    const h: V = [c[i * 10 + 6], c[i * 10 + 7]], t: V = [c[i * 10 + 8], c[i * 10 + 9]], h2: V = [c[i * 10 + 16], c[i * 10 + 17]], t2: V = [c[i * 10 + 18], c[i * 10 + 19]], la = Math.hypot(t[0] - h[0], t[1] - h[1]) || 1, lb = Math.hypot(t2[0] - h2[0], t2[1] - h2[1]) || 1, ua: V = [(t[0] - h[0]) / la, (t[1] - h[1]) / la], ub: V = [(t2[0] - h2[0]) / lb, (t2[1] - h2[1]) / lb];
    const nd = (o: number, u: V): V | null => { const x = c[o] * u[0] + c[o + 2] * u[1], y = c[o + 1] * u[0] + c[o + 3] * u[1], l = Math.hypot(x, y); return l > 1e-6 ? [x / l, y / l] : null; }, long = Math.hypot(c[i * 10 + 10] * ub[0] + c[i * 10 + 12] * ub[1], c[i * 10 + 11] * ub[0] + c[i * 10 + 13] * ub[1]), pu = nd(i * 10, ua), pn = nd((i + 1) * 10, ub);
    if (pu && pn && long > 0.15) { const dA = Math.abs(Math.atan2(pu[0] * pn[1] - pu[1] * pn[0], pu[0] * pn[0] + pu[1] * pn[1])), k = Math.max(0, Math.min(1, (dA - 0.9) / 0.5)), mx = pn[0] - pu[0], my = pn[1] - pu[1], l = Math.hypot(mx, my);
      if (k > 0 && l > 1e-6) { const m: V = [mx / l, my / l]; let q: V = [-m[1], m[0]]; if (q[0] * pu[0] + q[1] * pu[1] > 0) q = [-q[0], -q[1]]; out = { J: ap(c, i * 10, t[0], t[1]), m, q, w: k * k * (3 - 2 * k), wu: k * k * (3 - 2 * k) * Math.max(0, Math.min(1, (long - 0.4) / 0.4)), la, lb }; } }
  }
  M.set(i, out); return out;
}
function crease(pr: Prep, i: number, upper: boolean, p: [number, number]): [number, number] {
  const k = creaseOf(pr, i); if (!k) return p;
  const dx = p[0] - k.J[0], dy = p[1] - k.J[1]; if (dx * k.m[0] + dy * k.m[1] <= 0) return p; const d = dx * k.q[0] + dy * k.q[1]; if (upper ? d >= 0 : d <= 0) return p;
  const far = (dx * k.m[0] + dy * k.m[1]) / (upper ? k.la : k.lb), f = Math.max(0, Math.min(1, (0.8 - far) / 0.3)), w = (upper ? k.wu : k.w) * f * f * (3 - 2 * f);
  return [p[0] - k.q[0] * d * w, p[1] - k.q[1] * d * w];
}
// a rest point (character space) -> the upper half alone, its last bone gone and the end closed with a round knee / elbow (what hides the
// lower half when that is folded up behind it)
export function upperPoint(ch: BendChain, x: number, y: number): [number, number] {
  const c = ch.c, o = Math.floor(c.length / 10) * 10 - 20, hx = c[o + 16], hy = c[o + 17], L = Math.hypot(c[o + 18] - hx, c[o + 19] - hy) || 1, ux = (c[o + 18] - hx) / L, uy = (c[o + 19] - hy) / L, al = (x - hx) * ux + (y - hy) * uy; if (al < -ch.z[ch.z.length - 2]) return bendPoint(ch, x, y);
  const n = -uy * (x - hx) + ux * (y - hy), v = Math.max(0, Math.min(1, al / (0.6 * L))) * (Math.PI / 2), a = al <= 0 ? al : 0.13 * L * Math.sin(v), k = al <= 0 ? n : n * Math.cos(v);
  return ap(c, o, hx + ux * a - uy * k, hy + uy * a + ux * k);
}
/** how far a rest point is past the last joint (> 0 = on the last bone) */
export function pastJoint(ch: BendChain, x: number, y: number): number { const c = ch.c, o = Math.floor(c.length / 10) * 10 - 10, vx = c[o + 8] - c[o + 6], vy = c[o + 9] - c[o + 7]; return ((x - c[o + 6]) * vx + (y - c[o + 7]) * vy) / (vx * vx + vy * vy || 1); }
// a rest point (character space) -> where the bent part puts it (character space, posed)
export function bendPoint(ch: BendChain, x: number, y: number): [number, number] {
  const pr = prepare(ch), j = project(pr, x, y), p = pr.pieces[j.i];
  if (p.k !== 2) { let q = ap(pr.c, p.bone * 10, x, y); if (p.k === 0) { const o = p.bone * 10, c = pr.c, hx = c[o + 6], hy = c[o + 7], L = Math.hypot(c[o + 8] - hx, c[o + 9] - hy) || 1, ux = (c[o + 8] - hx) / L, uy = (c[o + 9] - hy) / L, X = c[o] * ux + c[o + 2] * uy, Y = c[o + 1] * ux + c[o + 3] * uy, l = Math.hypot(X, Y); if (l > 1.02) { const al = (x - hx) * ux + (y - hy) * uy, k = al * (1 / l - 1); q = [q[0] + X * k, q[1] + Y * k]; } }      // (a stretched arm: what lies over the shoulder is not stretched with it)
    if (ch.clean) return q; q = crease(pr, p.bone, true, q); return crease(pr, p.bone - 1, false, q); }      // outside the zones: rigid with its bone
  const Q = p.Q!, q = bez(Q, j.t), d1 = bez1(Q, j.t), l = Math.hypot(d1[0], d1[1]) || 1; let nx = -d1[1] / l, ny = d1[0] / l, n = j.n;
  if (pr.keep < 1) {      // the inside of a sharp bend: squash instead of folding over (keep = how much of the width is kept)
    const d2 = bez2(Q, j.t), kap = (d1[0] * d2[1] - d1[1] * d2[0]) / (l * l * l);
    // (soft: from half the limit on it closes in bit by bit, so a line there gets thinner instead of breaking into pieces)
    if (kap * n > 0) { const h = 0.46 / Math.abs(kap), m = Math.abs(n); if (m > h) n = Math.sign(n) * (h + h * (1 - Math.exp(-(m - h) / h)) * (1 - pr.keep) + (m - h) * pr.keep); }
  }
  if (p.fold && p.fold[1] * j.n <= 0) {      // bent nearly shut: the outer side goes round the joint in an arc (a round elbow, not a flat cut)
    const [a0, dA, w] = p.fold, e = j.t * j.t * (3 - 2 * j.t), a = a0 + dA * e, x1 = nx * (1 - w) - Math.sin(a) * w, y1 = ny * (1 - w) + Math.cos(a) * w, k = Math.hypot(x1, y1); if (k > 1e-6) { nx = x1 / k; ny = y1 / k; }
  }
  const o: [number, number] = [q[0] + nx * n, q[1] + ny * n], C = ch.clean ? null : creaseOf(pr, p.bone); if (!C) return o;
  return crease(pr, p.bone, (q[0] - C.J[0]) * C.q[0] + (q[1] - C.J[1]) * C.q[1] > 0, o);
}
/** is a joint bent so far that its inside is a crease (the outline is drawn then, not a stretched picture: a clean line) */
export const creased = (ch: BendChain): boolean => { if (ch.fold) return true; const pr = prepare(ch), n = Math.floor(ch.c.length / 10); for (let i = 0; i < n - 1; i++) if ((creaseOf(pr, i)?.w ?? 0) > 0.3) return true; return false; };
export type { Aff };

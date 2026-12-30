// ✋ The hands of the sheet, drawn like an animator draws them (owner 2026-12-29: "your hand shapes are full of crap"): a palm, then every
// finger as its OWN shape over it, so a fist is four folded fingers with the thumb across, not a bump on one outline. Three views: the back
// of the hand, the palm and the side. Nothing of the older hand systems is used here. Wrist at (0, 0), fingers down (+y), thumb to -x.
import type { XY } from "./edit";
import type { HandKind, Meas } from "./styles";
import type { P } from "./draw";

export type HandView = "back" | "palm" | "side";
type Role = "i" | "m" | "r" | "p";
/** u = straight (angle, length, bend), f = folded, seen from the palm, b = folded, seen from the back (a knuckle), c = a path of its own */
type Fin = ["u", number, number, number?] | ["f", number?] | ["b", number?] | ["c", XY[], number?];
interface HandDef { n: string; g: HandView; f: Record<Role, Fin>; t: keyof typeof THUMB | XY[]; z?: "t0" }      // z = the thumb lies under the fingers
const THUMB = {
  out: [[-7, 15], [-20, 29], [-31, 41]], wide: [[-7, 17], [-24, 25], [-39, 29]], near: [[-8, 14], [-19, 30], [-23, 46]], tuck: [[-8, 13], [-17, 25], [-16, 38]],
  across: [[-9, 12], [-19, 27], [-9, 39], [5, 40]], fold: [[-9, 14], [-17, 28], [-6, 38], [6, 36]], up: [[-6, 19], [-24, 18], [-44, 11]], ring: [[-7, 15], [-25, 28], [-31, 47]],
} satisfies Record<string, XY[]>;
const U = (a: number, l = 1, b = 0): Fin => ["u", a, l, b], F: Fin = ["f"], B: Fin = ["b"], all = (i: Fin, m: Fin, r: Fin, p: Fin) => ({ i, m, r, p }), C = (p: XY[], k = 1): Fin => ["c", p, k];
// (side view: the palm looks to -x, the back of the hand to +x; the fingers lie behind each other, the forefinger in front)
const S_REL = all(C([[4, 40], [2, 58], [-6, 74]]), C([[7, 41], [7, 62], [-1, 80]]), C([[9, 40], [11, 60], [5, 76]]), C([[10, 38], [14, 54], [11, 67]], 0.9)),
  S_BALL = all(C([[11, 17], [15.5, 31], [6, 41], [-8, 40], [-13, 30], [-5, 24]], 1.36), C([[14, 17], [18.5, 31], [9, 43], [-4, 43]], 1.3), C([[14, 17], [18.5, 31], [9, 43], [-4, 43]], 1.3), C([[14, 17], [18.5, 31], [9, 43], [-4, 43]], 1.3)), S_FIST = (i: Fin) => all(i, C([[11, 33], [8, 50], [-7, 51], [-11, 40]], 1.2), C([[11, 33], [8, 50], [-7, 51], [-11, 40]], 1.2), C([[11, 33], [8, 50], [-7, 51], [-11, 40]], 1.2));
/** the sheet. The first 14 keep their places (saved characters and keys count them) */
export const HANDS: HandDef[] = [
  { n: "Relaxed", g: "back", f: all(U(-2, 0.86, -16), U(2, 0.9, -12), U(6, 0.88, -10), U(11, 0.86, -8)), t: "near" },
  { n: "Open", g: "back", f: all(U(-13), U(-2), U(9), U(22)), t: "out" },
  { n: "Spread", g: "back", f: all(U(-27), U(-7), U(13), U(34)), t: "wide" },
  { n: "Half closed", g: "back", f: all(U(-4, 0.6, -20), U(1, 0.62, -14), U(6, 0.6, -10), U(12, 0.6, -6)), t: "near" },
  { n: "Fist", g: "back", f: all(B, B, B, B), t: "tuck" },
  { n: "Point", g: "back", f: all(U(-3), B, B, B), t: "tuck" },
  { n: "Two", g: "palm", f: all(U(-13), U(9), F, F), t: "across" },
  { n: "Three", g: "palm", f: all(U(-15), U(-1), U(14), F), t: "across" },
  { n: "Thumb up", g: "palm", f: all(F, F, F, F), t: "up", z: "t0" },
  { n: "Horns", g: "palm", f: all(U(-9), F, F, U(14)), t: "across" },
  { n: "Pinch", g: "side", f: all(C([[6, 39], [2, 57], [-13, 66], [-24, 61]]), C([[8, 41], [9, 62], [0, 78]]), C([[10, 40], [13, 59], [7, 74]]), C([[10, 38], [15, 53], [13, 65]], 0.9)), t: [[-2, 13], [-15, 32], [-25, 52]] },
  { n: "Grab", g: "back", f: all(U(-22, 0.8, 26), U(-7, 0.82, 12), U(9, 0.8, -10), U(24, 0.8, -26)), t: [[-7, 16], [-25, 23], [-33, 36]] },
  { n: "Flat", g: "back", f: all(U(-3), U(-0.5), U(2), U(5)), t: "near" },
  { n: "Elegant", g: "back", f: all(U(-18, 1, 10), U(1, 0.94, -10), U(5, 0.92, -14), U(20, 1.05, 14)), t: "near" },
  { n: "Palm", g: "palm", f: all(U(-13), U(-2), U(9), U(22)), t: "out" },
  { n: "Palm spread", g: "palm", f: all(U(-27), U(-7), U(13), U(34)), t: "wide" },
  { n: "Stop", g: "palm", f: all(U(-3), U(-0.5), U(2), U(5)), t: "near" },
  { n: "Fist, palm side", g: "palm", f: all(F, F, F, F), t: "across" },
  { n: "One", g: "palm", f: all(U(-4), F, F, F), t: "across" },
  { n: "Four", g: "palm", f: all(U(-14), U(-3), U(8), U(20)), t: "fold" },
  { n: "OK", g: "palm", f: all(C([[-13, 45], [-22, 62], [-33, 58], [-35, 47]]), U(-1), U(12), U(26)), t: "ring" },
  { n: "Phone", g: "palm", f: all(F, F, F, U(30)), t: "wide", z: "t0" },
  { n: "Side", g: "side", f: S_REL, t: [[1, 11], [-6, 28], [-6, 46]] },
  { n: "Side, flat", g: "side", f: all(C([[4, 40], [3, 62], [2, 80]]), C([[6, 41], [6, 66], [5, 86]]), C([[8, 40], [9, 62], [9, 80]]), C([[10, 38], [12, 54], [13, 68]], 0.9)), t: [[1, 11], [-7, 28], [-8, 46]] },
  { n: "Side fist", g: "side", f: S_BALL, t: [[-1, 5], [-13, 15], [-10, 29], [3, 32]] },
  { n: "Side point", g: "side", f: S_FIST(C([[4, 37], [3, 60], [1, 80]])), t: [[1, 11], [-9, 24], [-9, 42]] },
  { n: "Hold", g: "side", f: all(C([[7, 36], [2, 55], [-15, 58], [-26, 48]]), C([[9, 37], [5, 60], [-13, 64], [-27, 55]]), C([[10, 37], [7, 62], [-11, 68], [-25, 61]]), C([[11, 36], [9, 60], [-6, 68], [-19, 64]], 0.9)), t: [[0, 11], [-15, 19], [-27, 31]] },
  { n: "Write", g: "side", f: all(C([[5, 38], [-3, 56], [-19, 66]]), C([[8, 38], [4, 56], [-10, 60], [-16, 52]]), C([[10, 37], [7, 54], [-6, 58], [-11, 48]]), C([[11, 36], [9, 51], [-1, 56], [-7, 48]], 0.9)), t: [[0, 12], [-12, 32], [-19, 54]] },
];
/** which three fingers a three-finger hand has: the ring finger goes, but a hand that shows "three" or "four" keeps all of its own up */
const three = (q: HandDef): Role[] => (q.f.r[0] === "u" && q.f.p[0] !== "u" ? ["i", "m", "r"] : ["i", "m", "p"]);
interface Kind { r: number[]; x: number[]; y: number[]; l: number[]; tip: number; sq?: boolean; th: number }
const KIND: Record<HandKind, Kind> = {
  natural: { r: [5.5, 5.8, 5.5, 4.8], x: [-13, -3.8, 5.6, 14], y: [48, 52, 50.5, 45], l: [36, 41, 37, 29], tip: 0.84, th: 6.6 },
  round: { r: [7.5, 7.9, 7.1], x: [-11, 2, 14], y: [48, 51, 45.5], l: [32, 36, 29], tip: 1.02, th: 8 },
  point: { r: [6.6, 6.8, 6.2], x: [-11, 1.6, 13], y: [48, 51, 46], l: [37, 42, 33], tip: 0.34, th: 7 },
  block: { r: [5.6, 5.8, 5.6, 5.1], x: [-13, -3.8, 5.6, 14.4], y: [48, 51, 50, 46], l: [33, 37, 34, 28], tip: 0.94, sq: true, th: 6.8 },
  mitt: { r: [8, 8.4, 7.5], x: [-10.5, 2, 13.5], y: [46, 48.5, 44], l: [20, 23, 19], tip: 1.02, th: 8.2 },
};
const L2 = (a: number, b: number, t: number) => a + (b - a) * t;
export interface HandPiece { key: string; n: string; p: P[]; line: P[]; line2?: P[] }      // p = the filled shape (closed), line = the part of it that shows a line
/** a finger along a path: its outline, open at its root */
function finger(path: XY[], r: number, tip: number, sq: boolean, closed: boolean, thumb = false): { p: P[]; line: P[] } {      // thumb: its outer edge starts where it leaves the palm
  const seg = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1])), len = seg.reduce((a, b) => a + b, 0), n = path.length;
  const at = (u: number): { q: XY; d: XY } => {      // a smooth curve through the path (Catmull-Rom by length)
    let s = Math.max(0, Math.min(1, u)) * len, i = 0; while (i < n - 2 && s > seg[i]) s -= seg[i++]; const t = seg[i] ? s / seg[i] : 0, a = path[i], b = path[i + 1], z = path[i - 1] ?? [2 * a[0] - b[0], 2 * a[1] - b[1]], c = path[i + 2] ?? [2 * b[0] - a[0], 2 * b[1] - a[1]], t2 = t * t, t3 = t2 * t;
    const f = (k: 0 | 1) => 0.5 * (2 * a[k] + (b[k] - z[k]) * t + (2 * z[k] - 5 * a[k] + 4 * b[k] - c[k]) * t2 + (3 * a[k] - z[k] - 3 * b[k] + c[k]) * t3), g = (k: 0 | 1) => 0.5 * (b[k] - z[k] + 2 * (2 * z[k] - 5 * a[k] + 4 * b[k] - c[k]) * t + 3 * (3 * a[k] - z[k] - 3 * b[k] + c[k]) * t2), d: XY = [g(0), g(1)], l = Math.hypot(...d) || 1; return { q: [f(0), f(1)], d: [d[0] / l, d[1] / l] }; };
  const rt = r * Math.max(0.5, tip), end = Math.max(0.5, 1 - (rt * 0.9) / len), U = thumb ? [0, 0.13, 0.42, 0.7, end] : n > 2 && len > 26 ? [0, 0.3, 0.6, end] : [0, 0.45, end], w = (u: number) => r * L2(1, Math.max(0.5, tip), Math.max(0, u - 0.35) / 0.65), L: P[] = [], R: P[] = [];
  for (const u of U) { const { q, d } = at(u), h = w(u); L.push([q[0] + d[1] * h, q[1] - d[0] * h, 0.95]); R.push([q[0] - d[1] * h, q[1] + d[0] * h, 0.95]); }
  const e = at(1), cs = (g: number, h: number, k: number): P => [e.q[0] + e.d[0] * (g - rt * 0.9) + e.d[1] * h, e.q[1] + e.d[1] * (g - rt * 0.9) - e.d[0] * h, k], cap: P[] = sq ? [[e.q[0] + e.d[1] * rt * 0.94, e.q[1] - e.d[0] * rt * 0.94, 0.25], [e.q[0] - e.d[1] * rt * 0.94, e.q[1] + e.d[0] * rt * 0.94, 0.25]] : tip < 0.6 ? [cs(rt * 0.9 + 1.5, 0, 0.5)] : [cs(rt * 0.72, rt * 0.7, 1.02), cs(rt, 0, 1.02), cs(rt * 0.72, -rt * 0.7, 1.02)];
  const s = at(0), bk = (g: number, h: number): P => [s.q[0] - s.d[0] * g + s.d[1] * h, s.q[1] - s.d[1] * g - s.d[0] * h, 1.02], back: P[] = closed ? [bk(r * 0.72, -r * 0.7), bk(r, 0), bk(r * 0.72, r * 0.7)] : [], line = [...L, ...cap, ...R.reverse()]; if (closed) return { p: [...line, ...back], line: [...line, ...back, line[0]] };
  return { p: line, line: thumb ? line.slice(0, -1) : line };
}
/** all the shapes of one hand, back to front, and its creases */
/** ow: the builder's own sliders (how thick the fingers are, how far they stand apart, fingertips on every kind) */
export function handShapes(i: number, m: Pick<Meas, "finger" | "tip">, kind: HandKind, ow?: { w: number; spread: number }): { g: HandView; palm: HandPiece; over: HandPiece[]; folds: XY[][] } {
  const q = HANDS[Math.max(0, Math.min(HANDS.length - 1, i))], ball = /^Fist|^Thumb up/.test(q.n), sf = q.n === "Side fist", K0 = ow ? { ...KIND[kind], r: KIND[kind].r.map((r) => r * ow.w), th: KIND[kind].th * ow.w } : KIND[kind], K = ball ? { ...K0, x: K0.x.map((x) => x * 1.2 + 0.4), r: K0.r.map((r) => r * 1.2), th: K0.th * 1.16 } : sf ? { ...K0, th: K0.th * 1.12 } : K0, few = K.r.length === 3, roles: Role[] = few ? three(q) : ["i", "m", "r", "p"], tip = kind === "natural" || ow ? L2(K.tip, 0.42, Math.max(0, m.tip - 0.15)) : K.tip, side = q.g === "side", fist = roles.filter((r) => q.f[r][0] === "b" || q.f[r][0] === "f").length >= roles.length - 2 && !side, sh = ball ? 0.74 : fist ? 0.93 : 1;      // (ball: a closed fist is one compact mass, wider than the open hand and much shorter)
  const root = Math.min(...K.y) * sh - 4;      // (all the fingers start level: no loose line ends between the knuckles)
  const NM: Record<Role, string> = { i: "Forefinger", m: "Middle finger", r: "Ring finger", p: "Little finger" };
  const fin = (r: Role, k: number): HandPiece | null => { const d = q.f[r], w = K.r[k], x = K.x[k], y = K.y[k] * sh, mk = (path: XY[], rr: number, closed = false, t = tip): HandPiece => ({ key: "f" + r, n: NM[r], ...finger(path, rr, t, !!K.sq && !closed, closed) });
    if (d[0] === "u") { const len = K.l[k] * d[2] * m.finger, a = ((d[1] + (ow ? ow.spread * (k - (roles.length - 1) / 2) * 7 : 0)) * Math.PI) / 180, b = ((d[3] ?? 0) * Math.PI) / 180, up = y - root, s: XY = [x - Math.sin(a) * up, y - Math.cos(a) * up], p1: XY = [x + Math.sin(a + b * 0.25) * len * 0.45, y + Math.cos(a + b * 0.25) * len * 0.45], p2: XY = [p1[0] + Math.sin(a + b) * len * 0.55, p1[1] + Math.cos(a + b) * len * 0.55]; return mk([s, p1, p2], w); }
    if (d[0] === "b") return mk([[x, root], [x + (x < 0 ? -0.4 : 0.6), y + (ball ? 7 : 8) + (few ? 1 : 0)]], w * (ball ? 1 : 1.1), false, K.sq ? 0.94 : 0.98);
    if (d[0] === "f") return mk(ball ? [[x, y + 3.5], [x * 0.97, y - 17]] : [[x * 0.98, y + 3], [x * 0.9 - 0.5, y - 20]], w * (ball ? 0.98 : 1.08), true, 0.96);
    const kk = d[2] ?? 1, s = kind === "mitt" ? 0.72 : kind === "point" || kind === "round" ? 0.96 : 1, p0 = d[1][0]; return mk(d[1].map((z) => [p0[0] + (z[0] - p0[0]) * s, p0[1] + (z[1] - p0[1]) * s * L2(1, m.finger, 0.7)] as XY), w * kk * (few ? 1 : 1.06)); };
  const F0 = roles.map((r, k) => fin(r, k)).filter((z): z is HandPiece => !!z), tp = (ball && q.t === "tuck" ? [[-7, 3], [-23, 14], [-26, 31]] : ball && q.t === "across" ? [[-7, 2], [-24, 15], [-15, 29], [7, 28]] : ball ? [[-9, 13], [-27, 11], [-46, 5]] : typeof q.t === "string" ? THUMB[q.t] : q.t) as XY[], T: HandPiece = { key: "thumb", n: "Thumb", ...finger(tp.map((z, j) => (j ? [L2(tp[0][0], z[0], kind === "mitt" && !fist ? 0.86 : 1), L2(tp[0][1], z[1], kind === "mitt" && !fist ? 0.86 : 1) * (fist && !ball && j ? 0.97 : 1)] : z) as XY), K.th, kind === "point" ? 0.5 : K.tip * 0.98, !!K.sq, false, true) };
  const kx = K.x[0] - K.r[0] * 0.86, ky = K.y[0] * sh, ex = K.x[K.x.length - 1] + K.r[K.r.length - 1] * 0.86, ey = K.y[K.y.length - 1] * sh, top = Math.max(...K.y) * sh - 5;
  const curled = side && /point/.test(q.n), nl = side ? (curled || /^Side/.test(q.n) ? 4 : 6) : 5;      // (the knuckle side shows no line of its own: the fingers grow out of it)
  const pp: P[] = sf ? [[-11.4, -17, 0], [-11, -3], [-14, 8], [-15, 22], [-10, 34], [4, 37], [14, 32], [18.5, 22], [16, 6], [11.4, -17, 0]] : side ? [[-11.4, -17, 0], [-10.6, 0], [-9.5, 14], [-8.5, 27], curled ? [-6, 44] : [-5, 35], curled ? [4, 47] : [5, 38], curled ? [13, 41] : [14.5, 35], [16.5, 24], [13.6, 6], [11.4, -17, 0]] : ball ? [[-11.4, -17, 0], [-12, -4], [-15, 3], [kx - 0.6, 19], [kx, ky - 3], [L2(kx, ex, 0.3), top + 0.6], [L2(kx, ex, 0.68), top - 0.2], [ex, ey - 2], [ex + 0.8, 17], [15.5, 3], [11.4, -17, 0]] : [[-11.4, -17, 0], [-11.6, -2], [-15.4, 13], [kx, 28 * sh], [kx, ky - 4], [L2(kx, ex, 0.3), top + 0.6], [L2(kx, ex, 0.68), top - 0.2], [ex, ey - 3], [ex - 0.8, 22 * sh], [13, 3], [11.4, -17, 0]];
  if (!side && F0.length > 2 && F0[F0.length - 1].key === "fp") F0.splice(0, 0, F0.pop()!);      // (the little finger under its neighbour)
  const over = side ? [...F0.reverse(), T] : q.z === "t0" ? [T, ...F0] : [...F0, T], folds: XY[][] = [];
  if (q.g === "palm" && !fist && kind !== "mitt") { folds.push([[-3, 7], [2, 19], [-3, 33]]); if (q.t !== "fold") folds.push([[-11, 42], [1, 36.5], [12, 34]]); }
  if (q.g === "back" && !fist && kind === "natural" && q.n !== "Half closed") for (const k of [1, 2]) folds.push([[K.x[k] - 1.8, K.y[k] - 7], [K.x[k] + 0.2, K.y[k] - 8], [K.x[k] + 2, K.y[k] - 6.8]]);
  return { g: q.g, palm: { key: "hand", n: "Palm", p: pp, line: pp.slice(0, nl), line2: pp.slice(side ? 6 : 7) }, over, folds };
}

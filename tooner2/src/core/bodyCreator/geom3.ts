// Character Creator (C1): small 3D helpers for the hidden stand-in. Y points down (ground at 0, the head at -H), Z points to the viewer
// in the front view; a view turns the stand-in about the vertical axis (0 front, 90 side facing screen-right, 180 back).
export type V3 = [number, number, number];
export interface Pt { x: number; y: number; d: number }      // screen x / y and depth (bigger = nearer the viewer)
const R = Math.PI / 180;
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const nrm = (v: V3): V3 => { const m = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / m, v[1] / m, v[2] / m]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function prj(p: V3, th: number): Pt {
  const c = Math.cos(th * R), s = Math.sin(th * R);
  return { x: p[0] * c + p[2] * s, y: p[1], d: -p[0] * s + p[2] * c };
}
export const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
/** smooth path through points (Catmull-Rom as cubic beziers); the number of commands only depends on the number of points */
export function smooth(P: [number, number][], closed = true): string {
  const n = P.length, g = (i: number) => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + (closed ? "Z" : "");
}
export function hull(pts: [number, number][]): [number, number][] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// ---- ring stacks: a body part made of horizontal cross-sections (half width, front depth, back depth), superellipse n
export interface Level { y: number; hw: number; df: number; db: number; x0: number; z0: number }
export interface Stack { n: number; lv: Level[] }
export function lvAt(S: Stack, y: number): Level {
  const L = S.lv; if (y <= L[0].y) return L[0];
  for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1];
    if (y <= b.y) { const t = (y - a.y) / (b.y - a.y || 1); return { y, hw: mix(a.hw, b.hw, t), df: mix(a.df, b.df, t), db: mix(a.db, b.db, t), x0: mix(a.x0, b.x0, t), z0: mix(a.z0, b.z0, t) }; }
  }
  return L[L.length - 1];
}
export function ringPt(l: Level, t: number, n: number): V3 {
  const c = Math.cos(t), s = Math.sin(t), e = 2 / n;
  return [l.x0 + l.hw * Math.sign(c) * Math.pow(Math.abs(c), e), l.y, l.z0 + (s > 0 ? l.df : l.db) * Math.sign(s) * Math.pow(Math.abs(s), e)];
}
/** left / right outline of a stack in a view: one point per level on each side, so every view has the same number of points */
export function silhouettePts(S: Stack, th: number): [number, number][] {
  const L: [number, number][] = [], Rr: [number, number][] = [];
  for (const l of S.lv) {
    let a = 1e9, b = -1e9;
    for (let i = 0; i < 72; i++) { const p = prj(ringPt(l, (i / 72) * 2 * Math.PI, S.n), th); a = Math.min(a, p.x); b = Math.max(b, p.x); }
    L.push([a, l.y]); Rr.push([b, l.y]);
  }
  return Rr.concat(L.reverse());
}
/** a point on the stack surface at height y and angle ph (0 = front, 90 = the character's left side), with how much it faces the viewer */
export function surf(S: Stack, y: number, ph: number, th: number): Pt & { fac: number; P: V3 } {
  const l = lvAt(S, y), s = Math.sin(ph * R), c = Math.cos(ph * R), d = c > 0 ? l.df : l.db, P: V3 = [l.x0 + l.hw * s, y, l.z0 + d * c];
  const nv = nrm([s / (l.hw || 1), 0, c / (d || 1)]), p = prj(P, th);
  return { ...p, fac: -nv[0] * Math.sin(th * R) + nv[2] * Math.cos(th * R), P };
}

// An effect that comes out of a drawn place (core/fxArea.ts): where its particles are born on a painted stroke or a drawn outline, inside it or
// along its edges, and how big and how many they are so that the place itself seems to burn, smoke or spark. Nothing is cut off: they
// leave the place the way they always fly (owner 2027-01-01: "the area I choose has to produce vfx in that area naturally and do not
// bound the effect inside the shape").
import { affApply, affInv, type Aff } from "./geom";
import { inLoops, type Zone } from "./particles";

export interface Piece { z: Zone; a: Aff; b: Aff; w: number; open: boolean }      // one drawing: a, b = where it is at the start and at the end of the frame; open = a brush stroke, w wide
const scale = (m: Aff) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, lenOf = (p: Piece) => p.z.cum[p.z.cum.length - 1] || 0;
const loopArea = (L: number[][]) => L.reduce((a, p) => { let q = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) q += p[j] * p[i + 1] - p[i] * p[j + 1]; return a + Math.abs(q) / 2; }, 0);
/** how much place it is, how long its edge, how thick it is on average (world units) */
export function measure(P: Piece[]): { area: number; edge: number; thick: number } {
  let area = 0, edge = 0, t = 0; for (const p of P) { const k = scale(p.b), L = lenOf(p) * k, w = p.w * k, a = p.open ? L * w + (Math.PI * w * w) / 4 : loopArea(p.z.loops) * k * k, e = p.open ? 2 * L + Math.PI * w : L; area += a; edge += e; t += a * (p.open ? w : (2 * a) / Math.max(1, e)); }
  return { area, edge, thick: area > 0 ? t / area : 0 };
}
/** the share of each drawing: by its surface, or by the length of its edge */
export const shares = (P: Piece[], edge: boolean) => P.map((p) => { const m = measure([p]); return edge ? m.edge : m.area; });
// is a point (its own space) inside this drawing, at least "deep" away from its edge
function within(p: Piece, x: number, y: number, deep: number): boolean {
  if (!p.open) return inLoops(p.z.loops, x, y); const E = p.z.edge, r = p.w / 2 - deep; if (r <= 0) return false;
  for (let i = 0; i < E.length; i += 4) { const dx = E[i + 2] - E[i], dy = E[i + 3] - E[i + 1], l = dx * dx + dy * dy, u = l > 0 ? Math.max(0, Math.min(1, ((x - E[i]) * dx + (y - E[i + 1]) * dy) / l)) : 0, ex = x - E[i] - dx * u, ey = y - E[i + 1] - dy * u; if (ex * ex + ey * ey < r * r) return true; }
  return false;
}
// a place on the edge of one drawing (its own space) and which way is out there; r = 0..1 along the edge
function rim(p: Piece, r: number): [number, number, number, number] {
  const E = p.z.edge, C = p.z.cum, L = lenOf(p), at = (d: number): [number, number, number, number] => { let lo = 0, hi = C.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C[m] <= d) lo = m; else hi = m - 1; } const o = lo * 4, l = C[lo + 1] - C[lo] || 1, u = (d - C[lo]) / l; return [E[o] + (E[o + 2] - E[o]) * u, E[o + 1] + (E[o + 3] - E[o + 1]) * u, (E[o + 2] - E[o]) / l, (E[o + 3] - E[o + 1]) / l]; };
  if (!p.open) { const [x, y, tx, ty] = at(L * r); let nx = ty, ny = -tx; const e = Math.max(0.5, L * 0.002); if (inLoops(p.z.loops, x + nx * e, y + ny * e)) { nx = -nx; ny = -ny; } return [x, y, nx, ny]; }
  const h = p.w / 2, cap = Math.PI * h; let d = r * (2 * L + 2 * cap); if (d < L) { const [x, y, tx, ty] = at(d); return [x + ty * h, y - tx * h, ty, -tx]; } d -= L; if (d < L) { const [x, y, tx, ty] = at(d); return [x - ty * h, y + tx * h, -ty, tx]; }
  d -= L; const end = d < cap, [x, y, tx, ty] = at(end ? L * 0.9999 : 0), a = Math.atan2(end ? ty : -ty, end ? tx : -tx) + ((d - (end ? 0 : cap)) / cap - 0.5) * Math.PI, c = Math.cos(a), s = Math.sin(a); return [x + c * h, y + s * h, c, s];
}
const G1 = 0.6180339887, G2 = 0.7548776662, G3 = 0.5698402910;      // steps that never come back to the same place
/** where a particle is born: x, y in the drawing's own space, which way is out (0, 0 = inside). W = shares(), R = its random numbers by channel,
 *  i = its number: one after the other they spread evenly over the place, so there are no holes in it */
export function bornIn(P: Piece[], W: number[], edge: boolean, i0: number, R: (c: number) => number): { p: Piece; x: number; y: number; nx: number; ny: number } {
  const sum = W.reduce((a, b) => a + b, 0), even = (n: number, g: number, j: number) => { const v = n * g + (R(Math.round(g * 1000)) - 0.5) * j; return v - Math.floor(v); }; let last: { p: Piece; x: number; y: number; nx: number; ny: number } | null = null;
  for (let k = 0; k < 14; k++) {
    let q = even(i0 + k * 0.37, G1, 0.09) * sum, i = 0; while (i < P.length - 1 && q > W[i]) q -= W[i++]; const p = P[i], B = p.z.box, u1 = Math.max(0, Math.min(1, q / (W[i] || 1))), one = P.length === 1 && !p.open;
    if (edge) {      // on the outer edge of everything together: not where two strokes run into each other
      const [x, y, nx, ny] = rim(p, u1); last = { p, x, y, nx, ny }; const wx = affApply(p.b, x, y), e = 0.02;
      if (one || !P.some((o) => { if (o === p && !o.open) return false; const l = o === p ? [x, y] : affApply(affInv(o.b), wx[0], wx[1]); return within(o, l[0], l[1], o.w * e + 0.3); })) return last; continue;
    }
    if (p.open) {      // evenly over the stroke, its round ends too
      const L = lenOf(p), h = p.w / 2, d = -h + (L + 2 * h) * u1, v = (R(103 + k * 5) * 2 - 1) * h, C = p.z.cum, E = p.z.edge, dd = Math.max(0, Math.min(L * 0.9999, d)); let lo = 0, hi = C.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C[m] <= dd) lo = m; else hi = m - 1; }
      const o = lo * 4, l = C[lo + 1] - C[lo] || 1, tx = (E[o + 2] - E[o]) / l, ty = (E[o + 3] - E[o + 1]) / l, u = dd - C[lo], over = d - dd; last = { p, x: E[o] + tx * (u + over) - ty * v, y: E[o + 1] + ty * (u + over) + tx * v, nx: 0, ny: 0 }; if (over * over + v * v <= h * h || Math.abs(over) < 1e-3) return last; continue;
    }
    const x = B.x0 + (B.x1 - B.x0) * even(i0 + k * 0.51, G2, 0.12), y = B.y0 + (B.y1 - B.y0) * even(i0 + k * 0.73, G3, 0.12); if (!p.z.loops.length || inLoops(p.z.loops, x, y)) return { p, x, y, nx: 0, ny: 0 }; last ??= { p, x: (B.x0 + B.x1) / 2, y: (B.y0 + B.y1) / 2, nx: 0, ny: 0 };
  }
  return last!;
}
/** how big and how many, so that it looks as thick there as in its own place. ref = the size of the effect's flames or puffs (0 = only fine
 *  particles), cloud = smoke and fog: a thin line of fire still makes real puffs, they grow as they rise. box = the layer's own birth place, both in world units */
export function fitTo(P: Piece[], edge: boolean, ref: number, box: [w: number, h: number], alive: number, most: number, cloud = false): { k: number; n: number } {
  const m = measure(P), r = ref || 40, line = P.every((p) => p.open), k0 = ref ? Math.max(Math.min(1, 14 / ref), 0.16, Math.min(1.25, ((!edge ? 1.6 : line ? 1.15 : 0.55) * m.thick + 20) / ref)) : 1, k = cloud && k0 < 1 ? Math.max(0.62, Math.sqrt(k0)) : k0, r1 = r * k, cover = (a: number, e: number, q: number) => (a + (e * q) / 2 + q * q) / (q * q);
  const n = cover(edge ? 0 : m.area * (line ? 1 : 0.7), m.edge * (edge ? 1.7 : 1), r1) / cover(box[0] * box[1], 2 * (box[0] + box[1]), r); return { k, n: Math.max(0.02, Math.min(n, Math.max(1, most / Math.max(1, alive)))) };
}
/** whole splashes (a burst, a crown, a column of water): as many next to each other as the place is long or wide, never one lonely one on a long line */
export function fitWhole(P: Piece[], edge: boolean, size: number): { k: number; n: number } {
  const m = measure(P), line = P.every((p) => p.open), t = Math.max(1, m.thick), k = Math.max(0.35, Math.min(1, ((edge && !line ? 0.6 : 1.6) * t + 90) / Math.max(1, size))), d = Math.max(8, size * k), n = edge ? m.edge / (line ? 2 : 1) / (d * 0.8) : line ? m.area / t / (d * 0.8) : m.area / (d * d); return { k, n: Math.max(1, Math.min(14, Math.round(n))) };
}

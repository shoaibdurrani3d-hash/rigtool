// Shatter (owner round 6 phase 5): at a frame the object breaks into pieces that fly apart and fall. Pieces are cells cut out of the object's
// box in its own space - styles: shards (small near the impact, big far away), voronoi chunks, bricks, splinters (long strips), dust (many
// tiny bits) - a "mix" splits some cells again in a second style; size variation, power (speed away from the impact point), gravity, spin,
// floor bounce, life (frames until a piece fades) and fade length. Deterministic per seed: scrubbing / export agree. The renderer draws each
// piece as the whole object clipped to its cell (a mask), moved by the piece's transform, so a piece's bitmap is made once.
import type { Aff } from "./geom";

export type ShatterStyle = "shards" | "voronoi" | "bricks" | "splinters" | "chunks" | "dust";
export const SHATTER_STYLES: [ShatterStyle, string][] = [["shards", "Glass shards"], ["voronoi", "Voronoi pieces"], ["chunks", "Big chunks"], ["bricks", "Bricks"], ["splinters", "Splinters"], ["dust", "Dust"]];
type P = [number, number];
export type Box = { x0: number; y0: number; x1: number; y1: number };
const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && isFinite(+v) ? +v : d);
function rng(seed: number) { let s = (Math.floor(seed) * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// clip a convex polygon by the half plane of points nearer to a than to b
function clipHalf(poly: P[], a: P, b: P): P[] {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = b[0] - a[0], ny = b[1] - a[1], f = (p: P) => (p[0] - mx) * nx + (p[1] - my) * ny, out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const voronoi = (region: P[], sites: P[]): P[][] => sites.map((s, i) => sites.reduce((poly, o, j) => (j === i || poly.length < 3 ? poly : clipHalf(poly, s, o)), region)).filter((c) => c.length >= 3 && Math.abs(area(c)) > 1);
export const area = (c: P[]) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export const centroid = (c: P[]): P => { let x = 0, y = 0; for (const p of c) { x += p[0]; y += p[1]; } return [x / c.length, y / c.length]; };
const boxPoly = (b: Box): P[] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
const polyBox = (c: P[]): Box => ({ x0: Math.min(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), x1: Math.max(...c.map((p) => p[0])), y1: Math.max(...c.map((p) => p[1])) });
function cellsIn(region: P[], style: ShatterStyle, n: number, imp: P, r: () => number, sv: number): P[][] {
  const b = polyBox(region), w = b.x1 - b.x0 || 1, h = b.y1 - b.y0 || 1;
  const rnd = (): P => [b.x0 + r() * w, b.y0 + r() * h];
  if (style === "bricks") {      // rows of bricks, every other row offset by half a brick
    const rows = Math.max(1, Math.round(Math.sqrt((n * h) / w / 2))), cols = Math.max(1, Math.round(n / rows)), bw = w / cols, bh = h / rows, out: P[][] = [];
    for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
      const x0 = b.x0 + (i + (j % 2) * 0.5) * bw, x1 = x0 + bw * (1 + (r() - 0.5) * sv * 0.4), y0 = b.y0 + j * bh, y1 = y0 + bh;
      const c: P[] = [[Math.max(b.x0, x0), y0], [Math.min(b.x1, x1), y0], [Math.min(b.x1, x1), y1], [Math.max(b.x0, x0), y1]];      // bricks are only cut from the whole box (the mix uses voronoi)
      if (c[1][0] - c[0][0] >= 1) out.push(c);
    }
    return out;
  }
  if (style === "splinters") {      // long thin strips along the longer side, ragged
    const vert = h >= w, k = Math.max(2, n), out: P[][] = [];
    let u = 0; const L = vert ? w : h;
    for (let i = 0; i < k && u < L - 0.5; i++) {
      const sw = (L / k) * (1 + (r() - 0.5) * sv * 1.4), u1 = Math.min(L, u + Math.max(1, sw)), j0 = (r() - 0.5) * L * 0.08, j1 = (r() - 0.5) * L * 0.08;
      out.push(vert ? [[b.x0 + u, b.y0], [b.x0 + u1, b.y0], [b.x0 + u1 + j1, b.y1], [b.x0 + u + j0, b.y1]] : [[b.x0, b.y0 + u], [b.x1, b.y0 + u + j0], [b.x1, b.y0 + u1 + j1], [b.x0, b.y0 + u1]]);
      u = u1;
    }
    return out;
  }
  const sites: P[] = [], N = style === "dust" ? n * 3 : style === "chunks" ? Math.max(3, Math.round(n / 2)) : n;
  for (let i = 0; i < N; i++) {
    if (style === "shards") { const a = r() * Math.PI * 2, d = Math.pow(r(), 1.6 - sv * 0.5) * Math.hypot(w, h) * 0.7; sites.push([imp[0] + Math.cos(a) * d, imp[1] + Math.sin(a) * d]); }      // dense near the impact
    else { const p = rnd(); sites.push(sv > 0 ? p : [b.x0 + ((i % Math.ceil(Math.sqrt(N))) + 0.5) * (w / Math.ceil(Math.sqrt(N))), b.y0 + (Math.floor(i / Math.ceil(Math.sqrt(N))) + 0.5) * (h / Math.ceil(N / Math.ceil(Math.sqrt(N))))]); }
  }
  return voronoi(region, sites);
}
// the cells for a box: main style, then a share of them split again in the mix style
export function shatterCells(b: Box, p: Record<string, unknown>): P[][] {
  const r = rng(num(p.seed, 7) + 13), n = Math.max(2, Math.min(80, Math.round(num(p.pieces, 18)))), sv = Math.max(0, Math.min(1, num(p.sizeVar, 0.6)));
  const imp: P = [b.x0 + num(p.u, 0.5) * (b.x1 - b.x0), b.y0 + num(p.v, 0.5) * (b.y1 - b.y0)];
  let cells = cellsIn(boxPoly(b), (String(p.style ?? "shards") as ShatterStyle), n, imp, r, sv);
  const mix = Math.max(0, Math.min(1, num(p.mix))), ms = String(p.mixStyle ?? "dust") as ShatterStyle;
  if (mix > 0) cells = cells.flatMap((c) => (r() < mix ? (() => { const sub = cellsIn(c, ms === "bricks" || ms === "splinters" ? "voronoi" : ms, ms === "dust" ? 4 : 3, centroid(c), r, sv); return sub.length ? sub : [c]; })() : [c]));
  return cells.slice(0, 240);
}
export interface Piece { cell: P[]; c: P; T: Aff; op: number }
// the pieces at frame f (t = seconds since the break), in the target's own space; floor = world y of a floor (0 = none), W = target world aff
const simCache = new Map<string, { cells: P[][]; pos: Float32Array[] }>();
export function shatterPieces(b: Box, p: Record<string, unknown>, f: number, fps: number, W: Aff): Piece[] | null {
  const at = num(p.at, 24); if (f < at) return null;
  const key = JSON.stringify([b, p, fps, W.map((v) => Math.round(v * 100) / 100)]);
  let sim = simCache.get(key);
  const steps = Math.max(0, Math.round(f - at));
  if (!sim) {
    if (simCache.size > 40) simCache.clear();
    sim = { cells: shatterCells(b, p), pos: [] }; simCache.set(key, sim);
  }
  // simulate in world units: velocity away from the impact (+ an upward kick), gravity, spin, floor bounce; stored per frame [x, y, rot] per piece
  const cells = sim.cells, r = rng(num(p.seed, 7) + 99), imp: P = [b.x0 + num(p.u, 0.5) * (b.x1 - b.x0), b.y0 + num(p.v, 0.5) * (b.y1 - b.y0)];
  const sc = Math.sqrt(Math.abs(W[0] * W[3] - W[1] * W[2])) || 1, size = Math.max(b.x1 - b.x0, b.y1 - b.y0) * sc, power = num(p.power, 600), g = num(p.gravity, 1) * 980, spin = num(p.spin, 180), floor = num(p.floor), bounce = num(p.bounce, 0.35);
  const init = cells.map((c) => {
    const cc = centroid(c), wc: P = [W[0] * cc[0] + W[2] * cc[1] + W[4], W[1] * cc[0] + W[3] * cc[1] + W[5]], wi: P = [W[0] * imp[0] + W[2] * imp[1] + W[4], W[1] * imp[0] + W[3] * imp[1] + W[5]];
    let dx = wc[0] - wi[0], dy = wc[1] - wi[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const sp = power * (0.45 + 0.55 * r()) / (1 + (d / Math.max(1, size)) * 1.5);
    return { x: wc[0], y: wc[1], vx: dx * sp + (r() - 0.5) * power * 0.15, vy: dy * sp - power * 0.25 * r(), a: 0, va: (r() * 2 - 1) * spin, life: num(p.life, 48) * (0.6 + 0.4 * r()) };
  });
  while (sim.pos.length <= steps) {
    const k = sim.pos.length, arr = new Float32Array(cells.length * 3);
    if (k === 0) init.forEach((q, i) => { arr[i * 3] = q.x; arr[i * 3 + 1] = q.y; arr[i * 3 + 2] = 0; });
    else {
      const prev = sim.pos[k - 1], dt = 1 / fps;
      init.forEach((q, i) => {
        // velocity from the stored state (re-derived each frame so the cache stays a plain array)
        let x = prev[i * 3], y = prev[i * 3 + 1], a = prev[i * 3 + 2];
        const vx = k === 1 ? q.vx : (x - (k >= 2 ? sim!.pos[k - 2][i * 3] : q.x)) / dt, vy0 = k === 1 ? q.vy : (y - (k >= 2 ? sim!.pos[k - 2][i * 3 + 1] : q.y)) / dt;
        let vy = vy0 + g * dt; x += vx * dt * 0.995; y += vy * dt; a += q.va * dt * (k > 1 && floor && y >= floor - 1 ? 0.3 : 1);
        if (floor && y > floor) { y = floor - (y - floor) * bounce; vy = -vy * bounce; if (Math.abs(vy) < 40) y = floor; }
        arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = a;
      });
    }
    sim.pos.push(arr);
  }
  const now = sim.pos[steps], fade = Math.max(1, num(p.fade, 24)), det = W[0] * W[3] - W[1] * W[2] || 1;
  return cells.map((cell, i) => {
    const c = centroid(cell), wx = now[i * 3], wy = now[i * 3 + 1], ang = (now[i * 3 + 2] * Math.PI) / 180;
    const w0x = init[i].x, w0y = init[i].y, ddx = wx - w0x, ddy = wy - w0y;
    const lx = (W[3] * ddx - W[2] * ddy) / det, ly = (-W[1] * ddx + W[0] * ddy) / det;      // the world move in target units
    const co = Math.cos(ang), si = Math.sin(ang);
    const T: Aff = [co, si, -si, co, c[0] + lx - (co * c[0] - si * c[1]), c[1] + ly - (si * c[0] + co * c[1])];      // turn about the cell centre, then move
    const op = steps <= init[i].life ? 1 : Math.max(0, 1 - (steps - init[i].life) / fade);
    return { cell, c, T, op };
  });
}

// V6 FFD (free-form deformation, plan rev 2): a lattice round an object, a group or a character. The art STICKS to its lattice points:
// it passes exactly through every point, and between points it bends smoothly (bicubic Catmull-Rom), so moving the points of a head moves
// the head there and leaves the rest - the Cartoon Animator look (not a Bezier cage, where every point pulls a little on everything).
// Each FFD on a target is a LAYER (a modifier of type "ffd" whose affect list is the target) holding cage keys with a curve to the next
// key; a library clip applied to it is just its keys. Layers ADD their point moves, each times its intensity (0..200 %, keyable).
// Point moves are in box units (a fraction of the target's width / height), so a clip fits any object. Pure functions of the frame.

export type FfdCurve = "linear" | "smooth" | "accel" | "decel" | "ease" | "pause" | "anticipate" | "overshoot" | "bounce" | "elastic" | "hold" | "step";
export const FFD_CURVES: [FfdCurve, string][] = [["linear", "Linear"], ["smooth", "Smooth"], ["accel", "Accelerate"], ["decel", "Decelerate"], ["ease", "Ease in-out"], ["pause", "Pause & move"],
  ["anticipate", "Anticipate"], ["overshoot", "Overshoot"], ["bounce", "Bounce"], ["elastic", "Elastic"], ["hold", "Hold"], ["step", "Step"]];
export interface FfdKey { f: number; pts: number[]; c?: FfdCurve }      // pts = dx, dy per lattice point (row by row, top row first), box units
export type FfdMode = "smooth" | "straight" | "persp";      // smooth = bicubic through the points; straight = flat cells; persp = 2 x 2 projective
// soft (0..1): 0 = the art passes exactly through every point (Catmull-Rom); 1 = extra smooth (a cubic B-spline: curves without kinks,
// the art floats a little inside the points; the corners stay exact); detail 1..3 = how fine the GPU mesh is (Normal / Fine / Ultra);
// arc = in-betweens on arcs (a part that turns keeps its size; default) or straight lines from key to key (p.arc = false)
export interface FfdLayer { nx: number; ny: number; mode: FfdMode; keys: FfdKey[]; intensity: number; soft: number; detail: number; arc: boolean }
export const FFD_MIN = 2, FFD_MAX = 64;

const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
const clampN = (v: number) => Math.max(FFD_MIN, Math.min(FFD_MAX, Math.round(v)));
// keys saved as a string are parsed once (the same objects every frame: the arc in-betweens keep their solved lattice on them); read-only
const parsed = new Map<string, FfdKey[]>();
export function parseKeys(v: unknown): FfdKey[] {
  const str = typeof v === "string" ? v : null, hit = str !== null ? parsed.get(str) : undefined; if (hit) return hit;
  let a: unknown = v;
  if (!Array.isArray(a)) { try { a = JSON.parse(String(v || "[]")); } catch { a = []; } }
  const out = Array.isArray(a) ? (a as FfdKey[]).filter((k) => k && typeof k.f === "number" && Array.isArray(k.pts)).sort((x, y) => x.f - y.f) : [];
  if (str !== null) { if (parsed.size > 64) parsed.clear(); parsed.set(str, out); }
  return out;
}
export function layerOf(p: Record<string, unknown>): FfdLayer {
  const mode: FfdMode = p.mode === "persp" ? "persp" : p.mode === "straight" ? "straight" : "smooth";
  const nx = mode === "persp" ? 2 : clampN(num(p.nx, 5)), ny = mode === "persp" ? 2 : clampN(num(p.ny, 5));
  return { nx, ny, mode, keys: fitKeys(parseKeys(p.keys), nx, ny, mode), intensity: num(p.intensity, 1), soft: Math.max(0, Math.min(1, num(p.soft, 0))), detail: Math.max(1, Math.min(3, Math.round(num(p.detail, 1)))),
    arc: p.arc !== false && p.arc !== 0 && p.arc !== "0" && p.arc !== "false" };
}
// keys made on another grid (a square one: an older layer, a mode change) are resampled to this one instead of being ignored (cached)
const fitMemo = new WeakMap<FfdKey[], { n: string; out: FfdKey[] }>();
function fitKeys(keys: FfdKey[], nx: number, ny: number, mode: FfdMode): FfdKey[] {
  const n = nx * ny * 2; if (keys.every((k) => k.pts.length === n)) return keys;
  const tag = nx + "x" + ny + mode, hit = fitMemo.get(keys); if (hit && hit.n === tag) return hit.out;
  const out = keys.map((k) => { if (k.pts.length === n) return k; const q = Math.round(Math.sqrt(k.pts.length / 2)); return q >= 2 && q * q * 2 === k.pts.length ? { ...k, pts: resample(k.pts, q, q, mode === "persp" && q !== 2 ? "smooth" : mode, nx, ny) } : k; });
  fitMemo.set(keys, { n: tag, out }); return out;
}
// the lattice's rest points in -1..1 (Y down), row by row from the top
export function cageRest(nx: number, ny: number): [number, number][] {
  const out: [number, number][] = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([-1 + (2 * i) / (nx - 1), -1 + (2 * j) / (ny - 1)]); return out;
}

// ---------------- curves (from one key to the next: 0 -> 1 over u; Anticipate dips below 0, Overshoot / Elastic go past 1) ----------------
export function curveAt(c: FfdCurve | undefined, u: number): number {
  if (u <= 0) return 0; if (u >= 1) return 1;
  switch (c ?? "smooth") {
    case "linear": return u;
    case "accel": return u * u;
    case "decel": return 1 - (1 - u) * (1 - u);
    case "ease": return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
    case "pause": { const w = Math.max(0, (u - 0.45) / 0.55); return w * w * (3 - 2 * w); }      // waits, then moves
    case "anticipate": { const s = 1.70158; return u * u * ((s + 1) * u - s); }
    case "overshoot": { const s = 1.70158, t = u - 1; return 1 + (s + 1) * t * t * t + s * t * t; }
    case "hold": return 0;
    case "step": return u < 0.5 ? 0 : 1;
    case "bounce": {      // a drop and 3 bounces
      const r = 0.5; let total = 1; for (let k = 1; k <= 3; k++) total += 2 * r ** k;
      let t = u * total; if (t <= 1) return t * t; t -= 1;
      for (let k = 1; k <= 3; k++) { const dk = 2 * r ** k; if (t <= dk) return 1 - (2 * r ** k * t - t * t); t -= dk; }
      return 1;
    }
    case "elastic": return 1 - (1 - u) * Math.pow(2, -6 * u) * Math.cos(2 * Math.PI * 3 * u);
    default: return 0.5 - 0.5 * Math.cos(Math.PI * u);      // smooth
  }
}
// a layer's point moves at frame f; with arc (the lattice's size + the box's width / height) the in-betweens go on arcs (see below)
export type ArcOpt = { nx: number; ny: number; aspect?: number };
export function keysAt(keys: FfdKey[], n: number, f: number, arc?: ArcOpt): number[] {
  const fit = (k: FfdKey) => (k.pts.length === n ? k.pts : new Array(n).fill(0));
  if (!keys.length) return new Array(n).fill(0);
  if (f <= keys[0].f) return fit(keys[0]); const L = keys[keys.length - 1]; if (f >= L.f) return fit(L);
  let i = 0; while (i < keys.length - 2 && keys[i + 1].f <= f) i++;
  const a = keys[i], b = keys[i + 1], t = curveAt(a.c, (f - a.f) / Math.max(1e-9, b.f - a.f)), A = fit(a), B = fit(b);
  if (arc && arc.nx * arc.ny * 2 === n && t !== 0 && t !== 1) return arcPts(arcSeg(a, b, A, B, arc.nx, arc.ny, arc.aspect || 1), t);
  return A.map((v, k) => v + (B[k] - v) * t);
}
export function layerPts(L: FfdLayer, f: number, intensity = L.intensity, aspect = 1): number[] {
  const base = keysAt(L.keys, L.nx * L.ny * 2, f, L.arc ? { nx: L.nx, ny: L.ny, aspect } : undefined);
  return intensity === 1 ? base : base.map((v) => v * intensity);
}

// ---------------- arc in-betweens ----------------
// Straight in-betweens move every point on a straight line from key to key, so a part that TURNS between two keys shrinks mid-way (a
// 40 deg head turn loses 6 % of its size at the middle, 60 deg loses 13 %). Arc in-betweens move the lattice's EDGES instead: every edge
// (across, down and both diagonals of each cell) turns by its own angle from one key to the next while its length goes from the first
// key's to the second's, and the points are fitted to those edges (least squares, the same matrix for the whole stretch between two keys,
// solved once). A part that turns as one piece turns on an arc and keeps its size; a part that only moves / scales moves as straight
// would; points that stay put between the two keys stay exactly put; the rest is placed by the stillest points. Turns are measured in the
// real shape (aspect = box width / height), not in box units. Curves that go past a key (Overshoot, Elastic) carry the turn past it too.
type ArcSeg = { b: FfdKey; nx: number; ny: number; r: number; N: number; bw: number; ord: Int32Array; pin: Uint8Array; PA: Float64Array; PB: Float64Array;
  E: Int32Array; ew: Float64Array; ed: Float64Array; wk: Float64Array; U: Float64Array };
const arcMemo = new WeakMap<FfdKey, ArcSeg>();
function arcSeg(a: FfdKey, b: FfdKey, A: number[], B: number[], nx: number, ny: number, r: number): ArcSeg {
  const hit = arcMemo.get(a); if (hit && hit.b === b && hit.nx === nx && hit.ny === ny && hit.r === r) return hit;
  const N = nx * ny, byRow = nx <= ny, bw = (byRow ? nx : ny) + 1, W = bw + 1, ord = new Int32Array(N), pin = new Uint8Array(N);
  const PA = new Float64Array(N * 2), PB = new Float64Array(N * 2), wk = new Float64Array(N), E: number[] = [], ew: number[] = [], ed: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, u = i / (nx - 1), v = j / (ny - 1);
    ord[k] = byRow ? k : i * ny + j;      // the solver's order: along the short side (a narrow band)
    PA[k * 2] = (u + A[k * 2]) * r; PA[k * 2 + 1] = v + A[k * 2 + 1]; PB[k * 2] = (u + B[k * 2]) * r; PB[k * 2 + 1] = v + B[k * 2 + 1];
    const dx = PB[k * 2] - PA[k * 2], dy = PB[k * 2 + 1] - PA[k * 2 + 1], d = Math.hypot(dx, dy);
    pin[k] = d < 1e-7 ? 1 : 0; wk[k] = 1e-4 / (1 + (d / 0.01) ** 2);      // still points place the lattice; moving ones follow their edges
  }
  // how far each cell is from a pure turn + scale between the two keys (0 = rigid / similar); edges of cells that stay in shape weigh
  // most, so a part that turns as one piece keeps its shape and the cells that bend or shear (a neck between a head and a body) take the slack
  const cw = new Float64Array(Math.max(1, (nx - 1) * (ny - 1)));
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const ks = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]; let ax = 0, ay = 0, bx = 0, by = 0;
    for (const k of ks) { ax += PA[k * 2] / 4; ay += PA[k * 2 + 1] / 4; bx += PB[k * 2] / 4; by += PB[k * 2 + 1] / 4; }
    let aa = 0, bb = 0, d = 0, c = 0;
    for (const k of ks) { const x = PA[k * 2] - ax, y = PA[k * 2 + 1] - ay, u = PB[k * 2] - bx, v = PB[k * 2 + 1] - by; aa += x * x + y * y; bb += u * u + v * v; d += x * u + y * v; c += x * v - y * u; }
    const res = Math.sqrt(Math.max(0, 1 - (d * d + c * c) / Math.max(1e-30, aa * bb))); cw[j * (nx - 1) + i] = 1 / (1 + (res / 0.02) ** 2);
  }
  const cell = (i: number, j: number) => (i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1 ? cw[j * (nx - 1) + i] : 0);
  const edge = (p: number, q: number, w: number) => {
    const ax = PA[q * 2] - PA[p * 2], ay = PA[q * 2 + 1] - PA[p * 2 + 1], bx = PB[q * 2] - PB[p * 2], by = PB[q * 2 + 1] - PB[p * 2 + 1], La = Math.hypot(ax, ay), Lb = Math.hypot(bx, by);
    E.push(p, q); ew.push(w);
    ed.push(ax, ay, bx, by, La < 1e-9 || Lb < 1e-9 ? -1 : La, Lb, Math.atan2(ay, ax), Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i;
    if (i < nx - 1) edge(k, k + 1, 0.05 + Math.max(cell(i, j - 1), cell(i, j))); if (j < ny - 1) edge(k, k + nx, 0.05 + Math.max(cell(i - 1, j), cell(i, j)));
    if (i < nx - 1 && j < ny - 1) { const w = 0.5 * (0.05 + cell(i, j)); edge(k, k + nx + 1, w); edge(k + 1, k + nx, w); } }
  // the matrix (graph Laplacian of the edges + the small pull of each point to its straight path; pinned points fixed), banded, Cholesky
  const U = new Float64Array(N * W);
  for (let e = 0; e < ew.length; e++) { const p = E[e * 2], q = E[e * 2 + 1], w = ew[e], sp = ord[p], sq = ord[q];
    if (!pin[p]) U[sp * W] += w; if (!pin[q]) U[sq * W] += w;
    if (!pin[p] && !pin[q]) U[Math.min(sp, sq) * W + Math.abs(sp - sq)] -= w; }
  for (let k = 0; k < N; k++) U[ord[k] * W] = pin[k] ? 1 : U[ord[k] * W] + wk[k];
  for (let k = 0; k < N; k++) {
    let s = U[k * W]; for (let p = Math.max(0, k - bw); p < k; p++) { const x = U[p * W + k - p]; s -= x * x; }
    const d = Math.sqrt(Math.max(s, 1e-300)); U[k * W] = d;
    for (let q = 1; q <= bw && k + q < N; q++) { let t = U[k * W + q]; for (let p = Math.max(0, k + q - bw); p < k; p++) t -= U[p * W + k - p] * U[p * W + k + q - p]; U[k * W + q] = t / d; }
  }
  const sg: ArcSeg = { b, nx, ny, r, N, bw, ord, pin, PA, PB, E: Int32Array.from(E), ew: Float64Array.from(ew), ed: Float64Array.from(ed), wk, U };
  arcMemo.set(a, sg); return sg;
}
function arcPts(g: ArcSeg, t: number): number[] {
  const { N, bw, ord, pin, PA, PB, E, ew, ed, wk, U, nx, ny, r } = g, W = bw + 1, rx = new Float64Array(N), ry = new Float64Array(N);
  for (let e = 0; e < ew.length; e++) {
    const p = E[e * 2], q = E[e * 2 + 1], w = ew[e], o = e * 8; let dx: number, dy: number;
    if (ed[o + 4] < 0) { dx = ed[o] + (ed[o + 2] - ed[o]) * t; dy = ed[o + 1] + (ed[o + 3] - ed[o + 1]) * t; }
    else { const L = Math.max(0, ed[o + 4] + (ed[o + 5] - ed[o + 4]) * t), th = ed[o + 6] + ed[o + 7] * t; dx = L * Math.cos(th); dy = L * Math.sin(th); }
    const sp = ord[p], sq = ord[q];
    if (!pin[p]) { rx[sp] -= w * dx; ry[sp] -= w * dy; if (pin[q]) { rx[sp] += w * PA[q * 2]; ry[sp] += w * PA[q * 2 + 1]; } }
    if (!pin[q]) { rx[sq] += w * dx; ry[sq] += w * dy; if (pin[p]) { rx[sq] += w * PA[p * 2]; ry[sq] += w * PA[p * 2 + 1]; } }
  }
  for (let k = 0; k < N; k++) { const s = ord[k];
    if (pin[k]) { rx[s] = PA[k * 2]; ry[s] = PA[k * 2 + 1]; }
    else { rx[s] += wk[k] * (PA[k * 2] + (PB[k * 2] - PA[k * 2]) * t); ry[s] += wk[k] * (PA[k * 2 + 1] + (PB[k * 2 + 1] - PA[k * 2 + 1]) * t); } }
  for (const y of [rx, ry]) {
    for (let k = 0; k < N; k++) { let s = y[k]; for (let p = Math.max(0, k - bw); p < k; p++) s -= U[p * W + k - p] * y[p]; y[k] = s / U[k * W]; }
    for (let k = N - 1; k >= 0; k--) { let s = y[k]; for (let q = 1; q <= bw && k + q < N; q++) s -= U[k * W + q] * y[k + q]; y[k] = s / U[k * W]; }
  }
  const out = new Array<number>(N * 2);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, s = ord[k]; out[k * 2] = rx[s] / r - i / (nx - 1); out[k * 2 + 1] = ry[s] - j / (ny - 1); }
  return out;
}

// ---------------- the lattice maths ----------------
// Catmull-Rom weights on a uniform grid of n nodes at t in 0..1 (whole range): node indices + weights; the ends are extrapolated straight
// (ghost = 2 * end - next), so the curve passes through every node and a 2-node grid is plain linear. soft blends in the cubic B-spline
// weights (C2-smooth; with the same ghosts it still meets the end nodes exactly)
function crw(n: number, t: number, soft = 0): { i: number[]; w: number[] } {
  t = Math.max(0, Math.min(1, t)) * (n - 1); const c = Math.min(n - 2, Math.floor(t)), s = t - c, s2 = s * s, s3 = s2 * s;
  const W = [0.5 * (-s + 2 * s2 - s3), 0.5 * (2 - 5 * s2 + 3 * s3), 0.5 * (s + 4 * s2 - 3 * s3), 0.5 * (-s2 + s3)], i: number[] = [], w: number[] = [];
  if (soft > 0) { const B = [(1 - s) ** 3 / 6, (3 * s3 - 6 * s2 + 4) / 6, (-3 * s3 + 3 * s2 + 3 * s + 1) / 6, s3 / 6]; for (let q = 0; q < 4; q++) W[q] = W[q] * (1 - soft) + B[q] * soft; }
  const add = (k: number, v: number) => { if (!v) return; const j = i.indexOf(k); if (j >= 0) w[j] += v; else { i.push(k); w.push(v); } };
  for (let q = 0; q < 4; q++) { const k = c - 1 + q;
    if (k < 0) { add(0, 2 * W[q]); add(1, -W[q]); } else if (k > n - 1) { add(n - 1, 2 * W[q]); add(n - 2, -W[q]); } else add(k, W[q]); }
  return { i, w };
}
// the move at (u, v) in 0..1 of the box -> (du, dv) in box units, for one layer's point moves
export function cageField(pts: number[], nx: number, ny: number, mode: FfdMode, u: number, v: number, soft = 0): [number, number] {
  if (mode === "persp") return perspField(pts, nx, ny, u, v);
  u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v));
  if (mode === "straight") {
    const x = u * (nx - 1), y = v * (ny - 1), i = Math.min(nx - 2, Math.floor(x)), j = Math.min(ny - 2, Math.floor(y)), s = x - i, t = y - j;
    const P = (a: number, b: number, c: number) => pts[((j + b) * nx + i + a) * 2 + c] ?? 0;
    return [0, 1].map((c) => (1 - t) * ((1 - s) * P(0, 0, c) + s * P(1, 0, c)) + t * ((1 - s) * P(0, 1, c) + s * P(1, 1, c))) as [number, number];
  }
  const A = crw(nx, u, soft), B = crw(ny, v, soft); let dx = 0, dy = 0;
  for (let b = 0; b < B.i.length; b++) { const row = B.i[b] * nx, wb = B.w[b]; for (let a = 0; a < A.i.length; a++) { const w = wb * A.w[a], k = (row + A.i[a]) * 2; dx += w * (pts[k] ?? 0); dy += w * (pts[k + 1] ?? 0); } }
  return [dx, dy];
}
// 2x2 perspective: the unit square -> the quad of the moved corners (a projective map: straight lines stay straight, the far side shrinks)
export function perspField(pts: number[], nx: number, ny: number, u: number, v: number): [number, number] {
  const c = (i: number, j: number): [number, number] => { const k = (j * nx + i) * 2; return [i / (nx - 1) + (pts[k] ?? 0), j / (ny - 1) + (pts[k + 1] ?? 0)]; };
  const [x0, y0] = c(0, 0), [x1, y1] = c(nx - 1, 0), [x2, y2] = c(nx - 1, ny - 1), [x3, y3] = c(0, ny - 1);
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  let a: number, b: number, d: number, e: number, g = 0, h = 0;
  if ((Math.abs(sx) < 1e-12 && Math.abs(sy) < 1e-12) || Math.abs(den) < 1e-12) { a = x1 - x0; b = x3 - x0; d = y1 - y0; e = y3 - y0; }
  else { g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den; a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; }
  const w = g * u + h * v + 1, X = (a * u + b * v + x0) / w, Y = (d * u + e * v + y0) / w;
  return [X - u, Y - v];
}
// a lattice of another size -> this size: the old lattice's bend sampled at the new points (keys keep their look when the grid changes)
export function resample(pts: number[], ox: number, oy: number, mode: FfdMode, nx: number, ny: number, soft = 0): number[] {
  const out: number[] = []; for (const [X, Y] of cageRest(nx, ny)) { const d = cageField(pts, ox, oy, mode, (X + 1) / 2, (Y + 1) / 2, soft); out.push(d[0], d[1]); } return out;
}
// add rows / columns between the existing ones (the shape is kept: the new points sit where the bend already puts the art)
export const subdivide = (pts: number[], nx: number, ny: number, mode: FfdMode, soft = 0) => ({ nx: nx * 2 - 1, ny: ny * 2 - 1, pts: resample(pts, nx, ny, mode, nx * 2 - 1, ny * 2 - 1, soft) });
// relax: each chosen point's move pulled toward the mean of its neighbours (smooths a lumpy edit; k = 0..1)
export function relax(pts: number[], nx: number, ny: number, which: Set<number> | null, k = 0.5): number[] {
  const out = [...pts];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const id = j * nx + i; if (which && !which.has(id)) continue; let sx = 0, sy = 0, n = 0;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && a < nx && b >= 0 && b < ny) { sx += pts[(b * nx + a) * 2]; sy += pts[(b * nx + a) * 2 + 1]; n++; }
    if (n) { out[id * 2] += (sx / n - pts[id * 2]) * k; out[id * 2 + 1] += (sy / n - pts[id * 2 + 1]) * k; } }
  return out;
}
// the summed move field of several layers at one frame: (u, v) in 0..1 of the box -> (du, dv) in box units
export type FfdField = (u: number, v: number) => [number, number];
export type FfdPart = { nx: number; ny: number; m: FfdMode; pts: number[]; s?: number; q?: number };      // s = soft, q = mesh detail
export function fieldOf(parts: FfdPart[]): FfdField | null {
  const live = parts.filter((q) => q.pts.some((v) => Math.abs(v) > 1e-9)); if (!live.length) return null;
  return (u, v) => { let x = 0, y = 0; for (const q of live) { const d = cageField(q.pts, q.nx, q.ny, q.m, u, v, q.s ?? 0); x += d[0]; y += d[1]; } return [x, y]; };
}
// a point in the target's space through the field, with the target's box
export function ffdPoint(F: FfdField, B: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): [number, number] {
  const w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, d = F((x - B.x0) / w, (y - B.y0) / h); return [x + d[0] * w, y + d[1] * h];
}
// the frames a layer's keys span
export const layerSpan = (L: FfdLayer): [number, number] | null => (L.keys.length ? [L.keys[0].f, L.keys[L.keys.length - 1].f] : null);

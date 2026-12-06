// V6 FFD (free-form deformation): a cage round an object, a group or a character, bent by its points. Each FFD on a target is a LAYER
// (a modifier of type "ffd" whose affect list is the target): "My edit" = cage keys with a curve to the next key, or a preset / clip
// played as a bar on the timeline. Layers ADD their point moves, each times its intensity (0..200 %, keyable). Point moves are kept in
// box units (a fraction of the target's width / height), so a clip fits any object. Pure functions of the frame.
import { fxCurve } from "./anim";

export type FfdCurve = "linear" | "ease" | "in" | "out" | "bounce" | "elastic" | "hold";
export const FFD_CURVES: [FfdCurve, string][] = [["linear", "Linear"], ["ease", "Ease in-out"], ["in", "Ease in"], ["out", "Ease out"], ["bounce", "Bounce"], ["elastic", "Elastic"], ["hold", "Hold"]];
export interface FfdKey { f: number; pts: number[]; c?: FfdCurve }      // pts = dx, dy per cage point (row by row, top row first), box units
export type FfdMode = "smooth" | "persp";
export type FfdAnchor = "bottom" | "centre" | "top";
export type FfdDir = "right" | "left";
// one layer's settings, as stored in the modifier's params (keys as JSON)
export interface FfdLayer { nx: number; ny: number; mode: FfdMode; keys: FfdKey[]; preset?: string; start: number; len: number; loops: number; dir: FfdDir; anchor: FfdAnchor; intensity: number }
export const FFD_SIZES = [2, 3, 4, 5, 6];

const num = (v: unknown, d = 0) => (typeof v === "number" ? v : typeof v === "string" && v !== "" && !Number.isNaN(+v) ? +v : d);
export function parseKeys(v: unknown): FfdKey[] {
  if (Array.isArray(v)) return v as FfdKey[];
  try { const a = JSON.parse(String(v || "[]")); return Array.isArray(a) ? a.filter((k) => k && typeof k.f === "number" && Array.isArray(k.pts)).sort((a, b) => a.f - b.f) : []; } catch { return []; }
}
export function layerOf(p: Record<string, unknown>): FfdLayer {
  const preset = typeof p.preset === "string" && p.preset ? p.preset : undefined, P = preset ? PRESET_BY_ID.get(preset) : undefined;
  const nx = P ? 5 : Math.max(2, Math.min(6, Math.round(num(p.nx, 5)))), ny = P ? 5 : Math.max(2, Math.min(6, Math.round(num(p.ny, 5))));
  return { nx, ny, mode: p.mode === "persp" ? "persp" : "smooth", keys: P ? [] : parseKeys(p.keys), preset, start: Math.round(num(p.start)), len: Math.max(1, Math.round(num(p.len, P?.len ?? 24))),
    loops: Math.max(1, Math.round(num(p.loops, P?.loop ? 4 : 1))), dir: p.dir === "left" ? "left" : "right", anchor: p.anchor === "top" ? "top" : p.anchor === "centre" ? "centre" : "bottom", intensity: num(p.intensity, 1) };
}
// the cage's rest points in -1..1 (Y down), row by row from the top
export function cageRest(nx: number, ny: number): [number, number][] {
  const out: [number, number][] = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([-1 + (2 * i) / (nx - 1), -1 + (2 * j) / (ny - 1)]); return out;
}
// the curve from one key to the next: 0 -> 1 over u
export function curveAt(c: FfdCurve | undefined, u: number): number {
  if (u <= 0) return 0; if (u >= 1) return 1;
  switch (c ?? "ease") {
    case "linear": return u;
    case "in": return u * u * u;
    case "out": return 1 - (1 - u) ** 3;
    case "hold": return 0;
    case "bounce": return fxCurve({ k: "bounce" }, u);
    case "elastic": return fxCurve({ k: "elastic" }, u);
    default: return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
  }
}
// a key layer's point moves at frame f (the keys' cage size; a key made with another size is resampled)
export function keysAt(keys: FfdKey[], nx: number, ny: number, f: number): number[] {
  const n = nx * ny * 2, fit = (k: FfdKey) => (k.pts.length === n ? k.pts : resample(k.pts, n, nx, ny));
  if (!keys.length) return new Array(n).fill(0);
  if (f <= keys[0].f) return fit(keys[0]); const L = keys[keys.length - 1]; if (f >= L.f) return fit(L);
  let i = 0; while (i < keys.length - 2 && keys[i + 1].f <= f) i++;
  const a = keys[i], b = keys[i + 1], t = curveAt(a.c, (f - a.f) / Math.max(1e-9, b.f - a.f)), A = fit(a), B = fit(b);
  return A.map((v, k) => v + (B[k] - v) * t);
}
// a cage of another size -> this size: the old cage's bend sampled at the new points (exact for a 2x2 -> any)
export function resample(pts: number[], n: number, nx: number, ny: number): number[] {
  const o = Math.round(Math.sqrt(pts.length / 2)), out: number[] = [];      // cages are square (2 x 2 .. 6 x 6)
  if (o * o * 2 !== pts.length) return new Array(n).fill(0);
  const ox = o, oy = o;
  for (const [X, Y] of cageRest(nx, ny)) { const d = bezierField(pts, ox, oy, (X + 1) / 2, (Y + 1) / 2); out.push(d[0], d[1]); }
  return out.length === n ? out : new Array(n).fill(0);
}
const bern = (n: number, i: number, t: number) => { let c = 1; for (let k = 0; k < i; k++) c = (c * (n - k)) / (k + 1); return c * t ** i * (1 - t) ** (n - i); };
// the smooth (Bezier) cage: the move at (u, v) in 0..1 = the point moves weighted by Bernstein polynomials (the A5 Lattice's maths)
export function bezierField(pts: number[], nx: number, ny: number, u: number, v: number): [number, number] {
  u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v)); let dx = 0, dy = 0;
  for (let j = 0; j < ny; j++) { const bv = bern(ny - 1, j, v); if (!bv) continue; for (let i = 0; i < nx; i++) { const w = bv * bern(nx - 1, i, u), k = (j * nx + i) * 2; dx += w * (pts[k] ?? 0); dy += w * (pts[k + 1] ?? 0); } }
  return [dx, dy];
}
// 2x2 perspective: the unit square -> the quad of the moved corners (a projective map: straight lines stay straight, the far side shrinks)
export function perspField(pts: number[], nx: number, ny: number, u: number, v: number): [number, number] {
  const c = (i: number, j: number): [number, number] => { const k = (j * nx + i) * 2; return [i / (nx - 1) + (pts[k] ?? 0), j / (ny - 1) + (pts[k + 1] ?? 0)]; };
  const [x0, y0] = c(0, 0), [x1, y1] = c(nx - 1, 0), [x2, y2] = c(nx - 1, ny - 1), [x3, y3] = c(0, ny - 1);
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
  let a: number, b: number, d: number, e: number, g = 0, h = 0;
  if (Math.abs(sx) < 1e-12 && Math.abs(sy) < 1e-12 || Math.abs(den) < 1e-12) { a = x1 - x0; b = x3 - x0; d = y1 - y0; e = y3 - y0; }
  else { g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den; a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; }
  const w = g * u + h * v + 1, X = (a * u + b * v + x0) / w, Y = (d * u + e * v + y0) / w;
  return [X - u, Y - v];
}

// ---------------- presets (6 groups, 40) ----------------
// fn(X, Y, t, o): the move of a cage point at (X, Y) in -1..1 (Y down) at phase t (0..1 over one play), in -1..1 units; s = +1 right / -1 left;
// a = the anchor line's Y (bottom 1, centre 0, top -1). Once presets start and end at rest; loops are seamless.
export interface FfdPreset { id: string; name: string; group: string; loop: boolean; len: number; dir?: boolean; fn: (X: number, Y: number, t: number, o: { s: number; a: number }) => [number, number] }
const PI = Math.PI, S = (t: number) => Math.sin(PI * t), S2 = (t: number) => Math.sin(2 * PI * t);
const env = (t: number) => Math.sin(PI * Math.max(0, Math.min(1, t)));      // 0 -> 1 -> 0
const damp = (t: number, n = 3, d = 4) => Math.exp(-d * t) * Math.sin(2 * PI * n * t);      // a decaying wobble (0 at both ends near enough)
const scaleY = (Y: number, a: number, k: number) => (Y - a) * k;      // move of a point when the height scales by (1 + k) about the anchor
const volX = (X: number, k: number) => X * (1 / Math.sqrt(Math.max(0.2, 1 + k)) - 1);      // keep the area: the width scales by 1 / sqrt(1 + k)
const sq = (X: number, Y: number, a: number, k: number): [number, number] => [volX(X, k), scaleY(Y, a, k)];
const up = (Y: number, a: number) => Math.max(0, Math.min(1, Math.abs(Y - a) / 2));      // 0 at the anchor -> 1 at the far side
export const FFD_GROUPS = ["Basic", "Squash & Stretch", "Shear / speed", "Convex & Concave", "Acting", "Elastic"];
export const FFD_PRESETS: FfdPreset[] = [
  // Basic (7)
  { id: "centreOut", name: "Centre out", group: "Basic", loop: false, len: 18, fn: (X, Y, t) => [X * 0.25 * env(t), Y * 0.25 * env(t)] },
  { id: "roundExp", name: "Round expansion", group: "Basic", loop: false, len: 18, fn: (X, Y, t) => { const r = Math.hypot(X, Y) || 1, k = 0.3 * env(t) * (1 - Math.min(1, Math.abs(Math.abs(X) - Math.abs(Y)))); return [(X / r) * k, (Y / r) * k]; } },
  { id: "oneSide", name: "One side scale", group: "Basic", loop: false, len: 18, dir: true, fn: (X, Y, t, o) => { const w = (1 + o.s * X) / 2; return [o.s * 0.3 * w * env(t), Y * 0.25 * w * env(t)]; } },
  { id: "perspTilt", name: "Perspective tilt", group: "Basic", loop: false, len: 24, fn: (X, Y, t) => { const k = env(t), top = (1 - Y) / 2; return [-X * 0.35 * top * k, 0.25 * top * k]; } },
  { id: "centreRot", name: "Centre rotation", group: "Basic", loop: true, len: 32, dir: true, fn: (X, Y, t, o) => { const th = o.s * 0.25 * S2(t), c = Math.cos(th), s = Math.sin(th); return [X * c - Y * s - X, X * s + Y * c - Y]; } },
  { id: "ripple", name: "Ripple", group: "Basic", loop: true, len: 24, fn: (X, Y, t) => [0, 0.12 * Math.sin(2 * PI * (t - (X + 1) / 2))] },
  { id: "sway", name: "Sway", group: "Basic", loop: true, len: 48, dir: true, fn: (X, Y, t, o) => [o.s * 0.22 * up(Y, o.a) ** 2 * S2(t), 0] },
  // Squash & Stretch (8)
  { id: "squash", name: "Squash", group: "Squash & Stretch", loop: false, len: 12, fn: (X, Y, t, o) => sq(X, Y, o.a, -0.35 * env(t)) },
  { id: "stretch", name: "Stretch", group: "Squash & Stretch", loop: false, len: 12, fn: (X, Y, t, o) => sq(X, Y, o.a, 0.35 * env(t)) },
  { id: "squashStretch", name: "Squash-stretch", group: "Squash & Stretch", loop: true, len: 16, fn: (X, Y, t, o) => sq(X, Y, o.a, 0.3 * S2(t)) },
  { id: "sideSquash", name: "Sideways squash", group: "Squash & Stretch", loop: false, len: 12, fn: (X, Y, t) => { const k = -0.35 * env(t); return [X * k, Y * (1 / Math.sqrt(1 + k) - 1)]; } },
  { id: "land", name: "Squash on landing", group: "Squash & Stretch", loop: false, len: 18, fn: (X, Y, t, o) => sq(X, Y, o.a, t < 0.25 ? -0.4 * Math.sin((PI / 2) * (t / 0.25)) : -0.4 * Math.exp(-5 * (t - 0.25)) * Math.cos(1.5 * 2 * PI * (t - 0.25))) },
  { id: "jumpSS", name: "Anticipate & stretch", group: "Squash & Stretch", loop: false, len: 24, fn: (X, Y, t, o) => sq(X, Y, o.a, t < 0.35 ? -0.3 * Math.sin(PI * (t / 0.35)) * 0.9 : t < 0.7 ? 0.35 * Math.sin(PI * ((t - 0.35) / 0.35)) : -0.25 * Math.sin(PI * ((t - 0.7) / 0.3))) },
  { id: "ballBounce", name: "Bounce (ball)", group: "Squash & Stretch", loop: true, len: 20, fn: (X, Y, t, o) => { const k = t < 0.15 || t > 0.85 ? -0.3 * Math.cos(PI * (t < 0.5 ? t : 1 - t) / 0.3) : 0.2 * S(t); return sq(X, Y, o.a, k); } },
  { id: "ground", name: "Stay on the ground", group: "Squash & Stretch", loop: true, len: 24, fn: (X, Y, t) => sq(X, Y, 1, 0.22 * S2(t)) },
  // Shear / speed (4)
  { id: "speedOff", name: "Speed off", group: "Shear / speed", loop: false, len: 16, dir: true, fn: (X, Y, t, o) => { const k = t < 0.3 ? t / 0.3 : Math.exp(-4 * (t - 0.3)) * Math.cos(2 * PI * (t - 0.3)); return [-o.s * 0.35 * up(Y, o.a) * k * (1 - t ** 4), X * 0 - 0.05 * up(Y, o.a) * k]; } },
  { id: "suddenStop", name: "Sudden stop", group: "Shear / speed", loop: false, len: 18, dir: true, fn: (X, Y, t, o) => [o.s * 0.4 * up(Y, o.a) * (1 - t) * Math.cos(2.5 * PI * t) * Math.min(1, t * 12), 0] },
  { id: "leanTurn", name: "Lean into a turn", group: "Shear / speed", loop: false, len: 24, dir: true, fn: (X, Y, t, o) => [o.s * 0.3 * up(Y, o.a) * env(t), -0.04 * up(Y, o.a) * env(t)] },
  { id: "dragLag", name: "Drag lag", group: "Shear / speed", loop: true, len: 24, dir: true, fn: (X, Y, t, o) => [o.s * 0.25 * up(Y, o.a) ** 2 * Math.sin(2 * PI * t - PI * up(Y, o.a) * 0.6), 0] },
  // Convex & Concave (5)
  { id: "bulge", name: "Bulge", group: "Convex & Concave", loop: false, len: 16, fn: (X, Y, t) => [X * 0.35 * (1 - Y * Y) * env(t), Y * 0.2 * (1 - X * X) * env(t)] },
  { id: "pinch", name: "Pinch", group: "Convex & Concave", loop: false, len: 16, fn: (X, Y, t) => [-X * 0.3 * (1 - Y * Y) * env(t), -Y * 0.15 * (1 - X * X) * env(t)] },
  { id: "belly", name: "Belly", group: "Convex & Concave", loop: false, len: 20, fn: (X, Y, t) => { const w = Math.exp(-((Y - 0.35) ** 2) / 0.25); return [X * 0.4 * w * env(t), 0]; } },
  { id: "hourglass", name: "Hourglass", group: "Convex & Concave", loop: false, len: 20, fn: (X, Y, t) => [-X * 0.35 * Math.exp(-(Y * Y) / 0.2) * env(t), 0] },
  { id: "swell", name: "Swell (top)", group: "Convex & Concave", loop: false, len: 20, fn: (X, Y, t) => { const w = Math.max(0, -Y); return [X * 0.35 * w * env(t), -0.2 * w * env(t)]; } },
  // Acting (10)
  { id: "breathe", name: "Breathe", group: "Acting", loop: true, len: 72, fn: (X, Y, t, o) => { const k = 0.5 - 0.5 * Math.cos(2 * PI * t), u = up(Y, o.a); return [X * 0.05 * u * k, scaleY(Y, o.a, 0.05 * k)]; } },
  { id: "doze", name: "Doze off", group: "Acting", loop: true, len: 96, fn: (X, Y, t, o) => { const k = t < 0.8 ? t / 0.8 : 1 - (t - 0.8) / 0.2, u = up(Y, o.a); return [0.06 * u * u * k, scaleY(Y, o.a, -0.1 * k) + 0.04 * u * u * k]; } },
  { id: "jump", name: "Jump", group: "Acting", loop: false, len: 30, fn: (X, Y, t, o) => sq(X, Y, o.a, t < 0.2 ? -0.3 * S(t / 0.2) : t < 0.6 ? 0.3 * S((t - 0.2) / 0.4) : t < 0.75 ? -0.3 * S((t - 0.6) / 0.15) : -0.08 * damp((t - 0.75) / 0.25, 1.5, 3)) },
  { id: "happy", name: "Happy", group: "Acting", loop: true, len: 16, fn: (X, Y, t, o) => { const k = 0.12 * Math.abs(S2(t / 2 + 0.25)) - 0.06, u = up(Y, o.a); return [X * 0.08 * u * Math.max(0, k), scaleY(Y, o.a, k)]; } },
  { id: "sad", name: "Sad", group: "Acting", loop: false, len: 36, fn: (X, Y, t, o) => { const k = Math.min(1, t * 3) * (t > 0.8 ? (1 - t) / 0.2 : 1), u = up(Y, o.a); return [-X * 0.12 * u * k, scaleY(Y, o.a, -0.15 * k) + 0.05 * u * u * k]; } },
  { id: "scared", name: "Scared", group: "Acting", loop: true, len: 12, fn: (X, Y, t, o) => { const u = up(Y, o.a), sh = 0.025 * Math.sin(2 * PI * 3 * t) * u; return [sh - X * 0.12, scaleY(Y, o.a, -0.12)]; } },
  { id: "inOut", name: "In-and-out", group: "Acting", loop: true, len: 24, fn: (X, Y, t) => [X * 0.15 * S2(t), Y * 0.15 * S2(t)] },
  { id: "heartbeat", name: "Heartbeat", group: "Acting", loop: true, len: 24, fn: (X, Y, t) => { const k = 0.14 * (Math.exp(-((t - 0.1) ** 2) / 0.002) + 0.7 * Math.exp(-((t - 0.3) ** 2) / 0.002)); return [X * k, Y * k]; } },
  { id: "yawn", name: "Yawn", group: "Acting", loop: false, len: 48, fn: (X, Y, t, o) => { const k = env(t) ** 1.5, u = up(Y, o.a); return [X * 0.15 * u * u * k, scaleY(Y, o.a, 0.18 * k)]; } },
  { id: "laugh", name: "Laugh", group: "Acting", loop: true, len: 10, fn: (X, Y, t, o) => sq(X, Y, o.a, 0.08 * S2(t)) },
  // Elastic (6)
  { id: "jelly", name: "Jelly wobble", group: "Elastic", loop: false, len: 30, fn: (X, Y, t, o) => { const k = damp(t, 3, 4), u = up(Y, o.a); return [0.3 * u * k, scaleY(Y, o.a, 0.15 * k * Math.cos(PI * t))]; } },
  { id: "wave", name: "Wave", group: "Elastic", loop: true, len: 32, fn: (X, Y, t) => [0.12 * Math.sin(2 * PI * (t + (Y + 1) / 2)), 0] },
  { id: "shake", name: "Shake", group: "Elastic", loop: true, len: 8, fn: (X, Y, t) => [0.05 * S2(t), 0.02 * Math.sin(4 * PI * t)] },
  { id: "settle", name: "Settle", group: "Elastic", loop: false, len: 24, fn: (X, Y, t, o) => sq(X, Y, o.a, -0.3 * damp(t, 2.5, 4)) },
  { id: "wiggle", name: "Wiggle", group: "Elastic", loop: true, len: 24, fn: (X, Y, t) => [0.12 * Math.sin(PI * (Y + 1)) * S2(t), 0] },
  { id: "boing", name: "Boing", group: "Elastic", loop: false, len: 30, fn: (X, Y, t, o) => sq(X, Y, o.a, 0.4 * Math.exp(-4 * t) * Math.sin(2 * PI * 3 * t)) },
];
export const PRESET_BY_ID = new Map(FFD_PRESETS.map((p) => [p.id, p]));
// a preset's point moves on its 5 x 5 cage at a local frame lf (0 .. len x loops); outside the bar it is at rest
export function presetAt(id: string, lf: number, len: number, loops: number, dir: FfdDir, anchor: FfdAnchor): number[] {
  const P = PRESET_BY_ID.get(id), n = 5, out: number[] = []; if (!P) return new Array(n * n * 2).fill(0);
  const total = len * (P.loop ? loops : 1); if (lf < 0 || lf > total) return new Array(n * n * 2).fill(0);
  const t = P.loop ? (lf / len) % 1 : lf / len, o = { s: dir === "left" ? -1 : 1, a: anchor === "top" ? -1 : anchor === "centre" ? 0 : 1 };
  for (const [X, Y] of cageRest(n, n)) { const d = P.fn(X, Y, t, o); out.push(d[0] / 2, d[1] / 2); }      // -1..1 units -> box units
  return out;
}
// a layer's point moves at frame f, times its intensity
export function layerPts(L: FfdLayer, f: number, intensity = L.intensity): number[] {
  const base = L.preset ? presetAt(L.preset, f - L.start, L.len, L.loops, L.dir, L.anchor) : keysAt(L.keys, L.nx, L.ny, f);
  return intensity === 1 ? base : base.map((v) => v * intensity);
}
// the frames a layer is on the timeline (a preset bar; a key layer: first .. last key)
export function layerSpan(L: FfdLayer): [number, number] | null {
  if (L.preset) { const P = PRESET_BY_ID.get(L.preset); return [L.start, L.start + L.len * (P?.loop ? L.loops : 1)]; }
  return L.keys.length ? [L.keys[0].f, L.keys[L.keys.length - 1].f] : null;
}
// the summed move field of several layers at one frame: (u, v) in 0..1 of the box -> (du, dv) in box units
export type FfdField = (u: number, v: number) => [number, number];
export function fieldOf(parts: { L: FfdLayer; pts: number[] }[]): FfdField | null {
  const live = parts.filter((q) => q.pts.some((v) => Math.abs(v) > 1e-9)); if (!live.length) return null;
  return (u, v) => { let x = 0, y = 0; for (const { L, pts } of live) { const d = L.mode === "persp" ? perspField(pts, L.nx, L.ny, u, v) : bezierField(pts, L.nx, L.ny, u, v); x += d[0]; y += d[1]; } return [x, y]; };
}
// a point in the target's space through the field, with the target's box
export function ffdPoint(F: FfdField, B: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number): [number, number] {
  const w = B.x1 - B.x0 || 1, h = B.y1 - B.y0 || 1, d = F((x - B.x0) / w, (y - B.y0) / h); return [x + d[0] * w, y + d[1] * h];
}
// FFD clips (Save as clip): a key layer's keys from frame 0, its cage size; applied at the playhead it fits the new target's box (box units)
export interface FfdClip { id: string; name: string; nx: number; ny: number; mode: FfdMode; keys: FfdKey[] }
export function clipOf(L: FfdLayer, name: string): FfdClip {
  const f0 = L.keys[0]?.f ?? 0; return { id: "c" + Math.random().toString(36).slice(2, 9), name, nx: L.nx, ny: L.ny, mode: L.mode, keys: L.keys.map((k) => ({ ...k, f: k.f - f0, pts: [...k.pts] })) };
}
export const clipKeysAt = (c: FfdClip, f0: number): FfdKey[] => c.keys.map((k) => ({ ...k, f: k.f + f0, pts: [...k.pts] }));

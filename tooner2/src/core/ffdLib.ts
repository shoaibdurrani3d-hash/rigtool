// V6 FFD library (plan rev 2): our own versions of the Enlivening Moves clips. A clip is a function of time giving every lattice point's
// move (shape tools added together, with real timing: anticipation, overshoot, settle) - sampled into ordinary FFD keys when it is
// applied, so it can be opened and tweaked like hand-made keys. "lag" makes the far side trail (follow-through / overlapping action).
// Transform / Entrance / Exit clips may also move the object (tr: offsets in box units, a turn in degrees, a size factor, an opacity).
import { cageRest, type FfdKey } from "./ffd";

type V2 = [number, number];
export type ClipCat = "fx" | "perform" | "combo" | "transform";
export interface ClipTr { x?: number; y?: number; rot?: number; s?: number; sx?: number; sy?: number; op?: number }
export interface ClipDef {
  id: string; name: string; cat: ClipCat; sub: string; len: number; loop?: boolean; nx?: number; ny?: number;
  lag?: (X: number, Y: number) => number;      // frames this point trails behind
  at: (t: number, X: number, Y: number) => V2;      // the point's move at frame t, in -1..1 units of the box (Y down)
  tr?: (t: number) => ClipTr;
}
export const CLIP_CATS: [ClipCat, string, string[]][] = [
  ["fx", "Special Effects", ["Entrance", "Exit", "Effect"]], ["perform", "Perform & Interact", ["Move", "Perform", "Interactive"]],
  ["combo", "Combination", ["Combination"]], ["transform", "Transform", ["Transform"]]];

// ---------------- timing ----------------
const PI = Math.PI, cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lin = (t: number, a: number, b: number) => cl((t - a) / Math.max(1e-9, b - a));
const sm = (u: number) => u * u * (3 - 2 * u);      // smoothstep
const ease = (t: number, a: number, b: number) => sm(lin(t, a, b));
const easeOut = (t: number, a: number, b: number) => { const u = lin(t, a, b); return 1 - (1 - u) ** 3; };
const easeIn = (t: number, a: number, b: number) => lin(t, a, b) ** 2.2;
const bump = (t: number, a: number, b: number) => Math.sin(PI * lin(t, a, b));      // 0 -> 1 -> 0 over a..b
// a spring let go at t0: starts at 1, wobbles to 0 (freq = wobbles per second at 24 fps, decay per second)
const spring = (t: number, t0: number, freq = 2.2, decay = 4) => (t < t0 ? 1 : Math.exp((-decay * (t - t0)) / 24) * Math.cos((2 * PI * freq * (t - t0)) / 24));
// a hit at t0: 0 before, then a decaying wobble that starts at its peak
const kick = (t: number, t0: number, freq = 2.5, decay = 4.5) => (t < t0 ? 0 : Math.exp((-decay * (t - t0)) / 24) * Math.cos((2 * PI * freq * (t - t0)) / 24));
const loopS = (t: number, len: number, k = 1) => Math.sin((2 * PI * k * t) / len);

// ---------------- shape tools (X, Y in -1..1, Y down; a = the anchor line's Y: 1 bottom, -1 top, 0 centre) ----------------
const up = (Y: number, a = 1) => cl(Math.abs(Y - a) / 2);      // 0 at the anchor -> 1 at the far side
const add = (...v: V2[]): V2 => v.reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0] as V2);
// squash (k < 0) / stretch (k > 0) about the anchor, keeping the area; the middle bulges more than the ends (a body, not a box)
const squash = (X: number, Y: number, k: number, a = 1): V2 => { const s = 1 / Math.sqrt(Math.max(0.15, 1 + k)) - 1, belly = 0.65 + 0.55 * (1 - Y * Y); return [X * s * belly, (Y - a) * k]; };
// splat: a landing squash - the base spreads wide, the top stays round (k < 0)
const splat = (X: number, Y: number, k: number, a = 1): V2 => { const s = 1 / Math.sqrt(Math.max(0.15, 1 + k)) - 1, w = 0.35 + 0.95 * (1 + Y) / 2; return [X * s * w, (Y - a) * k]; };
// lean: the far side moves sideways along a curve (curve 1 = straight shear, 2 = a bent spine); length kept roughly
const lean = (X: number, Y: number, d: number, a = 1, curve = 1.7): V2 => { const u = up(Y, a); return [d * u ** curve, Math.abs(d) * 0.22 * u * u * (a > 0 ? 1 : -1)]; };
// taper: the far side wider (k > 0) / narrower
const taper = (X: number, Y: number, k: number, a = 1, curve = 1.5): V2 => [X * k * up(Y, a) ** curve, 0];
// puff round a spot (k < 0 pinches)
const puff = (X: number, Y: number, k: number, cx = 0, cy = 0, r = 0.9): V2 => { const dx = X - cx, dy = Y - cy, w = Math.exp(-(dx * dx + dy * dy) / (r * r)); return [dx * k * w, dy * k * w]; };
// turn about a point (degrees)
const rot = (X: number, Y: number, deg: number, px = 0, py = 1): V2 => { const a = (deg * PI) / 180, c = Math.cos(a), s = Math.sin(a), x = X - px, y = Y - py; return [px + x * c - y * s - X, py + x * s + y * c - Y]; };
// twist: turns more near the centre than at the edge (a vortex)
const twist = (X: number, Y: number, deg: number): V2 => { const r = Math.min(1.5, Math.hypot(X, Y)), w = Math.max(0, 1 - r / 1.5); return rot(X, Y, deg * (0.35 + 0.65 * w), 0, 0); };
// wings: the middle column down, the sides up (k > 0 = V, k < 0 = ^)
const wings = (X: number, Y: number, k: number): V2 => { const ax = Math.abs(X); return [-X * Math.abs(k) * 0.12, k * (0.55 - ax) * (1 + 0.25 * Y)]; };
// melt: the top sinks to the base line, the base spreads; drips wobble along the bottom
const melt = (X: number, Y: number, k: number, t = 0): V2 => { const down = (1 - Y) * 0.94 * k, spread = X * 0.75 * k * (0.5 + 0.5 * (1 + Y) / 2), drip = k * k * 0.08 * Math.sin(5 * X + t * 0.2) * ((1 + Y) / 2); return [spread, down + drip]; };
// collapse every point toward a spot (k = 1: a dot)
const collapse = (X: number, Y: number, k: number, cx = 0, cy = 0): V2 => [(cx - X) * k, (cy - Y) * k];
// a wave travelling up the body (amp sideways)
const wave = (X: number, Y: number, amp: number, phase: number, a = 1): V2 => { const u = up(Y, a); return [amp * u * Math.sin(2 * PI * (u * 0.9 - phase)), 0]; };
// a dent pushed in from one side (s = +1 from the right, -1 from the left), the far side bulges out
const dent = (X: number, Y: number, k: number, s: number, cy = 0): V2 => { const near = Math.exp(-((X - s) ** 2) / 0.6 - ((Y - cy) ** 2) / 0.7); return [-s * k * (near * 0.55 + 0.18 * (1 - X * X) * 0.5), k * 0.1 * near * Y]; };
export const SHAPE_TOOLS = { squash, splat, lean, taper, puff, rot, twist, wings, melt, collapse, wave, dent };

// ---------------- the clips (first batch: 14 across the tabs; L / R pairs made by mirroring) ----------------
const DEFS: ClipDef[] = [
  // Special Effects · Entrance
  { id: "plopDown", name: "Plop Down", cat: "fx", sub: "Entrance", len: 34, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => (t < 9 ? squash(X, Y, 0.3 * easeIn(t, 0, 9)) : splat(X, Y, -0.5 * spring(t, 9, 2.2, 5))),
    tr: (t) => ({ y: -2.2 * (1 - easeIn(t, 0, 9)), op: ease(t, 0, 2) }) },
  { id: "pumpUp", name: "Pump Up", cat: "fx", sub: "Entrance", len: 40, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => { const g = easeOut(t, 0, 14), over = t > 14 ? 0.35 * kick(t, 14, 2, 5) : 0;
      return add(collapse(X, Y, 1 - g, 0, 1), puff(X, Y, 0.45 * bump(t, 6, 20) + over, 0, 0.1, 1.1)); } },
  // Special Effects · Exit
  { id: "melt", name: "Melt", cat: "fx", sub: "Exit", len: 48, lag: (X, Y) => up(Y) * 4,
    at: (t, X, Y) => { const k = ease(t, 4, 40), sag = 0.18 * bump(t, 0, 10);
      return add(melt(X, Y, k, t), [0, sag * up(Y) * up(Y)], collapse(X, Y, ease(t, 38, 48) * 0.98, X * 1.6, 1)); },
    tr: (t) => ({ op: 1 - ease(t, 42, 48) }) },
  { id: "vortex", name: "Vortex", cat: "fx", sub: "Exit", len: 40, lag: (X, Y) => Math.hypot(X, Y) * 2,
    at: (t, X, Y) => { const k = easeIn(t, 6, 38); return add(twist(X, Y, 55 * Math.sin(PI * k) + 25 * k), collapse(X, Y, k * 0.97, 0, 0), squash(X, Y, -0.15 * bump(t, 0, 6), 1)); },
    tr: (t) => ({ rot: 540 * easeIn(t, 6, 38), op: 1 - ease(t, 34, 40) }) },
  // Special Effects · Effect
  { id: "breathe", name: "Breathe", cat: "fx", sub: "Effect", len: 72, loop: true, lag: (X, Y) => up(Y) * 5,
    at: (t, X, Y) => { const b = 0.5 - 0.5 * Math.cos((2 * PI * t) / 72); return add(squash(X, Y, 0.07 * b), puff(X, Y, 0.09 * b, 0, -0.2, 1)); } },
  { id: "stretchTop", name: "Stretch Top", cat: "fx", sub: "Effect", len: 36, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => { const k = t < 14 ? easeOut(t, 0, 14) : spring(t, 14, 2, 4.5);
      return add(taper(X, Y, 0.9 * k, 1, 2.2), lean(X, Y, 0, 1), [0, -0.35 * k * up(Y) ** 1.6], taper(X, Y, -0.35 * k * (1 - up(Y)) * 2, 1, 1)); } },
  { id: "bendReboundL", name: "Bend & Rebound L", cat: "fx", sub: "Effect", len: 40, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => { const k = t < 10 ? -ease(t, 0, 10) : -spring(t, 10, 1.8, 3.5); return lean(X, Y, 0.95 * k, 1, 2); } },
  { id: "jiggleLR", name: "Jiggle Left & Right", cat: "fx", sub: "Effect", len: 24, loop: true, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => add(lean(X, Y, 0.28 * loopS(t, 24), 1, 1.8), squash(X, Y, 0.05 * Math.abs(loopS(t, 24)) - 0.025)) },
  // Perform & Interact · Move
  { id: "flapSlow", name: "Flap Slow", cat: "perform", sub: "Move", len: 30, loop: true, lag: (X) => Math.abs(X) * 3,
    at: (t, X, Y) => { const w = loopS(t, 30); return add(wings(X, Y, 0.55 * w), squash(X, Y, -0.08 * w)); },
    tr: (t) => ({ y: -0.12 * loopS(t, 30, 1) - 0.12 }) },
  { id: "hop1S", name: "Hop 1S", cat: "perform", sub: "Move", len: 30, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => { const ant = -0.38 * bump(t, 0, 7), air = 0.3 * bump(t, 6, 17), land = t > 17 ? -0.42 * kick(t, 17, 2.4, 6) : 0; return squash(X, Y, ant + air + land); },
    tr: (t) => ({ y: -1.1 * bump(t, 6, 17) ** 0.8 }) },
  // Perform & Interact · Perform
  { id: "snore", name: "Snore", cat: "perform", sub: "Perform", len: 80, loop: true, lag: (X, Y) => up(Y) * 6,
    at: (t, X, Y) => { const b = 0.5 - 0.5 * Math.cos((2 * PI * t) / 80), puffIn = Math.max(0, Math.sin((2 * PI * t) / 80)) ** 3;
      return add(squash(X, Y, -0.1 + 0.16 * b), puff(X, Y, 0.18 * puffIn, 0, 0.15, 0.9), lean(X, Y, -0.08 - 0.05 * b, 1, 2.5)); } },
  // Perform & Interact · Interactive
  { id: "hitL", name: "Hit L", cat: "perform", sub: "Interactive", len: 36, lag: (X) => (X + 1) * 2.5,
    at: (t, X, Y) => { const k = t < 3 ? easeOut(t, 0, 3) : kick(t, 3, 2.4, 4.5);
      return add(dent(X, Y, 0.7 * k, -1, -0.15), lean(X, Y, 0.45 * k, 1, 1.5), squash(X, Y, 0.12 * Math.abs(k))); },
    tr: (t) => ({ x: 0.22 * easeOut(t, 0, 8) }) },
  // Combination
  { id: "slipFall", name: "Slip & Fall", cat: "combo", sub: "Combination", len: 60, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => { const slip = ease(t, 4, 12), fall = easeIn(t, 10, 21), land = t > 21 ? kick(t, 21, 2, 4) : 0;
      return add(lean(X, Y, 0.35 * slip * (1 - fall), 1, 1.6), rot(X, Y, -82 * fall, -1, 1), squash(X, Y, 0.22 * bump(t, 6, 16)),
        [0, 0.18 * land * up(X, -1)], splat(X, Y, -0.25 * ease(t, 26, 40) * (1 - ease(t, 48, 60) * 0.6), 1)); },
    tr: (t) => ({ x: 0.25 * ease(t, 2, 14) }) },
  // Transform
  { id: "jellyfish", name: "Jellyfish", cat: "transform", sub: "Transform", len: 48, loop: true, lag: (X, Y) => up(Y, -1) * 6,
    at: (t, X, Y) => { const c = Math.max(0, Math.sin((2 * PI * t) / 48)), r = Math.max(0, -Math.sin((2 * PI * t) / 48));
      return add(taper(X, Y, -0.45 * c + 0.3 * r, -1, 1.2), squash(X, Y, 0.18 * c - 0.12 * r, -1), wave(X, Y, 0.06, t / 24, -1)); },
    tr: (t) => ({ y: -0.6 * (t / 48) - 0.12 * Math.sin((2 * PI * t) / 48) }) },
];

// ---------------- sampling a clip into keys ----------------
const mirrorDef = (d: ClipDef, id: string, name: string): ClipDef => ({ ...d, id, name, lag: d.lag ? (X, Y) => d.lag!(-X, Y) : undefined,
  at: (t, X, Y) => { const v = d.at(t, -X, Y); return [-v[0], v[1]]; }, tr: d.tr ? (t) => { const q = d.tr!(t); return { ...q, ...(q.x !== undefined ? { x: -q.x } : {}), ...(q.rot !== undefined ? { rot: -q.rot } : {}) }; } : undefined });
const MIRRORS: [string, string, string][] = [["bendReboundL", "bendReboundR", "Bend & Rebound R"], ["hitL", "hitR", "Hit R"]];
export const CLIPS: ClipDef[] = (() => { const out: ClipDef[] = []; for (const d of DEFS) { out.push(d); const m = MIRRORS.find((q) => q[0] === d.id); if (m) out.push(mirrorDef(d, m[1], m[2])); } return out; })();
export const CLIP_BY_ID = new Map(CLIPS.map((c) => [c.id, c]));

// every frame's point moves (box units), then thinned: a key is dropped where the straight line between its neighbours stays within tol
export function clipKeys(c: ClipDef, tol = 0.005): FfdKey[] {
  const nx = c.nx ?? 5, ny = c.ny ?? 5, R = cageRest(nx, ny), frames: number[][] = [];
  for (let f = 0; f <= c.len; f++) { const pts: number[] = []; for (const [X, Y] of R) { const lg = c.lag ? c.lag(X, Y) : 0, tt = c.loop ? (((f - lg) % c.len) + c.len) % c.len : Math.max(0, f - lg), v = c.at(tt, X, Y); pts.push(v[0] / 2, v[1] / 2); } frames.push(pts); }
  const keep = [0]; let a = 0;
  for (let i = 2; i <= c.len; i++) {      // greedy: extend the segment a..i while every frame between stays on the straight line
    const A = frames[a], B = frames[i]; let ok = true;
    for (let j = a + 1; j < i && ok; j++) { const u = (j - a) / (i - a); for (let k = 0; k < A.length; k++) if (Math.abs(A[k] + (B[k] - A[k]) * u - frames[j][k]) > tol) { ok = false; break; } }
    if (!ok) { keep.push(i - 1); a = i - 1; }
  }
  if (keep[keep.length - 1] !== c.len) keep.push(c.len);
  return keep.map((f) => ({ f, pts: frames[f].map((v) => Math.round(v * 1e4) / 1e4), c: "linear" as const }));
}
// the object's own moves of a clip (sampled the same way, per channel)
export function clipTr(c: ClipDef): { f: number; v: Required<ClipTr> }[] {
  if (!c.tr) return [];
  const out: { f: number; v: Required<ClipTr> }[] = [];
  for (let f = 0; f <= c.len; f++) { const q = c.tr(f); out.push({ f, v: { x: q.x ?? 0, y: q.y ?? 0, rot: q.rot ?? 0, s: q.s ?? 1, sx: q.sx ?? 1, sy: q.sy ?? 1, op: q.op ?? 1 } }); }
  return out;
}

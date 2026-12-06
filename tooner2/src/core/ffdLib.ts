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

// ---------------- the rest of the library (owner 2026-12-07: "you haven't created ... the list of 140 preset I share with you"):
// every clip of the list, 147 with the ones above. L / R pairs: the L one here, the R one mirrored (MIRRORS); 1S / 2L / 3E = small /
// large / exaggerated versions of one move. Times in frames at 24 fps; moves in -1..1 box units.
const trem = (t: number, f = 2.6) => Math.sin(t * f) * 0.6 + Math.sin(t * f * 1.7 + 1) * 0.4;      // a nervous tremble
const settle = (t: number, t0: number, a = 1, f = 2.2, d = 4) => (t < t0 ? a * ease(t, t0 - 8, t0) : a * spring(t, t0, f, d));      // go to a, then wobble back to 0
const hopF = (id: string, name: string, k: number, len: number): ClipDef => ({ id, name, cat: "perform", sub: "Move", len, lag: (X, Y) => up(Y) * 2,
  at: (t, X, Y) => { const a = len * 0.22, b = len * 0.58; return squash(X, Y, k * (-0.38 * bump(t, 0, a) + 0.3 * bump(t, a - 1, b) + (t > b ? -0.42 * kick(t, b, 2.4, 6) : 0))); },
  tr: (t) => ({ y: -1.1 * k * bump(t, len * 0.2, len * 0.58) ** 0.8 }) });
const leapF = (id: string, name: string, k: number, len: number): ClipDef => ({ id, name, cat: "perform", sub: "Move", len, lag: (X, Y) => up(Y) * 2 + (X + 1),
  at: (t, X, Y) => { const a = len * 0.2, b = len * 0.62; return add(squash(X, Y, k * (-0.35 * bump(t, 0, a) + 0.22 * bump(t, a - 1, b) + (t > b ? -0.38 * kick(t, b, 2.2, 5) : 0))), lean(X, Y, -0.35 * k * bump(t, a - 2, b + 2), 1, 1.6)); },
  tr: (t) => ({ x: -1.4 * k * ease(t, len * 0.18, len * 0.62), y: -0.9 * k * bump(t, len * 0.18, len * 0.62) ** 0.8 }) });
const shoveF = (id: string, name: string, k: number, len: number): ClipDef => ({ id, name, cat: "perform", sub: "Perform", len, lag: (X, Y) => up(Y) * 3,
  at: (t, X, Y) => { const a = len * 0.3; return add(lean(X, Y, k * (0.25 * bump(t, 0, a) - 0.6 * (t < a ? 0 : settle(t, a + 6, 1, 2, 4.5))), 1, 1.5), dent(X, Y, 0.3 * k * bump(t, a, a + 8), -1, -0.2)); },
  tr: (t) => ({ x: -0.25 * k * easeOut(t, len * 0.3, len * 0.55) }) });
const DEFS2: ClipDef[] = [
  // ---- Special Effects · Entrance ----
  { id: "cautiousL", name: "Cautious L", cat: "fx", sub: "Entrance", len: 52, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => add(lean(X, Y, -0.4 * (1 - easeOut(t, 0, 22)) + 0.14 * bump(t, 24, 40), 1, 2), squash(X, Y, -0.25 * (1 - ease(t, 0, 20)) + 0.06 * bump(t, 30, 46))),
    tr: (t) => ({ x: -0.8 * (1 - easeOut(t, 0, 22)), op: ease(t, 0, 8) }) },
  { id: "extend", name: "Extend", cat: "fx", sub: "Entrance", len: 34, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => { const g = easeOut(t, 0, 14); return add([0, (1 - Y) * (1 - g) * 0.98], t > 12 ? squash(X, Y, 0.25 * kick(t, 12, 2.2, 5)) : [0, 0]); }, tr: (t) => ({ op: ease(t, 0, 2) }) },
  { id: "grow", name: "Grow", cat: "fx", sub: "Entrance", len: 30, lag: (X, Y) => Math.hypot(X, Y),
    at: (t, X, Y) => add(collapse(X, Y, 1 - easeOut(t, 0, 14), 0, 0), puff(X, Y, t > 12 ? 0.3 * kick(t, 12, 2.4, 5) : 0)), tr: (t) => ({ op: ease(t, 0, 3) }) },
  { id: "revealL", name: "Reveal L", cat: "fx", sub: "Entrance", len: 32, lag: (X) => (X + 1) * 2,
    at: (t, X, Y) => add([(-1 - X) * (1 - easeOut(t, 0, 16)) * 0.98, 0], lean(X, Y, t > 14 ? 0.2 * kick(t, 14, 2, 5) : 0, 1, 1.5)), tr: (t) => ({ op: ease(t, 0, 3) }) },
  { id: "showUpL", name: "Show Up L", cat: "fx", sub: "Entrance", len: 40, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => add(squash(X, Y, 0.3 * bump(t, 4, 18) + (t > 18 ? -0.2 * kick(t, 18, 2.2, 5) : 0)), lean(X, Y, -0.3 * (1 - ease(t, 6, 24)), 1, 2)),
    tr: (t) => ({ x: -0.5 * (1 - easeOut(t, 0, 18)), y: 1.2 * (1 - easeOut(t, 0, 18)), op: ease(t, 0, 6) }) },
  { id: "shyL", name: "Shy L", cat: "fx", sub: "Entrance", len: 60, lag: (X, Y) => up(Y) * 4,
    at: (t, X, Y) => add(lean(X, Y, -0.3 * (1 - ease(t, 0, 30)) + 0.08 * Math.sin(t * 0.25) * ease(t, 20, 40), 1, 2.2), taper(X, Y, -0.15 * (1 - ease(t, 10, 44)), 1), squash(X, Y, -0.1 * (1 - ease(t, 10, 44)))),
    tr: (t) => ({ x: -0.6 * (1 - ease(t, 0, 30)), op: ease(t, 0, 14) }) },
  // ---- Special Effects · Exit ----
  { id: "hideL", name: "Hide L", cat: "fx", sub: "Exit", len: 30, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => add(lean(X, Y, 0.2 * bump(t, 0, 8) - 0.5 * ease(t, 6, 22), 1, 1.8), squash(X, Y, -0.25 * ease(t, 6, 20))), tr: (t) => ({ x: -1.1 * easeIn(t, 8, 28), op: 1 - ease(t, 22, 30) }) },
  { id: "wiggleWithdraw", name: "Wiggle & Withdraw", cat: "fx", sub: "Exit", len: 48, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => add(lean(X, Y, 0.25 * Math.sin(t * 0.9) * (1 - ease(t, 16, 26)), 1, 1.8), [0, (1 - Y) * ease(t, 24, 44) * 0.98]), tr: (t) => ({ op: 1 - ease(t, 40, 48) }) },
  { id: "jumpImplode", name: "Jump & Implode", cat: "fx", sub: "Exit", len: 34, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => add(squash(X, Y, -0.35 * bump(t, 0, 7) + 0.3 * bump(t, 6, 16)), collapse(X, Y, easeIn(t, 16, 30) * 0.98, 0, 0)), tr: (t) => ({ y: -0.9 * easeOut(t, 6, 16), op: 1 - ease(t, 28, 34) }) },
  { id: "slipOutL", name: "Slip Out L", cat: "fx", sub: "Exit", len: 30, lag: (X, Y) => up(Y) * 3,
    at: (t, X, Y) => add(lean(X, Y, 0.3 * bump(t, 0, 9) + 0.5 * ease(t, 8, 16), 1, 1.7), squash(X, Y, 0.12 * ease(t, 8, 16))), tr: (t) => ({ x: -1.6 * easeIn(t, 8, 30), op: 1 - ease(t, 24, 30) }) },
  { id: "suckedAwayL", name: "Sucked Away L", cat: "fx", sub: "Exit", len: 34, lag: (X) => (1 - X) * 3,
    at: (t, X, Y) => add(collapse(X, Y, easeIn(t, 4, 30) * 0.98, -1.4, 0), puff(X, Y, 0.2 * bump(t, 0, 6))), tr: (t) => ({ x: -0.4 * easeIn(t, 10, 34), op: 1 - ease(t, 28, 34) }) },
  { id: "squeezeExit", name: "Squeeze & Exit", cat: "fx", sub: "Exit", len: 32, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => add(squash(X, Y, -0.3 * bump(t, 0, 9) + 0.6 * ease(t, 8, 18)), taper(X, Y, -0.3 * ease(t, 8, 18), 1)), tr: (t) => ({ y: -2.4 * easeIn(t, 16, 32), op: 1 - ease(t, 26, 32) }) },
  { id: "jiggleWithdraw", name: "Jiggle & Withdraw", cat: "fx", sub: "Exit", len: 44, lag: (X, Y) => up(Y) * 2,
    at: (t, X, Y) => add(squash(X, Y, 0.15 * Math.sin(t * 1.3) * (1 - ease(t, 14, 22))), collapse(X, Y, easeIn(t, 20, 40) * 0.98, 0, 1)), tr: (t) => ({ op: 1 - ease(t, 38, 44) }) },
  // ---- Special Effects · Effect ----
  { id: "breeze", name: "Breeze", cat: "fx", sub: "Effect", len: 72, loop: true, lag: (X, Y) => up(Y) * 6, at: (t, X, Y) => add(lean(X, Y, 0.14 * loopS(t, 72), 1, 1.8), wave(X, Y, 0.05, t / 36)) },
  { id: "cheer", name: "Cheer", cat: "fx", sub: "Effect", len: 36, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = t < 10 ? easeOut(t, 0, 10) : spring(t, 10, 2.2, 4.5); return add(squash(X, Y, 0.3 * k - 0.15 * bump(t, 0, 5)), taper(X, Y, 0.3 * k, 1, 2)); } },
  { id: "contract", name: "Contract", cat: "fx", sub: "Effect", len: 30, lag: (X, Y) => Math.hypot(X, Y), at: (t, X, Y) => puff(X, Y, t < 10 ? -0.4 * easeOut(t, 0, 10) : -0.4 * spring(t, 10, 2.4, 5), 0, 0, 1.3) },
  { id: "disturbed", name: "Disturbed", cat: "fx", sub: "Effect", len: 30, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(lean(X, Y, 0.18 * trem(t, 2.4) * (1 - ease(t, 4, 28)), 1, 1.5), squash(X, Y, -0.1 * bump(t, 0, 10))) },
  { id: "jiggleUD", name: "Jiggle Up & Down", cat: "fx", sub: "Effect", len: 20, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => squash(X, Y, 0.12 * loopS(t, 20)) },
  { id: "point", name: "Point", cat: "fx", sub: "Effect", len: 40, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = t < 10 ? easeOut(t, 0, 10) : t < 28 ? 1 + 0.08 * kick(t, 10, 2.5, 6) : 1 - ease(t, 28, 40); return add(lean(X, Y, 0.45 * k, 1, 2.2), taper(X, Y, -0.25 * k, 1, 2)); } },
  { id: "puffUp", name: "Puff Up", cat: "fx", sub: "Effect", len: 36, lag: (X, Y) => Math.hypot(X, Y), at: (t, X, Y) => puff(X, Y, t < 10 ? 0.45 * easeOut(t, 0, 10) : 0.45 * spring(t, 10, 2.2, 3.5), 0, 0, 1.1) },
  { id: "pulse", name: "Pulse", cat: "fx", sub: "Effect", len: 24, loop: true, lag: (X, Y) => Math.hypot(X, Y), at: (t, X, Y) => puff(X, Y, 0.18 * (0.5 - 0.5 * Math.cos((2 * PI * t) / 24)), 0, 0, 1.2) },
  { id: "sag", name: "Sag", cat: "fx", sub: "Effect", len: 44, lag: (X, Y) => up(Y) * 4, at: (t, X, Y) => { const k = bump(t, 0, 40); return add(squash(X, Y, -0.25 * k), taper(X, Y, -0.12 * k, 1), [0, 0.12 * k * up(Y) ** 2]); } },
  { id: "scared", name: "Scared", cat: "fx", sub: "Effect", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 6) * (1 - ease(t, 30, 40)); return add(squash(X, Y, -0.22 * k), taper(X, Y, -0.2 * k, 1), lean(X, Y, (-0.2 + 0.05 * trem(t, 3)) * k, 1, 1.5)); } },
  { id: "squeezeUp", name: "Squeeze Up", cat: "fx", sub: "Effect", len: 34, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = t < 12 ? ease(t, 0, 12) : spring(t, 12, 2, 4); return add(taper(X, Y, 0.4 * k, 1, 1.6), taper(X, Y, -0.3 * k, -1, 1.6), squash(X, Y, 0.18 * k)); } },
  { id: "squeeze", name: "Squeeze", cat: "fx", sub: "Effect", len: 30, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => squash(X, Y, t < 10 ? 0.4 * ease(t, 0, 10) : 0.4 * spring(t, 10, 2.4, 4.5)) },
  { id: "stretchTremble", name: "Stretch & Tremble", cat: "fx", sub: "Effect", len: 48, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 12) * (1 - ease(t, 38, 48)); return add(squash(X, Y, 0.35 * k), lean(X, Y, 0.06 * trem(t, 3.2) * k, 1, 1.2)); } },
  { id: "sway", name: "Sway", cat: "fx", sub: "Effect", len: 60, loop: true, lag: (X, Y) => up(Y) * 5, at: (t, X, Y) => lean(X, Y, 0.26 * loopS(t, 60), 1, 1.5) },
  { id: "throb", name: "Throb", cat: "fx", sub: "Effect", len: 30, loop: true, lag: (X, Y) => Math.hypot(X, Y), at: (t, X, Y) => { const b = Math.max(0, Math.sin((2 * PI * t) / 30)) ** 4 + 0.6 * Math.max(0, Math.sin((2 * PI * (t - 6)) / 30)) ** 6; return puff(X, Y, 0.2 * b, 0, 0, 1.1); } },
  { id: "turnAround", name: "Turn Around", cat: "fx", sub: "Effect", len: 30, lag: (X, Y) => up(Y), at: (t, X, Y) => squash(X, Y, 0.12 * bump(t, 0, 24)), tr: (t) => ({ sx: Math.cos(PI * ease(t, 2, 22)) }) },
  { id: "turnL", name: "Turn L", cat: "fx", sub: "Effect", len: 36, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = t < 12 ? ease(t, 0, 12) : t < 24 ? 1 : 1 - ease(t, 24, 36), u = (1 - X) / 2; return add([0.3 * k * u, -Y * 0.25 * k * u], lean(X, Y, -0.1 * k, 1, 2)); }, tr: (t) => ({ sx: 1 - 0.18 * (t < 12 ? ease(t, 0, 12) : t < 24 ? 1 : 1 - ease(t, 24, 36)) }) },
  { id: "wiggle", name: "Wiggle", cat: "fx", sub: "Effect", len: 24, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.2 * loopS(t, 24, 2), 1, 1.6), wave(X, Y, 0.06, t / 12)) },
  { id: "windL", name: "Wind L", cat: "fx", sub: "Effect", len: 48, loop: true, lag: (X, Y) => up(Y) * 4, at: (t, X, Y) => add(lean(X, Y, -0.32 - 0.07 * loopS(t, 48, 2), 1, 1.7), wave(X, Y, 0.05, t / 24)) },
  // ---- Perform & Interact · Move ----
  { id: "driftOff", name: "Drift Off", cat: "perform", sub: "Move", len: 72, lag: (X, Y) => up(Y) * 5, at: (t, X, Y) => add(lean(X, Y, 0.15 * Math.sin(t / 8), 1, 1.8), squash(X, Y, 0.08 * ease(t, 0, 20))), tr: (t) => ({ x: 0.35 * Math.sin(t / 12), y: -2 * easeIn(t, 0, 72), op: 1 - ease(t, 56, 72) }) },
  { id: "flapFast", name: "Flap Fast", cat: "perform", sub: "Move", len: 12, loop: true, lag: (X) => Math.abs(X) * 1.5, at: (t, X, Y) => { const w = loopS(t, 12); return add(wings(X, Y, 0.5 * w), squash(X, Y, -0.07 * w)); }, tr: (t) => ({ y: -0.08 * loopS(t, 12) - 0.1 }) },
  { id: "flop", name: "Flop", cat: "perform", sub: "Move", len: 40, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.9 * easeIn(t, 2, 16), 1, 1.4), t > 16 ? splat(X, Y, -0.3 * kick(t, 16, 2, 4) - 0.15, 1) : [0, 0]) },
  { id: "flutter", name: "Flutter", cat: "perform", sub: "Move", len: 16, loop: true, lag: (X) => Math.abs(X) * 2, at: (t, X, Y) => add(wings(X, Y, 0.3 * loopS(t, 16)), lean(X, Y, 0.05 * loopS(t, 16, 1), 1)), tr: (t) => ({ y: -0.06 * loopS(t, 16) }) },
  { id: "happyKicks", name: "Happy Kicks", cat: "perform", sub: "Move", len: 24, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, 0.12 * Math.abs(loopS(t, 24)) - 0.06), lean(X, Y, 0.18 * loopS(t, 24), 1, 2)), tr: (t) => ({ y: -0.15 * Math.abs(loopS(t, 24)) }) },
  hopF("hop2L", "Hop 2L", 1.3, 36), hopF("hop3E", "Hop 3E", 1.7, 42),
  leapF("leapL1S", "Leap L 1S", 1, 34), leapF("leapL2L", "Leap L 2L", 1.3, 40), leapF("leapL3E", "Leap L 3E", 1.7, 46),
  { ...leapF("leapSlowL", "Leap Slow L", 1.2, 60) },
  { id: "skipL", name: "Skip L", cat: "perform", sub: "Move", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, 0.15 * Math.sin((t / 20) * 2 * PI * 2) * (1 - ease(t, 34, 40))), lean(X, Y, -0.18 * bump(t, 0, 40), 1, 1.6)), tr: (t) => ({ x: -1.2 * ease(t, 0, 40), y: -0.35 * Math.abs(Math.sin((t / 20) * PI)) * (1 - ease(t, 36, 40)) }) },
  { id: "swim", name: "Swim", cat: "perform", sub: "Move", len: 48, lag: (X) => (X + 1) * 3, at: (t, X, Y) => [0, 0.14 * Math.sin(2 * PI * ((X + 1) / 2 * 0.8 - t / 24)) * (1 - X) / 2], tr: (t) => ({ x: -1.4 * (t / 48), y: 0.05 * Math.sin(t / 4) }) },
  { id: "waddle", name: "Waddle", cat: "perform", sub: "Move", len: 24, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(rot(X, Y, 9 * loopS(t, 24), 0, 1), squash(X, Y, 0.06 * Math.abs(loopS(t, 24)) - 0.03)) },
  { id: "wriggle", name: "Wriggle", cat: "perform", sub: "Move", len: 20, loop: true, lag: (X, Y) => up(Y) * 4, at: (t, X, Y) => wave(X, Y, 0.16, t / 20) },
  // ---- Perform & Interact · Perform ----
  { id: "bodySlam", name: "Body Slam", cat: "perform", sub: "Perform", len: 44, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, -0.3 * bump(t, 0, 8) + 0.3 * bump(t, 7, 18)), t > 20 ? splat(X, Y, -0.55 * kick(t, 20, 2, 4.5), 1) : [0, 0]), tr: (t) => ({ y: -1 * bump(t, 7, 21) ** 0.7 }) },
  { id: "bop", name: "Bop", cat: "perform", sub: "Perform", len: 24, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(squash(X, Y, -0.1 * Math.max(0, Math.sin((2 * PI * t) / 12))), lean(X, Y, 0.08 * loopS(t, 24), 1, 2)) },
  { id: "cheerL", name: "Cheer L", cat: "perform", sub: "Perform", len: 40, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = t < 12 ? easeOut(t, 0, 12) : spring(t, 12, 2, 4); return add(lean(X, Y, -0.35 * k, 1, 2), squash(X, Y, 0.2 * k), taper(X, Y, 0.25 * k, 1, 2)); } },
  { id: "impatient", name: "Impatient", cat: "perform", sub: "Perform", len: 32, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, -0.07 * Math.max(0, Math.sin((2 * PI * t) / 8)) ** 2), lean(X, Y, 0.05 * loopS(t, 32), 1, 2)) },
  { id: "peepL", name: "Peep L", cat: "perform", sub: "Perform", len: 48, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = t < 12 ? easeOut(t, 0, 12) : t < 34 ? 1 + 0.06 * Math.sin(t / 3) : 1 - ease(t, 34, 48); return add(lean(X, Y, -0.6 * k, 1, 2.4), taper(X, Y, -0.1 * k, 1)); } },
  { id: "puffL", name: "Puff L", cat: "perform", sub: "Perform", len: 36, lag: (X) => (1 - X) * 2, at: (t, X, Y) => puff(X, Y, t < 10 ? 0.45 * easeOut(t, 0, 10) : 0.45 * spring(t, 10, 2.2, 4), -0.55, -0.1, 0.7) },
  { id: "rise", name: "Rise", cat: "perform", sub: "Perform", len: 44, lag: (X, Y) => up(Y) * 4, at: (t, X, Y) => squash(X, Y, -0.3 * (1 - easeOut(t, 0, 26)) + (t > 26 ? 0.12 * kick(t, 26, 2, 4) : 0.12 * bump(t, 18, 30))) },
  { id: "rollUp", name: "Roll Up", cat: "perform", sub: "Perform", len: 44, lag: (X, Y) => Math.hypot(X, Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 16) * (1 - ease(t, 32, 44)); return add(collapse(X, Y, 0.35 * k, 0, 0.2), puff(X, Y, 0.2 * k)); }, tr: (t) => ({ rot: 360 * ease(t, 8, 32) }) },
  { id: "shiftL", name: "Shift L", cat: "perform", sub: "Perform", len: 30, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, -0.22 * (t < 12 ? ease(t, 0, 12) : spring(t, 12, 1.8, 3.5)), 1, 1.8), squash(X, Y, -0.06 * bump(t, 0, 14))), tr: (t) => ({ x: -0.15 * ease(t, 0, 14) }) },
  shoveF("shoveL1S", "Shove L 1S", 1, 30), shoveF("shoveL2L", "Shove L 2L", 1.3, 36), shoveF("shoveL3E", "Shove L 3E", 1.7, 42),
  { id: "smothered", name: "Smothered", cat: "perform", sub: "Perform", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(splat(X, Y, -0.32 * Math.abs(Math.sin(t / 4)) * (1 - ease(t, 30, 40))), lean(X, Y, 0.05 * trem(t, 2), 1)) },
  { id: "stroll", name: "Stroll", cat: "perform", sub: "Perform", len: 48, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(squash(X, Y, 0.05 * Math.sin((2 * PI * t) / 12)), lean(X, Y, -0.08, 1, 2)), tr: (t) => ({ x: -1.2 * (t / 48), y: -0.04 * Math.abs(Math.sin((PI * t) / 12)) }) },
  { id: "topple", name: "Topple", cat: "perform", sub: "Perform", len: 44, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(rot(X, Y, 88 * easeIn(t, 4, 22), 1, 1), lean(X, Y, -0.15 * bump(t, 0, 6), 1), t > 22 ? squash(X, Y, -0.2 * kick(t, 22, 2.2, 5)) : [0, 0]) },
  { id: "tornado", name: "Tornado", cat: "perform", sub: "Perform", len: 36, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(twist(X, Y, 30 * loopS(t, 36)), taper(X, Y, 0.25, 1, 1.5), wave(X, Y, 0.1, t / 18)) },
  { id: "weep", name: "Weep", cat: "perform", sub: "Perform", len: 48, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(squash(X, Y, -0.1 + 0.05 * Math.sin((2 * PI * t) / 12)), taper(X, Y, -0.12, 1), lean(X, Y, 0.04 * Math.sin((2 * PI * t) / 6), 1)) },
  { id: "wobble", name: "Wobble", cat: "perform", sub: "Perform", len: 40, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.35 * kick(t, 2, 1.6, 3), 1, 1.6), squash(X, Y, 0.1 * kick(t, 2, 3.2, 3))) },
  // ---- Perform & Interact · Interactive ----
  { id: "blownL", name: "Blown L", cat: "perform", sub: "Interactive", len: 44, lag: (X, Y) => up(Y) * 4, at: (t, X, Y) => { const k = t < 14 ? easeOut(t, 0, 14) : t < 30 ? 1 : spring(t, 30, 2, 4); return add(lean(X, Y, -0.55 * k + 0.05 * Math.sin(t * 1.4) * k, 1, 1.8), wave(X, Y, 0.05 * k, t / 10)); } },
  { id: "cower", name: "Cower", cat: "perform", sub: "Interactive", len: 44, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 8) * (1 - ease(t, 32, 44)); return add(squash(X, Y, -0.35 * k), taper(X, Y, -0.15 * k, 1), lean(X, Y, 0.04 * trem(t, 3.4) * k, 1)); } },
  { id: "erupt", name: "Erupt", cat: "perform", sub: "Interactive", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = t < 12 ? easeIn(t, 2, 12) : spring(t, 12, 2.2, 4); return add(squash(X, Y, -0.2 * bump(t, 0, 6) + 0.45 * k), taper(X, Y, 0.45 * k, 1, 2.5), puff(X, Y, 0.2 * k, 0, -0.6, 0.6)); } },
  { id: "knockL", name: "Knock L", cat: "perform", sub: "Interactive", len: 32, lag: (X) => (X + 1) * 2, at: (t, X, Y) => { const k = t < 2 ? easeOut(t, 0, 2) : kick(t, 2, 2.8, 5.5); return add(dent(X, Y, 0.5 * k, -1, -0.4), lean(X, Y, 0.25 * k, 1, 1.5)); } },
  { id: "knockedUp", name: "Knocked Up", cat: "perform", sub: "Interactive", len: 40, lag: (X, Y) => up(Y, -1) * 2, at: (t, X, Y) => add(squash(X, Y, 0.35 * bump(t, 0, 14) - (t > 22 ? 0.35 * kick(t, 22, 2.2, 5) : 0)), dent(X, Y, 0.3 * bump(t, 0, 6), 0, 1)), tr: (t) => ({ y: -1 * bump(t, 0, 22) ** 0.8 }) },
  { id: "lookL", name: "Look L", cat: "perform", sub: "Interactive", len: 48, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = t < 10 ? easeOut(t, 0, 10) : t < 34 ? 1 : 1 - ease(t, 34, 48), u = (1 - X) / 2; return add(lean(X, Y, -0.22 * k, 1, 2.6), [0.18 * k * u * up(Y), 0]); } },
  { id: "nudgedL", name: "Nudged L", cat: "perform", sub: "Interactive", len: 28, lag: (X) => (X + 1) * 1.5, at: (t, X, Y) => lean(X, Y, 0.22 * (t < 3 ? easeOut(t, 0, 3) : kick(t, 3, 2.2, 5)), 1, 1.4), tr: (t) => ({ x: 0.08 * easeOut(t, 0, 8) }) },
  { id: "pullL", name: "Pull L", cat: "perform", sub: "Interactive", len: 40, lag: (X) => (X + 1) * 2.5, at: (t, X, Y) => { const k = t < 14 ? ease(t, 0, 14) : spring(t, 14, 1.8, 3.5); return add(lean(X, Y, -0.45 * k, 1, 1.4), squash(X, Y, 0.15 * k, 1), taper(X, Y, -0.15 * k, 1)); } },
  { id: "reboundL", name: "Rebound L", cat: "perform", sub: "Interactive", len: 34, lag: (X) => (X + 1) * 2, at: (t, X, Y) => { const k = t < 4 ? easeIn(t, 0, 4) : kick(t, 4, 2.4, 5); return add([(1 - X) / 2 * 0.0 - (X + 1) * 0.12 * k * -1, 0], squash(X, Y, 0.2 * k)); }, tr: (t) => ({ x: -0.15 * bump(t, 0, 4) + 0.3 * easeOut(t, 4, 16) }) },
  { id: "screamL", name: "Scream L", cat: "perform", sub: "Interactive", len: 48, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 8) * (1 - ease(t, 36, 48)); return add(taper(X, Y, 0.5 * k, 1, 2.2), squash(X, Y, 0.25 * k), lean(X, Y, -0.25 * k + 0.05 * trem(t, 3.4) * k, 1, 2)); } },
  { id: "stabL", name: "Stab L", cat: "perform", sub: "Interactive", len: 30, lag: (X) => (X + 1) * 2, at: (t, X, Y) => { const k = t < 2 ? easeOut(t, 0, 2) : kick(t, 2, 3, 6); return add(dent(X, Y, 0.85 * k, -1, 0), lean(X, Y, 0.18 * k, 1)); } },
  { id: "wobbleI", name: "Wobble", cat: "perform", sub: "Interactive", len: 36, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, 0.2 * kick(t, 0, 2.6, 3.5)), lean(X, Y, 0.15 * kick(t, 0, 1.9, 3.5), 1, 1.4)) },
  { id: "yell", name: "Yell", cat: "perform", sub: "Interactive", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = easeOut(t, 0, 6) * (1 - ease(t, 30, 40)); return add(taper(X, Y, 0.45 * k, 1, 2), squash(X, Y, 0.2 * k - 0.12 * bump(t, 0, 4)), puff(X, Y, 0.05 * trem(t, 3) * k, 0, -0.5, 0.6)); } },
  // ---- Combination ----
  { id: "alarmed", name: "Alarmed", cat: "combo", sub: "Combination", len: 44, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => { const k = t < 6 ? easeOut(t, 0, 6) : 1 - ease(t, 30, 44); return add(squash(X, Y, 0.35 * k), lean(X, Y, -0.2 * k + 0.04 * trem(t, 3.3) * k, 1, 1.6), taper(X, Y, 0.2 * k, 1)); }, tr: (t) => ({ y: -0.25 * bump(t, 0, 12), x: 0.1 * easeOut(t, 0, 10) }) },
  { id: "attack", name: "Attack", cat: "combo", sub: "Combination", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(lean(X, Y, -0.3 * bump(t, 0, 14) + 0.6 * (t < 14 ? 0 : settle(t, 20, 1, 1.8, 3.5)), 1, 1.6), squash(X, Y, -0.2 * bump(t, 0, 14) + 0.15 * bump(t, 14, 24))), tr: (t) => ({ x: 0.3 * easeOut(t, 14, 22) - 0.3 * ease(t, 28, 40) }) },
  { id: "chatty", name: "Chatty", cat: "combo", sub: "Combination", len: 24, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(taper(X, Y, 0.12 * Math.max(0, Math.sin((2 * PI * t) / 6)), 1, 2.5), lean(X, Y, 0.06 * loopS(t, 24), 1, 2)) },
  { id: "cheerfulDance", name: "Cheerful Dance", cat: "combo", sub: "Combination", len: 32, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.22 * loopS(t, 32), 1, 1.8), squash(X, Y, 0.12 * Math.abs(loopS(t, 32, 2)) - 0.06)), tr: (t) => ({ y: -0.12 * Math.abs(loopS(t, 32, 2)) }) },
  { id: "faint", name: "Faint", cat: "combo", sub: "Combination", len: 56, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.12 * Math.sin(t / 3) * (1 - ease(t, 10, 18)), 1, 1.6), rot(X, Y, -85 * easeIn(t, 16, 32), -1, 1), melt(X, Y, 0.25 * ease(t, 14, 30)), t > 32 ? squash(X, Y, -0.15 * kick(t, 32, 2, 4)) : [0, 0]) },
  { id: "gracefulDance", name: "Graceful Dance", cat: "combo", sub: "Combination", len: 72, loop: true, lag: (X, Y) => up(Y) * 6, at: (t, X, Y) => add(lean(X, Y, 0.2 * loopS(t, 72), 1, 1.8), wave(X, Y, 0.07, t / 36), twist(X, Y, 8 * loopS(t, 72, 2))) },
  { id: "jumpGlideC", name: "Jump & Glide", cat: "combo", sub: "Combination", len: 60, lag: (X) => Math.abs(X) * 3, at: (t, X, Y) => add(squash(X, Y, -0.3 * bump(t, 0, 8) + 0.2 * bump(t, 7, 16)), wings(X, Y, 0.35 * ease(t, 14, 22) * (1 - ease(t, 48, 56)) * (1 + 0.2 * Math.sin(t / 3)))), tr: (t) => ({ y: -0.9 * easeOut(t, 6, 18) * (1 - ease(t, 40, 60)), x: -0.8 * ease(t, 10, 60) }) },
  { id: "panic", name: "Panic", cat: "combo", sub: "Combination", len: 32, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(lean(X, Y, 0.25 * loopS(t, 32, 4), 1, 1.5), squash(X, Y, 0.15 * loopS(t, 32, 3)), taper(X, Y, 0.15 * loopS(t, 32, 2), 1)) },
  { id: "poked", name: "Poked", cat: "combo", sub: "Combination", len: 36, lag: (X) => (1 - X) * 2, at: (t, X, Y) => add(dent(X, Y, 0.5 * (t < 2 ? easeOut(t, 0, 2) : kick(t, 2, 2.8, 5)), 1, 0), squash(X, Y, 0.3 * bump(t, 2, 14))), tr: (t) => ({ y: -0.35 * bump(t, 2, 16) }) },
  { id: "provoke", name: "Provoke", cat: "combo", sub: "Combination", len: 40, loop: true, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => add(lean(X, Y, 0.3 * Math.max(0, loopS(t, 40)) - 0.1 * Math.max(0, -loopS(t, 40)), 1, 2), taper(X, Y, 0.1 * Math.max(0, loopS(t, 40)), 1)) },
  { id: "rant", name: "Rant", cat: "combo", sub: "Combination", len: 36, loop: true, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(taper(X, Y, 0.2 + 0.1 * loopS(t, 36, 3), 1, 2), lean(X, Y, 0.15 * loopS(t, 36, 2), 1, 2), squash(X, Y, 0.08 * loopS(t, 36, 4))) },
  { id: "search", name: "Search", cat: "combo", sub: "Combination", len: 72, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = -ease(t, 0, 12) * (1 - ease(t, 22, 36)) + ease(t, 30, 44) * (1 - ease(t, 56, 70)); return add(lean(X, Y, 0.35 * k, 1, 2.6), [0.12 * k * (1 + X) / 2 * up(Y), 0]); } },
  { id: "weepC", name: "Weep", cat: "combo", sub: "Combination", len: 64, lag: (X, Y) => up(Y) * 3, at: (t, X, Y) => { const k = ease(t, 0, 16); return add(squash(X, Y, (-0.15 + 0.06 * Math.sin(t / 2)) * k), taper(X, Y, -0.15 * k, 1), lean(X, Y, 0.12 * k, 1, 2.5)); } },
  { id: "shiver", name: "Shiver", cat: "combo", sub: "Combination", len: 24, loop: true, lag: (X, Y) => up(Y), at: (t, X, Y) => add(lean(X, Y, 0.06 * loopS(t, 24, 6), 1, 1.2), squash(X, Y, -0.08 + 0.03 * loopS(t, 24, 4))) },
  // ---- Transform (they move the object too) ----
  { id: "cheerJump", name: "Cheer & Jump", cat: "transform", sub: "Transform", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, -0.35 * bump(t, 0, 8) + 0.3 * bump(t, 7, 22) - (t > 22 ? 0.35 * kick(t, 22, 2.4, 5) : 0)), taper(X, Y, 0.35 * bump(t, 6, 24), 1, 2)), tr: (t) => ({ y: -1.2 * bump(t, 7, 22) ** 0.8 }) },
  { id: "crawl", name: "Crawl", cat: "transform", sub: "Transform", len: 64, lag: (X) => (X + 1) * 3, at: (t, X, Y) => add(squash(X, Y, -0.25), [0, -0.12 * Math.max(0, Math.sin(2 * PI * ((1 - X) / 2 - t / 16)))]), tr: (t) => ({ x: -1.2 * (t / 64) }) },
  { id: "drift", name: "Drift", cat: "transform", sub: "Transform", len: 72, lag: (X, Y) => up(Y) * 5, at: (t, X, Y) => lean(X, Y, 0.12 * Math.sin(t / 9), 1, 1.8), tr: (t) => ({ x: -1.4 * ease(t, 0, 72), y: -0.15 * Math.sin(t / 12) }) },
  { id: "fly", name: "Fly", cat: "transform", sub: "Transform", len: 48, lag: (X) => Math.abs(X) * 2, at: (t, X, Y) => add(wings(X, Y, 0.45 * Math.sin((2 * PI * t) / 16)), lean(X, Y, -0.12, 1, 1.5)), tr: (t) => ({ x: -1.5 * (t / 48), y: -0.4 * ease(t, 0, 24) - 0.08 * Math.sin((2 * PI * t) / 16) }) },
  { id: "flyFast", name: "Fly Fast", cat: "transform", sub: "Transform", len: 36, lag: (X) => Math.abs(X) * 1.5, at: (t, X, Y) => add(wings(X, Y, 0.4 * Math.sin((2 * PI * t) / 8)), lean(X, Y, -0.25, 1, 1.4), squash(X, Y, 0.1)), tr: (t) => ({ x: -2.4 * (t / 36), y: -0.3 * ease(t, 0, 16) - 0.05 * Math.sin((2 * PI * t) / 8) }) },
  { id: "flySlow", name: "Fly Slow", cat: "transform", sub: "Transform", len: 72, lag: (X) => Math.abs(X) * 3, at: (t, X, Y) => add(wings(X, Y, 0.55 * Math.sin((2 * PI * t) / 24)), squash(X, Y, -0.06 * Math.sin((2 * PI * t) / 24))), tr: (t) => ({ x: -1.2 * (t / 72), y: -0.4 * ease(t, 0, 36) - 0.14 * Math.sin((2 * PI * t) / 24) }) },
  { id: "hover", name: "Hover", cat: "transform", sub: "Transform", len: 48, loop: true, lag: (X, Y) => up(Y, -1) * 3, at: (t, X, Y) => squash(X, Y, 0.06 * loopS(t, 48), -1), tr: (t) => ({ y: -0.3 - 0.12 * loopS(t, 48) }) },
  { id: "jumpGlide", name: "Jump & Glide", cat: "transform", sub: "Transform", len: 60, lag: (X) => Math.abs(X) * 3, at: (t, X, Y) => add(squash(X, Y, -0.3 * bump(t, 0, 8) + 0.2 * bump(t, 7, 16) - (t > 52 ? 0.25 * kick(t, 52, 2.2, 5) : 0)), wings(X, Y, 0.3 * ease(t, 12, 20) * (1 - ease(t, 44, 52)))), tr: (t) => ({ x: -1.6 * ease(t, 6, 52), y: -1 * Math.sin(PI * lin(t, 6, 52)) }) },
  { id: "jumpL", name: "Jump L", cat: "transform", sub: "Transform", len: 40, lag: (X, Y) => up(Y) * 2, at: (t, X, Y) => add(squash(X, Y, -0.35 * bump(t, 0, 8) + 0.25 * bump(t, 7, 26) - (t > 26 ? 0.35 * kick(t, 26, 2.4, 5) : 0)), lean(X, Y, -0.2 * bump(t, 6, 28), 1, 1.6)), tr: (t) => ({ x: -1.2 * ease(t, 7, 26), y: -1.1 * Math.sin(PI * lin(t, 7, 26)) }) },
];
// ---------------- sampling a clip into keys ----------------
const mirrorDef = (d: ClipDef, id: string, name: string): ClipDef => ({ ...d, id, name, lag: d.lag ? (X, Y) => d.lag!(-X, Y) : undefined,
  at: (t, X, Y) => { const v = d.at(t, -X, Y); return [-v[0], v[1]]; }, tr: d.tr ? (t) => { const q = d.tr!(t); return { ...q, ...(q.x !== undefined ? { x: -q.x } : {}), ...(q.rot !== undefined ? { rot: -q.rot } : {}) }; } : undefined });
const MIRRORS: [string, string, string][] = [["bendReboundL", "bendReboundR", "Bend & Rebound R"], ["hitL", "hitR", "Hit R"],
  ...([["cautious", "Cautious"], ["reveal", "Reveal"], ["showUp", "Show Up"], ["shy", "Shy"], ["hide", "Hide"], ["slipOut", "Slip Out"], ["suckedAway", "Sucked Away"], ["turn", "Turn"], ["wind", "Wind"],
    ["leapSlow", "Leap Slow"], ["skip", "Skip"], ["cheer", "Cheer"], ["peep", "Peep"], ["puff", "Puff"], ["shift", "Shift"], ["blown", "Blown"], ["knock", "Knock"], ["look", "Look"], ["nudged", "Nudged"],
    ["pull", "Pull"], ["rebound", "Rebound"], ["scream", "Scream"], ["stab", "Stab"], ["jump", "Jump"]] as [string, string][]).map(([a, n]): [string, string, string] => [a + "L", a + "R", n + " R"]),
  ...["1S", "2L", "3E"].flatMap((v): [string, string, string][] => [["leapL" + v, "leapR" + v, "Leap R " + v], ["shoveL" + v, "shoveR" + v, "Shove R " + v]])];
export const CLIPS: ClipDef[] = (() => { const out: ClipDef[] = []; for (const d of [...DEFS, ...DEFS2]) { out.push(d); const m = MIRRORS.find((q) => q[0] === d.id); if (m) out.push(mirrorDef(d, m[1], m[2])); } return out; })();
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

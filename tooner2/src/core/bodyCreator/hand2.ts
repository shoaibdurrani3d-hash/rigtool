// Character Creator: hands of any shape (H1). The hand is a little 3D model built from its sliders: a palm (round at the wrist, flatter
// toward the knuckles), 2-4 fingers and a thumb, each a capsule in 3D (finger length / thickness / spread / curl, thumb size), with the
// tips round .. pointed and claws. Every view projects that model (an orthographic capsule is exactly a 2D capsule), so the hand turns
// correctly at ANY angle and with any shape, and every piece keeps its number of points in every view (the rig morphs between views).
// It is drawn the classic cartoon way: an ink stroke round every piece first, the skin of all the pieces on top (one shape, so they
// merge: only the outer border shows, no line where a finger meets the palm), then detail lines: the line between two fingers that touch
// or overlap (from the nearer one, blended by depth, so it never jumps) and the thumb's edge where it lies over the palm. A detail line
// that should not show shrinks to a point (draws nothing). The palm's ink is open at the wrist (no line across the wrist) and its width
// there matches the arm's, so the arm's lines run straight into the hand.
import { prj, type V3 } from "./geom3";
import type { BodyParams, HandParams } from "./params";
import { HAND0 } from "./params";
import type { StandIn } from "./standin";
import type { P2 } from "./shape2";

type V = [number, number, number];      // hand frame: t across (thumb side +), b out of the back of the hand (+), y down the hand
const HD: HandParams = { ...HAND0, fingers: 4, size: 0.4 };
const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]], sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const mul = (a: P2, k: number): P2 => [a[0] * k, a[1] * k], dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const mixP = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const nrm3 = (v: V): V => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const area = (P: P2[]) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/** every slider of the hand, filled in from HAND0 (bodies saved before H1 have only fingers + size) */
export function handParams(P: BodyParams): HandParams { return { ...HAND0, ...P.hand }; }
/** finger lengths from the first finger (next to the thumb) to the little finger (middle longest) */
const LEN: Record<number, number[]> = { 2: [1, 0.88], 3: [0.94, 1, 0.84], 4: [0.9, 1, 0.94, 0.76] };

/** a 2D capsule from k to t (radius r), tip at t shaped: tip 0 round .. 1 pointed, claw = nail length in radii. Always 44 points, in one
 *  turning direction (base arc, side, tip arc, side) */
function capsule2(k: P2, t: P2, r: number, tip: number, claw: number): P2[] {
  let a = sub(t, k); const L = Math.hypot(a[0], a[1]); a = L > 1e-9 ? mul(a, 1 / L) : [0, 1];
  const n: P2 = [a[1], -a[0]], out: P2[] = [];
  for (let i = 0; i <= 10; i++) { const ph = Math.PI * (i / 10); out.push(add(k, add(mul(n, r * Math.cos(ph)), mul(a, -r * Math.sin(ph))))); }      // base: +n round the back to -n
  for (let i = 1; i <= 5; i++) out.push(add(mixP(k, t, i / 6), mul(n, -r)));
  for (let i = 0; i <= 22; i++) {
    const ph = Math.PI * (i / 22), c = -Math.cos(ph), s = Math.sin(ph);      // -n round the tip to +n
    const round = add(t, add(mul(n, r * c), mul(a, r * s)));
    const pointed = add(t, add(mul(n, r * c), mul(a, r * 1.7 * (1 - Math.abs(c)))));
    let p = mixP(round, pointed, tip);
    const bump = Math.max(0, 1 - Math.abs(ph - Math.PI / 2) / 0.85); if (claw > 0 && bump > 0) p = add(p, mul(a, claw * r * Math.pow(bump, 1.6)));
    out.push(p);
  }
  for (let i = 5; i >= 1; i--) out.push(add(mixP(k, t, i / 6), mul(n, r)));
  return out;
}
export interface HandLook { palm: P2[]; digits: P2[][]; lines: P2[][] }
/** the hand seen at turn psi (deg: 0 from the thumb side, 90 the back, 180 the little-finger side, 270 the palm), in hand units
 *  (wrist at y = 0, x across, half the wrist = 0.16). palm = open outline from one wrist corner to the other; digits = closed outlines
 *  (fingers, then the thumb); lines = the finger gaps (always 3) and the thumb's edge */
export function handLook(psi: number, h: HandParams = HD): HandLook {
  const ps = (psi * Math.PI) / 180, R = { t: Math.sin(ps), b: -Math.cos(ps) }, W = { t: Math.cos(ps), b: Math.sin(ps) };
  const X = (p: V) => p[0] * R.t + p[1] * R.b, D = (p: V) => p[0] * W.t + p[1] * W.b, to2 = (p: V): P2 => [X(p), p[2]];
  const nF = h.fingers - 1, hw = 0.19 * h.palmW, hd = 0.085 * Math.sqrt(h.palmW), pl = 0.44 * h.palmL, sp = (2 * hw) / nF;
  const r = clamp(sp * 0.5 * h.fingerW, 0.014, 0.16), fl = 0.36 * h.fingerL, claw = h.claw * 2.4;
  // palm: a round section at the wrist (the arm's width in every view) becoming the flat palm; seen from psi its half width is e(y)
  const e = (y: number) => { const k = sstep(0, 0.22, y), hT = 0.16 + (hw - 0.16) * k, hB = 0.16 + (hd - 0.16) * k; return Math.hypot(hT * R.t, hB * R.b); };
  const eb = e(pl), rc = Math.min(0.07, eb * 0.9), palm: P2[] = [];
  for (let i = 0; i <= 10; i++) { const y = ((pl - rc) * i) / 10; palm.push([-e(y), y]); }
  for (let i = 1; i <= 5; i++) { const a = (Math.PI / 2) * (i / 5); palm.push([-eb + rc - rc * Math.cos(a), pl - rc + rc * Math.sin(a)]); }
  for (let i = 1; i <= 4; i++) palm.push([-eb + rc + ((2 * (eb - rc)) * i) / 5, pl]);
  for (let i = 0; i <= 4; i++) { const a = (Math.PI / 2) * (1 - i / 5); palm.push([eb - rc + rc * Math.cos(a), pl - rc + rc * Math.sin(a)]); }
  for (let i = 10; i >= 0; i--) { const y = ((pl - rc) * i) / 10; palm.push([e(y), y]); }
  // fingers (first finger at the thumb side) and the thumb, as 3D capsules: base centre, tip centre, radius
  // a relaxed hand: each finger curls a little more than the one before it (seen from the side they fan out, not one thin finger)
  const F = Array.from({ length: nF }, (_, fi) => {
    const curl = ((14 + (fi * 16) / Math.max(1, nF - 1) + 92 * (h.curl ?? 0)) * Math.PI) / 180, a = (((nF - 1) / 2 - fi) * h.spread * 16 * Math.PI) / 180, d = nrm3([Math.sin(a), -Math.sin(curl), Math.cos(a) * Math.cos(curl)]);
    const K: V = [hw - sp / 2 - fi * sp, hd * 0.15, pl - r * 0.9], L = fl * LEN[nF][fi] * (1 - 0.42 * (h.curl ?? 0)), T: V = [K[0] + d[0] * (L - r), K[1] + d[1] * (L - r), K[2] + d[2] * (L - r)];
    return { K, T, r };
  });
  const tr = clamp(0.06 * h.fingerW * Math.sqrt(h.thumb), 0.022, 0.13), tL = 0.27 * h.thumb, cu = h.curl ?? 0, td = nrm3([0.45 - 1.15 * cu, -0.55 - 0.35 * cu, 0.7 - 0.3 * cu]);
  const tK: V = [hw * 0.72, -hd * 0.45, pl * 0.42], tT: V = [tK[0] + td[0] * (tL - tr), tK[1] + td[1] * (tL - tr), tK[2] + td[2] * (tL - tr)];
  const caps = [...F, { K: tK, T: tT, r: tr }];
  let digits = caps.map((c) => capsule2(to2(c.K), to2(c.T), c.r, h.tip, claw));
  if (Math.sign(area(digits[0])) !== Math.sign(area(palm))) digits = digits.map((q) => q.slice().reverse());      // one turning direction for all (they merge)
  // finger gaps: the side of the nearer finger that faces its neighbour, from where it leaves the palm (split 1) or near the tip (split 0)
  const lines: P2[][] = [];
  const side = (c: (typeof F)[0], other: (typeof F)[0]): P2[] => {
    const k = to2(c.K), t = to2(c.T); let a = sub(t, k); const L = Math.hypot(a[0], a[1]) || 1; a = mul(a, 1 / L);
    const n: P2 = [a[1], -a[0]], om = mixP(to2(other.K), to2(other.T), 0.5), cm = mixP(k, t, 0.5), sg = clamp(dot(sub(om, cm), n) / (0.3 * Math.max(c.r, 0.04)), -1, 1);      // which side faces it (blended when they line up: no jump)
    const u0 = clamp((pl + 0.01 - k[1]) / Math.max(1e-6, t[1] - k[1]), 0, 0.8), us = 0.75 + (u0 - 0.75) * h.split, pts: P2[] = [];
    for (let i = 0; i < 8; i++) pts.push(add(mixP(k, t, us + ((0.97 - us) * i) / 7), mul(n, sg * c.r)));      // stops where the tip starts to round (no knot at the tips)
    return pts;
  };
  for (let j = 0; j < 3; j++) {
    if (j >= nF - 1) { const p = palm[palm.length - 1]; lines.push(Array.from({ length: 8 }, () => [p[0], p[1]] as P2)); continue; }
    const A = F[j], B = F[j + 1], la = side(A, B), lb = side(B, A);
    const w = sstep(-0.015, 0.015, D(mixV(B.K, B.T)) - D(mixV(A.K, A.T)));      // B nearer -> B's side
    const ma = mixP(to2(A.K), to2(A.T), 0.5), mb = mixP(to2(B.K), to2(B.T), 0.5), ov = 2 * r - Math.abs(ma[0] - mb[0]);
    const rw = Math.max(r, 0.04), vis = sstep(-0.7 * rw, 0.25 * rw, ov) * (1 - sstep(0.5 * rw, 1.2 * rw, ov)) * sstep(0, 0.25, h.split);      // ramps never narrower than a normal finger
    const ln = la.map((p, i) => mixP(p, lb[i], w)), end = ln[ln.length - 1], len = Math.hypot(ln[0][0] - end[0], ln[0][1] - end[1]);
    const k = vis * sstep(0.0, 0.09, vis * len); lines.push(ln.map((p) => mixP(end, p, k)));      // a line too short to read goes on (no dots)
  }
  // the thumb's edge, where the thumb lies in front of the palm
  { const k = to2(tK), t = to2(tT), U = capsule2(k, t, tr, h.tip, claw).slice(13, 43);
    const vis = sstep(0.0, 0.12, D(mixV(tK, tT))), apex = U[15];      // in front: its whole edge (where it sticks out it lies on its own outline)
    const pick = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 29].map((i) => U[i]);
    const tl = Math.hypot(pick[0][0] - apex[0], pick[0][1] - apex[1]), kt = vis * sstep(0.0, 0.09, vis * tl); lines.push(pick.map((p) => mixP(apex, p, kt))); }
  return { palm, digits, lines };
}
const mixV = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

export interface HandDrawing {
  ink: P2[][];         // open paths: the palm (open at the wrist) and every digit (closed by repeating its first point); stroke 2 x line width, under the skin
  fill: P2[][];        // closed: palm, fingers, thumb (one shape: they merge)
  wrist: P2[];         // a patch at the wrist in the arm's colour, over the ends of the palm's ink (no blob where it stops); the palm's skin goes over it
  lines: P2[][];       // detail lines (finger gaps, thumb), on top
}
/** the hand of side s in view th (screen units, unmirrored like drawView). inset: the skin stops this far inside the arm's edge at the
 *  wrist (the rig's arm line sits on its edge: half a line width), so the hand's ink border lines up with the arm's line */
export function handDrawing(P: BodyParams, S: StandIn, s: "R" | "L", th: number, inset = 0): HandDrawing {
  const c = S.arms[s], sd = s === "R" ? -1 : 1, W3 = c.pts[4], D3 = c.dir, w = prj(W3, th), e = prj([W3[0] + D3[0], W3[1] + D3[1], W3[2] + D3[2]] as V3, th);
  let dx = e.x - w.x, dy = e.y - w.y; const fl = Math.hypot(dx, dy); if (fl < 1e-6) { dx = 0; dy = 1; } else { dx /= fl; dy /= fl; }
  const h = handParams(P), fore = Math.max(0.45, Math.min(1, fl)), Lh = h.size * S.hh * 1.15 * fore, Wh = h.size * S.hh * 1.15;
  // a relaxed hanging hand is turned ~35 deg palm-back: from the front you see the thumb AND some knuckles (not a thin profile)
  const psi = (Math.atan2(-sd * Math.sin((th * Math.PI) / 180), Math.cos((th * Math.PI) / 180)) * 180) / Math.PI + 35, mir = -sd;
  const wristHalf = Math.max(0.5, c.w[4] / 2 - inset), L = handLook(psi, h);
  const at = (p: P2): P2 => {      // near the wrist the width blends to the arm's wrist, so the arm's outline runs into the hand's
    const k = sstep(0, 0.22, p[1]), sx = (wristHalf / 0.16) * (1 - k) + Wh * k, x = p[0] * sx * mir, y = p[1] * Lh;
    return [w.x + dy * x + dx * y, w.y - dx * x + dy * y];
  };
  const palm = L.palm.map(at), digits = L.digits.map((q) => q.map(at)), ow = P.style.ow;
  const a = palm[0], b = palm[palm.length - 1], up: P2 = [-dx, -dy], q = Math.max(1, ow * 1.6);
  const dn = mul(up, -Math.max(0.5, ow * 0.6));      // reaches a little into the palm: the palm's skin is laid over it (no seam at the wrist)
  return { ink: [palm, ...digits.map((d) => [...d, d[0]])], fill: [palm, ...digits], wrist: [add(a, dn), add(b, dn), add(b, mul(up, q)), add(a, mul(up, q))], lines: L.lines.map((ln) => ln.map(at)).map(drop(ow)) };
}
/** a detail line shorter on screen than about three line widths reads as a dot or a smudge, not a line: it goes (all its points on its end: draws nothing) */
const drop = (ow: number) => (ln: P2[]): P2[] => {
  let L = 0; for (let i = 1; i < ln.length; i++) L += Math.hypot(ln[i][0] - ln[i - 1][0], ln[i][1] - ln[i - 1][1]);
  const e = ln[ln.length - 1]; return L < Math.max(2, ow * 3) ? ln.map(() => [e[0], e[1]] as P2) : ln;
};
/** the arm's colour at the wrist (the wrist patch): skin, or the sleeve / its cuff when the sleeve reaches the hand */
export const wristColour = (P: BodyParams) => (P.hand.glove === "on" ? P.hand.gloveCol : P.top.sleeve >= 0.98 ? (P.top.cuff === "on" ? P.top.acc : P.top.col) : P.skin);

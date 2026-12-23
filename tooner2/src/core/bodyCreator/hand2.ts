// Character Creator: the relaxed cartoon hand (replaces the palm-hull + finger-tube hand, which read as a lumpy blob with a seam at the
// wrist). Four designed looks of a RIGHT hand hanging down (wrist at y = 0, fingertips near y = 1, x across), seen from the thumb side,
// the back, the little-finger side and the palm. A view blends the two looks either side of how the hand faces the camera, point to point
// (every look has the same points), so turning the character morphs the hand smoothly. The outline is open at the wrist: the arm's lines
// run straight into the hand (no line across the wrist). Detail lines keep ONE meaning in every look (0 thumb, 1 fold / first finger gap, 2 and 3 the other gaps or the palm crease); a line
// that cannot be seen shrinks to a point ON the outline (the outline covers it), so blends slide lines instead of turning one into another.
import { prj, type V3 } from "./geom3";
import type { BodyParams } from "./params";
import type { StandIn } from "./standin";
import { dense, resample, type P2 } from "./shape2";

type Look = { o: P2[]; l: P2[][] };
// outlines start at the wrist's back-of-hand corner and go round to the wrist's other corner (x < 0 = back of the hand in the thumb look)
const THUMB: Look = { o: [[-0.15, 0], [-0.17, 0.15], [-0.18, 0.32], [-0.17, 0.45], [-0.13, 0.6], [-0.06, 0.73], [0.03, 0.8], [0.1, 0.78], [0.13, 0.7], [0.12, 0.61], [0.17, 0.53], [0.21, 0.4], [0.2, 0.25], [0.16, 0.1], [0.15, 0]],
  l: [[[0.07, 0.18], [0.02, 0.38], [0.12, 0.56]], [[-0.1, 0.6], [-0.02, 0.66], [0.07, 0.67]], [[0.03, 0.8], [0.03, 0.8], [0.03, 0.8]], [[0.1, 0.78], [0.1, 0.78], [0.1, 0.78]]] };
const BACK: Look = { o: [[-0.16, 0], [-0.2, 0.2], [-0.22, 0.42], [-0.22, 0.58], [-0.19, 0.7], [-0.15, 0.72], [-0.13, 0.69], [-0.1, 0.79], [-0.05, 0.8], [-0.03, 0.76], [0.0, 0.84], [0.06, 0.84], [0.08, 0.78], [0.11, 0.8], [0.16, 0.76], [0.19, 0.6], [0.22, 0.42], [0.28, 0.36], [0.3, 0.26], [0.27, 0.2], [0.21, 0.16], [0.16, 0]],
  l: [[[0.2, 0.3], [0.215, 0.38], [0.22, 0.45]], [[-0.14, 0.56], [-0.135, 0.63], [-0.13, 0.69]], [[-0.04, 0.58], [-0.035, 0.68], [-0.03, 0.76]], [[0.07, 0.58], [0.075, 0.68], [0.08, 0.78]]] };
const PINKY: Look = { o: [[-0.15, 0], [-0.18, 0.2], [-0.2, 0.4], [-0.16, 0.55], [-0.13, 0.62], [-0.1, 0.74], [-0.03, 0.8], [0.05, 0.77], [0.12, 0.66], [0.17, 0.48], [0.18, 0.3], [0.17, 0.15], [0.15, 0]],
  l: [[[-0.2, 0.4], [-0.2, 0.4], [-0.2, 0.4]], [[0.1, 0.6], [0.03, 0.66], [-0.05, 0.7]], [[-0.03, 0.8], [-0.03, 0.8], [-0.03, 0.8]], [[0.05, 0.77], [0.05, 0.77], [0.05, 0.77]]] };
const PALM: Look = { o: [[-0.16, 0], [-0.21, 0.16], [-0.29, 0.26], [-0.3, 0.36], [-0.25, 0.44], [-0.19, 0.55], [-0.17, 0.68], [-0.09, 0.74], [0.0, 0.76], [0.09, 0.74], [0.16, 0.68], [0.2, 0.52], [0.21, 0.32], [0.19, 0.15], [0.16, 0]],
  l: [[[-0.18, 0.2], [-0.13, 0.33], [-0.16, 0.46]], [[-0.12, 0.62], [0.0, 0.66], [0.13, 0.62]], [[-0.12, 0.44], [0.0, 0.48], [0.14, 0.44]], [[0.16, 0.68], [0.16, 0.68], [0.16, 0.68]]] };
const N = 40;
/** a look's outline: smoothed, then the same number of points along it (so looks blend point to point) */
const norm = (L: Look): Look => { const d = dense([...L.o, [0, -0.06] as P2], 6), cut = d.findIndex((p) => p[1] < -0.01); const open = cut > 0 ? d.slice(0, cut) : d; return { o: resampleOpen(open, N), l: L.l }; };
function resampleOpen(P: P2[], n: number): P2[] {
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = L[L.length - 1] || 1, out: P2[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const d = (i / (n - 1)) * tot; while (j < P.length - 2 && L[j + 1] < d) j++; const u = (d - L[j]) / Math.max(1e-9, L[j + 1] - L[j]); out.push([P[j][0] + (P[j + 1][0] - P[j][0]) * u, P[j][1] + (P[j + 1][1] - P[j][1]) * u]); }
  return out;
}
const LOOKS = [THUMB, BACK, PINKY, PALM].map(norm);      // at 0, 90, 180, 270 degrees of turn round the hand
const mixP = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** the hand look at turn psi (deg): 0 thumb side, 90 back, 180 little-finger side, 270 palm */
export function handLook(psi: number): Look {
  const a = (((psi % 360) + 360) % 360) / 90, i = Math.floor(a) % 4, t = a - Math.floor(a), A = LOOKS[i], B = LOOKS[(i + 1) % 4];
  const o = A.o.map((p, k) => mixP(p, B.o[k], t)), l = A.l.map((ln, k) => ln.map((p, m) => mixP(p, B.l[k][m], t)));
  // a line (almost) gone: put it on the nearest outline point, where the outline covers it (no stray dot of a round cap)
  for (let k = 0; k < l.length; k++) {
    const ln = l[k], len = ln.slice(1).reduce((acc, p, m) => acc + Math.hypot(p[0] - ln[m][0], p[1] - ln[m][1]), 0); if (len > 0.05) continue;
    const c = ln[1], q = o.reduce((b, p) => (Math.hypot(p[0] - c[0], p[1] - c[1]) < Math.hypot(b[0] - c[0], b[1] - c[1]) ? p : b), o[0]); l[k] = ln.map(() => [q[0], q[1]] as P2);
  }
  return { o, l };
}
export interface HandDrawing { fill: P2[]; outline: P2[]; lines: P2[][] }
/** the hand of side s in view th (screen units, unmirrored like drawView): the fill (closed), the outline (open at the wrist), detail lines */
export function handDrawing(P: BodyParams, S: StandIn, s: "R" | "L", th: number): HandDrawing {
  const c = S.arms[s], sd = s === "R" ? -1 : 1, W3 = c.pts[4], D3 = c.dir, w = prj(W3, th), e = prj([W3[0] + D3[0], W3[1] + D3[1], W3[2] + D3[2]] as V3, th);
  let dx = e.x - w.x, dy = e.y - w.y; const fl = Math.hypot(dx, dy); if (fl < 1e-6) { dx = 0; dy = 1; } else { dx /= fl; dy /= fl; }
  const fore = Math.max(0.45, Math.min(1, fl)), Lh = P.hand.size * S.hh * 1.15 * fore, Wh = P.hand.size * S.hh * 1.15;
  // a relaxed hanging hand is turned ~35 deg palm-back: from the front you see the thumb AND some knuckles (not a thin profile)
  const psi = (Math.atan2(-sd * Math.sin((th * Math.PI) / 180), Math.cos((th * Math.PI) / 180)) * 180) / Math.PI + 35, mir = -sd;
  const wristHalf = c.w[4] / 2, look = handLook(psi);
  const at = (p: P2): P2 => {      // near the wrist the width blends to the arm's wrist, so the arm's outline runs into the hand's
    const k = Math.max(0, Math.min(1, p[1] / 0.22)), sx = (wristHalf / 0.18) * (1 - k) + Wh * k, x = p[0] * sx * mir, y = p[1] * Lh;
    return [w.x + dy * x + dx * y, w.y - dx * x + dy * y];
  };
  const outline = look.o.map(at);
  return { fill: outline, outline, lines: look.l.map((ln) => ln.map(at)) };
}
export const HAND_POINTS = N;
void resample;

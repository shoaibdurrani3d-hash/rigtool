// Character Creator C7: shading of the approved mockup (flat / cel / cel + rim). A shade is a band along the side turned away from the light,
// made from the outline's OWN points (outer edge = the outline, inner edge = the same points moved in), so it has the same number of points in
// every view, blends with its outline while turning and bends with its limb.
import type { P2 } from "./shape2";
export const SHADE_INK = "#4a1230", RIM_INK = "#ffffff";
const st = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the light's direction on the page: 0 = from above, -90 = from the left, 90 = from the right */
export const lightOf = (deg: number): P2 => { const a = (deg * Math.PI) / 180; return [Math.sin(a), -Math.cos(a)]; };
function normals(P: P2[], k: number): P2[] {      // outward, smoothed over k points each way (P runs clockwise on the page: ccw() of shape2)
  const n = P.length, E = P.map((p, i): P2 => { const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1]; return [dy, -dx]; });
  return P.map((_, i) => { let x = 0, y = 0; for (let j = -k; j < k; j++) { const e = E[(i + j + n * 4) % n]; x += e[0]; y += e[1]; } const m = Math.hypot(x, y) || 1; return [x / m, y / m]; });
}
const ring = (A: P2[], B: P2[]): P2[] => [...A, A[0], B[0], ...B.slice(1).reverse()];
/** the shaded side of an outline, `depth` wide where it faces straight away from the light */
export function shadeBand(P: P2[], deg: number, depth: number): P2[] {
  const L = lightOf(deg), N = normals(P, 4); return ring(P, P.map((p, i) => { const f = depth * st(0.05, 0.75, -(N[i][0] * L[0] + N[i][1] * L[1])); return [p[0] - N[i][0] * f, p[1] - N[i][1] * f]; }));
}
/** a thin light line just inside the shaded side */
export function rimBand(P: P2[], deg: number, inset: number, w: number): P2[] {
  const L = lightOf(deg), N = normals(P, 4), at = (d: number) => P.map((p, i): P2 => { const f = d * st(0.35, 0.8, -(N[i][0] * L[0] + N[i][1] * L[1])); return [p[0] - N[i][0] * f, p[1] - N[i][1] * f]; }); return ring(at(inset), at(inset + w));
}

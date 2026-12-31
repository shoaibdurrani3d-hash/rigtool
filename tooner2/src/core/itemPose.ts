// 🎒 Where an item is on its bone (core/items.ts makes them, core/rig.ts applyRigs asks here every frame). Pure numbers.
import { affInv, affMul, type Aff } from "./geom";

/** one place of an item: a bone, its matrix in that bone's rest space (front), and how it behaves there.
 *  d3 = it sits on the body in depth (z = toward you from the bone at the front view: under 0 = on the back): it goes round with the body;
 *  thick = how wide it still is seen from the side (1 = round); ax = the way it is long (degrees in its own space, only for long things).
 *  over = its place among the parts (none = by itself). level 0..1 = keeps the way up it was put on with (a pot of water); g = its grip. */
export interface Hold { bone: string; n?: string; bind: Aff; d3?: { z: number; thick?: number; ax?: number }; over?: "above" | "below" | "front" | "back"; level?: number; up?: number; g: [number, number] }
const D = Math.PI / 180, wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
export const rotAt = (deg: number, x: number, y: number): Aff => { const c = Math.cos(deg * D), s = Math.sin(deg * D); return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
const at = (m: Aff, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** something on the body, seen when the body is turned by v degrees (signed, as seen): rel = its matrix from the bone's joint at the front */
export function turned(rel: Aff, d3: NonNullable<Hold["d3"]>, g: [number, number], v: number): Aff {
  const c = Math.cos(v * D), s = Math.sin(v * D), G = at(rel, g[0], g[1]), nx = G[0] * c + d3.z * s; let M: Aff;
  if (d3.ax !== undefined) {      // long: its direction is seen shorter and steeper, its thickness stays
    const a = d3.ax * D, ux = rel[0] * Math.cos(a) + rel[2] * Math.sin(a), uy = rel[1] * Math.cos(a) + rel[3] * Math.sin(a), l = Math.hypot(ux, uy) || 1, vx = ux * c, vy = Math.abs(uy) < l * 0.12 ? (uy < 0 ? -1 : 1) * l * 0.12 : uy, a0 = Math.atan2(uy, ux) / D, a1 = Math.atan2(vy, vx) / D, k = Math.max(0.3, Math.hypot(vx, vy) / l);
    M = affMul(rotAt(a1, 0, 0), affMul([k, 0, 0, 1, 0, 0], rotAt(-a0, 0, 0)));
  } else M = [Math.max(d3.thick ?? 0.6, Math.abs(c)), 0, 0, 1, 0, 0];
  return affMul([1, 0, 0, 1, nx, G[1]], affMul(M, [rel[0], rel[1], rel[2], rel[3], -(rel[0] * g[0] + rel[2] * g[1]), -(rel[1] * g[0] + rel[3] * g[1])]));
}
/** how far something is toward the camera when the body is turned by v (x = from the middle of the body at the front) */
export const nearer = (x: number, z: number, v: number) => z * Math.cos(v * D) - x * Math.sin(v * D);
/** turned back upright: m = where it is now, up = the way its own "up" pointed when it was put on */
export function levelled(m: Aff, h: Hold, up: number): Aff { if (!h.level) return m; const now = Math.atan2(-m[3], -m[2]) / D, G = at(m, h.g[0], h.g[1]); return affMul(rotAt(wrap(up - now) * h.level, G[0], G[1]), m); }
export const det = (m: Aff) => m[0] * m[3] - m[1] * m[2];
export const upOf = (m: Aff) => Math.atan2(-m[3], -m[2]) / D;
/** moved, turned and sized by hand, round its grip (rig.t.<item>) */
export function byHand(m: Aff, g: [number, number], t: { x: number; y: number; r: number; w: number; h: number }, mirror: boolean): Aff { const q = affMul(m, [t.w, 0, 0, t.h, g[0] - t.w * g[0], g[1] - t.h * g[1]]), G = at(m, g[0], g[1]); return affMul([1, 0, 0, 1, mirror ? -t.x : t.x, t.y], affMul(rotAt(mirror ? -t.r : t.r, G[0], G[1]), q)); }
export { affInv, at as pointAt };

// Round 9c shadows that follow the sun without casting from a silhouette:
// - blob shadows: a soft ellipse under an object (or each generator item) that turns and stretches away from the sun / the nearest lamp,
//   longer when the sun is low (the article's tree / bush shadows);
// - day-shaped shadows: a drawn shadow shape keeps versions for several times of day (same points), and the shape you see morphs
//   between them as Sun & time moves (the article's building shadows tweened between up / down / left / right references).
import { lerpPath } from "./anim";

export interface Blob { cx: number; cy: number; rx: number; ry: number; rot: number }
// the blob of an object with world box (x0, y0, x1, y1): side view = on the ground at its base, flat, slid / stretched sideways away
// from the light; top view = under its middle, turned toward "away" and stretched. away = unit vector from the light to the object
// (null = no light: round, centred); stretch >= 1 (1 = sun overhead)
export function blobShape(x0: number, y0: number, x1: number, y1: number, away: [number, number] | null, stretch: number, top: boolean): Blob {
  const w = Math.max(2, x1 - x0), h = Math.max(2, y1 - y0), s = Math.max(1, Math.min(4, stretch));
  if (!top) {
    const rx = w * 0.55, dir = away ? Math.sign(away[0]) || 0 : 0;
    return { cx: (x0 + x1) / 2 + dir * rx * (s - 1) * 0.9, cy: y1, rx: rx * (dir ? 1 + (s - 1) * 0.9 : 1), ry: Math.max(3, w * 0.1), rot: 0 };
  }
  const r = Math.max(w, h) * 0.5, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (!away) return { cx, cy, rx: r, ry: r * 0.85, rot: 0 };
  return { cx: cx + away[0] * r * (s - 1) * 0.6, cy: cy + away[1] * r * (s - 1) * 0.6, rx: r * (1 + (s - 1) * 0.6), ry: r * 0.8, rot: Math.atan2(away[1], away[0]) };
}
// how much the sun stretches blobs: 1 at noon, long in the morning / evening (sun height elev 0..1)
export const sunStretch = (elev: number) => 1 + (1 - Math.max(0, Math.min(1, elev))) * 2.4;

export interface DayKey { t: number; d: string }      // t = hour 0..24, d = the shape's outline then
// the outline at hour t: before the first / after the last key = that key; between two keys = a morph (same points; else it holds)
export function dayShadowAt(keys: DayKey[], t: number): string | null {
  if (!keys.length) return null;
  const K = [...keys].sort((a, b) => a.t - b.t);
  if (t <= K[0].t) return K[0].d;
  if (t >= K[K.length - 1].t) return K[K.length - 1].d;
  let i = 1; while (K[i].t < t) i++;
  const a = K[i - 1], b = K[i]; return lerpPath(a.d, b.d, (t - a.t) / Math.max(1e-6, b.t - a.t));
}
// add / replace the key at hour t
export const setDayKey = (keys: DayKey[], t: number, d: string): DayKey[] => [...keys.filter((k) => Math.abs(k.t - t) > 0.01), { t: Math.round(t * 100) / 100, d }].sort((a, b) => a.t - b.t);

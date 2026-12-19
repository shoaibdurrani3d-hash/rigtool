// Motion maths shared by the renderer and the tests: the scene wind field and the per-shape modifiers (sway, drift, twinkle, bob).
// Everything is a pure function of time, so a frame at time t always looks the same (scrubbing, export, tests).
import type { Wind } from "./types";

// smooth 1D value noise in 0..1
const h1 = (i: number) => { let x = Math.imul(i | 0, 0x27d4eb2d) ^ 0x165667b1; x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x ^= x >>> 13; return ((x >>> 0) % 100000) / 100000; };
export function noise1(x: number) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i) * (1 - u) + h1(i + 1) * u; }
// per-node phase seed 0..1 from a string
export function seedOf(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 10007) / 10007; }

// signed wind at world x and time t: gusts travel across the scene in the wind direction (the "grass field" wave)
export function windAt(w: Wind, x: number, t: number) {
  const g = (x - w.direction * w.gustSpeed * t) / Math.max(20, w.gustSize);
  const gust = 0.6 * noise1(g) + 0.4 * noise1(g * 2.3 + 17);
  return w.strength * w.direction * (0.3 + 1.1 * gust * gust);
}
// horizontal tip offset (world units) of a swaying item of height h whose base is at x; seed = its phase; extra = more wind right there
// (E6: a gust from a mouse swipe passing it).
// heightResp (0..1): how differently tall and short things respond - tall trees sway slower and through a smaller angle, grass flutters
// faster and further (0 = everything bends by the same angle, the old look); turb = how much each plant shakes on its own
export function swayBend(w: Wind, x: number, t: number, h: number, strength: number, stiffness: number, seed: number, heightResp = 0.6, turb = 0.3, extra = 0) {
  const base = windAt(w, x, t) + extra, rel = Math.max(0.15, h / 120);
  const fq = (1.5 + seed * 0.7) * Math.pow(Math.max(0.25, rel), -(0.5 + 0.35 * heightResp)) * (0.6 + stiffness * 0.8);
  const osc = Math.sin(t * fq + seed * 6.283) * 0.6 + Math.sin(t * fq * 2.7 + seed * 12.1) * 0.25;
  const angle = Math.pow(rel, -0.55 * heightResp);
  return h * 0.3 * strength * angle * (base + osc * (0.4 * Math.abs(base) + turb * w.strength)) / (0.5 + stiffness);
}
export const twinkle = (t: number, amount: number, speed: number, seed: number) => 1 - amount * (0.5 + 0.5 * Math.sin(t * speed * 6.283 + seed * 6.283));
export const bob = (t: number, height: number, speed: number, seed: number) => height * Math.sin(t * speed * 6.283 + seed * 6.283);
// drift: the x position loops through [lo, hi)
export const drift = (x: number, t: number, speed: number, lo: number, hi: number) => { const span = hi - lo; return lo + ((((x - lo + speed * t) % span) + span) % span); };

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
// horizontal tip offset (world units) of a swaying item of height h whose base is at x; seed = its phase
export function swayBend(w: Wind, x: number, t: number, h: number, strength: number, stiffness: number, seed: number) {
  const base = windAt(w, x, t);
  const fq = (1.5 + seed * 0.7) / Math.sqrt(Math.max(0.25, h / 120)) * (0.6 + stiffness * 0.8);
  const osc = Math.sin(t * fq + seed * 6.283) * 0.6 + Math.sin(t * fq * 2.7 + seed * 12.1) * 0.25;
  return h * 0.3 * strength * (base + osc * (0.4 * Math.abs(base) + 0.3 * w.strength)) / (0.5 + stiffness);
}
export const twinkle = (t: number, amount: number, speed: number, seed: number) => 1 - amount * (0.5 + 0.5 * Math.sin(t * speed * 6.283 + seed * 6.283));
export const bob = (t: number, height: number, speed: number, seed: number) => height * Math.sin(t * speed * 6.283 + seed * 6.283);
// drift: the x position loops through [lo, hi)
export const drift = (x: number, t: number, speed: number, lo: number, hi: number) => { const span = hi - lo; return lo + ((((x - lo + speed * t) % span) + span) % span); };

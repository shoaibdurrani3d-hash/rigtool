// Light & shadow on every object (owner round 7 phase 5). Pure helpers for the renderer and the panel:
// - where the light comes from at a point (the sun when Sun & time is on, else the strongest nearby point / spot / area light or FX light
//   layer, else the key light's angle, else top-left);
// - the lights that throw shadows from an object's base: each gives a far shadow (long, softer and fainter the further the light) and a
//   near / contact shadow (short, sharp, darker);
// - inner shade looks: soft (a ramp), edge (one hard crescent), duo (shadow crescent + light-coloured rim on the lit side), tone (the
//   object's own colours 10-20 % darker in the shade and lighter on the lit side).
import type { Light, Paint, Scene } from "./types";
import { fxOf } from "./layerfx";
import { mixHex, tintPaint } from "./gradients";

export interface ShadeSpec { on?: boolean; type: "soft" | "edge" | "duo" | "tone"; amount: number; opacity: number; color: string; hi: string; tone: number; light: "auto" | "angle"; angle: number }
export const defaultShade = (): ShadeSpec => ({ on: true, type: "soft", amount: 0.3, opacity: 0.55, color: "#0a1420", hi: "#fff3d0", tone: 0.15, light: "auto", angle: -135 });
export const SHADE_TYPES: { v: ShadeSpec["type"]; label: string }[] = [{ v: "soft", label: "Soft" }, { v: "edge", label: "Edge" }, { v: "duo", label: "Two-colour edge" }, { v: "tone", label: "Auto tone" }];

type Src = { x: number; y: number; w: number; r: number };      // a light that can throw shadows: position, strength, range
const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v !== "" && isFinite(+v) ? +v : d);
// the point / spot / area lights and FX light layers of a scene
export function lightSources(s: Scene): Src[] {
  const out: Src[] = [];
  for (const L of s.lights ?? []) if (L.on && L.type !== "sun") out.push({ x: L.x, y: L.y, w: Math.max(0, L.intensity), r: Math.max(20, L.radius) });
  for (const id of s.root) {
    const fx = fxOf(s.nodes[id]); if (!fx || !s.nodes[id].visible) continue;
    if (fx.kind === "point") out.push({ x: num(fx.p.x), y: num(fx.p.y), w: num(fx.p.intensity, 0.8), r: Math.max(20, num(fx.p.radius, 300)) });
    else if (fx.kind === "area" || fx.kind === "portal") out.push({ x: num(fx.p.x), y: num(fx.p.y), w: num(fx.p.intensity, 0.6), r: Math.max(num(fx.p.w, 400), num(fx.p.h, 200)) * 1.5 });
  }
  return out;
}
const keyLight = (s: Scene): Light | undefined => s.lights?.find((q) => q.on && q.type === "sun");
// unit vector from the point TOWARD the light
export function lightDir(s: Scene, x: number, y: number, sun?: { x: number; y: number } | null, src: Src[] = lightSources(s)): [number, number] {
  const to = (lx: number, ly: number): [number, number] => { const dx = lx - x, dy = ly - y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
  if (sun) return to(sun.x, sun.y);
  let best: Src | null = null, bw = 0;
  for (const q of src) { const d = Math.hypot(q.x - x, q.y - y), w = q.w * Math.max(0, 1 - d / (q.r * 1.6)); if (w > bw) { bw = w; best = q; } }
  if (best) return to(best.x, best.y);
  const k = keyLight(s); if (k) { const a = (k.angle * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; }      // the key light's "comes from" angle
  return [-0.6, -0.8];
}
export const angleDir = (deg: number): [number, number] => { const a = (deg * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; };

// shadows on the ground from an object's base (bx, by) for each light in range: far + near; angle / length as the cast shadow transform
// takes them (angle 0..180 = away from the light, lying down), blur grows with distance, op = 0..1 strength
export interface Aim { angle: number; length: number; blur: number; op: number; near?: boolean }
export function lightShadows(src: Src[], bx: number, by: number, opts: { near: boolean; far: boolean; blur: number; sharp: boolean }, max = 3): Aim[] {
  const hits = src.map((q) => { const h = by - q.y, d = Math.hypot(bx - q.x, h); return { q, h, d, w: Math.min(1, q.w * 1.5) * Math.max(0, 1 - (d / (q.r * 1.6)) ** 2) }; })
    .filter((o) => o.h > 4 && o.w > 0.02).sort((a, b) => b.w - a.w).slice(0, max);      // a light below the base throws no ground shadow
  const out: Aim[] = [];
  for (const o of hits) {
    const dx = (bx - o.q.x) / Math.max(30, o.h), angle = (Math.atan2(0.55, dx * 2) * 180) / Math.PI, length = Math.max(0.2, Math.min(3, 0.25 + Math.abs(dx) * 0.9 + o.d / 2000));
    const w = Math.min(1, o.w);
    if (opts.far) out.push({ angle, length, blur: opts.sharp ? 0 : opts.blur + o.d * 0.02, op: w * (1 - Math.min(0.5, o.d / 4000)) });      // further = softer, fainter
    if (opts.near) out.push({ angle, length: Math.min(0.35, length * 0.3), blur: opts.sharp ? 0 : Math.min(3, opts.blur * 0.25), op: Math.min(1, w * 1.25), near: true });
  }
  return out;
}

// the inner shade layers of a shape: each = a crescent (the shape minus itself shifted toward / away from the light by "shift" x size),
// its paint and opacity; tone mixes the object's own paint
export interface ShadeLayer { toward: boolean; shift: number; paint: (p: Paint | null) => Paint | null; op: number }
export function shadeLayers(sp: ShadeSpec): ShadeLayer[] {
  const a = Math.max(0.02, Math.min(1, sp.amount)), op = Math.max(0, Math.min(1, sp.opacity)), solid = (c: string) => (p: Paint | null) => (p ? { type: "solid" as const, color: c } : null);
  const tone = Math.max(0, Math.min(0.5, sp.tone)), dark = (p: Paint | null) => tintPaint(p, "#000000", tone), light = (p: Paint | null) => tintPaint(p, "#ffffff", tone);
  switch (sp.type) {
    case "edge": return [{ toward: true, shift: a * 0.6, paint: solid(sp.color), op }];
    case "duo": return [{ toward: true, shift: a * 0.6, paint: solid(sp.color), op }, { toward: false, shift: a * 0.35, paint: solid(sp.hi), op: op * 0.9 }];
    case "tone": return [3, 2, 1].map((k) => ({ toward: true, shift: (a * k) / 3, paint: dark, op: k === 1 ? 1 : 0.5 })).concat([{ toward: false, shift: a * 0.4, paint: light, op: 1 }]);      // half the tone inside, the full tone at the edge
    default: return [1, 2, 3, 4, 5, 6].map((k) => ({ toward: true, shift: (a * k) / 6, paint: solid(sp.color), op: op / 6 }));      // soft: a ramp of crescents
  }
}
export const toneOf = (c: string, t: number, lighter = false) => mixHex(c, lighter ? "#ffffff" : "#000000", t);

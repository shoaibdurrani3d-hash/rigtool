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

export interface ShadeSpec { on?: boolean; type: "soft" | "edge" | "duo" | "tone"; amount: number; opacity: number; color: string; hi: string; tone: number; light: "auto" | "angle"; angle: number; own?: boolean }
export const defaultShade = (): ShadeSpec => ({ on: true, type: "soft", amount: 0.3, opacity: 0.55, color: "#0a1420", hi: "#fff3d0", tone: 0.15, light: "auto", angle: -135 });
export const SHADE_TYPES: { v: ShadeSpec["type"]; label: string }[] = [{ v: "soft", label: "Soft" }, { v: "edge", label: "Edge" }, { v: "duo", label: "Two-colour edge" }, { v: "tone", label: "Auto tone" }];

// the shadow settings of a light (round 8a): the light decides how the shadows it throws look and how strong the inner shade is on the
// side away from it; objects only switch "Inner shade" / "Cast shadow" on (or tick "own settings" to override)
// height = how high the light hangs above the ground (top view: with the object's height it sets how long the shadow is)
export interface LightShadow { on?: boolean; kind?: "soft" | "sharp"; soft?: number; op?: number; color?: string; len?: number; shade?: number; shadeOp?: number; shadeColor?: string; height?: number }
export const SHADOW_DEF: Required<LightShadow> = { on: true, kind: "soft", soft: 0.5, op: 0.5, color: "#0a1420", len: 1, shade: 0.3, shadeOp: 0.55, shadeColor: "#0a1420", height: 400 };
export const shadowOfLight = (L: { shadow?: LightShadow } | undefined): Required<LightShadow> => ({ ...SHADOW_DEF, ...(L?.shadow ?? {}) });
export type Src = { x: number; y: number; w: number; r: number; sh: Required<LightShadow> };      // a light that can throw shadows: position, strength, range, its shadow settings
const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v !== "" && isFinite(+v) ? +v : d);
// the point / spot / area lights and FX light layers of a scene
export function lightSources(s: Scene): Src[] {
  const out: Src[] = [];
  for (const L of s.lights ?? []) if (L.on && L.type !== "sun" && L.shadow?.on !== false && !L.occ?.on) out.push({ x: L.x, y: L.y, w: Math.max(0, L.intensity), r: Math.max(20, L.radius), sh: shadowOfLight(L) });
  for (const id of s.root) {
    const fx = fxOf(s.nodes[id]); if (!fx || !s.nodes[id].visible) continue;
    if (fx.kind === "point") out.push({ x: num(fx.p.x), y: num(fx.p.y), w: num(fx.p.intensity, 0.8), r: Math.max(20, num(fx.p.radius, 300)), sh: SHADOW_DEF });
    else if (fx.kind === "area" || fx.kind === "portal") out.push({ x: num(fx.p.x), y: num(fx.p.y), w: num(fx.p.intensity, 0.6), r: Math.max(num(fx.p.w, 400), num(fx.p.h, 200)) * 1.5, sh: SHADOW_DEF });
  }
  return out;
}
const keyLight = (s: Scene): Light | undefined => s.lights?.find((q) => q.on && q.type === "sun");
// unit vector from the point TOWARD the light
// the light that rules the shade at a point (strongest in reach), or null
export function mainLight(x: number, y: number, src: Src[]): Src | null {
  let best: Src | null = null, bw = 0;
  for (const q of src) { const d = Math.hypot(q.x - x, q.y - y), w = q.w * Math.max(0, 1 - d / (q.r * 1.6)); if (w > bw) { bw = w; best = q; } }
  return best;
}
export function lightDir(s: Scene, x: number, y: number, sun?: { x: number; y: number } | null, src: Src[] = lightSources(s)): [number, number] {
  const to = (lx: number, ly: number): [number, number] => { const dx = lx - x, dy = ly - y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
  if (sun) return to(sun.x, sun.y);
  const best = mainLight(x, y, src);
  if (best) return to(best.x, best.y);
  const k = keyLight(s); if (k) { const a = (k.angle * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; }      // the key light's "comes from" angle
  return [-0.6, -0.8];
}
export const angleDir = (deg: number): [number, number] => { const a = (deg * Math.PI) / 180; return [Math.cos(a), Math.sin(a)]; };

// shadows on the ground from an object's base (bx, by): ONE per light in range (round 8a: no separate near / far copies), pointing away
// from it; angle / length as the cast shadow transform takes them (angle 0..180 = away from the light, lying down). The light's distance
// sets the look: a near light gives a short, sharp, dark shadow, a far one a longer, softer, fainter one. sharp = no blur at all; own =
// the object's own settings (blur / opacity) instead of the light's
export interface Aim { angle: number; length: number; blur: number; op: number; color?: string }
export function lightShadows(src: Src[], bx: number, by: number, opts: { blur: number; sharp: boolean; own?: boolean }, max = 3): Aim[] {
  const hits = src.map((q) => { const h = by - q.y, d = Math.hypot(bx - q.x, h); return { q, h, d, w: Math.min(1, q.w * 1.5) * Math.max(0, 1 - (d / (q.r * 1.6)) ** 2) }; })
    .filter((o) => o.h > 4 && o.w > 0.02).sort((a, b) => b.w - a.w).slice(0, max);      // a light below the base throws no ground shadow
  return hits.map((o) => {
    const sh = o.q.sh, far = Math.min(1, o.d / (o.q.r * 1.2));      // 0 = the light is right above, 1 = at the edge of its reach
    const dx = (bx - o.q.x) / Math.max(30, o.h), angle = (Math.atan2(0.55, dx * 2) * 180) / Math.PI;
    const length = Math.max(0.2, Math.min(3, (0.25 + Math.abs(dx) * 0.9 + o.d / 2000) * (opts.own ? 1 : sh.len)));
    const sharp = opts.own ? opts.sharp : sh.kind === "sharp", soft = opts.own ? opts.blur : sh.soft * 24;
    return { angle, length, blur: sharp ? 0 : soft * (0.25 + far * 1.5), op: Math.min(1, o.w) * (1 - far * 0.45) * (opts.own ? 1 : sh.op / 0.45), ...(opts.own ? {} : { color: sh.color }) };
  });
}

// top view (round 9 step 2): seen from above, a light hanging at height Hl over the ground and an object of height H standing at (cx, cy):
// the shadow is the object pushed straight AWAY from the light - every point p goes to L + (p - L) * f, f = Hl / (Hl - H) (a pinhole
// projection; the renderer draws copies from f = 1 to f so the shadow joins the object). Near the light = short, far = long, a light
// lower than the object = very long (capped). One per light in reach (strongest first); blur grows with distance, strength falls off.
export interface TopShadow { x: number; y: number; f: number; blur: number; op: number; color?: string }
export function topShadows(src: Src[], cx: number, cy: number, H: number, opts: { blur: number; sharp: boolean; own?: boolean }, max = 3): TopShadow[] {
  return src.map((q) => { const d = Math.hypot(cx - q.x, cy - q.y); return { q, d, w: Math.min(1, q.w * 1.5) * Math.max(0, 1 - (d / (q.r * 1.6)) ** 2) }; })
    .filter((o) => o.w > 0.02).sort((a, b) => b.w - a.w).slice(0, max).map((o) => {
      const sh = o.q.sh, Hl = Math.max(10, sh.height ?? 400), far = Math.min(1, o.d / (o.q.r * 1.2));
      const f0 = H >= Hl * 0.85 ? 6 : Math.min(6, Hl / (Hl - H)), f = 1 + (f0 - 1) * (opts.own ? 1 : sh.len);
      const sharp = opts.own ? opts.sharp : sh.kind === "sharp", soft = opts.own ? opts.blur : sh.soft * 24;
      return { x: o.q.x, y: o.q.y, f, blur: sharp ? 0 : soft * (0.4 + far * 1.4), op: Math.min(1, o.w) * (1 - far * 0.45) * (opts.own ? 1 : sh.op / 0.45), ...(opts.own ? {} : { color: sh.color }) };
    });
}

// the inner shade layers of a shape: each = a crescent (the shape minus itself shifted toward / away from the light by "shift" x size),
// its paint and opacity; tone mixes the object's own paint
// soft = feather of the cut (x size): one smooth ramp instead of hard bands
export interface ShadeLayer { toward: boolean; shift: number; paint: (p: Paint | null) => Paint | null; op: number; soft?: number }
export function shadeLayers(sp: ShadeSpec): ShadeLayer[] {
  const a = Math.max(0.02, Math.min(1, sp.amount)), op = Math.max(0, Math.min(1, sp.opacity)), solid = (c: string) => (p: Paint | null) => (p ? { type: "solid" as const, color: c } : null);
  const tone = Math.max(0, Math.min(0.5, sp.tone)), dark = (p: Paint | null) => tintPaint(p, "#000000", tone), light = (p: Paint | null) => tintPaint(p, "#ffffff", tone);
  switch (sp.type) {
    case "edge": return [{ toward: true, shift: a * 0.6, paint: solid(sp.color), op }];
    case "duo": return [{ toward: true, shift: a * 0.6, paint: solid(sp.color), op }, { toward: false, shift: a * 0.35, paint: solid(sp.hi), op: op * 0.9 }];
    case "tone": return [3, 2, 1].map((k) => ({ toward: true, shift: (a * k) / 3, paint: dark, op: k === 1 ? 1 : 0.5 })).concat([{ toward: false, shift: a * 0.4, paint: light, op: 1 }]);      // half the tone inside, the full tone at the edge
    default: return [{ toward: true, shift: a * 0.55, paint: solid(sp.color), op, soft: a * 0.3 }];      // soft: one crescent with a feathered inner edge (a smooth ramp)
  }
}
// the shade settings an object uses at a point: its own (ticked "own settings" or a fixed angle) or the ruling light's
export function shadeFrom(sp: ShadeSpec, L: Src | null): ShadeSpec {
  if (sp.own || sp.light === "angle" || !L) return sp;
  return { ...sp, amount: L.sh.shade, opacity: L.sh.shadeOp, color: L.sh.shadeColor };
}
export const toneOf = (c: string, t: number, lighter = false) => mixHex(c, lighter ? "#ffffff" : "#000000", t);

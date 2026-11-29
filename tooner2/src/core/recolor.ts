// Recolor (owner round 7 phase 6, like Illustrator's Recolor Artwork): the colours an artwork uses (fills, gradient stops, freeform points,
// patterns, outlines, glows, shade / cast colours) are listed once each; every colour gets a new colour; the map is applied in one go
// (alpha kept). Tools: harmony rules (new colours from a base, matched by hue / brightness order), reduce to N colours (k-means),
// global hue / saturation / brightness / temperature, random hues, linked hue rotation (the colour wheel).
import type { Id, Paint, Scene, SceneNode, ShapeNode } from "./types";
import { hexToRgb, hslToHex, luma, rgbToHex, rgbToHsl } from "./looks";

export interface Swatch { c: string; n: number }      // a colour (#rrggbb, lower case) and how often it is used
export type ColorMap = Record<string, string>;
const six = (c: string) => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); return m ? "#" + m[1].toLowerCase() : null; };
const tail = (c: string) => { const m = /^#?[0-9a-f]{6}([0-9a-f]{2})$/i.exec(c.trim()); return m ? m[1] : ""; };

// the shapes an operation works on: the selection (groups -> their shapes) or the whole scene
export function shapesIn(s: Scene, ids: Id[]): ShapeNode[] {
  const out: ShapeNode[] = [], seen = new Set<Id>();
  const eat = (n: SceneNode | undefined) => { if (!n || seen.has(n.id)) return; seen.add(n.id); if (n.kind === "shape") out.push(n); else n.children.forEach((c) => eat(s.nodes[c])); };
  (ids.length ? ids : s.root).forEach((id) => eat(s.nodes[id]));
  return out;
}
function eachColor(n: ShapeNode, f: (c: string) => string): ShapeNode {
  const P = (p: Paint | null): Paint | null => {
    if (!p) return p;
    switch (p.type) {
      case "solid": return { ...p, color: f(p.color) };
      case "linear": case "radial": return { ...p, stops: p.stops.map((q) => ({ ...q, color: f(q.color) })) };
      case "freeform": return { ...p, points: p.points.map((q) => ({ ...q, color: f(q.color) })) };
      case "pattern": return { ...p, color: f(p.color), bg: p.bg ? f(p.bg) : p.bg };
      case "texture": return { ...p, tint: f(p.tint), bg: p.bg ? f(p.bg) : p.bg };
      default: return p;
    }
  };
  const ex = n.extra as { shade?: { color: string; hi: string }; cast?: { color?: string } } | undefined;
  const extra = ex && (ex.shade || ex.cast?.color) ? { ...ex, ...(ex.shade ? { shade: { ...ex.shade, color: f(ex.shade.color), hi: f(ex.shade.hi) } } : {}), ...(ex.cast?.color ? { cast: { ...ex.cast, color: f(ex.cast.color) } } : {}) } : n.extra;
  return { ...n, fill: P(n.fill), stroke: n.stroke ? { ...n.stroke, color: f(n.stroke.color) } : n.stroke, ...(n.glow ? { glow: { ...n.glow, color: f(n.glow.color) } } : {}), ...(extra !== n.extra ? { extra } : {}) } as ShapeNode;
}
// the artwork's colours, most used first
export function collectColors(s: Scene, ids: Id[]): Swatch[] {
  const cnt = new Map<string, number>();
  for (const n of shapesIn(s, ids)) eachColor(n, (c) => { const k = six(c); if (k) cnt.set(k, (cnt.get(k) ?? 0) + 1); return c; });
  return [...cnt].map(([c, n]) => ({ c, n })).sort((a, b) => b.n - a.n || luma(a.c) - luma(b.c));
}
// apply old -> new (each colour keeps its alpha)
export function applyColorMap(s: Scene, ids: Id[], map: ColorMap): Scene {
  const nodes = { ...s.nodes }; let changed = false;
  for (const n of shapesIn(s, ids)) {
    const m = eachColor(n, (c) => { const k = six(c), to = k ? map[k] : undefined; return to && to !== k ? to + tail(c) : c; });
    if (JSON.stringify(m) !== JSON.stringify(n)) { nodes[n.id] = m; changed = true; }
  }
  return changed ? { ...s, nodes } : s;
}

// ---- colour tools: each returns new colours for the current list ----
const hsl = (c: string) => rgbToHsl(...hexToRgb(c));
// global: hue shift (deg), saturation / brightness (-1..1), temperature (-1 cool .. 1 warm)
export function adjust(c: string, a: { hue?: number; sat?: number; bright?: number; temp?: number }): string {
  let [h, s, l] = hsl(c);
  h += a.hue ?? 0; s = Math.max(0, Math.min(1, s * (1 + (a.sat ?? 0)))); const b = a.bright ?? 0; l = Math.max(0, Math.min(1, b >= 0 ? l + (1 - l) * b : l * (1 + b)));
  let out = hslToHex(h, s, l);
  const t = a.temp ?? 0; if (t) { const [r, g, bl] = hexToRgb(out); out = rgbToHex(r + 40 * t, g + 8 * t, bl - 40 * t); }
  return out;
}
export const HARMONY_RULES = { complementary: [0, 180], split: [0, 150, 210], triad: [0, 120, 240], tetrad: [0, 90, 180, 270], analogous: [-30, 0, 30], "high contrast": [0, 180, 90], monochrome: [0] } as const;
export type HarmonyRule = keyof typeof HARMONY_RULES;
// a harmony from a base colour: the colours are grouped into the rule's hues (by their own hue order) and each keeps its brightness /
// saturation (monochrome: the base hue for all)
export function harmonize(cols: string[], base: string, rule: HarmonyRule): string[] {
  const [bh] = hsl(base), hs = HARMONY_RULES[rule];
  const byHue = cols.map((c, i) => ({ i, h: hsl(c)[0] })).sort((a, b) => a.h - b.h), out = [...cols];
  byHue.forEach((q, k) => { const [, s, l] = hsl(cols[q.i]); out[q.i] = hslToHex(bh + hs[Math.floor((k * hs.length) / Math.max(1, byHue.length))], Math.max(s, 0.25), l); });
  return out;
}
// reduce to n colours: k-means in RGB weighted by use; each colour goes to its cluster's centre
export function reduce(sw: Swatch[], n: number): string[] {
  if (n <= 0 || n >= sw.length) return sw.map((q) => q.c);
  const P = sw.map((q) => hexToRgb(q.c));
  let C = P.slice(0, n).map((p) => [...p] as number[]);
  const nearest = (p: number[]) => { let bi = 0, bd = Infinity; C.forEach((c, i) => { const d = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
  for (let it = 0; it < 15; it++) {
    const acc = C.map(() => [0, 0, 0, 0]);
    P.forEach((p, i) => { const k = nearest(p), w = sw[i].n; acc[k][0] += p[0] * w; acc[k][1] += p[1] * w; acc[k][2] += p[2] * w; acc[k][3] += w; });
    C = C.map((c, i) => (acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : c));
  }
  return P.map((p) => { const c = C[nearest(p)]; return rgbToHex(c[0], c[1], c[2]); });
}
// random hues (saturation / brightness kept), from a seed
export function randomHues(cols: string[], seed: number): string[] {
  let x = seed * 9301 + 49297; const r = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  return cols.map((c) => { const [, s, l] = hsl(c); return hslToHex(r() * 360, s, l); });
}
// the colour wheel: hue (deg) + saturation of a colour, and back (brightness kept)
export const wheelOf = (c: string) => { const [h, s, l] = hsl(c); return { h, s, l }; };
export const fromWheel = (h: number, s: number, l: number) => hslToHex(h, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)));

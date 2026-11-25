// Style kits, moods, cartoon render presets and palette tools (harmony, extraction from the scene, palette swap).
import { defaultLook } from "./doc";
import { geomBox } from "./geom";
import type { Look, Paint, Scene } from "./types";

export interface Kit { id: string; label: string; outline: { color: string; width: number } | null; corner: number; grain: number; note: string }
export const KITS: Kit[] = [
  { id: "night-flat-grain", label: "Night Flat Grain", outline: null, corner: 0, grain: 0.18, note: "flat shapes, no outlines, soft grain (the night reference set)" },
  { id: "western-story", label: "Western Story", outline: { color: "#1c1210", width: 3 }, corner: 2, grain: 0.06, note: "thin dark outlines (the owner's story video)" },
  { id: "kids-cartoon", label: "Kids Cartoon", outline: { color: "#2a1a30", width: 5 }, corner: 14, grain: 0, note: "thick outlines, round corners" },
  { id: "silhouette-dusk", label: "Silhouette Dusk", outline: null, corner: 0, grain: 0.12, note: "dark cut-outs against glowing skies" },
  { id: "bold-flat-poster", label: "Bold Flat Poster", outline: null, corner: 0, grain: 0, note: "big flat colour areas, high contrast" },
];
export const kitOf = (id: string) => KITS.find((k) => k.id === id) || KITS[0];

export type LookPatch = { [K in keyof Look]?: Look[K] extends object ? Partial<Look[K]> : Look[K] };
export interface Mood { id: string; label: string; bg: string; palette: string[]; look: LookPatch }
// moods from the reference images: palette + background + haze / fog / bloom / grade
export const MOODS: Mood[] = [
  { id: "moonlit-blue", label: "Moonlit blue", bg: "#14244f", palette: ["#0b1430", "#14244f", "#1f3a73", "#2c5596", "#4a7bc0", "#8fb4e8", "#e9f0ff", "#f6c35b"], look: { haze: { color: "#4a7bc0", strength: 0.55 }, bloom: { strength: 0.5, threshold: 0.72, radius: 30 }, grain: { amount: 0.18, size: 1.5 }, vignette: 0.35 } },
  { id: "purple-dusk", label: "Purple dusk", bg: "#3a2a5e", palette: ["#1a1233", "#2e2057", "#4b3585", "#6a4c9c", "#9d7bd8", "#d9c4ff", "#ff9fb2", "#ffd6a0"], look: { haze: { color: "#9d7bd8", strength: 0.5 }, bloom: { strength: 0.45, threshold: 0.7, radius: 34 }, grain: { amount: 0.15, size: 1.5 }, vignette: 0.3 } },
  { id: "campfire-night", label: "Campfire night", bg: "#0f1d3d", palette: ["#08112a", "#0f1d3d", "#1b3263", "#2d4c8a", "#ffb347", "#ff7a2f", "#ffe1a0", "#e7c1a5"], look: { haze: { color: "#2d4c8a", strength: 0.6 }, bloom: { strength: 0.8, threshold: 0.62, radius: 40 }, grain: { amount: 0.22, size: 1.6 }, vignette: 0.45, grade: { saturation: 0.1 } } },
  { id: "desert-sunset", label: "Desert sunset", bg: "#ff8a5c", palette: ["#2b1a2e", "#5a2e45", "#a8475a", "#e86f5a", "#ff9f5a", "#ffd39a", "#3a2b2b", "#f6e3c1"], look: { haze: { color: "#ffb38a", strength: 0.5 }, bloom: { strength: 0.4, threshold: 0.75, radius: 30 }, grain: { amount: 0.1, size: 1.5 }, grade: { contrast: 0.08, saturation: 0.1 } } },
  { id: "volcanic-red", label: "Volcanic red", bg: "#e5543a", palette: ["#2a2433", "#4a3f4f", "#6b6070", "#e5543a", "#ff8c3a", "#ffd23a", "#fff1b0", "#a8a0a8"], look: { haze: { color: "#ff9a6a", strength: 0.35 }, bloom: { strength: 0.6, threshold: 0.68, radius: 36 }, grade: { contrast: 0.12, saturation: 0.15 } } },
  { id: "golden-hour", label: "Golden hour", bg: "#f2b46b", palette: ["#3b2a1e", "#6b4a2e", "#a8743e", "#e0a35a", "#f6cf8a", "#fff0c9", "#5b7a3a", "#2e4a2a"], look: { haze: { color: "#f6cf8a", strength: 0.45 }, rays: { strength: 0.5, x: 0.8, y: 0.25, color: "#fff0c9", length: 0.6 }, bloom: { strength: 0.35, threshold: 0.78, radius: 28 }, grade: { tint: "#ffd8a0", tintAmount: 0.12 } } },
  { id: "misty-morning", label: "Misty morning", bg: "#c8d6e0", palette: ["#3a4a56", "#5a6c78", "#7f919c", "#a8b8c2", "#d4dfe6", "#f1f5f7", "#8aa58a", "#5e7a62"], look: { haze: { color: "#e3ecf1", strength: 0.75 }, fog: { color: "#eef3f6", density: 0.55, top: 0.55, bottom: 1 }, grade: { contrast: -0.1, saturation: -0.15 } } },
  { id: "snow-night", label: "Snow night", bg: "#22325a", palette: ["#121a33", "#22325a", "#3c5288", "#6e86bd", "#b6c6e6", "#f2f6ff", "#ffcf7a", "#2f4a3a"], look: { haze: { color: "#6e86bd", strength: 0.55 }, bloom: { strength: 0.45, threshold: 0.75, radius: 28 }, grain: { amount: 0.12, size: 1.5 }, vignette: 0.3 } },
];
// cartoon render presets: only the finishing (post) settings
export const RENDER_PRESETS: { id: string; label: string; look: LookPatch }[] = [
  { id: "clean-flat", label: "Clean flat", look: { bloom: { strength: 0 }, rays: { strength: 0 }, fog: { density: 0 }, grain: { amount: 0 }, vignette: 0, grade: { exposure: 0, contrast: 0, saturation: 0, tintAmount: 0 } } },
  { id: "soft-glow", label: "Soft glow", look: { bloom: { strength: 0.6, threshold: 0.7, radius: 32 }, grain: { amount: 0.12, size: 1.5 }, vignette: 0.3 } },
  { id: "grainy-print", label: "Grainy print", look: { grain: { amount: 0.35, size: 2 }, vignette: 0.25, grade: { contrast: 0.06 } } },
  { id: "dreamy-rays", label: "Dreamy rays", look: { bloom: { strength: 0.7, threshold: 0.65, radius: 44 }, rays: { strength: 0.6, length: 0.7 }, grain: { amount: 0.1, size: 1.5 } } },
  { id: "poster-pop", label: "Poster pop", look: { grade: { contrast: 0.15, saturation: 0.2 }, grain: { amount: 0.05, size: 1.5 }, vignette: 0.15 } },
];
export function applyPatch(L: Look, p: LookPatch): Look {
  const out = { ...L } as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) out[k] = v && typeof v === "object" ? { ...(L as unknown as Record<string, object>)[k], ...v } : v;
  return out as unknown as Look;
}
export const lookFromMood = (m: Mood, keepKit: string) => applyPatch({ ...defaultLook(), kit: keepKit }, m.look);

// ---- colour maths -------------------------------------------------------------------------------------------
export const hexToRgb = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
export const rgbToHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
export const luma = (c: string) => { const [r, g, b] = hexToRgb(c); return 0.299 * r + 0.587 * g + 0.114 * b; };

export const HARMONIES = ["complementary", "analogous", "triadic", "split", "tetradic", "monochrome"] as const;
// a palette from one base colour: the scheme's hues, each in a dark / mid / light value so it works for depth layers
export function harmony(base: string, kind: (typeof HARMONIES)[number]): string[] {
  const [h, s, l] = rgbToHsl(...hexToRgb(base));
  const hues = { complementary: [0, 180], analogous: [-30, 0, 30], triadic: [0, 120, 240], split: [0, 150, 210], tetradic: [0, 90, 180, 270], monochrome: [0] }[kind];
  const out: string[] = [];
  const vals = kind === "monochrome" ? [0.12, 0.25, 0.4, 0.55, 0.7, 0.85] : [Math.max(0.12, l - 0.25), l, Math.min(0.88, l + 0.25)];
  for (const d of hues) for (const v of vals) out.push(hslToHex(h + d, kind === "monochrome" ? s : Math.min(1, s * (v < l ? 1.1 : 0.9)), v));
  return [...new Set(out)];
}

// the colours a paint uses
export const paintColors = (p: Paint | null): string[] => !p ? [] : p.type === "solid" ? [p.color] : p.type === "linear" || p.type === "radial" ? p.stops.map((s) => s.color) : p.type === "freeform" ? p.points.map((q) => q.color) : p.type === "texture" ? [...(p.bg ? [p.bg] : []), ...(p.tintAmount > 0 ? [p.tint] : [])] : [p.color, ...(p.bg ? [p.bg] : [])];
// one-click palette extraction: colours of the scene weighted by the area they cover, clustered (k-means in RGB) to n colours, dark to light
export function extractPalette(scene: Scene, n = 8): string[] {
  const samples: { c: [number, number, number]; w: number }[] = [];
  for (const nd of Object.values(scene.nodes)) {
    if (nd.kind !== "shape") continue;
    const g = nd.geom, area = g.type === "rect" ? g.w * g.h : g.type === "ellipse" ? Math.PI * g.rx * g.ry : g.type === "polygon" ? 2.5 * g.radius * g.radius : 4000;
    const cols = paintColors(nd.fill);
    for (const c of cols) samples.push({ c: hexToRgb(c), w: (Math.abs(area * nd.t.sx * nd.t.sy) + 1) / cols.length });
  }
  samples.push({ c: hexToRgb(scene.frame.bg), w: scene.frame.w * scene.frame.h * 0.3 });
  if (!samples.length) return [];
  const k = Math.min(n, samples.length);
  let cent = [...samples].sort((a, b) => b.w - a.w).slice(0, k).map((s) => [...s.c] as [number, number, number]);
  for (let it = 0; it < 12; it++) {
    const acc = cent.map(() => [0, 0, 0, 0]);
    for (const s of samples) { let bi = 0, bd = Infinity; cent.forEach((c, i) => { const d = (c[0] - s.c[0]) ** 2 + (c[1] - s.c[1]) ** 2 + (c[2] - s.c[2]) ** 2; if (d < bd) { bd = d; bi = i; } }); const a = acc[bi]; a[0] += s.c[0] * s.w; a[1] += s.c[1] * s.w; a[2] += s.c[2] * s.w; a[3] += s.w; }
    cent = cent.map((c, i) => (acc[i][3] ? [acc[i][0] / acc[i][3], acc[i][1] / acc[i][3], acc[i][2] / acc[i][3]] : c));
  }
  return [...new Set(cent.map((c) => rgbToHex(...c)))].sort((a, b) => luma(a) - luma(b));
}
// palette swap: every colour in the scene goes to the palette colour with the same rank of brightness (keeps the light / dark structure)
export function swapPalette(scene: Scene, palette: string[]): Scene {
  if (!palette.length) return scene;
  const used = new Set<string>();
  for (const nd of Object.values(scene.nodes)) if (nd.kind === "shape") { paintColors(nd.fill).forEach((c) => used.add(c.toLowerCase())); if (nd.stroke) used.add(nd.stroke.color.toLowerCase()); }
  used.add(scene.frame.bg.toLowerCase());
  const src = [...used].sort((a, b) => luma(a) - luma(b)), dst = [...palette].sort((a, b) => luma(a) - luma(b));
  const map = new Map<string, string>(src.map((c, i) => [c, dst[Math.round((i / Math.max(1, src.length - 1)) * (dst.length - 1))]]));
  const m = (c: string) => map.get(c.toLowerCase()) ?? c;
  const mp = (p: Paint | null): Paint | null => !p ? p : p.type === "solid" ? { ...p, color: m(p.color) } : p.type === "linear" || p.type === "radial" ? { ...p, stops: p.stops.map((s) => ({ ...s, color: m(s.color) })) } : p.type === "freeform" ? { ...p, points: p.points.map((q) => ({ ...q, color: m(q.color) })) } : p.type === "texture" ? { ...p, bg: p.bg ? m(p.bg) : null, tint: m(p.tint) } : { ...p, color: m(p.color), bg: p.bg ? m(p.bg) : null };
  const nodes = { ...scene.nodes };
  for (const [id, nd] of Object.entries(nodes)) if (nd.kind === "shape") nodes[id] = { ...nd, fill: mp(nd.fill), stroke: nd.stroke ? { ...nd.stroke, color: m(nd.stroke.color) } : null };
  return { ...scene, nodes, frame: { ...scene.frame, bg: m(scene.frame.bg) } };
}

// pick a style kit = restyle the scene: outlines on every shape (generated items too; the width stays the same on screen whatever the item's
// scale), rounded rectangle corners, the kit's grain. Outlines / corners that came from the previous kit are replaced, the user's own kept.
const NO_OUTLINE = new Set(["sky", "stars", "moon"]);
// outline width on screen for an item h world units tall: the kit width on big things, thinner on small ones (grass stays readable)
export const outlineWorld = (kitW: number, h: number) => kitW * Math.min(1, Math.max(0.18, h / 220));
export function applyKit(scene: Scene, id: string): Scene {
  const prev = kitOf(scene.look.kit), kit = kitOf(id), nodes = { ...scene.nodes };
  for (const n of Object.values(scene.nodes)) {
    if (n.kind !== "shape") continue;
    const par = n.parent ? scene.nodes[n.parent] : null, asset = par && par.kind === "group" ? par.gen?.asset : undefined;
    if ((n.blend && n.blend !== "normal") || n.name.endsWith("cast shadow") || (asset && NO_OUTLINE.has(asset))) continue;
    let m = n;
    const fromPrev = !n.stroke || (prev.outline && n.stroke.color === prev.outline.color);
    if (fromPrev) { const s = (Math.abs(n.t.sx) + Math.abs(n.t.sy)) / 2 || 1, b = geomBox(n.geom), hw = (b.y1 - b.y0) * s; m = { ...m, stroke: kit.outline ? { color: kit.outline.color, width: outlineWorld(kit.outline.width, hw) / s } : null }; }
    if (m.geom.type === "rect" && (!m.geom.r || m.geom.r === prev.corner)) m = { ...m, geom: { ...m.geom, r: kit.corner || undefined } };
    if (m !== n) nodes[n.id] = m;
  }
  return { ...scene, nodes, look: { ...scene.look, kit: kit.id, grain: { ...scene.look.grain, amount: kit.grain } } };
}

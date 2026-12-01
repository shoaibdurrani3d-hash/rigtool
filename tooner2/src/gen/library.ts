// My library: the owner's own art as generator assets. One drawing in, variations out automatically:
//  - shape: a smooth warp of the outlines (the base stays planted), small changes of proportion, each layer a little wider / narrower
//  - parts: layers with the same name (e.g. "crown", "trunk" groups in Illustrator) are mixed between several drawings of the same kind
//  - colour: the art's colours become slots (generator swatches / themes recolour them); every variant shifts hue / lightness a little
// Then every generator, symbol tool, edge style, cast shadow and wind sway works on it like on a built-in item.
import type { Paint, Scene, ShapeNode, Stroke, UserAsset, UserPart } from "../core/types";
import { affMul, affOf, geomBox, textBox, type Aff } from "../core/geom";
import { hexToRgb, hslToHex, rgbToHsl } from "../core/looks";
import { ASSETS, type AssetMeta, type BuildCtx, type Item, type Part } from "./assets";
import { mapD, polyD, samplePath } from "./field";
import { noise2, range, type R } from "./rand";
import { svgToParts } from "./svg";

export const STD_H = 200;      // imported art is scaled to this height (the generator Size slider sets the real size)
const LS = "t2.mylib";
const pBox = (d: string) => { const n = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); } return { x0, y0, x1, y1 }; };
const uidU = () => ("u:" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36)) as `u:${string}`;

// ---- paints: move / scale coordinates, map colours ---------------------------------------------------------------
const mapPaint = (p: Paint | null, f: (x: number, y: number) => [number, number], sc: number, col: (c: string) => string = (c) => c): Paint | null => {
  if (!p) return null;
  if (p.type === "solid") return { ...p, color: col(p.color) };
  if (p.type === "linear") { const a = f(p.x0, p.y0), b = f(p.x1, p.y1); return { ...p, x0: a[0], y0: a[1], x1: b[0], y1: b[1], stops: p.stops.map((s) => ({ ...s, color: col(s.color) })) }; }
  if (p.type === "radial") { const c = f(p.cx, p.cy); return { ...p, cx: c[0], cy: c[1], r: p.r * sc, stops: p.stops.map((s) => ({ ...s, color: col(s.color) })) }; }
  if (p.type === "freeform") return { ...p, points: p.points.map((q) => { const c = f(q.x, q.y); return { ...q, x: c[0], y: c[1], color: col(q.color) }; }) };
  if (p.type === "texture") { const o = f(p.ox, p.oy); return { ...p, ox: o[0], oy: o[1], bg: p.bg ? col(p.bg) : null, tint: col(p.tint), scale: p.scale * sc }; }
  return { ...p, color: col(p.color), bg: p.bg ? col(p.bg) : null, scale: p.scale * sc };
};
const paintColors = (p: Paint | null): string[] => !p ? [] : p.type === "solid" ? [p.color] : p.type === "linear" || p.type === "radial" ? p.stops.map((s) => s.color) : p.type === "freeform" ? p.points.map((q) => q.color) : p.type === "texture" ? (p.bg ? [p.bg] : []) : [p.color, ...(p.bg ? [p.bg] : [])];
const base6 = (c: string) => c.slice(0, 7).toLowerCase();

// raw parts (any position / size) -> an asset: ground point = bottom centre, height STD_H, colour slots
export function makeAsset(name: string, raw: UserPart[], kind: UserAsset["kind"] = "solid"): UserAsset {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of raw) { const b = pBox(p.d); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  const k = STD_H / Math.max(1e-6, y1 - y0), cx = (x0 + x1) / 2, f = (x: number, y: number): [number, number] => [(x - cx) * k, (y - y1) * k];
  const parts = raw.map((p) => ({ ...p, d: mapD(p.d, f), fill: mapPaint(p.fill, f, k), stroke: p.stroke ? { ...p.stroke, width: p.stroke.width * k } : null }));
  const slots = [...new Set(parts.flatMap((p) => [...paintColors(p.fill), ...(p.stroke ? [p.stroke.color] : [])]).map(base6))].slice(0, 12);
  return { id: uidU(), name, kind, h: STD_H, w: (x1 - x0) * k, flip: false, sources: [{ name, parts }], slots };
}
export function assetFromSVG(name: string, text: string, kind?: UserAsset["kind"]): { asset: UserAsset; warnings: string[] } {
  const r = svgToParts(text), a = makeAsset(name, r.parts, kind ?? guessKind(name, r.parts));
  return { asset: { ...a, ...(r.hidden.length ? { offLayers: r.hidden } : {}), ...(r.cat ? { cat: r.cat } : {}) }, warnings: r.warnings };
}
// another drawing of the same asset (parts of layers with the same name get mixed)
export function addSource(a: UserAsset, name: string, text: string): UserAsset {
  const b = makeAsset(name, svgToParts(text).parts, a.kind);
  return { ...a, sources: [...a.sources, { name, parts: b.sources[0].parts }], slots: [...new Set([...a.slots, ...b.slots])].slice(0, 12) };
}
const guessKind = (name: string, parts: UserPart[]): UserAsset["kind"] => /tree|grass|flower|plant|bush|leaf|fern|reed|palm|weed/i.test(name + parts.map((p) => p.layer + p.name).join(" ")) ? "plant" : /cloud|bird|balloon|lantern/i.test(name) ? "sky" : "solid";

// selected shapes -> an asset (art drawn in Tooner): every geometry becomes path data in world space, then normalised
export function assetFromShapes(name: string, scene: Scene, shapes: ShapeNode[]): UserAsset {
  const raw: UserPart[] = [];
  for (const n of shapes) {
    let m: Aff = affOf(n.t); let p = n.parent ? scene.nodes[n.parent] : undefined;
    while (p) { m = affMul(affOf(p.t), m); p = p.parent ? scene.nodes[p.parent] : undefined; }
    const f = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
    const d = geomD(n.geom);
    if (!d) continue;
    raw.push({ name: n.name, layer: n.name.split(" · ").pop() || "main", d: mapD(d, f), fill: mapPaint(n.fill, f, sc), stroke: n.stroke ? { ...n.stroke, width: n.stroke.width * sc } : null, opacity: n.opacity });
  }
  if (!raw.length) throw new Error("Select some shapes first");
  return makeAsset(name, raw, guessKind(name, raw));
}
const K = 0.5523;
function geomD(g: ShapeNode["geom"]): string {
  switch (g.type) {
    case "path": return g.d;
    case "multi": return g.parts.map(geomD).join(" ");
    case "text": { const b = textBox(g); return polyD([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]); }
    case "rect": { const w = g.w / 2, h = g.h / 2, r = Math.min(g.r ?? 0, w, h); if (!r) return polyD([[-w, -h], [w, -h], [w, h], [-w, h]]); const k = r * K; return `M ${-w + r} ${-h} L ${w - r} ${-h} C ${w - r + k} ${-h} ${w} ${-h + r - k} ${w} ${-h + r} L ${w} ${h - r} C ${w} ${h - r + k} ${w - r + k} ${h} ${w - r} ${h} L ${-w + r} ${h} C ${-w + r - k} ${h} ${-w} ${h - r + k} ${-w} ${h - r} L ${-w} ${-h + r} C ${-w} ${-h + r - k} ${-w + r - k} ${-h} ${-w + r} ${-h} Z`; }
    case "ellipse": { const a = g.rx, b = g.ry; return `M ${a} 0 C ${a} ${b * K} ${a * K} ${b} 0 ${b} C ${-a * K} ${b} ${-a} ${b * K} ${-a} 0 C ${-a} ${-b * K} ${-a * K} ${-b} 0 ${-b} C ${a * K} ${-b} ${a} ${-b * K} ${a} 0 Z`; }
    case "polygon": { const n = Math.max(3, Math.round(g.sides)), st = g.star && g.star > 0 && g.star < 1, k = st ? n * 2 : n, pts: [number, number][] = []; for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / k, r = st && i % 2 ? g.radius * g.star! : g.radius; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } return polyD(pts); }
    case "bezier": { if (!g.nodes.length) return ""; let d = `M ${g.nodes[0].x} ${g.nodes[0].y}`; const n = g.nodes.length; for (let i = 0; i < (g.closed ? n : n - 1); i++) { const a = g.nodes[i], b = g.nodes[(i + 1) % n]; d += ` C ${a.x + a.ox} ${a.y + a.oy} ${b.x + b.ix} ${b.y + b.iy} ${b.x} ${b.y}`; } return g.closed ? d + " Z" : d; }
  }
}

// ---- automatic variation (the generator's builder for a user asset) ----------------------------------------------
function shiftColor(c: string, dh: number, ds: number, dl: number) { const a = c.length > 7 ? c.slice(7) : "", [h, s, l] = rgbToHsl(...hexToRgb(c)); return hslToHex((h + dh + 360) % 360, Math.max(0, Math.min(1, s + ds)), Math.max(0, Math.min(1, l + dl))) + a; }
export function buildUser(a: UserAsset, r: R, c: BuildCtx): Item {
  const v = Math.max(0, Math.min(1, c.variation ?? 0.6)), k = c.size / a.h;
  // which drawing each layer comes from (mix-and-match between sources)
  const layers = [...new Set(a.sources.flatMap((s) => s.parts.map((p) => p.layer)))];
  const pickSrc = (layer: string) => { const has = a.sources.filter((s) => s.parts.some((p) => p.layer === layer)); return has[Math.floor(r() * has.length)] ?? a.sources[0]; };
  const parts1: UserPart[] = a.sources.length > 1 ? layers.flatMap((L) => pickSrc(L).parts.filter((p) => p.layer === L)) : a.sources[0].parts;
  // layer switches (round 8f): on / off / mix (on for about half the items) - "lay:<name>" in the generator options
  const keep = new Map(layers.map((L) => { const st = layerState(a, c.opts, L); return [L, st === "on" || (st === "mix" && r() < 0.5)] as const; }));
  const parts0 = parts1.filter((p) => keep.get(p.layer) !== false);
  // proportions: the whole item a little taller / wider, each layer a little wider or narrower around its own centre
  const sx = 1 + range(r, -0.14, 0.14) * v, sy = 1 + range(r, -0.16, 0.16) * v;
  const lay = new Map<string, { cx: number; k: number }>();
  for (const L of layers) { let x0 = Infinity, x1 = -Infinity; for (const p of parts0) if (p.layer === L) { const b = pBox(p.d); x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); } lay.set(L, { cx: (x0 + x1) / 2, k: layers.length > 1 ? 1 + range(r, -0.12, 0.12) * v : 1 }); }
  // smooth warp: low-frequency noise, faded to nothing at the ground so the item stays planted
  const s1 = Math.floor(r() * 1e4), s2 = s1 + 77, lam = a.h * range(r, 0.35, 0.6), amp = a.h * 0.045 * v;
  const warp = (x: number, y: number, L: string): [number, number] => {
    const q = lay.get(L), lx = q ? q.cx + (x - q.cx) * q.k : x;
    const plant = Math.min(1, Math.max(0, -y / (a.h * 0.22)));
    const wx = (noise2(lx / lam, y / lam, s1) - 0.5) * 2 * amp * plant, wy = (noise2(lx / lam, y / lam, s2) - 0.5) * 2 * amp * plant;
    return [(lx + wx) * sx * k, (y + wy) * sy * k];
  };
  // colours: generator swatches map slot i -> colour i; then a small per-variant hue / lightness shift
  const dh = range(r, -9, 9) * v, dl = range(r, -0.06, 0.06) * v, ds = range(r, -0.06, 0.06) * v;
  const slot = new Map(a.slots.map((s, i) => [s, c.colors[i] ?? s]));
  const col = (cc: string) => { const b = base6(cc), alpha = cc.length > 7 ? cc.slice(7) : ""; return shiftColor((slot.get(b) ?? b) + alpha, dh, ds, dl); };
  const parts: Part[] = parts0.map((p) => {
    const f = (x: number, y: number) => warp(x, y, p.layer);
    return { name: p.name, layer: p.layer, d: mapD(p.d, f), fill: mapPaint(p.fill, f, k * (sx + sy) / 2, col), stroke: p.stroke ? { color: col(p.stroke.color), width: p.stroke.width * k } as Stroke : null, opacity: p.opacity, sil: true, ...(p.obj ? { obj: p.obj } : {}) };
  });
  return { parts, h: a.h * sy * k };
}

export type LayerState = "on" | "off" | "mix";
export const layerNames = (a: UserAsset) => [...new Set(a.sources.flatMap((s) => s.parts.map((p) => p.layer)))];
export const layerState = (a: UserAsset, opts: Record<string, unknown> | undefined, L: string): LayerState => { const v = opts?.["lay:" + L]; return v === "on" || v === "off" || v === "mix" ? v : a.offLayers?.includes(L) ? "off" : "on"; };
// ---- registry: user assets become generator assets ---------------------------------------------------------------
const MOTION = { plant: { type: "sway" as const, strength: 0.5, stiffness: 0.5, flutter: 0.4 }, solid: null, sky: { type: "drift" as const, speed: 12 } };
const REG = new Map<string, UserAsset>();      // every user asset known in this session (library + opened scenes)
export function register(a: UserAsset) {
  REG.set(a.id, a);
  const meta: AssetMeta = { id: a.id, label: a.name, kind: "item", size: a.kind === "sky" ? 120 : 200, density: a.kind === "plant" ? 0.3 : 0.12, colors: [...a.slots], motion: MOTION[a.kind], flip: a.flip, flat: a.kind === "sky", build: (r, c) => buildUser(a, r, c) };
  (ASSETS as Record<string, AssetMeta>)[a.id] = meta;
}
export function unregister(id: string) { delete (ASSETS as Record<string, AssetMeta>)[id]; }
export const ensureLib = (scene: Scene) => { for (const a of Object.values(scene.lib ?? {})) if (!(ASSETS as Record<string, AssetMeta>)[a.id] || (ASSETS as Record<string, AssetMeta>)[a.id].label !== a.name) register(a); };
export const withAsset = (scene: Scene, id: string): Scene => { if (!id.startsWith("u:")) return scene; const a = REG.get(id) ?? scene.lib?.[id]; return a && scene.lib?.[id] !== a ? { ...scene, lib: { ...scene.lib, [id]: a } } : scene; };

// the personal library (this computer): localStorage; export / import as one .t2lib.json file to back up or share
let cache: UserAsset[] | null = null;
export function myLib(): UserAsset[] {
  if (!cache) { try { cache = JSON.parse(localStorage.getItem(LS) || "[]"); } catch { cache = []; } cache!.forEach(register); }
  return cache!;
}
export function saveLib(list: UserAsset[]) { cache = list; list.forEach(register); try { localStorage.setItem(LS, JSON.stringify(list)); } catch (e) { throw new Error("The library is too big for the browser storage: export it to a file (" + (e as Error).message + ")"); } }
export const exportLib = () => JSON.stringify({ format: "tooner2-library", version: 1, assets: myLib() }, null, 1);
export function importLib(text: string): number {
  const j = JSON.parse(text); if (j.format !== "tooner2-library" || !Array.isArray(j.assets)) throw new Error("Not a Tooner 2 library file");
  const have = new Set(myLib().map((a) => a.id)), add = (j.assets as UserAsset[]).filter((a) => a && typeof a.id === "string" && a.id.startsWith("u:") && Array.isArray(a.sources) && !have.has(a.id));
  saveLib([...myLib(), ...add]);
  return add.length;
}
// samples a user asset's outline (for thumbnails' bounds)
export const assetBounds = (a: UserAsset) => { const pts = a.sources[0].parts.flatMap((p) => samplePath(p.d, 2).flatMap((s) => s.pts)); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
export { geomBox };

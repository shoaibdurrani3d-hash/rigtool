// Paint brush (Shift+B): vector brush strokes with brush settings - size, hardness (hard edge .. soft airbrush edge), opacity, tip (round or a
// flat calligraphy nib at an angle), pen pressure (size / opacity), tapered ends, stabilizer (smooth hand), smoothing (fewer points).
// Built-in presets + your own presets (saved on this computer). Each stroke is one filled shape (soft = its edge is feathered).
// Shape brushes (Make brush from selection, like Illustrator): Art = your art stretched along the stroke, Scatter = copies along it (size /
// turn / offset jitter), Pattern = your art repeated end to end, bending with the stroke. A shape-brush stroke = a group of your art's shapes.
import { useState } from "react";
import { addNodes, makeShape, uid } from "../core/doc";
import type { GroupNode, Paint, Scene, ShapeNode, Stroke } from "../core/types";
import { geomToPaths, mapPaths, parseD, toD } from "../core/paths";
import { worldAff, affApply } from "../core/geom";
import { mapPaint } from "./transformTool";
import { recentre } from "../core/geom";
import { fitPath, ribbon, sampleNodes } from "../core/fit";
import { useApp } from "./store";
import { deletePreset as deletePresetStore, presetsOf, savePreset as savePresetStore, usePresetList } from "./presetStore";
import type { Preset } from "../core/presets";
import { PresetActions, UserCreatedHead } from "./presetUI";
import type { Ptr, ToolHandler } from "./tools";
import { toggleBrushWin, useBrushWin } from "./brushSettings";
import { DYN0, SCAT0, XFER0, PROTECT, fullRecipe, paintBrushStroke, type BrushData, type DabRecipe } from "../core/brushEngine";

export interface BrushArt { parts: { name: string; d: string; fill: Paint | null; stroke: Stroke | null; opacity: number }[]; w: number; h: number }      // centred: x along the stroke (-w/2..w/2), y across
export type BrushKind = "paint" | "art" | "scatter" | "pattern";
export interface BrushSettings { kind?: BrushKind; art?: BrushArt; spacing?: number; jitterSize?: number; jitterRot?: number; jitterOffset?: number; alongPath?: boolean; size: number; hardness: number; opacity: number; tip: "round" | "flat"; angle: number; roundness: number; pressureSize: boolean; pressureOpacity: boolean; taper: number; stabilizer: number; smooth: number;
  dab?: DabRecipe; join?: boolean; pulled?: boolean; catchUp?: boolean; catchEnd?: boolean; zoomAdj?: boolean }      // BR1: dab = the engine's recipe (Brush Settings); join = vector "Join into one shape" (the older filled outline); pulled / catchUp / catchEnd / zoomAdj = Photoshop's Smoothing options (stabilizer = Smoothing %)
// BR1: the recipe of a brush (older presets: from their tip / hardness / pressure / taper)
export function recipeOf(b: BrushSettings): DabRecipe {
  if (b.dab) return fullRecipe(b.dab);
  return fullRecipe({ tip: "round", hardness: b.hardness, spacing: b.hardness < 0.5 ? 0.08 : 0.1, angle: b.tip === "flat" ? b.angle : 0, roundness: b.tip === "flat" ? b.roundness : 1, taper: b.taper * 0.5,
    dyn: { ...DYN0, on: b.pressureSize, sizeC: "pressure", minD: 0.1 }, xfer: { ...XFER0, on: b.pressureOpacity, opC: "pressure" } });
}
export const ensureDab = (): DabRecipe => (brush.dab = recipeOf(brush));      // the panel edits brush.dab from now on
export interface BrushPreset { name: string; s: BrushSettings; mine?: boolean }
const base: BrushSettings = { size: 16, hardness: 1, opacity: 1, tip: "round", angle: 45, roundness: 1, pressureSize: true, pressureOpacity: false, taper: 0.3, stabilizer: 0.3, smooth: 0.4 };
export const BRUSH_PRESETS: BrushPreset[] = [
  { name: "Hard round", s: { ...base } },
  { name: "Soft round", s: { ...base, size: 30, hardness: 0.3, opacity: 0.85 } },
  { name: "Airbrush", s: { ...base, size: 70, hardness: 0, opacity: 0.35, taper: 0, pressureOpacity: true, pressureSize: false } },
  { name: "Ink pen", s: { ...base, size: 8, taper: 0.8, stabilizer: 0.5 } },
  { name: "Calligraphy", s: { ...base, size: 22, tip: "flat", angle: 40, roundness: 0.18, taper: 0.2 } },
  { name: "Marker", s: { ...base, size: 24, hardness: 0.85, opacity: 0.7, taper: 0, pressureSize: false } },
  { name: "Pencil", s: { ...base, size: 4, hardness: 0.75, opacity: 0.9, taper: 0.5, stabilizer: 0.1, smooth: 0.15 } },
  { name: "Glow streak", s: { ...base, size: 40, hardness: 0.1, opacity: 0.6, taper: 0.9 } },
  // BR1: tips + dynamics (the full sets come with BR2)
  { name: "Chalk", s: { ...base, size: 36, dab: { tip: "chalk", spacing: 0.22, flow: 0.9, dyn: { ...DYN0, on: true, angJ: 1, sizeC: "pressure", minD: 0.4 } } as DabRecipe } },
  { name: "Charcoal", s: { ...base, size: 28, dab: { tip: "charcoal", spacing: 0.12, flow: 0.8, dyn: { ...DYN0, on: true, angJ: 0.08, angC: "direction", sizeC: "pressure", minD: 0.3 } } as DabRecipe } },
  { name: "Watercolour", s: { ...base, size: 50, opacity: 0.8, dab: { tip: "wet", spacing: 0.3, flow: 0.25, dyn: { ...DYN0, on: true, sizeJ: 0.15, angJ: 1, sizeC: "pressure", minD: 0.5 } } as DabRecipe } },
  { name: "Spatter", s: { ...base, size: 40, dab: { tip: "spatter", spacing: 0.6, dyn: { ...DYN0, on: true, sizeJ: 0.4, angJ: 1, sizeC: "off" }, scat: { ...SCAT0, on: true, scatter: 1, both: true } } as DabRecipe } },
  { name: "Leaves", s: { ...base, size: 30, dab: { tip: "leaf", spacing: 0.9, dyn: { ...DYN0, on: true, sizeJ: 0.4, angJ: 0.15, angC: "direction", sizeC: "off" }, scat: { ...SCAT0, on: true, scatter: 1.2 } } as DabRecipe } },
  { name: "Stars", s: { ...base, size: 26, dab: { tip: "star", spacing: 1.1, dyn: { ...DYN0, on: true, sizeJ: 0.6, angJ: 1, sizeC: "off" }, scat: { ...SCAT0, on: true, scatter: 1.8, both: true, count: 2, countJ: 0.5 } } as DabRecipe } },
  { name: "Grass", s: { ...base, size: 34, dab: { tip: "grass", spacing: 0.35, dyn: { ...DYN0, on: true, sizeJ: 0.4, sizeC: "off" } } as DabRecipe } },
  { name: "Dry bristle", s: { ...base, size: 40, dab: { tip: "bristle", spacing: 0.06, flow: 0.7, dyn: { ...DYN0, on: true, angC: "direction", sizeC: "pressure", minD: 0.5 }, xfer: { ...XFER0, on: true, flowJ: 0.3 } } as DabRecipe } },
];
export const brush: BrushSettings = { ...base };
// K5: your brushes are presets (ui/presetStore.ts: a JSON file each, "User Created"); the names stay as before
export interface BrushPresetX extends BrushPreset { id?: string; p?: Preset<BrushSettings> }
const toB = (p: Preset<BrushSettings>): BrushPresetX => ({ name: p.name, s: { ...base, ...p.data }, mine: true, id: p.id, p });
export function myPresets(): BrushPresetX[] { return presetsOf<BrushSettings>("brush").map(toB); }
export const useMyBrushes = (): BrushPresetX[] => usePresetList<BrushSettings>("brush").map(toB);
export function savePreset(name: string) { void savePresetStore("brush", name, { ...brush }).catch((e) => S().say(String(e))); }
export function deletePreset(name: string) { const p = presetsOf("brush").find((q) => q.name === name); if (p) void deletePresetStore("brush", p.id); }

const S = () => useApp.getState();
type Pt = { x: number; y: number; pr: number; tl?: number; tw?: number; wh?: number; t?: number; dw?: number };      // t = time (ms), dw = how long the pen rested there (Build-up)
// the stroke outline: width along the fitted centre line (pressure, taper, flat nib by direction)
export function strokeOutline(raw: Pt[], b: BrushSettings, zoom = 1): { nodes: ReturnType<typeof fitPath>; avgPr: number } | null {
  if (raw.length < 2) return null;
  const xy = raw.map((q) => [q.x, q.y] as [number, number]), err = (0.3 + b.smooth * 4) / zoom, centre = fitPath(xy, err);
  const samp = sampleNodes(centre, false, 10), cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const length = cum[cum.length - 1] || 1, nib = (b.angle * Math.PI) / 180;
  let s = 0;
  const ws = samp.map((q, i) => {
    if (i) s += Math.hypot(q[0] - samp[i - 1][0], q[1] - samp[i - 1][1]);
    const u = Math.min(1, s / length), at = u * length; let j = 0; while (j < cum.length - 1 && cum[j + 1] < at) j++;
    const pr = b.pressureSize ? Math.max(0.1, raw[j].pr) : 1, t = b.taper ? Math.min(1, (1 - b.taper) + Math.min(u, 1 - u) * (6 / Math.max(0.15, b.taper))) : 1;
    let w = b.size * pr * Math.min(1, t);
    if (b.tip === "flat") { const a = samp[Math.min(samp.length - 1, i + 1)], c = samp[Math.max(0, i - 1)], dir = Math.atan2(a[1] - c[1], a[0] - c[0]); w *= b.roundness + (1 - b.roundness) * Math.abs(Math.sin(dir - nib)); }
    return w;
  });
  return { nodes: fitPath(ribbon(samp, ws), err * 0.3, true), avgPr: raw.reduce((m, q) => m + q.pr, 0) / raw.length };
}
// ---- shape brushes ----
// the selected shapes (groups expanded) as brush art, centred, in page units
export function artFromSelection(sc: Scene, ids: string[]): BrushArt | null {
  const shapes: ShapeNode[] = [], seen = new Set<string>();
  const add = (id: string) => { const n = sc.nodes[id]; if (!n || !n.visible || seen.has(id)) return; seen.add(id); if (n.kind === "group") n.children.forEach(add); else if (!n.name.endsWith("cast shadow")) shapes.push(n); };
  ids.forEach(add); if (!shapes.length) return null;
  const parts = shapes.map((n) => { const m = worldAff(sc, n, false), f = (x: number, y: number) => affApply(m, x, y), k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; return { name: n.name, sp: mapPaths(geomToPaths(n.geom), f), fill: mapPaint(n.fill, f, k), stroke: n.stroke ? { ...n.stroke, width: n.stroke.width * k } : null, opacity: n.opacity }; });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of parts) for (const q of p.sp) for (const v of q.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mv = (x: number, y: number): [number, number] => [x - cx, y - cy];
  return { w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), parts: parts.map((p) => ({ name: p.name, d: toD(mapPaths(p.sp, mv)), fill: mapPaint(p.fill, mv, 1), stroke: p.stroke, opacity: p.opacity })) };
}
// a polyline with arc length: the point / direction at distance s (clamped; past the ends it carries on straight)
function walker(P: [number, number][]) {
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = cum[cum.length - 1] || 1;
  const at = (s: number) => {
    let i = 1; while (i < P.length - 1 && cum[i] < s) i++;
    const a = P[i - 1], b = P[i], seg = cum[i] - cum[i - 1] || 1, t = (s - cum[i - 1]) / seg, dx = (b[0] - a[0]) / seg, dy = (b[1] - a[1]) / seg;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx, dy };
  };
  return { L, at };
}
// the art bent along the stroke: u in 0..1 of the art's length -> from s0 to s1 on the path; across = y scaled by k
function bendArt(art: BrushArt, W: ReturnType<typeof walker>, s0: number, s1: number, k: number, name: string): ShapeNode[] {
  const span = s1 - s0, out: ShapeNode[] = [];
  for (const p of art.parts) {
    const sp = parseD(p.d), dense = mapPaths(sp, (x, y) => [x, y], Math.max(1, Math.min(24, Math.ceil(span / 12))));
    const f = (x: number, y: number): [number, number] => { const q = W.at(s0 + ((x + art.w / 2) / art.w) * span); return [q.x - q.dy * y * k, q.y + q.dx * y * k]; };
    const mid = W.at(s0 + span / 2), ka = span / art.w;
    const n = makeShape({ type: "path", d: toD(mapPaths(dense, f)) }, 0, 0, "#000", name + " · " + p.name);
    n.fill = mapPaint(p.fill, (x, y) => [mid.x + x * ka, mid.y + y * k], Math.sqrt(ka * k)); n.stroke = p.stroke ? { ...p.stroke, width: p.stroke.width * k } : null; n.opacity = p.opacity * brush.opacity;
    out.push(n);
  }
  return out;
}
// one shape-brush stroke along the drawn points -> the shapes (page units)
export function shapeStroke(P: [number, number][], b: BrushSettings, seed = 1): ShapeNode[] {
  const art = b.art; if (!art || P.length < 2) return [];
  const W = walker(P), k = b.size / art.h, out: ShapeNode[] = [];
  let rs = seed; const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  if (b.kind === "art") return bendArt(art, W, 0, W.L, k, "Art brush");
  if (b.kind === "pattern") { const tile = art.w * k, n = Math.max(1, Math.round(W.L / tile)), each = W.L / n; for (let i = 0; i < n; i++) out.push(...bendArt(art, W, i * each, (i + 1) * each, k, "Pattern brush")); return out; }
  // scatter: copies every spacing x size, each turned along the path (or upright) with size / turn / offset jitter
  const step = Math.max(2, (b.spacing ?? 1) * Math.max(art.w * k, b.size * 0.5));
  for (let s = 0; s <= W.L + 1e-6; s += step) {
    const q = W.at(Math.min(s, W.L)), sz = k * (1 + ((rnd() * 2 - 1) * (b.jitterSize ?? 0.2))), rot = (b.alongPath !== false ? Math.atan2(q.dy, q.dx) : 0) + (rnd() * 2 - 1) * (b.jitterRot ?? 0.3) * Math.PI, off = (rnd() * 2 - 1) * (b.jitterOffset ?? 0.3) * b.size;
    const cx = q.x - q.dy * off, cy = q.y + q.dx * off, c = Math.cos(rot), sn = Math.sin(rot), f = (x: number, y: number): [number, number] => [cx + (x * c - y * sn) * sz, cy + (x * sn + y * c) * sz];
    for (const p of art.parts) { const n = makeShape({ type: "path", d: toD(mapPaths(parseD(p.d), f)) }, 0, 0, "#000", "Scatter brush · " + p.name); n.fill = mapPaint(p.fill, f, sz); n.stroke = p.stroke ? { ...p.stroke, width: p.stroke.width * sz } : null; n.opacity = p.opacity * brush.opacity; out.push(n); }
  }
  return out;
}
// BR1: pen samples (pressure, tilt, twist, wheel) evenly along the drawn line (n values, 0..1)
function resample(P: Pt[], key: "pr" | "tl" | "tw" | "wh" | "dw", n = 48): number[] {
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
  const L = cum[cum.length - 1] || 1, out: number[] = []; let j = 0;
  for (let i = 0; i < n; i++) { const at = (i / (n - 1)) * L; while (j < P.length - 2 && cum[j + 1] < at) j++; const f = cum[j + 1] > cum[j] ? (at - cum[j]) / (cum[j + 1] - cum[j]) : 0, a = P[j][key] ?? 0, b = P[Math.min(P.length - 1, j + 1)][key] ?? a; out.push(Math.round((a * (1 - f) + b * f) * 1000) / 1000); }
  return out;
}
const lineGeom = (P: Pt[]) => ({ type: "bezier" as const, closed: false, nodes: P.map((q) => ({ x: q.x, y: q.y, ix: 0, iy: 0, ox: 0, oy: 0 })) });
// the brush data of a stroke drawn with P (the recipe is copied: later edits of the brush don't change it)
export function brushData(P: Pt[], pen: boolean, seed: number): BrushData {
  const r = recipeOf(brush), d: BrushData = { r: JSON.parse(JSON.stringify(r)), seed, pr: resample(P, "pr") };
  if (pen) { d.tl = resample(P, "tl"); d.tw = resample(P, "tw"); d.wh = resample(P, "wh"); }
  if (d.r.protect && PROTECT.tex) d.r.tex = { ...PROTECT.tex, on: d.r.tex.on };      // Protect Texture: the shared grain
  if (d.r.build && P.some((q) => q.dw)) d.dw = resample(P, "dw");
  return d;
}
export function paintBrushTool(): ToolHandler {
  let pts: Pt[] = [], lazy: Pt | null = null, hover: Ptr | null = null, cur: Ptr | null = null, zoom = 1, pen = false, timer = 0, seed = 1;
  const pr = (p: Ptr) => (p.pen ? Math.max(0.05, p.pressure) : 1);
  const at = (p: Ptr): Pt => ({ x: p.wx, y: p.wy, pr: pr(p), tl: p.tilt ?? 0, tw: p.twist ?? 0, wh: p.wheel ?? 1, t: performance.now() });
  const push = (q: Pt) => { const l = pts[pts.length - 1]; if (!l || Math.hypot(q.x - l.x, q.y - l.y) * zoom > 0.75) pts.push(q); };
  // Photoshop Smoothing: Pulled String = the brush moves only when the string (radius) is pulled tight; else a weighted average lag
  const follow = (q: Pt) => {
    if (!lazy) return; const sm = brush.stabilizer, R = (sm * 40) / (brush.zoomAdj !== false ? zoom : 1);
    if (brush.pulled) { const d = Math.hypot(q.x - lazy.x, q.y - lazy.y); if (d <= R) return; const k = (d - R) / d; lazy = { ...q, x: lazy.x + (q.x - lazy.x) * k, y: lazy.y + (q.y - lazy.y) * k }; }
    else { const k = 1 - sm * 0.9; lazy = { ...q, x: lazy.x + (q.x - lazy.x) * k, y: lazy.y + (q.y - lazy.y) * k }; }
    push(lazy);
  };
  const stop = () => { if (timer) clearInterval(timer); timer = 0; };
  return {
    down(p) {
      zoom = p.zoom; pen = p.pen; seed = 1 + Math.floor(Math.random() * 2e9); lazy = at(p); pts = [lazy]; cur = p;
      stop(); timer = window.setInterval(() => {      // Stroke catch-up: while the hand rests, the brush keeps going to the cursor
        if (!cur || !lazy || !brush.catchUp || brush.pulled || brush.stabilizer < 0.05) return;
        const q = at(cur); if (Math.hypot(q.x - lazy.x, q.y - lazy.y) * zoom < 0.75) return;
        lazy = { ...q, x: lazy.x + (q.x - lazy.x) * 0.25, y: lazy.y + (q.y - lazy.y) * 0.25 }; push(lazy); (window as unknown as { __t2overlay?: () => void }).__t2overlay?.();
      }, 16);
    },
    move(p, samples) {
      hover = p; if (!lazy || !p.buttons) return; cur = p;
      for (const q of samples.length ? samples : [p]) follow(at(q));
    },
    up(p) {
      stop(); if (brush.catchEnd && lazy && cur) { const e = at(cur); if (pts.length && Math.hypot(e.x - lazy.x, e.y - lazy.y) > 0) pts.push(e); }      // Catch-up on stroke end
      const P = pts; pts = []; lazy = null; cur = null;
      for (let i = 0; i < P.length - 1; i++) { const dt = (P[i + 1].t ?? 0) - (P[i].t ?? 0), sp = (Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y) * zoom) / Math.max(1, dt); P[i].dw = Math.max(0, Math.min(1, 1 - sp / 0.15)) * Math.min(1, dt / 400); }      // Build-up: slow / resting = paint keeps flowing
      if (P.length < 2) { if (P.length === 1) P.push({ ...P[0], x: P[0].x + 0.5 }); else return; }
      if (brush.kind && brush.kind !== "paint" && brush.art) {      // a shape brush: a group of the art's shapes along the smoothed stroke
        const xy = fitPath(P.map((q) => [q.x, q.y] as [number, number]), (0.3 + brush.smooth * 4) / zoom), line = sampleNodes(xy, false, 12);
        const shapes = shapeStroke(line, brush, Math.floor(Math.random() * 1e6)); if (!shapes.length) return;
        const s = S(), gid = uid("g"), g: GroupNode = { id: gid, kind: "group", name: { art: "Art brush stroke", scatter: "Scatter brush stroke", pattern: "Pattern brush stroke" }[brush.kind], parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: shapes.map((n) => n.id) };
        const sc = addNodes(s.doc.scene, [g]); s.setScene({ ...sc, nodes: { ...sc.nodes, ...Object.fromEntries(shapes.map((n) => [n.id, { ...n, parent: gid }])) } }, g.name); s.select([gid]);
        return;
      }
      const s = S();
      if (brush.join) {      // vector "Join into one shape": the older filled outline (editable as one shape)
        const o = strokeOutline(P, brush, zoom); if (!o) return;
        const r = recentre(o.nodes, true), n = makeShape({ type: "bezier", nodes: r.nodes, closed: true }, r.cx, r.cy, s.fillColor, "Brush stroke");
        n.opacity = Math.max(0.02, brush.opacity * (brush.pressureOpacity ? o.avgPr : 1));
        if (brush.hardness < 0.999) n.blur = (1 - brush.hardness) * brush.size * 0.5;
        s.setScene(addNodes(s.doc.scene, [n]), "Brush stroke"); s.select([n.id]); return;
      }
      // BR1 vector brush stroke: the smoothed centre path + the brush (recipe + pen samples) - the tip is stamped along it when drawn
      const err = (0.3 + brush.smooth * 4) / zoom, centre = P.length > 2 ? fitPath(P.map((q) => [q.x, q.y] as [number, number]), err) : lineGeom(P).nodes;
      const r = recentre(centre, false), n = makeShape({ type: "bezier", nodes: r.nodes, closed: false }, r.cx, r.cy, s.fillColor, "Brush stroke");
      n.fill = null; n.stroke = { color: s.fillColor, width: brush.size, brush: brushData(P, pen, seed) }; n.opacity = brush.opacity;
      s.setScene(addNodes(s.doc.scene, [n]), "Brush stroke"); s.select([n.id]); void p;
    },
    key(e) {
      if ((e.key === "[" || e.key === "]" || e.key === "{" || e.key === "}") && !e.ctrlKey && !e.metaKey) {
        const up = e.key === "]" || e.key === "}";
        if (e.shiftKey) { const d = ensureDab(); d.hardness = Math.max(0, Math.min(1, d.hardness + (up ? 0.25 : -0.25))); brush.hardness = d.hardness; }      // Shift+[ / ] = hardness (Photoshop)
        else brush.size = Math.max(0.5, Math.min(800, brush.size * (up ? 1.2 : 1 / 1.2)));
        return true;
      }
      return false;
    },
    overlay(x, px) {
      const c = S().fillColor, r = recipeOf(brush), shapeB = !!(brush.kind && brush.kind !== "paint" && brush.art);
      if (pts.length > 1) {      // the live stroke: the same dabs it will have (or the outline / art line)
        x.save(); x.globalAlpha = brush.opacity;
        if (!shapeB && !brush.join) paintBrushStroke(x, lineGeom(pts), { color: c, width: brush.size, brush: brushData(pts, pen, seed) }, 1 / px);
        else { x.strokeStyle = c; x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = brush.size; x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); x.stroke(); }
        x.restore();
      }
      if (hover) {      // the tip at the cursor: its size, angle and roundness (soft = a dashed outer ring); the smoothing string while drawing
        x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.translate(hover.wx, hover.wy); x.rotate((r.angle * Math.PI) / 180);
        x.beginPath(); x.ellipse(0, 0, brush.size / 2, (brush.size / 2) * r.roundness, 0, 0, Math.PI * 2); x.stroke();
        x.strokeStyle = "#000000aa"; x.beginPath(); x.ellipse(0, 0, brush.size / 2 + px, (brush.size / 2) * r.roundness + px, 0, 0, Math.PI * 2); x.stroke();
        if (r.tip === "round" && r.hardness < 0.999) { x.strokeStyle = "#ffffff"; x.setLineDash([3 * px, 3 * px]); x.beginPath(); x.ellipse(0, 0, (brush.size / 2) * r.hardness, (brush.size / 2) * r.roundness * r.hardness, 0, 0, Math.PI * 2); x.stroke(); }
        x.restore();
        if (lazy && brush.stabilizer > 0.05) { x.save(); x.strokeStyle = "#ffd84d"; x.lineWidth = px; x.beginPath(); x.moveTo(lazy.x, lazy.y); x.lineTo(hover.wx, hover.wy); x.stroke(); x.fillStyle = "#ffd84d"; x.beginPath(); x.arc(lazy.x, lazy.y, 2.5 * px, 0, Math.PI * 2); x.fill(); x.restore(); }
      }
    },
    busy: () => pts.length > 0,
    hovers: () => !!hover,
    cancel() { stop(); pts = []; lazy = null; },
  };
}
// the Brush tool's side panel (every mode): presets, size, opacity, the output, the Brush Settings window (F5) with every section; make a
// brush from your art. (BR2 replaces the preset list with the Brushes panel: sets, thumbnails, .abr import.)
export function BrushPanel() {
  const [, tick] = useState(0), up = () => tick((v) => v + 1), [name, setName] = useState(""), mine = useMyBrushes(), open = useBrushWin((q) => q.open);
  const use = (p: BrushPreset) => { Object.assign(brush, { kind: "paint", art: undefined, dab: undefined }, p.s); up(); };
  const [mkKind, setMkKind] = useState<Exclude<BrushKind, "paint">>("art"), [mkName, setMkName] = useState("");
  const shapeB = brush.kind && brush.kind !== "paint" && !!brush.art;
  const make = () => {
    const s = useApp.getState(), art = artFromSelection(s.doc.scene, s.selection);
    if (!art) { s.say("Select the shapes of your brush art first (a leaf, a chain link, a rope piece...)"); return; }
    const nm = mkName.trim() || `My ${mkKind} brush ${mine.length + 1}`;
    Object.assign(brush, { kind: mkKind, art, size: Math.round(Math.min(200, Math.max(8, art.h))), spacing: 1, jitterSize: mkKind === "scatter" ? 0.25 : 0, jitterRot: mkKind === "scatter" ? 0.15 : 0, jitterOffset: mkKind === "scatter" ? 0.3 : 0, alongPath: true });
    savePreset(nm); setMkName(""); up(); s.say(`Brush "${nm}" made from your art (${mkKind}) - draw with it now (Shift+B)`);
  };
  const slider = (k: "size" | "opacity", label: string, min: number, max: number, step: number, fmt: (v: number) => string) =>
    <label className="prop slider"><span>{label}</span><input type="range" className={"brush-" + k} min={min} max={max} step={step} value={brush[k]} onChange={(e) => { brush[k] = +e.target.value; up(); }} /><code>{fmt(brush[k])}</code></label>;
  return <div className="brushopts">
    <button className={"brush-settings-btn" + (open ? " on" : "")} onClick={() => toggleBrushWin()} title="All the brush's settings, as in Photoshop (F5)">▦ Brush Settings… (F5)</button>
    <div className="dim">Presets</div>
    <div className="grid2 brush-presets">{BRUSH_PRESETS.map((p) => <button key={p.name} data-preset={p.name} title="Built-in preset" onClick={() => use(p)}>{p.name}</button>)}</div>
    <UserCreatedHead kind="brush" count={mine.length} />
    {mine.length ? <div className="grid2 brush-presets uc-list">{mine.map((p) => <button key={p.id ?? p.name} data-preset={p.name} data-mine="1" title="Your brush (User Created)" onClick={() => use(p)}>★ {p.name}{p.p ? <PresetActions p={p.p} /> : null}</button>)}</div> : <p className="dim uc-empty">Save a brush below (or import one): it shows here.</p>}
    {shapeB ? <div className="dim brush-kind">Shape brush: {brush.kind === "art" ? "Art (stretched along the stroke)" : brush.kind === "scatter" ? "Scatter (copies along the stroke)" : "Pattern (repeated along the stroke)"}</div> : null}
    {slider("size", shapeB ? "Thickness" : "Size", 0.5, 400, 0.5, (v) => v.toFixed(1))}
    {slider("opacity", "Opacity", 0.02, 1, 0.02, (v) => Math.round(v * 100) + "%")}
    {shapeB ? null : <div className="seg brush-out"><button className="on" data-v="vector" title="Vector brush stroke: its path + this brush (editable, bends cleanly)">✒ Vector</button><button data-v="raster" disabled title="Raster paint layers come with BR3">▦ Raster (BR3)</button></div>}
    {shapeB ? null : <label className="prop chk"><input type="checkbox" className="brush-join" checked={!!brush.join} onChange={(e) => { brush.join = e.target.checked; up(); }} /><span>Join into one shape (a filled outline)</span></label>}
    <div className="dim">Make a brush from your art</div>
    <div className="seg brush-mk-kind">{([["art", "Art"], ["scatter", "Scatter"], ["pattern", "Pattern"]] as const).map(([k, l]) => <button key={k} data-v={k} className={mkKind === k ? "on" : ""} onClick={() => setMkKind(k)}>{l}</button>)}</div>
    <div className="row brush-make"><input className="brush-mk-name" placeholder="Brush name" value={mkName} onChange={(e) => setMkName(e.target.value)} /><button className="brush-make-btn" onClick={make} title="Select your shapes first">Make brush from selection</button></div>
    <div className="dim">Save the current settings</div>
    <div className="row brush-save"><input className="brush-name" placeholder="My brush name" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="brush-save-btn" disabled={!name.trim()} onClick={() => { savePreset(name.trim()); setName(""); useApp.getState().say(`Brush preset "${name.trim()}" saved`); }}>Save preset</button></div>
    <p className="dim">Shift+B. [ / ] = size, Shift+[ / ] = hardness, F5 = Brush Settings. A stroke keeps its path + brush: edit the path with Edit points / the Curvature pen; Brush Settings › Apply repaints selected strokes. Colour = the Shapes colour.</p>
  </div>;
}

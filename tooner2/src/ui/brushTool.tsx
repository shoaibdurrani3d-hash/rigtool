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

export interface BrushArt { parts: { name: string; d: string; fill: Paint | null; stroke: Stroke | null; opacity: number }[]; w: number; h: number }      // centred: x along the stroke (-w/2..w/2), y across
export type BrushKind = "paint" | "art" | "scatter" | "pattern";
export interface BrushSettings { kind?: BrushKind; art?: BrushArt; spacing?: number; jitterSize?: number; jitterRot?: number; jitterOffset?: number; alongPath?: boolean; size: number; hardness: number; opacity: number; tip: "round" | "flat"; angle: number; roundness: number; pressureSize: boolean; pressureOpacity: boolean; taper: number; stabilizer: number; smooth: number }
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
type Pt = { x: number; y: number; pr: number };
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
export function paintBrushTool(): ToolHandler {
  let pts: Pt[] = [], lazy: Pt | null = null, hover: Ptr | null = null, zoom = 1;
  const pr = (p: Ptr) => (p.pen ? Math.max(0.05, p.pressure) : 1);
  return {
    down(p) { lazy = { x: p.wx, y: p.wy, pr: pr(p) }; pts = [lazy]; zoom = p.zoom; },
    move(p, samples) {
      hover = p; if (!lazy || !p.buttons) return;
      for (const q of samples.length ? samples : [p]) {      // stabilizer: the brush follows the hand on a string
        const k = 1 - brush.stabilizer * 0.9;
        lazy = { x: lazy.x + (q.wx - lazy.x) * k, y: lazy.y + (q.wy - lazy.y) * k, pr: pr(q) };
        const l = pts[pts.length - 1]; if (Math.hypot(lazy.x - l.x, lazy.y - l.y) * q.zoom > 0.75) pts.push(lazy);
      }
    },
    up() {
      const P = pts; pts = []; lazy = null;
      if (P.length < 2) { if (P.length === 1) P.push({ ...P[0], x: P[0].x + 0.5 }); else return; }
      if (brush.kind && brush.kind !== "paint" && brush.art) {      // a shape brush: a group of the art's shapes along the smoothed stroke
        const xy = fitPath(P.map((q) => [q.x, q.y] as [number, number]), (0.3 + brush.smooth * 4) / zoom), line = sampleNodes(xy, false, 12);
        const shapes = shapeStroke(line, brush, Math.floor(Math.random() * 1e6)); if (!shapes.length) return;
        const s = S(), gid = uid("g"), g: GroupNode = { id: gid, kind: "group", name: { art: "Art brush stroke", scatter: "Scatter brush stroke", pattern: "Pattern brush stroke" }[brush.kind], parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: shapes.map((n) => n.id) };
        const sc = addNodes(s.doc.scene, [g]); s.setScene({ ...sc, nodes: { ...sc.nodes, ...Object.fromEntries(shapes.map((n) => [n.id, { ...n, parent: gid }])) } }, g.name); s.select([gid]);
        return;
      }
      const o = strokeOutline(P, brush, zoom); if (!o) return;
      const r = recentre(o.nodes, true), s = S(), n = makeShape({ type: "bezier", nodes: r.nodes, closed: true }, r.cx, r.cy, s.fillColor, "Brush stroke");
      n.opacity = Math.max(0.02, brush.opacity * (brush.pressureOpacity ? o.avgPr : 1));
      if (brush.hardness < 0.999) n.blur = (1 - brush.hardness) * brush.size * 0.5;      // soft edge
      s.setScene(addNodes(s.doc.scene, [n]), "Brush stroke"); s.select([n.id]);
    },
    key(e) { if ((e.key === "[" || e.key === "]") && !e.ctrlKey && !e.metaKey) { brush.size = Math.max(0.5, Math.min(800, brush.size * (e.key === "]" ? 1.2 : 1 / 1.2))); return true; } return false; },
    overlay(x, px) {
      const c = S().fillColor;
      if (pts.length > 1) {
        x.save(); x.globalAlpha = brush.opacity; x.strokeStyle = c; x.lineCap = "round"; x.lineJoin = "round";
        if (brush.hardness < 0.999) { x.shadowColor = c; x.shadowBlur = (1 - brush.hardness) * brush.size * 0.5 / px; }
        x.lineWidth = brush.size * (brush.tip === "flat" ? (brush.roundness + 1) / 2 : 1); x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); x.stroke(); x.restore();
      }
      if (hover) {      // the brush tip at the cursor (soft edge = dashed outer ring)
        x.save(); x.strokeStyle = "#ffffff"; x.lineWidth = px; x.translate(hover.wx, hover.wy);
        if (brush.tip === "flat") x.rotate((brush.angle * Math.PI) / 180);
        x.beginPath(); x.ellipse(0, 0, brush.size / 2, (brush.size / 2) * (brush.tip === "flat" ? brush.roundness : 1), 0, 0, Math.PI * 2); x.stroke();
        if (brush.hardness < 0.999) { x.setLineDash([3 * px, 3 * px]); x.beginPath(); x.ellipse(0, 0, brush.size / 2 + (1 - brush.hardness) * brush.size * 0.5, (brush.size / 2) * (brush.tip === "flat" ? brush.roundness : 1) + (1 - brush.hardness) * brush.size * 0.5, 0, 0, Math.PI * 2); x.stroke(); }
        x.restore();
      }
    },
    busy: () => pts.length > 0,
    cancel() { pts = []; lazy = null; },
  };
}
export function BrushPanel() {
  const [, tick] = useState(0), up = () => tick((v) => v + 1), [name, setName] = useState(""), mine = useMyBrushes(), setMine = (_: unknown) => {};      // K5: the list follows the preset store
  const set = <K extends keyof BrushSettings>(k: K, v: BrushSettings[K]) => { brush[k] = v; up(); };
  const use = (p: BrushPreset) => { Object.assign(brush, { kind: "paint", art: undefined }, p.s); up(); };
  const [mkKind, setMkKind] = useState<Exclude<BrushKind, "paint">>("art"), [mkName, setMkName] = useState("");
  const shapeB = brush.kind && brush.kind !== "paint" && !!brush.art;
  const make = () => {
    const s = useApp.getState(), art = artFromSelection(s.doc.scene, s.selection);
    if (!art) { s.say("Select the shapes of your brush art first (a leaf, a chain link, a rope piece...)"); return; }
    const nm = mkName.trim() || `My ${mkKind} brush ${mine.length + 1}`;
    Object.assign(brush, { kind: mkKind, art, size: Math.round(Math.min(200, Math.max(8, art.h))), spacing: 1, jitterSize: mkKind === "scatter" ? 0.25 : 0, jitterRot: mkKind === "scatter" ? 0.15 : 0, jitterOffset: mkKind === "scatter" ? 0.3 : 0, alongPath: true, opacity: 1 });
    savePreset(nm); setMine(myPresets()); setMkName(""); up(); s.say(`Brush "${nm}" made from your art (${mkKind}) - draw with it now (Shift+B)`);
  };
  const slider = (k: "size" | "hardness" | "opacity" | "taper" | "stabilizer" | "smooth" | "angle" | "roundness", label: string, min: number, max: number, step: number, fmt = (v: number) => v.toFixed(2)) =>
    <label className="prop slider"><span>{label}</span><input type="range" className={"brush-" + k} min={min} max={max} step={step} value={brush[k]} onChange={(e) => set(k, +e.target.value)} /><code>{fmt(brush[k])}</code></label>;
  return <div className="brushopts">
    <div className="dim">Presets</div>
    <div className="grid2 brush-presets">{BRUSH_PRESETS.map((p) => <button key={p.name} data-preset={p.name} title="Built-in preset" onClick={() => use(p)}>{p.name}</button>)}</div>
    <UserCreatedHead kind="brush" count={mine.length} />
    {mine.length ? <div className="grid2 brush-presets uc-list">{mine.map((p) => <button key={p.id ?? p.name} data-preset={p.name} data-mine="1" title="Your brush (User Created)" onClick={() => use(p)}>★ {p.name}{p.p ? <PresetActions p={p.p} /> : null}</button>)}</div> : null}
    {shapeB ? <div className="dim brush-kind">Shape brush: {brush.kind === "art" ? "Art (stretched along the stroke)" : brush.kind === "scatter" ? "Scatter (copies along the stroke)" : "Pattern (repeated along the stroke)"}</div> : null}
    {slider("size", shapeB ? "Thickness" : "Size", 0.5, 300, 0.5, (v) => v.toFixed(1))}
    {shapeB && brush.kind === "scatter" ? <>
      <label className="prop slider"><span>Spacing</span><input type="range" className="brush-spacing" min={0.2} max={4} step={0.05} value={brush.spacing ?? 1} onChange={(e) => set("spacing", +e.target.value)} /><code>{(brush.spacing ?? 1).toFixed(2)}</code></label>
      <label className="prop slider"><span>Size jitter</span><input type="range" min={0} max={1} step={0.05} value={brush.jitterSize ?? 0.2} onChange={(e) => set("jitterSize", +e.target.value)} /><code>{(brush.jitterSize ?? 0.2).toFixed(2)}</code></label>
      <label className="prop slider"><span>Turn jitter</span><input type="range" min={0} max={1} step={0.05} value={brush.jitterRot ?? 0.3} onChange={(e) => set("jitterRot", +e.target.value)} /><code>{(brush.jitterRot ?? 0.3).toFixed(2)}</code></label>
      <label className="prop slider"><span>Scatter</span><input type="range" min={0} max={2} step={0.05} value={brush.jitterOffset ?? 0.3} onChange={(e) => set("jitterOffset", +e.target.value)} /><code>{(brush.jitterOffset ?? 0.3).toFixed(2)}</code></label>
      <label className="prop chk"><input type="checkbox" checked={brush.alongPath !== false} onChange={(e) => set("alongPath", e.target.checked)} /><span>Turn with the stroke</span></label>
    </> : null}
    {shapeB ? null : <>
    {slider("hardness", "Hardness", 0, 1, 0.05, (v) => (v >= 0.999 ? "hard" : v <= 0.001 ? "soft" : Math.round(v * 100) + "%"))}
    {slider("opacity", "Opacity", 0.02, 1, 0.02, (v) => Math.round(v * 100) + "%")}
    <div className="seg brush-tip">{(["round", "flat"] as const).map((t) => <button key={t} data-v={t} className={brush.tip === t ? "on" : ""} onClick={() => set("tip", t)}>{t === "round" ? "Round tip" : "Flat nib"}</button>)}</div>
    {brush.tip === "flat" ? <>{slider("angle", "Nib angle", -90, 90, 5, (v) => Math.round(v) + "°")}{slider("roundness", "Roundness", 0.05, 1, 0.05)}</> : null}
    {slider("taper", "Taper ends", 0, 1, 0.05)}
    </>}
    {slider("stabilizer", "Stabilizer", 0, 0.95, 0.05)}
    {slider("smooth", "Smoothing", 0, 1, 0.05)}
    <label className="prop chk"><input type="checkbox" checked={brush.pressureSize} onChange={(e) => set("pressureSize", e.target.checked)} /><span>Pen pressure → size</span></label>
    <label className="prop chk"><input type="checkbox" checked={brush.pressureOpacity} onChange={(e) => set("pressureOpacity", e.target.checked)} /><span>Pen pressure → opacity</span></label>
    <div className="dim">Make a brush from your art</div>
    <div className="seg brush-mk-kind">{([["art", "Art"], ["scatter", "Scatter"], ["pattern", "Pattern"]] as const).map(([k, l]) => <button key={k} data-v={k} className={mkKind === k ? "on" : ""} onClick={() => setMkKind(k)}>{l}</button>)}</div>
    <div className="row brush-make"><input className="brush-mk-name" placeholder="Brush name" value={mkName} onChange={(e) => setMkName(e.target.value)} /><button className="brush-make-btn" onClick={make} title="Select your shapes first">Make brush from selection</button></div>
    <div className="dim">Save the current settings</div>
    <div className="row brush-save"><input className="brush-name" placeholder="My brush name" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="brush-save-btn" disabled={!name.trim()} onClick={() => { savePreset(name.trim()); setMine(myPresets()); setName(""); useApp.getState().say(`Brush preset "${name.trim()}" saved`); }}>Save preset</button></div>
    <p className="dim">Shift+B. [ / ] = size. Hardness: 100% = a crisp edge, lower = a soft feathered edge (airbrush). Colour = the Shapes colour. Your presets are kept on this computer; right-click one to delete it.</p>
  </div>;
}

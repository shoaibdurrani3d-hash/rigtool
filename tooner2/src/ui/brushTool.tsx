// Paint brush (Shift+B): vector brush strokes with brush settings - size, hardness (hard edge .. soft airbrush edge), opacity, tip (round or a
// flat calligraphy nib at an angle), pen pressure (size / opacity), tapered ends, stabilizer (smooth hand), smoothing (fewer points).
// Built-in presets + your own presets (saved on this computer). Each stroke is one filled shape (soft = its edge is feathered).
import { useState } from "react";
import { addNodes, makeShape } from "../core/doc";
import { recentre } from "../core/geom";
import { fitPath, ribbon, sampleNodes } from "../core/fit";
import { useApp } from "./store";
import type { Ptr, ToolHandler } from "./tools";

export interface BrushSettings { size: number; hardness: number; opacity: number; tip: "round" | "flat"; angle: number; roundness: number; pressureSize: boolean; pressureOpacity: boolean; taper: number; stabilizer: number; smooth: number }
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
const KEY = "t2.brushPresets";
export function myPresets(): BrushPreset[] { try { return (JSON.parse(localStorage.getItem(KEY) || "[]") as BrushPreset[]).map((p) => ({ ...p, s: { ...base, ...p.s }, mine: true })); } catch { return []; } }
function saveMine(list: BrushPreset[]) { try { localStorage.setItem(KEY, JSON.stringify(list.map(({ name, s }) => ({ name, s })))); } catch { /* private mode */ } }
export function savePreset(name: string) { const list = myPresets().filter((p) => p.name !== name); list.push({ name, s: { ...brush } }); saveMine(list); }
export function deletePreset(name: string) { saveMine(myPresets().filter((p) => p.name !== name)); }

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
  const [, tick] = useState(0), up = () => tick((v) => v + 1), [name, setName] = useState(""), [mine, setMine] = useState(myPresets);
  const set = <K extends keyof BrushSettings>(k: K, v: BrushSettings[K]) => { brush[k] = v; up(); };
  const use = (p: BrushPreset) => { Object.assign(brush, p.s); up(); };
  const slider = (k: "size" | "hardness" | "opacity" | "taper" | "stabilizer" | "smooth" | "angle" | "roundness", label: string, min: number, max: number, step: number, fmt = (v: number) => v.toFixed(2)) =>
    <label className="prop slider"><span>{label}</span><input type="range" className={"brush-" + k} min={min} max={max} step={step} value={brush[k]} onChange={(e) => set(k, +e.target.value)} /><code>{fmt(brush[k])}</code></label>;
  return <div className="brushopts">
    <div className="dim">Presets</div>
    <div className="grid2 brush-presets">{[...BRUSH_PRESETS, ...mine].map((p) => <button key={(p.mine ? "m:" : "") + p.name} data-preset={p.name} title={p.mine ? "Your preset (right-click = delete)" : "Built-in preset"} onClick={() => use(p)} onContextMenu={(e) => { if (!p.mine) return; e.preventDefault(); deletePreset(p.name); setMine(myPresets()); }}>{p.mine ? "★ " : ""}{p.name}</button>)}</div>
    {slider("size", "Size", 0.5, 300, 0.5, (v) => v.toFixed(1))}
    {slider("hardness", "Hardness", 0, 1, 0.05, (v) => (v >= 0.999 ? "hard" : v <= 0.001 ? "soft" : Math.round(v * 100) + "%"))}
    {slider("opacity", "Opacity", 0.02, 1, 0.02, (v) => Math.round(v * 100) + "%")}
    <div className="seg brush-tip">{(["round", "flat"] as const).map((t) => <button key={t} data-v={t} className={brush.tip === t ? "on" : ""} onClick={() => set("tip", t)}>{t === "round" ? "Round tip" : "Flat nib"}</button>)}</div>
    {brush.tip === "flat" ? <>{slider("angle", "Nib angle", -90, 90, 5, (v) => Math.round(v) + "°")}{slider("roundness", "Roundness", 0.05, 1, 0.05)}</> : null}
    {slider("taper", "Taper ends", 0, 1, 0.05)}
    {slider("stabilizer", "Stabilizer", 0, 0.95, 0.05)}
    {slider("smooth", "Smoothing", 0, 1, 0.05)}
    <label className="prop chk"><input type="checkbox" checked={brush.pressureSize} onChange={(e) => set("pressureSize", e.target.checked)} /><span>Pen pressure → size</span></label>
    <label className="prop chk"><input type="checkbox" checked={brush.pressureOpacity} onChange={(e) => set("pressureOpacity", e.target.checked)} /><span>Pen pressure → opacity</span></label>
    <div className="row brush-save"><input className="brush-name" placeholder="My brush name" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="brush-save-btn" disabled={!name.trim()} onClick={() => { savePreset(name.trim()); setMine(myPresets()); setName(""); useApp.getState().say(`Brush preset "${name.trim()}" saved`); }}>Save preset</button></div>
    <p className="dim">Shift+B. [ / ] = size. Hardness: 100% = a crisp edge, lower = a soft feathered edge (airbrush). Colour = the Shapes colour. Your presets are kept on this computer; right-click one to delete it.</p>
  </div>;
}

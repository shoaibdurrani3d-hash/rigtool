// K2b: the Brush Settings panel, laid out like Photoshop's: the brush list on top, the sections on the left (Brush Tip Shape, Shape
// Dynamics, Scattering, Transfer, Smoothing), their settings on the right and a live preview stroke at the bottom. The settings are
// the brush engine's own (ui/brushTool.ts `brush`); presets / your own brushes (made from your art) / save as before.
import { useState } from "react";
import { BRUSH_PRESETS, artFromSelection, brush, myPresets, savePreset, useMyBrushes, shapeStroke, strokeOutline, type BrushKind, type BrushPreset, type BrushSettings } from "./brushTool";
import { geomToPaths, toD } from "../core/paths";
import { useApp } from "./store";
import { PresetActions, UserCreatedHead } from "./presetUI";

type Sec = "tip" | "dynamics" | "scatter" | "transfer" | "smooth";
const SECS: [Sec, string][] = [["tip", "Brush Tip Shape"], ["dynamics", "Shape Dynamics"], ["scatter", "Scattering"], ["transfer", "Transfer"], ["smooth", "Smoothing"]];
// the preview: an S curve with a pressure swell, drawn by the brush itself
function preview(b: BrushSettings): { paths: { d: string; fill: string; op: number; tf?: string }[]; blur: number } {
  const raw = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return { x: 20 + t * 300, y: 50 + Math.sin(t * Math.PI * 2) * 22, pr: 0.35 + 0.65 * Math.sin(t * Math.PI) }; });
  if (b.kind && b.kind !== "paint" && b.art) return { paths: shapeStroke(raw.map((q) => [q.x, q.y] as [number, number]), b, 7).map((n) => ({ d: toD(geomToPaths(n.geom)), fill: n.fill?.type === "solid" ? n.fill.color : "#222", op: n.opacity, tf: `translate(${n.t.x} ${n.t.y}) rotate(${n.t.rot}) scale(${n.t.sx} ${n.t.sy})` })), blur: 0 };
  const o = strokeOutline(raw, b, 1); return { paths: o ? [{ d: toD([{ nodes: o.nodes, closed: true }]), fill: "#16161c", op: b.opacity * (b.pressureOpacity ? 0.75 : 1) }] : [], blur: (1 - b.hardness) * b.size * 0.18 };
}
export function BrushSettingsPanel({ onClose }: { onClose: () => void }) {
  const [, tick] = useState(0), up = () => tick((v) => v + 1), [sec, setSec] = useState<Sec>("tip"), mine = useMyBrushes(), setMine = (_: unknown) => {}, [name, setName] = useState(""), [mk, setMk] = useState<Exclude<BrushKind, "paint">>("scatter");
  const set = <K extends keyof BrushSettings>(k: K, v: BrushSettings[K]) => { brush[k] = v; up(); };
  const use = (p: BrushPreset) => { Object.assign(brush, { kind: "paint", art: undefined }, p.s); up(); };
  const shapeB = !!(brush.kind && brush.kind !== "paint" && brush.art), pv = preview(brush);
  const sl = (k: keyof BrushSettings, label: string, min: number, max: number, step: number, fmt: (v: number) => string, dflt = 0) => { const v = (brush[k] as number | undefined) ?? dflt; return <label className="bs-row" data-k={k}><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(k, +e.target.value as never)} /><code>{fmt(v)}</code></label>; };
  const pct = (v: number) => Math.round(v * 100) + "%", chk = (k: "pressureSize" | "pressureOpacity" | "alongPath", label: string) => <label className="bs-chk"><input type="checkbox" checked={brush[k] !== false && !!(brush[k] ?? (k === "alongPath"))} onChange={(e) => set(k, e.target.checked)} /> {label}</label>;
  const make = () => { const s = useApp.getState(), art = artFromSelection(s.doc.scene, s.selection); if (!art) { s.say("Select the shapes of your brush first (a leaf, a chain link, a stitch…)"); return; } const nm = name.trim() || `My ${mk} brush ${mine.length + 1}`; Object.assign(brush, { kind: mk, art, size: Math.round(Math.min(200, Math.max(8, art.h))), spacing: 1, jitterSize: mk === "scatter" ? 0.25 : 0, jitterRot: mk === "scatter" ? 0.15 : 0, jitterOffset: mk === "scatter" ? 0.3 : 0, alongPath: true, opacity: 1 }); savePreset(nm); setMine(myPresets()); setName(""); up(); s.say(`Brush "${nm}" made from your art`); };
  return <div className="bs-win" onPointerDown={(e) => e.stopPropagation()}>
    <div className="bs-hd"><b>Brush Settings</b><span className="dim">{shapeB ? `${brush.kind} brush from your art` : "paint brush"}</span><button className="bs-x" onClick={onClose}>✕</button></div>
    <div className="bs-presets">{BRUSH_PRESETS.map((p) => <button key={p.name} data-preset={p.name} title="Built-in" onClick={() => use(p)}>{p.name}</button>)}</div>
    <UserCreatedHead kind="brush" count={mine.length} />
    {mine.length ? <div className="bs-presets uc-list">{mine.map((p) => <button key={p.id ?? p.name} data-preset={p.name} data-mine="1" title="Your brush (User Created)" onClick={() => use(p)}>★ {p.name}{p.p ? <PresetActions p={p.p} /> : null}</button>)}</div> : <p className="dim uc-empty">Save a brush below (or import one): it shows here.</p>}
    <div className="bs-body">
      <div className="bs-secs">{SECS.map(([k, l]) => <button key={k} data-sec={k} className={sec === k ? "on" : ""} onClick={() => setSec(k)}>{l}</button>)}</div>
      <div className="bs-pane">
        {sec === "tip" ? <>
          {sl("size", shapeB ? "Thickness" : "Size", 0.5, 300, 0.5, (v) => v.toFixed(1) + " px", 16)}
          {shapeB ? sl("spacing", "Spacing", 0.2, 4, 0.05, (v) => v.toFixed(2), 1) : <>
            <div className="bs-seg">{(["round", "flat"] as const).map((t) => <button key={t} className={brush.tip === t ? "on" : ""} onClick={() => set("tip", t)}>{t === "round" ? "● Round" : "▬ Flat nib"}</button>)}</div>
            {sl("angle", "Angle", -90, 90, 1, (v) => Math.round(v) + "°", 45)}
            {sl("roundness", "Roundness", 0.05, 1, 0.01, pct, 1)}
            {sl("hardness", "Hardness", 0, 1, 0.01, pct, 1)}</>}
        </> : null}
        {sec === "dynamics" ? <>
          {chk("pressureSize", "Pen pressure → size")}
          {sl("taper", "Taper the ends", 0, 1, 0.01, pct, 0.3)}
          {shapeB ? <>{sl("jitterSize", "Size jitter", 0, 1, 0.01, pct, 0.2)}{sl("jitterRot", "Angle jitter", 0, 1, 0.01, pct, 0.3)}{chk("alongPath", "Turn with the stroke")}</> : <p className="dim">Size / angle jitter work on brushes made from your art (Scattering).</p>}
        </> : null}
        {sec === "scatter" ? <>
          {shapeB ? <>{sl("jitterOffset", "Scatter", 0, 2, 0.01, pct, 0.3)}{sl("spacing", "Spacing", 0.2, 4, 0.05, (v) => v.toFixed(2), 1)}</> : <p className="dim">Scattering spreads copies of YOUR art along the stroke: make a brush from it below (select the shapes first).</p>}
          <div className="bs-seg">{([["scatter", "Scatter"], ["art", "Art (stretched)"], ["pattern", "Pattern"]] as const).map(([k, l]) => <button key={k} className={mk === k ? "on" : ""} onClick={() => setMk(k)}>{l}</button>)}</div>
          <div className="bs-line"><input className="bs-mk-name" placeholder="Brush name" value={name} onChange={(e) => setName(e.target.value)} /><button className="bs-make" onClick={make}>Make from selection</button></div>
        </> : null}
        {sec === "transfer" ? <>{sl("opacity", "Opacity", 0.02, 1, 0.01, pct, 1)}{chk("pressureOpacity", "Pen pressure → opacity")}</> : null}
        {sec === "smooth" ? <>{sl("smooth", "Smoothing", 0, 1, 0.01, pct, 0.4)}{sl("stabilizer", "Stabilizer (lag)", 0, 0.95, 0.01, pct, 0.3)}</> : null}
      </div>
    </div>
    <svg className="bs-preview" viewBox="0 0 340 100" width="100%" height="100"><defs><filter id="bs-soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation={pv.blur} /></filter></defs>
      <g filter={pv.blur > 0.2 ? "url(#bs-soft)" : undefined}>{pv.paths.map((q, i) => <path key={i} d={q.d} fill={q.fill} opacity={q.op} transform={q.tf} fillRule="nonzero" />)}</g></svg>
    <div className="bs-line"><input className="bs-name" placeholder="Save as… (name)" value={name} onChange={(e) => setName(e.target.value)} /><button className="bs-save" disabled={!name.trim()} onClick={() => { savePreset(name.trim()); setMine(myPresets()); useApp.getState().say(`Brush "${name.trim()}" saved`); setName(""); }}>Save brush</button></div>
  </div>;
}

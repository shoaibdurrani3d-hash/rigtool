// BR2b (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16 A + B): the Brushes panel - sets (General, Dry media, Wet media, Special effects, then
// your sets: User Created + any you make / import), each brush with its tip and a stroke painted by the brush itself, search, size;
// Import .abr (Photoshop brush files: tips + settings), New brush, New set, Tip from selection; drag a brush of yours onto a set.
// And the Brush options bar over the canvas (mockup A): brush picker, Brush Settings, output, blend mode, opacity / flow + pen pressure,
// airbrush, smoothing + its options, angle, pressure size, save; keys 1..0 opacity, Shift+1..0 flow, [ ] size, Shift+[ ] hardness.
import { useEffect, useRef, useState } from "react";
import { BRUSH_SETS, base } from "./brushLib";
import { brush, brushChanged, ensureDab, onBrush, recipeOf, useMyBrushes, type BrushPreset, type BrushPresetX, type BrushSettings } from "./brushTool";
import { fullRecipe, loadTipImg, paintBrushStroke, tipImgReady, tipMask, type TipImg } from "../core/brushEngine";
import { parseAbr, type AbrTip } from "../core/abr";
import { savePreset as savePresetStore, renamePreset } from "./presetStore";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { toggleBrushWin, useBrushWin } from "./brushSettings";
import { useApp } from "./store";
import { GuideButton } from "./guideView";
import { affApply, geomBox, paintShape, strokePad, worldAff } from "../core/geom";
import { subtree } from "../core/doc";
import type { Blend } from "../core/types";
import { RASTER_MODES } from "../core/paintLayer";

export const useBrushTick = () => { const [, t] = useState(0); useEffect(() => onBrush(() => t((v) => v + 1)), []); };
let current = "Hard round";      // the brush last picked (lit in the list)
export function useBrush(p: BrushPreset) { Object.assign(brush, { kind: "paint", art: undefined, dab: undefined }, JSON.parse(JSON.stringify(p.s))); current = p.name; void loadTipImg(recipeOf(brush).tipImg); brushChanged(); }

// a stroke thumbnail painted by the brush (light paint on the dark panel)
function Thumb({ s, w = 150, h = 26 }: { s: BrushSettings; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [ok, setOk] = useState(0);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!; x.clearRect(0, 0, w, h);
    const r = recipeOf(s); if (!tipImgReady(r)) { void loadTipImg(r.tipImg).then(() => setOk((q) => q + 1)); }
    if (s.kind && s.kind !== "paint") { x.fillStyle = "#9aa0ad"; x.font = "10px system-ui"; x.fillText("from your art", 6, h / 2 + 3); return; }
    const P = Array.from({ length: 30 }, (_, i) => { const t = i / 29; return { x: 8 + t * (w - 16), y: h / 2 + Math.sin(t * Math.PI * 2) * h * 0.22, pr: 0.3 + 0.7 * Math.sin(t * Math.PI) }; });
    const geom = { type: "bezier" as const, closed: false, nodes: P.map((q) => ({ x: q.x, y: q.y, ix: 0, iy: 0, ox: 0, oy: 0 })) };
    x.save(); x.globalAlpha = Math.max(0.35, s.opacity); paintBrushStroke(x, geom, { color: "#e8e9ee", width: Math.min(s.size, h * 0.62), brush: { r: JSON.parse(JSON.stringify(r)), seed: 5, pr: P.map((q) => q.pr) } }, 1); x.restore();
  }, [s, ok, w, h]);
  return <canvas ref={ref} width={w} height={h} className="bl-stroke" />;
}
function TipIcon({ s }: { s: BrushSettings }) {
  const ref = useRef<HTMLCanvasElement>(null), [ok, setOk] = useState(0);
  useEffect(() => { const c = ref.current; if (!c) return; const x = c.getContext("2d")!, r = recipeOf(s); x.clearRect(0, 0, 30, 30); if (!tipImgReady(r)) void loadTipImg(r.tipImg).then(() => setOk((q) => q + 1)); x.drawImage(tipMask(r.tip, r.hardness, 32), 3, 3, 24, 24); }, [s, ok]);
  return <canvas ref={ref} width={30} height={30} className="bl-tip" />;
}

// ---- Tip from selection / .abr: a tip picture (white + alpha) at most 128 px ----
function tipPng(w: number, h: number, alpha: (i: number) => number): TipImg {
  const k = Math.min(1, 128 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const src = document.createElement("canvas"); src.width = w; src.height = h; const sx = src.getContext("2d")!, im = sx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = alpha(i); }
  sx.putImageData(im, 0, 0);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, W, H);
  const data = c.toDataURL("image/png"); let hsh = 0; for (let i = 0; i < data.length; i += 7) hsh = (hsh * 31 + data.charCodeAt(i)) | 0;
  return { id: "t" + (hsh >>> 0).toString(36) + W + "x" + H, data, w: W, h: H };
}
const abrTip = (t: AbrTip) => tipPng(t.w, t.h, (i) => t.a[i]);
// the selected shapes as a tip: their silhouette (opacity counts), as Photoshop's Define Brush Preset
function tipFromSelection(): TipImg | null {
  const s = useApp.getState(), sc = s.doc.scene, ids = [...new Set(s.selection.flatMap((q) => subtree(sc, q, [])))].map((q) => sc.nodes[q]).filter((n) => n?.kind === "shape" && n.visible);
  if (!ids.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of ids) { if (n.kind !== "shape") continue; const m = worldAff(sc, n, false), g = geomBox(n.geom), pd = strokePad(n.stroke); for (const [px, py] of [[g.x0 - pd, g.y0 - pd], [g.x1 + pd, g.y0 - pd], [g.x1 + pd, g.y1 + pd], [g.x0 - pd, g.y1 + pd]]) { const [wx, wy] = affApply(m, px, py); x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx); y1 = Math.max(y1, wy); } }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.04, W = 256, k = W / (Math.max(x1 - x0, y1 - y0) + 2 * pad), cw = Math.ceil((x1 - x0 + 2 * pad) * k), ch = Math.ceil((y1 - y0 + 2 * pad) * k);
  const c = document.createElement("canvas"); c.width = cw; c.height = ch; const x = c.getContext("2d")!;
  for (const n of ids) { if (n.kind !== "shape") continue; const m = worldAff(sc, n, false); x.setTransform(k, 0, 0, k, (pad - x0) * k, (pad - y0) * k); x.transform(m[0], m[1], m[2], m[3], m[4], m[5]); x.globalAlpha = n.opacity; paintShape(x, n.geom, n.fill ?? { type: "solid", color: "#000" }, n.stroke); }
  const d = x.getImageData(0, 0, cw, ch).data;
  return tipPng(cw, ch, (i) => d[i * 4 + 3]);
}

// ---- user sets (names kept here; a brush's set = its preset's data.set) ----
const SETS_KEY = "t2.brushSets";
const userSets = (): string[] => { try { return JSON.parse(localStorage.getItem(SETS_KEY) || "[]"); } catch { return []; } };
const addUserSet = (n: string) => { const l = userSets(); if (!l.includes(n)) { l.push(n); try { localStorage.setItem(SETS_KEY, JSON.stringify(l)); } catch { /* fine */ } } };
const savePreset = (name: string, s: BrushSettings) => savePresetStore("brush", name, JSON.parse(JSON.stringify(s)));

export async function importAbrFile(f: File): Promise<string> {
  const file = parseAbr(await f.arrayBuffer()), set = f.name.replace(/\.abr$/i, "") || "Imported";
  addUserSet(set); let n = 0;
  for (const b of file.brushes) {
    const tipImg = b.tip ? abrTip(b.tip) : undefined;
    const r = fullRecipe({ ...b.r, ...(tipImg ? { tip: `img:${tipImg.id}` as const, tipImg } : { tip: "round" as const }) });
    const s: BrushSettings = { ...base, size: Math.max(1, Math.min(800, b.size)), opacity: 1, taper: 0, dab: r, set };
    await savePreset(b.name, s); n++;
  }
  return `${n} brush${n === 1 ? "" : "es"} from ${f.name} (Photoshop ${file.version >= 6 ? "CS+" : "v" + file.version}) in the set "${set}"${file.warnings.length ? ` - ${file.warnings.length} part(s) skipped` : ""}`;
}

function Item({ p, mine, open }: { p: BrushPreset | BrushPresetX; mine?: boolean; open?: (id: string) => void }) {
  const [ren, setRen] = useState<string | null>(null), x = p as BrushPresetX;
  return <div className={"bl-item" + (current === p.name ? " on" : "")} data-brush={p.name} draggable={!!mine} onDragStart={(e) => { if (x.id) e.dataTransfer.setData("text/brush", x.id); }}
    onClick={() => useBrush(p)} onDoubleClick={(e) => { if (mine) { e.stopPropagation(); setRen(p.name); } }} title={mine ? "Your brush - double-click = rename, drag onto a set = move it" : "Built-in brush"}>
    <TipIcon s={p.s} />
    <div className="bl-mid">{ren !== null ? <input className="bl-ren" autoFocus value={ren} onClick={(e) => e.stopPropagation()} onChange={(e) => setRen(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && x.id) { void renamePreset("brush", x.id, ren); setRen(null); } if (e.key === "Escape") setRen(null); }} onBlur={() => setRen(null)} /> : <Thumb s={p.s} />}<span className="bl-name">{p.name}</span></div>
    <span className="bl-size">{Math.round(p.s.size)}</span>
    {mine && x.p ? <PresetActions p={x.p} /> : null}{void open}
  </div>;
}
// the list of brushes (side panel, and the picker of the options bar)
export function BrushList({ compact }: { compact?: boolean }) {
  useBrushTick();
  const mine = useMyBrushes(), [q, setQ] = useState(""), [shut, setShut] = useState<Set<string>>(new Set()), [over, setOver] = useState<string | null>(null), [nm, setNm] = useState<string | null>(null), [ns, setNs] = useState<string | null>(null), file = useRef<HTMLInputElement>(null);
  const say = (m: string) => useApp.getState().say(m);
  const hit = (p: BrushPreset) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase());
  const mineSets = ["User Created", ...userSets(), ...mine.map((p) => p.s.set).filter((s): s is string => !!s)].filter((s, i, a) => a.indexOf(s) === i);
  const toggle = (n: string) => setShut((s) => { const t = new Set(s); if (t.has(n)) t.delete(n); else t.add(n); return t; });
  const drop = async (set: string, e: React.DragEvent) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/brush"), p = mine.find((m) => m.id === id); if (!p) return; await savePreset(p.name, { ...p.s, set: set === "User Created" ? undefined : set }); say(`"${p.name}" moved to ${set}`); };
  const head = (n: string, count: number, user: boolean) => <div className={"bl-set" + (over === n ? " over" : "")} data-set={n} onClick={() => toggle(n)} onDragOver={user ? (e) => { e.preventDefault(); setOver(n); } : undefined} onDragLeave={() => setOver(null)} onDrop={user ? (e) => void drop(n, e) : undefined}>{shut.has(n) ? "▸" : "▾"} <b>{n}</b><span className="dim"> · {count}</span></div>;
  return <div className={"blist" + (compact ? " compact" : "")}>
    <div className="bl-hd"><GuideButton id="brushes" /><b>Brushes</b><GuideButton id="paint-layers" /><span className="dim">raster / eraser</span></div>
    <label className="bl-row"><span>Size</span><input type="range" className="bl-sizer" min={1} max={500} step={1} value={brush.size} onChange={(e) => { brush.size = +e.target.value; brushChanged(); }} /><code>{Math.round(brush.size)} px</code></label>
    <div className="bl-row"><input className="bl-search" placeholder="🔍 Search brushes" value={q} onChange={(e) => setQ(e.target.value)} /><button className="bl-abr" title="Import Photoshop brushes (.abr): their tips and settings" onClick={() => file.current?.click()}>📂 Import .abr</button>
      <input ref={file} type="file" accept=".abr" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importAbrFile(f).then(say, (er) => say("Could not read the .abr file: " + (er as Error).message)); }} /></div>
    <div className="bl-sets">
      {BRUSH_SETS.map((st) => { const list = st.brushes.filter(hit); if (q && !list.length) return null; return <div key={st.name}>{head(st.name, st.brushes.length, false)}{shut.has(st.name) ? null : list.map((p) => <Item key={p.name} p={p} />)}</div>; })}
      <UserCreatedHead kind="brush" count={mine.length} />
      {mineSets.map((st) => { const list = mine.filter((p) => (p.s.set ?? "User Created") === st && hit(p)); return <div key={"u" + st}>{head(st, list.length, true)}{shut.has(st) ? null : list.length ? list.map((p) => <Item key={p.id ?? p.name} p={p} mine />) : <p className="dim bl-empty">{st === "User Created" ? "Save a brush (＋ New brush) or import one: it shows here." : "Drag your brushes here."}</p>}</div>; })}
    </div>
    <div className="bl-row bl-btns">
      {nm !== null ? <><input className="bl-newname" autoFocus placeholder="Brush name" value={nm} onChange={(e) => setNm(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && nm.trim()) { void savePreset(nm.trim(), { ...brush, set: undefined }); current = nm.trim(); say(`Brush "${nm.trim()}" saved (User Created)`); setNm(null); } if (e.key === "Escape") setNm(null); }} /><button onClick={() => setNm(null)}>✕</button></>
        : <button className="bl-new" onClick={() => setNm("")} title="Save the current brush (all its settings) as a preset">＋ New brush</button>}
      {ns !== null ? <input className="bl-newset" autoFocus placeholder="Set name" value={ns} onChange={(e) => setNs(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && ns.trim()) { addUserSet(ns.trim()); setNs(null); brushChanged(); } if (e.key === "Escape") setNs(null); }} />
        : <button className="bl-newsetbtn" onClick={() => setNs("")}>📁 New set</button>}
      <button className="bl-tipsel" title="Make a tip from the selected shapes (their silhouette), like Photoshop's Define Brush Preset" onClick={() => { const t = tipFromSelection(); if (!t) { say("Select the shapes of your tip first"); return; } const d = ensureDab(); d.tip = `img:${t.id}`; d.tipImg = t; void loadTipImg(t).then(() => brushChanged()); const name = "Tip " + (mine.length + 1); void savePreset(name, { ...brush, kind: "paint", art: undefined }); current = name; brushChanged(); say(`Picture tip made from your selection - saved as "${name}"`); }}>★ Tip from selection</button>
    </div>
  </div>;
}

// ---- the options bar ----
const BLENDS: [Blend, string][] = [["normal", "Normal"], ["multiply", "Multiply"], ["screen", "Screen"], ["overlay", "Overlay"], ["add", "Linear Dodge (Add)"], ["color", "Color"]];
export function BrushBar() {
  useBrushTick(); useApp((s) => s.tool);
  const open = useBrushWin((q) => q.open), [pick, setPick] = useState(false), [sm, setSm] = useState(false), [save, setSave] = useState<string | null>(null);
  const r = recipeOf(brush), shapeB = !!(brush.kind && brush.kind !== "paint" && brush.art);
  const D = (f: (d: ReturnType<typeof ensureDab>) => void) => { f(ensureDab()); brushChanged(); };
  useEffect(() => {      // Photoshop's keys while the Brush is on: 1..0 opacity, Shift+1..0 flow, [ ] size, Shift+[ ] hardness
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") || e.ctrlKey || e.metaKey || e.altKey) return;
      const dg = /^Digit([0-9])$/.exec(e.code);
      if (dg) { const v = dg[1] === "0" ? 1 : +dg[1] / 10; if (e.shiftKey) D((d) => (d.flow = v)); else { brush.opacity = v; brushChanged(); } e.preventDefault(); e.stopPropagation(); return; }
      if (e.code === "BracketLeft" || e.code === "BracketRight") { const upK = e.code === "BracketRight"; if (e.shiftKey) D((d) => { d.hardness = Math.max(0, Math.min(1, d.hardness + (upK ? 0.25 : -0.25))); brush.hardness = d.hardness; }); else { brush.size = Math.max(0.5, Math.min(800, brush.size * (upK ? 1.2 : 1 / 1.2))); brushChanged(); } e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("keydown", kd, true); return () => window.removeEventListener("keydown", kd, true);
  }, []);
  const num = (k: string, v: number, set: (x: number) => void, min: number, max: number, unit = "%") => <span className="bb-num" data-k={k}><input type="number" min={min} max={max} value={Math.round(v)} onChange={(e) => set(Math.max(min, Math.min(max, +e.target.value || 0)))} />{unit}</span>;
  const tg = (k: string, on: boolean, f: () => void, ic: string, tip: string) => <button className={"bb-tg" + (on ? " on" : "")} data-k={k} title={tip} onClick={f}>{ic}</button>;
  return <div className="brush-bar" onPointerDown={(e) => e.stopPropagation()}>
    <GuideButton id={useApp.getState().tool === "eraser" ? "paint-layers" : "brush-bar"} />
    <button className="bb-pick" onClick={() => setPick(!pick)} title="Brushes"><TipIcon s={brush} /><span>{Math.round(brush.size)}</span> ▾</button>
    {pick ? <div className="bb-drop bb-picker"><BrushList compact /></div> : null}
    <button className={"bb-settings" + (open ? " on" : "")} onClick={() => toggleBrushWin()} title="Brush Settings (F5)">▦</button>
    <span className="bb-sep" />
    {shapeB ? <span className="dim">Shape brush ({brush.kind})</span> : <>
      <span className="seg bb-out"><button data-v="vector" className={brush.raster ? "" : "on"} title="Vector brush stroke (default): its path + this brush, editable" onClick={() => { brush.raster = false; brushChanged(); }}>✒ Vector</button><button data-v="raster" className={brush.raster ? "on" : ""} title="Raster: paint pixels into a Paint layer (2x the canvas)" onClick={() => { brush.raster = true; brushChanged(); }}>▦ Raster</button></span>
      <button className={"bb-erase" + (useApp.getState().tool === "eraser" ? " on" : "")} title="Eraser (Shift+E): the same brush clears Paint layer pixels" onClick={() => useApp.getState().setTool(useApp.getState().tool === "eraser" ? "paintbrush" : "eraser")}>⌫ Eraser</button>
      <span className="bb-sep" />
      {brush.raster || useApp.getState().tool === "eraser" ? <><label className="bb-l">Mode <select className="bb-mode bb-rmode" value={brush.rasterMode ?? "source-over"} onChange={(e) => { brush.rasterMode = e.target.value as GlobalCompositeOperation; brushChanged(); }}>{RASTER_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {tg("lock", !!brush.lockAlpha, () => { brush.lockAlpha = !brush.lockAlpha; brushChanged(); }, "🔒", "Lock transparency: paint only where the Paint layer already has pixels")}</>
      : <label className="bb-l">Mode <select className="bb-mode" value={brush.blend ?? "normal"} onChange={(e) => { brush.blend = e.target.value as Blend; brushChanged(); }}>{BLENDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
      <label className="bb-l">Opacity {num("opacity", brush.opacity * 100, (x) => { brush.opacity = Math.max(0.02, x / 100); brushChanged(); }, 1, 100)}</label>
      {tg("pOp", r.xfer.on && r.xfer.opC === "pressure", () => D((d) => { const on = !(d.xfer.on && d.xfer.opC === "pressure"); d.xfer.on = on || d.xfer.flowJ > 0 || d.xfer.opJ > 0; d.xfer.opC = on ? "pressure" : "off"; }), "✎", "Pen pressure controls opacity")}
      <label className="bb-l">Flow {num("flow", r.flow * 100, (x) => D((d) => (d.flow = Math.max(0.01, x / 100))), 1, 100)}</label>
      {tg("air", r.build, () => D((d) => (d.build = !d.build)), "✈", "Airbrush (build-up)")}
      <label className="bb-l">Smoothing {num("smooth", brush.stabilizer * 100, (x) => { brush.stabilizer = x / 100; brushChanged(); }, 0, 100)}</label>
      <button className={"bb-tg" + (sm ? " on" : "")} data-k="smoothOpts" onClick={() => setSm(!sm)} title="Smoothing options">⚙</button>
      {sm ? <div className="bb-drop bb-smooth">{([["pulled", "Pulled String Mode"], ["catchUp", "Stroke Catch-up"], ["catchEnd", "Catch-up on Stroke End"], ["zoomAdj", "Adjust for Zoom"]] as const).map(([k, l]) => <label key={k} className="bs-chk"><input type="checkbox" data-k={k} checked={k === "zoomAdj" ? brush.zoomAdj !== false : !!brush[k]} onChange={(e) => { brush[k] = e.target.checked; brushChanged(); }} />{l}</label>)}</div> : null}
      <label className="bb-l">Angle {num("angle", r.angle, (x) => D((d) => (d.angle = x)), -180, 180, "°")}</label>
      {tg("pSize", r.dyn.on && r.dyn.sizeC === "pressure", () => D((d) => { const on = !(d.dyn.on && d.dyn.sizeC === "pressure"); d.dyn.on = true; d.dyn.sizeC = on ? "pressure" : "off"; }), "⊙", "Pen pressure controls size")}
    </>}
    <span className="bb-sep" />
    {save !== null ? <input className="bb-savename" autoFocus placeholder="Preset name" value={save} onChange={(e) => setSave(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && save.trim()) { void savePreset(save.trim(), { ...brush, set: undefined }); useApp.getState().say(`Brush "${save.trim()}" saved (User Created)`); setSave(null); } if (e.key === "Escape") setSave(null); }} onBlur={() => setSave(null)} />
      : <button className="bb-save" onClick={() => setSave("")} title="Save the brush as a preset">💾 Save preset</button>}
  </div>;
}

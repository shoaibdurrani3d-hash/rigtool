// BR1 (TOONER2_FEATURE_PLAN.md "BR plan", mockup m16 C + D): the Brush Settings window (F5), laid out like Photoshop's: the brushes on top,
// the section list on the left (Brush Tip Shape, then the sections with on / off ticks), the section's settings on the right, a live
// preview stroke painted by the engine itself at the bottom. BR1 = Brush Tip Shape, Shape Dynamics, Scattering, Transfer, Smoothing and the
// vector options; BR2a: Texture, Dual Brush, Color Dynamics, Brush Pose, Noise, Wet Edges, Build-up, Protect Texture.
// One window for every mode (App renders it; useBrushWin opens it).
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { BRUSH_PRESETS, artFromSelection, brush, brushChanged, brushData, ensureDab, myPresets, recipeOf, savePreset, useMyBrushes, shapeStroke, type BrushKind, type BrushPreset } from "./brushTool";
import { CTL_LABEL, DUAL_MODES, GRAINS, GRAIN_LABEL, MODE_LABEL, PROTECT, TEX_MODES, TIPS, tipLabel, grainTile, paintBrushStroke, tipMask, type Ctl, type DabRecipe, type GrainId, type TexMode, type TipId } from "../core/brushEngine";
import { geomToPaths, toD } from "../core/paths";
import { updateNodes } from "../core/doc";
import { useApp } from "./store";
import { PresetActions, UserCreatedHead } from "./presetUI";
import { useBrush, useBrushTick } from "./brushPanel";
import { GuideButton } from "./guideView";

export const useBrushWin = create<{ open: boolean }>(() => ({ open: false }));
export const toggleBrushWin = (on?: boolean) => useBrushWin.setState((q) => ({ open: on ?? !q.open }));
export function BrushSettingsHost() { const open = useBrushWin((q) => q.open); return open ? <BrushSettingsPanel onClose={() => toggleBrushWin(false)} /> : null; }

type Sec = "tip" | "dyn" | "scat" | "texture" | "dual" | "color" | "xfer" | "pose" | "noise" | "wet" | "build" | "smooth" | "protect" | "taper" | "join" | "art";
const LIST: [Sec, string, "on" | "later" | "head" | "vec"][] = [["tip", "Brush Tip Shape", "head"], ["dyn", "Shape Dynamics", "on"], ["scat", "Scattering", "on"], ["texture", "Texture", "on"], ["dual", "Dual Brush", "on"], ["color", "Color Dynamics", "on"], ["xfer", "Transfer", "on"], ["pose", "Brush Pose", "on"], ["noise", "Noise", "on"], ["wet", "Wet Edges", "on"], ["build", "Build-up", "on"], ["smooth", "Smoothing", "on"], ["protect", "Protect Texture", "on"]];
const SIZE_CTL: Ctl[] = ["off", "fade", "pressure", "tilt", "wheel"], ANG_CTL: Ctl[] = ["off", "fade", "pressure", "tilt", "wheel", "rotation", "initial", "direction"];
const pct = (v: number) => Math.round(v * 100) + "%";

// the preview stroke: an S curve with a pressure swell, painted by the engine (a shape brush: its art along the curve)
function Preview({ v }: { v: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const x = c.getContext("2d")!, W = c.width, H = c.height; x.fillStyle = "#ece6d8"; x.fillRect(0, 0, W, H);
    const P = Array.from({ length: 60 }, (_, i) => { const t = i / 59; return { x: 26 + t * (W - 52), y: H / 2 + Math.sin(t * Math.PI * 2) * H * 0.22, pr: 0.25 + 0.75 * Math.sin(t * Math.PI), tl: t, tw: t, wh: 1 }; });
    if (brush.kind && brush.kind !== "paint" && brush.art) {
      for (const n of shapeStroke(P.map((q) => [q.x, q.y] as [number, number]), brush, 7)) { x.save(); x.globalAlpha = n.opacity; x.translate(n.t.x, n.t.y); x.fillStyle = n.fill?.type === "solid" ? n.fill.color : "#222"; x.fill(new Path2D(toD(geomToPaths(n.geom)))); x.restore(); }
      return;
    }
    const geom = { type: "bezier" as const, closed: false, nodes: P.map((q) => ({ x: q.x, y: q.y, ix: 0, iy: 0, ox: 0, oy: 0 })) };
    x.save(); x.globalAlpha = brush.opacity; paintBrushStroke(x, geom, { color: useApp.getState().fillColor, width: Math.min(brush.size, H * 0.55), brush: { ...brushData(P, true, 7), r: recipeOf(brush) } }, 1); x.restore();
  }, [v]);
  return <canvas ref={ref} className="bs-preview" width={480} height={96} />;
}
function TipThumb({ tip, on, pick, dual }: { tip: TipId; on: boolean; pick: () => void; dual?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current; if (!c) return; const x = c.getContext("2d")!; x.clearRect(0, 0, 44, 44); x.drawImage(tipMask(tip, tip === "round" ? recipeOf(brush).hardness : 1, 64), 6, 6, 32, 32); }, [tip]);
  return <button className={"bs-tip" + (on ? " on" : "")} {...(dual ? { "data-dtip": tip } : { "data-tip": tip })} title={tipLabel(tip)} onClick={pick}><canvas ref={ref} width={44} height={44} /></button>;
}
function GrainThumb({ g, on, pick }: { g: GrainId; on: boolean; pick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current; if (!c) return; c.getContext("2d")!.drawImage(grainTile(g), 0, 0, 96, 96, 0, 0, 44, 44); }, [g]);
  return <button className={"bs-tip bs-grain" + (on ? " on" : "")} data-grain={g} title={GRAIN_LABEL[g]} onClick={pick}><canvas ref={ref} width={44} height={44} /></button>;
}
try { const t = localStorage.getItem("t2.brushProtect"); if (t) PROTECT.tex = JSON.parse(t); } catch { /* none */ }
const keepProtect = (d: DabRecipe) => { PROTECT.tex = { ...d.tex }; try { localStorage.setItem("t2.brushProtect", JSON.stringify(PROTECT.tex)); } catch { /* fine */ } };
// the angle + roundness widget: drag = angle, drag up / down with Shift = roundness
function AngleWidget({ r, set }: { r: DabRecipe; set: (a: number, rd: number) => void }) {
  const drag = (e: React.PointerEvent<SVGSVGElement>) => { if (!e.buttons) return; const b = e.currentTarget.getBoundingClientRect(), dx = e.clientX - (b.x + b.width / 2), dy = e.clientY - (b.y + b.height / 2); if (e.shiftKey) set(r.angle, Math.max(0.05, Math.min(1, Math.abs(dy) / (b.height / 2)))); else set(Math.round((-Math.atan2(dy, dx) * 180) / Math.PI), r.roundness); };
  return <svg className="bs-angle" viewBox="-50 -50 100 100" width={92} height={92} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={drag}>
    <circle r={42} fill="none" stroke="#6b6e7c" /><g transform={`rotate(${-r.angle})`}><ellipse rx={42} ry={42 * r.roundness} fill="#4da3ff44" stroke="#4da3ff" /><line x1={0} y1={0} x2={47} y2={0} stroke="#4da3ff" /><path d="M48 0 L40 -4 L40 4 Z" fill="#4da3ff" /><circle cx={0} cy={-42 * r.roundness} r={3.5} fill="#fff" /><circle cx={0} cy={42 * r.roundness} r={3.5} fill="#fff" /></g></svg>;
}

// a slider row (data-k = the setting, for tests); v in, v out
const Sl = ({ k, label, min, max, step, val, set, fmt = pct }: { k: string; label: string; min: number; max: number; step: number; val: number; set: (x: number) => void; fmt?: (x: number) => string }) =>
  <label className="bs-row" data-k={k}><span>{label}</span><input type="range" min={min} max={max} step={step} value={val} onChange={(e) => set(+e.target.value)} /><code>{fmt(val)}</code></label>;
const CtlSel = ({ k, val, set, opts }: { k: string; val: Ctl; set: (c: Ctl) => void; opts: Ctl[] }) =>
  <label className="bs-row bs-ctl" data-k={k}><span className="dim">Control</span><select value={val} onChange={(e) => set(e.target.value as Ctl)}>{opts.map((c) => <option key={c} value={c}>{CTL_LABEL[c]}</option>)}</select><i /></label>;
const Chk = ({ k, label, val, set }: { k: string; label: string; val: boolean; set: (b: boolean) => void }) => <label className="bs-chk" data-k={k}><input type="checkbox" checked={val} onChange={(e) => set(e.target.checked)} />{label}</label>;

export function BrushSettingsPanel({ onClose }: { onClose: () => void }) {
  useBrushTick();
  const [v, tick] = useState(0), up = () => { tick((q) => q + 1); brushChanged(); }, [sec, setSec] = useState<Sec>("tip"), mine = useMyBrushes(), [name, setName] = useState(""), [mk, setMk] = useState<Exclude<BrushKind, "paint">>("scatter");
  const sel = useApp((s) => s.selection), sc = useApp((s) => s.doc.scene);
  const shapeB = !!(brush.kind && brush.kind !== "paint" && brush.art), r = shapeB ? recipeOf(brush) : ensureDab();
  const use = (p: BrushPreset) => { useBrush(p); up(); };
  const R = (f: (d: DabRecipe) => void) => { const d = ensureDab(); f(d); brush.hardness = d.hardness; if (d.protect && d.tex.on && PROTECT.tex && JSON.stringify(PROTECT.tex) !== JSON.stringify(d.tex)) keepProtect(d); up(); };      // with Protect on, editing the texture changes the shared grain
  const onOf = (s: Sec): boolean | null => (s === "dyn" ? r.dyn.on : s === "scat" ? r.scat.on : s === "xfer" ? r.xfer.on : s === "texture" ? r.tex.on : s === "dual" ? r.dual.on : s === "color" ? r.color.on : s === "pose" ? r.pose.on : s === "noise" ? r.noise : s === "wet" ? r.wet : s === "build" ? r.build : s === "protect" ? r.protect : s === "smooth" ? brush.stabilizer > 0 : s === "taper" ? r.taper > 0 : s === "join" ? !!brush.join : null);
  const setOn = (s: Sec, on: boolean) => { if (s === "texture") R((d) => (d.tex.on = on)); else if (s === "dual") R((d) => (d.dual.on = on)); else if (s === "color") R((d) => (d.color.on = on)); else if (s === "pose") R((d) => (d.pose.on = on)); else if (s === "noise") R((d) => (d.noise = on)); else if (s === "wet") R((d) => (d.wet = on)); else if (s === "build") R((d) => (d.build = on));
    else if (s === "protect") R((d) => { d.protect = on; if (on) { if (PROTECT.tex) d.tex = { ...PROTECT.tex, on: d.tex.on }; else keepProtect(d); } });      // ticked: this brush takes the shared grain (or gives it, the first time)
    else if (s === "dyn") R((d) => (d.dyn.on = on)); else if (s === "scat") R((d) => (d.scat.on = on)); else if (s === "xfer") R((d) => (d.xfer.on = on)); else if (s === "smooth") { brush.stabilizer = on ? Math.max(0.1, brush.stabilizer || 0.3) : 0; up(); } else if (s === "taper") R((d) => (d.taper = on ? Math.max(0.1, d.taper || 0.3) : 0)); else if (s === "join") { brush.join = on; up(); } };
  const strokes = sel.map((id) => sc.nodes[id]).filter((n) => n?.kind === "shape" && !!n.stroke?.brush);
  const applySel = () => { const s = useApp.getState(), ids = strokes.map((n) => n!.id), rc = JSON.parse(JSON.stringify(recipeOf(brush))) as DabRecipe; s.setScene(updateNodes(s.doc.scene, ids, (n) => (n.kind === "shape" && n.stroke?.brush ? { ...n, stroke: { ...n.stroke, width: brush.size, brush: { ...n.stroke.brush, r: rc } }, opacity: brush.opacity } : n)), "Brush on the strokes"); s.say(`${ids.length} stroke${ids.length > 1 ? "s" : ""} repainted with this brush`); };
  const make = () => { const s = useApp.getState(), art = artFromSelection(s.doc.scene, s.selection); if (!art) { s.say("Select the shapes of your brush first (a leaf, a chain link, a stitch…)"); return; } const nm = name.trim() || `My ${mk} brush ${mine.length + 1}`; Object.assign(brush, { kind: mk, art, size: Math.round(Math.min(200, Math.max(8, art.h))), spacing: 1, jitterSize: mk === "scatter" ? 0.25 : 0, jitterRot: mk === "scatter" ? 0.15 : 0, jitterOffset: mk === "scatter" ? 0.3 : 0, alongPath: true }); savePreset(nm); setName(""); up(); s.say(`Brush "${nm}" made from your art`); };
  const D = r.dyn, S = r.scat, X = r.xfer, T = r.tex, DB = r.dual, C = r.color, PO = r.pose;
  const ModeSel = ({ k, val, set, opts }: { k: string; val: TexMode; set: (m: TexMode) => void; opts: readonly TexMode[] }) => <label className="bs-row bs-ctl" data-k={k}><span>Mode</span><select value={val} onChange={(e) => set(e.target.value as TexMode)}>{opts.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select><i /></label>;
  const drag = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; const w = (e.currentTarget as HTMLElement).parentElement!, r0 = w.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;      // drag the title bar = move the window
    const mv = (q: PointerEvent) => { w.style.left = Math.max(0, r0.left + q.clientX - x0) + "px"; w.style.top = Math.max(0, r0.top + q.clientY - y0) + "px"; w.style.right = "auto"; }, done = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", done); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", done); };
  return <div className="bs-win" onPointerDown={(e) => e.stopPropagation()}>
    <div className="bs-hd" onPointerDown={drag} title="Drag to move"><GuideButton id="brush-settings" /><b>Brush Settings</b><span className="dim">{shapeB ? `${brush.kind} brush from your art` : `${tipLabel(r.tip)} ${Math.round(brush.size)} · ${brush.join ? "one shape" : "vector stroke"}`}</span>{strokes.length && !shapeB ? <button className="bs-apply" onClick={applySel} title="Repaint the selected brush strokes with these settings">Apply to {strokes.length} selected</button> : null}<button className="bs-x" onClick={onClose}>✕</button></div>
    <div className="bs-presets">{BRUSH_PRESETS.map((p) => <button key={p.name} data-preset={p.name} title="Built-in" onClick={() => use(p)}>{p.name}</button>)}</div>
    <UserCreatedHead kind="brush" count={mine.length} />
    {mine.length ? <div className="bs-presets uc-list">{mine.map((p) => <button key={p.id ?? p.name} data-preset={p.name} data-mine="1" title="Your brush (User Created)" onClick={() => use(p)}>★ {p.name}{p.p ? <PresetActions p={p.p} /> : null}</button>)}</div> : null}
    <div className="bs-body">
      <div className="bs-secs">
        {LIST.map(([k, l, kind]) => kind === "head" ? <button key={k} data-sec={k} className={"bs-li head" + (sec === k ? " on" : "")} onClick={() => setSec(k)}>{l}</button>
          : <button key={k} data-sec={k} disabled={kind === "later" || shapeB} className={"bs-li" + (sec === k ? " on" : "")} onClick={() => setSec(k)} title={kind === "later" ? "Comes with BR2 (the next brush session)" : undefined}>
            {kind === "later" ? <i className="bs-tick" /> : <input type="checkbox" className="bs-tick" checked={!!onOf(k)} onClick={(e) => e.stopPropagation()} onChange={(e) => { setOn(k, e.target.checked); setSec(k); }} />}{l}{kind === "later" ? <em>BR2</em> : null}</button>)}
        <div className="bs-li dim vec-h">Vector only</div>
        {(["taper", "join"] as Sec[]).map((k) => <button key={k} data-sec={k} disabled={shapeB} className={"bs-li" + (sec === k ? " on" : "")} onClick={() => setSec(k)}><input type="checkbox" className="bs-tick" checked={!!onOf(k)} onClick={(e) => e.stopPropagation()} onChange={(e) => { setOn(k, e.target.checked); setSec(k); }} />{k === "taper" ? "Taper ends" : "Join into one shape"}</button>)}
        <button data-sec="art" className={"bs-li" + (sec === "art" ? " on" : "")} onClick={() => setSec("art")}>★ Brush from your art</button>
      </div>
      <div className="bs-pane" data-pane={sec}>
        <div className="bs-pane-hd"><GuideButton id={"bs-" + (sec === "dyn" || sec === "scat" || sec === "xfer" || sec === "tip" || sec === "smooth" || sec === "taper" || sec === "join" || sec === "art" ? sec : sec === "texture" ? "texture" : sec === "dual" ? "dual" : sec === "color" ? "color" : sec === "pose" ? "pose" : sec)} /><b>{LIST.find((q) => q[0] === sec)?.[1] ?? (sec === "taper" ? "Taper ends" : sec === "join" ? "Join into one shape" : "Brush from your art")}</b></div>
        {sec === "tip" ? <>
          {shapeB ? <p className="dim">A brush made from your art: Thickness + Spacing here, the rest in "Brush from your art".</p> : <div className="bs-tips">{TIPS.map((t) => <TipThumb key={t} tip={t} on={r.tip === t} pick={() => R((d) => (d.tip = t))} />)}</div>}
          <Sl k="size" label={shapeB ? "Thickness" : "Size"} min={0.5} max={400} step={0.5} val={brush.size} set={(x) => { brush.size = x; up(); }} fmt={(x) => x.toFixed(1) + " px"} />
          {shapeB ? <Sl k="spacing" label="Spacing" min={0.2} max={4} step={0.05} val={brush.spacing ?? 1} set={(x) => { brush.spacing = x; up(); }} fmt={(x) => x.toFixed(2)} /> : <>
          <div className="bs-line"><Chk k="flipX" label="Flip X" val={r.flipX} set={(b) => R((d) => (d.flipX = b))} /><Chk k="flipY" label="Flip Y" val={r.flipY} set={(b) => R((d) => (d.flipY = b))} /></div>
          <div className="bs-tipgrid"><div>
            <Sl k="angle" label="Angle" min={-180} max={180} step={1} val={r.angle} set={(x) => R((d) => (d.angle = x))} fmt={(x) => Math.round(x) + "°"} />
            <Sl k="roundness" label="Roundness" min={0.05} max={1} step={0.01} val={r.roundness} set={(x) => R((d) => (d.roundness = x))} />
            {r.tip === "round" ? <Sl k="hardness" label="Hardness" min={0} max={1} step={0.01} val={r.hardness} set={(x) => R((d) => (d.hardness = x))} /> : <p className="dim small">Hardness: round tips only (as in Photoshop)</p>}
            <Sl k="spacing" label="Spacing" min={0.01} max={3} step={0.01} val={r.spacing} set={(x) => R((d) => (d.spacing = x))} />
          </div><AngleWidget r={r} set={(a, rd) => R((d) => { d.angle = a; d.roundness = rd; })} /></div></>}
        </> : null}
        {sec === "dyn" ? <>
          <Sl k="sizeJ" label="Size Jitter" min={0} max={1} step={0.01} val={D.sizeJ} set={(x) => R((d) => (d.dyn.sizeJ = x))} />
          <CtlSel k="sizeC" val={D.sizeC} opts={SIZE_CTL} set={(c) => R((d) => (d.dyn.sizeC = c))} />
          <Sl k="minD" label="Minimum Diameter" min={0} max={1} step={0.01} val={D.minD} set={(x) => R((d) => (d.dyn.minD = x))} />
          <Sl k="tiltScale" label="Tilt Scale" min={0} max={2} step={0.01} val={D.tiltScale} set={(x) => R((d) => (d.dyn.tiltScale = x))} />
          <Sl k="angJ" label="Angle Jitter" min={0} max={1} step={0.01} val={D.angJ} set={(x) => R((d) => (d.dyn.angJ = x))} />
          <CtlSel k="angC" val={D.angC} opts={ANG_CTL} set={(c) => R((d) => (d.dyn.angC = c))} />
          <Sl k="roundJ" label="Roundness Jitter" min={0} max={1} step={0.01} val={D.roundJ} set={(x) => R((d) => (d.dyn.roundJ = x))} />
          <CtlSel k="roundC" val={D.roundC} opts={SIZE_CTL} set={(c) => R((d) => (d.dyn.roundC = c))} />
          <Sl k="minRound" label="Minimum Roundness" min={0.01} max={1} step={0.01} val={D.minRound} set={(x) => R((d) => (d.dyn.minRound = x))} />
          <div className="bs-line"><Chk k="flipXJ" label="Flip X Jitter" val={D.flipXJ} set={(b) => R((d) => (d.dyn.flipXJ = b))} /><Chk k="flipYJ" label="Flip Y Jitter" val={D.flipYJ} set={(b) => R((d) => (d.dyn.flipYJ = b))} /></div>
          {D.sizeC === "fade" || D.angC === "fade" || D.roundC === "fade" ? <Sl k="fade" label="Fade steps" min={1} max={400} step={1} val={r.fade} set={(x) => R((d) => (d.fade = x))} fmt={(x) => String(Math.round(x))} /> : null}
        </> : null}
        {sec === "scat" ? <>
          <Sl k="scatter" label="Scatter" min={0} max={10} step={0.05} val={S.scatter} set={(x) => R((d) => (d.scat.scatter = x))} />
          <Chk k="both" label="Both Axes" val={S.both} set={(b) => R((d) => (d.scat.both = b))} />
          <CtlSel k="scatC" val={S.scatC} opts={SIZE_CTL} set={(c) => R((d) => (d.scat.scatC = c))} />
          <Sl k="count" label="Count" min={1} max={16} step={1} val={S.count} set={(x) => R((d) => (d.scat.count = x))} fmt={(x) => String(Math.round(x))} />
          <Sl k="countJ" label="Count Jitter" min={0} max={1} step={0.01} val={S.countJ} set={(x) => R((d) => (d.scat.countJ = x))} />
          <CtlSel k="countC" val={S.countC} opts={SIZE_CTL} set={(c) => R((d) => (d.scat.countC = c))} />
        </> : null}
        {sec === "xfer" ? <>
          <Sl k="opacity" label="Opacity" min={0.02} max={1} step={0.01} val={brush.opacity} set={(x) => { brush.opacity = x; up(); }} />
          <Sl k="flow" label="Flow" min={0.01} max={1} step={0.01} val={r.flow} set={(x) => R((d) => (d.flow = x))} />
          <Sl k="opJ" label="Opacity Jitter" min={0} max={1} step={0.01} val={X.opJ} set={(x) => R((d) => (d.xfer.opJ = x))} />
          <CtlSel k="opC" val={X.opC} opts={SIZE_CTL} set={(c) => R((d) => (d.xfer.opC = c))} />
          <Sl k="minOp" label="Minimum" min={0} max={1} step={0.01} val={X.minOp} set={(x) => R((d) => (d.xfer.minOp = x))} />
          <Sl k="flowJ" label="Flow Jitter" min={0} max={1} step={0.01} val={X.flowJ} set={(x) => R((d) => (d.xfer.flowJ = x))} />
          <CtlSel k="flowC" val={X.flowC} opts={SIZE_CTL} set={(c) => R((d) => (d.xfer.flowC = c))} />
          <Sl k="minFlow" label="Minimum" min={0} max={1} step={0.01} val={X.minFlow} set={(x) => R((d) => (d.xfer.minFlow = x))} />
          <p className="dim small">Opacity = the whole stroke at most; Flow = each dab (overlaps build up to the Opacity).</p>
        </> : null}
        {sec === "smooth" ? <>
          <Sl k="stabilizer" label="Smoothing" min={0} max={1} step={0.01} val={brush.stabilizer} set={(x) => { brush.stabilizer = x; up(); }} />
          <Chk k="pulled" label="Pulled String Mode" val={!!brush.pulled} set={(b) => { brush.pulled = b; up(); }} />
          <Chk k="catchUp" label="Stroke Catch-up" val={!!brush.catchUp} set={(b) => { brush.catchUp = b; up(); }} />
          <Chk k="catchEnd" label="Catch-up on Stroke End" val={!!brush.catchEnd} set={(b) => { brush.catchEnd = b; up(); }} />
          <Chk k="zoomAdj" label="Adjust for Zoom" val={brush.zoomAdj !== false} set={(b) => { brush.zoomAdj = b; up(); }} />
          <Sl k="smooth" label="Fewer points (path)" min={0} max={1} step={0.01} val={brush.smooth} set={(x) => { brush.smooth = x; up(); }} />
          <p className="dim small">Pulled String: the brush moves only when the string (yellow on the canvas) is pulled tight - corners stay sharp.</p>
        </> : null}
        {sec === "texture" ? <>
          <div className="bs-tips bs-grains">{GRAINS.map((g) => <GrainThumb key={g} g={g} on={T.grain === g} pick={() => R((d) => { d.tex.grain = g; d.tex.on = true; })} />)}</div>
          <Chk k="invert" label="Invert" val={T.invert} set={(b) => R((d) => (d.tex.invert = b))} />
          <Sl k="tscale" label="Scale" min={0.1} max={10} step={0.05} val={T.scale} set={(x) => R((d) => (d.tex.scale = x))} />
          <Sl k="bright" label="Brightness" min={-1} max={1} step={0.01} val={T.bright} set={(x) => R((d) => (d.tex.bright = x))} fmt={(x) => String(Math.round(x * 150))} />
          <Sl k="contrast" label="Contrast" min={-1} max={1} step={0.01} val={T.contrast} set={(x) => R((d) => (d.tex.contrast = x))} fmt={(x) => String(Math.round(x * 100))} />
          <Chk k="each" label="Texture Each Tip" val={T.each} set={(b) => R((d) => (d.tex.each = b))} />
          <ModeSel k="tmode" val={T.mode} opts={TEX_MODES} set={(m) => R((d) => (d.tex.mode = m))} />
          <Sl k="depth" label="Depth" min={0} max={1} step={0.01} val={T.depth} set={(x) => R((d) => (d.tex.depth = x))} />
          {T.each ? <><Sl k="minDepth" label="Minimum Depth" min={0} max={1} step={0.01} val={T.minDepth} set={(x) => R((d) => (d.tex.minDepth = x))} />
          <Sl k="depthJ" label="Depth Jitter" min={0} max={1} step={0.01} val={T.depthJ} set={(x) => R((d) => (d.tex.depthJ = x))} />
          <CtlSel k="depthC" val={T.depthC} opts={SIZE_CTL} set={(c) => R((d) => (d.tex.depthC = c))} /></> : null}
        </> : null}
        {sec === "dual" ? <>
          <div className="bs-line"><ModeSel k="dmode" val={DB.mode} opts={DUAL_MODES} set={(m) => R((d) => (d.dual.mode = m))} /><Chk k="dflip" label="Flip" val={DB.flip} set={(b) => R((d) => (d.dual.flip = b))} /></div>
          <div className="bs-tips">{TIPS.map((t) => <TipThumb key={t} tip={t} dual on={DB.tip === t} pick={() => R((d) => { d.dual.tip = t; d.dual.on = true; })} />)}</div>
          <Sl k="dsize" label="Size" min={0.05} max={3} step={0.01} val={DB.size} set={(x) => R((d) => (d.dual.size = x))} fmt={(x) => Math.round(x * brush.size) + " px"} />
          <Sl k="dspacing" label="Spacing" min={0.01} max={3} step={0.01} val={DB.spacing} set={(x) => R((d) => (d.dual.spacing = x))} />
          <Sl k="dscatter" label="Scatter" min={0} max={10} step={0.05} val={DB.scatter} set={(x) => R((d) => (d.dual.scatter = x))} />
          <Chk k="dboth" label="Both Axes" val={DB.both} set={(b) => R((d) => (d.dual.both = b))} />
          <Sl k="dcount" label="Count" min={1} max={16} step={1} val={DB.count} set={(x) => R((d) => (d.dual.count = x))} fmt={(x) => String(Math.round(x))} />
        </> : null}
        {sec === "color" ? <>
          <Chk k="perTip" label="Apply Per Tip" val={C.perTip} set={(b) => R((d) => (d.color.perTip = b))} />
          <Sl k="fgbgJ" label="Foreground/Background Jitter" min={0} max={1} step={0.01} val={C.fgbgJ} set={(x) => R((d) => (d.color.fgbgJ = x))} />
          <CtlSel k="fgbgC" val={C.fgbgC} opts={SIZE_CTL} set={(c) => R((d) => (d.color.fgbgC = c))} />
          <label className="bs-row" data-k="bg"><span>Background colour</span><input type="color" value={r.bg} onChange={(e) => R((d) => (d.bg = e.target.value))} /><i /></label>
          <Sl k="hueJ" label="Hue Jitter" min={0} max={1} step={0.01} val={C.hueJ} set={(x) => R((d) => (d.color.hueJ = x))} />
          <Sl k="satJ" label="Saturation Jitter" min={0} max={1} step={0.01} val={C.satJ} set={(x) => R((d) => (d.color.satJ = x))} />
          <Sl k="briJ" label="Brightness Jitter" min={0} max={1} step={0.01} val={C.briJ} set={(x) => R((d) => (d.color.briJ = x))} />
          <Sl k="purity" label="Purity" min={-1} max={1} step={0.01} val={C.purity} set={(x) => R((d) => (d.color.purity = x))} fmt={(x) => Math.round(x * 100) + "%"} />
          <p className="dim small">Foreground = the Shapes colour; Fade / Pen Pressure move toward the background colour.</p>
        </> : null}
        {sec === "pose" ? <>
          <p className="dim small">A mouse stroke painted as if from a pen; Override = use these values for a pen too.</p>
          <Sl k="ptilt" label="Tilt" min={0} max={1} step={0.01} val={PO.tilt} set={(x) => R((d) => (d.pose.tilt = x))} /><Chk k="tiltOn" label="Override Tilt" val={PO.tiltOn} set={(b) => R((d) => (d.pose.tiltOn = b))} />
          <Sl k="prot" label="Rotation" min={0} max={1} step={0.01} val={PO.rot} set={(x) => R((d) => (d.pose.rot = x))} fmt={(x) => Math.round(x * 360) + "°"} /><Chk k="rotOn" label="Override Rotation" val={PO.rotOn} set={(b) => R((d) => (d.pose.rotOn = b))} />
          <Sl k="ppr" label="Pressure" min={0} max={1} step={0.01} val={PO.pressure} set={(x) => R((d) => (d.pose.pressure = x))} /><Chk k="prOn" label="Override Pressure" val={PO.prOn} set={(b) => R((d) => (d.pose.prOn = b))} />
        </> : null}
        {sec === "noise" ? <p className="dim">Noise: grain in the soft edges of the tip (no effect on a hard edge). Tick it on the left.</p> : null}
        {sec === "wet" ? <p className="dim">Wet Edges: the paint gathers at the rim of each dab, the middle about half as strong - a watercolour look. Tick it on the left.</p> : null}
        {sec === "build" ? <p className="dim">Build-up (airbrush): where the pen slows down or rests, paint keeps flowing - darker / denser there. Tick it on the left.</p> : null}
        {sec === "protect" ? <p className="dim">Protect Texture: every brush with Texture on uses the same grain and scale (the one this brush has when you tick it), so a paper look stays even across brushes.</p> : null}
        {sec === "taper" ? <Sl k="taper" label="Taper ends" min={0} max={1} step={0.01} val={r.taper} set={(x) => R((d) => (d.taper = x))} /> : null}
        {sec === "join" ? <p className="dim">On: a stroke becomes one filled shape (the outline, editable point by point - the older brush). Off (default): a brush stroke - its centre path + this brush; edit the path with Edit points / the Curvature pen, or pick strokes and "Apply to selected" to repaint them.</p> : null}
        {sec === "art" ? <>
          <p className="dim small">Your art as a brush (select the shapes first): Scatter = copies along the stroke, Art = stretched along it, Pattern = repeated.</p>
          <div className="bs-seg">{([["scatter", "Scatter"], ["art", "Art (stretched)"], ["pattern", "Pattern"]] as const).map(([k, l]) => <button key={k} className={mk === k ? "on" : ""} onClick={() => setMk(k)}>{l}</button>)}</div>
          <div className="bs-line"><input className="bs-mk-name" placeholder="Brush name" value={name} onChange={(e) => setName(e.target.value)} /><button className="bs-make" onClick={make}>Make from selection</button></div>
          {shapeB ? <><Sl k="jitterSize" label="Size jitter" min={0} max={1} step={0.01} val={brush.jitterSize ?? 0.2} set={(x) => { brush.jitterSize = x; up(); }} /><Sl k="jitterRot" label="Angle jitter" min={0} max={1} step={0.01} val={brush.jitterRot ?? 0.3} set={(x) => { brush.jitterRot = x; up(); }} /><Sl k="jitterOffset" label="Scatter" min={0} max={2} step={0.01} val={brush.jitterOffset ?? 0.3} set={(x) => { brush.jitterOffset = x; up(); }} /><Chk k="alongPath" label="Turn with the stroke" val={brush.alongPath !== false} set={(b) => { brush.alongPath = b; up(); }} /></> : null}
        </> : null}
      </div>
    </div>
    <Preview v={v + mine.length} />
    <div className="bs-line"><input className="bs-name" placeholder="Save as… (name)" value={name} onChange={(e) => setName(e.target.value)} /><button className="bs-save" disabled={!name.trim()} onClick={() => { savePreset(name.trim()); void myPresets; useApp.getState().say(`Brush "${name.trim()}" saved (User Created)`); setName(""); }}>Save brush</button></div>
  </div>;
}

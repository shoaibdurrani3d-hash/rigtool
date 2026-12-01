// Map painter (round 9e): a movable window to paint an object's NORMAL map (which way each part faces) or LIGHT map (where lights put a
// rim / highlight) by hand, over the object's art. Brush, pen (fill a shape), gradient (a bend / a ramp across the object), dome (a round
// bump: leaf clumps, stones) or light spot, eraser. The painted layer covers the object's whole box; it is mixed into the object's
// maps (objmapGen.renderMaps) and every stroke relights the object in the viewport.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { paintShape, texImage } from "../core/geom";
import { setExtra } from "../core/masks";
import { uid } from "../core/doc";
import { paintOf, type MapPaint } from "../core/objmaps";
import { mapArt } from "../render/objmapGen";
import { useApp } from "./store";
import { withTexture } from "./textures";

export type PaintMode = "normal" | "light";
export const usePainter = create<{ open: { id: Id; mode: PaintMode } | null }>(() => ({ open: null }));
export const openPainter = (id: Id, mode: PaintMode) => usePainter.setState({ open: { id, mode } });
const S = () => useApp.getState();
const P = 512;      // layer size (longest side, px)
type Tool = "brush" | "pen" | "gradient" | "dome" | "erase";

// a normal (x right, y down, z toward the viewer) -> map colour (green = up)
const enc = (nx: number, ny: number): [number, number, number] => { const l = Math.hypot(nx, ny); if (l > 0.98) { nx *= 0.98 / l; ny *= 0.98 / l; } const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)); return [Math.round((nx * 0.5 + 0.5) * 255), Math.round((-ny * 0.5 + 0.5) * 255), Math.round((nz * 0.5 + 0.5) * 255)]; };

export function MapPainter() {
  const open = usePainter((s) => s.open);
  if (!open) return null;
  return <PainterWin key={open.id + open.mode} id={open.id} mode={open.mode} />;
}

function PainterWin({ id, mode }: { id: Id; mode: PaintMode }) {
  const scene = useApp((s) => s.doc.scene), node = scene.nodes[id];
  const [pos, setPos] = useState(() => ({ x: Math.max(16, (typeof window !== "undefined" ? window.innerWidth : 1600) - 880), y: 90 }));      // to the right: the object stays visible while you paint
  const [tool, setTool] = useState<Tool>("brush");
  const [size, setSize] = useState(28), [soft, setSoft] = useState(0.6), [op, setOp] = useState(0.8);
  const [nrm, setNrm] = useState<[number, number]>([-0.6, -0.6]);      // normal mode: the direction painted
  const [ch, setCh] = useState<"rim" | "high" | "none">("high");      // light mode: rim (red) / highlight (green) / none (black: removes)
  const [view, setView] = useState<"both" | "layer" | "art">("both");
  const [pts, setPts] = useState<[number, number][]>([]);
  const disp = useRef<HTMLCanvasElement>(null), pick = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement | null>(null), lastId = useRef<string | undefined>(undefined), drag = useRef<{ x: number; y: number; ox?: number; oy?: number } | null>(null);
  const [tick, setTick] = useState(0);
  // the object's art (rest pose) and its box: what the layer covers
  const art = useMemo(() => (node ? mapArt(scene, node) : null), [node, scene]);
  const box = art?.box, k = box ? P / Math.max(1e-6, box.x1 - box.x0, box.y1 - box.y0) : 1;
  const CW = box ? Math.max(8, Math.ceil((box.x1 - box.x0) * k)) : 8, CH = box ? Math.max(8, Math.ceil((box.y1 - box.y0) * k)) : 8;
  const artCv = useMemo(() => {
    const c = document.createElement("canvas"); c.width = CW; c.height = CH; const x = c.getContext("2d")!;
    if (art && box) for (const q of art.list) { x.setTransform(k, 0, 0, k, -box.x0 * k, -box.y0 * k); x.transform(q.rel[0], q.rel[1], q.rel[2], q.rel[3], q.rel[4], q.rel[5]); paintShape(x, q.nd.geom, q.nd.fill, q.nd.stroke, 0); }
    return c;
  }, [art, box, k, CW, CH]);
  const cur: MapPaint = paintOf(node) ?? {}, curId = mode === "normal" ? cur.n : cur.m;
  // the painted layer: (re)loaded from the scene when it changed from outside (undo, another window)
  useEffect(() => {
    if (layer.current && lastId.current === curId) return;
    const c = document.createElement("canvas"); c.width = CW; c.height = CH; layer.current = c; lastId.current = curId;
    const img = curId ? texImage(curId) : undefined, t = curId ? scene.textures?.[curId] : undefined;
    if (img) { c.getContext("2d")!.drawImage(img, 0, 0, CW, CH); setTick((v) => v + 1); }
    else if (t && t.kind === "image") { const im = new Image(); im.onload = () => { c.getContext("2d")!.drawImage(im, 0, 0, CW, CH); setTick((v) => v + 1); }; im.src = t.data; }
    else setTick((v) => v + 1);
  }, [curId, CW, CH, scene.textures]);
  // the view: art + the painted layer
  const dw = 460, ds = dw / Math.max(CW, CH), DW = Math.round(CW * ds), DH = Math.round(CH * ds);
  useEffect(() => {
    const c = disp.current; if (!c || !layer.current) return; const x = c.getContext("2d")!;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = "#1c1c22"; x.fillRect(0, 0, c.width, c.height);
    if (view !== "layer") x.drawImage(artCv, 0, 0, DW, DH);
    if (view !== "art") { x.globalAlpha = view === "both" ? 0.75 : 1; x.drawImage(layer.current, 0, 0, DW, DH); x.globalAlpha = 1; }
    if (pts.length) { x.strokeStyle = "#ffd85a"; x.lineWidth = 1.5; x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px * ds, py * ds) : x.moveTo(px * ds, py * ds))); x.stroke(); for (const [px, py] of pts) x.fillRect(px * ds - 2, py * ds - 2, 4, 4); x.fillStyle = "#1c1c22"; }
  }, [tick, view, pts, artCv, DW, DH, ds]);
  // the direction picker (normal mode)
  useEffect(() => {
    const c = pick.current; if (!c || mode !== "normal") return; const x = c.getContext("2d")!, R = 44, im = x.createImageData(96, 96);
    for (let yy = 0; yy < 96; yy++) for (let xx = 0; xx < 96; xx++) { const dx = (xx - 48) / R, dy = (yy - 48) / R, o = (yy * 96 + xx) * 4; if (dx * dx + dy * dy > 1) continue; const [r, g, b] = enc(dx, dy); im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = 255; }
    x.putImageData(im, 0, 0); x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(48 + nrm[0] * R, 48 + nrm[1] * R, 5, 0, 7); x.stroke();
  }, [nrm, mode]);
  if (!node || !box) return null;
  const colour = (): [number, number, number] => (mode === "normal" ? enc(nrm[0], nrm[1]) : ch === "rim" ? [255, 0, 0] : ch === "high" ? [0, 255, 0] : [0, 0, 0]);
  const rgba = (a: number) => { const [r, g, b] = colour(); return `rgba(${r},${g},${b},${a})`; };
  const lx = () => layer.current!.getContext("2d")!;
  const clipToArt = (draw: (x: CanvasRenderingContext2D) => void) => {      // fills (gradient, pen) only inside the object
    const t = document.createElement("canvas"); t.width = CW; t.height = CH; const x = t.getContext("2d")!; draw(x);
    x.globalCompositeOperation = "destination-in"; x.drawImage(artCv, 0, 0); lx().drawImage(t, 0, 0);
  };
  const dab = (px: number, py: number) => {
    const x = lx(), r = size; x.save();
    if (tool === "erase") x.globalCompositeOperation = "destination-out";
    const g = x.createRadialGradient(px, py, r * (1 - soft) * 0.98, px, py, r);
    const c0 = tool === "erase" ? `rgba(0,0,0,${op})` : rgba(op), c1 = tool === "erase" ? "rgba(0,0,0,0)" : rgba(0);
    g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.restore();
  };
  const dome = (px: number, py: number) => {      // a round bump: every pixel faces out from the centre (normal) / a soft spot (light)
    if (mode === "light") { const x = lx(), g = x.createRadialGradient(px, py, 0, px, py, size); g.addColorStop(0, rgba(op)); g.addColorStop(1, rgba(0)); x.fillStyle = g; x.beginPath(); x.arc(px, py, size, 0, 7); x.fill(); return; }
    const r = Math.max(2, Math.round(size)), d = r * 2, t = document.createElement("canvas"); t.width = d; t.height = d; const tx = t.getContext("2d")!, im = tx.createImageData(d, d);
    for (let yy = 0; yy < d; yy++) for (let xx = 0; xx < d; xx++) { const dx = (xx + 0.5 - r) / r, dy = (yy + 0.5 - r) / r, q = dx * dx + dy * dy, o = (yy * d + xx) * 4; if (q > 1) continue; const [cr, cg, cb] = enc(dx * 0.85, dy * 0.85); im.data[o] = cr; im.data[o + 1] = cg; im.data[o + 2] = cb; im.data[o + 3] = Math.round(255 * op * Math.min(1, (1 - Math.sqrt(q)) / Math.max(0.05, soft * 0.5))); }
    tx.putImageData(im, 0, 0); lx().drawImage(t, px - r, py - r);
  };
  const gradient = (ax: number, ay: number, bx: number, by: number) => {
    const L = Math.hypot(bx - ax, by - ay); if (L < 3) return;
    if (mode === "light") { clipToArt((x) => { const g = x.createLinearGradient(ax, ay, bx, by); g.addColorStop(0, rgba(op)); g.addColorStop(1, rgba(0)); x.fillStyle = g; x.fillRect(0, 0, CW, CH); }); return; }
    // normal: a bend across the object along the drag (one side faces back along it, the middle faces the viewer, the far side forward)
    const ux = (bx - ax) / L, uy = (by - ay) / L, mx = (ax + bx) / 2, my = (ay + by) / 2;
    clipToArt((x) => { const im = x.createImageData(CW, CH); for (let yy = 0; yy < CH; yy++) for (let xx = 0; xx < CW; xx++) { const t = Math.max(-1, Math.min(1, ((xx - mx) * ux + (yy - my) * uy) / (L / 2))), o = (yy * CW + xx) * 4, [r, g, b] = enc(ux * t * 0.85, uy * t * 0.85); im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = Math.round(255 * op); } x.putImageData(im, 0, 0); });
  };
  const fillPen = () => {
    if (pts.length < 3) { setPts([]); return; }
    clipToArt((x) => { x.filter = soft > 0.05 ? `blur(${Math.round(soft * size * 0.3)}px)` : "none"; x.fillStyle = rgba(op); x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.fill(); });
    setPts([]); commit("Pen fill");
  };
  // save the layer into the scene (one undo step per stroke); the object relights
  const commit = (label: string) => {
    const c = layer.current!, sc = S().doc.scene, n0 = sc.nodes[id]; if (!n0) return;
    const t = { id: uid("tx"), name: (mode === "normal" ? "Normal paint " : "Light paint ") + n0.name, kind: "image" as const, data: c.toDataURL("image/png"), w: CW, h: CH };
    const old = paintOf(n0) ?? {}, oldId = mode === "normal" ? old.n : old.m;
    let s2: Scene = withTexture(sc, t);
    if (oldId && s2.textures?.[oldId]) { const tx = { ...s2.textures }; delete tx[oldId]; s2 = { ...s2, textures: tx }; }
    lastId.current = t.id;
    S().setScene(setExtra(s2, [id], { mapPaint: { ...old, [mode === "normal" ? "n" : "m"]: t.id } }), (mode === "normal" ? "Paint normal map: " : "Paint light map: ") + label);
    setTick((v) => v + 1);
  };
  const at = (e: React.PointerEvent): [number, number] => { const r = disp.current!.getBoundingClientRect(); return [(e.clientX - r.left) / ds, (e.clientY - r.top) / ds]; };
  const down = (e: React.PointerEvent) => {
    const [px, py] = at(e); (e.target as Element).setPointerCapture(e.pointerId);
    if (tool === "pen") { setPts((q) => [...q, [px, py]]); return; }
    drag.current = { x: px, y: py, ox: px, oy: py };
    if (tool === "brush" || tool === "erase") { dab(px, py); setTick((v) => v + 1); }
    if (tool === "dome") { dome(px, py); setTick((v) => v + 1); }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || (tool !== "brush" && tool !== "erase")) return;
    const [px, py] = at(e), L = Math.hypot(px - d.x, py - d.y), step = Math.max(1, size * 0.25);
    for (let s = step; s <= L; s += step) dab(d.x + ((px - d.x) * s) / L, d.y + ((py - d.y) * s) / L);
    if (L >= step) { d.x = px; d.y = py; setTick((v) => v + 1); }
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (tool === "gradient") { const [px, py] = at(e); gradient(d.ox!, d.oy!, px, py); }
    commit(tool);
  };
  const clear = () => { const c = layer.current!; c.getContext("2d")!.clearRect(0, 0, CW, CH); commit("clear"); };
  const head = (e: React.PointerEvent) => { const sx = e.clientX - pos.x, sy = e.clientY - pos.y; const mv = (ev: PointerEvent) => setPos({ x: ev.clientX - sx, y: Math.max(0, ev.clientY - sy) }); const end = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", end); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", end); };
  const tools: [Tool, string, string][] = [["brush", "🖌 Brush", "Paint"], ["pen", "✒ Pen", "Click points, then Fill: a shape filled with the paint (only inside the object)"], ["gradient", "▭ Gradient", mode === "normal" ? "Drag across: a bend (a cylinder along the drag)" : "Drag: a highlight fading along the drag"], ["dome", mode === "normal" ? "◉ Dome" : "✦ Light spot", mode === "normal" ? "Click: a round bump (leaf clumps, stones, cheeks)" : "Click: a soft highlight spot"], ["erase", "⌫ Eraser", "Remove paint (back to the auto map)"]];
  return <div className="map-painter" data-mode={mode} style={{ position: "fixed", left: pos.x, top: pos.y, zIndex: 50, background: "#24252c", border: "1px solid #444a5a", borderRadius: 8, boxShadow: "0 8px 30px #0008", width: 500, padding: 8 }}>
    <div className="row" style={{ cursor: "move", justifyContent: "space-between" }} onPointerDown={head}>
      <b>{mode === "normal" ? "🌗 Draw normal map" : "✦ Draw light map"} · {node.name}</b>
      <button className="mini mp-close" onClick={() => usePainter.setState({ open: null })}>✕</button>
    </div>
    <div className="seg mp-tools">{tools.map(([t, l, ti]) => <button key={t} data-v={t} title={ti} className={tool === t ? "on" : ""} onClick={() => { setTool(t); setPts([]); }}>{l}</button>)}</div>
    <canvas ref={disp} className="mp-canvas" width={DW} height={DH} style={{ display: "block", margin: "6px auto", cursor: "crosshair", touchAction: "none" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={() => tool === "pen" && fillPen()} />
    {tool === "pen" ? <div className="row"><button className="mini mp-fill" disabled={pts.length < 3} onClick={fillPen}>Fill shape ({pts.length} points)</button><button className="mini" onClick={() => setPts([])}>Cancel</button></div> : null}
    <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
      {mode === "normal" ? <div>
        <canvas ref={pick} className="mp-pick" width={96} height={96} title="Which way the paint faces: click a point on the ball" style={{ cursor: "pointer" }} onClick={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(), dx = (e.clientX - r.left - 48) / 44, dy = (e.clientY - r.top - 48) / 44, l = Math.hypot(dx, dy); setNrm(l > 1 ? [dx / l, dy / l] : [dx, dy]); }} />
        <div className="row mp-dirs">{([["↖", -0.6, -0.6], ["↑", 0, -0.85], ["←", -0.85, 0], ["●", 0, 0], ["→", 0.85, 0], ["↓", 0, 0.85]] as const).map(([l, x, y]) => <button key={l} className="mini" title={l === "●" ? "Facing the viewer (flat)" : "Facing " + l} onClick={() => setNrm([x, y])}>{l}</button>)}</div>
      </div> : <div className="seg mp-ch" style={{ flexDirection: "column" }}>{([["high", "Highlight (green)"], ["rim", "Rim (red)"], ["none", "No light (black)"]] as const).map(([v, l]) => <button key={v} data-v={v} className={ch === v ? "on" : ""} onClick={() => setCh(v)}>{l}</button>)}</div>}
      <div style={{ flex: 1 }}>
        <label className="prop slider"><span>Size</span><input type="range" className="mp-size" min={2} max={160} value={size} onChange={(e) => setSize(+e.target.value)} /><code>{size}</code></label>
        <label className="prop slider"><span>Softness</span><input type="range" min={0} max={1} step={0.01} value={soft} onChange={(e) => setSoft(+e.target.value)} /><code>{soft.toFixed(2)}</code></label>
        <label className="prop slider"><span>Opacity</span><input type="range" className="mp-op" min={0.05} max={1} step={0.01} value={op} onChange={(e) => setOp(+e.target.value)} /><code>{op.toFixed(2)}</code></label>
        <div className="row"><span className="dim">Show</span><div className="seg mp-view">{(["both", "layer", "art"] as const).map((v) => <button key={v} data-v={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{v === "both" ? "Art + paint" : v === "layer" ? "Paint" : "Art"}</button>)}</div></div>
        <div className="row"><button className="mini mp-clear" onClick={clear}>Clear painting</button><span className="dim">{mode === "normal" ? "Mixed over the auto map" : "Red = rim, green = highlight; lights only show it on the side facing them"}</span></div>
      </div>
    </div>
  </div>;
}

// (used by tests) the centre of the painter canvas in client px
export const painterPoint = (u: number, v: number) => { const c = document.querySelector(".mp-canvas") as HTMLCanvasElement | null; if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + u * r.width, r.top + v * r.height]; };

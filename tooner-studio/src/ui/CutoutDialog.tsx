// Phase 14C: cut a part out of a picture layer (a tree, a hut) into its own layer; the hole behind it is filled.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { buildCut, magicSelect, maskArea, maskFromAlpha, splitPicture, type FillMode } from "../engine/cutout";
import { AiModelBar, useAiModels } from "./AiModels";
import { aiFiller } from "../engine/aiModels";
import { alphaBounds, cropTo, pieceToProp } from "../engine/pieces";
import type { ImageLayer } from "../engine/types";

type Tool = "magic" | "lasso" | "pen" | "brush" | "erase";
const MAXW = 1000, MAXH = 560;

function toUrl(p: { data: Uint8ClampedArray; width: number; height: number }) {
  const c = document.createElement("canvas"); c.width = p.width; c.height = p.height;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return c.toDataURL("image/png");
}

export default function CutoutDialog({ layerId, onClose }: { layerId: string; onClose: () => void }) {
  const layer = useStore((s) => s.project.layers.find((l) => l.id === layerId)) as ImageLayer | undefined;
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [tool, setToolRaw] = useState<Tool>("magic");
  const [magicMode, setMagicMode] = useState<"border" | "colour">("border"), [whiteMin, setWhiteMin] = useState(215), [closeGap, setCloseGap] = useState(2), [withBorder, setWithBorder] = useState(false), [tol, setTol] = useState(40);
  const [brush, setBrush] = useState(40), [grow, setGrow] = useState(3), [feather, setFeather] = useState(1), [shrink, setShrink] = useState(1), [clean, setClean] = useState(true), [crisp, setCrisp] = useState(70), [smoothPass, setSmoothPass] = useState(1), [sharpen, setSharpen] = useState(0);
  const [asObject, setAsObject] = useState(true), [depthZ, setDepthZ] = useState(0), [preview, setPreview] = useState("");
  const models = useAiModels(), [err, setErr] = useState(""), [progress, setProgress] = useState(""), [fill, setFill] = useState<FillMode | "ai">("sideways"), [name, setName] = useState(""), [busy, setBusy] = useState(false), [empty, setEmpty] = useState(true);
  const base = useRef<HTMLCanvasElement>(null), sel = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null), area = useRef<HTMLCanvasElement>(null);
  // what the tools draw into: the selection itself, or a "search area" that only limits where Click-to-select may look
  const [target, setTarget] = useState<"selection" | "area">("selection"), [areaEmpty, setAreaEmpty] = useState(true), [limitOn, setLimitOn] = useState(true);
  const pen = useRef<{ pts: { x: number; y: number }[]; hover: { x: number; y: number } | null }>({ pts: [], hover: null }), [penCount, setPenCount] = useState(0);
  const toolRef = useRef<Tool>("magic"), penApi = useRef<{ close: () => void; undo: () => void; cancel: () => void } | null>(null);
  const drag = useRef<{ pts: { x: number; y: number }[] } | null>(null);
  // zoom (1 = the whole picture fits) and pan (px inside the viewport); wheel = zoom at the cursor, Space / middle / right button + drag = move
  const [zoom, setZoom] = useState(1), [pan, setPan] = useState({ x: 0, y: 0 }), [spaceDown, setSpaceDown] = useState(false);
  const vp = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), view = useRef({ zoom: 1, pan: { x: 0, y: 0 } }), grab = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  view.current = { zoom, pan };
  const zoomAt = (factor: number, cx: number, cy: number) => {          // cx, cy: a point of the viewport that stays where it is
    const v = view.current, nz = Math.max(1, Math.min(16, v.zoom * factor)), f = nz / v.zoom;
    setZoom(nz); setPan(nz === 1 ? { x: 0, y: 0 } : { x: cx - (cx - v.pan.x) * f, y: cy - (cy - v.pan.y) * f });
  };
  useEffect(() => {
    const el = vp.current; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // while this dialog is open it owns the keyboard: keys must NOT reach the app behind it (Backspace / Delete would delete the layer,
    // G / R / C would change the tool). So these listeners run first (capture) and stop the key unless it is going into a text field.
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    const kd = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (e.code === "Space") { e.preventDefault(); setSpaceDown(true); }
      else if (toolRef.current === "pen" && e.key === "Enter") { e.preventDefault(); penApi.current?.close(); }          // the Pen: Enter closes the shape,
      else if (toolRef.current === "pen" && e.key === "Backspace") { e.preventDefault(); penApi.current?.undo(); }       // Backspace takes the last point back,
      else if (toolRef.current === "pen" && e.key === "Escape") { e.preventDefault(); penApi.current?.cancel(); }        // Esc starts over
      e.stopPropagation();
    };
    const ku = (e: KeyboardEvent) => { if (typing(e)) return; if (e.code === "Space") setSpaceDown(false); e.stopPropagation(); };
    window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true);
    return () => { window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true); };
  }, []);

  useEffect(() => { if (!layer) return; const im = new Image(); im.onload = () => setImg(im); im.src = layer.src; }, [layer?.src]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dim = useMemo(() => img ? { w: img.naturalWidth, h: img.naturalHeight, k: Math.min(MAXW / img.naturalWidth, MAXH / img.naturalHeight, 1) } : null, [img]);
  useEffect(() => { if (img && base.current) base.current.getContext("2d")!.drawImage(img, 0, 0); }, [img]);

  if (!layer || !dim) return <div className="modal-bg"><div className="modal cutout"><h3>Cut out a part</h3><div className="hint">Loading the picture…</div></div></div>;
  // keep the picture over the viewport: at least part of it always shows
  const clampPan = (x: number, y: number, z: number) => { const w = dim.w * dim.k, h = dim.h * dim.k; return { x: Math.min(w * 0.15, Math.max(w * (1 - z) - w * 0.15, x)), y: Math.min(h * 0.15, Math.max(h * (1 - z) - h * 0.15, y)) }; };
  const at = (e: React.PointerEvent) => { const r = inner.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * dim.w, y: ((e.clientY - r.top) / r.height) * dim.h }; };
  toolRef.current = tool;
  const sctx = () => sel.current!.getContext("2d")!, actx = () => area.current!.getContext("2d")!;
  const setTool = (t: Tool) => { if (t !== "pen") { pen.current = { pts: [], hover: null }; setPenCount(0); } setToolRaw(t); setTimeout(() => drawLive(), 0); };
  // drawing goes into the selection (red) or the search area (blue), as chosen
  const paint = (fn: (c: CanvasRenderingContext2D) => void, remove = false) => { const c = target === "area" ? actx() : sctx(); c.save(); c.globalCompositeOperation = tool === "erase" || remove ? "destination-out" : "source-over"; c.fillStyle = c.strokeStyle = target === "area" ? "#3b82f6" : "#ff3b30"; fn(c); c.restore(); if (target === "area") setAreaEmpty(false); else setEmpty(false); };
  const stamp = (a: { x: number; y: number }, b: { x: number; y: number }) => paint((c) => { c.lineCap = c.lineJoin = "round"; c.lineWidth = brush; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); });
  const drawLive = () => {
    const c = live.current!.getContext("2d")!; c.clearRect(0, 0, dim.w, dim.h);
    const P = pen.current, px = 1 / (dim.k * view.current.zoom);
    if (toolRef.current === "pen" && P.pts.length) {              // the shape being drawn with the Pen: points, lines, and a line to the cursor
      c.lineWidth = 2 * px; c.strokeStyle = "#fff"; c.setLineDash([]); c.beginPath(); P.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); if (P.hover) c.lineTo(P.hover.x, P.hover.y); c.stroke();
      P.pts.forEach((p, i) => { c.fillStyle = i === 0 ? "#ffd36a" : "#fff"; c.beginPath(); c.arc(p.x, p.y, (i === 0 ? 6 : 3.5) * px, 0, Math.PI * 2); c.fill(); });
      return;
    }
    const d = drag.current; if (!d || tool !== "lasso" || d.pts.length < 2) return; c.lineWidth = 2 / (dim.k * view.current.zoom); c.strokeStyle = "#fff"; c.setLineDash([8 / (dim.k * view.current.zoom), 6 / (dim.k * view.current.zoom)]); c.beginPath(); d.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.stroke(); };
  // magic select: click an object, the selection spreads until the white border around it (Alt+click takes the object back out)
  const magicClick = (p: { x: number; y: number }, remove: boolean) => {
    const src = base.current!.getContext("2d")!.getImageData(0, 0, dim.w, dim.h);
    // a search area, if one is drawn: the selection can never leave it
    const limit = limitOn && !areaEmpty ? maskFromAlpha(actx().getImageData(0, 0, dim.w, dim.h)) : undefined;
    if (limit && !limit[Math.round(p.y) * dim.w + Math.round(p.x)]) { setErr("That point is outside the search area (blue). Click inside it, or switch the search area off."); return; }
    const r = magicSelect(src, p.x, p.y, { mode: magicMode, whiteMin, close: closeGap, includeBorder: withBorder, tolerance: tol, limit });
    if (!r.area) { setErr("Nothing there to select: click inside an object, not on the empty edge of the picture."); return; }
    if (r.leaked) { setErr(magicMode === "border" ? "That selection ran out into the whole picture: the white border has a gap. Raise \"Close gaps\", lower \"Border is whiter than\", or finish the object with the Lasso." : "That selection is too big: lower the colour tolerance."); return; }
    setErr("");
    const c = sctx(), t = document.createElement("canvas"); t.width = dim.w; t.height = dim.h;
    const g = t.getContext("2d")!, im = g.createImageData(dim.w, dim.h);
    for (let i = 0; i < r.mask.length; i++) if (r.mask[i]) { im.data[i * 4] = 255; im.data[i * 4 + 1] = 59; im.data[i * 4 + 2] = 48; im.data[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0);
    c.save(); c.globalCompositeOperation = remove ? "destination-out" : "source-over"; c.drawImage(t, 0, 0); c.restore(); setEmpty(false);
  };
  const down = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || spaceDown) { grab.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; return; }      // move the picture
    const p = at(e);
    if (tool === "magic") { magicClick(p, e.altKey); return; }
    if (tool === "pen") {                                           // click points; click the first point again (or Enter) to close the shape
      const P = pen.current;
      if (P.pts.length >= 3 && Math.hypot(p.x - P.pts[0].x, p.y - P.pts[0].y) < 10 / (dim.k * view.current.zoom)) { closePen(e.altKey); return; }
      P.pts.push(p); setPenCount(P.pts.length); drawLive(); return;
    }
    drag.current = { pts: [p] }; if (tool !== "lasso") stamp(p, p); };
  const move = (e: React.PointerEvent) => {
    if (grab.current) { const g = grab.current; setPan(clampPan(g.px + e.clientX - g.x, g.py + e.clientY - g.y, zoom)); return; }
    if (tool === "pen" && pen.current.pts.length) { pen.current.hover = at(e); drawLive(); return; }
    const d = drag.current; if (!d) return; const p = at(e), last = d.pts[d.pts.length - 1]; if (tool === "lasso") { if (Math.hypot(p.x - last.x, p.y - last.y) > 2 / (dim.k * view.current.zoom)) { d.pts.push(p); drawLive(); } } else { stamp(last, p); d.pts.push(p); } };
  const up = () => {
    if (grab.current) { grab.current = null; return; }
    const d = drag.current; drag.current = null;
    if (d && tool === "lasso" && d.pts.length > 2) paint((c) => { c.beginPath(); d.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill(); });
    drawLive();
  };
  const closePen = (remove = false) => {
    const P = pen.current;
    if (P.pts.length >= 3) paint((c) => { c.beginPath(); P.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill(); }, remove);
    pen.current = { pts: [], hover: null }; setPenCount(0); drawLive();
  };
  penApi.current = { close: () => closePen(), undo: () => { pen.current.pts.pop(); setPenCount(pen.current.pts.length); drawLive(); }, cancel: () => { pen.current = { pts: [], hover: null }; setPenCount(0); drawLive(); } };
  const clear = () => { sctx().clearRect(0, 0, dim.w, dim.h); setEmpty(true); };
  const clearArea = () => { actx().clearRect(0, 0, dim.w, dim.h); setAreaEmpty(true); };
  // the piece on a dark background, so a pale rim shows up before it is applied
  const showPiece = () => {
    const src = base.current!.getContext("2d")!.getImageData(0, 0, dim.w, dim.h), mask = maskFromAlpha(sctx().getImageData(0, 0, dim.w, dim.h));
    if (!maskArea(mask)) { setPreview(""); return; }
    const b = alphaBounds(buildCut(src, mask, { grow, feather, shrink, clean, crisp: crisp / 100, smooth: smoothPass, sharpen: sharpen / 100 }).cut);
    if (!b) { setPreview(""); setErr("Nothing is left of that selection after the edge shrink: lower it or select more."); return; }
    setErr("");
    const cut = cropTo(buildCut(src, mask, { grow, feather, shrink, clean, crisp: crisp / 100, smooth: smoothPass, sharpen: sharpen / 100 }).cut, b), c = document.createElement("canvas"), z = Math.min(3, 360 / Math.max(cut.width, cut.height));
    c.width = Math.round(cut.width * z); c.height = Math.round(cut.height * z);
    const g = c.getContext("2d")!; g.fillStyle = "#1c1c1c"; g.fillRect(0, 0, c.width, c.height);
    const t = document.createElement("canvas"); t.width = cut.width; t.height = cut.height; t.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(cut.data), cut.width, cut.height), 0, 0);
    g.imageSmoothingEnabled = z < 1; g.drawImage(t, 0, 0, c.width, c.height); setPreview(c.toDataURL("image/png"));
  };
  const apply = async () => {
    setBusy(true); setErr("");
    await new Promise((r) => setTimeout(r, 30));      // let the "Working…" paint first
    try {
      const src = base.current!.getContext("2d")!.getImageData(0, 0, dim.w, dim.h);
      const mask = maskFromAlpha(sctx().getImageData(0, 0, dim.w, dim.h));
      if (!maskArea(mask)) { setBusy(false); setEmpty(true); return; }
      const r = splitPicture(src, mask, { grow, feather, shrink, clean, crisp: crisp / 100, smooth: smoothPass, sharpen: sharpen / 100, fill: fill === "ai" ? "sideways" : fill });
      let background = r.background;
      if (fill === "ai") { const io = await models.runner!.info("inpaint"); background = await aiFiller(models.runner!.run, io, (d, t) => setProgress("AI fill: hole " + d + " of " + t + "…"))(src, r.hole); }
      const bgUrl = toUrl(background), bounds = alphaBounds(r.cut);
      if (!bounds) { setErr("Nothing is left of that selection after the edge clean-up: select a little more, or lower the edge shrink."); setBusy(false); return; }
      const cutUrl = asObject ? toUrl(cropTo(r.cut, bounds)) : toUrl(r.cut);
      useStore.getState().commit((p) => {
        const i = p.layers.findIndex((l) => l.id === layerId), L = p.layers[i] as ImageLayer;
        let nm = name.trim() || L.name + " cut-out", k = 1; const base0 = nm; while (p.layers.some((q) => q.name === nm)) nm = base0 + " " + ++k;
        if (asObject) {
          // a scene object: its own position / turn / scale tracks, in the Map, cropped so its pivot is the object itself
          p.layers.splice(i + 1, 0, pieceToProp(p, r.cut, bounds, L, { name: nm, z: depthZ, src: cutUrl, t: useStore.getState().time }));
        } else {
          const cut: ImageLayer = { ...JSON.parse(JSON.stringify({ ...L, ambient: undefined })), id: "img_" + Math.random().toString(36).slice(2, 9), name: nm, src: cutUrl };
          if (L.fit === "cover") cut.depth = Math.min(2, (L.depth || 0) + 0.15);     // a cut-out in front of its background moves a bit more with the camera
          else cut.z = L.z - 10;                                                       // placed in the scene: a little nearer the camera
          p.layers.splice(i + 1, 0, cut);      // right after the background, so it is drawn over it
        }
        L.src = bgUrl;
      }, "Cut out a part");
      setBusy(false); onClose();
    } catch (e) { setErr(String((e as Error).message || e)); setBusy(false); }
  };
  const css = { width: dim.w * dim.k, height: dim.h * dim.k };
  return (
    <div className="modal-bg"><div className="modal cutout">
      <h3>Cut out a part of “{layer.name}”</h3>
      <div className="hint">Pick what you want on its own layer. Click to select: click an object and it selects up to the white border around it (Alt+click takes it back out). To keep it from spilling over, first draw a rough Search area (blue) with the Brush or Pen around the object, then click inside it. Lasso: drag a loop. Pen: click points around a shape. Brush: paint it. Eraser: take parts back out. You can add several areas before applying. The cut-out becomes a new layer; the hole it leaves is filled from the surroundings.</div>
      <div className="tools">
        {(["magic", "lasso", "pen", "brush", "erase"] as Tool[]).map((t) => <button key={t} className={tool === t ? "on" : ""} onClick={() => setTool(t)} title={t === "magic" ? "Click an object: it selects up to the white border around it (Alt+click removes)" : t === "pen" ? "Click points around a shape; click the first (yellow) point or press Enter to close it. Backspace = last point back, Esc = start over, Alt = take it out" : undefined}>{t === "magic" ? "✨ Click to select" : t === "lasso" ? "Lasso" : t === "pen" ? "Pen" : t === "brush" ? "Brush" : "Eraser"}</button>)}
        {tool === "pen" && penCount > 0 && <button onClick={() => closePen()} title="Close the shape (Enter)">Close shape ({penCount} pts)</button>}
        {tool === "magic" && <>
          <label>Stop at <select value={magicMode} onChange={(e) => setMagicMode(e.target.value as "border" | "colour")}><option value="border">a white border</option><option value="colour">where the colour changes</option></select></label>
          {magicMode === "border" ? <>
            <label title="How white a pixel must be to count as the border. Lower it if the border is greyish or the selection leaks out">Border is whiter than <input type="range" min={150} max={250} value={whiteMin} onChange={(e) => setWhiteMin(Number(e.target.value))} /> {whiteMin}</label>
            <label title="Bridge breaks in the border up to this many pixels wide">Close gaps <input type="range" min={0} max={8} value={closeGap} onChange={(e) => setCloseGap(Number(e.target.value))} /> {closeGap}px</label>
            <label title="Also select the white border itself. Off: the selection stops at it (a clean cut without the white line)">Include the border <input type="checkbox" checked={withBorder} onChange={(e) => setWithBorder(e.target.checked)} /></label>
          </> : <label>Colour tolerance <input type="range" min={5} max={150} value={tol} onChange={(e) => setTol(Number(e.target.value))} /> {tol}</label>}
        </>}
        {(tool === "brush" || tool === "erase") && <label>Size <input type="range" min={4} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} /> {brush}px</label>}
        <button onClick={clear} disabled={empty}>Clear selection</button>
      </div>
      <div className="tools">
        <span className="hint">Draw into:</span>
        <button className={target === "selection" ? "on" : ""} onClick={() => setTarget("selection")} title="What you draw is the selection (red): it is what gets cut out">Selection (red)</button>
        <button className={target === "area" ? "on" : ""} onClick={() => setTarget("area")} title="What you draw only marks WHERE Click-to-select may look (blue). Brush or Pen a rough area around an object, then click inside it: only that object, never more than the area">Search area (blue)</button>
        <label title="Click-to-select stays inside the blue search area, which is also its boundary where the picture has no white border"><input type="checkbox" checked={limitOn && !areaEmpty} disabled={areaEmpty} onChange={(e) => setLimitOn(e.target.checked)} /> Click-to-select only inside the search area</label>
        <button onClick={clearArea} disabled={areaEmpty}>Clear area</button>
      </div>
      <div className="tools">
        <button onClick={() => { const r = vp.current!.getBoundingClientRect(); zoomAt(1.6, r.width / 2, r.height / 2); }} title="Zoom in (or turn the mouse wheel over the picture)">＋ Zoom</button>
        <button onClick={() => { const r = vp.current!.getBoundingClientRect(); zoomAt(1 / 1.6, r.width / 2, r.height / 2); }} title="Zoom out">－</button>
        <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} title="Show the whole picture">Fit</button>
        <button onClick={() => { const r = vp.current!.getBoundingClientRect(); zoomAt(1 / dim.k / view.current.zoom, r.width / 2, r.height / 2); }} title="One picture pixel = one screen pixel">100%</button>
        <span className="hint">{Math.round(zoom * dim.k * 100)}% · wheel = zoom · hold Space (or middle / right mouse) and drag = move the picture</span>
      </div>
      <div ref={vp} className="stagebox" style={{ ...css, cursor: spaceDown || grab.current ? "grab" : "crosshair" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
        <div ref={inner} style={{ ...css, position: "relative", transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "0 0", imageRendering: zoom * dim.k > 3 ? "pixelated" : "auto" }}>
          <canvas ref={base} width={dim.w} height={dim.h} style={css} />
          <canvas ref={area} className="sel area" width={dim.w} height={dim.h} style={css} />
          <canvas ref={sel} className="sel" width={dim.w} height={dim.h} style={css} />
          <canvas ref={live} className="live" width={dim.w} height={dim.h} style={css} />
        </div>
      </div>
      <div className="tools">
        <label>Widen the hole <input type="range" min={0} max={20} value={grow} onChange={(e) => setGrow(Number(e.target.value))} /> {grow}px</label>
        <label>Soft edge <input type="range" min={0} max={10} value={feather} onChange={(e) => setFeather(Number(e.target.value))} /> {feather}px</label>
        <label title="Start the cut this many pixels inside your outline: removes the pale rim the lasso picks up around the object">Edge shrink <input type="range" min={0} max={8} value={shrink} onChange={(e) => setShrink(Number(e.target.value))} /> {shrink}px</label>
        <label title="How sharp the edge is. 0 = a soft fade (blurry), 100 = a hard edge. Around 70 is crisp without jagged stairs">Edge sharpness <input type="range" min={0} max={100} value={crisp} onChange={(e) => setCrisp(Number(e.target.value))} /> {crisp}%</label>
        <label title="Tidy the outline: removes jagged stairs, 1px bumps, stray specks and tiny holes">Smooth outline <input type="range" min={0} max={3} value={smoothPass} onChange={(e) => setSmoothPass(Number(e.target.value))} /> {smoothPass}</label>
        <label title="Brings back fine detail a stretched picture lost (unsharp mask). 0 = off">Sharpen the piece <input type="range" min={0} max={100} value={sharpen} onChange={(e) => setSharpen(Number(e.target.value))} /> {sharpen}%</label>
        <label title="Pull pale edge pixels toward the colour just inside the object">Clean pale fringe <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /></label>
        <button onClick={showPiece} disabled={empty} title="Show the cut piece on a dark background, to check its edges">Preview the piece</button>
        <label title="A scene object has its own position, rotation and scale (keyframes on the timeline), shows in the Map, and can be moved and turned there">Make it <select value={asObject ? "obj" : "layer"} onChange={(e) => setAsObject(e.target.value === "obj")}><option value="obj">A scene object (animatable, in the Map)</option><option value="layer">A screen layer (parallax depth)</option></select></label>
        {asObject && <label title="How far behind the camera's target it stands (0 = at the target, straight in front of the camera). It keeps its size and place in the picture at any distance; a camera move then shows real perspective">Distance <input type="range" min={0} max={3000} step={50} value={depthZ} onChange={(e) => setDepthZ(Number(e.target.value))} /> {depthZ}</label>}
        <label>Fill the hole <select value={fill} onChange={(e) => setFill(e.target.value as FillMode | "ai")} title="How the gap left behind is filled"><option value="sideways">Stretch sideways (skies, horizons, hills)</option><option value="vertical">Stretch up / down (walls, fences, trunks)</option><option value="smooth">Smooth blend (soft, even colours)</option>{models.ai && <option value="ai">AI fill (best detail; needs the model)</option>}</select></label>
        <label>New layer name <input type="text" value={name} placeholder={layer.name + " cut-out"} onChange={(e) => setName(e.target.value)} /></label>
      </div>
      {fill === "ai" && <AiModelBar need={["inpaint"]} models={models} />}
      {err && <div className="hint" style={{ color: "#ff6b5e" }}>{err}</div>}
      {preview && <div className="previews"><img src={preview} alt="the cut piece on a dark background" style={{ maxHeight: 240, borderRadius: 6, border: "1px solid var(--line)" }} /><div className="hint" style={{ alignSelf: "center", maxWidth: 260 }}>The piece on a dark background. A pale or white line around it = raise <b>Edge shrink</b>. Parts of the old picture still inside it = draw the lasso closer.</div></div>}
      <div className="buttons"><button onClick={onClose} disabled={busy}>Cancel</button><button className="primary" onClick={apply} disabled={busy || empty || (fill === "ai" && !models.has("inpaint"))}>{busy ? progress || "Working…" : "Cut out"}</button></div>
    </div></div>
  );
}

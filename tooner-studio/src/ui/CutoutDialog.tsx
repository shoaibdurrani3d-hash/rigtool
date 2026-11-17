// Phase 14C: cut a part out of a picture layer (a tree, a hut) into its own layer; the hole behind it is filled.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { maskArea, maskFromAlpha, splitPicture, type FillMode } from "../engine/cutout";
import { AiModelBar, useAiModels } from "./AiModels";
import { aiFiller } from "../engine/aiModels";
import type { ImageLayer } from "../engine/types";

type Tool = "lasso" | "brush" | "erase";
const MAXW = 1000, MAXH = 560;

function toUrl(p: { data: Uint8ClampedArray; width: number; height: number }) {
  const c = document.createElement("canvas"); c.width = p.width; c.height = p.height;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return c.toDataURL("image/png");
}

export default function CutoutDialog({ layerId, onClose }: { layerId: string; onClose: () => void }) {
  const layer = useStore((s) => s.project.layers.find((l) => l.id === layerId)) as ImageLayer | undefined;
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>("lasso");
  const [brush, setBrush] = useState(40), [grow, setGrow] = useState(3), [feather, setFeather] = useState(1);
  const models = useAiModels(), [err, setErr] = useState(""), [progress, setProgress] = useState(""), [fill, setFill] = useState<FillMode | "ai">("sideways"), [name, setName] = useState(""), [busy, setBusy] = useState(false), [empty, setEmpty] = useState(true);
  const base = useRef<HTMLCanvasElement>(null), sel = useRef<HTMLCanvasElement>(null), live = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ pts: { x: number; y: number }[] } | null>(null);

  useEffect(() => { if (!layer) return; const im = new Image(); im.onload = () => setImg(im); im.src = layer.src; }, [layer?.src]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dim = useMemo(() => img ? { w: img.naturalWidth, h: img.naturalHeight, k: Math.min(MAXW / img.naturalWidth, MAXH / img.naturalHeight, 1) } : null, [img]);
  useEffect(() => { if (img && base.current) base.current.getContext("2d")!.drawImage(img, 0, 0); }, [img]);

  if (!layer || !dim) return <div className="modal-bg"><div className="modal cutout"><h3>Cut out a part</h3><div className="hint">Loading the picture…</div></div></div>;
  const at = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * dim.w, y: ((e.clientY - r.top) / r.height) * dim.h }; };
  const sctx = () => sel.current!.getContext("2d")!;
  const paint = (fn: (c: CanvasRenderingContext2D) => void) => { const c = sctx(); c.save(); c.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over"; c.fillStyle = c.strokeStyle = "#ff3b30"; fn(c); c.restore(); setEmpty(false); };
  const stamp = (a: { x: number; y: number }, b: { x: number; y: number }) => paint((c) => { c.lineCap = c.lineJoin = "round"; c.lineWidth = brush; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); });
  const drawLive = () => { const c = live.current!.getContext("2d")!; c.clearRect(0, 0, dim.w, dim.h); const d = drag.current; if (!d || tool !== "lasso" || d.pts.length < 2) return; c.lineWidth = 2 / dim.k; c.strokeStyle = "#fff"; c.setLineDash([8 / dim.k, 6 / dim.k]); c.beginPath(); d.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.stroke(); };
  const down = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); const p = at(e); drag.current = { pts: [p] }; if (tool !== "lasso") stamp(p, p); };
  const move = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; const p = at(e), last = d.pts[d.pts.length - 1]; if (tool === "lasso") { if (Math.hypot(p.x - last.x, p.y - last.y) > 2 / dim.k) { d.pts.push(p); drawLive(); } } else { stamp(last, p); d.pts.push(p); } };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d && tool === "lasso" && d.pts.length > 2) paint((c) => { c.beginPath(); d.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill(); });
    drawLive();
  };
  const clear = () => { sctx().clearRect(0, 0, dim.w, dim.h); setEmpty(true); };
  const apply = async () => {
    setBusy(true); setErr("");
    await new Promise((r) => setTimeout(r, 30));      // let the "Working…" paint first
    try {
      const src = base.current!.getContext("2d")!.getImageData(0, 0, dim.w, dim.h);
      const mask = maskFromAlpha(sctx().getImageData(0, 0, dim.w, dim.h));
      if (!maskArea(mask)) { setBusy(false); setEmpty(true); return; }
      const r = splitPicture(src, mask, { grow, feather, fill: fill === "ai" ? "sideways" : fill });
      let background = r.background;
      if (fill === "ai") { const io = await models.runner!.info("inpaint"); background = await aiFiller(models.runner!.run, io, (d, t) => setProgress("AI fill: hole " + d + " of " + t + "…"))(src, r.hole); }
      const cutUrl = toUrl(r.cut), bgUrl = toUrl(background);
      useStore.getState().commit((p) => {
        const i = p.layers.findIndex((l) => l.id === layerId), L = p.layers[i] as ImageLayer;
        let nm = name.trim() || L.name + " cut-out", k = 1; const base0 = nm; while (p.layers.some((q) => q.name === nm)) nm = base0 + " " + ++k;
        const cut: ImageLayer = { ...JSON.parse(JSON.stringify({ ...L, ambient: undefined })), id: "img_" + Math.random().toString(36).slice(2, 9), name: nm, src: cutUrl };
        if (L.fit === "cover") cut.depth = Math.min(2, (L.depth || 0) + 0.15);     // a cut-out in front of its background moves a bit more with the camera
        else cut.z = L.z - 10;                                                       // placed in the scene: a little nearer the camera
        L.src = bgUrl;
        p.layers.splice(i + 1, 0, cut);      // right after the background, so it is drawn over it
      }, "Cut out a part");
      setBusy(false); onClose();
    } catch (e) { setErr(String((e as Error).message || e)); setBusy(false); }
  };
  const css = { width: dim.w * dim.k, height: dim.h * dim.k };
  return (
    <div className="modal-bg"><div className="modal cutout">
      <h3>Cut out a part of “{layer.name}”</h3>
      <div className="hint">Draw around a tree, a hut or anything you want on its own layer. Lasso: drag a loop. Brush: paint it. Eraser: take parts back out. You can add several areas before applying. The cut-out becomes a new layer; the hole it leaves is filled from the surroundings.</div>
      <div className="tools">
        {(["lasso", "brush", "erase"] as Tool[]).map((t) => <button key={t} className={tool === t ? "on" : ""} onClick={() => setTool(t)}>{t === "lasso" ? "Lasso" : t === "brush" ? "Brush" : "Eraser"}</button>)}
        {tool !== "lasso" && <label>Size <input type="range" min={4} max={200} value={brush} onChange={(e) => setBrush(Number(e.target.value))} /> {brush}px</label>}
        <button onClick={clear} disabled={empty}>Clear selection</button>
      </div>
      <div className="stagebox" style={css} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={base} width={dim.w} height={dim.h} style={css} />
        <canvas ref={sel} className="sel" width={dim.w} height={dim.h} style={css} />
        <canvas ref={live} className="live" width={dim.w} height={dim.h} style={css} />
      </div>
      <div className="tools">
        <label>Widen the hole <input type="range" min={0} max={20} value={grow} onChange={(e) => setGrow(Number(e.target.value))} /> {grow}px</label>
        <label>Soft edge <input type="range" min={0} max={10} value={feather} onChange={(e) => setFeather(Number(e.target.value))} /> {feather}px</label>
        <label>Fill the hole <select value={fill} onChange={(e) => setFill(e.target.value as FillMode | "ai")} title="How the gap left behind is filled"><option value="sideways">Stretch sideways (skies, horizons, hills)</option><option value="vertical">Stretch up / down (walls, fences, trunks)</option><option value="smooth">Smooth blend (soft, even colours)</option>{models.ai && <option value="ai">AI fill (best detail; needs the model)</option>}</select></label>
        <label>New layer name <input type="text" value={name} placeholder={layer.name + " cut-out"} onChange={(e) => setName(e.target.value)} /></label>
      </div>
      {fill === "ai" && <AiModelBar need={["inpaint"]} models={models} />}
      {err && <div className="hint" style={{ color: "#ff6b5e" }}>{err}</div>}
      <div className="buttons"><button onClick={onClose} disabled={busy}>Cancel</button><button className="primary" onClick={apply} disabled={busy || empty || (fill === "ai" && !models.has("inpaint"))}>{busy ? progress || "Working…" : "Cut out"}</button></div>
    </div></div>
  );
}

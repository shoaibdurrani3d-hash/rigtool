// 14C stage 2: split a whole picture into depth layers (far -> near) automatically, with the offline depth model.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "./store";
import { AiModelBar, useAiModels } from "./AiModels";
import { aiFiller, estimateDepth } from "../engine/aiModels";
import { autoSplit, splitDepthBands } from "../engine/autosplit";
import { resizeChannels, resizePix } from "../engine/imageops";
import { alphaBounds, cropTo, pieceToProp, separateObjects } from "../engine/pieces";
import type { Pix } from "../engine/cutout";
import type { ImageLayer } from "../engine/types";

const PAL = ["#274c9e", "#2e9c8a", "#9bc43a", "#f0b429", "#e8590c", "#c92a2a", "#862e9c", "#ffffff"];
const toUrl = (p: Pix) => { const c = document.createElement("canvas"); c.width = p.width; c.height = p.height; c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0); return c.toDataURL("image/png"); };

export default function AutoSplitDialog({ layerId, onClose }: { layerId: string; onClose: () => void }) {
  const layer = useStore((s) => s.project.layers.find((l) => l.id === layerId)) as ImageLayer | undefined;
  const models = useAiModels();
  const [pix, setPix] = useState<Pix | null>(null), [depth, setDepth] = useState<Float32Array | null>(null);
  const [crisp, setCrisp] = useState(70), [sharpen, setSharpen] = useState(0), [snap, setSnap] = useState(false), [detail, setDetail] = useState(770), [clean, setClean] = useState(true), [shrink, setShrink] = useState(1), [asObject, setAsObject] = useState(true), [range, setRange] = useState(1200), [n, setN] = useState(4), [fill, setFill] = useState<"sideways" | "vertical" | "ai">("sideways"), [grow, setGrow] = useState(3);
  const [busy, setBusy] = useState(""), [err, setErr] = useState(""), [pct, setPct] = useState(0);
  const prevDepth = useRef<HTMLCanvasElement>(null), prevBands = useRef<HTMLCanvasElement>(null);

  useEffect(() => { if (!layer) return; const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d")!; g.drawImage(im, 0, 0); setPix(g.getImageData(0, 0, c.width, c.height)); }; im.src = layer.src; }, [layer?.src]);   // eslint-disable-line react-hooks/exhaustive-deps
  const PW = 480, small = useMemo(() => (pix ? { w: PW, h: Math.max(1, Math.round((PW * pix.height) / pix.width)) } : null), [pix]);
  const smallDepth = useMemo(() => (depth && pix && small ? resizeChannels(depth, pix.width, pix.height, 1, small.w, small.h) : null), [depth, pix, small]);
  const smallPix = useMemo(() => (pix && small ? resizePix(pix, small.w, small.h) : null), [pix, small]);
  const bands = useMemo(() => (smallDepth && small && smallPix ? splitDepthBands(smallDepth, small.w, small.h, n, { src: smallPix, snap, guide: snap }) : null), [smallDepth, small, smallPix, n, snap]);

  useEffect(() => {
    if (!smallDepth || !small || !bands) return;
    for (const [ref, kind] of [[prevDepth, "d"], [prevBands, "b"]] as const) {
      const c = ref.current; if (!c) continue; c.width = small.w; c.height = small.h;
      const g = c.getContext("2d")!, im = g.createImageData(small.w, small.h);
      for (let i = 0; i < smallDepth.length; i++) {
        if (kind === "d") { const v = Math.round(smallDepth[i] * 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; }
        else { const col = PAL[bands.labels[i] % PAL.length]; im.data[i * 4] = parseInt(col.slice(1, 3), 16); im.data[i * 4 + 1] = parseInt(col.slice(3, 5), 16); im.data[i * 4 + 2] = parseInt(col.slice(5, 7), 16); }
        im.data[i * 4 + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    }
  }, [smallDepth, small, bands]);

  if (!layer || !pix) return <div className="modal-bg"><div className="modal cutout"><h3>Auto split</h3><div className="hint">Loading the picture…</div></div></div>;

  const analyse = async () => {
    if (!models.runner) return; setBusy("Reading the picture's depth…"); setErr("");
    try { const io = await models.runner.info("depth"); setDepth(await estimateDepth(pix, models.runner.run, io, detail)); } catch (e) { setErr(String((e as Error).message || e)); }
    setBusy("");
  };
  const apply = async () => {
    if (!depth || !models.runner) return; setErr(""); setPct(0);
    try {
      let aiFill: ((img: Pix, hole: Uint8Array) => Promise<Pix>) | undefined;
      if (fill === "ai") { const io = await models.runner.info("inpaint"); aiFill = aiFiller(models.runner.run, io, (d, t) => setBusy("AI fill: hole " + d + " of " + t + " (a few seconds each)…")); }
      setBusy("Splitting…");
      await new Promise((r) => setTimeout(r, 30));
      const r = await autoSplit(pix, depth, { bands: n, snap, crisp: crisp / 100, sharpen: sharpen / 100, grow, shrink, clean, fill, aiFill, onStep: (d, t, what) => { setPct(d / t); setBusy(what + "…"); } });
      setBusy("Saving layers…"); await new Promise((r2) => setTimeout(r2, 30));
      const urls = r.layers.map((l) => toUrl(l.pix));
      // scene objects: every near band is split into its separate objects (each tree, rock, hut…), cropped, at its own depth
      const objects: { name: string; pix: Pix; z: number }[] = [];
      if (asObject) r.layers.forEach((sl, k) => {
        if (k === 0) return;
        const z = Math.round(range * ((r.layers.length - 1 - k) / Math.max(1, r.layers.length - 1)));
        const parts = separateObjects(sl.pix);
        parts.forEach((pt, j) => objects.push({ name: sl.name + (parts.length > 1 ? " " + (j + 1) : ""), pix: pt.pix, z }));
      });
      useStore.getState().commit((p) => {
        const i = p.layers.findIndex((l) => l.id === layerId), L = p.layers[i] as ImageLayer, base = L.name;
        const extra: (ImageLayer | import("../engine/types").PropLayer)[] = [], taken = (nm: string) => p.layers.some((x) => x.name === nm) || extra.some((x) => x.name === nm);
        const unique = (nm0: string) => { let nm = nm0, q = 1; while (taken(nm)) nm = nm0 + " " + ++q; return nm; };
        const first = r.layers[0];
        L.src = urls[0]; L.name = base + " – " + first.name;
        if (L.fit === "cover") { L.depth = first.depth; L.overscan = L.overscan || 1.15; }
        if (asObject) {
          for (const ob of objects) { const b = alphaBounds(ob.pix); if (!b) continue; extra.push(pieceToProp(p, ob.pix, b, L, { name: unique(base + " – " + ob.name), z: ob.z, src: toUrl(cropTo(ob.pix, b)), t: useStore.getState().time })); }
        } else r.layers.forEach((sl, k) => {
          if (k === 0) return;
          const c: ImageLayer = { ...JSON.parse(JSON.stringify({ ...L, ambient: undefined })), id: "img_" + Math.random().toString(36).slice(2, 9), name: unique(base + " – " + sl.name), src: urls[k] };
          if (L.fit === "cover") { c.depth = sl.depth; c.overscan = L.overscan || 1.15; } else c.z = L.z - 10 * k;
          extra.push(c);
        });
        p.layers.splice(i + 1, 0, ...extra);
      }, "Auto split into depth layers");
      onClose();
    } catch (e) { setErr(String((e as Error).message || e)); setBusy(""); }
  };
  const needInpaint = fill === "ai" && !models.has("inpaint");
  return (
    <div className="modal-bg"><div className="modal cutout">
      <h3>Auto split “{layer.name}” into depth layers</h3>
      <div className="hint">The AI estimates how near or far each part of the picture is, then cuts it into layers, far to near (sky, hills, trees…). Each nearer layer is cut out and the gap behind it is filled. Then set the camera and the layers slide at different speeds.</div>
      <AiModelBar need={fill === "ai" ? ["depth", "inpaint"] : ["depth"]} models={models} />
      <div className="tools"><label title="How closely the AI looks at the picture. Higher = finer edges on thin things (twigs, spears), but slower">Detail <select value={detail} onChange={(e) => setDetail(Number(e.target.value))}><option value={770}>Fast</option><option value={1022}>Better</option><option value={1400}>Best (slowest)</option></select></label>
        <button className="primary" onClick={analyse} disabled={!models.has("depth") || !!busy}>{depth ? "Read the depth again" : "1 · Read the depth"}</button>{busy && <span className="hint">{busy}{pct > 0 && " " + Math.round(pct * 100) + "%"}</span>}</div>
      {depth && <>
        <div className="previews"><div><div className="hint">Depth (white = near)</div><canvas ref={prevDepth} /></div><div><div className="hint">{n} layers (blue = far)</div><canvas ref={prevBands} /></div></div>
        <div className="tools">
          <label>Layers <input type="range" min={2} max={6} value={n} onChange={(e) => setN(Number(e.target.value))} /> {n}</label>
          <label>Widen the hole <input type="range" min={0} max={12} value={grow} onChange={(e) => setGrow(Number(e.target.value))} /> {grow}px</label>
          <label title="A scene object has its own position, rotation and scale (keyframes), shows in the Map, and can be moved and turned there. Every tree, rock and hut becomes its own object.">Make them <select value={asObject ? "obj" : "layer"} onChange={(e) => setAsObject(e.target.value === "obj")}><option value="obj">Scene objects (animatable, in the Map)</option><option value="layer">Screen layers (parallax)</option></select></label>
          {asObject && <label title="How far apart the pieces stand, front to back, in front of the camera. 0 = all at the same distance (flat). They keep their size and place in the picture at any spread.">Spread <input type="range" min={0} max={4000} step={50} value={range} onChange={(e) => setRange(Number(e.target.value))} /> {range}
            {[["Flat", 0], ["Close", 400], ["Normal", 1200], ["Wide", 2500]].map(([nm, v]) => <button key={nm as string} className={range === v ? "on" : ""} onClick={() => setRange(v as number)}>{nm}</button>)}</label>}
          <label title="Experimental: snap each layer to the flat-colour shapes inside outlines. On a test picture it did not beat the plain split, so it is off by default: try it if your layers cut straight through objects">Snap to outlines (experimental) <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /></label>
          <label title="Cut each piece a little inside its edge and clean the pale rim a neighbour leaves on it. Off: pieces stack back to the exact original at rest, but may carry a faint rim">Clean edges <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /></label>
          {clean && <label title="0 = soft fade (blurry), 100 = hard edge">Edge sharpness <input type="range" min={0} max={100} value={crisp} onChange={(e) => setCrisp(Number(e.target.value))} /> {crisp}%</label>}
          {clean && <label title="Brings back fine detail (unsharp mask)">Sharpen <input type="range" min={0} max={100} value={sharpen} onChange={(e) => setSharpen(Number(e.target.value))} /> {sharpen}%</label>}
          {clean && <label>Edge shrink <input type="range" min={0} max={6} value={shrink} onChange={(e) => setShrink(Number(e.target.value))} /> {shrink}px</label>}
          <label>Fill the gaps <select value={fill} onChange={(e) => setFill(e.target.value as typeof fill)}><option value="sideways">Stretch sideways (fast; skies, hills)</option><option value="vertical">Stretch up / down</option><option value="ai">AI fill (best detail; slower)</option></select></label>
        </div>
      </>}
      {err && <div className="hint" style={{ color: "#ff6b5e" }}>{err}</div>}
      <div className="buttons"><button onClick={onClose} disabled={!!busy && busy !== ""  && pct > 0}>Cancel</button><button className="primary" onClick={apply} disabled={!depth || !!busy || needInpaint}>2 · Split into {n} layers</button></div>
    </div></div>
  );
}

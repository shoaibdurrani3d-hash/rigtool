// Export (A6): the animation as a video (WebM / MP4) or a PNG sequence, rendered frame by frame (exact timing, every effect and modifier),
// without the frame border. Range, frame rate, size and format; progress and Cancel.
import { saveSVG } from "../gen/svgExport";
import { GLB_DEF, sceneToGlb, type GlbOpts } from "../gen/glbExport";
import addonPy from "../../blender/tooner2_import.py?raw";
import { useRef, useState } from "react";
import { exportPNGs, exportVideo, frameCount, outSize, videoSupported, type ExportFormat, type ExportJob } from "../render/exporter";
import { saveBinary, saveFrames } from "../platform";
import { useApp } from "../ui/store";
import { SmootherCard } from "../ui/smoother";
import type { ModeModule } from "./registry";

const SIZES = [0.25, 0.5, 1, 1.5, 2];
export const exportLog: { format: ExportFormat; frames: number; bytes: number; w: number; h: number; ms: number; name: string | null }[] = [];

function Panel() {
  const scene = useApp((s) => s.doc.scene), docName = useApp((s) => s.doc.meta.name) || "scene";
  const A = scene.anim, sceneFps = A?.fps ?? 24, last = A?.frames ?? 120;
  const [from, setFrom] = useState(0), [to, setTo] = useState(last), [fps, setFps] = useState(sceneFps), [scale, setScale] = useState(1), [fine, setFine] = useState(true);
  const [format, setFormat] = useState<ExportFormat>(videoSupported() ? "mp4" : "png");
  const [prog, setProg] = useState<[number, number] | null>(null), [msg, setMsg] = useState("");
  const job = useRef<ExportJob | null>(null);
  const f0 = Math.max(0, Math.min(from, last)), f1 = Math.max(f0, Math.min(to, last));
  const o = { from: f0, to: f1, fps: Math.max(1, Math.min(120, fps)), scale, format, fine }, { w, h } = outSize(scene, scale), n = frameCount(o, sceneFps);
  const run = async () => {
    const j: ExportJob = { cancel: false, onProgress: (d, t) => setProg([d, t]) };
    job.current = j; setProg([0, n]); setMsg("");
    const T0 = performance.now(), base = docName.replace(/[^\w.-]+/g, "_");
    try {
      let name: string | null, bytes: number;
      if (format === "png") { const files = await exportPNGs(useApp.getState().doc.scene, o, j); if (j.cancel) throw new Error("cancelled"); bytes = files.reduce((a, f) => a + f.data.length, 0); name = await saveFrames(base, files); }
      else { const blob = await exportVideo(useApp.getState().doc.scene, o, j); bytes = blob.size; name = await saveBinary(base + "." + format, blob, { name: format.toUpperCase() + " video", extensions: [format] }); if (j.audio === "unsupported") useApp.getState().say("Exported without sound: this system cannot encode audio for " + format.toUpperCase() + " (try the other format)"); }
      exportLog.push({ format, frames: n, bytes, w, h, ms: performance.now() - T0, name });
      setMsg(name ? `Saved ${name} (${n} frames, ${(bytes / 1048576).toFixed(1)} MB)` : "Not saved");
    } catch (e) { setMsg(j.cancel ? "Export cancelled" : "Export failed: " + (e as Error).message); }
    job.current = null; setProg(null);
  };
  const busy = !!prog;
  return (
    <div className="export-panel">
      <h4>Export</h4>
      <p className="dim">Renders the animation frame by frame, with every modifier and effect, without the frame border.</p>
      <label className="prop" data-k="format"><span>Format</span>
        <select value={format} disabled={busy} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
          <option value="mp4" disabled={!videoSupported()}>MP4 video (H.264)</option>
          <option value="webm" disabled={!videoSupported()}>WebM video (VP9)</option>
          <option value="png">PNG sequence</option>
        </select></label>
      <label className="prop" data-k="from"><span>From frame</span><input type="number" min={0} max={last} value={from} disabled={busy} onChange={(e) => setFrom(Math.round(+e.target.value))} /></label>
      <label className="prop" data-k="to"><span>To frame</span><input type="number" min={0} max={last} value={to} disabled={busy} onChange={(e) => setTo(Math.round(+e.target.value))} /></label>
      <label className="prop" data-k="fps"><span>Frame rate</span><input type="number" min={1} max={120} value={fps} disabled={busy} onChange={(e) => setFps(Math.round(+e.target.value))} /></label>
      <label className="prop" data-k="scale"><span>Size</span>
        <select value={scale} disabled={busy} onChange={(e) => setScale(+e.target.value)}>{SIZES.map((s) => <option key={s} value={s}>{s * 100}% ({outSize(scene, s).w}×{outSize(scene, s).h})</option>)}</select></label>
      <label className="chk" title="Every frame is drawn twice as large and made small again: finer edges. Takes about twice as long"><input type="checkbox" data-k="fine" checked={fine} disabled={busy} onChange={(e) => setFine(e.target.checked)} /> Fine edges (drawn double, made small)</label>
      <SmootherCard all />
      <p className="dim export-info">{w}×{h} px, {n} frames, {(n / o.fps).toFixed(2)} s{fps !== sceneFps ? ` (scene plays at ${sceneFps} fps)` : ""}</p>
      {busy ? (
        <div className="export-progress"><progress max={prog![1]} value={prog![0]} /><span>{prog![0]} / {prog![1]}</span>
          <button className="export-cancel" onClick={() => { if (job.current) job.current.cancel = true; }}>Cancel</button></div>
      ) : <button className="primary export-go" onClick={run}>⇪ Export {format === "png" ? "PNG frames" : format.toUpperCase()}</button>}
      {msg && <p className="export-msg">{msg}</p>}
      <BlenderExport />
      <h5>Vector</h5>
      <button className="export-svg" title="The document as an SVG: each layer an SVG group (hidden layers kept, marked), guides left out" onClick={() => void saveSVG()}>⤓ Save as SVG (layers)</button>
    </div>
  );
}

// Export for Blender (round 10a): the scene as 3D cards in a .glb (+ the Blender import add-on)
function BlenderExport() {
  const [o, setO] = useState<GlbOpts>(() => { try { return { ...GLB_DEF, ...JSON.parse(localStorage.getItem("t2.glb") || "{}") }; } catch { return GLB_DEF; } });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const set = (p: Partial<GlbOpts>) => { const n = { ...o, ...p }; setO(n); try { localStorage.setItem("t2.glb", JSON.stringify(n)); } catch { /* */ } };
  const go = async () => {
    setBusy(true); setMsg("Making the cards…");
    try {
      const s = useApp.getState(), r = await sceneToGlb(s.doc.scene, o);
      (window as unknown as { __t2lastGlb?: Uint8Array }).__t2lastGlb = r.bytes;      // test hook
      const base = (s.doc.meta.name || "scene").replace(/[^\w\- ]+/g, "").trim() || "scene";
      const name = await saveBinary(base + ".glb", new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: "model/gltf-binary" }), { name: "glTF binary (Blender, Unity, Godot)", extensions: ["glb"] });
      setMsg(name ? `Saved ${name}: ${r.cards} cards, ${r.lights} lights, ${r.maps} normal maps, ${r.animated} animated channels (${(r.bytes.length / 1048576).toFixed(1)} MB). In Blender: File > Import > Tooner 2 scene (or glTF 2.0).` : "");
    } catch (e) { setMsg("Export failed: " + (e as Error).message); }
    setBusy(false);
  };
  return <div className="blender-export">
    <h5>Blender / 3D (.glb)</h5>
    <p className="dim">Every object becomes a cut-out card in 3D (each tree, rock, house, generator item, imported SVG object), placed so the camera sees exactly your frame, with real depth for Blender's lights, shadows and camera moves. Also the camera, the lights and the objects' normal maps.</p>
    <div className="prop"><span>Layout</span><div className="seg glb-layout">{([["ground", "Cards on a ground"], ["layers", "Depth layers"]] as const).map(([v, l]) => <button key={v} data-v={v} className={o.layout === v ? "on" : ""} title={v === "ground" ? "Each card stands where its base touches the ground (real perspective + shadows)" : "Flat layers stacked by Depth (multiplane camera)"} onClick={() => set({ layout: v })}>{l}</button>)}</div></div>
    <label className="prop"><span>Texture size</span><select className="glb-tex" value={o.tex} onChange={(e) => set({ tex: +e.target.value })}>{[512, 1024, 2048].map((v) => <option key={v} value={v}>{v} px</option>)}</select></label>
    <label className="prop"><span>Lens (mm)</span><input type="number" className="glb-lens" min={12} max={300} value={o.lens} onChange={(e) => set({ lens: Math.max(12, Math.min(300, +e.target.value || 50)) })} /></label>
    <label className="prop" title="Camera height above the ground (m): sets how big the world is"><span>Eye height (m)</span><input type="number" className="glb-eye" min={0.2} max={50} step={0.1} value={o.eye} onChange={(e) => set({ eye: Math.max(0.2, +e.target.value || 1.6) })} /></label>
    <label className="prop chk"><input type="checkbox" className="glb-lights" checked={o.lights} onChange={(e) => set({ lights: e.target.checked })} /><span>Lights (lamps, spots, sun)</span></label>
    <label className="prop chk" title="Keyframes, modifier motion (wiggle, orbit, path follow...) and camera moves (pan = truck, zoom = dolly), sampled every frame"><input type="checkbox" className="glb-anim" checked={o.anim} onChange={(e) => set({ anim: e.target.checked })} /><span>Animation + camera moves</span></label>
    <label className="prop chk"><input type="checkbox" className="glb-maps" checked={o.maps} onChange={(e) => set({ maps: e.target.checked })} /><span>Normal maps (objects with Maps)</span></label>
    <div className="row"><button className="primary glb-go" disabled={busy} onClick={() => void go()}>⤓ Export for Blender (.glb)</button>
      <button className="glb-addon" title="The Blender add-on: File > Import > Tooner 2 scene - sets up the camera, transparent shadows, the shadow-catcher ground, AgX" onClick={() => void saveBinary("tooner2_import.py", new Blob([addonPy], { type: "text/x-python" }), { name: "Blender add-on", extensions: ["py"] })}>Get the Blender add-on</button></div>
    {msg ? <p className="glb-msg dim">{msg}</p> : null}
  </div>;
}

const mod: ModeModule = { id: "export", tools: [{ id: "select", label: "Select", key: "V", hint: "Select and move shapes" }], Panel };
export default mod;

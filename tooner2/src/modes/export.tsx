// Export (A6): the animation as a video (WebM / MP4) or a PNG sequence, rendered frame by frame (exact timing, every effect and modifier),
// without the frame border. Range, frame rate, size and format; progress and Cancel.
import { saveSVG } from "../gen/svgExport";
import { useRef, useState } from "react";
import { exportPNGs, exportVideo, frameCount, outSize, videoSupported, type ExportFormat, type ExportJob } from "../render/exporter";
import { saveBinary, saveFrames } from "../platform";
import { useApp } from "../ui/store";
import type { ModeModule } from "./registry";

const SIZES = [0.25, 0.5, 1, 1.5, 2];
export const exportLog: { format: ExportFormat; frames: number; bytes: number; w: number; h: number; ms: number; name: string | null }[] = [];

function Panel() {
  const scene = useApp((s) => s.doc.scene), docName = useApp((s) => s.doc.meta.name) || "scene";
  const A = scene.anim, sceneFps = A?.fps ?? 24, last = A?.frames ?? 120;
  const [from, setFrom] = useState(0), [to, setTo] = useState(last), [fps, setFps] = useState(sceneFps), [scale, setScale] = useState(1);
  const [format, setFormat] = useState<ExportFormat>(videoSupported() ? "mp4" : "png");
  const [prog, setProg] = useState<[number, number] | null>(null), [msg, setMsg] = useState("");
  const job = useRef<ExportJob | null>(null);
  const f0 = Math.max(0, Math.min(from, last)), f1 = Math.max(f0, Math.min(to, last));
  const o = { from: f0, to: f1, fps: Math.max(1, Math.min(120, fps)), scale, format }, { w, h } = outSize(scene, scale), n = frameCount(o, sceneFps);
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
      <p className="dim export-info">{w}×{h} px, {n} frames, {(n / o.fps).toFixed(2)} s{fps !== sceneFps ? ` (scene plays at ${sceneFps} fps)` : ""}</p>
      {busy ? (
        <div className="export-progress"><progress max={prog![1]} value={prog![0]} /><span>{prog![0]} / {prog![1]}</span>
          <button className="export-cancel" onClick={() => { if (job.current) job.current.cancel = true; }}>Cancel</button></div>
      ) : <button className="primary export-go" onClick={run}>⇪ Export {format === "png" ? "PNG frames" : format.toUpperCase()}</button>}
      {msg && <p className="export-msg">{msg}</p>}
      <h5>Vector</h5>
      <button className="export-svg" title="The document as an SVG: each layer an SVG group (hidden layers kept, marked), guides left out" onClick={() => void saveSVG()}>⤓ Save as SVG (layers)</button>
    </div>
  );
}

const mod: ModeModule = { id: "export", tools: [{ id: "select", label: "Select", key: "V", hint: "Select and move shapes" }], Panel };
export default mod;

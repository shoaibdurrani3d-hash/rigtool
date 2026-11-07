import { useRef, useState } from "react";
import { imagesReady, renderFrame } from "../engine/render";
import { bridge, download, type ExportOptions } from "./bridge";
import { useStore } from "./store";

const FORMATS: { id: ExportOptions["format"]; label: string; alpha: boolean }[] = [
  { id: "png", label: "PNG sequence (transparent, best for After Effects)", alpha: true },
  { id: "prores", label: "ProRes 4444 .mov (transparent)", alpha: true },
  { id: "mp4", label: "MP4 H.264 (YouTube)", alpha: false },
  { id: "webm", label: "WebM VP9 (transparent)", alpha: true },
  { id: "gif", label: "Animated GIF", alpha: false }
];

// Renders every frame of the project and streams it to the desktop exporter.
export async function exportProject(o: ExportOptions, onProgress: (f: number, n: number) => void, cancelled: () => boolean): Promise<string> {
  const p = useStore.getState().project;
  const dur = useStore.getState().totalDuration();
  const n = Math.max(1, Math.round(dur * o.fps));
  await imagesReady(p);
  const cv = document.createElement("canvas");
  cv.width = o.width; cv.height = o.height;
  const ctx = cv.getContext("2d")!;
  const sx = o.width / p.width, sy = o.height / p.height;
  if (!bridge) throw new Error("Video export needs the desktop app.");
  const job = await bridge.exportBegin(o);
  if (!job) return "";
  try {
    for (let f = 0; f < n; f++) {
      if (cancelled()) { await bridge.exportCancel(job.job); return ""; }
      ctx.setTransform(sx, 0, 0, sy, 0, 0);
      renderFrame(ctx, p, f / o.fps, { transparent: o.transparent });
      const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/png"));
      await bridge.exportFrame(job.job, await blob.arrayBuffer());
      onProgress(f + 1, n);
    }
  } catch (e) { await bridge.exportCancel(job.job); throw e; }
  const res = await bridge.exportEnd(job.job);
  if (res.error) throw new Error(res.error);
  return res.path;
}

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project);
  const [format, setFormat] = useState<ExportOptions["format"]>("png");
  const [scale, setScale] = useState(1);
  const [transparent, setTransparent] = useState(true);
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cancel = useRef(false);
  const fmt = FORMATS.find((f) => f.id === format)!;
  const w = Math.round((project.width * scale) / 2) * 2, h = Math.round((project.height * scale) / 2) * 2;

  async function go() {
    cancel.current = false; setDone(null); setProg([0, 1]);
    try {
      const path = await exportProject({ format, width: w, height: h, fps: project.fps, transparent: fmt.alpha && transparent, name: project.name || "export" },
        (f, n) => setProg([f, n]), () => cancel.current);
      setDone(path || null);
    } catch (e) { alert("Export failed: " + (e as Error).message); }
    setProg(null);
  }
  function snapshot() {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(w / project.width, 0, 0, h / project.height, 0, 0);
    renderFrame(ctx, project, useStore.getState().time, { transparent });
    cv.toBlob((b) => b && download((project.name || "frame") + ".png", b), "image/png");
  }

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !prog) onClose(); }}>
      <div className="modal">
        <h3>Export</h3>
        <label>Format<select value={format} onChange={(e) => setFormat(e.target.value as ExportOptions["format"])}>
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select></label>
        <label>Resolution<select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
          <option value={1}>100% ({project.width}×{project.height})</option>
          <option value={0.5}>50%</option><option value={2}>200%</option>
        </select></label>
        <label className="row"><input type="checkbox" checked={transparent && fmt.alpha} disabled={!fmt.alpha} onChange={(e) => setTransparent(e.target.checked)} /> Transparent background</label>
        <div className="hint">{w}×{h} · {project.fps} fps · {useStore.getState().totalDuration().toFixed(1)} s</div>
        {prog && <div className="progress"><div style={{ width: (100 * prog[0] / prog[1]) + "%" }} /><span>Frame {prog[0]} / {prog[1]}</span></div>}
        {done && <div className="hint ok">Saved: {done} {bridge && <button onClick={() => bridge!.reveal(done)}>Show</button>}</div>}
        {!bridge && <div className="hint">Video export runs in the desktop app. In the browser you can save the current frame.</div>}
        <div className="buttons">
          <button onClick={snapshot}>Save Current Frame</button>
          {prog ? <button onClick={() => { cancel.current = true; }}>Cancel</button>
            : <button className="primary" disabled={!bridge} onClick={go}>Export</button>}
          <button onClick={onClose} disabled={!!prog}>Close</button>
        </div>
      </div>
    </div>
  );
}

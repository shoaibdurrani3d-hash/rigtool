import { useRef, useState } from "react";
import { applySolo } from "../engine/solo";
import { imagesReady } from "../engine/render";
import { renderHQFrame } from "../engine/renderHQ";
import { bridge, download, type ExportOptions } from "./bridge";
import { useStore } from "./store";
import { loadFace } from "../face/loader";
import { dataUrlBytes } from "./audio";
import type { AudioLayer } from "../engine/types";

const FORMATS: { id: ExportOptions["format"]; label: string; alpha: boolean }[] = [
  { id: "png", label: "PNG sequence (transparent, best for After Effects)", alpha: true },
  { id: "prores", label: "ProRes 4444 .mov (transparent)", alpha: true },
  { id: "mp4", label: "MP4 H.264 (YouTube)", alpha: false },
  { id: "webm", label: "WebM VP9 (transparent)", alpha: true },
  { id: "gif", label: "Animated GIF", alpha: false }
];

// Renders every frame of the project and streams it to the desktop exporter.
export async function exportProject(o: ExportOptions, onProgress: (f: number, n: number) => void, cancelled: () => boolean): Promise<string> {
  const p = o.honourSolo ? applySolo(useStore.getState().project, useStore.getState().solo) : useStore.getState().project;   // 14K: solo only when asked
  const t0 = o.t0 || 0;
  const dur = o.duration || useStore.getState().totalDuration();
  const n = Math.max(1, Math.round(dur * o.fps));
  // audio layers go to FFmpeg as files (trimmed, delayed and mixed there)
  o.audio = p.layers.filter((l): l is AudioLayer => l.kind === "audio" && l.visible).map((l) => {
    const mime = l.src.slice(5, l.src.indexOf(";"));
    const ext = ({ "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/aac": "aac", "audio/flac": "flac" } as Record<string, string>)[mime] || "wav";
    return { data: dataUrlBytes(l.src), ext, start: l.start, offset: l.offset, dur: l.dur, volume: l.volume };
  });
  o.duration = dur; o.t0 = t0;
  await imagesReady(p);
  if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
  const cv = document.createElement("canvas");
  cv.width = o.width; cv.height = o.height;
  if (!bridge) throw new Error("Video export needs the desktop app.");
  const job = await bridge.exportBegin(o);
  if (!job) return "";
  try {
    for (let f = 0; f < n; f++) {
      if (cancelled()) { await bridge.exportCancel(job.job); return ""; }
      renderHQFrame(cv, p, t0 + f / o.fps, { width: o.width, height: o.height, fps: o.fps, transparent: o.transparent, aa: o.aa, motionBlur: o.motionBlur, shutter: o.shutter });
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
  const [res, setRes] = useState("project");
  const [cw, setCw] = useState(project.width), [ch, setCh] = useState(project.height);
  const [range, setRange] = useState<"all" | "wa">(project.workArea ? "wa" : "all");
  const [transparent, setTransparent] = useState(true), [honourSolo, setHonourSolo] = useState(false), soloOn = useStore((s) => s.solo.length > 0);
  // render quality (like Blender's render settings): anti-aliasing = draw larger then shrink; motion blur = samples across the shutter; video quality = encoder preset
  const [aa, setAA] = useState(2), [mb, setMB] = useState(1), [quality, setQuality] = useState<NonNullable<ExportOptions["quality"]>>("high");
  const [prog, setProg] = useState<[number, number] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cancel = useRef(false);
  const fmt = FORMATS.find((f) => f.id === format)!;
  // output size: presets keep the project's aspect by fitting the long side
  const aspect = project.width / project.height;
  const fitTo = (W: number, H: number): [number, number] => (aspect >= W / H ? [W, W / aspect] : [H * aspect, H]);
  const RES: Record<string, [number, number]> = { "720p": fitTo(1280, 720), "1080p": fitTo(1920, 1080), "1440p": fitTo(2560, 1440), "4k": fitTo(3840, 2160), half: [project.width / 2, project.height / 2] };
  const [rw, rh] = res === "project" ? [project.width, project.height] : res === "custom" ? [cw, ch] : RES[res];
  const w = Math.max(2, Math.round(rw / 2) * 2), h = Math.max(2, Math.round(rh / 2) * 2);
  const wa = project.workArea;
  const t0 = range === "wa" && wa ? wa.in : 0, dur = range === "wa" && wa ? wa.out - wa.in : useStore.getState().totalDuration();

  async function go() {
    cancel.current = false; setDone(null); setProg([0, 1]);
    try {
      const path = await exportProject({ format, width: w, height: h, fps: project.fps, transparent: fmt.alpha && transparent, honourSolo: soloOn && honourSolo, name: project.name || "export", t0, duration: dur, aa, motionBlur: mb, quality },
        (f, n) => setProg([f, n]), () => cancel.current);
      setDone(path || null);
    } catch (e) { alert("Export failed: " + (e as Error).message); }
    setProg(null);
  }
  async function snapshot() {
    if (project.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    renderHQFrame(cv, honourSolo ? applySolo(project, useStore.getState().solo) : project, useStore.getState().time, { width: w, height: h, fps: project.fps, transparent, aa });
    cv.toBlob((b) => b && download((project.name || "frame") + ".png", b), "image/png");
  }

  return (
    <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !prog) onClose(); }}>
      <div className="modal">
        <h3>Export</h3>
        <label>Format<select value={format} onChange={(e) => setFormat(e.target.value as ExportOptions["format"])}>
          {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select></label>
        <label>Resolution<select value={res} onChange={(e) => setRes(e.target.value)}>
          <option value="project">Project ({project.width}×{project.height})</option>
          <option value="720p">720p HD</option><option value="1080p">1080p Full HD</option><option value="1440p">1440p QHD (2560×1440)</option><option value="4k">4K UHD</option>
          <option value="half">50% (fast preview)</option><option value="custom">Custom…</option>
        </select></label>
        {res === "custom" && <label className="row">W <input type="number" className="num" value={cw} min={16} max={7680} onChange={(e) => setCw(Number(e.target.value))} /> H <input type="number" className="num" value={ch} min={16} max={4320} onChange={(e) => setCh(Number(e.target.value))} /></label>}
        <label>Range<select value={range} onChange={(e) => setRange(e.target.value as "all" | "wa")}>
          <option value="all">Whole project</option>
          <option value="wa" disabled={!wa}>Work area {wa ? `(${Math.round(wa.in * project.fps)}–${Math.round(wa.out * project.fps)}f)` : "(set with B / N)"}</option>
        </select></label>
        <label title="Draws every frame larger and shrinks it with a good filter: smooth, clean edges, no shimmering thin lines">Anti-aliasing (smooth edges)<select value={aa} onChange={(e) => setAA(Number(e.target.value))}>
          <option value={1}>Off (fastest)</option><option value={2}>2× — good (about 4× slower)</option><option value={3}>3× — best (about 9× slower)</option>
        </select></label>
        <label title="Draws several moments inside each frame and blends them, so fast movement smears like a real camera. Slower: the render time multiplies by the samples">Motion blur<select value={mb} onChange={(e) => setMB(Number(e.target.value))}>
          <option value={1}>Off</option><option value={4}>Light (4 samples)</option><option value={8}>Smooth (8 samples)</option><option value={16}>Film (16 samples)</option>
        </select></label>
        {(format === "mp4" || format === "webm") && <label title="How much detail the video file keeps. Maximum is near-lossless but the file is large">Video quality<select value={quality} onChange={(e) => setQuality(e.target.value as typeof quality)}>
          <option value="standard">Standard (small file)</option><option value="high">High (recommended)</option><option value="max">Maximum (near lossless, big file)</option>
        </select></label>}
        <div className="hint">Rendering time ≈ {aa * aa * mb}× a plain export{aa * aa * mb > 16 ? " — try 2× anti-aliasing or fewer samples for a quick preview" : ""}.</div>
        <label className="row"><input type="checkbox" checked={transparent && fmt.alpha} disabled={!fmt.alpha} onChange={(e) => setTransparent(e.target.checked)} /> Transparent background</label>
        {soloOn && <label className="row" title="Off (default): the export shows every layer that is visible, whatever is soloed"><input type="checkbox" checked={honourSolo} onChange={(e) => setHonourSolo(e.target.checked)} /> Export only the soloed layers</label>}
        <div className="hint">{w}×{h} · {project.fps} fps · {dur.toFixed(2)} s{project.layers.some((l) => l.kind === "audio" && l.visible) && format !== "gif" && format !== "png" ? " · with audio" : ""}</div>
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

// Tooner Render (Phase 9): the renderer side of the command line. The main process opens the app
// without a window and hands it a job: a project, or a script (+ audio, background, word timings)
// to build first; then frames go to FFmpeg as in Export (or one still frame as a PNG).
import { useStore } from "../ui/store";
import { exportProject } from "../ui/ExportDialog";
import { bufferOf, peaksOf } from "../ui/audio";
import { imageSize } from "../ui/bridge";
import { parseScript, dialogue } from "./script";
import { align, applyTimings, parseTimings } from "./align";
import { buildStory } from "./build";
import { imagesReady, renderFrame } from "../engine/render";
import { loadFace } from "../face/loader";
import type { ExportOptions } from "../ui/bridge";

export interface CliJob {
  project?: string; script?: string; audio?: { src: string; name: string }; background?: { src: string; name: string }; timings?: string; files?: Record<string, { src: string; name: string }>;
  out?: string; format?: ExportOptions["format"]; scale?: number; from?: number; to?: number; still?: number; save?: boolean;
}
const log = (m: string) => console.log("[tooner] " + m);
export async function runCli(job: CliJob): Promise<{ ok: boolean; path?: string; project?: string; png?: string; error?: string }> {
  try {
    const st = useStore.getState();
    if (job.project) { st.load(JSON.parse(job.project)); log("project loaded"); }
    else if (job.script) {
      const doc = parseScript(job.script);
      for (const e of doc.errors) log("script line " + e.line + ": " + e.msg);
      let audio;
      if (job.audio) { const b = await bufferOf(job.audio.src); if (!b) throw new Error("could not read the audio " + job.audio.name); audio = { src: job.audio.src, name: job.audio.name, dur: b.duration, peaks: peaksOf(b) }; }
      const al = dialogue(doc).map((l) => ({ text: l.text, who: l.who }));
      let timing = null;
      if (job.timings) { timing = applyTimings(al, parseTimings(job.timings)); log("word times imported"); }
      else if (audio) {
        const b = (await bufferOf(audio.src))!, x = new Float32Array(b.length);
        for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) x[i] += d[i] / b.numberOfChannels; }
        timing = align(al, x, b.sampleRate); log("word times found in the audio (" + timing.words.length + " words)");
      }
      let background;
      if (job.background) { const { w, h } = await imageSize(job.background.src); background = { src: job.background.src, w, h }; }
      const r = await buildStory(doc, timing, { audio, background, files: job.files });
      log(`scene built: ${r.duration.toFixed(1)} s, ${r.shots} shots, ${r.lines} lines` + (r.missing.length ? " (not found: " + r.missing.join(", ") + ")" : ""));
    }
    const p = useStore.getState().project;
    const projectText = job.save ? JSON.stringify(p, null, 1) : undefined;
    if (!job.out) return { ok: true, project: projectText };
    const sc = job.scale || 1, W = Math.max(2, Math.round((p.width * sc) / 2) * 2), H = Math.max(2, Math.round((p.height * sc) / 2) * 2);
    if (job.still !== undefined) {
      await imagesReady(p);
      if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const ctx = c.getContext("2d")!; ctx.setTransform(W / p.width, 0, 0, H / p.height, 0, 0);
      renderFrame(ctx, p, job.still, {});
      return { ok: true, png: c.toDataURL("image/png"), project: projectText };
    }
    const t0 = job.from || 0, t1 = job.to ?? useStore.getState().totalDuration();
    const fmt = job.format || "mp4";
    let last = -1;
    const path = await exportProject({ format: fmt, width: W, height: H, fps: p.fps, transparent: fmt !== "mp4" && fmt !== "gif" && !p.background, name: p.name || "render", t0, duration: Math.max(1 / p.fps, t1 - t0), outPath: job.out },
      (f, n) => { const pc = Math.floor((f / n) * 100); if (pc !== last && pc % 5 === 0) { last = pc; log("rendering " + pc + "% (" + f + "/" + n + ")"); } }, () => false);
    return { ok: true, path, project: projectText };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

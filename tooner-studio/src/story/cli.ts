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
  out?: string; format?: ExportOptions["format"]; scale?: number; aa?: number; motionBlur?: number; quality?: ExportOptions["quality"]; from?: number; to?: number; still?: number; frames?: number[]; crop?: number[]; save?: boolean;
  library?: boolean; report?: boolean; contact?: boolean; shot?: number; includes?: Record<string, string>;
  blender?: boolean; blenderHeight?: number;
}
const log = (m: string) => console.log("[tooner] " + m);
export async function runCli(job: CliJob): Promise<{ ok: boolean; path?: string; project?: string; png?: string; error?: string; library?: string; report?: string }> {
  try {
    const st = useStore.getState();
    if (job.library) return { ok: true, library: JSON.stringify(await libraryJson(), null, 1) };
    let built: Awaited<ReturnType<typeof buildStory>> | null = null, errors: { line: number; msg: string }[] = [], blenderRules = "";
    if (job.project) { st.load(JSON.parse(job.project)); log("project loaded"); }
    else if (job.script) {
      const bl = (await import("./blender")).splitBlenderBlock(job.script);
      blenderRules = bl.rules;
      const doc = parseScript(bl.story, (f) => job.includes?.[f]);
      errors = doc.errors;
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
      built = r;
      log(`scene built: ${r.duration.toFixed(1)} s, ${r.shots} shots, ${r.lines} lines` + (r.missing.length ? " (not found: " + r.missing.join(", ") + ")" : ""));
      for (const n of r.notes || []) log("note: " + n);
      if (r.notYet?.length) log(r.notYet.length + " things wait for later phases (see --report)");
    }
    const p = useStore.getState().project;
    const projectText = job.save ? JSON.stringify(p, null, 1) : undefined;
    const report = job.report ? JSON.stringify({ errors, ...(built || {}) }, null, 1) : undefined;
    const sc = job.scale || 1, W = Math.max(2, Math.round((p.width * sc) / 2) * 2), H = Math.max(2, Math.round((p.height * sc) / 2) * 2);
    // one shot only: its time range
    if (job.shot && built?.shotTimes?.[job.shot - 1]) { const q = built.shotTimes[job.shot - 1]; job.from = q.t0; job.to = q.t1; log(`shot ${job.shot}: ${q.t0.toFixed(2)}–${q.t1.toFixed(2)} s`); }
    if (job.blender) {
      // Phase 13: write the scene for Blender (cards, camera, lights, objects, physics rules) into the --blender folder
      const B = await import("./blender");
      const w = (window as unknown as { tooner: { cliWrite: (rel: string, data: string, b64: boolean) => Promise<void> } }).tooner.cliWrite;
      await B.exportForBlender(p, { dir: "", height: job.blenderHeight, rules: blenderRules, t0: job.from, t1: job.to }, w, built?.shotTimes);
      return { ok: true, project: projectText, report };
    }
    if (job.contact) {
      // contact sheet: start / middle / end of every shot (or every 2 s without shots), labelled
      await imagesReady(p);
      if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
      const spans = built?.shotTimes?.length ? built.shotTimes : (p.shots?.length ? p.shots.map((q) => ({ t0: q.t0, t1: q.t1, label: q.name })) : Array.from({ length: Math.ceil(useStore.getState().totalDuration() / 2) }, (_, i) => ({ t0: i * 2, t1: i * 2 + 2, label: "" })));
      const pick = job.shot ? spans.filter((_, i) => i === job.shot! - 1) : spans;
      const tw = Math.round(360 * Math.min(1, p.width / p.height) * (p.width > p.height ? 1.6 : 1)), th = Math.round((tw * p.height) / p.width), cols = 3, pad = 28;
      const sheet = document.createElement("canvas"); sheet.width = cols * tw + (cols + 1) * 8; sheet.height = pick.length * (th + pad) + 8;
      const sx = sheet.getContext("2d")!; sx.fillStyle = "#1c1e24"; sx.fillRect(0, 0, sheet.width, sheet.height);
      const fr = document.createElement("canvas"); fr.width = tw; fr.height = th; const fx = fr.getContext("2d")!;
      pick.forEach((q, r) => [0.06, 0.5, 0.94].forEach((u, k) => {
        const t = q.t0 + (q.t1 - q.t0) * u;
        fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, tw, th); fx.setTransform(tw / p.width, 0, 0, th / p.height, 0, 0);
        renderFrame(fx, p, t, {});
        const x = 8 + k * (tw + 8), y = 8 + r * (th + pad) + pad - 8;
        sx.drawImage(fr, x, y);
        sx.fillStyle = "#e8e8ec"; sx.font = "13px sans-serif";
        sx.fillText((k === 0 ? `Shot ${(job.shot || r + 1)}${q.label ? ": " + q.label : ""}  ` : "") + t.toFixed(2) + " s", x + 2, y - 6);
      }));
      return { ok: true, png: sheet.toDataURL("image/png"), project: projectText, report };
    }
    // --frames 2,2.2,2.4 --out grid.png: those moments side by side (4 a row), with --crop x,y,w,h (0-1) to zoom in
    if (job.frames?.length && job.out) {
      await imagesReady(p);
      if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
      const cr = job.crop || [0, 0, 1, 1], cols = Math.min(4, job.frames.length), rows = Math.ceil(job.frames.length / cols);
      const full = document.createElement("canvas"); full.width = W; full.height = H; const fc = full.getContext("2d")!;
      const cw = Math.round(W * cr[2]), ch = Math.round(H * cr[3]), k = Math.min(1, 480 / cw), tw = Math.round(cw * k), th = Math.round(ch * k), pad = 22;
      const sheet = document.createElement("canvas"); sheet.width = cols * (tw + 6) + 6; sheet.height = rows * (th + pad) + 6;
      const sx = sheet.getContext("2d")!; sx.fillStyle = "#1c1e24"; sx.fillRect(0, 0, sheet.width, sheet.height);
      job.frames.forEach((t, i) => {
        fc.setTransform(1, 0, 0, 1, 0, 0); fc.clearRect(0, 0, W, H); fc.setTransform(W / p.width, 0, 0, H / p.height, 0, 0);
        renderFrame(fc, p, t, {});
        const x = 6 + (i % cols) * (tw + 6), y = Math.floor(i / cols) * (th + pad) + pad;
        sx.drawImage(full, cr[0] * W, cr[1] * H, cw, ch, x, y, tw, th);
        sx.fillStyle = "#e8e8ec"; sx.font = "13px sans-serif"; sx.fillText(t.toFixed(2) + " s", x + 2, y - 6);
      });
      return { ok: true, png: sheet.toDataURL("image/png"), project: projectText, report };
    }
    if (!job.out) return { ok: true, project: projectText, report };
    if (job.still !== undefined) {
      await imagesReady(p);
      if (p.layers.some((l) => l.kind === "face" || l.kind === "facerig" || l.kind === "facekit")) await loadFace();
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const ctx = c.getContext("2d")!; ctx.setTransform(W / p.width, 0, 0, H / p.height, 0, 0);
      renderFrame(ctx, p, job.still, {});
      return { ok: true, png: c.toDataURL("image/png"), project: projectText, report };
    }
    const t0 = job.from || 0, t1 = job.to ?? useStore.getState().totalDuration();
    const fmt = job.format || "mp4";
    let last = -1;
    const path = await exportProject({ format: fmt, width: W, height: H, fps: p.fps, transparent: fmt !== "mp4" && fmt !== "gif" && !p.background, name: p.name || "render", t0, duration: Math.max(1 / p.fps, t1 - t0), outPath: job.out, aa: job.aa ?? 2, motionBlur: job.motionBlur ?? 1, quality: job.quality ?? "high" },
      (f, n) => { const pc = Math.floor((f / n) * 100); if (pc !== last && pc % 5 === 0) { last = pc; log("rendering " + pc + "% (" + f + "/" + n + ")"); } }, () => false);
    return { ok: true, path, project: projectText, report };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// everything a script can name, so a script (or Claude writing one) uses real names
export async function libraryJson() {
  const { SR } = await import("../core/sr");
  const { EXPRESSION_NAMES } = await import("../facekit/expressions");
  const { FX_PRESETS } = await import("../engine/particles");
  const { LIGHT_PRESETS } = await import("../engine/lighting");
  return {
    animations: Object.entries(SR.ANIMS).map(([id, a]) => ({ id, name: (a as { n?: string }).n || id, loop: !!(a as { loop?: boolean }).loop })),
    poses: Object.entries(SR.POSES).map(([id, q]) => ({ id, name: (q as { n?: string }).n || id, category: (q as { cat?: string }).cat })),
    expressions: EXPRESSION_NAMES, expressionWords: ["smile", "grin", "flat", "deadpan", "neutral", "surprised", "worried", "fear", "cry", "laugh", "thinking"],
    effects: FX_PRESETS.map((f) => f.name), effectWords: ["embers", "flame", "spark", "steam", "puff", "dust", "splash", "stars", "ring", "sparkle", "boom"],
    lightPresets: LIGHT_PRESETS.map((q) => q.name), timesOfDay: ["morning", "noon", "afternoon", "sunset", "night", "moonlight", "indoor", "campfire", "dramatic"],
    framings: ["establishing", "wide", "full", "medium", "close-up", "extreme close-up", "two-shot", "over the shoulder"],
    moves: ["static", "dolly-in", "dolly-out", "pan-left", "pan-right", "orbit-left (degrees: 25)", "orbit-right", "crane-up", "crane-down", "punch", "shake", "handheld"],
    transitions: ["cut", "dissolve 0.4", "fade 0.8", "wipe 0.4", "whip 0.3", "zoom 0.4", "punch 0.35"],
    cameraPaths: ["bottom-right", "bottom-left", "top-right", "top-left", "left", "right", "below", "above"],
    positions: ["(x, y, z)  metres", "(x, y, z) relative_to Name", "left_of Name 1.5m", "right_of Name", "behind Name", "in_front_of Name", "near Name", "center", "left_of_frame", "right_of_frame", "far_left", "far_right", "same", "a MARK name", "an object name"],
    facing: ["camera", "left", "right", "away", "Name (three quarters toward)", "profile Name", "30° left", "slightly left", "3/4 right"],
    lightDirections: ["45° left-front", "front-right", "left", "right", "behind", "above-right", "30° left"],
    colors: ["warm", "cool", "white", "orange", "red", "blue", "green", "purple", "pink", "yellow", "gold", "moon", "fire", "#rrggbb"],
    blocks: { global: ["STORY", "TITLE", "SIZE", "FPS", "DURATION", "UNITS", "STYLE", "CAST", "CAPTIONS", "AUDIO", "MUSIC", "MOTION", "LIGHT", "SET", "PROP", "SFX", "MARK", "DEFINE", "USE", "RULES"], shot: ["DURATION", "CAMERA", "LIGHTING", "ENVIRONMENT", "CHARACTERS", "PROPS", "EVENTS", "EFFECTS", "RULES", "TRANSITIONS"], character: ["start", "behavior", "end", "dialogue", "use"] }
  };
}

// Export (A6): the animation rendered frame by frame on an offscreen renderer (no frame border / dimming), every raster job finished before a
// frame is taken. Outputs: PNG sequence, WebM (VP9) or MP4 (H.264) through the browser's built-in video encoder (WebCodecs).
import { noRoutes } from "../core/routes";
import { applyPose, viewAt } from "../core/anim";
import type { Scene } from "../core/types";
import { Renderer } from "./renderer";
import { audioEvents, audioOf, mixEvents, sfxPCM } from "../core/audio";
import { decodeAsset, decoded } from "./audioDecode";
const sceneFpsOf = (s: Scene) => s.anim?.fps ?? 24;

export type ExportFormat = "png" | "webm" | "mp4";
export interface ExportOpts { from: number; to: number; fps: number; scale: number; format: ExportFormat; fine?: boolean }      // fine = drawn twice as large and made small again (finer edges)
export interface ExportJob { cancel: boolean; onProgress?: (done: number, total: number) => void; audio?: "with" | "none" | "unsupported" }      // audio = what the last video export did with the sound
export const videoSupported = () => typeof (globalThis as { VideoEncoder?: unknown }).VideoEncoder === "function";

// output size in pixels (even numbers: video encoders need them)
export function outSize(scene: Scene, scale: number) { const ev = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2); return { w: ev(scene.frame.w), h: ev(scene.frame.h) }; }
// the source frame for output frame i: the scene's animation is played at its own fps, the export can use another one
export const srcFrame = (i: number, from: number, sceneFps: number, outFps: number) => from + (i * sceneFps) / outFps;
export function frameCount(o: ExportOpts, sceneFps: number) { return Math.max(1, Math.floor(((o.to - o.from) * o.fps) / sceneFps + 1e-6) + 1); }

// draws frame f of the scene onto the renderer's canvas, waiting for the background raster jobs (and loading textures) first
async function drawFrame(rd: Renderer, scene: Scene, f: number, w: number, h: number, sceneFps: number, dirty: { v: boolean }) {
  const fi = Math.round(f); await drawPosed(rd, noRoutes(viewAt(applyPose(scene, fi), fi)), w, h, f / sceneFps, dirty);
}
// a scene that is posed already, drawn until nothing is waiting any more
async function drawPosed(rd: Renderer, sc: Scene, w: number, h: number, t: number, dirty: { v: boolean }) {
  const view = { cx: sc.frame.w / 2, cy: sc.frame.h / 2, zoom: w / sc.frame.w };
  dirty.v = false;
  let st = rd.render(sc, view, w, h, 1, undefined, t);
  for (let k = 0; k < 40 && (st.queued > 0 || dirty.v); k++) {
    dirty.v = false;
    await rd.idle();
    if (!st.queued) await new Promise((r) => setTimeout(r, 30));      // a texture still loading
    st = rd.render(sc, view, w, h, 1, undefined, t);
  }
}

/** still pictures of scenes that are posed already (the layers of a PSD): each one drawn on every background colour given and handed over
 *  as pixels (i = which scene, b = which background) */
export async function renderStills(scenes: Scene[], frame: number, scale: number, bgs: string[], take: (pix: ImageData, i: number, b: number) => void, job?: ExportJob) {
  const base = scenes[0], sceneFps = base.anim?.fps ?? 24, { w, h } = outSize(base, scale), cv = document.createElement("canvas"), c2 = document.createElement("canvas"); cv.width = c2.width = w; cv.height = c2.height = h;
  const x2 = c2.getContext("2d", { willReadFrequently: true })!, rd = new Renderer(cv), dirty = { v: false }; rd.showFrame = false; rd.onDirty = () => { dirty.v = true; };
  try {
    for (let i = 0; i < scenes.length && !job?.cancel; i++) for (let b = 0; b < bgs.length; b++) {
      rd.background = bgs[b]; await drawPosed(rd, noRoutes(viewAt({ ...scenes[i], frame: { ...scenes[i].frame, bg: bgs[b] } }, Math.round(frame))), w, h, frame / sceneFps, dirty);
      x2.clearRect(0, 0, w, h); x2.drawImage(cv, 0, 0); take(x2.getImageData(0, 0, w, h), i, b); job?.onProgress?.(i * bgs.length + b + 1, scenes.length * bgs.length);
      if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0));
    }
  } finally { rd.dispose(); }
  return { w, h };
}

// renders every frame and hands its canvas to `take` straight after drawing (the WebGL picture is only readable in the same task)
export async function renderFrames(scene: Scene, o: ExportOpts, job: ExportJob, take: (cv: HTMLCanvasElement, i: number, n: number) => Promise<void> | void) {
  const A = scene.anim, sceneFps = A?.fps ?? 24, { w, h } = outSize(scene, o.scale), n = frameCount(o, sceneFps);
  const cv = document.createElement("canvas"), k = o.fine && Math.max(w, h) * 2 <= 4096 ? 2 : 1; cv.width = w * k; cv.height = h * k;
  const small = k > 1 ? document.createElement("canvas") : null; if (small) { small.width = w; small.height = h; }
  const rd = new Renderer(cv), dirty = { v: false };
  rd.showFrame = false; rd.onDirty = () => { dirty.v = true; };
  try {
    for (let i = 0; i < n && !job.cancel; i++) {
      await drawFrame(rd, scene, srcFrame(i, o.from, sceneFps, o.fps), w * k, h * k, sceneFps, dirty);
      if (small) { const x = small.getContext("2d")!; x.clearRect(0, 0, w, h); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, w, h); }
      await take(small ?? cv, i, n);
      job.onProgress?.(i + 1, n);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));      // keep the window responsive
    }
  } finally { rd.dispose(); }
  return { w, h, n };
}

const pngOf = (cv: HTMLCanvasElement) => new Promise<Uint8Array>((res, rej) => {
  // copy first (synchronously): the WebGL canvas is cleared after this task
  const c2 = document.createElement("canvas"); c2.width = cv.width; c2.height = cv.height; c2.getContext("2d")!.drawImage(cv, 0, 0);
  c2.toBlob((b) => (b ? b.arrayBuffer().then((a) => res(new Uint8Array(a))) : rej(new Error("PNG encode failed"))), "image/png");
});

export const frameName = (i: number) => "frame_" + String(i + 1).padStart(4, "0") + ".png";

// PNG sequence: each frame's file in order
export async function exportPNGs(scene: Scene, o: ExportOpts, job: ExportJob) {
  const out: { name: string; data: Uint8Array }[] = [];
  await renderFrames(scene, o, job, async (cv, i) => { out.push({ name: frameName(i), data: await pngOf(cv) }); });
  return out;
}

// video: WebM (VP9) or MP4 (H.264), encoded frame by frame so the timing is exact (not real time)
export async function exportVideo(scene: Scene, o: ExportOpts, job: ExportJob): Promise<Blob> {
  if (!videoSupported()) throw new Error("This system has no built-in video encoder: export a PNG sequence instead");
  const { w, h } = outSize(scene, o.scale), mp4 = o.format === "mp4";
  const bitrate = Math.round(Math.min(40e6, Math.max(2e6, w * h * o.fps * 0.12)));
  const codecs = mp4 ? ["avc1.640034", "avc1.4d0034", "avc1.42003e"] : ["vp09.00.41.08", "vp8"];
  let codec = "";
  for (const c of codecs) { try { if ((await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate, framerate: o.fps })).supported) { codec = c; break; } } catch { /* next */ } }
  if (!codec) throw new Error((mp4 ? "MP4 (H.264)" : "WebM") + " encoding is not available here: try " + (mp4 ? "WebM" : "MP4") + " or a PNG sequence");
  // the sound (7d): every clip / Text Motion / card sound in the exported range, mixed to stereo, encoded first, interleaved with the video
  const SRa = 48000, t0 = o.from / sceneFpsOf(scene), dur = (frameCount(o, sceneFpsOf(scene)) / o.fps), events = audioEvents(scene).filter((e) => e.t < t0 + dur);
  let acodec: string | null = null; job.audio = "none";
  if (events.length) {
    const AE = (globalThis as { AudioEncoder?: typeof AudioEncoder }).AudioEncoder;
    for (const c of AE ? (mp4 ? ["mp4a.40.2", "opus"] : ["opus"]) : []) { try { if ((await AE!.isConfigSupported({ codec: c, sampleRate: SRa, numberOfChannels: 2, bitrate: 160000 })).supported) { acodec = c; break; } } catch { /* next */ } }
    job.audio = acodec ? "with" : "unsupported";
  }
  const aq: { c: EncodedAudioChunk; m?: EncodedAudioChunkMetadata }[] = [];
  if (acodec) {
    const A0 = audioOf(scene); for (const e of events) if (e.key.startsWith("file:")) { const id = e.key.slice(5), a = A0.assets?.[id]; if (a) await decodeAsset(id, a.data); }
    const [L, R] = mixEvents(events, (k) => sfxPCM(k) ?? (k.startsWith("file:") ? decoded(k.slice(5)) : null), t0, dur, SRa);
    let aerr: unknown = null; const aenc = new AudioEncoder({ output: (c, m) => aq.push({ c, m }), error: (e) => { aerr = e; } });
    aenc.configure({ codec: acodec, sampleRate: SRa, numberOfChannels: 2, bitrate: 160000 });
    const step = 4800;
    for (let i = 0; i < L.length; i += step) { const n = Math.min(step, L.length - i), d = new Float32Array(n * 2); d.set(L.subarray(i, i + n), 0); d.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: "f32-planar", sampleRate: SRa, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SRa) * 1e6), data: d }); aenc.encode(ad); ad.close(); }
    await aenc.flush(); aenc.close(); if (aerr) { aq.length = 0; acodec = null; job.audio = "unsupported"; }
  }
  const audioCfg = acodec ? { numberOfChannels: 2, sampleRate: SRa } : null;
  let muxer: { addVideoChunk: (c: EncodedVideoChunk, m?: EncodedVideoChunkMetadata) => void; addAudioChunk: (c: EncodedAudioChunk, m?: EncodedAudioChunkMetadata) => void; finalize: () => void; target: { buffer: ArrayBuffer } };
  if (mp4) { const M = await import("mp4-muxer"); muxer = new M.Muxer({ target: new M.ArrayBufferTarget(), video: { codec: "avc", width: w, height: h, frameRate: o.fps }, ...(audioCfg ? { audio: { codec: acodec === "opus" ? "opus" : "aac", ...audioCfg } } : {}), fastStart: "in-memory" }) as never; }
  else { const M = await import("webm-muxer"); muxer = new M.Muxer({ target: new M.ArrayBufferTarget(), video: { codec: codec.startsWith("vp09") ? "V_VP9" : "V_VP8", width: w, height: h, frameRate: o.fps }, ...(audioCfg ? { audio: { codec: "A_OPUS", ...audioCfg } } : {}) }) as never; }
  let ai = 0; const flushAudio = (upTo: number) => { while (ai < aq.length && aq[ai].c.timestamp <= upTo) { muxer.addAudioChunk(aq[ai].c, aq[ai].m); ai++; } };
  let err: unknown = null;
  const enc = new VideoEncoder({ output: (c, m) => { flushAudio(c.timestamp); muxer.addVideoChunk(c, m); }, error: (e) => { err = e; } });
  enc.configure({ codec, width: w, height: h, bitrate, framerate: o.fps, ...(mp4 ? { avc: { format: "avc" } } : {}) } as VideoEncoderConfig);
  const us = 1e6 / o.fps;
  await renderFrames(scene, o, job, async (cv, i) => {
    if (err) throw err;
    const fr = new VideoFrame(cv, { timestamp: Math.round(i * us), duration: Math.round(us) });
    enc.encode(fr, { keyFrame: i % (o.fps * 2) === 0 }); fr.close();
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
  });
  await enc.flush(); enc.close();
  if (err) throw err;
  if (job.cancel) throw new Error("cancelled");
  flushAudio(Infinity);
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: mp4 ? "video/mp4" : "video/webm" });
}

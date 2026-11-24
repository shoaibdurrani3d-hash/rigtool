// Audio playback for the timeline (Web Audio): synced play, short scrub snippets,
// file decoding for the waveform.
import type { AudioLayer, Project } from "../engine/types";

let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let playing: AudioBufferSourceNode[] = [];
let lastScrub = 0;

function ac(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
export function dataUrlBytes(src: string): ArrayBuffer {
  const b64 = src.slice(src.indexOf(",") + 1), bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
export function bufferOf(src: string): Promise<AudioBuffer | null> {
  let b = buffers.get(src);
  if (!b) {
    const c = ac();
    b = c ? c.decodeAudioData(dataUrlBytes(src)).catch(() => null) : Promise.resolve(null);
    buffers.set(src, b);
  }
  return b;
}
// waveform peaks: max |sample| per 1/50 s (all channels)
export function peaksOf(buf: AudioBuffer, perSec = 50): number[] {
  const n = Math.max(1, Math.ceil(buf.duration * perSec)), step = buf.sampleRate / perSec, out = new Array(n).fill(0);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let m = 0;
      const a = Math.floor(i * step), e = Math.min(d.length, Math.floor((i + 1) * step));
      for (let j = a; j < e; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
      if (m > out[i]) out[i] = m;
    }
  }
  return out.map((v) => Math.round(v * 1000) / 1000);
}
const layers = (p: Project) => p.layers.filter((l): l is AudioLayer => l.kind === "audio" && l.visible);

export function stopAudio() {
  for (const s of playing) { try { s.stop(); } catch { /* already stopped */ } }
  playing = [];
}
// start every audio layer from timeline time t
export async function playAudio(p: Project, t: number) {
  stopAudio();
  if (!layers(p).length) return;              // no sound in the scene: don't start the audio engine
  const c = ac();
  if (!c) return;
  const when = c.currentTime + 0.03;
  for (const l of layers(p)) {
    const buf = await bufferOf(l.src);
    if (!buf) continue;
    const local = t - l.start;
    if (local >= l.dur) continue;
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; g.gain.value = l.volume;
    src.connect(g).connect(c.destination);
    const delay = Math.max(0, -local);
    src.start(when + delay, l.offset + Math.max(0, local), l.dur - Math.max(0, local));
    playing.push(src);
  }
}
// a short snippet while scrubbing (like After Effects' audio scrub)
export async function scrubAudio(p: Project, t: number) {
  const now = performance.now();
  if (now - lastScrub < 70) return;
  lastScrub = now;
  if (!layers(p).length) return;
  const c = ac();
  if (!c) return;
  for (const l of layers(p)) {
    const local = t - l.start;
    if (local < 0 || local >= l.dur) continue;
    const buf = await bufferOf(l.src);
    if (!buf) continue;
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; g.gain.value = l.volume * 0.8;
    src.connect(g).connect(c.destination);
    src.start(c.currentTime, l.offset + local, 0.08);
  }
}

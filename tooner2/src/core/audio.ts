// Sound (owner round 7 phase 7d): sound clips on the timeline (a built-in effect or an imported file, on the voice / music / effects track,
// with start frame, volume, fade in / out, trim, length) + the sounds that Text Motion blocks and cards carry (on their own timing, e.g. a
// pop when a card lands, a key click per typed letter, a tick per checklist item). audioEvents() lists everything that plays; mixEvents()
// mixes them to stereo samples (export); the app plays the same list with WebAudio.
import type { Scene } from "./types";
import { sfxSamples, SR } from "./sfx";
import { tmOf, layoutTM, unitIndex, type TMSpec } from "./textmotion";
import { cardOf } from "./cards";
import { EMOS, captionsGroup, captionsOf, emoEvents } from "./captions";

export type Track = "voice" | "music" | "sfx";
export interface AudioClip { id: string; name: string; kind: "sfx" | "file"; sfx?: string; asset?: string; track: Track; at: number; vol: number; fadeIn: number; fadeOut: number; trim: number; len?: number; mute?: boolean }
export interface SceneAudio { clips: AudioClip[]; assets?: Record<string, { name: string; data: string }>; master?: number; mute?: Partial<Record<Track, boolean>> }
// one sound that plays: start (s), the samples' key ("sfx:id" / "file:asset"), volume, fades (s), offset into the samples and length (s)
export interface AudioEvent { t: number; key: string; vol: number; fadeIn: number; fadeOut: number; trim: number; len?: number; clip?: string }
export const audioOf = (s: Scene): SceneAudio => (s.audio as SceneAudio | undefined) ?? { clips: [] };

// Text Motion / card sounds (their own timing)
export interface TMSound { sfx: string | null; each: boolean; vol: number }      // each = one per letter / word / line as it comes in
function tmEvents(spec: TMSpec, fps: number, out: AudioEvent[], m = 1) {
  const so = spec.sound; if (!so?.sfx) return;
  const n = unitIndex(layoutTM(spec).units).n, a = spec.anim;
  if (!so.each) { out.push({ t: a.at / fps, key: "sfx:" + so.sfx, vol: so.vol * m, fadeIn: 0, fadeOut: 0, trim: 0 }); return; }
  const span = Math.min(n, 200);      // at most 200 clicks
  for (let i = 0; i < span; i++) out.push({ t: (a.at + i * a.stagger) / fps, key: "sfx:" + so.sfx, vol: so.vol * 0.8 * m, fadeIn: 0, fadeOut: 0, trim: 0 });
}
export interface CardSound { sfx: string | null; items: string | null; vol: number }
export function audioEvents(s: Scene): AudioEvent[] {
  const A = audioOf(s), fps = s.anim?.fps ?? 24, out: AudioEvent[] = [], master = A.master ?? 1;
  for (const c of A.clips) {
    if (c.mute || A.mute?.[c.track]) continue;
    const key = c.kind === "sfx" ? "sfx:" + c.sfx : "file:" + c.asset;
    out.push({ t: c.at / fps, key, vol: c.vol * master, fadeIn: c.fadeIn / fps, fadeOut: c.fadeOut / fps, trim: c.trim, len: c.len, clip: c.id });
  }
  if (!A.mute?.sfx) for (const n of Object.values(s.nodes)) {
    if (!n.visible) continue;
    const tm = tmOf(n); if (tm) tmEvents(tm, fps, out, master);
    const cd = cardOf(n);
    if (cd?.sound) {
      const a = cd.anim, t0 = a.at + Math.round(a.inDur * 0.6);
      if (cd.sound.sfx) out.push({ t: a.at / fps, key: "sfx:" + cd.sound.sfx, vol: cd.sound.vol * master, fadeIn: 0, fadeOut: 0, trim: 0 });
      if (cd.sound.items) cd.items.forEach((_, i) => out.push({ t: (t0 + 10 + i * a.stagger) / fps, key: "sfx:" + cd.sound!.items, vol: cd.sound!.vol * 0.9 * master, fadeIn: 0, fadeOut: 0, trim: 0 }));
    }
  }
  const cg = captionsGroup(s), cs = cg ? captionsOf(cg) : null;      // caption emotions: their sound when the tagged words are said
  if (cs && cg!.visible && cs.fx.sound && !A.mute?.sfx) for (const e of emoEvents(cs)) { const E = EMOS.find((q) => q.v === e.emo); if (E) out.push({ t: e.t, key: "sfx:" + E.sfx, vol: 0.6 * cs.fx.strength * master, fadeIn: 0, fadeOut: 0, trim: 0 }); }
  return out.sort((a, b) => a.t - b.t);
}
// samples for a key: built-in effects are synthesised; files come from `files` (decoded elsewhere)
export type PCM = { ch: Float32Array[]; sr: number };
export const sfxPCM = (key: string): PCM | null => (key.startsWith("sfx:") ? { ch: [sfxSamples(key.slice(4))], sr: SR } : null);
export const durationOf = (p: PCM) => p.ch[0].length / p.sr;
// mix events into stereo samples for [start, start + dur) seconds at sample rate sr
export function mixEvents(events: AudioEvent[], pcm: (key: string) => PCM | null, start: number, dur: number, sr = SR): [Float32Array, Float32Array] {
  const N = Math.max(1, Math.round(dur * sr)), L = new Float32Array(N), R = new Float32Array(N);
  for (const e of events) {
    const p = pcm(e.key); if (!p) continue;
    const full = durationOf(p) - e.trim, len = Math.max(0, Math.min(full, e.len ?? full)); if (len <= 0) continue;
    const i0 = Math.max(0, Math.floor((e.t - start) * sr)), i1 = Math.min(N, Math.ceil((e.t + len - start) * sr));
    for (let i = i0; i < i1; i++) {
      const tt = (i / sr + start) - e.t; if (tt < 0 || tt >= len) continue;
      const pos = (tt + e.trim) * p.sr, j = Math.floor(pos), fr = pos - j;
      const g = e.vol * (e.fadeIn > 0 ? Math.min(1, tt / e.fadeIn) : 1) * (e.fadeOut > 0 ? Math.min(1, (len - tt) / e.fadeOut) : 1);
      const sl = (c: Float32Array) => (c[j] ?? 0) * (1 - fr) + (c[j + 1] ?? 0) * fr;
      L[i] += sl(p.ch[0]) * g; R[i] += sl(p.ch[1] ?? p.ch[0]) * g;
    }
  }
  for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i]); R[i] = Math.tanh(R[i]); }      // a soft limiter: loud stacks never crackle
  return [L, R];
}
// peaks for drawing a waveform (n points, 0..1)
export function peaks(p: PCM, n: number, trim = 0, len?: number): number[] {
  const c = p.ch[0], a = Math.floor(trim * p.sr), b = Math.min(c.length, len !== undefined ? a + Math.floor(len * p.sr) : c.length), out: number[] = [];
  const step = Math.max(1, (b - a) / n);
  for (let k = 0; k < n; k++) { let m = 0; const s0 = Math.floor(a + k * step), s1 = Math.min(b, Math.floor(a + (k + 1) * step)); for (let i = s0; i < s1; i++) m = Math.max(m, Math.abs(c[i])); out.push(m); }
  return out;
}
let cid = 0;
export const newClipId = () => "au" + Date.now().toString(36) + (cid++).toString(36);

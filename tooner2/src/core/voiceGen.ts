// F9 (owner 2026-12-13: "continue with microphone recording and text-to-speech"; Cartoon Animator's Create Script: Record a voice with the
// microphone, or type the words and a Text-to-Speech voice says them - either way the voice lands on the character's Voice track and the
// Lips are keyed from it). Here: a WAV writer (a recording / a spoken text becomes an ordinary voice clip), lips from the TEXT timed to the
// sound (a computer voice says exactly the typed words, so the mouth shapes come from the words and the sound only tells when), and the
// built-in voice: a small formant synthesizer (a buzz through three vowel resonances, hiss for s / f / sh, a stop for p / t / k) that works
// everywhere and knows exactly when it says each sound.
import { linkVoice, lipsFromNames, textToVisemes } from "./lips";
import { audioOf, newClipId, type AudioClip } from "./audio";
import type { Id, Scene } from "./types";

// ---- WAV (16-bit PCM, mono) ----
export function encodeWav(x: Float32Array, sr: number): Uint8Array {
  const n = x.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, x[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Uint8Array(b);
}
export function bytesToDataUrl(bytes: Uint8Array, mime = "audio/wav"): string {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,` + btoa(s);
}
// leading / trailing quiet cut off (a recording starts with the click and the breath), keeping `pad` seconds
export function trimSilence(x: Float32Array, sr: number, pad = 0.12): Float32Array {
  const win = Math.max(1, Math.round(sr * 0.02)), lv: number[] = []; for (let i = 0; i < x.length; i += win) { let e = 0; const b = Math.min(x.length, i + win); for (let j = i; j < b; j++) e += x[j] * x[j]; lv.push(Math.sqrt(e / Math.max(1, b - i))); }
  const mx = Math.max(1e-6, ...lv), on = lv.map((q) => q > mx * 0.08), a = on.indexOf(true), z = on.lastIndexOf(true); if (a < 0) return x;
  return x.slice(Math.max(0, a * win - Math.round(pad * sr)), Math.min(x.length, (z + 1) * win + Math.round(pad * sr)));
}

// ---- lips from the text, timed to the sound ----
// the sound's speech runs (frames), split where it is quiet for `gap` frames or more
export function speechRuns(x: Float32Array, sr: number, fps: number, gap = 4): [number, number][] {
  const per = sr / fps, n = Math.ceil(x.length / per), e: number[] = [];
  for (let f = 0; f < n; f++) { let s = 0; const a = Math.floor(f * per), b = Math.min(x.length, Math.floor((f + 1) * per)); for (let i = a; i < b; i++) s += x[i] * x[i]; e.push(Math.sqrt(s / Math.max(1, b - a))); }
  const mx = Math.max(1e-6, ...e), on = e.map((q) => q > mx * 0.1), runs: [number, number][] = []; let a = -1, quiet = 0;
  for (let f = 0; f <= n; f++) { const v = f < n && on[f]; if (v) { if (a < 0) a = f; quiet = 0; } else if (a >= 0) { quiet++; if (quiet >= gap || f === n) { runs.push([a, f - quiet + 1]); a = -1; quiet = 0; } } }
  return runs;
}
const stretch = (seq: string[], n: number): string[] => (n <= 0 ? [] : Array.from({ length: n }, (_, i) => seq[Math.min(seq.length - 1, Math.floor((i / n) * seq.length))] ?? "None"));
// the phrases of the text (split at . , ! ? ; :) laid over the sound's speech runs in order: each phrase's mouth shapes stretched over its run
// (more phrases than runs: the leftover phrases share the last run; more runs than phrases: runs are joined by length); quiet = None
export function textTimedVisemes(text: string, x: Float32Array, sr: number, fps: number): string[] {
  const n = Math.ceil(x.length / (sr / fps)), out: string[] = new Array(n).fill("None"); let runs = speechRuns(x, sr, fps);
  const phrases = text.split(/[.,!?;:\n]+/).map((q) => q.trim()).filter(Boolean); if (!runs.length || !phrases.length) return out;
  while (runs.length > phrases.length) { let k = 0, best = 1e9; for (let i = 0; i + 1 < runs.length; i++) { const g = runs[i + 1][0] - runs[i][1]; if (g < best) { best = g; k = i; } } runs = [...runs.slice(0, k), [runs[k][0], runs[k + 1][1]], ...runs.slice(k + 2)]; }
  const groups: string[][] = runs.map(() => []); phrases.forEach((p, i) => groups[Math.min(i, runs.length - 1)].push(p));
  runs.forEach(([a, b], i) => { const seq = textToVisemes(groups[i].join(" "), 3).filter((v) => v !== "None"); stretch(seq.length ? seq : ["AEI"], b - a).forEach((v, k) => { out[a + k] = v; }); });
  return out;
}

// ---- the built-in voice (a formant synthesizer) ----
type Unit = { kind: "v" | "n" | "f" | "s" | "p"; f: [number, number, number]; dur: number; vis: string; noise?: number; voiced?: boolean };
const V = (f1: number, f2: number, f3: number, vis: string, dur = 0.11): Unit => ({ kind: "v", f: [f1, f2, f3], dur, vis });
const VOW: Record<string, Unit> = { a: V(730, 1090, 2440, "AEI"), e: V(530, 1840, 2480, "AEI"), i: V(390, 1990, 2550, "AEI"), o: V(570, 840, 2410, "O"), u: V(440, 1020, 2240, "U"), y: V(270, 2290, 3010, "EE", 0.08),
  ee: V(270, 2290, 3010, "EE", 0.14), oo: V(300, 870, 2240, "U", 0.14), ou: V(450, 900, 2300, "O", 0.14), ai: V(660, 1700, 2500, "AEI", 0.15), ay: V(600, 1900, 2500, "AEI", 0.15), ea: V(300, 2200, 2900, "EE", 0.14), ow: V(570, 840, 2410, "O", 0.14) };
const C = (kind: Unit["kind"], f: [number, number, number], vis: string, dur: number, noise?: number, voiced?: boolean): Unit => ({ kind, f, dur, vis, noise, voiced });
const CON: Record<string, Unit> = {
  m: C("n", [250, 1000, 2200], "BMP", 0.07), n: C("n", [250, 1500, 2500], "N", 0.06), ng: C("n", [250, 2000, 2700], "N", 0.07), l: C("n", [360, 1300, 2500], "L", 0.06), r: C("n", [420, 1300, 1600], "CDGKNRSTXYZ", 0.06), w: C("n", [300, 610, 2200], "QW", 0.06),
  s: C("f", [0, 0, 0], "CDGKNRSTXYZ", 0.09, 6000), z: C("f", [0, 0, 0], "CDGKNRSTXYZ", 0.08, 5500, true), sh: C("f", [0, 0, 0], "CHJSH", 0.1, 2800), ch: C("f", [0, 0, 0], "CHJSH", 0.09, 3200), j: C("f", [0, 0, 0], "CHJSH", 0.08, 2600, true),
  f: C("f", [0, 0, 0], "FV", 0.08, 4500), v: C("f", [0, 0, 0], "FV", 0.07, 4000, true), th: C("f", [0, 0, 0], "TH", 0.08, 4200), h: C("f", [0, 0, 0], "CDGKNRSTXYZ", 0.05, 1500),
  p: C("p", [0, 0, 0], "BMP", 0.07, 1000), b: C("p", [0, 0, 0], "BMP", 0.06, 800, true), t: C("p", [0, 0, 0], "CDGKNRSTXYZ", 0.06, 4000), d: C("p", [0, 0, 0], "CDGKNRSTXYZ", 0.05, 3000, true),
  k: C("p", [0, 0, 0], "CDGKNRSTXYZ", 0.07, 2000), c: C("p", [0, 0, 0], "CDGKNRSTXYZ", 0.07, 2000), g: C("p", [0, 0, 0], "CDGKNRSTXYZ", 0.06, 1800, true), q: C("p", [0, 0, 0], "QW", 0.07, 2000), x: C("f", [0, 0, 0], "CDGKNRSTXYZ", 0.1, 5000),
};
const PAUSE = (dur: number): Unit => ({ kind: "s", f: [0, 0, 0], dur, vis: "None" });
// letters -> sounds (a simple English reading: two-letter sounds first; a silent final e)
export function textUnits(text: string): Unit[] {
  const t = text.toLowerCase().replace(/[^a-z.,!?;:'\s-]/g, " "), out: Unit[] = [];
  for (let i = 0; i < t.length; i++) {
    const c = t[i], d = t.slice(i, i + 2), next = t[i + 1] ?? " ";
    if (/[.!?;:]/.test(c)) { out.push(PAUSE(0.32)); continue; } if (c === ",") { out.push(PAUSE(0.2)); continue; }
    if (/\s|-/.test(c)) { if (out.length && out[out.length - 1].kind !== "s") out.push(PAUSE(0.05)); continue; } if (c === "'") continue;
    if (c === "e" && /[\s.,!?;:]/.test(next) && i > 0 && /[a-z]/.test(t[i - 1]) && !/[aeiou]/.test(t[i - 1]) && i > 1 && /[a-z]/.test(t[i - 2])) continue;      // silent final e
    if (VOW[d]) { out.push(VOW[d]); i++; continue; } if (CON[d]) { out.push(CON[d]); i++; continue; }
    if (VOW[c]) out.push(VOW[c]); else if (CON[c]) out.push(CON[c]);
  }
  return out;
}
export interface Spoken { samples: Float32Array; sr: number; visemes: string[] }
// say the text: pitch (Hz, the voice's middle), rate (1 = normal, 1.3 = faster); a question rises at its end
export function speakBuiltIn(text: string, fps: number, o: { pitch?: number; rate?: number; volume?: number; flat?: boolean } = {}): Spoken {
  const sr = 22050, pitch = o.pitch ?? 120, rate = Math.max(0.4, Math.min(2.5, o.rate ?? 1)), vol = Math.max(0, Math.min(1, o.volume ?? 0.9));
  const units = [PAUSE(0.08), ...textUnits(text), PAUSE(0.12)], durs = units.map((u) => u.dur / rate), total = durs.reduce((a, b) => a + b, 0), n = Math.ceil(total * sr);
  const y = new Float32Array(n), q = /\?\s*$/.test(text.trim()); let ph = 0, seed = 12345, t0 = 0;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  const res = [0, 1, 2].map(() => ({ y1: 0, y2: 0 })), nz = { y1: 0, y2: 0 }, cur: [number, number, number] = [500, 1500, 2500];
  const reso = (st: { y1: number; y2: number }, x: number, F: number, BW: number) => { const r = Math.exp((-Math.PI * BW) / sr), c = -r * r, b = 2 * r * Math.cos((2 * Math.PI * F) / sr), a = 1 - b - c, v = a * x + b * st.y1 + c * st.y2; st.y2 = st.y1; st.y1 = v; return v; };
  let gv = 0, gn = 0, fn = 3000;      // the voiced / hiss loudness and the hiss's pitch, gliding (no clicks between sounds)
  units.forEach((u, k) => {
    const a = Math.floor(t0 * sr), b = Math.min(n, Math.floor((t0 + durs[k]) * sr)), L = Math.max(1, b - a);
    for (let i = a; i < b; i++) {
      const tt = i / sr, prog = tt / total, f0 = o.flat ? pitch : pitch * (1.08 - 0.18 * prog + (q && prog > 0.8 ? (prog - 0.8) * 2.2 : 0)) * (1 + 0.015 * Math.sin(tt * 2 * Math.PI * 5));
      ph += f0 / sr; if (ph >= 1) ph -= 1; const glot = (ph < 0.6 ? Math.sin((ph / 0.6) * Math.PI) : 0) - 0.38;      // a soft pulse per period
      const burst = u.kind === "p" && (i - a) / L > 0.62;
      const tv = u.kind === "v" ? 1 : u.kind === "n" ? 0.45 : (u.kind === "f" || burst) && u.voiced ? 0.25 : 0;
      const tn = u.kind === "f" ? (u.noise! > 5000 ? 0.9 : u.noise! < 2000 ? 0.35 : 0.6) : burst ? 1.2 : 0;
      gv += (tv - gv) * 0.003; gn += (tn - gn) * (tn > gn ? 0.006 : 0.003); if (u.noise) fn += (u.noise - fn) * 0.01;
      if (u.kind === "v" || u.kind === "n") for (let j = 0; j < 3; j++) cur[j] += (u.f[j] - cur[j]) * 0.0025;
      const voiced = reso(res[0], glot, cur[0], 90) + reso(res[1], glot, cur[1], 110) * 0.55 + reso(res[2], glot, cur[2], 170) * 0.28, hiss = reso(nz, rnd(), fn, fn * 0.35);
      y[i] = (voiced * gv + hiss * gn * 1.6) * vol * 0.5;
    }
    t0 += durs[k];
  });
  let mx = 1e-6; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(y[i])); const g = (0.8 * vol) / mx; for (let i = 0; i < n; i++) y[i] *= g;
  // the mouth shapes per frame: the sound playing in the middle of each frame
  const nf = Math.ceil(total * fps), vis: string[] = []; let k = 0, acc = durs[0];
  for (let f = 0; f < nf; f++) { const tm = (f + 0.5) / fps; while (k < units.length - 1 && tm > acc) { k++; acc += durs[k]; } vis.push(units[k].vis); }
  for (let f = 1; f < nf - 1; f++) if (vis[f - 1] === vis[f + 1] && vis[f] !== vis[f - 1] && vis[f] !== "BMP") vis[f] = vis[f - 1];      // one-frame flickers out
  return { samples: y, sr, visemes: vis };
}
// the built-in voices (pitch + speed)
export const BUILTIN_VOICES: { id: string; name: string; pitch: number; flat?: boolean }[] = [
  { id: "builtin:man", name: "Built-in: man", pitch: 110 }, { id: "builtin:woman", name: "Built-in: woman", pitch: 205 }, { id: "builtin:kid", name: "Built-in: kid", pitch: 280 }, { id: "builtin:robot", name: "Built-in: robot", pitch: 95, flat: true },
];

// the voice clip (on the Audio voice track, its WAV kept in the scene) + its Lips keys from frame `at`, linked as the character's voice
export function withVoice(s0: Scene, charId: Id, name: string, wav: Uint8Array, at: number, lips: string[]): { scene: Scene; clip: string; asset: string; data: string } {
  const A0 = audioOf(s0), asset = "a" + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36), data = bytesToDataUrl(wav);
  const c: AudioClip = { id: newClipId(), name, kind: "file", asset, track: "voice", at, vol: 1, fadeIn: 0, fadeOut: 0, trim: 0 };
  const s: Scene = { ...s0, audio: { ...A0, assets: { ...(A0.assets ?? {}), [asset]: { name: name.replace(/[^\w\- ]+/g, "").trim() + ".wav", data } }, clips: [...A0.clips, c] } };
  return { scene: linkVoice(lipsFromNames(s, charId, lips, at), charId, { clip: c.id, at, len: lips.length }), clip: c.id, asset, data };
}

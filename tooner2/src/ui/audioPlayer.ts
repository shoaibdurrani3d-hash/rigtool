// Plays the scene's sounds while the timeline plays (WebAudio): every sound from audioEvents() is scheduled from the playhead on; pause /
// a jump back (loop, seek) stops and re-schedules. Also previews one sound (the + sound list).
import { audioEvents, audioOf, durationOf, sfxPCM, type PCM } from "../core/audio";
import { decodeAsset, decoded } from "../render/audioDecode";
import type { Scene } from "../core/types";
import { useApp } from "./store";

let ctx: AudioContext | null = null;
const buffers = new Map<string, AudioBuffer>(); let live: AudioBufferSourceNode[] = [];
const ac = () => { if (!ctx) { const C = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext; if (!C) return null; ctx = new C(); } if (ctx.state === "suspended") void ctx.resume(); return ctx; };
export function pcmFor(s: Scene, key: string): PCM | null {
  const p = sfxPCM(key); if (p) return p;
  if (key.startsWith("file:")) { const id = key.slice(5), a = audioOf(s).assets?.[id]; if (!a) return null; const d = decoded(id); if (!d) void decodeAsset(id, a.data); return d; }
  return null;
}
function bufferOf(c: AudioContext, key: string, p: PCM): AudioBuffer { let b = buffers.get(key); if (!b) { b = c.createBuffer(p.ch.length, p.ch[0].length, p.sr); p.ch.forEach((d, i) => b!.copyToChannel(d as Float32Array<ArrayBuffer>, i)); buffers.set(key, b); } return b; }
export function stopAll() { for (const s of live) { try { s.stop(); } catch { /* done */ } } live = []; }
// schedule everything from second `from` on
export function playFrom(s: Scene, from: number) {
  stopAll(); const c = ac(); if (!c) return; const now = c.currentTime + 0.03;
  for (const e of audioEvents(s)) {
    const p = pcmFor(s, e.key); if (!p) continue;
    const full = durationOf(p) - e.trim, len = Math.max(0, Math.min(full, e.len ?? full)); if (e.t + len <= from) continue;
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = bufferOf(c, e.key, p); src.connect(g); g.connect(c.destination);
    const into = Math.max(0, from - e.t), when = now + Math.max(0, e.t - from), rest = len - into;
    const at = (tt: number) => e.vol * (e.fadeIn > 0 ? Math.min(1, tt / e.fadeIn) : 1) * (e.fadeOut > 0 ? Math.min(1, (len - tt) / e.fadeOut) : 1);
    g.gain.setValueAtTime(at(into), when);
    if (e.fadeIn > into) g.gain.linearRampToValueAtTime(e.vol, when + (e.fadeIn - into));
    if (e.fadeOut > 0) { const fs = Math.max(into, len - e.fadeOut); g.gain.setValueAtTime(at(fs), when + (fs - into)); g.gain.linearRampToValueAtTime(0, when + rest); }
    src.start(when, e.trim + into, rest); live.push(src);
  }
}
export function preview(s: Scene, key: string) { const c = ac(), p = pcmFor(s, key); if (!c || !p) return; const src = c.createBufferSource(); src.buffer = bufferOf(c, key, p); src.connect(c.destination); src.start(); }
// follow the timeline: play / pause / loop / seek while playing
export function installAudioSync(): () => void {
  let last = -1;
  return useApp.subscribe((st, prev) => {
    const A = st.doc.scene.anim, fps = A?.fps ?? 24;
    if (st.playing && st.timeline && (!prev.playing || st.frame < last - 1 || (prev.frame !== st.frame && Math.abs(st.frame - last) > 3))) playFrom(st.doc.scene, st.frame / fps);
    else if (!st.playing && prev.playing) stopAll();
    if (st.playing) last = st.frame;
  });
}

// F9 (owner 2026-12-13: "continue with microphone recording and text-to-speech"; Cartoon Animator's Create Script: Record / TTS - the
// voice goes on the character's Voice track at the playhead and its Lips are keyed at once). In the 👄 Voice & Lips window:
// 🎙 Record voice (the microphone; a level meter; optionally the timeline plays while you talk; the quiet start / end trimmed) and
// 🗣 Text to speech (the Windows voices in the desktop app, plus the Built-in voices everywhere; speed, volume; ▶ Listen first).
// Either way: one undo step = the voice clip + its Lips keys (a recording: lips from the sound; a spoken text: lips from the words, timed
// to the sound - the Built-in voice knows exactly when it says each sound).
import { create } from "zustand";
import { useEffect } from "react";
import type { Id } from "../core/types";
import { useApp } from "./store";
import { audioOf } from "../core/audio";
import { decodeAsset } from "../render/audioDecode";
import { visemesFromAudio } from "../core/face";
import { BUILTIN_VOICES, encodeWav, speakBuiltIn, textTimedVisemes, trimSilence, withVoice } from "../core/voiceGen";
import { isDesktop, ttsSpeak, ttsVoices, type SysVoice } from "../platform";

const S = () => useApp.getState(), say = (m: string) => S().say(m);
interface VT { rec: "" | "rec" | "busy"; level: number; secs: number; playTl: boolean; trim: boolean; text: string; voice: string; speed: number; vol: number; sys: SysVoice[] | null; tts: "" | "busy" | "play"; set: (p: Partial<VT>) => void }
export const useVT = create<VT>((set) => ({ rec: "", level: 0, secs: 0, playTl: false, trim: true, text: "Hi! I'm Ben. Do you want to play a game?", voice: "", speed: 0, vol: 90, sys: null, tts: "", set: (p) => set(p) }));
const U = () => useVT.getState();

// the voice clip + its lips at frame `at`, one undo step
export function addVoice(charId: Id, name: string, wav: Uint8Array, at: number, lips: string[], label: string): string {
  const r = withVoice(S().doc.scene, charId, name, wav, at, lips);
  void decodeAsset(r.asset, r.data); S().setScene(r.scene, label); S().setFrame(S().frame); return r.clip;
}
// any audio bytes -> mono samples at `sr` (the browser's decoder, resampled)
async function toMono(bytes: ArrayBuffer, sr = 22050): Promise<Float32Array> {
  const ac = new AudioContext(), b = await ac.decodeAudioData(bytes.slice(0)); void ac.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(b.duration * sr)), sr), src = off.createBufferSource(); src.buffer = b; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}

// ---- 🎙 Record ----
let R: { stream: MediaStream; mr: MediaRecorder; chunks: Blob[]; ctx: AudioContext; raf: number; t0: number; at: number; char: Id } | null = null;
export async function startRecording(charId: Id) {
  if (R || U().rec) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { say("No microphone here (this browser cannot record)"); return; }
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { const n = (e as Error).name; say("🎙 The microphone could not be opened: " + (n === "NotAllowedError" ? "access was refused - allow the microphone for Tooner 2 (Windows Settings › Privacy & security › Microphone)" : n === "NotFoundError" ? "no microphone is connected" : (e as Error).message)); return; }
  const mr = new MediaRecorder(stream), chunks: Blob[] = [], ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
  mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); }; mr.start(200);
  const buf = new Float32Array(an.fftSize), t0 = performance.now();
  const tick = () => { an.getFloatTimeDomainData(buf); let e = 0; for (const x of buf) e += x * x; U().set({ level: Math.min(1, Math.sqrt(e / buf.length) * 4), secs: (performance.now() - t0) / 1000 }); if (R) R.raf = requestAnimationFrame(tick); };
  R = { stream, mr, chunks, ctx, raf: requestAnimationFrame(tick), t0, at: S().frame, char: charId }; U().set({ rec: "rec", secs: 0 });
  if (U().playTl) useApp.setState({ timeline: true, playing: true });      // (the playhead only moves with the timeline open)
  say("🎙 Recording from frame " + R.at + ": talk now - ■ Stop (or Esc) when you are done");
}
export async function stopRecording(keep = true) {
  const r = R; if (!r) return; R = null; cancelAnimationFrame(r.raf); U().set({ rec: "busy", level: 0 });
  if (U().playTl) useApp.setState({ playing: false });
  await new Promise<void>((res) => { r.mr.onstop = () => res(); try { r.mr.stop(); } catch { res(); } });
  r.stream.getTracks().forEach((t) => t.stop()); void r.ctx.close();
  try {
    if (!keep || !r.chunks.length) return;
    let x = await toMono(await new Blob(r.chunks, { type: r.mr.mimeType }).arrayBuffer()); const sr = 22050; if (U().trim) x = trimSilence(x, sr);
    const fps = S().doc.scene.anim?.fps ?? 24, lips = visemesFromAudio(x, sr, fps), n = audioOf(S().doc.scene).clips.filter((c) => c.name.startsWith("Recording")).length + 1;
    addVoice(r.char, "Recording " + n, encodeWav(x, sr), r.at, lips, "🎙 Record voice");
    say(`🎙 "Recording ${n}" (${(x.length / sr).toFixed(1)} s) is the voice from frame ${r.at}; its lips are keyed - ▶ play to watch`);
  } catch (e) { say("🎙 The recording could not be read: " + (e as Error).message); }
  finally { U().set({ rec: "" }); }
}
if (typeof window !== "undefined") window.addEventListener("keydown", (e) => { if (e.key === "Escape" && R) { e.preventDefault(); e.stopImmediatePropagation(); void stopRecording(true); } }, true);

// ---- 🗣 Text to speech ----
const sysId = (v: SysVoice) => "sys:" + v.name;
export const voiceList = (sys: SysVoice[] | null) => [...(sys ?? []).map((v) => ({ id: sysId(v), name: `${v.name}${v.gender ? " · " + v.gender : ""}` })), ...BUILTIN_VOICES.map((v) => ({ id: v.id, name: v.name }))];
const voiceNow = () => { const u = U(), l = voiceList(u.sys); return l.some((q) => q.id === u.voice) ? u.voice : l[0].id; };
let cache: { key: string; wav: Uint8Array; lips: string[] } | null = null;
// say the text: WAV bytes + the mouth shapes per frame
export async function speak(text: string, voice = voiceNow(), speed = U().speed, vol = U().vol): Promise<{ wav: Uint8Array; lips: string[] }> {
  const fps = S().doc.scene.anim?.fps ?? 24, key = [text, voice, speed, vol, fps].join("|"); if (cache?.key === key) return cache;
  let wav: Uint8Array, lips: string[];
  const bi = BUILTIN_VOICES.find((q) => q.id === voice);
  if (bi) { const sp = speakBuiltIn(text, fps, { pitch: bi.pitch, flat: bi.flat, rate: Math.pow(1.15, speed), volume: vol / 100 }); wav = encodeWav(sp.samples, sp.sr); lips = sp.visemes; }
  else { wav = await ttsSpeak(text, voice.slice(4), speed * 2, vol); const x = await toMono(wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer); lips = textTimedVisemes(text, x, 22050, fps); }
  cache = { key, wav, lips }; return cache;
}
let playing: { src: AudioBufferSourceNode; ctx: AudioContext } | null = null;
export function stopListen() { if (playing) { try { playing.src.stop(); } catch { /* ended */ } void playing.ctx.close(); playing = null; } if (U().tts === "play") U().set({ tts: "" }); }
export async function listen(text: string) {
  if (U().tts === "play") { stopListen(); return; } if (!text.trim()) return;
  U().set({ tts: "busy" });
  try { const { wav } = await speak(text), ctx = new AudioContext(), b = await ctx.decodeAudioData(wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination);
    src.onended = () => stopListen(); playing = { src, ctx }; src.start(); U().set({ tts: "play" }); }
  catch (e) { U().set({ tts: "" }); say("🗣 The voice could not speak: " + (e as Error).message); }
}
export async function sayIt(charId: Id, text: string) {
  if (!text.trim()) { say("Type what the character says first"); return; } stopListen(); U().set({ tts: "busy" });
  try { const { wav, lips } = await speak(text), at = S().frame, short = text.trim().replace(/\s+/g, " "), name = "🗣 " + (short.length > 24 ? short.slice(0, 22) + "…" : short);
    addVoice(charId, name, wav, at, lips, "🗣 Text to speech"); say(`🗣 "${short.slice(0, 40)}" is the voice from frame ${at} (${lips.length} frames); its lips are keyed - ▶ play to watch`); }
  catch (e) { say("🗣 The voice could not speak: " + (e as Error).message); }
  finally { U().set({ tts: "" }); }
}

// the two sections of the 👄 Voice & Lips window
export function VoiceMakers({ charId }: { charId: Id }) {
  const v = useVT(), f = useApp((s) => s.frame), list = voiceList(v.sys), cur = list.some((q) => q.id === v.voice) ? v.voice : list[0].id;
  useEffect(() => { if (U().sys === null) { U().set({ sys: [] }); void ttsVoices().then((l) => U().set({ sys: l })); } return () => { stopListen(); }; }, []);
  return <>
    <div className="fp-h">🎙 Record voice</div>
    <div className="row wrap vt-rec">
      {v.rec === "rec" ? <button className="mini vt-recbtn on" data-vtb="stop" onClick={() => void stopRecording(true)}>■ Stop ({v.secs.toFixed(1)} s)</button>
        : <button className="mini vt-recbtn" data-vtb="rec" disabled={v.rec === "busy"} title="Records the microphone from the playhead; ■ Stop (or Esc) puts it on the character's Voice row and keys the lips" onClick={() => void startRecording(charId)}>{v.rec === "busy" ? "… reading" : `● Record at frame ${f}`}</button>}
      {v.rec === "rec" ? <button className="mini" data-vtb="cancel" title="Stop and throw it away" onClick={() => void stopRecording(false)}>✕ Cancel</button> : null}
</div>
    <div className="vt-meter" data-vt="meter" title="Microphone level (keep it in the yellow; red = too loud)"><i style={{ width: `${Math.round(v.level * 100)}%` }} /></div>
    <label className="h3-chk"><input type="checkbox" data-vt="playtl" checked={v.playTl} onChange={(e) => U().set({ playTl: e.target.checked })} /> Play the timeline while I talk (act to the animation)</label>
    <label className="h3-chk"><input type="checkbox" data-vt="trim" checked={v.trim} onChange={(e) => U().set({ trim: e.target.checked })} /> Trim the quiet start and end</label>
    <div className="fp-h">🗣 Text to speech</div>
    <textarea className="lips-text" data-vt="text" rows={2} value={v.text} onChange={(e) => U().set({ text: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
    <label className="h3-q"><span>Voice</span><select data-vt="voice" value={cur} onChange={(e) => U().set({ voice: e.target.value })}>{list.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
    <label className="h3-q"><span>Speed</span><input type="range" min={-5} max={5} value={v.speed} data-vt="speed" onChange={(e) => U().set({ speed: +e.target.value })} /><b>{v.speed > 0 ? "+" : ""}{v.speed}</b></label>
    <label className="h3-q"><span>Volume</span><input type="range" min={10} max={100} value={v.vol} data-vt="vol" onChange={(e) => U().set({ vol: +e.target.value })} /><b>{v.vol}</b></label>
    <div className="row wrap"><button className="mini" data-vtb="listen" disabled={v.tts === "busy" || !v.text.trim()} onClick={() => void listen(v.text)}>{v.tts === "play" ? "■ Stop" : "▶ Listen"}</button>
      <button className="mini" data-vtb="say" disabled={v.tts === "busy" || !v.text.trim()} title="The voice says it from the playhead: a clip on the character's Voice row + its lips (one undo)" onClick={() => void sayIt(charId, v.text)}>{v.tts === "busy" ? "… speaking" : `🗣 Say it at frame ${f}`}</button></div>
    {isDesktop() && v.sys && !v.sys.length ? <p className="dim">No Windows voices found (Settings › Time & language › Speech adds them); the Built-in voices work.</p> : null}
  </>;
}

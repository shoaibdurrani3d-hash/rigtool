// D3b Webcam Face, the working part (the window is ui/webcamFace.tsx): the camera (off until you turn it on, released when you turn it off
// or close the window), the tracker worker, the character driven live, and recording a take as a facial clip.
import { create } from "zustand";
import type { Id, Scene } from "../core/types";
import { rigOf } from "../core/rig";
import { useApp } from "./store";
import { keyMany, showVals, valNow } from "../core/faceKeys";
import { ensureFx, fxOf } from "../core/faceSetup";
import { ensureMouths } from "../core/faceMouths";
import { addFClip, clipFromFrames, fclipsOf } from "../core/faceClips";
import { reduceKeys } from "../core/motion3d";
import { blendOver, defaultSet, ensureLook, faceVals, keyCount, neutralOf, newDrive, rawOf, reduceClip, step, type Chan, type Raw, type WSet } from "../core/faceTrack";
import { useFP } from "./facePuppet";
import type { TrackMsg } from "../render/faceTrackWorker";

export interface WcUI { cam: "off" | "starting" | "on"; err: string; cams: { id: string; label: string }[]; camId: string; found: boolean; fps: number; points: boolean; set1: WSet; solo: string | null; profile: string; blend: boolean; asClip: boolean; reduce: number; rec: boolean; recF0: number; neutral: number; set: (p: Partial<WcUI>) => void }      // reduce 0..1; neutral = 0..1 while the resting face is read
export const useWC = create<WcUI>((set) => ({ cam: "off", err: "", cams: [], camId: "", found: false, fps: 0, points: true, set1: defaultSet(), solo: null, profile: "", blend: false, asClip: true, reduce: 0.2, rec: false, recF0: 0, neutral: 0, set: (p) => set(p) }));
const U = () => useWC.getState(), S = () => useApp.getState();
// live numbers for the window (read every frame by its canvas and meters: no React re-render per frame)
export const track: { video: HTMLVideoElement | null; lm: Float32Array | null; ch: Chan | null } = { video: null, lm: null, ch: null };

let stream: MediaStream | null = null, worker: Worker | null = null, ready = false, busy = false, ticket = 0, drive = newDrive(), last: Raw | null = null, seenAt = 0, times: number[] = [], neutralList: Raw[] | null = null, neutralT0 = 0;
// the character driven now, and what its values were before (given back when the camera goes off)
let who: Id | null = null, was: Record<string, number> = {}, vals: Record<string, number> = {}, stopRec: (() => void) | null = null;

// ---- the character ----
const setNow = (): WSet => { const u = U(); return u.solo ? { ...u.set1, on: Object.fromEntries(Object.keys(u.set1.on).map((k) => [k, k === u.solo])) as WSet["on"] } : u.set1; };
const back = (s: Scene): Scene => (who && rigOf(s.nodes[who]) && Object.keys(was).length ? showVals(s, who, was) : s);
export function release() { if (who && Object.keys(was).length) { const s = S(); s.preview(back(s.doc.scene)); s.setFrame(s.frame); } who = null; was = {}; vals = {}; }
export function driveChar(id: Id | null) { if (id === who) return; if (U().rec) stopRecord(); release(); who = id; drive = newDrive(); }
// expressions, look sliders and mouth drawings a face needs before it can follow yours (one undo step; nothing to do = no step)
export function prepare(id: Id): boolean {
  const s0 = S().doc.scene, e = ensureFx(s0, id); if (!e.ok) { S().say(e.why ?? "This face cannot be animated yet"); return false; }
  const s1 = ensureMouths(ensureLook(e.scene, id), id); if (s1 !== s0) S().setScene(s1, "Webcam Face: get the face ready", null, true); return true;
}
function show(v: Record<string, number>) {      // live on the canvas, nothing keyed
  const s = S(); if (!who || !rigOf(s.doc.scene.nodes[who])) return; for (const p of Object.keys(v)) if (!(p in was)) was[p] = valNow(s.doc.scene, who, p);
  const gone = Object.keys(was).filter((p) => !(p in v)); let sc = s.doc.scene; if (gone.length) { sc = showVals(sc, who, Object.fromEntries(gone.map((p) => [p, was[p]]))); gone.forEach((p) => delete was[p]); }      // a feature switched off goes back
  s.preview(showVals(sc, who, v));
}

// ---- the tracker's answers ----
function onFace(m: Extract<TrackMsg, { type: "face" }>) {
  busy = false; const now = performance.now(); times.push(now); times = times.filter((t) => now - t < 1000); track.lm = m.lm;
  if (m.bs) {
    last = rawOf(m.bs, m.m); seenAt = now;
    if (neutralList) { neutralList.push(last); const u = Math.min(1, (now - neutralT0) / 1000); if (u >= 1) { const n = neutralOf(neutralList); neutralList = null; drive = newDrive(); U().set({ neutral: 0, set1: { ...U().set1, neutral: n } }); S().say("☺ Neutral face set: this is now the character's resting face"); } else U().set({ neutral: u }); }
    track.ch = step(drive, last, setNow(), now / 1000);
    if (who && fxOf(S().doc.scene, who)) { vals = faceVals(S().doc.scene, who, track.ch, setNow(), drive); if (!U().rec && !S().playing) show(vals); }
  }
  const found = !!m.bs || now - seenAt < 400, fps = times.length; if (found !== U().found || Math.abs(fps - U().fps) > 1) U().set({ found, fps });      // no face: the character holds its last pose
}
export function setNeutral() { if (U().cam !== "on" || neutralList) return; neutralList = []; neutralT0 = performance.now(); U().set({ neutral: 0.01 }); S().say("☺ Look straight into the camera, face relaxed, mouth closed, for one second…"); }

// ---- the camera ----
const why = (e: unknown) => { const n = (e as Error)?.name; return n === "NotAllowedError" ? "Camera access was refused. Allow it for desktop apps in Windows Settings › Privacy & security › Camera, then try again." : n === "NotFoundError" || n === "OverconstrainedError" ? "No camera was found. Plug one in and try again." : n === "NotReadableError" ? "The camera is used by another program. Close it there and try again." : "The camera could not be opened: " + ((e as Error)?.message ?? e); };
async function listCams() { const l = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); U().set({ cams: l.map((d, i) => ({ id: d.deviceId, label: d.label || "Camera " + (i + 1) })) }); }
export async function cameraOn(camId = U().camId) {
  if (U().cam !== "off") return; const my = ++ticket;
  if (!navigator.mediaDevices?.getUserMedia) { U().set({ err: "No camera here." }); return; }
  U().set({ cam: "starting", err: "" }); let got: MediaStream | null = null;
  try {
    got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(camId ? { deviceId: { exact: camId } } : {}), width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    if (my !== ticket) { got.getTracks().forEach((t) => t.stop()); return; }      // turned off / closed while Windows was still asking
    stream = got; const tr = got.getVideoTracks()[0], v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = got; track.video = v;
    tr.onended = () => { if (my === ticket) { cameraOff(); U().set({ err: "The camera was unplugged or taken by another program." }); } };
    await v.play(); if (my !== ticket) return;
    U().set({ cam: "on", camId: tr.getSettings().deviceId ?? camId, found: false, fps: 0 }); void listCams();
    worker = new Worker(new URL("../render/faceTrackWorker.ts", import.meta.url), { type: "module" }); ready = busy = false; seenAt = 0;
    worker.onmessage = (e: MessageEvent<TrackMsg>) => { if (my !== ticket) return; const m = e.data; if (m.type === "ready") ready = true; else if (m.type === "fail") { cameraOff(); U().set({ err: "The face tracker did not start: " + m.why }); } else onFace(m); };
    worker.onerror = (e) => { if (my === ticket) { cameraOff(); U().set({ err: "The face tracker did not start: " + (e.message || "worker error") }); } };
    let at = -1; const loop = () => {      // each new camera picture goes to the tracker as soon as it is free (never a queue)
      if (my !== ticket) return; requestAnimationFrame(loop); if (!ready || busy || v.readyState < 2 || v.currentTime === at) return; at = v.currentTime; busy = true;
      createImageBitmap(v).then((frame) => { if (my !== ticket || !worker) frame.close(); else worker.postMessage({ frame, t: performance.now() }, [frame]); }, () => { busy = false; });
    }; loop();
  } catch (e) { got?.getTracks().forEach((t) => t.stop()); if (my === ticket) { cameraOff(); U().set({ err: why(e) }); } }
}
export function cameraOff() {
  if (U().rec) stopRecord(); ticket++; stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = null; worker?.terminate(); worker = null; ready = busy = false;
  if (track.video) { track.video.pause(); track.video.srcObject = null; } track.video = null; track.lm = null; track.ch = null; last = null; times = []; neutralList = null; drive = newDrive();
  const id = who; release(); who = id; U().set({ cam: "off", found: false, fps: 0, neutral: 0 });
}
export async function pickCam(id: string) { U().set({ camId: id }); if (U().cam === "on") { cameraOff(); await cameraOn(id); } }

// ---- ● recording: the timeline plays from the playhead, every frame takes the values of now ----
export function startRecord() {
  const id = who; if (U().rec) return; if (U().cam !== "on" || !id) { S().say(id ? "Turn the camera on first" : "Select the character first"); return; }
  if (!U().found) { S().say("No face in the picture yet: look into the camera"); return; }
  const A = S().doc.scene.anim, fps = A?.fps ?? 24, f0 = S().frame, f1 = A?.frames ?? f0 + 48; if (f0 >= f1 - 1) { S().say("The playhead is at the end: move it back, or make the scene longer (frames, on the timeline)"); return; }
  useApp.setState({ playing: false, timeline: true });
  const before = back(S().doc.scene), asClip = U().asClip, blend = U().blend, frames: Record<string, number>[] = [], touched = new Set<string>(); let cur = f0, prev = 0, acc = 0, raf = 0;
  U().set({ rec: true, recF0: f0 }); S().preview(before); was = {};
  const sample = () => { let v = vals; if (blend) v = blendOver(before, id, cur, v); Object.keys(v).forEach((p) => touched.add(p)); frames.push(v); S().preview(showVals(S().doc.scene, id, v)); };
  const tick = (now: number) => { if (!prev) prev = now; acc += ((now - prev) / 1000) * fps; prev = now; while (acc >= 1) { acc -= 1; if (cur + 1 > f1) { stopRecord(); return; } S().setFrame(++cur); sample(); } raf = requestAnimationFrame(tick); };      // (a slow moment is caught up: the take keeps real time)
  stopRec = () => {
    cancelAnimationFrame(raf); U().set({ rec: false }); const tol = U().reduce * 0.1; if (!frames.length || !touched.size) { S().preview(before); return; }
    if (asClip) { const n = fclipsOf(before, id).filter((c) => c.name.startsWith("Webcam take")).length + 1, c = reduceClip(clipFromFrames(id, "Webcam take " + n, f0, frames), tol); S().preview(addFClip(before, c)); S().commitFrom(before, `Webcam Face: clip "${c.name}", frames ${f0} - ${f0 + c.len}`); useFP.getState().set({ sel: c.id }); S().setFrame(f0); S().say(`● "${c.name}" recorded (frames ${f0} - ${f0 + c.len}, ${keyCount(c)} keys) on the 🎬 Facial Clip row: Space plays it`); }
    else { let s = before; frames.forEach((v, i) => { s = keyMany(s, id, f0 + i, v); }); s = reduceKeys(s, id, [...touched], f0, f0 + frames.length - 1, Math.max(tol, 1e-4)); S().preview(s); S().commitFrom(before, `Webcam Face: take, frames ${f0} - ${cur}`); S().setFrame(f0); S().say(`● Recorded frames ${f0} - ${cur} as keys: Space plays them`); }
  };
  sample(); raf = requestAnimationFrame(tick); S().say("● Recording from frame " + f0 + ": act with your face - Space or Esc stops");
}
export function stopRecord() { const f = stopRec; stopRec = null; if (f) f(); U().set({ rec: false }); }

// another file's tab: the character left behind gets its own face back there
useApp.subscribe((s, p) => {
  if (s.active === p.active && s.tabs.length === p.tabs.length) return; if (!who || !Object.keys(was).length) return;
  if (U().rec) { stopRec = null; U().set({ rec: false }); } const id = who, w = was; who = null; was = {}; vals = {};
  useApp.setState({ tabs: s.tabs.map((t, i) => (i !== s.active && rigOf(t.doc.scene.nodes[id]) ? { ...t, doc: { ...t.doc, scene: showVals(t.doc.scene, id, w) } } : t)) });
});
// Ctrl+Enter = record, Space / Esc = stop, while the 🎥 tool is on (capture: before the timeline's Space = play)
window.addEventListener("keydown", (e) => {
  if (S().tool !== "wcam") return; const t = e.target as HTMLElement | null; if (t && ((t.tagName === "INPUT" && !["checkbox", "range"].includes((t as HTMLInputElement).type)) || t.tagName === "TEXTAREA")) return;
  const go = (e.ctrlKey || e.metaKey) && e.key === "Enter", stop = U().rec && (e.code === "Space" || e.key === "Escape"); if (!go && !stop) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (U().rec) stopRecord(); else startRecord();
}, true);

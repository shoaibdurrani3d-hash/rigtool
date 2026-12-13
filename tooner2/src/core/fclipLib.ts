// F8 (owner 2026-12-13: "continue with clip copy / paste and a clip library"; Cartoon Animator: a Facial Clip is copied / cut / pasted on the
// timeline - also onto another character - and a take is kept in the Content Manager's facial motion library, applied to the picked
// character at the playhead by double-click or drag). A clip here is made portable first: its values that name THIS character's parts
// (the head bone's tilt rig.r.<bone>, a face layer's per-frame Transform / Deform rig.k.<layer>.* / rig.d.<layer>.*) are written by part
// (@head, @eyeL, @mouth, @face...) and resolved onto the character it is pasted on; expressions (rig.e.<feature>.<expression>) and the
// head turn (rig.hx / rig.hy) are the same on every character. Values the new character cannot show (an expression it does not have, a
// part it lacks) are left out. The Ready-made clips are the Face Puppet's presets played along a fixed mouse path - made for the character
// they go on, so they use exactly its expressions.
import type { Id, Scene } from "./types";
import type { Key } from "./anim";
import { addFClip, clipFromFrames, newFClipId, type FClip } from "./faceClips";
import { FPICKS, fpickLayer, headBoneOf, PROFILES, puppetVals, type PuppetIn } from "./faceKeys";
import { fxOf, type FFeat } from "./faceSetup";
import { rigOf } from "./rig";

// a clip without its place: what is copied and what the library keeps
export interface FClipData { name: string; len: number; speed?: number; loop?: number; blendIn?: number; blendOut?: number; curve?: "ease" | "linear"; keys: Record<string, Key[]> }
const LAYER_P = /^rig\.([kd])\.([^.]+)\.(.+)$/;
// this character's prop -> a portable one (null = it cannot be carried: a layer that is no face part)
function outProp(s: Scene, char: Id, p: string): string | null {
  if (p.startsWith("rig.r.")) return p.slice(6) === headBoneOf(s, char) ? "rig.r.@head" : null;
  const m = LAYER_P.exec(p); if (!m) return p;
  const pick = FPICKS.find((q) => fpickLayer(s, char, q) === m[2]); return pick ? `rig.${m[1]}.@${pick}.${m[3]}` : null;
}
// a portable prop -> this character's (null = it has no such part / expression)
function inProp(s: Scene, char: Id, p: string): string | null {
  if (p === "rig.r.@head") { const hb = headBoneOf(s, char); return hb ? "rig.r." + hb : null; }
  const m = LAYER_P.exec(p); if (m && m[2].startsWith("@")) { const l = fpickLayer(s, char, m[2].slice(1) as (typeof FPICKS)[number]); return l ? `rig.${m[1]}.${l}.${m[3]}` : null; }
  if (p.startsWith("rig.e.")) { const [, , f, ...e] = p.split("."); return fxOf(s, char)?.exp[f as FFeat]?.[e.join(".")] ? p : null; }
  if ((p === "rig.hx" || p === "rig.hy") && !rigOf(s.nodes[char])?.h360) return null;
  return p;
}
// ⧉ Copy / ★ To library: the clip as portable data
export function clipData(s: Scene, c: FClip): FClipData {
  const keys: Record<string, Key[]> = {};
  for (const [p, ks] of Object.entries(c.keys)) { const q = outProp(s, c.char, p); if (q) keys[q] = ks.map((k) => ({ ...k })); }
  const { name, len, speed, loop, blendIn, blendOut, curve } = c;
  return JSON.parse(JSON.stringify({ name, len, speed, loop, blendIn, blendOut, curve, keys }));
}
// 📋 Paste / apply from the library: the data as a clip of `char` starting at frame `at` (dropped = values it could not show)
export function placeClip(s: Scene, char: Id, d: FClipData, at: number): { scene: Scene; clip: FClip | null; dropped: number } {
  const keys: Record<string, Key[]> = {}; let dropped = 0;
  for (const [p, ks] of Object.entries(d.keys)) { const q = inProp(s, char, p); if (q && ks.length) keys[q] = ks.map((k) => ({ ...k })); else dropped++; }
  if (!Object.keys(keys).length) return { scene: s, clip: null, dropped };
  const clip: FClip = { id: newFClipId(), char, name: d.name, at: Math.max(0, Math.round(at)), len: Math.max(1, d.len), keys,
    ...(d.speed && d.speed !== 1 ? { speed: d.speed } : {}), ...(d.loop && d.loop !== 1 ? { loop: d.loop } : {}), ...(d.blendIn ? { blendIn: d.blendIn } : {}), ...(d.blendOut ? { blendOut: d.blendOut } : {}), ...(d.curve === "linear" ? { curve: d.curve } : {}) };
  return { scene: addFClip(s, clip), clip, dropped };
}
// what a clip moves (for the library's chips): Head, Eyes, Brows, Mouth, Blink, Nose, Parts
export function clipParts(keys: Record<string, Key[]>): string[] {
  const out = new Set<string>();
  for (const p of Object.keys(keys)) {
    if (p === "rig.hx" || p === "rig.hy" || p.startsWith("rig.r.")) out.add("Head");
    else if (/^rig\.[kd]\./.test(p)) out.add("Parts");
    else if (p.startsWith("rig.e.iris")) out.add("Eyes");
    else if (/^rig\.e\.eye[LR]\.Blink$/.test(p)) out.add("Blink");
    else if (p.startsWith("rig.e.eye")) out.add("Eyes");
    else if (p.startsWith("rig.e.brow")) out.add("Brows");
    else if (p.startsWith("rig.e.mouth")) out.add("Mouth");
    else if (p.startsWith("rig.e.nose")) out.add("Nose");
  }
  return ["Head", "Eyes", "Blink", "Brows", "Mouth", "Nose", "Parts"].filter((q) => out.has(q));
}

// ---- 📚 Ready-made facial clips (the Face Puppet's Comic presets along a mouse path; t = seconds) ----
export interface ReadyClip { id: string; name: string; preset: string; sec: number; tip: string; path: (t: number) => { x: number; y: number; speed: number } }
const talkEnv = (t: number, gaps: [number, number][]) => (gaps.some(([a, b]) => t >= a && t < b) ? 0 : 1.1);
export const READY_CLIPS: ReadyClip[] = [
  { id: "talk", name: "Talk", preset: "Talk", sec: 3, tip: "Talking with small head moves and a pause", path: (t) => ({ x: 0.35 * Math.sin(t * 1.7), y: 0.2 * Math.sin(t * 2.6), speed: talkEnv(t, [[1.3, 1.7], [2.7, 3]]) }) },
  { id: "talk-busy", name: "Talk (lively)", preset: "Talk", sec: 3, tip: "Talking fast, the head swinging more", path: (t) => ({ x: 0.7 * Math.sin(t * 2.4), y: 0.35 * Math.sin(t * 3.3), speed: talkEnv(t, [[2.6, 3]]) * 1.3 }) },
  { id: "laugh", name: "Laugh", preset: "Laugh", sec: 2.5, tip: "Head bouncing up and down, mouth open", path: (t) => ({ x: 0.15 * Math.sin(t * 2), y: 0.45 * Math.abs(Math.sin(t * 7)) - 0.1, speed: t < 2.2 ? 1 : 0 }) },
  { id: "shout", name: "Shout", preset: "Shout", sec: 2, tip: "Leaning in, shouting, then a short hold", path: (t) => ({ x: 0.25 * Math.sin(t * 5), y: -0.3 + 0.1 * Math.sin(t * 9), speed: t < 1.5 ? 1.6 : 0 }) },
  { id: "look", name: "Look around", preset: "Look Around", sec: 3, tip: "Looks left, right, up and back", path: (t) => { const u = t / 3; return { x: u < 0.25 ? -u * 4 * 0.8 : u < 0.6 ? -0.8 + ((u - 0.25) / 0.35) * 1.6 : u < 0.8 ? 0.8 - ((u - 0.6) / 0.2) * 0.8 : 0, y: u > 0.6 && u < 0.9 ? 0.5 * Math.sin(((u - 0.6) / 0.3) * Math.PI) : 0, speed: 0 }; } },
  { id: "glance", name: "Glance left / right", preset: "Look Around", sec: 2, tip: "A quick look to one side and the other", path: (t) => ({ x: t < 0.6 ? -0.7 : t < 1.4 ? 0.7 : 0, y: 0, speed: 0 }) },
  { id: "nod", name: "Nod yes", preset: "Head only", sec: 1.5, tip: "The head nods three times", path: (t) => ({ x: 0, y: -0.45 * Math.abs(Math.sin(t * Math.PI * 2)), speed: 0 }) },
  { id: "shake", name: "Shake no", preset: "Head only", sec: 1.5, tip: "The head shakes left and right", path: (t) => ({ x: 0.55 * Math.sin(t * Math.PI * 4) * Math.max(0, 1 - t / 1.5), y: 0, speed: 0 }) },
  { id: "happy", name: "Happy", preset: "Happy", sec: 2.5, tip: "Smiling, a gentle sway", path: (t) => ({ x: 0.3 * Math.sin(t * 1.6), y: 0.15 + 0.1 * Math.sin(t * 3.2), speed: 0 }) },
  { id: "sad", name: "Sad", preset: "Sad", sec: 3, tip: "Head and eyes down, a slow sigh", path: (t) => ({ x: 0.15 * Math.sin(t), y: -0.5 + 0.1 * Math.sin(t * 1.4), speed: 0 }) },
  { id: "angry", name: "Angry", preset: "Angry", sec: 2.5, tip: "Frowning, short sharp head moves", path: (t) => ({ x: 0.35 * Math.sign(Math.sin(t * 4)), y: -0.2, speed: 0 }) },
  { id: "scared", name: "Scared", preset: "Scared", sec: 2.5, tip: "Wide eyes darting about", path: (t) => ({ x: 0.6 * Math.sin(t * 6.3) * Math.cos(t * 1.7), y: 0.3 * Math.sin(t * 4.1), speed: 0 }) },
  { id: "idle", name: "Idle blink", preset: "Neutral", sec: 4, tip: "Small breathing moves and blinks (loop it under talking)", path: (t) => ({ x: 0.1 * Math.sin(t * 0.9), y: 0.06 * Math.sin(t * 1.3), speed: 0 }) },
];
const presetOf = (n: string) => Object.values(PROFILES).flat().find((p) => p.name === n)!;
// a Ready-made clip made for this character (fps = the scene's)
export function readyData(s: Scene, char: Id, r: ReadyClip, fps = s.anim?.fps ?? 24): FClipData | null {
  if (!rigOf(s.nodes[char]) || !fxOf(s, char)) return null;
  const p = presetOf(r.preset), n = Math.max(2, Math.round(r.sec * fps)), frames: Record<string, number>[] = [];
  for (let i = 0; i < n; i++) { const t = i / fps, q = r.path(t), inp: PuppetIn = { x: q.x, y: q.y, speed: q.speed, t: t + 0.4 }; frames.push(puppetVals(s, char, p.feats, p.w ?? {}, p.base, inp)); }
  return clipData(s, { ...clipFromFrames(char, r.name, 0, frames), blendIn: 4, blendOut: 4 });
}

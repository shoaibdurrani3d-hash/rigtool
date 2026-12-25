// Shader effects (VFX step 3): one shader that runs on a CARRIER - any shape you draw, a ready-made plume, or the silhouette of an object /
// character. The carrier's soft silhouette is the energy; the shader smears it along a direction (flames rise off it), bends it with
// scrolling noise, eats its edge away, punches holes, then cuts it into hard cartoon bands with a colour ramp and an optional rim.
// A pure function of time (same frame = same picture). An effect = 1-3 passes drawn in order, behind or in front of the carrier's own art.
import type { Geom, Id, Scene, SceneNode, ShapeNode } from "./types";
import { addNodes, uid } from "./doc";

export type SfxVal = number | string | boolean;
export interface SfxPass { name: string; front?: boolean; p: Record<string, SfxVal> }
export interface Sfx { v: 1; preset?: string; hide?: boolean; passes: SfxPass[] }      // hide = the carrier's own art is not drawn (a plume shape is only a carrier)
export const sfxOf = (n: SceneNode | undefined): Sfx | undefined => (n?.extra as { sfx?: Sfx } | undefined)?.sfx;
export const SXK = "sx.";      // track props: "sx.<pass>.<setting>"
export interface SfxParam { k: string; label: string; g: "shape" | "noise" | "time" | "colour"; def: SfxVal; min?: number; max?: number; step?: number; color?: boolean; bool?: boolean; options?: [string, string][]; nokey?: boolean; tip?: string }
export const SFX_PARAMS: SfxParam[] = [
  { k: "reach", label: "Reach", g: "shape", def: 120, min: 0, max: 800, step: 1, tip: "How far it streams off the shape" },
  { k: "dir", label: "Direction°", g: "shape", def: -90, min: -180, max: 180, step: 1, tip: "-90 = up" },
  { k: "grow", label: "Thickness", g: "shape", def: 0, min: -0.4, max: 0.4, step: 0.01, tip: "Fatter or thinner than the shape" },
  { k: "out", label: "Streams outward", g: "shape", def: 0, min: 0, max: 1, step: 0.01, tip: "0 = all one way, 1 = straight out from the outline" },
  { k: "sway", label: "Sway", g: "shape", def: 0, min: 0, max: 200, step: 1, tip: "The stream snakes from side to side" },
  { k: "taper", label: "Thins to a tip", g: "shape", def: 0.6, min: 0, max: 1, step: 0.01 },
  { k: "spread", label: "Halo width", g: "shape", def: 26, min: 4, max: 160, step: 1, nokey: true, tip: "How far the energy reaches out round the shape" },
  { k: "body", label: "The shape itself", g: "shape", def: "energy", nokey: true, options: [["energy", "Is the energy (flames, smoke)"], ["solid", "Stays solid (shadow body)"], ["outside", "Only outside it (aura)"]] },
  { k: "noise", label: "Pattern", g: "noise", def: "smooth", nokey: true, options: [["smooth", "Tongues"], ["sharp", "Sharp tips"], ["wisps", "Thin wisps"], ["cells", "Round puffs"]] },
  { k: "scale", label: "Pattern size", g: "noise", def: 90, min: 8, max: 600, step: 1 },
  { k: "streak", label: "Streaks", g: "noise", def: 2.2, min: 0.4, max: 8, step: 0.1, tip: "Stretches the pattern along the flow: long tongues" },
  { k: "curl", label: "Curl", g: "noise", def: 0.25, min: 0, max: 1.5, step: 0.01, tip: "Swirls and hooks" },
  { k: "detail", label: "Fine detail", g: "noise", def: 0.5, min: 0, max: 1, step: 0.01 },
  { k: "speed", label: "Flow speed", g: "noise", def: 1.2, min: 0, max: 8, step: 0.05 },
  { k: "warp", label: "Bend", g: "noise", def: 30, min: 0, max: 300, step: 1, tip: "How much the pattern pushes the shape about" },
  { k: "erode", label: "Eaten edge", g: "noise", def: 0.5, min: 0, max: 1.5, step: 0.01 },
  { k: "holes", label: "Holes", g: "noise", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "step", label: "On twos (frames held)", g: "noise", def: 1, min: 1, max: 6, step: 1, nokey: true, tip: "Hand-drawn timing: the pattern holds for this many frames" },
  { k: "amt", label: "Amount (appear / dissolve)", g: "time", def: 1, min: 0, max: 1, step: 0.01, tip: "Key it: 0 = gone, 1 = full" },
  { k: "from", label: "Starts at frame", g: "time", def: 0, min: 0, max: 5000, step: 1, nokey: true },
  { k: "tin", label: "Appears over (frames)", g: "time", def: 0, min: 0, max: 120, step: 1, nokey: true },
  { k: "to", label: "Ends at frame", g: "time", def: 0, min: 0, max: 5000, step: 1, nokey: true, tip: "0 = never" },
  { k: "tout", label: "Dissolves over (frames)", g: "time", def: 0, min: 0, max: 120, step: 1, nokey: true },
  { k: "c0", label: "Core colour", g: "colour", def: "#fff3a8", color: true },
  { k: "c1", label: "Body colour", g: "colour", def: "#ffab2e", color: true },
  { k: "c2", label: "Edge colour", g: "colour", def: "#ee4a1f", color: true },
  { k: "b1", label: "Body starts at", g: "colour", def: 0.3, min: 0, max: 1, step: 0.01 },
  { k: "b0", label: "Core starts at", g: "colour", def: 0.6, min: 0, max: 1.5, step: 0.01 },
  { k: "tipCol", label: "Cooler toward the tips", g: "colour", def: 0.5, min: 0, max: 1.5, step: 0.01 },
  { k: "tipFade", label: "Fades toward the tips", g: "colour", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "soft", label: "Soft edge", g: "colour", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "rim", label: "Rim line", g: "colour", def: 0, min: 0, max: 0.3, step: 0.005 },
  { k: "rimC", label: "Rim colour", g: "colour", def: "#ff3df0", color: true },
  { k: "op", label: "Opacity", g: "colour", def: 1, min: 0, max: 1, step: 0.01 },
  { k: "add", label: "Adds light", g: "colour", def: 0, min: 0, max: 1, step: 0.01 },
  { k: "lit", label: "Takes the scene's light", g: "colour", def: false, bool: true, nokey: true },
];
export const SFX_BY = new Map(SFX_PARAMS.map((q) => [q.k, q]));
export const sfxVal = (p: SfxPass, k: string): SfxVal => p.p[k] ?? SFX_BY.get(k)!.def;
const split = (p: string): [number, string] => { const m = /^sx\.(\d+)\.(.+)$/.exec(p); return m ? [+m[1], m[2]] : [-1, ""]; };
export const sfxProp = (n: SceneNode, p: string): number | string | undefined => { const s = sfxOf(n), [i, k] = split(p), q = SFX_BY.get(k); if (!s?.passes[i] || !q || q.nokey) return undefined; const v = sfxVal(s.passes[i], k); return typeof v === "boolean" ? undefined : v; };
export function setSfxProp(n: SceneNode, p: string, v: number | string): SceneNode {
  const s = sfxOf(n), [i, k] = split(p); if (!s || sfxProp(n, p) === undefined || sfxProp(n, p) === v) return n;
  return { ...n, extra: { ...(n.extra ?? {}), sfx: { ...s, passes: s.passes.map((q, j) => (j === i ? { ...q, p: { ...q.p, [k]: v } } : q)) } } } as SceneNode;
}

// ---- carriers + presets ----
const plume = (w: number, h: number): Geom => ({ type: "path", d: `M ${-w / 2} 0 C ${-w * 0.62} ${-h * 0.35} ${-w * 0.2} ${-h * 0.7} 0 ${-h} C ${w * 0.2} ${-h * 0.7} ${w * 0.62} ${-h * 0.35} ${w / 2} 0 C ${w * 0.3} ${h * 0.1} ${-w * 0.3} ${h * 0.1} ${-w / 2} 0 Z` });
export interface SfxPreset { id: string; label: string; note: string; carrier?: (w: number, h: number) => Geom; aura?: boolean; passes: SfxPass[] }      // aura = goes ON an object / character (its silhouette is the carrier)
const FIRE = { reach: 230, taper: 0.9, spread: 14, noise: "smooth", scale: 46, streak: 2.6, curl: 0.22, speed: 1.7, warp: 26, sway: 10, erode: 1.05, holes: 0.16, step: 2, b1: 0.26, b0: 0.58, tipCol: 0.9, add: 0.12 };
export const SFX_PRESETS: SfxPreset[] = [
  { id: "sx-flame", label: "Flame", note: "Cartoon flames that lick up off a shape", carrier: () => plume(130, 120), passes: [{ name: "Flames", p: { ...FIRE, c0: "#fff3a8", c1: "#ffab2e", c2: "#ee4a1f" } }] },
  { id: "sx-smoke", label: "Smoke plume", note: "A billowing column that curls and breaks up", carrier: () => plume(120, 200), passes: [{ name: "Smoke", p: { reach: 520, taper: 0.55, spread: 18, noise: "cells", scale: 92, streak: 1.15, curl: 0.5, speed: 0.55, warp: 60, sway: 70, erode: 1.05, holes: 0.5, step: 3, c0: "#8a7797", c1: "#5b4c6b", c2: "#372e4a", b1: 0.2, b0: 0.5, tipCol: 0.3, lit: true } }] },
  { id: "sx-spirit", label: "Spirit flame", note: "A cold magic flame", carrier: () => plume(110, 110), passes: [{ name: "Flames", p: { ...FIRE, reach: 190, curl: 0.4, c0: "#e6fbff", c1: "#58c8ff", c2: "#2b5cd9", add: 0.2 } }] },
  { id: "sx-shadow", label: "Shadow aura", note: "Black smoke curling off a character, with a glowing rim", aura: true, passes: [{ name: "Shadow", p: { reach: 230, out: 0.45, taper: 0.8, spread: 34, body: "solid", noise: "smooth", scale: 44, streak: 3.2, curl: 0.7, speed: 1, warp: 44, sway: 30, erode: 0.95, holes: 0.3, grow: 0.22, step: 3, c0: "#000000", c1: "#06050a", c2: "#0e0b16", b1: 0.2, b0: 0.5, tipCol: 0, rim: 0.05, rimC: "#ff3df0" } }] },
  { id: "sx-burning", label: "On fire", note: "Flames streaming off an object or character", aura: true, passes: [{ name: "Flames", p: { ...FIRE, reach: 230, out: 0.35, spread: 30, grow: 0.2, erode: 1, body: "outside", c0: "#fff3a8", c1: "#ffab2e", c2: "#ee4a1f" } }] },
  { id: "sx-frost", label: "Energy aura", note: "Jagged cold energy round a character", aura: true, passes: [{ name: "Energy", p: { reach: 200, out: 0.5, taper: 0.8, noise: "sharp", scale: 46, streak: 2.4, curl: 0.3, speed: 1.1, warp: 26, erode: 1, holes: 0.2, grow: 0.14, step: 2, spread: 28, body: "outside", c0: "#ffffff", c1: "#9be4ff", c2: "#3f8fe0", b1: 0.22, b0: 0.5, tipCol: 0.7, add: 0.25 } }] },
];

// Amount at a frame: the keyed / set Amount x its appear and dissolve ramps
export function sfxAmount(p: SfxPass, amt: number, f: number): number {
  const from = Number(sfxVal(p, "from")), to = Number(sfxVal(p, "to")), tin = Number(sfxVal(p, "tin")), tout = Number(sfxVal(p, "tout")); let k = 1;
  if (f < from) return 0; if (tin > 0) k = Math.min(1, (f - from) / tin); if (to > 0) { if (f >= to) return 0; if (tout > 0) k = Math.min(k, (to - f) / tout); }
  return Math.max(0, Math.min(1, amt * k * k * (3 - 2 * k)));
}
export const sfxPreset = (id: string | undefined) => SFX_PRESETS.find((q) => q.id === id);
const fresh = (q: SfxPreset, hide: boolean): Sfx => ({ v: 1, preset: q.id, ...(hide ? { hide: true } : {}), passes: q.passes.map((p) => ({ ...p, p: { ...p.p } })) });
// a new carrier shape with the effect on it
export function addSfx(s: Scene, pid: string, at: [number, number], parent: Id | null = null): { scene: Scene; id: Id } {
  const q = sfxPreset(pid) ?? SFX_PRESETS[0], id = uid("sx");
  const n: ShapeNode = { id, kind: "shape", name: q.label, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: at[0], y: at[1], rot: 0, sx: 1, sy: 1 }, geom: (q.carrier ?? (() => plume(120, 150)))(s.frame.w, s.frame.h), fill: { type: "solid", color: "#ffffff" }, stroke: null, extra: { sfx: fresh(q, true) } };
  return { scene: addNodes(s, [n], parent), id };
}
// put an effect ON an object / character (or any shape you drew): it keeps its own art, the effect streams off its silhouette
export function setSfx(s: Scene, id: Id, pid: string | null): Scene {
  const n = s.nodes[id]; if (!n) return s; const q = sfxPreset(pid ?? undefined), { sfx: _old, ...rest } = (n.extra ?? {}) as { sfx?: Sfx };
  return { ...s, nodes: { ...s.nodes, [id]: { ...n, extra: q ? { ...rest, sfx: fresh(q, false) } : rest } as SceneNode } };
}

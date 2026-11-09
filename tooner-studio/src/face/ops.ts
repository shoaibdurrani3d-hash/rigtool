// Face editing operations (used by the panel; pure functions on a FaceLayer).
import type { FaceExtra, FaceKey, FaceLayer, FaceSlot } from "../engine/types";
import { RECIPES } from "./packdata";
import { EMO_PRESETS } from "./marks";
import { RECIPE_COLOR } from "./colors";
import { faceLib } from "./lib";

export interface AnimStyle { style: number; dur: number; amt: number; cyc: number }
let seq = 0;
const fid = (p: string) => p + Date.now().toString(36) + (seq++).toString(36);
export const SLOT_OF: Record<string, FaceSlot[]> = { e: ["eyeL", "eyeR"], eL: ["eyeL"], eR: ["eyeR"], b: ["browL", "browR"], bL: ["browL"], bR: ["browR"], m: ["mouth"] };

// morph one or more slots to a variant at t
export function setFeature(F: FaceLayer, slots: FaceSlot[], v: string, t: number, A: AnimStyle, delay = 0, src?: string) {
  for (const s of slots) {
    const list = F.feat[s].filter((k) => Math.abs(k.t - (t + delay)) > 1e-4);
    list.push({ t: t + delay, v, ...A, ...(src ? { src } : {}) } as FaceKey);
    F.feat[s] = list.sort((a, b) => a.t - b.t);
  }
}
// recipe {e|eL|eR, b|bL|bR, m, x:[extras]} -> keys (+ pack extras, + colour)
export function applyRecipe(F: FaceLayer, r: Record<string, unknown>, t: number, A: AnimStyle, opts: { brows?: boolean; eyes?: boolean; mouth?: boolean; extras?: boolean; color?: string | null; delays?: { e: number; b: number; m: number }; hold?: number; src?: string } = {}): string {
  const d = opts.delays || { e: 0, b: 0, m: 0 };
  const src = opts.src || newExpr(F, String(r.n || "Expression"), t);
  const L = faceLib();
  for (const [k, v] of Object.entries(r)) {
    if (k === "x" || k === "n" || typeof v !== "string") continue;
    const type = k[0] === "e" ? "eye" : k[0] === "b" ? "brow" : "mouth";
    if (!L.types[type].variants[v]) continue;
    if ((type === "eye" && opts.eyes === false) || (type === "brow" && opts.brows === false) || (type === "mouth" && opts.mouth === false)) continue;
    setFeature(F, SLOT_OF[k], v, t, A, type === "eye" ? d.e : type === "brow" ? d.b : d.m, src);
  }
  const hold = opts.hold ?? 2.5;
  if (opts.extras !== false) for (const x of (r.x as string[]) || []) addExtra(F, { name: x, kind: "pack", t0: t, t1: t + hold, src });
  if (opts.color) F.colorEvents.push({ id: fid("ce"), kind: opts.color, t, dur: 0.8, hold: Math.max(0, hold - 0.8), amount: 1, src });
  return src;
}
// ---------------------------------------------------------- expression blocks
export function newExpr(F: FaceLayer, name: string, t: number): string {
  const id = fid("xp");
  F.exprs = [...(F.exprs || []), { id, name, t }];
  return id;
}
// the time an expression block covers (its keys, morphs, marks and colours)
export function exprSpan(F: FaceLayer, id: string, fps: number): [number, number] {
  const e = (F.exprs || []).find((q) => q.id === id);
  let a = e ? e.t : Infinity, b = e ? e.t + 0.3 : -Infinity;
  for (const list of Object.values(F.feat)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t + Math.max(1, k.dur) / fps); }
  for (const x of F.extras) if (x.src === id) { a = Math.min(a, x.t0); b = Math.max(b, x.t1); }
  for (const c of F.colorEvents) if (c.src === id) { a = Math.min(a, c.t); b = Math.max(b, c.t + c.dur * 0.5 + c.hold); }
  return [a, Math.max(b, a + 0.3)];
}
// remove a block and everything it added (the face goes back to what it did before)
export function removeExpr(F: FaceLayer, id: string) {
  for (const s of Object.keys(F.feat) as FaceSlot[]) F.feat[s] = F.feat[s].filter((k) => k.src !== id);
  F.extras = F.extras.filter((x) => x.src !== id);
  F.colorEvents = F.colorEvents.filter((c) => c.src !== id);
  F.exprs = (F.exprs || []).filter((q) => q.id !== id);
}
// slide a block in time (its keys, marks and colours move together)
export function moveExpr(F: FaceLayer, id: string, dt: number) {
  for (const s of Object.keys(F.feat) as FaceSlot[]) { for (const k of F.feat[s]) if (k.src === id) k.t += dt; F.feat[s].sort((x, y) => x.t - y.t); }
  for (const x of F.extras) if (x.src === id) { x.t0 += dt; x.t1 += dt; }
  for (const c of F.colorEvents) if (c.src === id) c.t += dt;
  for (const e of F.exprs || []) if (e.id === id) e.t += dt;
}
export function recipeByName(n: string): Record<string, unknown> | undefined { return (RECIPES as Record<string, unknown>[]).find((q) => q.n === n); }
// emotion preset (anime / comic / kawaii / western): features + marks + colour; mix keeps what's already showing
export function applyEmotion(F: FaceLayer, name: string, t: number, A: AnimStyle, o: { style: "line" | "flat" | "sticker"; mix: boolean; color: boolean; hold: number }) {
  const P = EMO_PRESETS.find((q) => q.n === name);
  if (!P) return;
  if (!o.mix) for (const e of F.extras) if (e.t0 <= t && e.t1 > t) e.t1 = t;          // end what was showing
  const src = applyRecipe(F, { ...P.r, n: P.n }, t, A, { extras: false, color: o.color ? P.color || null : null, hold: o.hold });
  for (const m of P.marks) addExtra(F, { name: m, kind: "mark", t0: t, t1: t + o.hold, style: o.style, src });
}
export function addExtra(F: FaceLayer, e: Partial<FaceExtra> & { name: string; kind: "pack" | "mark"; t0: number; t1: number }) {
  F.extras.push({ id: fid("ex"), x: 0, y: 0, scale: 1, rot: 0, motion: undefined, ...e } as FaceExtra);
}
export function linkedColor(recipe: string): string | null { return RECIPE_COLOR[recipe] || null; }
// blink: closed for two frames, then back to whatever the eyes were doing
export function blink(F: FaceLayer, t: number, fps: number) {
  for (const s of ["eyeL", "eyeR"] as FaceSlot[]) {
    const prev = F.feat[s].filter((k) => k.t <= t + 1e-6).pop()?.v || "neutral";
    setFeature(F, [s], "blink", t, { style: 5, dur: 1, amt: 0, cyc: 0 });
    setFeature(F, [s], prev, t + 2 / fps, { style: 5, dur: 1, amt: 0, cyc: 0 });
  }
}
// face clips: every face key + track key in [a, b], re-timed from 0
export interface FaceClip { name: string; len: number; feat: Record<string, FaceKey[]>; tracks: Record<string, { t: number; v: number; ease?: string }[]>; extras: FaceExtra[] }
export function captureClip(F: FaceLayer, name: string, a: number, b: number): FaceClip {
  const inR = (t: number) => t >= a - 1e-6 && t <= b + 1e-6;
  const feat: Record<string, FaceKey[]> = {};
  for (const [s, list] of Object.entries(F.feat)) feat[s] = list.filter((k) => inR(k.t)).map((k) => ({ ...k, t: k.t - a }));
  const tracks: FaceClip["tracks"] = {};
  for (const [k, list] of Object.entries(F.tracks)) if (list.length > 1) tracks[k] = list.filter((q) => inR(q.t)).map((q) => ({ ...q, t: q.t - a }));
  const extras = F.extras.filter((e) => e.t0 < b && e.t1 > a).map((e) => ({ ...e, t0: e.t0 - a, t1: e.t1 - a }));
  return { name, len: b - a, feat, tracks, extras };
}
export function applyFaceClip(F: FaceLayer, c: FaceClip, t: number) {
  for (const [s, list] of Object.entries(c.feat)) F.feat[s as FaceSlot] = [...F.feat[s as FaceSlot].filter((k) => k.t < t || k.t > t + c.len), ...list.map((k) => ({ ...k, t: k.t + t, src: undefined }))].sort((x, y) => x.t - y.t);
  for (const [k, list] of Object.entries(c.tracks)) {
    F.trackAnim = { ...(F.trackAnim || {}), [k]: true };
    F.tracks[k] = [...(F.tracks[k] || []).filter((q) => q.t < t || q.t > t + c.len), ...list.map((q) => ({ ...q, t: q.t + t }))].sort((x, y) => x.t - y.t) as never;
  }
  for (const e of c.extras) F.extras.push({ ...e, id: fid("ex"), t0: e.t0 + t, t1: e.t1 + t, src: undefined });
}

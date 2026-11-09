// Face Kit edits used by the panel / timeline (pure functions on the layer).
import type { Ease, FaceKitLayer, FKPart } from "../engine/types";
import { canonical } from "./kit";
import { flatB } from "./bez";

let seq = 0;
const nid = (p: string) => p + Date.now().toString(36) + (seq++).toString(36);
export interface Anim { ease: Ease; frames: number }
// put a pose key on parts (replaces a key at the same time)
export function setPose(L: FaceKitLayer, partIds: string[], pose: string, t: number, A: Anim, src?: string) {
  for (const id of partIds) {
    const part = L.parts.find((p) => p.id === id);
    if (!part || !part.poses.includes(pose)) continue;
    const list = (L.poseKeys[id] || []).filter((k) => Math.abs(k.t - t) > 1e-4);
    list.push({ t, v: pose, ease: A.ease, frames: A.frames, ...(src ? { src } : {}) });
    L.poseKeys[id] = list.sort((a, b) => a.t - b.t);
  }
}
const MOUTH_FOR: Record<string, string[]> = { angry: ["angry", "frown"], sad: ["sad", "frown"], bored: ["bored", "neutral", "rest"], happy: ["happy", "smile"], neutral: ["neutral", "rest"], surprised: ["O", "surprised"] };
// a whole-face expression: eyes + brows take the pose of that name, the mouth a matching one
export function expressionNames(L: FaceKitLayer): string[] {
  const eyes = L.parts.find((p) => p.kind === "eye");
  return eyes ? eyes.poses : [];
}
export function applyExpression(L: FaceKitLayer, name: string, t: number, A: Anim): string {
  const id = nid("xp");
  const ids = L.parts.filter((p) => (p.kind === "eye" || p.kind === "brow") && p.poses.includes(name)).map((p) => p.id);
  setPose(L, ids, name, t, A, id);
  const mouth = L.parts.find((p) => p.kind === "mouth");
  if (mouth) { const m = [name, ...(MOUTH_FOR[name.toLowerCase()] || [])].find((q) => mouth.poses.includes(q)); if (m) setPose(L, [mouth.id], m, t, A, id); }
  L.exprs = [...(L.exprs || []), { id, name, t }];
  return id;
}
export function exprSpan(L: FaceKitLayer, id: string, fps: number): [number, number] {
  const e = (L.exprs || []).find((q) => q.id === id);
  let a = e ? e.t : Infinity, b = e ? e.t + 0.3 : -Infinity;
  for (const list of Object.values(L.poseKeys)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t + Math.max(1, k.frames) / fps); }
  for (const list of Object.values(L.tracks)) for (const k of list) if (k.src === id) { a = Math.min(a, k.t); b = Math.max(b, k.t); }
  return [a, Math.max(b, a + 0.25)];
}
export function removeExpr(L: FaceKitLayer, id: string) {
  for (const k of Object.keys(L.poseKeys)) L.poseKeys[k] = L.poseKeys[k].filter((q) => q.src !== id);
  for (const k of Object.keys(L.tracks)) L.tracks[k] = L.tracks[k].filter((q) => q.src !== id);
  L.exprs = (L.exprs || []).filter((q) => q.id !== id);
}
export function moveExpr(L: FaceKitLayer, id: string, dt: number) {
  for (const k of Object.keys(L.poseKeys)) { for (const q of L.poseKeys[k]) if (q.src === id) q.t += dt; L.poseKeys[k].sort((a, b) => a.t - b.t); }
  for (const k of Object.keys(L.tracks)) { for (const q of L.tracks[k]) if (q.src === id) q.t += dt; L.tracks[k].sort((a, b) => a.t - b.t); }
  for (const e of L.exprs || []) if (e.id === id) e.t += dt;
}
// a keyed blink (both lids close and open over `frames`)
export function blinkKeys(L: FaceKitLayer, t: number, fps: number, frames = 6) {
  const id = nid("bl");
  for (const p of L.parts.filter((q) => q.kind === "eye")) {
    const k = "fk." + p.id + ".close", d = frames / fps;
    const list = (L.tracks[k] || []).filter((q) => q.t < t - 1e-4 || q.t > t + d + 1e-4);
    list.push({ t, v: 0, ease: "smooth", src: id }, { t: t + d / 2, v: 1, ease: "smooth", src: id }, { t: t + d, v: 0, ease: "smooth", src: id });
    L.tracks[k] = list.sort((a, b) => a.t - b.t);
    L.trackAnim = { ...(L.trackAnim || {}), [k]: true };
  }
  L.exprs = [...(L.exprs || []), { id, name: "Blink", t }];
}
// new art, same animation: parts match by kind + side, layers by role
export function replaceArt(L: FaceKitLayer, parts: FKPart[], radius: number): string[] {
  const notes: string[] = [];
  const next = parts.map((np) => {
    const old = L.parts.find((p) => p.kind === np.kind && p.side === np.side);
    if (!old) return np;
    if (old.id !== np.id) {
      if (L.poseKeys[old.id]) { L.poseKeys[np.id] = L.poseKeys[old.id]; delete L.poseKeys[old.id]; }
    }
    for (const nl of np.layers) {
      const ol = old.layers.find((l) => l.role === nl.role);
      if (!ol) continue;
      nl.visible = ol.visible;
      if (ol.pathKeys?.length) notes.push(`${np.name} · ${nl.name}: path keyframes were cleared (the new drawing has different points).`);
    }
    const lost = (L.poseKeys[np.id] || []).filter((k) => !np.poses.includes(k.v));
    if (lost.length) notes.push(`${np.name}: ${lost.length} key(s) use poses the new file doesn't have (${[...new Set(lost.map((k) => k.v))].join(", ")}).`);
    return np;
  });
  L.parts = next;
  L.radius = radius;
  return notes;
}
// path keyframe at t for a layer (full offset list at the layer's resolution)
export function pathKeyLen(part: FKPart, role: string): number {
  const l = part.layers.find((q) => q.role === role);
  if (!l) return 0;
  const C = canonical(l, part), any = Object.values(C)[0];
  return any ? flatB(any).length : 0;
}

// ---- path keyframes (AE style): the offset list a layer has at t, and writing one
import { easeU } from "../engine/keys";
import type { FKLayerDef } from "../engine/types";
import type { Bez } from "./bez";
export function pathOffsetAt(l: FKLayerDef, t: number, n: number): number[] {
  const pk = (l.pathKeys || []).filter((k) => k.d.length === n);
  if (!pk.length) return new Array(n).fill(0);
  let j = -1;
  for (let i = 0; i < pk.length; i++) if (pk[i].t <= t + 1e-6) j = i;
  if (j < 0) return pk[0].d.slice();
  if (j === pk.length - 1) return pk[j].d.slice();
  const a = pk[j], b = pk[j + 1], u = easeU(b.ease || "smooth", (t - a.t) / Math.max(1e-6, b.t - a.t));
  return a.d.map((v, i) => v + (b.d[i] - v) * u);
}
export function setPathKey(l: FKLayerDef, t: number, d: number[]) {
  const rest = (l.pathKeys || []).filter((k) => Math.abs(k.t - t) > 1e-4 && k.d.length === d.length);
  rest.push({ t, d: d.map((v) => Math.round(v * 1000) / 1000), ease: "smooth" });
  l.pathKeys = rest.sort((a, b) => a.t - b.t);
}
// editable points of a shape: anchors (moving one carries its two handles) and handles
// `at` = flat index of the point's x; `moves` = flat x-indices that move with it
export interface EditPt { kind: "a" | "h"; at: number; moves: number[]; p: [number, number]; anchor?: [number, number] }
export function editPoints(b: Bez): EditPt[] {
  const out: EditPt[] = [], n = b.segs.length;
  const A = (j: number) => (j === 0 ? 0 : 2 + (j - 1) * 6 + 4);           // anchor j (0 = start)
  const P = (i: number): [number, number] => i === 0 ? b.start : b.segs[Math.floor((i - 2) / 6)][((i - 2) % 6) / 2];
  const count = b.closed ? n : n + 1;
  for (let j = 0; j < count; j++) {
    const moves = [A(j)];
    if (j < n) moves.push(2 + j * 6);                                       // outgoing handle
    if (j > 0) moves.push(2 + (j - 1) * 6 + 2);                             // incoming handle
    if (b.closed && j === 0 && n) { moves.push(A(n), 2 + (n - 1) * 6 + 2); } // closing point + its handle
    out.push({ kind: "a", at: A(j), moves, p: P(A(j)) });
  }
  for (let j = 0; j < n; j++) {
    const a0 = P(A(j)), a1 = P(A(j + 1));
    out.push({ kind: "h", at: 2 + j * 6, moves: [2 + j * 6], p: P(2 + j * 6), anchor: a0 });
    out.push({ kind: "h", at: 2 + j * 6 + 2, moves: [2 + j * 6 + 2], p: P(2 + j * 6 + 2), anchor: a1 });
  }
  return out;
}

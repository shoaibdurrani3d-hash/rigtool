// Animation (A1): keyframes on node properties, After Effects style. scene.anim holds the timeline (fps, length) and the tracks:
// tracks[nodeId][prop] = keys sorted by frame. A key's easing: o = how it leaves (linear / ease = slow out / hold = jump at the next key),
// i = how the next segment arrives at it (linear / ease = slow in). "Easy ease" = both ease.
// The document always holds the pose at the current frame (doc.scene values = the tracks evaluated there): tools edit what you see;
// editing an animated property writes a key at the current frame (auto-key). Moving the playhead re-poses (not an undo step).
import type { Id, Scene, SceneNode } from "./types";

export type Ease = "linear" | "ease" | "hold";
export interface Key { f: number; v: number | string; i?: "linear" | "ease"; o?: Ease }
export interface LayerOpt { inF?: number; outF?: number; solo?: boolean; shy?: boolean; label?: string }
export interface Anim { fps: number; frames: number; tracks: Record<Id, Record<string, Key[]>>; layers?: Record<Id, LayerOpt> }
export const PROPS: { id: string; label: string; kind: "num" | "color"; step?: number }[] = [
  { id: "t.x", label: "Position X", kind: "num" }, { id: "t.y", label: "Position Y", kind: "num" }, { id: "t.rot", label: "Rotation", kind: "num" },
  { id: "t.sx", label: "Scale X", kind: "num", step: 0.01 }, { id: "t.sy", label: "Scale Y", kind: "num", step: 0.01 },
  { id: "opacity", label: "Opacity", kind: "num", step: 0.01 }, { id: "depth", label: "Depth", kind: "num", step: 0.01 }, { id: "fill", label: "Fill colour", kind: "color" },
];
export const newAnim = (): Anim => ({ fps: 24, frames: 120, tracks: {} });

// ---- property access ----
export function getProp(n: SceneNode, p: string): number | string | undefined {
  if (p.startsWith("t.")) return n.t[p.slice(2) as keyof SceneNode["t"]];
  if (p === "opacity") return n.opacity;
  if (p === "depth") return n.depth;
  if (p === "fill") return n.kind === "shape" && n.fill?.type === "solid" ? n.fill.color : undefined;
  return undefined;
}
export function setProp(n: SceneNode, p: string, v: number | string): SceneNode {
  if (p.startsWith("t.")) return { ...n, t: { ...n.t, [p.slice(2)]: v as number } };
  if (p === "opacity") return { ...n, opacity: Math.max(0, Math.min(1, v as number)) };
  if (p === "depth") return { ...n, depth: v as number };
  if (p === "fill" && n.kind === "shape" && typeof v === "string") return { ...n, fill: { type: "solid", color: v } };
  return n;
}

// a track target is a node id, or "mod:<modifier id>" with props "p.<setting>" (modifier settings are keyable too)
export const MODK = "mod:";
// the scene camera is keyable too: track id "cam:" with props "x" / "y" / "zoom" (story camera moves)
export const CAMK = "cam:";
export const isSpecial = (id: Id) => id.startsWith(MODK) || id === CAMK;
export function readVal(s: Scene, id: Id, p: string): number | string | undefined {
  if (id === CAMK) { const v = (s.camera as unknown as Record<string, number>)[p]; return typeof v === "number" ? v : undefined; }
  if (id.startsWith(MODK)) { const m = s.mods?.find((q) => q.id === id.slice(MODK.length)), v = m?.p[p.slice(2)]; return typeof v === "number" || typeof v === "string" ? v : undefined; }
  const n = s.nodes[id]; return n ? getProp(n, p) : undefined;
}
export function writeVal(s: Scene, id: Id, p: string, v: number | string): Scene {
  if (id === CAMK) return typeof v === "number" ? { ...s, camera: { ...s.camera, [p]: v } } : s;
  if (id.startsWith(MODK)) { const mid = id.slice(MODK.length); return { ...s, mods: (s.mods ?? []).map((m) => (m.id === mid ? { ...m, p: { ...m.p, [p.slice(2)]: v } } : m)) }; }
  const n = s.nodes[id]; return n ? { ...s, nodes: { ...s.nodes, [id]: setProp(n, p, v) } } : s;
}
// ---- interpolation ----
const hex = (c: string): [number, number, number, number] => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c.trim()); if (!m) return [0, 0, 0, 1]; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255, m[2] ? parseInt(m[2], 16) / 255 : 1]; };
const toHex = (r: number, g: number, b: number, a: number) => "#" + [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("") + (a < 0.999 ? Math.round(a * 255).toString(16).padStart(2, "0") : "");
// cubic-bezier timing (x1, y1, x2, y2) -> eased fraction for time u
function bez(x1: number, y1: number, x2: number, y2: number, u: number): number {
  const cx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3, cy = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1, t = u; for (let k = 0; k < 30; k++) { t = (lo + hi) / 2; if (cx(t) < u) lo = t; else hi = t; }
  return cy(t);
}
export function easeFrac(a: Key, b: Key, u: number): number {
  if (a.o === "hold") return 0;
  const out = a.o === "ease", inn = b.i === "ease";
  if (!out && !inn) return u;
  return bez(0.333, out ? 0 : 0.333, 0.667, inn ? 1 : 0.667, u);
}
export function valueAt(keys: Key[], f: number): number | string | undefined {
  if (!keys.length) return undefined;
  if (f <= keys[0].f) return keys[0].v;
  const L = keys[keys.length - 1]; if (f >= L.f) return L.v;
  let i = 1; while (keys[i].f < f) i++;
  const a = keys[i - 1], b = keys[i], u = easeFrac(a, b, (f - a.f) / (b.f - a.f || 1));
  if (typeof a.v === "number" && typeof b.v === "number") return a.v + (b.v - a.v) * u;
  if (typeof a.v === "string" && typeof b.v === "string") { const p = hex(a.v), q = hex(b.v); return toHex(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u, p[3] + (q[3] - p[3]) * u); }
  return u < 0.5 ? a.v : b.v;
}
// one node posed at frame f (Stagger: an object's keyframes evaluated a few frames later)
export function poseNode(s: Scene, n: SceneNode, f: number): SceneNode {
  const tr = s.anim?.tracks[n.id]; if (!tr) return n;
  let out = n; for (const p in tr) { const v = valueAt(tr[p], f); if (v !== undefined) out = setProp(out, p, v); }
  return out;
}
// the scene posed at frame f (only animated properties change)
export function applyPose(s: Scene, f: number): Scene {
  const A = s.anim; if (!A) return s;
  let nodes: Record<Id, SceneNode> | null = null, out = s;
  for (const id in A.tracks) {
    if (isSpecial(id)) { for (const p in A.tracks[id]) { const v = valueAt(A.tracks[id][p], f); if (v !== undefined && readVal(out, id, p) !== v) out = writeVal(out, id, p, v); } continue; }
    const n0 = (nodes ?? s.nodes)[id]; if (!n0) continue;
    let n = n0;
    for (const p in A.tracks[id]) { const v = valueAt(A.tracks[id][p], f); if (v !== undefined && getProp(n, p) !== v) n = setProp(n, p, v); }
    if (n !== n0) { nodes ??= { ...s.nodes }; nodes[id] = n; }
  }
  return nodes ? { ...out, nodes } : out;
}
// layers hidden at frame f by their in / out points or by another layer's solo (for drawing only: the document keeps them visible)
export function viewAt(s: Scene, f: number): Scene {
  const L = s.anim?.layers; if (!L) return s;
  const solo = s.root.some((id) => L[id]?.solo);
  let nodes: Record<Id, SceneNode> | null = null;
  for (const id of s.root) {
    const o = L[id] ?? {}, n = s.nodes[id]; if (!n || !n.visible) continue;
    const off = (solo && !o.solo) || (o.inF !== undefined && f < o.inF) || (o.outF !== undefined && f > o.outF);
    if (off) { nodes ??= { ...s.nodes }; nodes[id] = { ...n, visible: false }; }
  }
  return nodes ? { ...s, nodes } : s;
}

// ---- editing ----
const upsert = (keys: Key[], k: Key): Key[] => { const out = keys.filter((q) => q.f !== k.f); const old = keys.find((q) => q.f === k.f); out.push(old ? { ...old, v: k.v } : k); return out.sort((a, b) => a.f - b.f); };
const withTracks = (s: Scene, id: Id, tr: Record<string, Key[]> | null): Scene => { const A = s.anim ?? newAnim(), tracks = { ...A.tracks }; if (tr && Object.keys(tr).length) tracks[id] = tr; else delete tracks[id]; return { ...s, anim: { ...A, tracks } }; };
export const isAnimated = (s: Scene, id: Id, p: string) => !!s.anim?.tracks[id]?.[p]?.length;
// the stopwatch: on = a key with the current value at frame f; off = the track goes, the property keeps its current value
export function toggleTrack(s: Scene, id: Id, p: string, f: number): Scene {
  const tr = { ...(s.anim?.tracks[id] ?? {}) };
  if (tr[p]?.length) delete tr[p]; else { const v = readVal(s, id, p); if (v === undefined) return s; tr[p] = [{ f, v, i: "linear", o: "linear" }]; }
  return withTracks(s, id, tr);
}
export function setKey(s: Scene, id: Id, p: string, f: number, v?: number | string): Scene {
  const val = v ?? readVal(s, id, p); if (val === undefined) return s;
  const tr = { ...(s.anim?.tracks[id] ?? {}) }; tr[p] = upsert(tr[p] ?? [], { f, v: val, i: "linear", o: "linear" });
  return withTracks(s, id, tr);
}
export function removeKeys(s: Scene, sel: { id: Id; p: string; f: number }[]): Scene {
  let out = s;
  for (const k of sel) { const tr = { ...(out.anim?.tracks[k.id] ?? {}) }; if (!tr[k.p]) continue; tr[k.p] = tr[k.p].filter((q) => q.f !== k.f); if (!tr[k.p].length) delete tr[k.p]; out = withTracks(out, k.id, tr); }
  return out;
}
// move keys by df frames (a key landing on another one replaces it)
export function moveKeys(s: Scene, sel: { id: Id; p: string; f: number }[], df: number): Scene {
  if (!df) return s; let out = s;
  const by = new Map<string, number[]>(); for (const k of sel) { const kk = k.id + "\u0000" + k.p; by.set(kk, [...(by.get(kk) ?? []), k.f]); }
  for (const [kk, fs] of by) {
    const [id, p] = kk.split("\u0000"), keys = out.anim?.tracks[id]?.[p]; if (!keys) continue;
    const moving = keys.filter((q) => fs.includes(q.f)).map((q) => ({ ...q, f: Math.max(0, q.f + df) })), stay = keys.filter((q) => !fs.includes(q.f) && !moving.some((m) => m.f === q.f));
    const tr = { ...(out.anim!.tracks[id]) }; tr[p] = [...stay, ...moving].sort((a, b) => a.f - b.f); out = withTracks(out, id, tr);
  }
  return out;
}
// easing of the selected keys: linear, easy ease (both), ease in, ease out, hold
export function easeKeys(s: Scene, sel: { id: Id; p: string; f: number }[], how: "linear" | "ease" | "in" | "out" | "hold"): Scene {
  let out = s;
  for (const k of sel) {
    const tr = { ...(out.anim?.tracks[k.id] ?? {}) }; if (!tr[k.p]) continue;
    tr[k.p] = tr[k.p].map((q) => q.f !== k.f ? q : how === "linear" ? { ...q, i: "linear", o: "linear" } : how === "ease" ? { ...q, i: "ease", o: "ease" } : how === "in" ? { ...q, i: "ease" } : how === "out" ? { ...q, o: "ease" } : { ...q, o: "hold" });
    out = withTracks(out, k.id, tr);
  }
  return out;
}
// auto-key: an edit changed animated properties -> keys at frame f with the new values (the edit itself stays as the pose)
export function autoKey(before: Scene, after: Scene, f: number): Scene {
  const A = after.anim; if (!A) return after;
  let out = after;
  for (const id in A.tracks) {
    if (id === CAMK) { if (before.camera === after.camera) continue; for (const p in A.tracks[id]) { const va = readVal(before, id, p), vb = readVal(after, id, p); if (vb !== undefined && va !== vb) out = setKey(out, id, p, f, vb); } continue; }
    if (id.startsWith(MODK)) { if (before.mods === after.mods) continue; for (const p in A.tracks[id]) { const va = readVal(before, id, p), vb = readVal(after, id, p); if (vb !== undefined && va !== vb) out = setKey(out, id, p, f, vb); } continue; }
    const a = before.nodes[id], b = after.nodes[id]; if (!a || !b || a === b) continue;
    for (const p in A.tracks[id]) { const va = getProp(a, p), vb = getProp(b, p); if (vb !== undefined && va !== vb) out = setKey(out, id, p, f, vb); }
  }
  return out;
}
// the frames that have keys (for a node, or everywhere): prev / next key navigation
export function keyFrames(s: Scene, id?: Id): number[] {
  const set = new Set<number>(); const T = s.anim?.tracks ?? {};
  for (const nid in T) { if (id && nid !== id) continue; for (const p in T[nid]) for (const k of T[nid][p]) set.add(k.f); }
  return [...set].sort((a, b) => a - b);
}

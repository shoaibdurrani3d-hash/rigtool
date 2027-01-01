// 🐾 What the ready animals (core/animals.ts) can do: idle, walk, trot, run, sit, lie down, eat, look around, wag the tail, twitch the ears.
// A move is worked out from the animal's own bones (leg heights, so the feet do not slide) and put on its Motion layer as ONE clip with its
// own keys (core/motionClips.ts): it can be moved, looped, sped up, cut, blended into the next one and replaced like any other clip. A gait
// = each leg's swing forward and back with the paw lifted on the way forward, the legs one after another (walk), in diagonal pairs (trot)
// or back pair then front pair (run), plus the body's bob, the neck's nod and the tail.
import { poseNode, setKey, type Key } from "./anim";
import { animalOf, LEGS, TAIL, type AnimalSpec } from "./animals";
import { mclipsOf, mend, newMClipId, putMClips, type MClip } from "./motionClips";
import { rigOf, type Rig } from "./rig";
import type { Id, Scene } from "./types";

export interface AnimalMove { id: string; n: string; icon: string; note: string; loop: boolean; len: number; loops?: number }
export const ANIMAL_MOVES: AnimalMove[] = [
  { id: "idle", n: "Idle", icon: "🌬", note: "Stands and breathes, the tail sways, an ear flicks", loop: true, len: 72, loops: 2 },
  { id: "walk", n: "Walk", icon: "🐾", note: "One leg after another; it goes the way it looks", loop: true, len: 28, loops: 4 },
  { id: "trot", n: "Trot", icon: "🏃", note: "Diagonal legs together, a quick bob", loop: true, len: 16, loops: 6 },
  { id: "run", n: "Run", icon: "💨", note: "Gallop: the back legs push, the front legs reach, the back bends", loop: true, len: 12, loops: 8 },
  { id: "sit", n: "Sit", icon: "🪑", note: "Sits down and stays", loop: false, len: 48 },
  { id: "lie", n: "Lie down", icon: "😴", note: "Lies down and stays", loop: false, len: 60 },
  { id: "eat", n: "Eat", icon: "🌿", note: "The head goes down to the ground and nods", loop: true, len: 40, loops: 3 },
  { id: "look", n: "Look around", icon: "👀", note: "Lifts the head, looks up and back, the ears turn", loop: false, len: 72 },
  { id: "wag", n: "Wag the tail", icon: "〰", note: "A quick wag; put it over another move with a mask on the tail, or alone", loop: true, len: 10, loops: 6 },
  { id: "ears", n: "Twitch the ears", icon: "👂", note: "Two quick flicks", loop: false, len: 24 },
];
const rad = (a: number) => (a * Math.PI) / 180, sm = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); }, S = (t: number, k = 1, ph = 0) => Math.sin(2 * Math.PI * (t * k + ph));
type Vals = Record<string, number>;      // bone id -> degrees (+ = clockwise on the picture), "y" / "x" = the body's place (+y = down)
interface Gait { duty: number; A: number; K: number; off: { hR: number; hL: number; fR: number; fL: number }; bob: number; bobs: number; pitch: number; nod: number; sway: number }
const GAITS: Record<string, Gait> = {
  walk: { duty: 0.62, A: 15, K: 26, off: { hR: 0, fR: 0.25, hL: 0.5, fL: 0.75 }, bob: 0.012, bobs: 2, pitch: 0.8, nod: 3, sway: 6 },
  trot: { duty: 0.5, A: 20, K: 40, off: { hR: 0, fL: 0, hL: 0.5, fR: 0.5 }, bob: 0.028, bobs: 2, pitch: 1, nod: 2, sway: 8 },
  run: { duty: 0.34, A: 30, K: 58, off: { hL: 0, hR: 0.1, fL: 0.5, fR: 0.6 }, bob: 0.06, bobs: 1, pitch: 6, nod: 4, sway: 5 },
};
/** how high a leg's joint is above the ground (its three bones, at rest) */
const legH = (r: Rig, ids: readonly string[], sd: string) => ids.reduce((h, id) => { const b = r.bones.find((q) => q.id === id + sd)?.rest[0]; return h + (b ? Math.sin(rad(b.ang)) * b.len : 0); }, 0);
function gaitAt(g: Gait, t: number, r: Rig, sp: AnimalSpec): Vals {
  const v: Vals = {}, Hh = legH(r, LEGS.h, "R"), Hf = legH(r, LEGS.f, "R"), Af = (Math.asin(Math.min(0.95, (Hh * Math.sin(rad(g.A))) / Math.max(1, Hf))) * 180) / Math.PI;      // both pairs step the same length
  for (const k of ["hR", "hL", "fR", "fL"] as const) {
    const ph = (((t + g.off[k]) % 1) + 1) % 1, sd = k[1], front = k[0] === "f", A = front ? Af : g.A, st = ph < g.duty, u = st ? ph / g.duty : (ph - g.duty) / (1 - g.duty), th = st ? A * (1 - 2 * u) : -A + 2 * A * sm(u), lift = st ? 0 : Math.sin(Math.PI * u), [a, b, e] = (front ? LEGS.f : LEGS.h).map((q) => q + sd);
    if (front) { v[a] = -th - lift * g.K * 0.1; v[b] = -lift * g.K * 0.85; v[e] = lift * g.K * 1.7; } else { v[a] = -th - lift * g.K * 0.3; v[b] = lift * g.K * 0.95; v[e] = -lift * g.K * 1.05; }
  }
  v.y = -sp.h * g.bob * Math.cos(2 * Math.PI * t * g.bobs) + (g.bobs === 1 ? sp.h * g.bob * 0.4 : 0); v.hips = g.pitch * S(t, g.bobs === 1 ? 1 : 2, 0.1);
  v.neck = g.nod * S(t, g.bobs === 1 ? 1 : 2, 0.3) - v.hips * 0.7; v.head = -v.neck * 0.5;
  TAIL.forEach((id, i) => { v[id] = g.sway * S(t, 1, -0.12 * i) * (1 + i * 0.3) + (g === GAITS.run && i === 0 ? -14 : 0); });
  if (g === GAITS.run) { v.earR = 16 + 6 * S(t, 1); v.earL = 16 + 6 * S(t, 1, 0.1); }
  return v;
}
const tailSway = (v: Vals, t: number, a: number, k = 1) => TAIL.forEach((id, i) => { v[id] = (v[id] ?? 0) + a * S(t, k, -0.15 * i) * (1 + i * 0.35); });
/** a pose: sitting, lying (0..1 = how far) */
function sit(sp: AnimalSpec, r: Rig, k: number): Vals {      // the rump down on the folded back legs, the chest up on straight front legs (their paws stay where they stood)
  const Hh = legH(r, LEGS.h, "R"), v: Vals = { hips: -24 * k, y: Hh * 0.42 * k, x: sp.len * 0.08 * k, neck: 14 * k, head: 8 * k };
  for (const sd of ["R", "L"]) { v["hl" + sd] = -23 * k; v["hs" + sd] = 75 * k; v["hf" + sd] = -62 * k; v["fl" + sd] = 16 * k; v["fs" + sd] = 6 * k; v["ff" + sd] = 2 * k; }
  TAIL.forEach((id, i) => { v[id] = (i ? 10 : 22) * k; }); return v;
}
function lie(_sp: AnimalSpec, r: Rig, k: number): Vals {      // the belly near the ground: back legs folded under, elbows down, forearms forward
  const Hh = legH(r, LEGS.h, "R"), v: Vals = { y: Hh * 0.62 * k, neck: 10 * k, head: 6 * k };
  for (const sd of ["R", "L"]) { v["hl" + sd] = -42 * k; v["hs" + sd] = 85 * k; v["hf" + sd] = -107 * k; v["fl" + sd] = 31 * k; v["fs" + sd] = -112 * k; v["ff" + sd] = 31 * k; }
  TAIL.forEach((id, i) => { v[id] = (i ? 8 : 26) * k; }); return v;
}
/** the values of a move at t (0..1 of one pass) */
export function moveAt(id: string, t: number, r: Rig, sp: AnimalSpec): Vals {
  const g = GAITS[id]; if (g) return gaitAt(g, t, r, sp);
  const v: Vals = {}, bump = (a: number, b: number) => (t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));
  if (id === "idle") { v.y = sp.h * 0.006 * S(t, 2); v.neck = 1.5 * S(t, 2, 0.1); v.head = 1.5 * S(t, 1, 0.3); tailSway(v, t, 5); v.earR = -16 * bump(0.55, 0.62) - 10 * bump(0.64, 0.7); v.earL = -12 * bump(0.58, 0.66); }
  else if (id === "sit") Object.assign(v, sit(sp, r, sm(t / 0.28)), {}), tailSway(v, t, 3 * sm(t / 0.28), 2);
  else if (id === "lie") { const k = sm(t / 0.3); Object.assign(v, lie(sp, r, k)); v.hips = -6 * Math.sin(Math.PI * Math.min(1, t / 0.3)); v.neck = (v.neck ?? 0) + 18 * sm((t - 0.45) / 0.3); v.head = (v.head ?? 0) + 8 * sm((t - 0.45) / 0.3); }
  else if (id === "eat") { const down = Math.max(30, 88 + sp.neck[1] + (sp.neck[0] < sp.h * 0.3 ? 10 : 0)); v.neck = down + 4 * S(t, 3); v.head = 16 + 5 * S(t, 3, 0.2); v.hips = 4; v.y = sp.h * 0.01; for (const sd of ["R", "L"]) { v["fl" + sd] = -4; v["fs" + sd] = -3; } tailSway(v, t, 6); v.earR = 6 * S(t, 1); }
  else if (id === "look") { const a = sm(t / 0.14) - sm((t - 0.42) / 0.12), b = sm((t - 0.5) / 0.12) - sm((t - 0.84) / 0.14); v.neck = -10 * a + 8 * b; v.head = -16 * a - 24 * b; v.earR = -14 * a + 10 * b; v.earL = -10 * a + 14 * b; tailSway(v, t, 3, 2); v.y = -sp.h * 0.004 * a; }
  else if (id === "wag") { TAIL.forEach((q, i) => { v[q] = [26, 20, 16][i] * S(t, 1, -0.16 * i) + (i ? 0 : -12); }); v.hips = 0.6 * S(t, 1, 0.25); }
  else if (id === "ears") { v.earR = -22 * bump(0.1, 0.32) - 18 * bump(0.45, 0.66); v.earL = -16 * bump(0.16, 0.4) - 20 * bump(0.5, 0.74); v.head = -2 * bump(0.1, 0.7); }
  return v;
}
/** how far one pass of a gait carries the animal (its own units, before its size) */
export function moveTravel(id: string, r: Rig): number { const g = GAITS[id]; return g ? (2 * legH(r, LEGS.h, "R") * Math.sin(rad(g.A))) / g.duty : 0; }
const prop = (k: string) => (k === "y" ? "rig.root.y" : k === "x" ? "rig.root.x" : "rig.r." + k);
/** A move as a clip on the animal's Motion layer at frame `at` (null: not an animal, or no such move). */
export function animalClip(s: Scene, charId: Id, moveId: string, at: number, opt: { loops?: number; speed?: number } = {}): MClip | null {
  const n = s.nodes[charId], r = rigOf(n), sp = animalOf(s, charId), m = ANIMAL_MOVES.find((q) => q.id === moveId); if (!n || !r || !sp || !m) return null;
  const step = m.len <= 16 ? 1 : 2, keys: Record<string, Key[]> = {}, have = new Set(r.bones.map((b) => b.id));
  for (let f = 0; f <= m.len; f += step) { const v = moveAt(m.id, m.loop && f === m.len ? 0 : f / m.len, r, sp); for (const [k, x] of Object.entries(v)) { if (k !== "x" && k !== "y" && !have.has(k)) continue; (keys[prop(k)] ??= []).push({ f, v: Math.round(x * 100) / 100, i: "linear", o: "linear" }); } }
  for (const p of Object.keys(keys)) if (keys[p].every((k) => Math.abs(Number(k.v)) < 1e-6)) delete keys[p];
  const sx = poseNode(s, n, Math.max(0, Math.round(at))).t.sx, way = sx < 0 ? -1 : 1, go = moveTravel(m.id, r) * Math.abs(sx);      // it goes the way it looks at that frame
  keys["t.x"] = go ? [{ f: 0, v: 0, i: "linear", o: "linear" }, { f: m.len, v: Math.round(go * way * 100) / 100, i: "linear", o: "linear" }] : [{ f: 0, v: 0, i: "linear", o: "linear" }];
  const pre: Record<string, number> = {}; for (const p of Object.keys(keys)) { const b = /^rig\.r\.(.+)$/.exec(p); if (b) pre[p] = r.pose[b[1]] ?? 0; else if (p === "rig.root.x") pre[p] = r.root?.x ?? 0; else if (p === "rig.root.y") pre[p] = r.root?.y ?? 0; }
  const others = mclipsOf(s, charId).length > 0;
  return { id: newMClipId(), char: charId, name: `${sp.n}: ${m.n}`, at: Math.max(0, Math.round(at)), off: 0, len: m.len, full: m.len, keys, pre, t0: { x: n.t.x, y: n.t.y, sx: n.t.sx, sy: n.t.sy }, ex: 1, rb: "arc", blendIn: others ? (m.loop && m.len <= 16 ? 4 : 8) : undefined, align: "hip", src: { kind: "animal", id: m.id }, loop: m.loop ? Math.max(1, opt.loops ?? m.loops ?? 2) : 1, speed: Math.max(0.1, opt.speed ?? 1) } as MClip;
}
/** where the next move goes: after the animal's last clip (0 when it has none) */
export const nextMoveAt = (s: Scene, charId: Id): number => Math.max(0, ...mclipsOf(s, charId).map(mend));
/** Put a move on the animal: after its last clip, or at `at`. Gives the scene and the new clip. */
export function addAnimalMove(s: Scene, charId: Id, moveId: string, at?: number, opt: { loops?: number; speed?: number } = {}): { scene: Scene; clip: MClip } | null {
  const c = animalClip(s, charId, moveId, at ?? nextMoveAt(s, charId), opt); if (!c) return null;
  return { scene: putMClips(s, [...mclipsOf(s), c]), clip: c };
}
/** Turn the animal round (it looks the other way). With `f` and moves on it: from that frame on (a key), so it can walk back. */
export function turnAnimal(s: Scene, charId: Id, f?: number): Scene {
  const n = s.nodes[charId]; if (!n) return s; const keyed = !!s.anim?.tracks[charId]?.["t.sx"]?.length;
  if (f === undefined || (f <= 0 && !keyed) || (!keyed && !mclipsOf(s, charId).length)) return { ...s, nodes: { ...s.nodes, [charId]: { ...n, t: { ...n.t, sx: -n.t.sx } } } };
  const now = poseNode(s, n, f).t.sx; let out = keyed ? s : setKey(s, charId, "t.sx", 0, n.t.sx); out = setKey(out, charId, "t.sx", f, -now);
  const tr = out.anim!.tracks[charId]["t.sx"].map((k) => ({ ...k, i: "linear" as const, o: "hold" as const }));      // it flips at once, it never gets thin on the way
  return { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [charId]: { ...out.anim!.tracks[charId], "t.sx": tr } } } };
}

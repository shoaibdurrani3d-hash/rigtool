// 🐾 What the ready animals (core/animals.ts) can do: idle, walk, trot, run, sit, lie down, eat, look around, wag the tail, twitch the ears.
// A move is worked out from the animal's own bones (leg heights, so the feet do not slide) and put on its Motion layer as ONE clip with its
// own keys (core/motionClips.ts): it can be moved, looped, sped up, cut, blended into the next one and replaced like any other clip. A gait
// = each leg's swing forward and back with the paw lifted on the way forward, the legs one after another (walk), in diagonal pairs (trot)
// or back pair then front pair (run), plus the body's bob, the neck's nod and the tail.
import { poseNode, setKey, type Key } from "./anim";
import { animalOf, LEGS, TAIL, type AnimalSpec } from "./animals";
import { birdOf, type BirdSpec } from "./birds";
import { critterAt, critterOf, critterTravel, flies, type CritterKind, type CritterSpec } from "./critters";
import { settleClips } from "./motionClipOps";
import { mclipsOf, mend, newMClipId, putMClips, type MClip } from "./motionClips";
import { rigOf, type Rig } from "./rig";
import type { Id, Scene } from "./types";

export interface AnimalMove { id: string; n: string; icon: string; note: string; loop: boolean; len: number; loops?: number; k?: "bird" | CritterKind; air?: 1 }      // k: for the birds, insects, fish, snake (none = the four-legged); air: only for one with wings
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
  { id: "perch", n: "Perch", icon: "🌬", note: "Stands, breathes, turns its head in quick looks, flicks the tail", loop: true, len: 72, loops: 2, k: "bird" },
  { id: "peck", n: "Peck", icon: "🌾", note: "Bows and pecks at the ground twice", loop: true, len: 36, loops: 3, k: "bird" },
  { id: "hop", n: "Hop", icon: "⤴", note: "Small hops the way it looks", loop: true, len: 14, loops: 5, k: "bird" },
  { id: "takeoff", n: "Take off", icon: "🛫", note: "Crouches, leaps and flaps up; put Fly after it", loop: false, len: 26, k: "bird" },
  { id: "fly", n: "Fly", icon: "🕊", note: "Flaps and flies the way it looks, at the height it has", loop: true, len: 10, loops: 10, k: "bird" },
  { id: "glide", n: "Glide", icon: "〰", note: "Wings held out, a slow drift forward", loop: true, len: 48, loops: 2, k: "bird" },
  { id: "land", n: "Land", icon: "🛬", note: "Brakes with the wings and comes down to where it first stood", loop: false, len: 28, k: "bird" },
  { id: "still", n: "Sit still", icon: "🌬", note: "On its legs: the feelers move, a butterfly opens and closes its wings", loop: true, len: 48, loops: 2, k: "insect" },
  { id: "crawl", n: "Crawl", icon: "🐾", note: "Three legs at a time, the way it looks", loop: true, len: 12, loops: 8, k: "insect" },
  { id: "takeoff", n: "Take off", icon: "🛫", note: "Lifts off; put Fly or Hover after it", loop: false, len: 24, k: "insect", air: 1 },
  { id: "fly", n: "Fly", icon: "〰", note: "Flies in a wavy line the way it looks, at the height it has", loop: true, len: 32, loops: 3, k: "insect", air: 1 },
  { id: "hover", n: "Hover", icon: "✳", note: "Stays in one place in the air, wings beating", loop: true, len: 32, loops: 3, k: "insect", air: 1 },
  { id: "land", n: "Land", icon: "🛬", note: "Comes down to where it first stood and folds its wings", loop: false, len: 28, k: "insect", air: 1 },
  { id: "swim", n: "Swim", icon: "🌊", note: "Swims the way it looks, the tail pushing", loop: true, len: 20, loops: 6, k: "fish" },
  { id: "float", n: "Float", icon: "🫧", note: "Stays in place, fins paddling", loop: true, len: 48, loops: 2, k: "fish" },
  { id: "dart", n: "Dart", icon: "💨", note: "A quick dash that runs out", loop: false, len: 24, k: "fish" },
  { id: "slither", n: "Slither", icon: "〰", note: "Every piece goes where the one before it was", loop: true, len: 24, loops: 5, k: "snake" },
  { id: "rear", n: "Rear up", icon: "⤴", note: "Lifts the front of its body, sways, comes down", loop: false, len: 72, k: "snake" },
  { id: "rest", n: "Rest", icon: "🌬", note: "Lies and breathes, the head dips", loop: true, len: 60, loops: 2, k: "snake" },
];
/** the moves this creature has */
export const movesFor = (s: Scene, id: Id | null | undefined): AnimalMove[] => (birdOf(s, id) ? ANIMAL_MOVES.filter((m) => m.k === "bird") : animalOf(s, id) ? ANIMAL_MOVES.filter((m) => !m.k) : ((c) => (c ? ANIMAL_MOVES.filter((m) => m.k === c.k && (!m.air || flies(c))) : []))(critterOf(s, id)));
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
// ---- birds: rest = standing with folded wings ----
const restOf = (r: Rig, id: string) => r.bones.find((b) => b.id === id)!.rest[0]!;
/** the body turned by `bd` about its tail end: where the root must go so the leg joint stays where it was (the feet stay on the ground) */
function planted(r: Rig, bd: number): { x: number; y: number } { const b = restOf(r, "body"), l = restOf(r, "lgR"), vx = l.x - b.x, vy = l.y - b.y, c = Math.cos(rad(bd)), sn = Math.sin(rad(bd)); return { x: vx - (vx * c - vy * sn), y: vy - (vx * sn + vy * c) }; }
/** the flying posture (k = how far into it): body level, neck out, legs tucked back, tail straight; wings are set by the caller */
function aloft(sp: BirdSpec, r: Rig, k: number): Vals {
  const a = sp.stand, bd = (-4 - a) * k, v: Vals = { body: bd, neck: 34 * k, head: (a - 30) * k, tail: (178 - restOf(r, "tail").ang - (-4 - a)) * k };
  for (const sd of ["R", "L"]) { v["lg" + sd] = (60 - (-4 - a)) * k; v["ft" + sd] = 34 * k; } return v;
}
const flap = (v: Vals, t: number, amp = 1, mid = 2.5) => { for (const [sd, ph] of [["R", 0], ["L", 0.03]] as const) { v["w1" + sd] = mid + 77.5 * amp * S(t, 1, ph); v["w2" + sd] = (24 * S(t, 1, ph - 0.2) - 6) * amp; } };
/** the values of a bird's move at t (0..1 of one pass) */
export function birdAt(id: string, t: number, r: Rig, sp: BirdSpec): Vals {
  const v: Vals = {}, bump = (a: number, b: number) => (t < a || t > b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a))), step = (at: number) => sm((t - at) / 0.035), lg = restOf(r, "lgR").len;
  const stand = (bd: number) => { const p = planted(r, bd); v.body = bd; v.x = p.x; v.y = (v.y ?? 0) + p.y; for (const sd of ["R", "L"]) v["lg" + sd] = -bd; };
  if (id === "perch") { v.y = sp.depth * 0.02 * S(t, 2); v.head = -16 * (step(0.14) - step(0.4)) + 12 * (step(0.5) - step(0.74)); v.neck = -4 * (step(0.14) - step(0.4)); v.tail = -14 * bump(0.8, 0.88); v.w2R = 5 * bump(0.28, 0.36); v.w2L = v.w2R; }
  else if (id === "peck") { const p = Math.pow(bump(0.1, 0.42), 2) + Math.pow(bump(0.52, 0.84), 2); stand(26 * p); v.neck = 30 * p; v.head = 36 * p; v.tail = -10 * p; }
  else if (id === "hop") { const c = bump(0, 0.24) + bump(0.78, 1), u = Math.max(0, Math.min(1, (t - 0.2) / 0.6)), up = Math.sin(Math.PI * u); v.y = lg * 0.12 * c - lg * 0.7 * up; for (const sd of ["R", "L"]) { v["lg" + sd] = 26 * c + 30 * up; v["ft" + sd] = -26 * c + 22 * up; v["w2" + sd] = 8 * up; } v.body = -6 * up; v.tail = 8 * up; }
  else if (id === "fly") { Object.assign(v, aloft(sp, r, 1)); flap(v, t); v.y = sp.depth * 0.22 * S(t, 1); v.tail = (v.tail ?? 0) + 4 * S(t, 1, 0.1); }
  else if (id === "glide") { Object.assign(v, aloft(sp, r, 1)); for (const sd of ["R", "L"]) { v["w1" + sd] = 58 + 3 * S(t, 1); v["w2" + sd] = -10 + 3 * S(t, 2); } v.y = sp.depth * 0.3 * S(t, 1); v.body = (v.body ?? 0) + 2 * S(t, 1, 0.2); }
  else if (id === "takeoff") { const c = bump(0, 0.22), k = sm((t - 0.14) / 0.45); Object.assign(v, aloft(sp, r, k)); v.y = lg * 0.16 * c; for (const sd of ["R", "L"]) { v["lg" + sd] = (v["lg" + sd] ?? 0) + 26 * c; v["ft" + sd] = (v["ft" + sd] ?? 0) - 26 * c * (1 - k); } flap(v, t * 3.2, 0.25 + 0.9 * sm((t - 0.08) / 0.2), 2.5 * k + 20 * (1 - k)); }
  else if (id === "land") { const k = 1 - sm((t - 0.3) / 0.5), c = bump(0.72, 1); Object.assign(v, aloft(sp, r, k)); v.body = (v.body ?? 0) - 16 * bump(0.2, 0.8); v.y = lg * 0.14 * c; flap(v, t * 3.4, 1.05 * (1 - sm((t - 0.62) / 0.3)), 30 * (1 - k) * (1 - sm((t - 0.7) / 0.25)) + 2.5 * k); v.tail = (v.tail ?? 0) + 14 * bump(0.15, 0.7); }
  return v;
}
/** how long one pass of a fish's swim is: a big one swims slowly */
const critLen = (m: AnimalMove, sp: CritterSpec) => (m.id === "swim" ? Math.round(10 + sp.len / 8) : m.len);
/** how long one pass of a bird's move is: a big bird flaps slowly */
const birdLen = (m: AnimalMove, sp: BirdSpec) => (m.id === "fly" ? Math.round(6 + sp.len / 14) : m.len);
/** how far one pass of a gait carries the animal (its own units, before its size) */
export function moveTravel(id: string, r: Rig): number { const g = GAITS[id]; return g ? (2 * legH(r, LEGS.h, "R") * Math.sin(rad(g.A))) / g.duty : 0; }
const prop = (k: string) => (k === "y" ? "rig.root.y" : k === "x" ? "rig.root.x" : "rig.r." + k);
/** A move as a clip on the animal's Motion layer at frame `at` (null: not an animal, or not one of its moves). */
export function animalClip(s: Scene, charId: Id, moveId: string, at: number, opt: { loops?: number; speed?: number } = {}): MClip | null {
  const n = s.nodes[charId], r = rigOf(n), sp = animalOf(s, charId), bd = birdOf(s, charId), cr = critterOf(s, charId), m = movesFor(s, charId).find((q) => q.id === moveId); if (!n || !r || !m || (!sp && !bd && !cr)) return null;
  const len = bd ? birdLen(m, bd) : cr ? critLen(m, cr) : m.len, step = len <= 16 || (cr && (m.air || m.k === "fish")) ? 1 : 2, keys: Record<string, Key[]> = {}, have = new Set(r.bones.map((b) => b.id)), K = (f: number, v: number): Key => ({ f, v: Math.round(v * 100) / 100, i: "linear", o: "linear" });
  for (let f = 0; f <= len; f += step) { const t = m.loop && f === len ? 0 : f / len, v = bd ? birdAt(m.id, t, r, bd) : cr ? critterAt(m.id, t, len, r, cr) : moveAt(m.id, t, r, sp!); for (const [k, x] of Object.entries(v)) { if (k !== "x" && k !== "y" && !have.has(k)) continue; (keys[prop(k)] ??= []).push(K(f, x)); } }
  for (const p of Object.keys(keys)) if (keys[p].every((k) => Math.abs(Number(k.v)) < 1e-6)) delete keys[p];
  const f0 = Math.max(0, Math.round(at)), was = poseNode(s, n, Math.max(0, f0 - 1)).t, sx = poseNode(s, n, f0).t.sx, way = sx < 0 ? -1 : 1, size = Math.abs(sx);      // it goes the way it looks at that frame
  const go = (bd ? ({ fly: 2.4, glide: 9, hop: 0.7, takeoff: 2.2, land: 1.6 } as Record<string, number>)[m.id] ?? 0 : 0) * (bd?.len ?? 0) || (sp ? moveTravel(m.id, r) : cr ? critterTravel(m.id, r, cr) : 0), up = bd ? bd.len * 2.4 : cr ? cr.len * 2.6 : 0;
  keys["t.x"] = !go ? [K(0, 0)] : m.id === "hop" ? [K(0, 0), K(len * 0.2, 0), K(len * 0.8, go * way * size), K(len, go * way * size)] : m.id === "dart" ? Array.from({ length: 9 }, (_, i) => K(Math.round((len * i) / 8), go * way * size * (1 - Math.pow(1 - i / 8, 2.2)))) : [K(0, 0), K(len, go * way * size)];
  if (m.id === "takeoff") keys["t.y"] = Array.from({ length: 7 }, (_, i) => K(Math.round((len * i) / 6), -up * Math.abs(n.t.sy) * sm((i / 6 - 0.16) / 0.84)));
  if (m.id === "land") { const ground = mclipsOf(s, charId).slice().sort((a, b) => a.at - b.at)[0]?.t0?.y ?? n.t.y, high = ground - was.y; keys["t.y"] = Array.from({ length: 7 }, (_, i) => K(Math.round((len * i) / 6), Math.max(0, high) * sm(i / 6 / 0.8))); }      // down to where it first stood
  if (!sp && !keys["t.y"]) keys["t.y"] = [K(0, 0)];      // (every move of a bird has its height: the one the move before left it at)
  const pre: Record<string, number> = {}; for (const p of Object.keys(keys)) { const b = /^rig\.r\.(.+)$/.exec(p); if (b) pre[p] = r.pose[b[1]] ?? 0; else if (p === "rig.root.x") pre[p] = r.root?.x ?? 0; else if (p === "rig.root.y") pre[p] = r.root?.y ?? 0; }
  const others = mclipsOf(s, charId).length > 0;
  return { id: newMClipId(), char: charId, name: `${(sp ?? bd ?? cr)!.n}: ${m.n}`, at: f0, off: 0, len, full: len, keys, pre, t0: { x: n.t.x, y: n.t.y, sx: n.t.sx, sy: n.t.sy }, ex: 1, rb: "arc", blendIn: others ? (m.loop && len <= 16 ? 4 : 8) : undefined, align: "hip", src: { kind: "animal", id: m.id }, loop: m.loop ? Math.max(1, opt.loops ?? m.loops ?? 2) : 1, speed: Math.max(0.1, opt.speed ?? 1) } as MClip;
}
/** where the next move goes: after the animal's last clip (0 when it has none) */
export const nextMoveAt = (s: Scene, charId: Id): number => Math.max(0, ...mclipsOf(s, charId).map(mend));
/** Put a move on the animal: after its last clip, or at `at`. Gives the scene and the new clip. */
export function addAnimalMove(s: Scene, charId: Id, moveId: string, at?: number, opt: { loops?: number; speed?: number } = {}): { scene: Scene; clip: MClip } | null {
  const s0 = settleClips(s, charId), c = animalClip(s0, charId, moveId, at ?? nextMoveAt(s0, charId), opt); if (!c) return null;      // (lined up first: a landing reads how high the bird is)
  const out = settleClips(putMClips(s0, [...mclipsOf(s0), c]), charId); return { scene: out, clip: mclipsOf(out).find((q) => q.id === c.id) ?? c };
}
/** Turn the animal round (it looks the other way). With `f` and moves on it: from that frame on (a key), so it can walk back. */
export function turnAnimal(s: Scene, charId: Id, f?: number): Scene {
  const n = s.nodes[charId]; if (!n) return s; const keyed = !!s.anim?.tracks[charId]?.["t.sx"]?.length;
  if (f === undefined || (f <= 0 && !keyed) || (!keyed && !mclipsOf(s, charId).length)) return { ...s, nodes: { ...s.nodes, [charId]: { ...n, t: { ...n.t, sx: -n.t.sx } } } };
  const now = poseNode(s, n, f).t.sx; let out = keyed ? s : setKey(s, charId, "t.sx", 0, n.t.sx); out = setKey(out, charId, "t.sx", f, -now);
  const tr = out.anim!.tracks[charId]["t.sx"].map((k) => ({ ...k, i: "linear" as const, o: "hold" as const }));      // it flips at once, it never gets thin on the way
  return { ...out, anim: { ...out.anim!, tracks: { ...out.anim!.tracks, [charId]: { ...out.anim!.tracks[charId], "t.sx": tr } } } };
}

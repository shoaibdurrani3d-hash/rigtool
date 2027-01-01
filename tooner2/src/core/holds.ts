// 🤝 Contact: a hand or a foot of one character holds on to another character (its hand, shoulder, waist, any bone) or to an object, from
// one frame to another: a handshake, a hug, a high five, a hand on a shoulder, two people holding hands, a hand on a door handle. The arm
// (or leg) bends to keep it there whatever both bodies do in their motions; it goes there and lets go over a few frames.
// Kept on the scene (scene.holds), worked out at every frame just before the characters are posed (anim.ts applyPose): the hold becomes a
// lock (pin) of that hand for this frame, so the arm is solved by the same IK as every other lock.
import { affApply, affInv, affMul, worldAff, type Aff } from "./geom";
import { applyStage } from "./stage";
import { boneTip, counterparts, drawnRig, ikChain, pinFrom, poseBones, restAt, rigOf, twinRig, viewRig, viewSide, withPins, type Rig } from "./rig";
import type { Id, Scene, SceneNode } from "./types";

export interface Hold {
  id: string; char: Id; end: string;      // whose hand / foot (the end bone's id)
  to: Id; bone?: string; at?: number;      // on what: a character's bone, at 0 (its start) .. 1 (its tip); or an object
  dx?: number; dy?: number;      // away from that point (the target's own units: it turns and scales with the target)
  f0: number; f1: number; ease?: number;      // from .. to (frames), and how many frames it takes to get there and to let go
  meet?: 1;      // the other one's part comes to meet it half way (a handshake, a high five): both arms reach
  name?: string;
}
export const EASE = 5;
export const holdsOf = (s: Scene): Hold[] => (s as Scene & { holds?: Hold[] }).holds ?? [];
/** the list changed: the locks of the frame go from every character (a hold that was taken away lets go at once; the next pose makes the others again) */
export const putHolds = (s0: Scene, l: Hold[]): Scene => { let nodes: Record<Id, SceneNode> | null = null; for (const id in s0.nodes) { const n = s0.nodes[id], r = rigOf(n); if (r?.hp) { const { hp: _h, ...rest } = r; void _h; (nodes ??= { ...s0.nodes })[id] = { ...n, extra: { ...(n.extra as object), rig: rest } } as SceneNode; } } const s = nodes ? { ...s0, nodes } : s0;
  if (l.length) return { ...s, holds: l } as Scene; const { holds: _o, ...rest } = s as Scene & { holds?: Hold[] }; void _o; return rest as Scene; };
export const newHoldId = () => "hd" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
export const addHold = (s: Scene, h: Omit<Hold, "id">): { scene: Scene; id: string } => { const id = newHoldId(); return { scene: putHolds(s, [...holdsOf(s), { ...h, id }]), id }; };
export const setHold = (s: Scene, id: string, p: Partial<Hold>): Scene => putHolds(s, holdsOf(s).map((h) => (h.id === id ? { ...h, ...p } : h)));
export const removeHold = (s: Scene, id: string): Scene => putHolds(s, holdsOf(s).filter((h) => h.id !== id));
/** holds of things that are gone go too (a deleted character) */
export const cleanHolds = (s: Scene): Scene => { const l = holdsOf(s), k = l.filter((h) => s.nodes[h.char] && s.nodes[h.to]); return k.length === l.length ? s : putHolds(s, k); };
/** how much a hold holds at a frame: 0 = not at all, 1 = fully (it eases in before f0 .. and out after f1) */
export function holdWeight(h: Hold, f: number): number {
  const e = Math.max(0, h.ease ?? EASE), sm = (t: number) => t * t * (3 - 2 * t); if (f >= h.f0 && f <= h.f1) return 1; if (!e) return 0;
  if (f < h.f0) return f <= h.f0 - e ? 0 : sm((f - (h.f0 - e)) / e); return f >= h.f1 + e ? 0 : sm((h.f1 + e - f) / e);
}

const FLIP: Aff = [-1, 0, 0, 1, 0, 0], I: Aff = [1, 0, 0, 1, 0, 0];
interface Seen { W: Aff; pts: Map<string, { h: [number, number]; t: [number, number] }> }
/** every bone of a character as it is seen (world units): its start and its tip, by its real id (a mirrored view shows the twin) */
export function bonesSeen(s: Scene, charId: Id): Seen | null {
  const ch = s.nodes[charId], r0 = rigOf(ch); if (!ch || !r0) return null; const r = drawnRig(r0), vr = viewRig(r), cp = vr !== r ? counterparts(r) : null, { a, mirror } = viewSide(r.view), M = poseBones(withPins(vr, a), a), W = affMul(worldAff(s, ch), mirror ? FLIP : I), pts: Seen["pts"] = new Map();
  for (const b of vr.bones) { const m = M.get(b.id); if (!m) continue; const tip = boneTip(m, restAt(b, a).len); pts.set(cp?.get(b.id) ?? b.id, { h: affApply(W, m[4], m[5]) as [number, number], t: affApply(W, tip[0], tip[1]) as [number, number] }); }
  return { W, pts };
}
/** the point a hold holds on to (world units), or null when it is gone */
export function holdPoint(s: Scene, h: Pick<Hold, "to" | "bone" | "at" | "dx" | "dy">, seen?: Seen | null): [number, number] | null {
  const n = s.nodes[h.to]; if (!n) return null; const dx = h.dx ?? 0, dy = h.dy ?? 0;
  if (h.bone && rigOf(n)) { const q = (seen ?? bonesSeen(s, h.to))?.pts.get(h.bone); if (!q) return null; const u = h.at ?? 0.5, W = worldAff(s, n), o = affApply(W, 0, 0), d = affApply(W, dx, dy); return [q.h[0] + (q.t[0] - q.h[0]) * u + d[0] - o[0], q.h[1] + (q.t[1] - q.h[1]) * u + d[1] - o[1]]; }
  return affApply(worldAff(s, n), dx, dy) as [number, number];
}
// the hand's wrist goes to a world point: a lock on the rig for this frame (rig.hp; set the way the pose tool sets a lock: on the rig as it is seen)
function pinTo(n: SceneNode, end: string, world: [number, number], W: Aff): SceneNode {
  const r0 = rigOf(n)!, r = drawnRig(r0), vr = viewRig(r), { a, mirror } = viewSide(r.view), vid = vr !== r ? counterparts(r).get(end) ?? end : end, q = affApply(affInv(W), world[0], world[1]), lx = mirror ? -q[0] : q[0];
  const put = (z: Rig): Rig => ({ ...z, hp: { ...(z.hp ?? {}), [vid]: pinFrom(z, vid, lx, q[1], a) } }), out = vr === r ? put(r) : twinRig(put(vr));
  return { ...n, extra: { ...(n.extra as object), rig: r0.fh ? { ...out, view: r0.view } : out } } as SceneNode;
}
/** the scene with every hold of this frame put on its character as a lock (nothing to hold: the same scene). Called before the characters are posed */
export function applyHolds(s1: Scene, f: number): Scene {
  const all = holdsOf(s1); if (!all.length) return s1;
  // the app keeps the posed scene from frame to frame: the locks of the frame before go first (a hold that has ended must let go)
  let s0 = s1; { let nodes: Record<Id, SceneNode> | null = null; for (const h of all) for (const id of h.meet ? [h.char, h.to] : [h.char]) { const n = (nodes ?? s1.nodes)[id], r = rigOf(n); if (r?.hp) { const { hp: _h, ...rest } = r; void _h; (nodes ??= { ...s1.nodes })[id] = { ...n, extra: { ...(n.extra as object), rig: rest } } as SceneNode; } } if (nodes) s0 = { ...s1, nodes }; }
  const act = all.map((h) => ({ h, w: holdWeight(h, f) })).filter((q) => q.w > 0 && rigOf(s0.nodes[q.h.char]) && s0.nodes[q.h.to]); if (!act.length) return s0;
  const s = applyStage(s0), seen = new Map<Id, Seen | null>(), see = (id: Id) => { if (!seen.has(id)) seen.set(id, bonesSeen(s, id)); return seen.get(id)!; };      // (all targets are read from the poses before any hold: a hand goes to where the other body is, not to where another hold has put it)
  const mid = (q: { h: [number, number]; t: [number, number] }): [number, number] => [(q.h[0] + q.t[0]) / 2, (q.h[1] + q.t[1]) / 2], mix = (a: [number, number], b: [number, number], w: number): [number, number] => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  const jobs: { char: Id; end: string; to: [number, number] }[] = [];      // to = where the middle of the hand (foot) goes, on its way there by the hold's weight
  const reach = (char: Id, end: string, to: [number, number], w: number) => { const q = see(char)?.pts.get(end); if (q && ikChain(rigOf(s.nodes[char])!, end)) jobs.push({ char, end, to: mix(mid(q), to, w) }); };
  // a hand's arm as it is seen: where its shoulder is and how far the middle of the hand can get from it
  const armOf = (char: Id, end: string) => { const c = ikChain(rigOf(s.nodes[char])!, end), P = see(char)?.pts, u = c && P?.get(c[0]), l = c && P?.get(c[1]), e = P?.get(end); if (!u || !l || !e) return null; const L = (q: { h: [number, number]; t: [number, number] }) => Math.hypot(q.t[0] - q.h[0], q.t[1] - q.h[1]); return { sh: u.h, len: (L(u) + L(l) + L(e) / 2) * 0.97 }; };
  for (const { h, w } of act) {
    const T = holdPoint(s, h, rigOf(s.nodes[h.to]) ? see(h.to) : null), mine = see(h.char)?.pts.get(h.end); if (!T || !mine) continue;
    if (h.meet && h.bone && rigOf(s.nodes[h.to]) && ikChain(rigOf(s.nodes[h.to])!, h.bone)) {
      // half way between the two hands; arms that hang straight down cannot reach sideways at that height, so the point goes up until both can (a handshake is made at the height of the belly)
      const half = mix(mid(mine), mid(see(h.to)!.pts.get(h.bone)!), 0.5), A = armOf(h.char, h.end), B = armOf(h.to, h.bone); if (A && B) { const top = Math.min(A.sh[1], B.sh[1]), ok = (y: number) => Math.hypot(half[0] - A.sh[0], y - A.sh[1]) <= A.len && Math.hypot(half[0] - B.sh[0], y - B.sh[1]) <= B.len; for (let k = 0; k < 80 && !ok(half[1]) && half[1] > top; k++) half[1] -= Math.max(1, (A.len + B.len) / 80); }
      reach(h.char, h.end, half, w); reach(h.to, h.bone, half, w); }
    else reach(h.char, h.end, T, w);
  }
  if (!jobs.length) return s0; const staged = { ...s.nodes }, nodes = { ...s0.nodes };
  // the arm is solved for the wrist (ankle); what touches is the middle of the hand, and the hand turns with the forearm: twice more with the hand as it then lies
  for (const j of jobs) { const W = worldAff(s, s.nodes[j.char]); let hv = see(j.char)!.pts.get(j.end)!;
    for (let k = 0; k < 3; k++) { staged[j.char] = pinTo(staged[j.char], j.end, [j.to[0] - (hv.t[0] - hv.h[0]) / 2, j.to[1] - (hv.t[1] - hv.h[1]) / 2], W); if (k < 2) hv = bonesSeen({ ...s, nodes: staged }, j.char)!.pts.get(j.end)!; }
    const r = rigOf(staged[j.char])!, r0 = rigOf(nodes[j.char])!; nodes[j.char] = { ...nodes[j.char], extra: { ...(nodes[j.char].extra as object), rig: { ...r0, hp: r.hp } } } as SceneNode; }
  return { ...s0, nodes };
}
/** the bone of another character (or the object) nearest to a world point: what a click picks as the thing to hold on to */
export function pickHoldTarget(s: Scene, wx: number, wy: number, not: Id, reachPx: number): Pick<Hold, "to" | "bone" | "at"> | null {
  let best: { to: Id; bone: string; at: number; d: number } | null = null;
  for (const id in s.nodes) { if (id === not || !rigOf(s.nodes[id]) || s.nodes[id].visible === false) continue; const B = bonesSeen(s, id); if (!B) continue;
    for (const [bone, q] of B.pts) { const vx = q.t[0] - q.h[0], vy = q.t[1] - q.h[1], l = vx * vx + vy * vy || 1, u = Math.max(0, Math.min(1, ((wx - q.h[0]) * vx + (wy - q.h[1]) * vy) / l)), d = Math.hypot(wx - q.h[0] - vx * u, wy - q.h[1] - vy * u); if (d < reachPx && (!best || d < best.d)) best = { to: id, bone, at: Math.round(u * 20) / 20, d }; } }
  return best ? { to: best.to, bone: best.bone, at: best.at } : null;
}

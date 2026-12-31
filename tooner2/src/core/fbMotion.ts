// 3D-B: 3D motion on a free-bone character (mockup docs/mockups/mockups-3db.html sheet 3). The 3D motion is made ONCE on a hidden
// stick person (the same engine as Import 3D Motion: projection, foot contact, root motion, body offsets...); each frame, every bone of
// the 3D skeleton (fbHuman map) is read as its 2D angle on screen at that projection, and the free-bone character gets the CHANGE from the
// stick person's rest pose: each bone's absolute turn (unmapped bones turn with their parent), written as the bone's own turn r_<id>
// (relative to its parent); the hip's height change as the hip bone's y_ and the walk along the ground as t.x - both scaled by leg length.
// The result is ONE motion clip (3D-4) on the character: props "@mod:<modifier>|p.r_<bone>" play on the bone rows (core/anim applyPose),
// keys on a bone's row inside the clip add on top (fixes).
import type { Id, Scene } from "./types";
import { applyPose, MODK, newAnim, valueAt, type Key } from "./anim";
import { emptyScene } from "./doc";
import { addStickPerson } from "./stickPerson";
import { boneTip, counterparts, poseBones, restAt, rigOf, viewRig, viewSide, withPins, type Rig } from "./rig";
import { boneMap } from "./boneMap";
import { legOf, reduceKeys, type M3Opts, type M3Source } from "./motion3d";
import { bakeMClip, settleClips } from "./motionClipOps";
import { mclipsOf, newMClipId, putMClips, type MClip, type MSrc } from "./motionClips";
import { charMod } from "./boneChar";
import { boneOrder, fbDef } from "./freeBones";
import { HSLOTS, mapOf, motionReady, type HSlot } from "./fbHuman";

export const fbProp = (modId: string, p: string) => `@${MODK}${modId}|${p}`;
export const isFbProp = (p: string) => p[0] === "@";
const LIMB = new Set<HSlot>(["uaL", "uaR", "faL", "faR", "thL", "thR", "shL", "shR"]);
const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;
// each 3D-skeleton bone of a rig on screen at its view: head / tip in the rig's space (a mirrored view: the twin bone, x flipped)
function screenBones(r: Rig): Partial<Record<HSlot, { h: [number, number]; t: [number, number] }>> {
  const { a, mirror } = viewSide(r.view), cp = counterparts(r), M = poseBones(withPins(viewRig(r), a), a), bm = boneMap(r), out: Partial<Record<HSlot, { h: [number, number]; t: [number, number] }>> = {};
  for (const sl of HSLOTS) { const id = bm[sl]; if (!id) continue; const tid = mirror ? cp.get(id) ?? id : id, b = r.bones.find((q) => q.id === tid), m = M.get(tid); if (!b || !m) continue;
    const t = boneTip(m, restAt(b, a).len), f = (p: [number, number]): [number, number] => [mirror ? -p[0] : p[0], p[1]]; out[sl] = { h: f([m[4], m[5]]), t: f(t) }; }
  return out;
}
const angOf = (q: { h: [number, number]; t: [number, number] }) => (Math.atan2(q.t[1] - q.h[1], q.t[0] - q.h[0]) * 180) / Math.PI;
export interface FbBake { keys: Record<string, Key[]>; len: number; loop: number; missing: HSlot[] }
// the motion as keys for this character's bones (own frames from 0, one pass)
export function fbMotionKeys(s: Scene, charId: Id, src: M3Source, ref: MSrc, o: M3Opts): FbBake | null {
  const m = charMod(s, charId), node = s.nodes[charId]; if (!m || !node) return null;
  const def = fbDef(m.p), map = mapOf(s, charId, m); if (!motionReady(map)) return null;
  // the stick person doing the motion (no blend, one pass, speed 1)
  let ps: Scene = { ...emptyScene(), anim: newAnim() }; const st = addStickPerson(ps, 0, 0, 300); ps = st.scene; const pid = st.id;
  const pc = bakeMClip(ps, pid, src, ref, { ...o, start: 0, blend: 0, track: false, speed: 1 }, 0, "proxy"); if (!pc) return null;
  const loop = pc.loop ?? 1; ps = settleClips(putMClips(ps, [{ ...pc, loop: 1, speed: 1 }]), pid);
  const len = Math.max(1, pc.len), t0 = ps.nodes[pid].t, r0 = rigOf(ps.nodes[pid])!, pLeg = legOf(r0) * Math.abs(t0.sx || 1);
  const by = new Map(def.bones.map((b) => [b.id, b])), L = (sl: HSlot) => { const b = map[sl] ? by.get(map[sl]!) : undefined; return b ? Math.hypot(b.t[0] - b.h[0], b.t[1] - b.h[1]) : 0; };
  const fLeg = (L("thL") + L("shL") + L("thR") + L("shR")) / 2 || 1, k = fLeg / Math.max(1e-6, pLeg), sx = Math.abs(node.t.sx || 1);
  const slotOf = new Map<string, HSlot>(); for (const [sl, id] of Object.entries(map)) if (id) slotOf.set(id, sl as HSlot);
  const restCache = new Map<number, Partial<Record<HSlot, { h: [number, number]; t: [number, number] }>>>();
  const restAtView = (r: Rig) => { const v = Math.round(r.view * 10) / 10; let q = restCache.get(v); if (!q) { q = screenBones({ ...r, pose: {}, sd: undefined, fw: {}, z: {}, vo: {}, root: undefined, pins: undefined, pinv: undefined, mv: undefined, ls: undefined }); restCache.set(v, q); } return q; };
  const keys: Record<string, Key[]> = {}, put = (p: string, f: number, v: number) => (keys[p] ??= []).push({ f, v: Math.round(v * 100) / 100, i: "linear" });
  let hip0: [number, number] | null = null;
  for (let f = 0; f <= len; f++) {
    const P = applyPose(ps, f), n = P.nodes[pid], r = rigOf(n)!, now = screenBones(r), rest = restAtView(r), abs = new Map<string, number>();
    for (const b of boneOrder(def.bones)) { const sl = slotOf.get(b.id), par = b.par ? abs.get(b.par) ?? 0 : 0;
      const d = sl && now[sl] && rest[sl] ? wrap(angOf(now[sl]!) - angOf(rest[sl]!)) : par; abs.set(b.id, d);
      const rel = wrap(d - par); put(fbProp(m.id, "p.r_" + b.id), f, rel);
      if (sl && LIMB.has(sl) && now[sl] && rest[sl]) { const ln = Math.hypot(now[sl]!.t[0] - now[sl]!.h[0], now[sl]!.t[1] - now[sl]!.h[1]), lr = Math.hypot(rest[sl]!.t[0] - rest[sl]!.h[0], rest[sl]!.t[1] - rest[sl]!.h[1]);
        if (lr > 1e-6) put(fbProp(m.id, "p.s_" + b.id), f, Math.max(0.12, Math.min(1.3, ln / lr))); } }      // a limb bent toward / away from the camera looks shorter on screen
    // the hip: where its joint is (the stick person's place + its hips joint), against the rest pose standing at the start
    const hn = now.hips?.h, hr = rest.hips?.h; if (hn && hr) {
      const W = (p: [number, number], t = n.t): [number, number] => [t.x + p[0] * (t.sx || 1), t.y + p[1] * (t.sy || 1)], wNow = W(hn), wRest = W(hr, t0);
      if (!hip0) hip0 = wNow;
      put(fbProp(m.id, "p.y_" + map.hips!), f, (wNow[1] - wRest[1]) * k); put("t.x", f, (wNow[0] - hip0[0]) * k * sx);
    }
  }
  // the walk along the ground only goes forward (the stick person's foot contact can step back a little where the standing foot changes)
  { const tx = keys["t.x"]; if (tx?.length > 1) { const sg = Math.sign(Number(tx[tx.length - 1].v) - Number(tx[0].v)) || 1; let best = Number(tx[0].v); for (const q of tx) { const v = Number(q.v); if (sg * v < sg * best) q.v = best; else best = v; } } }
  // thin the per-frame keys (the same curve within 0.05)
  const tmp: Scene = { ...s, anim: { ...(s.anim ?? newAnim()), tracks: { ...(s.anim?.tracks ?? {}), ["~fb"]: keys } } }, red = reduceKeys(tmp, "~fb", Object.keys(keys), 0, len, 0.05).anim!.tracks["~fb"];
  for (const p of Object.keys(red)) if (isFbProp(p) && red[p].every((q) => Math.abs(Number(q.v) - (p.includes("|p.s_") ? 1 : 0)) < 0.01)) delete red[p];      // a bone that never turns: no row
  return { keys: red, len, loop, missing: HSLOTS.filter((sl) => !map[sl]) };
}
// the motion as a clip on the character at frame `at`
export function bakeFbClip(s: Scene, charId: Id, src: M3Source, ref: MSrc, o: M3Opts, at: number, name: string): MClip | null {
  const b = fbMotionKeys(s, charId, src, ref, o), m = charMod(s, charId), node = s.nodes[charId]; if (!b || !m || !node) return null;
  // the pose / place before the clip: the other clips' (the document holds the pose of the frame shown), else the bone rows' keys, else rest
  const others = mclipsOf(s, charId), first = [...others].sort((a, c) => a.at - c.at)[0], tr = s.anim?.tracks[MODK + m.id] ?? {}, pre: Record<string, number> = {};
  for (const p of Object.keys(b.keys)) if (isFbProp(p)) { const q = p.slice(p.indexOf("|") + 3), def0 = q.startsWith("s_") ? 1 : 0;
    pre[p] = first?.pre?.[p] ?? (tr["p." + q]?.length ? Number(valueAt(tr["p." + q], at) ?? def0) : others.length ? def0 : Number(m.p[q] ?? def0)); }
  if (!b.keys["t.x"]) b.keys["t.x"] = [{ f: 0, v: 0, i: "linear" }];
  const t = first?.t0 ?? node.t;
  return { id: newMClipId(), char: charId, name, at: Math.max(0, Math.round(at)), off: 0, len: b.len, full: b.len, speed: Math.max(0.1, o.speed), loop: Math.max(1, b.loop), keys: b.keys, pre, t0: { x: t.x, y: t.y, sx: t.sx, sy: t.sy }, src: ref, o: { ...o }, blendIn: Math.max(0, Math.round(o.blend)) || undefined, curve: "smooth", align: "off", fb: 1 };
}
// a free-bone clip made again (its settings changed): same place, joins kept
export function rebakeFbClip(s: Scene, c: MClip, o: M3Opts, src: M3Source): Scene {
  const without = putMClips(s, mclipsOf(s).filter((q) => q.id !== c.id)), n = bakeFbClip(without, c.char, src, c.src, o, c.at, c.name); if (!n) return s;
  return settleClips(putMClips(without, [...mclipsOf(without), { ...n, id: c.id, name: c.name, curve: c.curve, strength: c.strength, blendIn: o.blend ? n.blendIn : c.blendIn, t0: c.t0 ?? n.t0, pre: { ...n.pre, ...(c.pre ?? {}) } }]), c.char);
}

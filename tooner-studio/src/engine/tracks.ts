// Per-part animation tracks on top of (or instead of) library clips.
// Clip mode: track values are offsets added to the clip pose (adjust layer).
// Keyframe mode: track values are the pose itself (after "Convert to keyframes").
import { SR, type CharType, type Pose } from "../core/sr";
import { evalKeys, setKey } from "./keys";
import { frontWeight } from "./skeleton3d";
import type { Animated, Key } from "./types";
export interface TrackHost { tracks?: Record<string, Key<number>[]>; trackAnim?: Record<string, boolean>; keyMode?: boolean }

export const POSE_TRACKS = ["x", "lift", "b", "s", "h", "a0", "a1", "a2", "a3", "l0", "l1", "l2", "l3", "f0", "f1", "sq0", "sq1", "fv", "t", "m", "o", "br", "e", "hg0", "hg1"] as const;
export const TRACK_LABEL: Record<string, string> = {
  x: "Hips X", lift: "Hips lift", b: "Body lean", s: "Spine", h: "Head", a0: "Upper arm R", a1: "Forearm R", a2: "Upper arm L", a3: "Forearm L",
  l0: "Thigh R", l1: "Shin R", l2: "Thigh L", l3: "Shin L", f0: "Foot R", f1: "Foot L", sq0: "Squash X", sq1: "Squash Y", fv: "Turn to camera", "spine.bend": "Spine bend (forward)",
  t: "Head turn", m: "Mood", o: "Mouth open", br: "Brow", e: "Eyelids", hg0: "Hand pose R", hg1: "Hand pose L"
};
const LIMB_NAME: Record<string, string> = { armR: "arm R", armL: "arm L", legR: "leg R", legL: "leg L" };
export const trackLabel = (k: string) => TRACK_LABEL[k] || (k === "twist" ? "Torso twist" : k.startsWith("out.") ? "Open " + LIMB_NAME[k.slice(4)] : k.startsWith("tw.") ? "Twist " + LIMB_NAME[k.slice(3)] : k.startsWith("len.") ? "Length " + k.slice(4).replace("_up", " upper").replace("_lo", " lower") : k.startsWith("size.") ? "Thickness " + (LIMB_NAME[k.slice(5)] || k.slice(5)) : k.startsWith("flex.") ? "Flex " + LIMB_NAME[k.slice(5)] : k.startsWith("rot.") ? "Rotate " + k.slice(4) : k.startsWith("shape.") ? "Shape key" : null) || (k.startsWith("scale.") ? "Scale " + k.slice(6).replace(/_/g, " ").toLowerCase() : k.startsWith("bulge.") ? "Bulge " + k.slice(6).replace(/_/g, " ").toLowerCase() : k);
// value of a track when it has no keys
export function trackDefault(name: string, abs: boolean): number {
  if (name.startsWith("scale.") || name.startsWith("len.") || name.startsWith("size.")) return 1;
  if (name.startsWith("part.") && (name.endsWith(".s") || name.endsWith(".op"))) return 1;
  if (name.startsWith("fk.") && /\.(scale|op|smooth|sx|sy)$/.test(name)) return 1;      // face kit scale / opacity / brow smoothness
  if (!abs) return 0;
  if (name === "sq0" || name === "sq1") return 100;
  if (name === "m") return 25;
  return 0;
}
export const isTrackAnim = (l: TrackHost, k: string) => l.trackAnim?.[k] ?? (l.tracks?.[k]?.length || 0) > 1;
export function trackAt(l: TrackHost, k: string, t: number): number {
  return evalKeys(l.tracks?.[k], t, trackDefault(k, !!l.keyMode));
}
// set a track value: stopwatch on -> key at t; off -> one value for the whole timeline
export function setTrack(l: TrackHost, k: string, t: number, v: number) {
  const tr = (l.tracks = l.tracks || {});
  if (isTrackAnim(l, k)) tr[k] = setKey(tr[k] || [], t, v, k.startsWith("hg") ? "hold" : "smooth");
  else tr[k] = [{ t: 0, v }];
}

// clip mode: add the offsets
export function applyTracks(p: Pose, l: Animated, t: number): Pose {
  if (!l.tracks) return p;
  const q: Pose = { ...p, a: (p.a || [0, 0, 0, 0]).slice(), l: (p.l || [0, 0, 0, 0]).slice(), f: (p.f || [0, 0]).slice(), sq: ((p.sq as number[]) || [100, 100]).slice() };
  const v = (k: string) => trackAt(l, k, t);
  for (const k of ["b", "s", "h", "x", "lift", "m", "o", "br", "e"] as const) { const d = v(k); if (d) (q as Record<string, unknown>)[k] = ((p as Record<string, number>)[k] || 0) + d; }
  if (v("t")) q.t = (p.t ?? (p.v === "f" ? 0 : 60)) + v("t");
  for (let i = 0; i < 4; i++) { q.a![i] += v("a" + i); q.l![i] += v("l" + i); }
  q.f![0] += v("f0"); q.f![1] += v("f1");
  (q.sq as number[])[0] += v("sq0"); (q.sq as number[])[1] += v("sq1");
  if (v("fv")) q.fv = Math.max(0, Math.min(1, frontWeight(p) + v("fv")));
  if (l.tracks.hg0?.length || l.tracks.hg1?.length) {
    const hg = (p.hg || [0, 0]).slice();
    if (l.tracks.hg0?.length) hg[0] = Math.round(v("hg0"));
    if (l.tracks.hg1?.length) hg[1] = Math.round(v("hg1"));
    q.hg = hg;
  }
  return q;
}

// keyframe mode: the tracks are the pose
export function keyedPose(l: Animated, t: number): Pose {
  const v = (k: string) => trackAt(l, k, t);
  const fv = Math.max(0, Math.min(1, v("fv")));
  return {
    v: fv >= 0.5 ? "f" : "s", fe: "abs", fv,
    b: v("b"), s: v("s"), h: v("h"), x: v("x"), lift: v("lift"),
    a: [v("a0"), v("a1"), v("a2"), v("a3")], l: [v("l0"), v("l1"), v("l2"), v("l3")], f: [v("f0"), v("f1")], sq: [v("sq0"), v("sq1")],
    t: l.tracks?.t?.length ? v("t") : fv >= 0.5 ? 0 : 60, m: v("m"), o: v("o"), br: v("br"), e: v("e"),
    hg: [Math.round(v("hg0")), Math.round(v("hg1"))]
  };
}

// absolute track values of a pose (feet as absolute angles, so foot modes don't jump)
export function poseValues(p: Pose, P: CharType): Record<string, number> {
  const q = SR.norm(p), sol = SR.solve(p, P);
  return {
    x: q.x, lift: q.lift, b: q.b, s: q.s, h: q.h, a0: q.a[0], a1: q.a[1], a2: q.a[2], a3: q.a[3], l0: q.l[0], l1: q.l[1], l2: q.l[2], l3: q.l[3],
    f0: sol.foot[0], f1: sol.foot[1], sq0: q.sq[0], sq1: q.sq[1], fv: frontWeight(p), t: q.t, m: q.m, o: q.o, br: q.br, e: q.e,
    hg0: p.hg ? p.hg[0] : 0, hg1: p.hg ? p.hg[1] : 0
  };
}
export function keyPoseAt(l: Animated, t: number, p: Pose, P: CharType, ease: Key<number>["ease"] = "smooth") {
  const vals = poseValues(p, P);
  const tr = (l.tracks = l.tracks || {});
  l.trackAnim = l.trackAnim || {};
  for (const k of POSE_TRACKS) {
    tr[k] = setKey(tr[k] || [], t, vals[k], k.startsWith("hg") ? "hold" : ease);
    l.trackAnim[k] = true;
  }
}

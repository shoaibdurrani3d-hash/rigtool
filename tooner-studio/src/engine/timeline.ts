// Evaluates a character's clips at time t: pose (with blends between clips),
// mouth from talk animations, and distance travelled along its facing.
import { SR, type Anim, type CharType, type Pose } from "../core/sr";
import { easeU } from "./keys";
import { frontWeight } from "./skeleton3d";
import type { CharacterLayer, Clip } from "./types";

export function clipAnim(c: Clip): Anim | null {
  if (c.kind !== "anim") return null;
  return (c.data as Anim) || SR.ANIMS[c.ref] || null;
}
export function clipPose(c: Clip): Pose | null {
  if (c.kind !== "pose") return null;
  return (c.data as Pose) || SR.POSES[c.ref] || null;
}

// like SR.samplePose but also blends the front-facing weight
export function sampleAnim(an: Anim, f: number): Pose {
  const k = an.keys;
  if (an.loop && an.len > 0) f = f - Math.floor(f / an.len) * an.len;
  if (f <= k[0][0]) return withFv(SR.norm(k[0][1]), frontWeight(k[0][1]));
  const last = k[k.length - 1];
  if (f >= last[0]) return withFv(SR.norm(last[1]), frontWeight(last[1]));
  for (let i = 0; i < k.length - 1; i++) {
    if (f >= k[i][0] && f <= k[i + 1][0]) {
      const span = k[i + 1][0] - k[i][0];
      const w = span > 0 ? (f - k[i][0]) / span : 0;
      return withFv(SR.lerpPose(k[i][1], k[i + 1][1], w), frontWeight(k[i][1]) * (1 - w) + frontWeight(k[i + 1][1]) * w);
    }
  }
  return withFv(SR.norm(last[1]), frontWeight(last[1]));
}
function withFv(p: Pose, fv: number): Pose { const q = { ...p }; q.fv = fv; return q; }

export function blendPoses(a: Pose, b: Pose, w: number): Pose {
  return withFv(SR.lerpPose(a, b, w), frontWeight(a) * (1 - w) + frontWeight(b) * w);
}

function mirrorPose(p: Pose): Pose {
  const fv = frontWeight(p);
  const q = fv >= 0.5 ? SR.flip(p) : SR.swap(p);
  q.fv = fv;
  return q;
}

export function poseInClip(c: Clip, t: number): Pose {
  const local = Math.max(0, Math.min(c.dur, t - c.start));
  let p: Pose;
  const an = clipAnim(c);
  if (an) {
    const f = local * c.speed * SR.FPS_BASE;
    const ff = an.loop ? f : Math.min(f, an.len);
    p = sampleAnim(an, ff);
    const mo = SR.sampleMouth(an, ff);
    if (mo !== null && mo !== undefined) p.o = mo;
  } else {
    const ps = clipPose(c) || SR.POSES.relaxed;
    p = withFv(SR.norm(ps), frontWeight(ps));
    if (ps.hg) p.hg = ps.hg.slice(0);
  }
  return c.mirror ? mirrorPose(p) : p;
}

export const REST_POSE: Pose = { v: "f", a: [10, -6, -10, 6], l: [9, 0, -9, 0], h: 3, m: 25 };

export function sortedClips(layer: CharacterLayer): Clip[] {
  return layer.clips.slice().sort((a, b) => a.start - b.start);
}

export function poseAt(layer: CharacterLayer, t: number): Pose {
  const clips = sortedClips(layer);
  let idx = -1;
  for (let i = 0; i < clips.length; i++) if (clips[i].start <= t + 1e-6) idx = i;
  if (idx < 0) return withFv(SR.norm(REST_POSE), 1);
  const c = clips[idx];
  const p = poseInClip(c, t);
  if (idx > 0 && c.blend > 0 && t - c.start < c.blend) {
    const prev = poseInClip(clips[idx - 1], Math.min(t, clips[idx - 1].start + clips[idx - 1].dur));
    const w = easeU(layer.transition.style, (t - c.start) / c.blend, layer.transition.strength);
    return blendPoses(prev, p, w);
  }
  return p;
}

// forward speed (character units per second at scale 1) of an animation clip
export function clipSpeed(c: Clip, P: CharType): number {
  const an = clipAnim(c);
  if (!an || !an.travel || !c.travel) return 0;
  const ls = (P.ul + P.ll) / 150;
  let stride: number;
  if (an.travel.px !== undefined) stride = an.travel.px * ls;
  else {
    const ks = SR.solve(an.keys[an.travel.key || 0][1], P);
    stride = Math.abs(ks.pts.ankleR[0] - ks.pts.ankleL[0]) * (an.travel.steps || 2) * (an.travel.factor || 1);
  }
  const cycle = an.len / SR.FPS_BASE / c.speed;
  return stride / cycle;
}

export function travelAt(layer: CharacterLayer, P: CharType, t: number): number {
  let d = 0;
  for (const c of layer.clips) {
    if (t <= c.start) continue;
    const el = Math.min(t, c.start + c.dur) - c.start;
    d += clipSpeed(c, P) * el;
  }
  return d;
}

export function clipNaturalDur(c: Pick<Clip, "kind" | "ref" | "data" | "speed">): number {
  if (c.kind === "anim") {
    const an = (c.data as Anim) || SR.ANIMS[c.ref];
    if (an) return an.len / SR.FPS_BASE / (c.speed || 1);
  }
  return 1;
}

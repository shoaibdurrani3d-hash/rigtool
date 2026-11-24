// Evaluates a character's clips at time t: pose (with blends between clips),
// mouth from talk animations, and distance travelled along its facing.
import { SR, type Anim, type CharType, type Pose } from "../core/sr";
import { easeU, evalKeys } from "./keys";
import { frontWeight } from "./skeleton3d";
import type { Animated, Clip, Ease, IdleLife, Key } from "./types";
import { applyTracks, keyedPose, keyPoseAt, POSE_TRACKS } from "./tracks";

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
  const local = Math.max(0, Math.min(c.dur, t - c.start)) + (c.offset || 0);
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
  if (typeof c.fv === "number") p = withFv(p, c.fv);
  return c.mirror ? mirrorPose(p) : p;
}

export const REST_POSE: Pose = { v: "f", a: [10, -6, -10, 6], l: [9, 0, -9, 0], h: 3, m: 25 };

export function sortedClips(layer: Animated): Clip[] {
  return layer.clips.filter((c) => !c.over).sort((a, b) => a.start - b.start);     // the base sequence (overlays play on top)
}

// final pose: keyframe mode = the tracks; clip mode = clips (+ smart blends) + track offsets
function poseNow(layer: Animated, t: number): Pose {
  const p = layer.keyMode ? keyedPose(layer, t) : applyTracks(clipPoseAt(layer, t), layer, t);
  return layer.life?.on ? withLife(p, layer, t) : p;
}
// 14J: the upper torso follows the spine value a moment late (a small natural lag); a rig's pose carries it as `sl` (degrees)
export const SPINE_LAG = 0.06;
export function poseAt(layer: Animated, t: number): Pose {
  const p = poseNow(layer, t);
  if (layer.kind !== "rig" || t <= 0 || !(layer.clips.length || layer.keyMode || layer.life?.on)) return p;
  const sl = Math.max(-12, Math.min(12, (poseNow(layer, Math.max(0, t - SPINE_LAG)).s || 0) - (p.s || 0)));
  return Math.abs(sl) > 1e-4 ? { ...p, sl } : p;
}
export const DEFAULT_LIFE: IdleLife = { on: true, breath: 1, sway: 1, legs: 1, arms: 1, head: 1, speed: 1 };
const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h / 9973; };
// the idle life signals at t: breathing (-1..1), sway (-1..1), a slower drift
export function lifeWaves(layer: Animated, t: number) {
  const L = layer.life || DEFAULT_LIFE, sp = Math.max(0.05, L.speed || 1), ph = seedOf(layer.id) * Math.PI * 2, q = t * sp;
  const breath = Math.sin((q / 3.4) * Math.PI * 2 + ph);
  const sway = Math.sin((q / 5.3) * Math.PI * 2 + ph * 1.7) * 0.75 + Math.sin((q / 2.9) * Math.PI * 2 + ph * 0.6) * 0.25;
  const drift = Math.sin((q / 8.1) * Math.PI * 2 + ph * 2.3);
  return { breath, sway, drift, L };
}
// breathing, sway and weight shifts added to a pose (small numbers: it never fights the action)
export function withLife(p: Pose, layer: Animated, t: number): Pose {
  const { breath, sway, drift, L } = lifeWaves(layer, t);
  const q: Pose = { ...p, a: (p.a || [0, 0, 0, 0]).slice(), l: (p.l || [0, 0, 0, 0]).slice(), sq: ((p.sq as number[]) || [100, 100]).slice() };
  const sq = q.sq as number[];
  sq[1] += 1.1 * L.breath * breath; sq[0] -= 0.45 * L.breath * breath;       // chest rises: a little taller and narrower
  q.a![0] += 1.6 * L.arms * breath + 1.2 * L.arms * drift; q.a![2] -= 1.6 * L.arms * breath + 1.2 * L.arms * drift * 0.7;   // shoulders lift, arms hang and drift
  q.a![1] += 1.5 * L.arms * sway; q.a![3] -= 1.5 * L.arms * sway * 0.8;
  q.h = (p.h || 0) + 1.4 * L.head * Math.sin(Math.asin(breath) + 0.7) + 1.2 * L.head * drift;
  q.b = (p.b || 0) + 1.3 * L.sway * sway;                                    // the body sways
  q.x = (p.x || 0) + 3 * L.sway * sway;
  // weight shifts from leg to leg: the thighs swing with the sway, one knee softens
  q.l![0] += 2.2 * L.legs * sway; q.l![2] += 2.2 * L.legs * sway;
  q.l![1] += 1.8 * L.legs * (0.5 + 0.5 * sway); q.l![3] -= 1.8 * L.legs * (0.5 - 0.5 * sway);
  return q;
}
// breathing on a rig's torso (scale of the chest part)
export function lifeTorsoScale(layer: Animated, t: number): number {
  if (!layer.life?.on) return 1;
  const { breath, L } = lifeWaves(layer, t);
  return 1 + 0.014 * L.breath * breath;
}
// does the layer animate at all (clips or tracks)?
export const isPosed = (l: Animated) => l.clips.length > 0 || !!l.keyMode || !!l.life?.on || Object.values(l.tracks || {}).some((k) => k.length);

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
// Smart transition: parts move with overlapping timing (legs lead, torso, then arms,
// head last), and big level changes (standing <-> floor) pass through a kneel.
export function smartBlend(a: Pose, b: Pose, u: number, style: Ease, strength: number, depth = 0): Pose {
  const man = SR.CHAR_TYPES.man;
  if (depth === 0) {
    const ha = SR.solve(a, man).hip[1], hb = SR.solve(b, man).hip[1];
    if (Math.abs(ha - hb) > (man.ul + man.ll) * 0.45) {
      const mid = withFv(SR.norm(SR.POSES.highkneel || SR.POSES.fullkneel), frontWeight(a) * 0.5 + frontWeight(b) * 0.5);
      return u < 0.5 ? smartBlend(a, mid, u * 2, style, strength, 1) : smartBlend(mid, b, u * 2 - 1, style, strength, 1);
    }
  }
  const e = (x: number) => easeU(style, clamp01(x), strength);
  const legs = blendPoses(a, b, e(u / 0.8)), torso = blendPoses(a, b, e(u)), arms = blendPoses(a, b, e((u - 0.1) / 0.9)), head = blendPoses(a, b, e((u - 0.2) / 0.8));
  const r: Pose = { ...torso };
  r.l = legs.l; r.f = legs.f; r.fe = legs.fe; r.lift = legs.lift;
  r.a = arms.a; r.hg = arms.hg;
  r.h = head.h; r.t = head.t; r.m = head.m; r.o = head.o; r.br = head.br; r.e = head.e;
  return r;
}

// numbers of a pose, combined: base + w * (over - ref)
function addPose<T>(base: T, over: T, ref: T, w: number): T {
  if (typeof base === "number") return (typeof over === "number" && typeof ref === "number" ? base + w * (over - ref) : base) as T;
  if (Array.isArray(base)) return base.map((v, i) => addPose(v, (over as unknown[] | undefined)?.[i] ?? v, (ref as unknown[] | undefined)?.[i] ?? v, w)) as T;
  if (base && typeof base === "object") { const o: Record<string, unknown> = {}; for (const k of Object.keys(base)) { const b = (base as Record<string, unknown>)[k], ov = (over as Record<string, unknown> | undefined)?.[k], rf = (ref as Record<string, unknown> | undefined)?.[k]; o[k] = ov === undefined || rf === undefined ? b : addPose(b, ov, rf, w); } return o as T; }
  return base;
}
// overlay clips: a second animation on the same frames (walk + shiver, talk + wave...)
export function clipPoseAt(layer: Animated, t: number): Pose {
  let p = basePoseAt(layer, t);
  const overs = layer.clips.filter((c) => c.over && t >= c.start - 1e-6 && t <= c.start + c.dur + 1e-6);
  if (!overs.length) return p;
  const rest = withFv(SR.norm(REST_POSE), 1);
  for (const c of overs) {
    // fades in and out over its blend time so it never pops
    const fade = c.blend > 0 ? Math.max(0, Math.min(1, (t - c.start) / c.blend, (c.start + c.dur - t) / c.blend)) : 1, w = (c.weight ?? 1) * fade;
    if (w <= 0) continue;
    const o = poseInClip(c, t);
    p = c.mix === "mix" ? blendPoses(p, o, Math.min(1, w)) : addPose(p, o, rest, w);
  }
  return p;
}
function basePoseAt(layer: Animated, t: number): Pose {
  const clips = sortedClips(layer);
  let idx = -1;
  for (let i = 0; i < clips.length; i++) if (clips[i].start <= t + 1e-6) idx = i;
  if (idx < 0) return withFv(SR.norm(REST_POSE), 1);
  const c = clips[idx];
  const p = poseInClip(c, t);
  if (idx > 0 && c.blend > 0 && t - c.start < c.blend) {
    const prev = poseInClip(clips[idx - 1], Math.min(t, clips[idx - 1].start + clips[idx - 1].dur));
    const u = (t - c.start) / c.blend;
    if (layer.smart !== false) return smartBlend(prev, p, u, layer.transition.style, layer.transition.strength);
    return blendPoses(prev, p, easeU(layer.transition.style, u, layer.transition.strength));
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

export function travelAt(layer: Animated, P: CharType, t: number): number {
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

// "Convert to keyframes": samples the clips (with their blends and travel) into
// keys on every track, so any part can be edited; the clips are removed.
export function bakeLayer(layer: Animated, P: CharType, yawAt: (t: number) => number) {
  if (layer.keyMode) return;
  const times = new Set<number>();
  const easeAt = new Map<number, Ease>();          // keys that start a transition carry its style
  const q = (t: number) => Math.round(t * 1000) / 1000;
  const sorted = sortedClips(layer);
  sorted.forEach((c, ci) => {
    times.add(q(c.start)); times.add(q(c.start + Math.min(c.blend, c.dur))); times.add(q(c.start + c.dur));
    if (ci > 0 && c.blend > 0) {
      easeAt.set(q(c.start), layer.transition.style);
      // a smart transition with a kneel in-between keeps its middle pose
      const a = poseAt(layer, c.start), b = poseAt(layer, c.start + c.blend);
      const man = SR.CHAR_TYPES.man;
      if (layer.smart !== false && Math.abs(SR.solve(a, man).hip[1] - SR.solve(b, man).hip[1]) > (man.ul + man.ll) * 0.45) {
        times.add(q(c.start + c.blend / 2)); easeAt.set(q(c.start + c.blend / 2), layer.transition.style);
      }
    }
    const an = clipAnim(c);
    if (an) {
      const fps = SR.FPS_BASE * c.speed;
      for (let rep = 0; rep < 200; rep++) {
        let done = false;
        for (const [f] of an.keys) {
          const tt = c.start - (c.offset || 0) + (rep * an.len + f) / fps;
          if (tt > c.start + c.dur + 1e-6) { done = true; break; }
          if (tt >= c.start) times.add(q(tt));
        }
        if (done || !an.loop) break;
      }
    }
  });
  const list = [...times].sort((a, b) => a - b);
  if (!list.length) list.push(0);
  const poses = list.map((t) => poseAt(layer, t));
  // travel: bake the distance walked into the placement keys
  const tr = list.map((t) => travelAt(layer, P, t) * layer.scale);
  const anyTravel = tr.some((d) => Math.abs(d) > 1e-3);
  if (anyTravel) {
    const x0 = (k: { t: number; v: number }[] | undefined, t: number) => (k && k.length ? evalKeys(k, t, 0) : 0);
    const xs = list.map((t, i) => ({ t, v: x0(layer.x, t) + Math.cos((yawAt(t) * Math.PI) / 180) * tr[i], ease: "linear" as Ease }));
    const zs = list.map((t, i) => ({ t, v: x0(layer.z, t) - Math.sin((yawAt(t) * Math.PI) / 180) * tr[i], ease: "linear" as Ease }));
    layer.x = xs; layer.z = zs; layer.anim = { ...(layer.anim || {}), x: true, z: true };
  }
  // pose tracks are replaced by the baked pose; scale / bulge tracks are kept
  const keep: Record<string, Key<number>[]> = {}, keepAnim: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(layer.tracks || {})) if (!(POSE_TRACKS as readonly string[]).includes(k)) { keep[k] = v; if (layer.trackAnim?.[k] !== undefined) keepAnim[k] = layer.trackAnim[k]; }
  layer.tracks = keep; layer.trackAnim = keepAnim;
  list.forEach((t, i) => keyPoseAt(layer, t, poses[i], P, easeAt.get(t) || "linear"));
  layer.clips = [];
  layer.keyMode = true;
}
// keyframe mode: library items become keys at the playhead
export function insertClipKeys(layer: Animated, kind: "anim" | "pose", ref: string, data: unknown, start: number, P: CharType): number {
  const c = { id: "tmp", kind, ref, data, start, dur: 1, speed: 1, blend: 0, travel: false } as Clip;
  const an = clipAnim(c);
  if (!an) { const ps = clipPose(c); if (ps) keyPoseAt(layer, start, withFv(SR.norm(ps), frontWeight(ps)), P); return start + 0.5; }
  const fps = SR.FPS_BASE;
  const reps = an.loop ? 2 : 1;
  let end = start;
  for (let r = 0; r < reps; r++) for (const [f] of an.keys) {
    if (r > 0 && f === 0) continue;
    const t = start + (r * an.len + f) / fps;
    keyPoseAt(layer, t, sampleAnim(an, f), P, "linear");
    end = t;
  }
  return end;
}

// remove keys that a straight line through their neighbours already gives
// (within tol degrees / units): fewer keys, same motion, much easier to edit
export function simplifyTracks(layer: Animated, tol = 1.5): number {
  let removed = 0;
  for (const [k, list] of Object.entries(layer.tracks || {})) {
    if (list.length < 3 || k.startsWith("hg")) continue;
    const keep = new Array(list.length).fill(false);
    keep[0] = keep[list.length - 1] = true;
    const rdp = (i: number, j: number) => {
      let best = -1, bd = tol;
      for (let m = i + 1; m < j; m++) {
        if (list[m].ease && list[m].ease !== "linear") { best = m; bd = Infinity; break; }   // styled keys always stay
        const u = (list[m].t - list[i].t) / Math.max(1e-6, list[j].t - list[i].t);
        const d = Math.abs(list[m].v - (list[i].v + (list[j].v - list[i].v) * u));
        if (d > bd) { bd = d; best = m; }
      }
      if (best > 0) { keep[best] = true; rdp(i, best); rdp(best, j); }
    };
    rdp(0, list.length - 1);
    const next = list.filter((_, i) => keep[i]);
    removed += list.length - next.length;
    layer.tracks![k] = next;
  }
  return removed;
}

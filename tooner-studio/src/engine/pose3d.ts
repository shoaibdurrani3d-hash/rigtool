// True 3D posing on top of the library's 2D poses: limbs can open / close out of
// the pose plane, lower limbs twist around the upper bone, the torso twists
// against the hips, and every segment can be lengthened. Works on world joints,
// so premade characters and custom rigs share it.
import type { V3 } from "./camera";

export type TrackValue = (k: string) => number;
type Limb = { id: string; root: string; mid: string; end: string; extra: string[]; side: 1 | -1 };
export interface JointNames { spine: [string, string]; upper: string[]; limbs: Limb[]; feet: string[] }

export const PREMADE_NAMES: JointNames = {
  spine: ["hip", "chest"],
  upper: ["neckTop", "headC", "elbowR", "handR", "elbowL", "handL"],
  limbs: [
    { id: "armR", root: "chest", mid: "elbowR", end: "handR", extra: [], side: 1 },
    { id: "armL", root: "chest", mid: "elbowL", end: "handL", extra: [], side: -1 },
    { id: "legR", root: "hip", mid: "kneeR", end: "ankleR", extra: ["toeR"], side: 1 },
    { id: "legL", root: "hip", mid: "kneeL", end: "ankleL", extra: ["toeL"], side: -1 }
  ],
  feet: ["ankleR", "toeR", "ankleL", "toeL"]
};
export const RIG_NAMES: JointNames = {
  spine: ["hip", "chest"],
  upper: ["neck", "headTop", "shoulderR", "elbowR", "wristR", "handR", "shoulderL", "elbowL", "wristL", "handL"],
  limbs: [
    { id: "armR", root: "shoulderR", mid: "elbowR", end: "wristR", extra: ["handR"], side: 1 },
    { id: "armL", root: "shoulderL", mid: "elbowL", end: "wristL", extra: ["handL"], side: -1 },
    { id: "legR", root: "hipR", mid: "kneeR", end: "ankleR", extra: ["toeR"], side: 1 },
    { id: "legL", root: "hipL", mid: "kneeL", end: "ankleL", extra: ["toeL"], side: -1 }
  ],
  feet: ["ankleR", "toeR", "ankleL", "toeL"]
};
// tracks that make a pose 3D (shown on the part card / gizmo)
export const OUT_TRACK = (limb: string) => "out." + limb;
export const TWIST_TRACK = (limb: string) => "tw." + limb;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Rodrigues rotation of p around the axis k (unit) through c by deg
export function rotAround(p: V3, c: V3, k: V3, deg: number): V3 {
  const a = (deg * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  const v = sub(p, c), kv = cross(k, v), d = dot(k, v);
  return [c[0] + v[0] * co + kv[0] * si + k[0] * d * (1 - co), c[1] + v[1] * co + kv[1] * si + k[1] * d * (1 - co), c[2] + v[2] * co + kv[2] * si + k[2] * d * (1 - co)];
}

// ph: the pose plane's horizontal axis (forward in side poses, the character's left in front poses)
export function apply3D(j: Record<string, V3>, ph: V3, names: JointNames, tv: TrackValue, scale: number): boolean {
  const P = norm(ph);
  let changed = false, legs = false;
  const foot0 = Math.max(...names.feet.filter((k) => j[k]).map((k) => j[k][1]));
  // torso twist: the upper body turns around the spine
  const tw = tv("twist");
  if (tw && j[names.spine[0]] && j[names.spine[1]]) {
    const c = j[names.spine[1]], k = norm(sub(j[names.spine[1]], j[names.spine[0]]));
    for (const n of names.upper) if (j[n]) j[n] = rotAround(j[n], c, k, tw);
    changed = true;
  }
  for (const L of names.limbs) {
    if (!j[L.root] || !j[L.mid] || !j[L.end]) continue;
    const tail = [L.mid, L.end, ...L.extra].filter((n) => j[n]);
    const lower = [L.end, ...L.extra].filter((n) => j[n]);
    const isLeg = L.id.startsWith("leg");
    // segment lengths
    const k1 = tv("len." + L.id + "_up"), k2 = tv("len." + L.id + "_lo");
    if (k1 && k1 !== 1) { const d = sub(j[L.mid], j[L.root]); for (const n of tail) j[n] = addv(j[n], d, k1 - 1); changed = true; legs ||= isLeg; }
    if (k2 && k2 !== 1) { const d = sub(j[L.end], j[L.mid]); for (const n of lower) j[n] = addv(j[n], d, k2 - 1); changed = true; legs ||= isLeg; }
    // open / close: swing out of the pose plane around its horizontal axis
    const o = tv(OUT_TRACK(L.id));
    if (o) { for (const n of tail) j[n] = rotAround(j[n], j[L.root], P, o * L.side); changed = true; legs ||= isLeg; }
    // twist: the lower limb turns around the upper bone (knee / elbow direction)
    const w = tv(TWIST_TRACK(L.id));
    if (w) { const ax = norm(sub(j[L.mid], j[L.root])); for (const n of lower) j[n] = rotAround(j[n], j[L.mid], ax, w * L.side); changed = true; legs ||= isLeg; }
  }
  // keep the lowest foot on the ground after the legs changed
  if (legs) {
    const foot1 = Math.max(...names.feet.filter((k) => j[k]).map((k) => j[k][1]));
    const dy = foot0 - foot1;
    if (Math.abs(dy) > 1e-6) for (const n of Object.keys(j)) j[n] = [j[n][0], j[n][1] + dy, j[n][2]];
  }
  void scale;
  return changed;
}
// does a layer use any 3D posing tracks?
export const has3D = (tracks?: Record<string, unknown[]>) => !!tracks && Object.keys(tracks).some((k) => /^(out|tw|len)\./.test(k) || k === "twist");

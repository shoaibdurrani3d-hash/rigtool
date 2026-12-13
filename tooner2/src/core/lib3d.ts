// G3 (owner 2026-12-07: "convert the library to 3D ... 2D and 3D for poses and animation; 3D need to work with the 3D Motion rig
// perfectly"): the 3D library = the same 665 poses / 164 animations (same ids, names, categories), each pose / animation key in 3D.
// A StickRig pose is drawn from one view only (front "f" or side "s"); the rig keeps two angles per bone (side turn seen from the front
// + forward swing seen from the side), so a 2D pose fills one and reads right only from its own view (crossed arms through the back,
// a front-drawn lotus with its legs hanging from the side). Here every bone gets a 3D DIRECTION: its angle in the drawn view exactly
// as drawn, plus the missing depth - front-drawn: how far it reaches FORWARD (d3.z, per bone: depth / on-screen length), side-drawn:
// how far it reaches SIDEWAYS (d3.x, screen x of the front view: the character's right is -x). The rules below are continuous (motions
// do not flicker); the review table (data/lib3dFixes.ts) corrects them entry by entry ("checked"). motionLib.libPoseRig turns the
// directions into the rig's two angles (as a BVH file: core/motion3d.ts) and keeps the drawn view exact.
import type { LibAnim, LibPose, MotionLib, SRPose } from "./motionLib";
import { LIB3D_FIXES } from "../data/lib3dFixes";
import { TOONER3D } from "../data/tooner3d";

export interface D3 { k: "z" | "x"; v: Record<string, number> }
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rad = (d: number) => (d * Math.PI) / 180;
const r2 = (v: number) => Math.round(v * 100) / 100;

// front-drawn -> forward depth per bone. Arm angles are StickRig's (from straight down, clockwise +; the R arm outward = +, L outward = -)
export function forwardOf(p: SRPose, cat = ""): D3 {
  const A = p.a ?? [0, 0, 0, 0], L = p.l ?? [0, 0, 0, 0], v: Record<string, number> = {};
  ([["uaR", "faR", "haR"], ["uaL", "faL", "haL"]] as const).forEach(([ua, fa, ha], i) => {
    const o = i === 0 ? 1 : -1, up = A[2 * i] * o, lo = (A[2 * i] + A[2 * i + 1]) * o;      // outward-positive absolute angles
    const ex = Math.sin(rad(up)), ey = Math.cos(rad(up)), hx = ex + Math.sin(rad(lo)), hy = ey + Math.cos(rad(lo));      // the hand (upper / forearm = 1; shoulder at 0, outward +x, down +y)
    const across = sm(-0.05, -0.55, hx) * sm(-0.6, -0.1, hy) * sm(2.1, 1.5, hy);      // the hand inside the torso's width, between the chest and the hips: in front of the body
    const face = sm(-0.15, -0.75, hy) * sm(0.75, 0.25, Math.abs(hx + 0.45));      // the hand up by the face / head
    const elbow = sm(25, 70, Math.abs(A[2 * i + 1])) * (1 - across) * (1 - face) * sm(1.2, 0.2, hy);      // an elbow bent otherwise: the forearm reaches partly forward (elbows bend forward)
    v[ua] = r2(0.25 * across + 0.5 * face + 0.15 * elbow); v[fa] = r2(1.6 * across + 2.2 * face + 0.7 * elbow); v[ha] = v[fa];
  });
  const sit = /sit|lotus|kneel|crouch|squat|perch/i.test(cat + " " + ((p as LibPose).n ?? ""));
  ([["thR", "shR"], ["thL", "shL"]] as const).forEach(([th, sh], i) => {
    const bent = Math.abs(L[2 * i + 1]), kw = sm(20, 60, bent);      // a knee bent in the front view: the thigh comes FORWARD (a knee cannot bend sideways), the shin stays across as drawn
    v[th] = r2(Math.tan(rad(Math.min(70, 0.5 * bent))) * kw); v[sh] = 0;
    if (sit && bent < 20) { v[th] = 4; v[sh] = 4; }      // sitting with the legs straight: along the floor, forward
  });
  return { k: "z", v };
}
// side-drawn -> sideways reach per bone (front view screen x; the character's right = -x): arms hang at a natural spread (more when
// raised), a forearm folded forward comes in toward the body; legs straight down from their own hips (0 = as each view's drawing stands:
// the drawings already hold the hip width - an extra 0.09 splayed both legs out, and at 45 deg that cancelled the stride so a walk's legs
// crossed in an X, owner 2026-12-13), the knees part when the thighs come forward
export function sidewaysOf(p: SRPose): D3 {
  const A = p.a ?? [0, 0, 0, 0], L = p.l ?? [0, 0, 0, 0], v: Record<string, number> = {};
  ([["uaR", "faR", "haR"], ["uaL", "faL", "haL"]] as const).forEach(([ua, fa, ha], i) => {
    const o = i === 0 ? -1 : 1, fold = sm(40, 110, Math.abs(A[2 * i + 1])), raise = sm(60, 150, Math.abs(A[2 * i]));
    v[ua] = r2(o * (0.14 + 0.12 * raise)); v[fa] = r2(o * (0.14 - 0.5 * fold)); v[ha] = v[fa];
  });
  ([["thR", "shR"], ["thL", "shL"]] as const).forEach(([th, sh], i) => {
    const o = i === 0 ? -1 : 1, fwd = sm(35, 90, -L[2 * i]);      // thigh forward (negative in the side view)
    v[th] = r2(o * 0.3 * fwd); v[sh] = r2(o * -0.25 * fwd);
  });
  return { k: "x", v };
}
type P3 = SRPose & { d3?: D3; auto?: boolean };
export function pose3(p: SRPose, cat: string, fixKey?: string): P3 {
  const d = p.v === "f" ? forwardOf(p, cat) : sidewaysOf(p), fx = fixKey ? LIB3D_FIXES[fixKey] : undefined;
  return { ...p, d3: fx?.d ? { k: d.k, v: { ...d.v, ...fx.d } } : d, auto: !fx?.checked };
}
// the whole 3D library (built once from the 2D one)
const MEMO = new WeakMap<object, MotionLib>();
export function toLib3D(lib: MotionLib): MotionLib {
  const hit = MEMO.get(lib); if (hit) return hit;
  const poses: LibPose[] = lib.poses.map((p) => pose3(p, p.cat, "p:" + p.id) as LibPose);
  const anims: LibAnim[] = lib.anims.map((a) => ({ ...a, keys: a.keys.map(([f, k], i) => [f, pose3(k, a.cat, LIB3D_FIXES["a:" + a.id + "@" + i] ? "a:" + a.id + "@" + i : undefined)] as [number, SRPose]), ...(LIB3D_FIXES["a:" + a.id]?.checked ? { checked: true } : {}) }));
  // 3D-L: our own true 3D motions (data/tooner3d.ts): each key's depth = the rules above with the key's own d3 values on top
  const own: LibAnim[] = TOONER3D.map((a) => ({ ...a, own: true, keys: a.keys.map(([f, k]) => { const d = pose3(k, a.cat); return [f, k.d3 ? { ...d, d3: { k: d.d3!.k, v: { ...d.d3!.v, ...k.d3.v } }, auto: false } : { ...d, auto: false }] as unknown as [number, SRPose]; }) }));
  const out: MotionLib = { poses, anims: [...anims, ...own] }; MEMO.set(lib, out); return out;
}
export const isAuto = (x: LibPose | LibAnim): boolean => ("keys" in x ? !(x as { checked?: boolean }).checked : (x as P3).auto !== false);

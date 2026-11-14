// Shots -> camera keys (Phase 9). Each shot frames its targets (wide, medium, close-up, two-shot,
// over the shoulder…) from the angle you pick, and moves (dolly, pan, orbit, crane, punch-in, shake)
// over its length. The result is ordinary camera keys with a hold at every cut, so the viewport,
// picking and export see the same camera; transitions mix the two shots around a cut.
import type { CameraState, Ease, Key, Project } from "./types";
import { focalFor } from "./camera";
import { evalKeys } from "./keys";
import { itemPoints } from "../rig/bones";
import { rigMetrics } from "../rig/rigpose";
import { charTypeOf, placementOf } from "./render";
import { sortedShots, type Shot } from "./transitions";
import type { Animated } from "./types";
import { isShown } from "./render";

const SPAN: Record<string, number> = { establish: 3.6, wide: 2.4, full: 1.3, medium: 0.85, close: 0.5, xclose: 0.3, two: 1, ots: 0.7 };
const FOCUS: Record<string, number> = { establish: 0.5, wide: 0.5, full: 0.5, medium: 0.7, close: 0.86, xclose: 0.9, two: 0.6, ots: 0.8 };   // fraction of the height above the ground

function subject(p: Project, l: Animated, t: number) {
  const P = charTypeOf(l), pl = placementOf(l, p, t);
  let H = ((P?.ul || 60) + (P?.ll || 60) + (P?.spine || 60) + (P?.neck || 10) + (P?.headR || 30) * 2) * (l.scale || 1);
  // a drawn character: its art's own height (hats, hair, a big head stay in the frame)
  if (l.kind === "rig" && !l.skeleton?.bones.length) { let top = Infinity; for (const pt of l.parts) if (pt.visible !== false) for (const q of itemPoints(pt.items)) top = Math.min(top, q[1]); if (isFinite(top)) H = Math.max(1, (rigMetrics(l).groundArt - top) * l.scale); }
  return { x: pl.x, y: pl.y, z: pl.z, H };
}
function targetsOf(p: Project, s: Shot): Animated[] {
  const mid = (s.t0 + s.t1) / 2;
  const all = p.layers.filter((l): l is Animated => (l.kind === "character" || l.kind === "rig") && l.visible && isShown(l, mid));
  const pick = all.filter((l) => s.targets.includes(l.id));
  return pick.length ? pick : all;
}
// the camera for a shot at u (0 = start … 1 = end)
export function shotState(p: Project, s: Shot, u: number): CameraState {
  const fov = p.camera.base.fov || 40, t = s.t0 + (s.t1 - s.t0) * u, a = s.amount ?? 1;
  let T = targetsOf(p, s).map((l) => subject(p, l, t));
  // objects named as targets (a wall, a trampoline): framed with the characters (their base, their height)
  for (const id of s.targets) {
    const O = p.layers.find((l) => l.id === id);
    if (!O || O.kind !== "prop" || !O.visible) continue;
    const ev = (k: string, d: number) => (O.tracks[k]?.length ? evalKeys(O.tracks[k], t, d) : d);
    const sc = ev("scale", 1), H = O.model ? O.model.size * sc * 0.8 : O.h * sc;
    T.push({ x: ev("x", p.width / 2), y: O.model ? ev("y", p.groundY) : ev("y", p.groundY) + H / 2, z: ev("z", O.z), H: Math.min(H, Math.max(1, ...T.map((q) => q.H)) * 2) });
  }
  if ((s.framing === "close" || s.framing === "xclose") && T.length > 1) T = T.slice(0, 1);    // a close-up of a group: the first one named
  const base: CameraState = { ...p.camera.base, shake: 0, shakeSpeed: 1, roll: 0, pitch: 0, yaw: s.side || 0, fov };
  if (!T.length) return { ...base, tx: p.width / 2, ty: p.height / 2, tz: 0, dist: focalFor(fov, p.height) };
  // wider framings show a person-sized space at least (a small cartoon character in a 3D set keeps the set around it)
  const Hm = Math.max(...T.map((q) => q.H), /^(wide|establish|full)$/.test(s.framing) && p.units ? 2.5 * p.units : 0);
  let fx = T.reduce((v, q) => v + q.x, 0) / T.length, fz = T.reduce((v, q) => v + q.z, 0) / T.length;
  let span = Hm * SPAN[s.framing];
  const focusOf = (q: { y: number; H: number }) => q.y - q.H * FOCUS[s.framing];
  let fy = T.reduce((v, q) => v + focusOf(q), 0) / T.length;
  if (s.framing === "two" || (T.length > 1 && (s.framing === "wide" || s.framing === "full" || s.framing === "medium" || s.framing === "establish"))) {
    // fit everyone: width and height of the group, with a margin
    const x0 = Math.min(...T.map((q) => q.x)) - Hm * 0.45, x1 = Math.max(...T.map((q) => q.x)) + Hm * 0.45;
    span = Math.max(span, ((x1 - x0) / (p.width / p.height)) * 1.08, Hm * 1.15);
    fx = (x0 + x1) / 2;
    if (s.framing === "two") fy = T[0].y - Hm * 0.55;
  }
  let yaw = s.side || 0, pitch = 0, roll = 0;
  if (s.framing === "ots" && T.length >= 2) {
    // behind the first target's shoulder, looking at the second
    const A = T[0], B = T[1];
    fx = B.x * 0.8 + A.x * 0.2; fz = B.z * 0.8 + A.z * 0.2; fy = B.y - B.H * 0.78;
    yaw += (A.x < B.x ? 1 : -1) * 28;
  }
  if (s.angle === "low") { pitch = -14; fy += span * 0.12; }
  else if (s.angle === "high") { pitch = 22; fy -= span * 0.05; }
  else if (s.angle === "dutch") roll = 11;
  let dist = span / (2 * Math.tan((fov * Math.PI) / 360));
  let shake = 0, shakeSpeed = 1;
  const w = (k: number) => k * a;
  switch (s.move) {
    case "dolly-in": dist *= 1 + w(0.14) * (1 - u) - w(0.16) * u; break;
    case "dolly-out": dist *= 1 - w(0.16) * (1 - u) + w(0.14) * u; break;
    case "push-punch": dist *= 1 - w(0.4) * u; break;
    case "pan-left": fx += span * w(0.18) * (1 - 2 * u); break;
    case "pan-right": fx -= span * w(0.18) * (1 - 2 * u); break;
    case "orbit-left": yaw += w(20) * (1 - 2 * u); break;
    case "orbit-right": yaw -= w(20) * (1 - 2 * u); break;
    case "crane-up": fy += span * w(0.18) * (1 - 2 * u); pitch += w(14) * u; break;
    case "crane-down": fy -= span * w(0.18) * (1 - 2 * u); pitch += w(14) * (1 - u); break;
    case "shake": shake = w(9); shakeSpeed = 1.4; break;
    case "handheld": shake = w(3); shakeSpeed = 0.45; break;
  }
  return { ...base, tx: fx, ty: fy, tz: fz, dist, yaw, pitch, roll, shake, shakeSpeed };
}
const PROPS: (keyof CameraState)[] = ["tx", "ty", "tz", "dist", "yaw", "pitch", "roll", "fov", "shake", "shakeSpeed"];
// rewrite the camera keys from the shots (a hold at the end of each shot = a cut)
export function applyShots(p: Project) {
  const shots = sortedShots(p.shots);
  if (!shots.length) return;
  const keys: Partial<Record<keyof CameraState, Key<number>[]>> = {};
  for (const k of PROPS) keys[k] = [];
  shots.forEach((s, i) => {
    const ease: Ease = s.move === "push-punch" ? "snappy" : s.move === "static" || s.move === "shake" || s.move === "handheld" ? "hold" : "smooth";
    const A = shotState(p, s, 0), B = shotState(p, s, 1), end = Math.max(s.t0 + 0.01, s.t1 - 0.001);
    const glide = s.in.kind === "move" && i > 0 && s.in.dur > 0;
    const next = shots[i + 1], intoNext = next && next.in.kind === "move" && next.in.dur > 0;
    for (const k of PROPS) {
      // a camera move in: the last key of the shot before eases straight into this framing
      if (glide) { const prev = keys[k]!; if (prev.length) prev[prev.length - 1] = { t: s.t0, v: prev[prev.length - 1].v, ease: "snappy" }; }
      keys[k]!.push({ t: glide ? s.t0 + s.in.dur : s.t0, v: Math.round((A[k] ?? 0) * 1000) / 1000, ease: ease === "hold" ? "linear" : ease });
      keys[k]!.push({ t: end, v: Math.round(((ease === "hold" ? A[k] : B[k]) ?? 0) * 1000) / 1000, ease: intoNext ? "smooth" : "hold" });
    }
  });
  // other camera keys (path progress, lens shift, depth of field) are not the shots' to rewrite
  const rest = Object.fromEntries(Object.entries(p.camera.keys).filter(([k]) => !PROPS.includes(k as keyof CameraState)));
  p.camera.keys = { ...rest, ...keys } as Project["camera"]["keys"];
}
let n = 0;
export function newShot(p: Project, t0: number, t1: number, patch: Partial<Shot> = {}): Shot {
  return { id: "shot_" + Date.now().toString(36) + (n++).toString(36), t0, t1, framing: "medium", targets: [], move: "static", angle: "eye", in: { kind: "cut", dur: 0 }, ...patch };
}

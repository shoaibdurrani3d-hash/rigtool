// Blender-style rotation gizmo for the selected body part: up to three rings at
// its joint (red = bend in the pose plane, green = open / turn, blue = twist).
// Dragging a ring changes that part's track; how much is measured numerically
// (track change -> screen rotation), so it works from any camera angle.
import { fastClone } from "./clone";
import type { Projected, Projector, V3 } from "./camera";
import type { Animated, Project } from "./types";
import { PART } from "./parts";
import { frontWeight } from "./skeleton3d";
import { poseAt } from "./timeline";
import { placementOf, skeletonAt } from "./render";
import { rigSkeleton } from "../rig/rigpose";
import { setTrack, trackAt } from "./tracks";

export interface WorldSkel { j: Record<string, V3>; ph: V3; down: V3 }
export function worldSkeleton(l: Animated, p: Project, t: number): WorldSkel {
  if (l.kind === "character") {
    const sk = skeletonAt(l, p, t), wf = Math.max(0, Math.min(1, frontWeight(poseAt(l, t))));
    return { j: sk.j, ph: [(1 - wf) * sk.forward[0] + wf * sk.left[0], 0, (1 - wf) * sk.forward[2] + wf * sk.left[2]], down: [0, 1, 0] };
  }
  const flat = l.depth !== "3d";
  const sk = rigSkeleton(l, poseAt(l, t), placementOf(l, p, t), flat, (k) => trackAt(l, k, t), l.tracks);
  const wf = flat ? 1 : sk.wf;
  return { j: sk.j, ph: [(1 - wf) * sk.forward[0] + wf * sk.left[0], 0, (1 - wf) * sk.forward[2] + wf * sk.left[2]], down: [0, 1, 0] };
}
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export interface Ring { track: string; color: string; label: string; key: "X" | "Y" | "Z"; pts: { x: number; y: number }[] }
export interface Gizmo { pivot: Projected; rings: Ring[]; measure: string; pivotName: string }

// which tracks each part's rings drive: [bend (X), open / turn (Y), twist (Z)]
function ringTracks(part: string): [string | null, string | null, string | null] {
  const d = PART[part];
  if (!d) return [null, null, null];
  const limb = /^(arm|leg)[RL]/.exec(part)?.[0];
  if (part.endsWith("_up")) return [d.track, "out." + limb, "tw." + limb];
  if (part.endsWith("_lo")) return [d.track, null, "tw." + limb];
  if (part === "torso") return ["s", null, "twist"];
  if (part === "head") return ["h", "t", null];
  if (part === "hips") return ["b", "yaw", "twist"];                  // lean the whole body, turn it, twist the spine
  if (part.startsWith("foot")) return [d.track, null, null];
  return [null, null, null];
}
export function partGizmo(l: Animated, p: Project, t: number, cam: Projector, part: string, size = 1, space: "local" | "world" = "local"): Gizmo | null {
  const d = PART[part];
  if (!d || d.track.startsWith("hg")) return null;
  const ws = worldSkeleton(l, p, t);
  const [a, b] = l.kind === "rig" ? d.rseg : d.seg;
  const pivotName = part === "hips" ? (l.kind === "rig" ? "hip" : "hip") : a;
  const measure = part === "hips" ? "chest" : b;
  const P = ws.j[pivotName], Q = ws.j[measure];
  if (!P || !Q) return null;
  const pp = cam.project(P);
  if (!pp) return null;
  const bone = norm(sub(Q, P)), ph = norm(ws.ph), n = norm(cross(ph, ws.down));
  const R = Math.max((34 * size) / Math.max(pp.s, 1e-3), Math.hypot(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]) * 0.55 * size);   // never smaller than ~34 px a size step on screen
  const circle = (axis: V3) => {
    let u = norm(cross(axis, [0, 1, 0]));
    if (Math.hypot(...cross(axis, [0, 1, 0])) < 1e-3) u = norm(cross(axis, [1, 0, 0]));
    const v = norm(cross(axis, u)), pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= 48; i++) {
      const th = (i / 48) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const q = cam.project([P[0] + R * (u[0] * c + v[0] * s), P[1] + R * (u[1] * c + v[1] * s), P[2] + R * (u[2] * c + v[2] * s)]);
      if (q) pts.push({ x: q.x, y: q.y });
    }
    return pts;
  };
  const [tx, ty, tz] = ringTracks(part);
  const rings: Ring[] = [];
  // local: about the bone's own axes; world: about the scene's X (red), Y (green, up) and Z (blue, towards the camera)
  const ax = space === "world" ? { bend: [0, 0, 1] as V3, open: [0, 1, 0] as V3, twist: [1, 0, 0] as V3 } : { bend: n, open: ph, twist: bone };
  if (tx) rings.push({ track: tx, color: space === "world" ? "#4d9bff" : "#ff4d5e", label: "Bend", key: space === "world" ? "Z" : "X", pts: circle(ax.bend) });
  if (ty) rings.push({ track: ty, color: "#5fd35f", label: part === "head" || part === "hips" ? "Turn" : "Open / close", key: "Y", pts: circle(ax.open) });
  if (tz) rings.push({ track: tz, color: space === "world" ? "#ff4d5e" : "#4d9bff", label: "Twist", key: space === "world" ? "X" : "Z", pts: circle(ax.twist) });
  return { pivot: pp, rings, measure, pivotName };
}
// screen angle (deg) of the measured joint around the pivot
function screenAngle(l: Animated, p: Project, t: number, cam: Projector, pivot: string, measure: string): number | null {
  const ws = worldSkeleton(l, p, t);
  const a = ws.j[pivot] && cam.project(ws.j[pivot]), b = ws.j[measure] && cam.project(ws.j[measure]);
  return a && b ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : null;
}
// degrees of screen rotation per unit of track change (sign included)
export function trackGain(l: Animated, p: Project, t: number, cam: Projector, g: Gizmo, track: string): number {
  if (track === "t" || track === "yaw") return 1;
  const a0 = screenAngle(l, p, t, cam, g.pivotName, g.measure);
  const c = fastClone(l) as Animated;
  setTrack(c, track, t, trackAt(c, track, t) + 2);
  const a1 = screenAngle(c, p, t, cam, g.pivotName, g.measure);
  if (a0 === null || a1 === null) return 1;
  const d = (((a1 - a0) % 360) + 540) % 360 - 180;
  const gain = d / 2;
  if (Math.abs(gain) < 0.12) return gain < 0 ? -0.12 : 0.12;
  return gain;
}
export function ringHit(g: Gizmo, x: number, y: number, tol: number): Ring | null {
  let best: Ring | null = null, bd = tol;
  for (const r of g.rings) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const u = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
    const d = Math.hypot(x - (a.x + dx * u), y - (a.y + dy * u));
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

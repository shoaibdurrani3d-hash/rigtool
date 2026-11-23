// 14H: the gizmo of a selected bone of a custom skeleton (and of its character). Pure helpers: which gizmo shows,
// where its handles are, and how a mouse drag becomes a track change (rot.<id> / len.<id> / root.x / root.y).
import type { SkBone } from "./types";

export type BoneGizmoKind = "rotate" | "move" | "scale";
export interface Pt { x: number; y: number }

// default: rotate rings for FK bones, move arrows for the root and IK tips; once the owner presses G / R / S, that wins
export function boneGizmoKind(b: SkBone, mode: BoneGizmoKind, auto: boolean): BoneGizmoKind {
  if (!auto) return mode;
  return !b.parent || (b.ik && b.ik > 0) ? "move" : "rotate";
}
// the scale handle sits on the bone's tip; the ring is centred on its head
export function boneHandles(head: Pt, tail: Pt, sc: number, size = 1) {
  const L = Math.hypot(tail.x - head.x, tail.y - head.y);
  return { head, tail, len: L, ringR: Math.max(34 * size / sc, Math.min(L * 0.6, 90 * size / sc)) };
}
export function hitBoneGizmo(h: ReturnType<typeof boneHandles>, kind: BoneGizmoKind, x: number, y: number, sc: number): "ring" | "tip" | "free" | null {
  const tol = 8 / sc;
  if (kind === "rotate") { const d = Math.hypot(x - h.head.x, y - h.head.y); return Math.abs(d - h.ringR) < tol ? "ring" : null; }
  if (kind === "scale") return Math.hypot(x - h.tail.x, y - h.tail.y) < tol * 1.5 ? "tip" : null;
  return Math.hypot(x - h.tail.x, y - h.tail.y) < tol * 1.8 ? "free" : null;
}
// rotation drag: the angle the mouse turned about the head (deg, -180..180), flipped when the art is mirrored on screen
export function ringDelta(head: Pt, from: Pt, to: Pt, mirrored = false): number {
  const a0 = Math.atan2(from.y - head.y, from.x - head.x), a1 = Math.atan2(to.y - head.y, to.x - head.x);
  let d = ((a1 - a0) * 180) / Math.PI; while (d > 180) d -= 360; while (d < -180) d += 360;
  return mirrored ? -d : d;
}
// scale drag: the mouse's travel along the bone / the bone's length = the change of the length factor
export function lengthDelta(head: Pt, tail: Pt, from: Pt, to: Pt, cur: number): number {
  const dx = tail.x - head.x, dy = tail.y - head.y, L = Math.hypot(dx, dy) || 1;
  const along = ((to.x - from.x) * dx + (to.y - from.y) * dy) / L;
  const next = Math.max(0.2, Math.min(3, cur * (1 + along / L)));
  return next - cur;
}

// ---- 14O: 3-axis gizmo + Blender modal (R / G / S, then X / Y / Z) for a selected bone ------------------------------------------------------------------------
export type Axis3 = "x" | "y" | "z";
export const AXIS_COLOR: Record<Axis3, string> = { x: "#ff4d5e", y: "#5bd16a", z: "#4d8dff" };      // red X, green Y, blue Z
export const FLAT = 0.3;                                                                          // the X / Y rings are drawn as turned circles (this much of the radius)
// the three rotation rings: Z = the circle in the view plane, X = turns about the horizontal axis (a vertical ellipse), Y = about the vertical axis (a horizontal ellipse)
export function ringShape(axis: Axis3, R: number): { rx: number; ry: number } { return axis === "z" ? { rx: R, ry: R } : axis === "x" ? { rx: R * FLAT, ry: R } : { rx: R, ry: R * FLAT }; }
export function hitRings3(head: Pt, R: number, x: number, y: number, sc: number): Axis3 | null {
  const tol = 8 / sc, dx = x - head.x, dy = y - head.y;
  let best: Axis3 | null = null, bd = Infinity;
  for (const a of ["z", "x", "y"] as Axis3[]) {
    const { rx, ry } = ringShape(a, R), n = Math.hypot(dx / rx, dy / ry);            // 1 = on the ellipse; distance ~ |n - 1| * the local radius
    const d = Math.abs(n - 1) * Math.min(rx, ry) * (a === "z" ? 1 : 1.0);
    if (d < tol && d < bd - 0.75 / sc) { bd = d; best = a; }      // Z (the plain circle) wins ties where the rings cross
  }
  return best;
}
// the Z handle of the move gizmo: a blue square up and to the right of the tip
export function zHandle(tail: Pt, sc: number, size = 1): Pt { return { x: tail.x + 38 * size / sc, y: tail.y - 38 * size / sc }; }
// mouse travel (comp px, art units per px) -> the track deltas of a modal R / G / S, or of a drag on one ring / handle
export interface ModalIn { op: "R" | "G" | "S"; axis: Axis3 | null; bone: string; dx: number; dy: number; angle: number; artDx: number; artDy: number; lenDelta: number }
export const DEG_PER_PX = 0.6;
export function modalDelta(m: ModalIn): Record<string, number> {
  const id = m.bone;
  if (m.op === "R") return m.axis === "x" ? { ["rx." + id]: m.dy * DEG_PER_PX } : m.axis === "y" ? { ["ry." + id]: m.dx * DEG_PER_PX } : { ["rot." + id]: m.angle };
  if (m.op === "G") return m.axis === "x" ? { ["mx." + id]: m.artDx } : m.axis === "y" ? { ["my." + id]: m.artDy } : m.axis === "z" ? { ["mz." + id]: m.artDx } : { ["mx." + id]: m.artDx, ["my." + id]: m.artDy };
  return { ["len." + id]: m.lenDelta };
}
export const modalHint = (op: "R" | "G" | "S", axis: Axis3 | null) => `${op} ${op === "R" ? "rotate" : op === "G" ? "move" : "scale"}${axis && op !== "S" ? " " + axis.toUpperCase() : ""} (Esc cancel · click / Enter confirm${op === "S" ? "" : " · X Y Z = axis"})`;

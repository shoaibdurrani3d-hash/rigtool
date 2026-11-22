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

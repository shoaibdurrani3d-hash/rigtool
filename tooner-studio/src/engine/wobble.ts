// Face wobble (phase 9.5): when the expression changes the face stretches and squashes and settles,
// in the style asked for: overshoot, elastic, anticipate (squash first) or bounce. The host's head stretches too.
import type { FaceKitLayer, Project } from "./types";

export type WobbleStyle = "overshoot" | "elastic" | "anticipate" | "bounce";
export interface FaceWobble { on: boolean; style: WobbleStyle; amount: number; dur: number; dir: "up-down" | "sideways" | "pop"; head: boolean }
export const DEFAULT_WOBBLE: FaceWobble = { on: true, style: "overshoot", amount: 0.12, dur: 0.6, dir: "up-down", head: true };
export const WOBBLE_STYLES: WobbleStyle[] = ["overshoot", "elastic", "anticipate", "bounce"];

// stretch over the change, u = 0..1 (+ = taller); anticipate starts a little before the change
export function wobbleCurve(style: WobbleStyle, u: number): number {
  if (u <= 0 || u >= 1) return 0;
  const fade = (1 - u) * (1 - u);
  switch (style) {
    case "elastic": return Math.exp(-2.5 * u) * Math.sin(2 * Math.PI * 3 * u) * fade * 1.3;
    case "bounce": return -Math.abs(Math.cos(Math.PI * 3 * u)) * Math.pow(1 - u, 1.6) + (u < 0.05 ? 0 : 0) ;
    case "anticipate": {
      if (u < 0.25) return -0.7 * Math.sin((Math.PI * u) / 0.25);
      const v = (u - 0.25) / 0.75;
      return Math.exp(-3.5 * v) * Math.sin(2 * Math.PI * 1.25 * v) * 1.2;
    }
    default: return Math.exp(-3.5 * u) * Math.sin(2 * Math.PI * 1.5 * u) * 1.15;
  }
}
// the face's wobble scale at t: [sx, sy]
export function faceWobbleAt(k: FaceKitLayer, t: number): [number, number] {
  const W = k.wobble;
  if (!W?.on || !k.exprs?.length || W.amount <= 0) return [1, 1];
  const dur = Math.max(0.05, W.dur), lead = W.style === "anticipate" ? 0.25 * dur : 0;
  let s = 0;
  for (const e of k.exprs) {
    const u = (t - (e.t - lead)) / dur;
    if (u > 0 && u < 1) s += wobbleCurve(W.style, u);
  }
  s *= W.amount;
  if (W.dir === "sideways") return [1 + s, 1 - s * 0.6];
  if (W.dir === "pop") return [1 + s * 0.6, 1 + s * 0.6];
  return [1 - s * 0.6, 1 + s];
}
// the stretch a rig's head gets from the face kit on it
export function hostHeadWobble(project: Project, hostId: string, t: number): [number, number] | null {
  for (const l of project.layers) {
    if (l.kind !== "facekit" || !l.visible || l.attach?.layer !== hostId || !l.wobble?.on || !l.wobble.head) continue;
    const w = faceWobbleAt(l, t);
    if (w[0] !== 1 || w[1] !== 1) return w;
  }
  return null;
}

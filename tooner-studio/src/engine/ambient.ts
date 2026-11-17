// Phase 14B: ambient motion on an image layer, no keyframes. A pure function of time, so a render at
// time t is always the same and the motion loops (speed is whole cycles per second).
export type AmbientKind = "sway" | "pulse" | "flicker" | "twinkle" | "drift";
export interface Ambient { kind: AmbientKind; amount: number; speed: number; phase?: number }
export interface AmbientXf { dx: number; dy: number; rot: number; scale: number; alpha: number; swing: number }   // dx in px (a looping slide), swing = the same as a smooth back-and-forth, rot in degrees

export const AMBIENT_KINDS: { kind: AmbientKind; label: string; amount: [number, number, number]; speed: number; hint: string }[] = [
  { kind: "sway", label: "Sway (trees, grass)", amount: [0, 10, 0.5], speed: 0.25, hint: "Rocks around its bottom edge. Amount = degrees." },
  { kind: "pulse", label: "Pulse (breathing, glow)", amount: [0, 0.3, 0.01], speed: 0.5, hint: "Grows and shrinks a little. Amount = fraction of its size." },
  { kind: "flicker", label: "Flicker (fire, lamps)", amount: [0, 1, 0.01], speed: 3, hint: "Opacity jitters like flame light. Amount = how deep." },
  { kind: "twinkle", label: "Twinkle (stars)", amount: [0, 1, 0.01], speed: 0.4, hint: "Slow fade in and out. Amount = how deep." },
  { kind: "drift", label: "Drift (clouds, smoke)", amount: [0, 400, 5], speed: 0.1, hint: "Slides sideways and loops. Amount = pixels per loop." }
];

const TAU = Math.PI * 2;
export function ambientAt(a: Ambient | undefined, t: number): AmbientXf {
  const id: AmbientXf = { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1, swing: 0 };
  if (!a || !a.amount) return id;
  const p = TAU * ((a.phase || 0) + t * a.speed), A = a.amount;
  switch (a.kind) {
    case "sway": id.rot = A * (Math.sin(p) * 0.8 + Math.sin(p * 2 + 1.3) * 0.2); break;
    case "pulse": id.scale = 1 + A * Math.sin(p); break;
    case "flicker": id.alpha = 1 - Math.min(1, A) * (0.5 + 0.5 * (Math.sin(p) * 0.5 + Math.sin(p * 3 + 1) * 0.3 + Math.sin(p * 5 + 2) * 0.2)); break;
    case "twinkle": id.alpha = 1 - Math.min(1, A) * (0.5 - 0.5 * Math.sin(p)); break;
    case "drift": id.dx = A * ((((a.phase || 0) + t * a.speed) % 1 + 1) % 1); id.swing = A * 0.5 * Math.sin(p); break;
  }
  return id;
}

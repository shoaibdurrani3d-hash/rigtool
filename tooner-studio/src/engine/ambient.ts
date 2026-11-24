// Phase 14B: ambient motion on an image layer, no keyframes. A pure function of time, so a render at
// time t is always the same and the motion loops (speed is whole cycles per second).
export type AmbientKind = "sway" | "bend" | "pulse" | "flicker" | "twinkle" | "drift" | "path";
// path: loops along another layer's drawn path (id of a Shape layer); back = there and back instead of restarting; follow = turns to face the way it goes
export interface Ambient { kind: AmbientKind; amount: number; speed: number; phase?: number; path?: string; back?: boolean; follow?: boolean }
export interface AmbientXf { dx: number; dy: number; rot: number; scale: number; alpha: number; swing: number; bend: number }   // dx in px (a looping slide), swing = the same as a smooth back-and-forth, rot in degrees

export const AMBIENT_KINDS: { kind: AmbientKind; label: string; amount: [number, number, number]; speed: number; hint: string }[] = [
  { kind: "sway", label: "Sway (trees, grass)", amount: [0, 10, 0.5], speed: 0.25, hint: "Rocks around its bottom edge. Amount = degrees." },
  { kind: "bend", label: "Bend sway (tree tops, grass)", amount: [0, 20, 0.5], speed: 0.25, hint: "The top leans more than the base, which stays planted. Amount = degrees at the top. Pictures bend as a mesh; other layers fall back to a gentle rock." },
  { kind: "path", label: "Loop along a path", amount: [0.1, 1, 0.05], speed: 0.1, hint: "Travels along a Shape layer's path and loops. Speed = laps per second (0.1 = 10 s a lap)." },
  { kind: "pulse", label: "Pulse (breathing, glow)", amount: [0, 0.3, 0.01], speed: 0.5, hint: "Grows and shrinks a little. Amount = fraction of its size." },
  { kind: "flicker", label: "Flicker (fire, lamps)", amount: [0, 1, 0.01], speed: 3, hint: "Opacity jitters like flame light. Amount = how deep." },
  { kind: "twinkle", label: "Twinkle (stars)", amount: [0, 1, 0.01], speed: 0.4, hint: "Slow fade in and out. Amount = how deep." },
  { kind: "drift", label: "Drift (clouds, smoke)", amount: [0, 400, 5], speed: 0.1, hint: "Slides sideways and loops. Amount = pixels per loop." }
];

const TAU = Math.PI * 2;
export function ambientAt(a: Ambient | undefined, t: number): AmbientXf {
  const id: AmbientXf = { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1, swing: 0, bend: 0 };
  if (!a || (!a.amount && a.kind !== "path")) return id;
  const p = TAU * ((a.phase || 0) + t * a.speed), A = a.amount;
  switch (a.kind) {
    case "sway": id.rot = A * (Math.sin(p) * 0.8 + Math.sin(p * 2 + 1.3) * 0.2); break;
    case "bend": id.bend = Math.tan(((A * (Math.sin(p) * 0.8 + Math.sin(p * 2 + 1.3) * 0.2)) * Math.PI) / 180); break;
    case "pulse": id.scale = 1 + A * Math.sin(p); break;
    case "flicker": id.alpha = 1 - Math.min(1, A) * (0.5 + 0.5 * (Math.sin(p) * 0.5 + Math.sin(p * 3 + 1) * 0.3 + Math.sin(p * 5 + 2) * 0.2)); break;
    case "twinkle": id.alpha = 1 - Math.min(1, A) * (0.5 - 0.5 * Math.sin(p)); break;
    case "drift": id.dx = A * ((((a.phase || 0) + t * a.speed) % 1 + 1) % 1); id.swing = A * 0.5 * Math.sin(p); break;
  }
  return id;
}

// where a layer is on its path (0..1 along it) at time t
export function pathProgress(a: Ambient, t: number): number {
  const q = (((a.phase || 0) + t * a.speed) % 1 + 1) % 1;
  return a.back ? 1 - Math.abs(2 * q - 1) : q;
}

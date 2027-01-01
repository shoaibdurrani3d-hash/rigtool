// Cartoon Animator's 15 Transition Curves (0..1 -> 0..1): for the blend of a motion clip, a clip's Time Warp, and the way from one key to
// the next (anim.ts KeyFx "tc"). Strength (0..1) works on Accelerate, Decelerate, Smooth and Pause and Move, as in Cartoon Animator.
export type MCurve = "linear" | "smooth" | "accelerate" | "decelerate" | "pausemove" | "momentum" | "damping" | "momdamp" | "stutter" | "bounce" | "stutter2" | "elasticin" | "elastic" | "elastic2" | "step";
export const MCURVES: [MCurve, string][] = [["linear", "Linear"], ["accelerate", "Accelerate"], ["decelerate", "Decelerate"], ["smooth", "Smooth"], ["pausemove", "Pause and Move"], ["momentum", "Gain Momentum before Move"], ["damping", "Damping"], ["momdamp", "Gain Momentum and Damp"], ["stutter", "Stutter Start"], ["bounce", "End in a Bounce"], ["stutter2", "Stuttering Start and End"], ["elasticin", "Elastic Start and Sudden End"], ["elastic", "Sudden Start with Elastic End"], ["elastic2", "Elastic Start and End"], ["step", "Step"]];
export const CURVE_NAME: Record<string, string> = Object.fromEntries(MCURVES);
/** the curves whose Strength does something */
export const STRONG = new Set<MCurve>(["accelerate", "decelerate", "smooth", "pausemove"]);
const elasticOut = (t: number) => (t <= 0 || t >= 1 ? Math.max(0, Math.min(1, t)) : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1);
export function curveAt(t0: number, c: MCurve = "smooth", st = 0.5): number {
  const t = Math.max(0, Math.min(1, t0)), e = 1 + 3 * Math.max(0, Math.min(1, st));
  switch (c) {
    case "linear": return t;
    case "accelerate": return Math.pow(t, e);
    case "decelerate": return 1 - Math.pow(1 - t, e);
    case "pausemove": return t < 0.5 ? 0.5 * Math.pow(2 * t, e + 1) * 0.2 : 0.1 + 0.9 * (1 - Math.pow(1 - (t - 0.5) * 2, e));
    case "momentum": return t * t * ((2.2 + 1) * t - 2.2);      // a little back first
    case "damping": return 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.5);
    case "momdamp": { const back = t * t * (3.2 * t - 2.2), soft = 1 - Math.pow(1 - t, 3), w = t * t * (3 - 2 * t); return back + (soft - back) * w; }      // a little back first, then it runs out softly
    case "stutter": return t - Math.pow(1 - t, 2) * Math.sin(6 * Math.PI * t) / (6 * Math.PI) * 3;      // go - stop - go at the start, then it runs
    case "stutter2": return t - Math.pow(2 * t - 1, 2) * Math.sin(8 * Math.PI * t) / (8 * Math.PI) * 3;      // the same at both ends
    case "bounce": { const n = 7.5625, d = 2.75; let x = t; if (x < 1 / d) return n * x * x; if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; } if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; } x -= 2.625 / d; return n * x * x + 0.984375; }
    case "elastic": return elasticOut(t);
    case "elasticin": return 1 - elasticOut(1 - t);
    case "elastic2": return t < 0.5 ? 0.5 * (1 - elasticOut(1 - 2 * t)) : 0.5 + 0.5 * elasticOut(2 * t - 1);
    case "step": return t < 1 ? 0 : 1;
    default: { const k = 0.5 + st; const a = Math.pow(t, 1 + k), b = Math.pow(1 - t, 1 + k); return a / (a + b); }      // smooth: slow - fast - slow
  }
}

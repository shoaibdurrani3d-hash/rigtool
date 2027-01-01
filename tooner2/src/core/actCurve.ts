// 🎭 the curves of the acting track (core/acting.ts): how far a beat is into its pose while it gets there
export type ActStyle = "smooth" | "snap" | "windup" | "overshoot" | "bounce" | "heavy";
const sm = (t: number) => t * t * (3 - 2 * t), back = (t: number, s: number) => { const u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
/** how far it is into the new pose (0 = the old one, 1 = the new one; may go below 0 and past 1) */
export function actCurve(style: ActStyle, t0: number): number {
  const t = Math.max(0, Math.min(1, t0));
  switch (style) {
    case "snap": return 1 - Math.pow(1 - t, 4);
    case "windup": { const a = 0.3; return t < a ? -0.14 * Math.sin((t / a) * Math.PI) : back((t - a) / (1 - a), 0.9) * 1; }      // back first (a third of the time), then in with a small pass
    case "overshoot": return back(t, 2.2);
    case "bounce": return t >= 1 ? 1 : 1 - Math.cos(t * Math.PI * 2.5) * Math.pow(1 - t, 2.2);
    case "heavy": { const e = Math.pow(t, 1.9); return e + 0.06 * Math.sin(Math.min(1, e) * Math.PI) * (t > 0.55 ? 1 : 0) * sm((t - 0.55) / 0.45) * (1 - sm(Math.max(0, (t - 0.8) / 0.2))); }
    default: return sm(t);
  }
}

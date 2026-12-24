// Body morph (Cartoon Animator's body sliders): Thin <-> Heavy and Muscle change every width of the body together, each region by its own amount
// (a heavy belly grows more than the wrists). 50 = the body as its other sliders say. Works on the slider values, so all angles follow.
import type { BodyParams } from "./params";
const mul = (l: number[], k: number[], f: number) => l.map((w, i) => w * (1 + k[i] * f));
export function shaped(P: BodyParams): BodyParams {
  const F = ((P.morph?.fat ?? 50) - 50) / 50, m = ((P.morph?.muscle ?? 50) - 50) / 50; if (!F && !m) return P;
  const f = F > 0 ? F : F * 0.42, g = m > 0 ? m : m * 0.5, A = P.anat, B = P.shape;
  return { ...P, morph: { fat: 50, muscle: 50 },
    anat: { sh: A.sh * (1 + 0.1 * f + 0.24 * g), ch: A.ch * (1 + 0.32 * f + 0.2 * g), wa: A.wa * (1 + 0.75 * f - 0.05 * g), hp: A.hp * (1 + 0.42 * f), chD: A.chD * (1 + 0.12 * f + 0.14 * g), beD: A.beD * (1 + 0.55 * Math.max(0, F) - 0.12 * Math.max(0, m)), buD: A.buD * (1 + 0.15 * f) },
    shape: { ...B, W: B.W * (1 + 0.34 * f + 0.06 * g), belly: B.belly + 0.22 * Math.max(0, F) },
    arm: { ...P.arm, w: mul(mul(P.arm.w, [0.4, 0.45, 0.35, 0.3, 0.12], f), [0.42, 0.5, 0.18, 0.4, 0.05], g) }, leg: { ...P.leg, w: mul(mul(P.leg.w, [0.45, 0.45, 0.35, 0.32, 0.15], f), [0.25, 0.32, 0.1, 0.38, 0.04], g) },
    neck: { ...P.neck, w: P.neck.w * (1 + 0.28 * f + 0.3 * g) } };
}

// ✨ Even lines: a part that points toward or away from you is drawn shorter, and its line got thin on two sides with it. The pen is stretched
// the other way round, so the line is equally thick everywhere on screen. Made new in every frame (stroke.pen).
import type { Id, SceneNode } from "./types";
import { affMul, affOf, type Aff } from "./geom";
type Pen = [number, number, number, number];
/** the pen for a line drawn in a space that shows as M; undefined = the plain round pen */
export function penFor(M: Aff): Pen | undefined {
  const [a, b, c, d] = M, det = a * d - b * c; if (Math.abs(det) < 1e-6) return undefined;
  // the two sizes of the squeeze: the shapes' own size is left alone (a small character keeps its thin lines), only the difference is evened
  const E = (a * a + b * b + c * c + d * d) / 2, F = Math.sqrt(Math.max(0, E * E - det * det)), s1 = Math.sqrt(E + F), s2 = Math.sqrt(Math.max(1e-9, E - F)); if (s1 / s2 < 1.06) return undefined;
  // M^-1 * s (the direction that is not squeezed keeps its thickness), but never more than 5 x: a part seen end-on
  let p: Pen = [(d / det) * s1, (-b / det) * s1, (-c / det) * s1, (a / det) * s1]; if (s1 / s2 > 5) { const k = 5 / (s1 / s2); p = p.map((v) => v * k) as Pen; }
  return p.map((v) => Math.round(v * 40) / 40) as Pen;
}
export function evenLines(get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, char: Id, on: boolean): void {
  const walk = (id: Id, M: Aff) => { const n = get(id); if (!n || !n.visible) return; const W = affMul(M, affOf(n.t)); if (n.kind === "group") { for (const c of n.children) walk(c, W); return; }
    if (n.kind !== "shape" || !n.stroke) return; const pen = on && !n.warp && !n.stroke.brush ? penFor(W) : undefined, was = n.stroke.pen; if (!pen && !was) return; if (pen && was && pen.every((v, i) => v === was[i])) return;
    const { pen: _p, ...st } = n.stroke; put({ ...n, stroke: pen ? { ...st, pen } : st }); };
  const c = get(char); if (c?.kind === "group") for (const k of c.children) walk(k, [1, 0, 0, 1, 0, 0]);
}

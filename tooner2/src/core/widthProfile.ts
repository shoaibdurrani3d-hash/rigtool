// K2b: line weight along a stroke (Illustrator's Width tool / a thickness brush). An open stroke becomes a RIBBON: a filled outline made
// from its centre line + a width per sample (kept in extra.ribbon, so the widths can be changed again). Profiles: even, taper (both
// ends), taper start, taper end.
import { fitPath, ribbon, sampleNodes } from "./fit";
import { geomToPaths } from "./paths";
import type { Geom, ShapeNode } from "./types";

export interface Ribbon { c: [number, number][]; w: number[] }      // the centre line (the shape's own units) and the full width there
export const ribbonOf = (n: ShapeNode): Ribbon | null => ((n.extra as { ribbon?: Ribbon } | undefined)?.ribbon ?? null);
// an open stroke (no fill), or a ribbon already
export function canWidth(n: ShapeNode | undefined): boolean {
  if (!n || n.kind !== "shape") return false; if (ribbonOf(n)) return true;
  if (n.fill || !n.stroke) return false; const sp = geomToPaths(n.geom); return sp.length === 1 && !sp[0].closed && sp[0].nodes.length >= 2;
}
const outline = (r: Ribbon): Geom => ({ type: "bezier", closed: true, nodes: fitPath(ribbon(r.c, r.w), 0.25, true) });
export function toRibbon(n: ShapeNode): ShapeNode | null {
  if (ribbonOf(n)) return n; if (!canWidth(n)) return null;
  const sp = geomToPaths(n.geom)[0], c = sampleNodes(sp.nodes, false, 10), last = sp.nodes[sp.nodes.length - 1]; c.push([last.x, last.y]);
  const r: Ribbon = { c, w: c.map(() => n.stroke!.width) };
  return { ...n, geom: outline(r), fill: { type: "solid", color: n.stroke!.color }, stroke: null, extra: { ...n.extra, ribbon: r } };
}
export const withRibbon = (n: ShapeNode, r: Ribbon): ShapeNode => ({ ...n, geom: outline(r), extra: { ...n.extra, ribbon: r } });
// the sample nearest to a point (shape units)
export function nearestSample(r: Ribbon, x: number, y: number): { i: number; d: number } {
  let best = { i: 0, d: Infinity }; r.c.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < best.d) best = { i, d }; }); return best;
}
// the width at sample i set to `w`, the samples round it blended in over `radius` (along the line)
export function setWidthAt(r: Ribbon, i: number, w: number, radius: number, base?: number[]): Ribbon {
  const w0 = base ?? r.w, along: number[] = [0]; for (let k = 1; k < r.c.length; k++) along.push(along[k - 1] + Math.hypot(r.c[k][0] - r.c[k - 1][0], r.c[k][1] - r.c[k - 1][1]));
  const nw = w0.map((v, k) => { const t = Math.max(0, 1 - Math.abs(along[k] - along[i]) / Math.max(1e-6, radius)), f = t * t * (3 - 2 * t); return Math.max(0.2, v + (w - w0[i]) * f); });
  return { ...r, w: nw };
}
export type Profile = "even" | "taper" | "start" | "end";
export function applyProfile(r: Ribbon, p: Profile, width = Math.max(...r.w)): Ribbon {
  const n = r.c.length; return { ...r, w: r.c.map((_, k) => { const t = n > 1 ? k / (n - 1) : 0.5, f = p === "even" ? 1 : p === "taper" ? Math.pow(Math.sin(Math.PI * t), 0.6) : p === "start" ? Math.pow(t, 0.6) : Math.pow(1 - t, 0.6); return Math.max(0.2, width * f); }) };
}

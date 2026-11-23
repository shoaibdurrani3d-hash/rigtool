// Phase 14K item 3: marquee (rubber-band) selection. Pure hit-testing; the viewport supplies each object's bounds (comp space).
import { lockedByGroup, topGroupOf } from "./groups";
import { partSeg, PART_DEFS } from "./parts";
import type { Project } from "./types";
import type { Projected } from "./camera";

export type Box = [number, number, number, number];                    // x0 y0 x1 y1
export interface MarqueeItem { id: string; box: Box }
export type MarqueeMode = "set" | "add" | "remove";

export const normBox = (m: { x0: number; y0: number; x1: number; y1: number }): Box => [Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.max(m.x0, m.x1), Math.max(m.y0, m.y1)];
export const boxesTouch = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const marqueeMode = (e: { shiftKey?: boolean; altKey?: boolean }): MarqueeMode => (e.altKey ? "remove" : e.shiftKey ? "add" : "set");
export const boxOfPoints = (pts: { x: number; y: number }[]): Box | null => (pts.length ? [Math.min(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.y))] : null);

// the layers the box touches, as what gets selected: a group counts as ONE (its outermost group, or the layers directly inside `entered`);
// locked layers / groups are skipped. Order: first touched first, no duplicates.
export function marqueeLayers(p: Project, items: MarqueeItem[], box: Box, entered?: string | null): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (!boxesTouch(it.box, box)) continue;
    const l = p.layers.find((q) => q.id === it.id);
    if (!l) continue;
    if (lockedByGroup(p, l)) continue;
    const top = topGroupOf(p, l, entered);
    if (top.locked || lockedByGroup(p, top)) continue;
    if (!out.includes(top.id)) out.push(top.id);
  }
  return out;
}
// set / add (Shift) / remove (Alt) on the current selection (primary first)
export function applyMarquee(current: string[], found: string[], mode: MarqueeMode): string[] {
  if (mode === "set") return found;
  if (mode === "add") return [...current, ...found.filter((id) => !current.includes(id))];
  return current.filter((id) => !found.includes(id));
}

// does the segment a-b touch the box?
export function segTouchesBox(a: { x: number; y: number }, b: { x: number; y: number }, box: Box): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - box[0]], [dx, box[2] - a.x], [-dy, a.y - box[1]], [dy, box[3] - a.y]] as [number, number][]) {
    if (p === 0) { if (q < 0) return false; }
    else { const r = q / p; if (p < 0) { if (r > t1) return false; t0 = Math.max(t0, r); } else { if (r < t0) return false; t1 = Math.min(t1, r); } }
  }
  return true;
}
// a posed character's parts (head, torso, arms, legs, hands, feet, hips) the box touches
export function partsInBox(J: Record<string, Projected>, rig: boolean, box: Box): string[] {
  const out: string[] = [];
  for (const def of PART_DEFS) { const sg = partSeg(def, J, rig); if (sg && segTouchesBox(sg[0], sg[1], box)) out.push(def.id); }
  return out;
}

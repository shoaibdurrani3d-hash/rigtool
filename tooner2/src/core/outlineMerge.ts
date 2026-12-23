// Merged outlines (outline test, 2026-12-23): body parts that meet at a joint (hip, shoulder, neck base) show ONE outer outline
// there instead of two crossing borders. Draw-time only: nothing in the geometry, rig, keys or views changes. An outline shape carries
// joint notes (extra.jm); when it is drawn, its line is hidden where it lies INSIDE the neighbour part AND within a circle round the
// joint. Both parts of a pair carry the note (each hides its line inside the other), so it does not matter which one is drawn on top
// (near / far arm, every view). Everything is read from the posed scene each frame, so poses, 360 turns, library and 3D motions keep it.
// Lines away from the joint stay (an arm crossing in front of the body, legs crossing in a stride). Off: rig.olMerge = false.
import type { Id, Scene, SceneNode } from "./types";
import { affApply, affInv, affMul, affScale, worldAff, type Aff } from "./geom";
import { rigOf } from "./rig";
import type { MaskItem } from "../render/raster";

/** a joint note: hide this line inside node `by` within radius r of (x, y); (x, y, r) are in the local units of node `at` */
export interface JointMerge { by: Id; at: Id; x: number; y: number; r: number }
export const jointNotes = (n: SceneNode | undefined): JointMerge[] | undefined => (n?.extra as { jm?: JointMerge[] } | undefined)?.jm;

/** is merging on for the character this node belongs to (rig.olMerge, default on) */
export function mergeOn(s: Scene, n: SceneNode): boolean {
  for (let p: SceneNode | undefined = n; p; p = p.parent ? s.nodes[p.parent] : undefined) { const r = rigOf(p); if (r) return r.olMerge !== false; }
  return true;
}
/** the mask items that hide a line shape near its joints: each neighbour's shapes, limited to the joint circle (in the line's local
 *  units, as the renderer's masks; fully hidden within 40 % of r, fading back to the rim); W = where the line is drawn (world, before the camera). Empty = nothing to hide. */
export function jointMaskItems(s: Scene, n: SceneNode, W: Aff): MaskItem[] {
  const jm = jointNotes(n); if (!jm?.length || !mergeOn(s, n)) return [];
  const Ni = affInv(W), out: MaskItem[] = [];
  for (const j of jm) {
    const by = s.nodes[j.by], at = s.nodes[j.at]; if (!by || !at || !by.visible) continue;
    const A = affMul(Ni, worldAff(s, at, false)), [cx, cy] = affApply(A, j.x, j.y), r = j.r * affScale(A);
    if (!Number.isFinite(cx + cy + r) || r <= 0) continue;
    const clip = { x: cx, y: cy, r, soft: 0.4 }, eat = (q: SceneNode) => { if (!q.visible) return; if (q.kind === "shape") out.push({ geom: q.geom, fill: q.fill, rel: affMul(Ni, worldAff(s, q, false)), clip }); else q.children.forEach((c) => s.nodes[c] && eat(s.nodes[c])); };
    eat(by);
  }
  return out;
}
/** turn merged outlines on / off for a character (a rig flag; the drawing data is not touched) */
export function setOutlineMerge(s: Scene, charId: Id, on: boolean): Scene {
  const ch = s.nodes[charId], r = rigOf(ch); if (!ch || !r) return s;
  return { ...s, nodes: { ...s.nodes, [charId]: { ...ch, extra: { ...(ch.extra as object), rig: { ...r, olMerge: on } } as never } as SceneNode } };
}

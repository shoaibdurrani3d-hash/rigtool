// Shape layer helpers: creation, coordinate conversion, boolean merge.
import { booleanOp, type BoolOp } from "../vector/boolean";
import { mapPath, type P2, type VPath } from "../vector/geom";
import { newFill, newStroke, type Appearance } from "../vector/stroke";
import { uid } from "./project";
import type { ShapeLayer } from "./types";

export function newShapeLayer(name: string, x: number, y: number, z: number, paths: VPath[], appearance?: Appearance): ShapeLayer {
  const open = paths.every((p) => !p.closed);
  return {
    id: uid("shape"), kind: "shape", name, visible: true, paths, x, y, z, rotation: 0, scale: 1,
    appearance: appearance || { items: open ? [newStroke("#141414", 6)] : [newFill("#ffd54a"), newStroke("#141414", 6)] }
  };
}
export function worldToLocal(l: ShapeLayer, wx: number, wy: number): P2 {
  const r = (-l.rotation * Math.PI) / 180, dx = (wx - l.x) / l.scale, dy = (wy - l.y) / l.scale;
  return [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)];
}
export function localToWorld(l: ShapeLayer, x: number, y: number): P2 {
  const r = (l.rotation * Math.PI) / 180;
  return [l.x + (x * Math.cos(r) - y * Math.sin(r)) * l.scale, l.y + (x * Math.sin(r) + y * Math.cos(r)) * l.scale];
}
// Combine shapes: the bottom-most one is the base (Illustrator "Minus Front").
export function mergeShapes(op: BoolOp, ordered: ShapeLayer[]): ShapeLayer {
  const base = ordered[0];
  const toBase = (l: ShapeLayer) => l.paths.map((p) => mapPath(p, (x, y) => { const w = localToWorld(l, x, y); return worldToLocal(base, w[0], w[1]); }));
  const paths = booleanOp(op, base.paths, ordered.slice(1).map(toBase));
  const out: ShapeLayer = { ...base, id: uid("shape"), name: base.name + " (" + op + ")", paths, appearance: JSON.parse(JSON.stringify(base.appearance)) };
  delete out.looks; delete out.pathLook; delete out.shapeKeys;   // 14E: the merged outline has new paths: one appearance
  return out;
}

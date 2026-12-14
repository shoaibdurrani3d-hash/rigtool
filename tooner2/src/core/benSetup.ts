// Ben's setup round (3D-A, owner 2026-12-14 "make them perfect by using pen FFD with proper curve shape hips"): what the 360 Angle
// Creator stores for Ben, the layered base character, so every library / 3D motion shows the right drawing for where each part points.
// Done as a recipe of the creator's own edits (Generate, Layer, pen edits = a3d outlines at a point, the bend's hip joint), not as data,
// so it follows Ben's art when that changes.
import type { Geom, Id, Scene } from "./types";
import { rigOf, setRig } from "./rig";
import { generate, partsOf, setLay, shapesOf } from "./angle360Edit";
import { akey } from "./angle360";
import { geomToPaths, mapPaths, toD } from "./paths";

type Ex = { a3d?: Record<string, string>; a3e?: Record<string, 1> };
type Box = { x0: number; y0: number; x1: number; y1: number };
// a pen edit of a part's drawing at a point: every outline of the part moved by f (one box round the whole part, so a leg's cuff moves with it)
export function penEdit(s: Scene, part: Id, key: string, f: (x: number, y: number, box: Box) => [number, number]): Scene {
  const own = shapesOf(s, part).map((n) => [n, ((n.extra ?? {}) as Ex).a3d?.[key]] as const).filter((q): q is [typeof q[0], string] => !!q[1]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [, d] of own) for (const p of geomToPaths({ type: "path", d } as Geom)) for (const v of p.nodes) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  let out = s;
  for (const [n, d] of own) {
    const ex = (n.extra ?? {}) as Ex, d2 = toD(mapPaths(geomToPaths({ type: "path", d } as Geom), (x, y) => f(x, y, { x0, y0, x1, y1 }), 1));
    out = { ...out, nodes: { ...out.nodes, [n.id]: { ...out.nodes[n.id], extra: { ...ex, a3d: { ...ex.a3d, [key]: d2 }, a3e: { ...(ex.a3e ?? {}), [key]: 1 } } } as never } };
  }
  return out;
}
// points near (cx, cy) move by (dx, dy), softly less further out (radius r) - a corner tucked in / rounded
export const tuck = (cx: number, cy: number, dx: number, dy: number, r: number) => (x: number, y: number): [number, number] => {
  const w = Math.max(0, 1 - Math.hypot(x - cx, y - cy) / r), k = w * w * (3 - 2 * w); return [x + dx * k, y + dy * k];
};

export function benSetup(s0: Scene, id: Id): Scene {
  // hips: the top of each leg (the seat) stays with the pelvis and the thigh bends round the hip joint like the knee (Bend: hip joint)
  let s = setRig(s0, id, (q) => ({ ...q, parts: q.parts.map((p) => /^th/.test(p.bone) && p.skin ? { ...p, skin: { ...p.skin, hip: 0.25, hipZone: 0.3 } } : p) }));
  s = generate(s, id, partsOf(s, id));      // ⚡ every part's angle points from the art
  const R = rigOf(s.nodes[id]); if (!R) return s;
  const body = R.parts.find((p) => p.bone === "chest")?.node;
  for (const b of ["thL", "thR"]) {
    const leg = R.parts.find((p) => p.bone === b)?.node; if (!leg) continue;
    // Sit at 45 / 90 / 135 (the thigh ▲ toward / across / ▼ away at those columns): the hoodie hem over the trouser top (☰ Layer) and the
    // seat's back-top corner tucked under it (✒ pen) - a round seat instead of a square block
    for (const k of [akey(45, 1), akey(90, 0), akey(135, -1)]) {
      if (body) s = setLay(s, id, leg, k, { rel: "below", part: body });
      s = penEdit(s, leg, k, (x, y, bx) => tuck(bx.x0, bx.y0, 15, 6, (bx.x1 - bx.x0) * 1.1)(x, y));
    }
  }
  return s;
}

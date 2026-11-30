// Round 8d (modifier anchors placed on the canvas) + 8e (shape keys: liquify motion record morphs the outline)
import { describe, expect, it } from "vitest";
import { getProp, lerpPath, setProp, valueAt, applyPose, setKey, toggleTrack, newAnim } from "../../src/core/anim";
import { parseD } from "../../src/core/paths";
import { emptyScene } from "../../src/core/doc";
import type { Scene, ShapeNode } from "../../src/core/types";
import { anchorValues, ANCHORS } from "../../src/ui/modHandles";
import { newMod } from "../../src/core/mods";

const sq = "M 0 0 L 100 0 L 100 100 L 0 100 Z", big = "M -50 -50 L 150 -50 L 150 150 L -50 150 Z";
const shape = (d: string): ShapeNode => ({ id: "P", kind: "shape", name: "P", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: { type: "solid", color: "#888888" }, stroke: null });

describe("8e shape keys", () => {
  it("an outline morphs point by point between keys with the same points, else holds", () => {
    const mid = parseD(lerpPath(sq, big, 0.5))[0].nodes;
    expect(mid[0].x).toBeCloseTo(-25); expect(mid[2].y).toBeCloseTo(125);
    const tri = "M 0 0 L 100 0 L 50 80 Z";
    expect(lerpPath(sq, tri, 0.5)).toBe(sq); expect(lerpPath(sq, tri, 1)).toBe(tri);
    expect(valueAt([{ f: 0, v: sq }, { f: 10, v: big }], 5)).toBe(lerpPath(sq, big, 0.5));
  });
  it("geom.d is a property of path shapes: read, written, keyed and posed", () => {
    const n = shape(sq); expect(getProp(n, "geom.d")).toBe(sq); expect((setProp(n, "geom.d", big) as ShapeNode).geom).toEqual({ type: "path", d: big });
    expect(getProp({ ...n, geom: { type: "rect", w: 10, h: 10 } }, "geom.d")).toBeUndefined();
    let s: Scene = { ...emptyScene(), nodes: { P: n }, root: ["P"], anim: newAnim() };
    s = toggleTrack(s, "P", "geom.d", 0); s = { ...s, nodes: { P: shape(big) } }; s = setKey(s, "P", "geom.d", 20);
    const posed = applyPose(s, 10).nodes.P as ShapeNode; expect(parseD((posed.geom as { d: string }).d)[0].nodes[0].x).toBeCloseTo(-25);
  });
});
describe("8d anchors", () => {
  it("a clicked point becomes the modifier's centre / floor / water line / spot", () => {
    const s = { ...emptyScene(), nodes: { P: shape(sq) }, root: ["P"] };
    const att = newMod("attract", ["P"]); expect(anchorValues(s, att, ANCHORS.attract![0], 512.4, 300.6)).toEqual({ cx: 512, cy: 301 });
    const flo = newMod("collide", ["P"]); expect(anchorValues(s, flo, ANCHORS.collide![0], 900, 1000)).toEqual({ px: 900, floor: 1000 });
    const bu = newMod("buoyancy", ["P"]); expect(anchorValues(s, bu, ANCHORS.buoyancy![0], 1, 640)).toEqual({ surface: 640 });
    const lq = newMod("liquify", ["P"]); expect(anchorValues(s, lq, ANCHORS.liquify![0], 25, 75)).toEqual({ u: 0.25, v: 0.75 });
    expect(ANCHORS.shatter!.map((a) => a.label)).toEqual(["Impact point", "Floor"]);
  });
});

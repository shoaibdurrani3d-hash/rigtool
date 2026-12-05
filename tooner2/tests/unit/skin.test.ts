// Smooth binding (core/skin.ts): a part following two bones bends round the joint in one piece; off = back to the drawn outline.
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { applyRigs, rigOf, setPartSkin, setRig, skinNeighbours, type Rig } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import { parseD } from "../../src/core/paths";
import type { Scene, ShapeNode } from "../../src/core/types";

function make(): { s: Scene; id: string; part: string } {
  let s = emptyScene();
  const arm = makeShape({ type: "rect", w: 200, h: 20 }, 100, 0, "#f80", "Arm") as ShapeNode;
  const ch = { id: "ch", kind: "group", name: "Char", parent: null, children: [arm.id], visible: true, locked: false, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 } } as never as Scene["nodes"][string];
  const rig: Rig = { bones: [
    { id: "a", name: "A", parent: null, role: "upperArm", side: "R", rest: { 0: { x: 0, y: 0, ang: 0, len: 100 } } },
    { id: "b", name: "B", parent: "a", role: "forearm", side: "R", rest: { 0: { x: 100, y: 0, ang: 0, len: 100 } } }],
    parts: [{ node: arm.id, bone: "a", bind: [1, 0, 0, 1, 100, 0] }], view: 0, pose: {}, template: "chain" };
  s = { ...s, root: ["ch"], nodes: { ch: { ...(ch as object), extra: { rig } } as never, [arm.id]: { ...arm, parent: "ch" } } };
  return { s: applyRigs(s), id: "ch", part: arm.id };
}
const pts = (s: Scene, id: string) => { const n = s.nodes[id] as ShapeNode; expect(n.geom.type).toBe("path"); return parseD((n.geom as { d: string }).d).flatMap((q) => q.nodes.map((v) => [v.x + n.t.x, v.y + n.t.y] as [number, number])); };

describe("smooth binding", () => {
  it("neighbour bones: a limb bone takes its parent and child", () => {
    const { s, id } = make(); expect(skinNeighbours(rigOf(s.nodes[id])!, "a")).toEqual(["a", "b"]);
  });
  it("outline mode: bends round the joint: the far end follows the second bone, the near end stays, no gap", () => {
    skinMode.mesh = false;
    const { s, id, part } = make();
    let t = setPartSkin(s, id, part, true, 0.3);
    t = setRig(t, id, (r) => ({ ...r, pose: { b: 90 } }));
    const P = pts(t, part), far = P.reduce((m, p) => (p[1] > m[1] ? p : m));
    expect(far[1]).toBeGreaterThan(80); expect(Math.abs(far[0] - 100)).toBeLessThan(25);      // the tip swung down to about (100, 100)
    const near = P.filter((p) => p[0] < 5); expect(near.length).toBeGreaterThan(0); for (const p of near) expect(Math.abs(p[1])).toBeLessThan(11);
    // in one piece: neighbouring outline points never jump far
    for (let i = 1; i < P.length; i++) expect(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])).toBeLessThan(60);
    // back to rest: the drawn outline again; off: the plain rectangle
    const back = setRig(t, id, (r) => ({ ...r, pose: {} })), B = pts(back, part);
    expect(Math.max(...B.map((p) => p[0]))).toBeCloseTo(200, 0); expect(Math.max(...B.map((p) => Math.abs(p[1])))).toBeCloseTo(10, 0);
    const off = setPartSkin(t, id, part, false); expect((off.nodes[part] as ShapeNode).geom.type).toBe("rect");
    skinMode.mesh = true;
  });
});

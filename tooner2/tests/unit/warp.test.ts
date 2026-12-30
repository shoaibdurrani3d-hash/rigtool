// A1 mesh warp: in mesh mode a skinned part keeps its drawn outline and carries a warp; warpPoint bends exactly like the outline mode.
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { applyRigs, setPartSkin, setRig, type Rig } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import { sameWarp, warpBox, warpPoint } from "../../src/core/warp";
import { parseD } from "../../src/core/paths";
import type { Scene, ShapeNode } from "../../src/core/types";

function make(): { s: Scene; part: string } {
  let s = emptyScene();
  const arm = makeShape({ type: "rect", w: 200, h: 20 }, 100, 0, "#f80", "Arm") as ShapeNode;
  const rig: Rig = { bones: [
    { id: "a", name: "A", parent: null, role: "upperArm", side: "R", rest: { 0: { x: 0, y: 0, ang: 0, len: 100 } } },
    { id: "b", name: "B", parent: "a", role: "forearm", side: "R", rest: { 0: { x: 100, y: 0, ang: 0, len: 100 } } }],
    parts: [{ node: arm.id, bone: "a", bind: [1, 0, 0, 1, 100, 0] }], view: 0, pose: {}, template: "chain" };
  s = { ...s, root: ["ch"], nodes: { ch: { id: "ch", kind: "group", name: "Char", parent: null, children: [arm.id], visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, extra: { rig } } as never, [arm.id]: { ...arm, parent: "ch" } } };
  return { s: applyRigs(setPartSkin(applyRigs(s), "ch", arm.id, true, 0.3)), part: arm.id };
}
describe("mesh warp (A1)", () => {
  it("a sharp bend (over about 65 degrees) is drawn as an outline: the crease inside is one clean line", () => {
    skinMode.mesh = true; const { s, part } = make(); expect((setRig(s, "ch", (r) => ({ ...r, pose: { b: 90 } })).nodes[part] as ShapeNode).geom.type).toBe("path");
  });
  it("mesh mode: the outline stays the drawn rect, the warp bends it like outline mode does", () => {
    skinMode.mesh = true;
    const { s, part } = make(), bent = setRig(s, "ch", (r) => ({ ...r, smooth: { shape: false }, pose: { b: 50 } })), n = bent.nodes[part] as ShapeNode;
    expect(n.geom.type).toBe("rect"); expect(n.warp?.kind).toBe("bend");      // V3: a bone chain bends along a curved centre line (core/bend.ts)
    const [tx, ty] = warpPoint(n.warp!, 100, 0);      // the far end (local +100 = the forearm's tip) swings down to about (164, 77) in the character
    expect(ty + n.t.y).toBeGreaterThan(60); expect(Math.abs(tx + n.t.x - 164)).toBeLessThan(25);
    const [nx, ny] = warpPoint(n.warp!, -100, 0); expect(Math.hypot(nx + 100, ny)).toBeLessThan(2);      // the near end stays
    // the same points as outline mode
    skinMode.mesh = false;
    const o = setRig(setPartSkin(s, "ch", part, true, 0.3), "ch", (r) => ({ ...r, smooth: { shape: false }, pose: { b: 50 } })).nodes[part] as ShapeNode;
    skinMode.mesh = true;
    const P = parseD((o.geom as { d: string }).d)[0].nodes, far = P.reduce((m, p) => (p.y > m.y ? p : m));
    expect(Math.hypot(far.x - tx, far.y - ty)).toBeLessThan(15);
    const box = warpBox(n.warp!, -100, -10, 100, 10); expect(box.y1).toBeGreaterThan(60);
  });
  it("✨ Smoother on (the normal case): the outline itself is bent, no warp; unchanged pose keeps the same node object; at rest it stays the drawing", () => {
    const { s, part } = make(), bent = setRig(s, "ch", (r) => ({ ...r, pose: { b: 50 } })), n = bent.nodes[part] as ShapeNode; expect(n.geom.type).toBe("path"); expect(n.warp).toBeUndefined(); expect(applyRigs(bent).nodes[part]).toBe(n);
    const P = parseD((n.geom as { d: string }).d)[0].nodes; expect(Math.max(...P.map((p) => p.y + n.t.y))).toBeGreaterThan(60);
    const back = setRig(bent, "ch", (r) => ({ ...r, pose: {} })).nodes[part] as ShapeNode, Q = parseD((back.geom as { d: string }).d)[0].nodes; expect(Math.min(...Q.map((p) => p.x))).toBeCloseTo(-100, 0); expect(Math.max(...Q.map((p) => p.x))).toBeCloseTo(100, 0); expect(Math.max(...Q.map((p) => p.y))).toBeCloseTo(10, 0);
  });
  it("a limb with a gradient or a picture bends with its paint (the mesh), the Smoother leaves it alone", () => {
    const { s, part } = make(), G = { type: "linear", x0: -100, y0: 0, x1: 100, y1: 0, stops: [{ at: 0, color: "#000" }, { at: 1, color: "#fff" }] } as ShapeNode["fill"], T = { type: "texture", tex: "t", scale: 200, angle: 0, ox: 0, oy: 0, bg: null, tint: "#fff", tintAmount: 0 } as ShapeNode["fill"];
    const at = (fill: ShapeNode["fill"], b: number) => setRig({ ...s, nodes: { ...s.nodes, [part]: { ...s.nodes[part], fill } as ShapeNode } }, "ch", (r) => ({ ...r, pose: { b } })).nodes[part] as ShapeNode;
    expect(at(G, 40).warp?.kind).toBe("bend"); expect(at(T, 40).warp?.kind).toBe("bend"); expect(at(T, 100).warp?.kind).toBe("bend"); expect(at(G, 100).warp).toBeUndefined();
  });
  it("rest pose = no bend; unchanged pose keeps the same node object", () => {
    const { s: s0, part } = make(), s = setRig(s0, "ch", (r) => ({ ...r, smooth: { shape: false } })), n = s.nodes[part] as ShapeNode, [x, y] = warpPoint(n.warp!, 37, 5);
    expect(x).toBeCloseTo(37, 4); expect(y).toBeCloseTo(5, 4);
    const again = applyRigs(s); expect(again.nodes[part]).toBe(s.nodes[part]); expect(sameWarp(n.warp, (again.nodes[part] as ShapeNode).warp)).toBe(true);
  });
  it("switching bending off removes the warp", () => {
    const { s, part } = make(), off = setPartSkin(s, "ch", part, false);
    expect((off.nodes[part] as ShapeNode).warp).toBeUndefined();
  });
});

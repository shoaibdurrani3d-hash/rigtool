// Stage 3 part 4 round 2: layer order, lock inheritance, layers as pieces (brush / path / symbol tools), texture fills, categories, rivers.
import { describe, expect, it } from "vitest";
import { emptyScene, isLocked, makeShape, addNodes, reorder, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { addGenerator, defaultSpec, instances, isChunk, variantCount } from "../../src/gen/generate";
import { CATEGORIES, catOf, riverPolygon } from "../../src/gen/categories";
import type { GroupNode } from "../../src/core/types";

const three = () => { const a = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#ff0000", "A"), b = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00ff00", "B"), c = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#0000ff", "C"); return { s: addNodes(emptyScene(), [a, b, c]), a, b, c }; };
describe("Layer order", () => {
  it("forward / backward swap with the neighbour, front / back go to the ends", () => {
    const { s, a, b, c } = three();
    expect(reorder(s, [a.id], "forward").root).toEqual([b.id, a.id, c.id]);
    expect(reorder(s, [c.id], "backward").root).toEqual([a.id, c.id, b.id]);
    expect(reorder(s, [a.id], "front").root).toEqual([b.id, c.id, a.id]);
    expect(reorder(s, [c.id], "back").root).toEqual([c.id, a.id, b.id]);
  });
  it("a generated item moves its whole generator", () => {
    let s = emptyScene(); const r1 = addGenerator(s, defaultSpec("rock", "single", undefined, { points: [{ x: 100, y: 100, s: 1, seed: 1 }] })); s = r1.scene;
    const r2 = addGenerator(s, defaultSpec("bush", "single", undefined, { points: [{ x: 100, y: 100, s: 1, seed: 2 }] })); s = r2.scene;
    const part = (s.nodes[r1.id] as GroupNode).children[0];
    expect(reorder(s, [part], "forward").root).toEqual([r2.id, r1.id]);
  });
});
describe("Lock", () => {
  it("a locked group locks everything inside it; locked layers do not move in the order", () => {
    const { s, a, b } = three();
    const g = { id: "g1", kind: "group" as const, name: "G", parent: null, visible: true, locked: true, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [a.id] };
    const s2 = { ...s, nodes: { ...s.nodes, g1: g, [a.id]: { ...s.nodes[a.id], parent: "g1" } }, root: ["g1", b.id, s.root[2]] };
    expect(isLocked(s2, a.id)).toBe(true); expect(isLocked(s2, b.id)).toBe(false);
    expect(reorder(s2, [a.id], "front")).toBe(s2);
  });
});
describe("Layers as pieces", () => {
  it("brush / path / single layers are pieces with variants; area / water path stay whole layers", () => {
    expect(isChunk(defaultSpec("mountains", "brush"))).toBe(true); expect(isChunk(defaultSpec("mountains", "area"))).toBe(false);
    expect(isChunk(defaultSpec("water", "path"))).toBe(false); expect(isChunk(defaultSpec("water", "single"))).toBe(true);
    expect(variantCount(defaultSpec("hills", "brush"))).toBeGreaterThan(1);
    const sp = defaultSpec("mountains", "path", undefined, { path: [[0, 500], [1500, 500]], pathMode: "on", density: 0.03, size: 250 });
    expect(instances(sp).length).toBeGreaterThan(2);
  });
  it("a piece is centred on its point", () => {
    const r = addGenerator(emptyScene(), defaultSpec("hills", "single", undefined, { points: [{ x: 800, y: 600, s: 1, seed: 4 }], size: 150 }));
    const hill = Object.values(r.scene.nodes).find((n) => n.name.endsWith("· hill"))!;
    expect(hill.t.x).toBeLessThan(800); expect(hill.t.x).toBeGreaterThan(800 - 150 * 2.2);
  });
});
describe("Texture fills", () => {
  it("textures are saved with the scene", () => {
    const d = newDoc(); d.scene = { ...d.scene, textures: { tx1: { id: "tx1", name: "dots", kind: "vector", w: 10, h: 10, shapes: [] } } };
    expect(fromJSON(toJSON(d)).doc.scene.textures!.tx1.kind).toBe("vector");
  });
});
describe("Categories + kinds", () => {
  it("every built-in asset is in a category; plain assets map back to their category", () => {
    const all = new Set(CATEGORIES.flatMap((c) => c.kinds.map((k) => k.asset)));
    for (const a of ["pine", "rock", "sky", "mountains", "hills", "water", "fire", "building", "skyline", "lamp", "fence", "tent", "cloud"]) expect(all.has(a as never)).toBe(true);
    expect(catOf("pine")).toBe("trees"); expect(catOf("hills")).toBe("mountains"); expect(catOf("fire")).toBe("fire");
    expect(CATEGORIES.find((c) => c.id === "water")!.kinds.length).toBeGreaterThanOrEqual(4);
    expect(CATEGORIES.find((c) => c.id === "mountains")!.kinds.length).toBeGreaterThanOrEqual(5);
    expect(CATEGORIES.find((c) => c.id === "fire")!.kinds.length).toBeGreaterThanOrEqual(5);
  });
  it("a river widens toward the viewer", () => {
    const P = riverPolygon([[500, 300], [520, 700], [480, 1000]], 200), n = P.length / 2;
    const w = (i: number) => Math.hypot(P[i][0] - P[P.length - 1 - i][0], P[i][1] - P[P.length - 1 - i][1]);
    expect(w(n - 1)).toBeGreaterThan(w(0) * 4);
  });
});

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

describe("3/4 ground plane + templates", () => {
  it("items get smaller toward the horizon, wherever they are placed; area fills too", async () => {
    const { setGround, groundScale } = await import("../../src/gen/generate");
    let s = emptyScene(); s = addGenerator(s, defaultSpec("tent", "single", undefined, { points: [{ x: 500, y: 1000, s: 1, seed: 1 }, { x: 900, y: 500, s: 1, seed: 2 }], variation: 0 })).scene;
    s = setGround(s, { on: true, horizon: 400, far: 0.1, grid: true });
    const g = Object.values(s.nodes).find((n) => n.kind === "group")! as GroupNode, it = instances(g.gen!);
    const near = it.find((q) => q.y === 1000)!, far = it.find((q) => q.y === 500)!;
    expect(far.s / near.s).toBeCloseTo(groundScale(g.gen!.ground!, 500) / groundScale(g.gen!.ground!, 1000), 1);
    expect(far.s).toBeLessThan(near.s * 0.3);
    const off = setGround(s, { on: false, horizon: 400, far: 0.1, grid: true }), g2 = off.nodes[g.id] as GroupNode;
    expect(g2.gen!.ground).toBeUndefined();
    const a = addGenerator(s, defaultSpec("rock", "area", undefined, { area: { x0: 0, y0: 450, x1: 1920, y1: 1080 } })).scene;      // new generators follow the ground
    expect((Object.values(a.nodes).filter((n) => n.kind === "group") as GroupNode[]).every((q) => !!q.gen!.ground)).toBe(true);
  });
  it("every template builds a scene with generators and lights", async () => {
    const { TEMPLATES } = await import("../../src/gen/templates");
    for (const t of TEMPLATES) { const s = t.build(emptyScene()); expect(Object.values(s.nodes).filter((n) => n.kind === "group").length).toBeGreaterThan(3); expect((s.lights ?? []).length).toBeGreaterThan(0); }
    expect(TEMPLATES.find((t) => t.id === "campsite")!.build(emptyScene()).ground?.on).toBe(true);
  });
});

describe("Water glints follow the drawn shape", () => {
  it("flow = path: glints run along a diagonal river; flat: level", async () => {
    const { parseD } = await import("../../src/core/paths");
    const river: [number, number][] = [[200, 200], [1000, 900], [1100, 800], [300, 100]];      // a band going down-right at 41°
    const ang = (flow: string) => { const r = addGenerator(emptyScene(), defaultSpec("water", "path", undefined, { path: river, pathMode: "fill", opts: { flow, glints: 2.5 } })); const g = r.scene.nodes[r.id] as GroupNode;
      return g.children.map((c) => r.scene.nodes[c]).filter((n) => n.name.endsWith("glint")).map((n) => { if (n.kind !== "shape") return 0; if (n.geom.type !== "path") return 0; const P = parseD(n.geom.d)[0].nodes; let far = P[0]; for (const q of P) if (Math.hypot(q.x - P[0].x, q.y - P[0].y) > Math.hypot(far.x - P[0].x, far.y - P[0].y)) far = q; return (Math.atan2(far.y - P[0].y, far.x - P[0].x) * 180) / Math.PI; }); };
    const a = ang("path"); expect(a.length).toBeGreaterThan(3);
    const med = a.map((v) => ((v % 180) + 180) % 180).sort((x, y) => x - y)[Math.floor(a.length / 2)];
    expect(Math.abs(med - 41)).toBeLessThan(12);
    expect(ang("flat").every((v) => v === 0)).toBe(true);
  });
});

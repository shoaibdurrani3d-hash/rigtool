// Phase 4: FX layers between depth layers, masks
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene, makeShape } from "../../src/core/doc";
import { fxOf, insertFx, setFx } from "../../src/core/layerfx";
import { makeMask, maskOf, isMaskSrc, releaseMask } from "../../src/core/masks";
import type { ShapeNode } from "../../src/core/types";

const sc = () => { const a = { ...makeShape({ type: "rect", w: 100, h: 100 }, 0, 0, "#f00", "Far"), depth: 0.4 }, b = { ...makeShape({ type: "rect", w: 100, h: 100 }, 0, 0, "#0f0", "Near"), depth: 1 }; return { a, b, s: addNodes(emptyScene(), [a, b]) }; };
describe("FX layers", () => {
  it("inserted in front of a layer: between it and the next one, depth in the middle", () => {
    const { a, b, s } = sc(), r = insertFx(s, "point", a.id, "front");
    expect(r.scene.root).toEqual([a.id, r.id, b.id]); expect(r.scene.nodes[r.id].depth).toBeCloseTo(0.7);
    const kid = r.scene.nodes[(r.scene.nodes[r.id] as { children: string[] }).children[0]] as ShapeNode;
    expect(kid.blend).toBe("add"); expect(kid.depth).toBeCloseTo(0.7); expect(fxOf(r.scene.nodes[r.id])!.kind).toBe("point");
  });
  it("behind a layer; every kind builds shapes", () => {
    const { a, b, s } = sc();
    for (const k of ["gradient", "point", "area", "portal"] as const) { const r = insertFx(s, k, b.id, "behind"); expect(r.scene.root).toEqual([a.id, r.id, b.id]); expect((r.scene.nodes[r.id] as { children: string[] }).children.length).toBeGreaterThan(0); }
  });
  it("settings rebuild the shapes and keep their ids", () => {
    const { a, s } = sc(), r = insertFx(s, "gradient", a.id), g0 = r.scene.nodes[r.id] as { children: string[] };
    const s2 = setFx(r.scene, r.id, { angle: 0, a1: 0.2 }), g1 = s2.nodes[r.id] as { children: string[] }, kid = s2.nodes[g1.children[0]] as ShapeNode;
    expect(g1.children).toEqual(g0.children); expect(fxOf(s2.nodes[r.id])!.p.angle).toBe(0);
    const f = kid.fill!; expect(f.type === "linear" && f.stops[1].color.endsWith("33")).toBe(true);
  });
});
describe("masks", () => {
  it("Make mask: the topmost selected object masks the others; release shows it again", () => {
    const { a, b, s } = sc(), r = makeMask(s, [a.id, b.id]);
    expect(r.mask).toBe(b.id); expect(isMaskSrc(r.scene.nodes[b.id])).toBe(true); expect(maskOf(r.scene.nodes[a.id])).toEqual({ id: b.id, mode: "alpha", invert: false });
    const s2 = releaseMask(r.scene, [a.id]); expect(maskOf(s2.nodes[a.id])).toBeNull(); expect(isMaskSrc(s2.nodes[b.id])).toBe(false);
  });
});

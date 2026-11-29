// Phase 3: gradient across a selection / on each object, generator gradient tint
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene, makeShape } from "../../src/core/doc";
import { gradientAcross, angleOf, stopAt, mixHex } from "../../src/core/gradients";
import { addGenerator, defaultSpec, regenerate } from "../../src/gen/generate";
import type { ShapeNode } from "../../src/core/types";

describe("gradients", () => {
  const two = () => { const a = makeShape({ type: "rect", w: 200, h: 100 }, 300, 500, "#ff0000", "A"), b = makeShape({ type: "rect", w: 200, h: 100 }, 900, 500, "#0000ff", "B"); return { a, b, s: addNodes(emptyScene(), [a, b]) }; };
  it("across the selection: one line from the left of A to the right of B", () => {
    const { a, b, s } = two(), r = gradientAcross(s, [a.id, b.id], 0, "all", "linear", [{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }]);
    const fa = r.nodes[a.id] as ShapeNode, fb = r.nodes[b.id] as ShapeNode;
    expect(fa.fill!.type).toBe("linear");
    if (fa.fill!.type === "linear" && fb.fill!.type === "linear") { expect(fa.fill.x0 + 300).toBeCloseTo(200); expect(fb.fill.x1 + 900).toBeCloseTo(1000); expect(fa.fill.x1).toBeCloseTo(fb.fill.x1 + 600); }
    expect(angleOf(r, fa)).toBe(0);
  });
  it("each object: its own box; angle 90 = top to bottom", () => {
    const { a, b, s } = two(), r = gradientAcross(s, [a.id, b.id], 90, "each");
    for (const id of [a.id, b.id]) { const f = (r.nodes[id] as ShapeNode).fill!; if (f.type === "linear") { expect(f.y0).toBeCloseTo(-50); expect(f.y1).toBeCloseTo(50); expect(f.x0).toBeCloseTo(0); } }
    expect((r.nodes[a.id] as ShapeNode).fill).toMatchObject({ stops: [{ color: "#ff0000" }, { color: "#e9f0ff" }] });
  });
  it("stopAt / mixHex", () => { expect(stopAt([{ at: 0, color: "#000000" }, { at: 1, color: "#ffffff" }], 0.5)).toBe("#808080"); expect(mixHex("#ff0000", "#0000ff", 1)).toBe("#0000ff"); });
  it("generator gradient tint: items on the left and right get different colours (across all); off = untouched", () => {
    const spec = { ...defaultSpec("pine", "area"), area: { x0: 100, y0: 600, x1: 1800, y1: 900 }, density: 0.6, shadow: undefined };
    let { scene, id } = addGenerator(emptyScene(), spec);
    const colourOf = (sc: typeof scene, side: "l" | "r") => { const items = Object.values(sc.nodes).filter((n): n is ShapeNode => n.kind === "shape" && n.parent === id && n.fill?.type === "solid"); items.sort((p, q) => p.t.x - q.t.x); const n = side === "l" ? items[0] : items[items.length - 1]; return (n.fill as { color: string }).color; };
    const l0 = colourOf(scene, "l");
    scene = regenerate(scene, id, { grad: { on: true, mode: "all", angle: 0, stops: [{ at: 0, color: "#ff0000" }, { at: 1, color: "#0000ff" }], amount: 0.8 } });
    const L = colourOf(scene, "l"), R = colourOf(scene, "r"), r = (c: string) => parseInt(c.slice(1, 3), 16), bl = (c: string) => parseInt(c.slice(5, 7), 16);
    expect(L).not.toBe(l0); expect(r(L)).toBeGreaterThan(r(R)); expect(bl(R)).toBeGreaterThan(bl(L));
  });
});

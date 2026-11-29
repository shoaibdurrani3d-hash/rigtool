// Round 7 phase 6: Recolor - collect colours, apply a map (alpha kept), reduce, harmony, global adjust
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape } from "../../src/core/doc";
import { adjust, applyColorMap, collectColors, harmonize, reduce, randomHues, wheelOf } from "../../src/core/recolor";
import type { Scene } from "../../src/core/types";

const scene = (): Scene => {
  const a = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#FF0000", "A"), b = { ...makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00ff00", "B"), fill: { type: "linear" as const, x0: 0, y0: 0, x1: 1, y1: 0, stops: [{ at: 0, color: "#ff000080" }, { at: 1, color: "#0000ff" }] }, stroke: { color: "#00ff00", width: 2 } };
  const g = { id: "g", kind: "group" as const, name: "G", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [b.id] };
  return { ...emptyScene(), nodes: { [a.id]: a, g, [b.id]: { ...b, parent: "g" } }, root: [a.id, "g"] };
};
describe("recolor", () => {
  it("lists each colour once (groups included), most used first", () => {
    const sw = collectColors(scene(), []); expect(sw.map((q) => q.c)).toEqual(["#ff0000", "#0000ff", "#00ff00"]); expect(sw[0].n).toBe(2);
    expect(collectColors(scene(), ["g"]).map((q) => q.c).sort()).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
  });
  it("applies old -> new everywhere it is used, keeping alpha; only inside the selection", () => {
    const s = scene(), out = applyColorMap(s, ["g"], { "#ff0000": "#123456" }), b = Object.values(out.nodes).find((n) => n.name === "B") as { fill: { stops: { color: string }[] } }, a = Object.values(out.nodes).find((n) => n.name === "A") as { fill: { color: string } };
    expect(b.fill.stops[0].color).toBe("#12345680"); expect(a.fill.color).toBe("#FF0000");
  });
  it("reduce, harmony, random, adjust", () => {
    const r = reduce([{ c: "#ff0000", n: 5 }, { c: "#fe0101", n: 1 }, { c: "#0000ff", n: 3 }], 2); expect(r[0]).toBe(r[1]); expect(r[2]).not.toBe(r[0]);
    const h = harmonize(["#ff0000", "#00ff00"], "#0000ff", "complementary"), hs = h.map((c) => Math.round(wheelOf(c).h)).sort((x, y) => x - y); expect(hs).toEqual([60, 240]);
    expect(randomHues(["#ff0000"], 1)[0]).toBe(randomHues(["#ff0000"], 1)[0]);
    expect(adjust("#808080", { bright: 1 })).toBe("#ffffff"); expect(wheelOf(adjust("#ff0000", { hue: 120 })).h).toBeCloseTo(120, 0);
  });
});

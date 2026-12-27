// GPU vector raster: which shapes it takes (the rest stay on the CPU path) and colour parsing.
import { describe, expect, it } from "vitest";
import { gpuCan, parseColor } from "../../src/render/gpuRaster";
import { gpuSoftCan, twice } from "../../src/render/gpuSoft";
const job = (p: object) => ({ key: "k", geom: { type: "ellipse", rx: 10, ry: 10 }, fill: { type: "solid", color: "#ff0000" }, stroke: null, k: 1, ...p }) as never;
describe("gpu raster", () => {
  it("parses colours", () => {
    expect(parseColor("#f00")).toEqual([1, 0, 0, 1]); expect(parseColor("#00ff0080")![3]).toBeCloseTo(128 / 255);
    expect(parseColor("rgba(0, 0, 255, 0.5)")).toEqual([0, 0, 1, 0.5]); expect(parseColor("white")).toEqual([1, 1, 1, 1]); expect(parseColor("hsl(10,20%,30%)")).toBeNull();
  });
  it("takes solid fills / strokes of any outline; leaves gradients, text, blur, masks, dashes to the CPU", () => {
    expect(gpuCan(job({}))).toBe(true);
    expect(gpuCan(job({ geom: { type: "path", d: "M 0 0 L 10 0 L 5 8 Z", evenodd: true }, stroke: { color: "#000", width: 2 } }))).toBe(true);
    expect(gpuCan(job({ fill: { type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: [] } }))).toBe(false);
    expect(gpuCan(job({ geom: { type: "text", text: "a", size: 10 } }))).toBe(false);
    expect(gpuCan(job({ blur: 2 }))).toBe(false); expect(gpuCan(job({ mask: { items: [], mode: "alpha", invert: false } }))).toBe(false);
    expect(gpuCan(job({ stroke: { color: "#000", width: 2, dash: 4 } }))).toBe(false);
  });
  it("the second GPU path takes gradients, blur and clip masks; text, dashes, textures, brightness masks and too many colours stay on the CPU", () => {
    const st = (n: number) => Array.from({ length: n }, (_, i) => ({ at: i / n, color: "#102030" })), lin = (n: number) => ({ type: "linear", x0: 0, y0: 0, x1: 1, y1: 0, stops: st(n) }), el = { type: "ellipse", rx: 5, ry: 5 }, m = (p: object, q: object = {}) => ({ mask: { items: [{ geom: el, fill: null, rel: [1, 0, 0, 1, 0, 0], ...p }], mode: "alpha", invert: false, ...q } });
    for (const j of [job({}), job({ fill: lin(2) }), job({ fill: { type: "radial", cx: 0, cy: 0, r: 5, stops: st(8) } }), job({ blur: 3 }), job(m({})), job(m({ blur: 4 }, { invert: true })), job(m({ clip: { x: 0, y: 0, r: 4, soft: 0.5 }, grow: 1 }))]) expect(gpuSoftCan(j)).toBe(true);
    for (const j of [job({ fill: lin(9) }), job({ fill: lin(0) }), job({ geom: { type: "text", text: "a", size: 10 } }), job({ stroke: { color: "#000", width: 2, dash: 4 } }), job(m({}, { mode: "luma" })), job(m({ shrink: 1 })), job({ glow: { color: "#fff", size: 3 } })]) expect(gpuSoftCan(j)).toBe(false);
  });
  it("lines thinner than about two pixels and small shapes are drawn twice as big (no dotted lines); wide lines and big shapes are not", () => {
    const s = (w: number) => job({ stroke: { color: "#000", width: w } }); expect(twice(s(1), 1, 300, 300)).toBe(true); expect(twice(s(1), 4, 300, 300)).toBe(false); expect(twice(job({}), 1, 60, 60)).toBe(true); expect(twice(job({}), 1, 400, 400)).toBe(false); expect(twice(s(1), 1, 900, 300)).toBe(false);
  });
});

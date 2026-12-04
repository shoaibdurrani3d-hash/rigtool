// GPU vector raster: which shapes it takes (the rest stay on the CPU path) and colour parsing.
import { describe, expect, it } from "vitest";
import { gpuCan, parseColor } from "../../src/render/gpuRaster";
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
});

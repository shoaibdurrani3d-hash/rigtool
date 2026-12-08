import { describe, expect, it } from "vitest";
import { mapPaintPts, paintPoints } from "../../src/core/paintPts";
import type { Paint } from "../../src/core/types";

// owner 2026-12-08: gradients / freeform fills follow FFD + Liquify (the fill's control points bend with the outline)
describe("paint points", () => {
  const shift = (x: number, y: number): [number, number] => [x + 10, y * 2];
  it("linear: both ends move", () => {
    const p = mapPaintPts({ type: "linear", x0: 0, y0: 1, x1: 5, y1: 3, stops: [] } as unknown as Paint, shift) as Extract<Paint, { type: "linear" }>;
    expect([p.x0, p.y0, p.x1, p.y1]).toEqual([10, 2, 15, 6]);
  });
  it("radial: centre moves, radius from the rim point", () => {
    const p = mapPaintPts({ type: "radial", cx: 0, cy: 0, r: 4, stops: [] } as unknown as Paint, (x, y) => [x * 2, y]) as Extract<Paint, { type: "radial" }>;
    expect([p.cx, p.cy, p.r]).toEqual([0, 0, 8]);
  });
  it("freeform: every colour point moves; solid has none", () => {
    const f = { type: "freeform", points: [{ x: 1, y: 1, color: "#f00" }, { x: 2, y: 3, color: "#0f0" }] } as unknown as Paint;
    expect(paintPoints(mapPaintPts(f, shift))).toEqual([[11, 2], [12, 6]]);
    expect(paintPoints({ type: "solid", color: "#fff" } as Paint)).toEqual([]);
  });
});

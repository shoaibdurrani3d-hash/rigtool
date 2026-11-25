// Editable paths: parse / write, geometry -> anchors, split keeps the curve, homography corners, warp at bend 0 = no change.
import { describe, expect, it } from "vitest";
import { geomToPaths, homography, mapPaths, parseD, splitSeg, toD, warpFn } from "../../src/core/paths";
import { cubicAt } from "../../src/core/geom";

describe("Editable paths", () => {
  it("path data round-trips (closing point merged into the first)", () => {
    const d = "M 0 0 L 10 0 C 15 0 20 5 20 10 L 0 10 Z", sp = parseD(d);
    expect(sp[0].closed).toBe(true); expect(sp[0].nodes.length).toBe(4);
    expect(parseD(toD(sp))[0].nodes.map((q) => [q.x, q.y])).toEqual(sp[0].nodes.map((q) => [q.x, q.y]));
  });
  it("rect / ellipse / star become anchors", () => {
    expect(geomToPaths({ type: "rect", w: 20, h: 10 })[0].nodes.length).toBe(4);
    expect(geomToPaths({ type: "ellipse", rx: 5, ry: 5 })[0].nodes.length).toBe(4);
    expect(geomToPaths({ type: "polygon", sides: 5, radius: 10, star: 0.5 })[0].nodes.length).toBe(10);
  });
  it("splitting a curve keeps its shape", () => {
    const s = parseD("M 0 0 C 0 10 20 10 20 0")[0], a = s.nodes[0], b = s.nodes[1], mid = cubicAt([a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y], 0.5);
    const t = splitSeg(s, 0, 0.5);
    expect(t.nodes.length).toBe(3); expect(t.nodes[1].x).toBeCloseTo(mid[0]); expect(t.nodes[1].y).toBeCloseTo(mid[1]);
  });
  it("subdividing for curved maps makes equal parts", () => {
    const sp = mapPaths(parseD("M 0 0 L 60 0"), (x, y) => [x, y], 6)[0];
    expect(sp.nodes.map((q) => Math.round(q.x))).toEqual([0, 10, 20, 30, 40, 50, 60]);
  });
  it("homography maps the unit square to the quad; warp at bend 0 changes nothing", () => {
    const H = homography([[0, 0], [100, 10], [90, 80], [5, 100]]);
    expect(H(1, 0)[0]).toBeCloseTo(100); expect(H(1, 1)[1]).toBeCloseTo(80); expect(H(0, 1)[0]).toBeCloseTo(5);
    const f = warpFn("arc", 0, { x0: 0, y0: 0, x1: 100, y1: 50 });
    expect(f(30, 20)[0]).toBeCloseTo(30); expect(f(30, 20)[1]).toBeCloseTo(20);
  });
});

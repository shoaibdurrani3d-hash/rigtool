import { describe, expect, it } from "vitest";
import { ellipsePath, flatten, insertNode, linePath, nearest, pointAt, rectPath, smoothThrough, starPath } from "../src/vector/geom";
import { dashIntervals, strokePolygons, widthAt, PROFILES, type OutlineOpts } from "../src/vector/stroke";
import { area, booleanOp } from "../src/vector/boolean";

const opts = (p: Partial<OutlineOpts> = {}): OutlineOpts => ({ scale: 1, brush: { type: "basic", angle: 0, roundness: 1 }, widths: [], width: 10, cap: "butt", join: "miter", miter: 4, ...p });
function polyArea(poly: [number, number][]) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); }

describe("geometry", () => {
  it("flattens lines and curves with correct lengths", () => {
    expect(flatten(linePath(0, 0, 100, 0)).length).toBeCloseTo(100, 6);
    expect(flatten(rectPath(0, 0, 100, 50)).length).toBeCloseTo(300, 6);
    expect(flatten(ellipsePath(0, 0, 50, 50), 0.05).length).toBeCloseTo(2 * Math.PI * 50, 0);
  });
  it("arc-length point, nearest and node insertion", () => {
    const f = flatten(linePath(0, 0, 200, 0));
    expect(pointAt(f, 0.25).x).toBeCloseTo(50, 6);
    const n = nearest(f, 120, 30);
    expect(n.u).toBeCloseTo(0.6, 6); expect(n.dist).toBeCloseTo(30, 6);
    const c = ellipsePath(0, 0, 50, 50), c2 = insertNode(c, 0, 0.5);
    expect(c2.nodes.length).toBe(5);
    expect(flatten(c2, 0.05).length).toBeCloseTo(flatten(c, 0.05).length, 1);
  });
  it("marks corners on rectangles but not on circles", () => {
    expect(flatten(rectPath(0, 0, 10, 10)).pts.filter((p) => p.corner).length).toBeGreaterThanOrEqual(4);
    expect(flatten(ellipsePath(0, 0, 10, 10)).pts.filter((p) => p.corner).length).toBe(0);
    expect(smoothThrough([[0, 0], [10, 10], [20, 0]], false).nodes[1].smooth).toBe(true);
  });
});

describe("stroke geometry", () => {
  it("uniform stroke of a line = width x length (+ round caps)", () => {
    const f = flatten(linePath(0, 0, 100, 0));
    const butt = strokePolygons(f, opts(), [[0, 100]]);
    expect(polyArea(butt[0])).toBeCloseTo(1000, 3);
    const round = strokePolygons(f, opts({ cap: "round" }), [[0, 100]]);
    expect(polyArea(round[0])).toBeGreaterThan(1000 + 0.9 * Math.PI * 25);
    const sq = strokePolygons(f, opts({ cap: "square" }), [[0, 100]]);
    expect(polyArea(sq[0])).toBeCloseTo(1100, 3);
  });
  it("width points taper the stroke", () => {
    const f = flatten(linePath(0, 0, 100, 0));
    const taper = strokePolygons(f, opts({ widths: PROFILES.find((p) => p.name === "Taper End")!.pts }), [[0, 100]]);
    expect(polyArea(taper[0])).toBeLessThan(700); expect(polyArea(taper[0])).toBeGreaterThan(300);
    expect(widthAt([{ u: 0, l: 0, r: 0 }, { u: 1, l: 2, r: 2 }], 0.5)[0]).toBeCloseTo(1, 6);
    const wedge = widthAt(PROFILES.find((p) => p.name === "Wedge")!.pts, 0);
    expect(wedge).toEqual([0, 1]);
  });
  it("calligraphic brush is thin along the nib angle", () => {
    const f = flatten(linePath(0, 0, 100, 0));
    const along = strokePolygons(f, opts({ brush: { type: "calligraphic", angle: 0, roundness: 0.2 } }), [[0, 100]]);
    const across = strokePolygons(f, opts({ brush: { type: "calligraphic", angle: 90, roundness: 0.2 } }), [[0, 100]]);
    expect(polyArea(along[0])).toBeCloseTo(200, 3);
    expect(polyArea(across[0])).toBeCloseTo(1000, 3);
  });
  it("dashes, and dashes aligned to corners", () => {
    const f = flatten(linePath(0, 0, 100, 0));
    const iv = dashIntervals(f, [10, 10], 0, false);
    expect(iv.length).toBe(5); expect(iv[1]).toEqual([20, 30]);
    const r = flatten(rectPath(0, 0, 100, 100));
    const al = dashIntervals(r, [12, 8], 0, true);
    // every side starts and ends with a dash
    for (const c of [0, 100, 200, 300]) expect(al.some(([a]) => Math.abs(a - c) < 1e-6)).toBe(true);
    for (const c of [100, 200, 300, 400]) expect(al.some(([, b]) => Math.abs(b - c) < 1e-6)).toBe(true);
  });
  it("corner joins add area on the outside of turns", () => {
    const f = flatten({ closed: false, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 100, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 100, y: 100, ix: 0, iy: 0, ox: 0, oy: 0 }] });
    const miter = strokePolygons(f, opts({ join: "miter" }), [[0, 200]]).reduce((s, p) => s + polyArea(p), 0);
    const bevel = strokePolygons(f, opts({ join: "bevel" }), [[0, 200]]).reduce((s, p) => s + polyArea(p), 0);
    const round = strokePolygons(f, opts({ join: "round" }), [[0, 200]]).reduce((s, p) => s + polyArea(p), 0);
    expect(miter).toBeGreaterThan(round); expect(round).toBeGreaterThan(bevel);
    expect(miter - bevel).toBeCloseTo(12.5, 1);   // 5x5 corner square minus bevel triangle
  });
});

describe("boolean ops", () => {
  const a = [rectPath(0, 0, 100, 100)], b = [rectPath(50, 50, 100, 100)];
  it("unite / subtract / intersect / exclude areas", () => {
    expect(Math.abs(area(booleanOp("unite", a, [b])))).toBeCloseTo(17500, 0);
    expect(Math.abs(area(booleanOp("subtract", a, [b])))).toBeCloseTo(7500, 0);
    expect(Math.abs(area(booleanOp("intersect", a, [b])))).toBeCloseTo(2500, 0);
    expect(Math.abs(area(booleanOp("exclude", a, [b])))).toBeCloseTo(15000, 0);
  });
  it("circles stay smooth after boolean", () => {
    const r = booleanOp("unite", [ellipsePath(0, 0, 50, 50)], [[ellipsePath(60, 0, 50, 50)]]);
    expect(r.length).toBe(1);
    expect(r[0].nodes.some((n) => n.smooth)).toBe(true);
    const s = booleanOp("subtract", [starPath(0, 0, 80, 5)], [[ellipsePath(0, 0, 20, 20)]]);
    expect(s.length).toBe(2); // outer star + hole
  });
});

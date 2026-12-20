// 360 Head Creator Deform on a PICTURE layer: the lattice rides the picture's mesh warp (kind "h360") instead of rewriting a path
import { describe, expect, it } from "vitest";
import "../../src/core/rig";      // load order: rig first (as the other head tests)
import { bendD, type BendD } from "../../src/core/head360";
import { warpPoint, sameWarp, type Warp } from "../../src/core/warp";

describe("h360 picture warp", () => {
  const lat: BendD = { t: "lat", x0: 0, y0: 0, bw: 100, bh: 100, g: 2, D: [0, 0, 0, 0, 0, 0, 0.2, 0] };      // 2x2: the bottom-right handle moved right by 20%
  it("a lattice bend moves the moved corner, keeps the others", () => {
    expect(bendD(lat, 0, 0)).toEqual([0, 0]);
    const [x, y] = bendD(lat, 100, 100); expect(x).toBeCloseTo(120, 5); expect(y).toBeCloseTo(100, 5);
  });
  it("warpPoint applies the bends through the head-space matrix", () => {
    const w: Warp = { kind: "h360", M: [1, 0, 0, 1, 50, 50], Mi: [1, 0, 0, 1, -50, -50], bs: [lat] };
    const [x, y] = warpPoint(w, 50, 50); expect(x).toBeCloseTo(70, 5); expect(y).toBeCloseTo(50, 5);
    expect(warpPoint(w, -50, -50)).toEqual([-50, -50]);
  });
  it("same data = same warp (caches kept)", () => {
    const a: Warp = { kind: "h360", M: [1, 0, 0, 1, 0, 0], Mi: [1, 0, 0, 1, 0, 0], bs: [lat] };
    expect(sameWarp(a, JSON.parse(JSON.stringify(a)))).toBe(true);
    expect(sameWarp(a, { ...a, bs: [] })).toBe(false);
  });
});

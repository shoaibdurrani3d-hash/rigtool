// V3 bend model (core/bend.ts, TOONER2_FEATURE_PLAN.md section 9 "V3 plan"): rest = no change, rigid outside the zone, the width kept
// through the bend, no jump at the zone ends, the end meets the next bone, keep thickness, zone limits, chains, old skins, mesh rows.
import { describe, expect, it } from "vitest";
import { BEND_PRESETS, bendOpts, bendPoint, bendPreset, chainOf, roundOf, zoneLengths, type BendChain } from "../../src/core/bend";
import { gridLines, type BendWarp } from "../../src/core/warp";

// upper bone (0,0) -> (100,0), lower (100,0) -> (200,0); the lower one turned by `deg` round the joint
function chain(deg: number, za = 0.3, zb = 0.3, keep = 1, smooth = 0.8): BendChain {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), D2 = [c, s, -s, c, 100 - 100 * c, -100 * s];      // rotate round (100, 0)
  return { c: [1, 0, 0, 1, 0, 0, 0, 0, 100, 0, ...D2, 100, 0, 200, 0], z: zoneLengths([100, 100], [{ a: za, b: zb }]), r: roundOf(smooth), keep };
}
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
describe("V3 bend model", () => {
  it("rest pose: nothing moves (inside and outside the zone)", () => {
    const ch = chain(0);
    for (const p of [[20, 10], [85, -9], [100, 12], [115, 6], [190, -10], [-5, 3], [230, 4]]) expect(dist(bendPoint(ch, p[0], p[1]), p)).toBeLessThan(1e-6);
  });
  it("outside the zone the part is exactly rigid with its bone; the far end meets the next bone", () => {
    const ch = chain(90);
    expect(dist(bendPoint(ch, 20, 10), [20, 10])).toBeLessThan(1e-9);      // upper arm, before the zone: untouched
    expect(dist(bendPoint(ch, 180, 10), [90, 80])).toBeLessThan(1e-6);      // forearm past the zone: turned with its bone
    expect(dist(bendPoint(ch, 200, 0), [100, 100])).toBeLessThan(1e-6);      // its end = the posed forearm tip (where the hand sits)
  });
  it("inside the zone the width is kept (no pinch) and there is no jump at the zone ends", () => {
    for (const deg of [45, 90, 135]) {
      const ch = chain(deg);
      for (const at of [80, 100, 120]) { const w = dist(bendPoint(ch, at, 10), bendPoint(ch, at, -10)); expect(Math.abs(w - 20) / 20).toBeLessThan(0.03); }
      for (const x of [70, 130]) expect(dist(bendPoint(ch, x - 0.01, 8), bendPoint(ch, x + 0.01, 8))).toBeLessThan(0.1);
    }
  });
  it("keep thickness below 100 %: the inside of a sharp bend squashes instead of folding over", () => {
    const k1 = bendPoint(chain(150, 0.08, 0.08, 1), 100, 14), k0 = bendPoint(chain(150, 0.08, 0.08, 0), 100, 14), out1 = bendPoint(chain(150, 0.08, 0.08, 1), 100, -14), out0 = bendPoint(chain(150, 0.08, 0.08, 0), 100, -14);
    expect(dist(k1, k0)).toBeGreaterThan(0.5);      // the inner side moved
    expect(dist(out1, out0)).toBeLessThan(1e-6);      // the outer side did not
  });
  it("zones never take more than 95 % of a bone; presets; old skins convert", () => {
    const z = zoneLengths([100, 100, 100], [{ a: 0.9, b: 0.9 }, { a: 0.9, b: 0.9 }]);
    expect(z[1] + z[2]).toBeLessThanOrEqual(95 + 1e-9); expect(z[0]).toBeCloseTo(90); expect(z[3]).toBeCloseTo(90);
    expect(bendPreset("rubber", ["a", "b"])).toEqual({ shape: "rubber", zones: { a: { a: 0.9, b: 0.9 }, b: { a: 0.9, b: 0.9 } }, smooth: 1, keep: 1 });
    const old = bendOpts({ bones: ["a", "b"], soft: 0.5 });
    expect(old.shape).toBe("custom"); expect(old.zones.b.a).toBeCloseTo(0.3); expect(old.zones.b.b).toBeCloseTo(0.3); expect(old.smooth).toBeCloseTo(0.65); expect(old.keep).toBe(1); expect(old.mesh).toEqual({ bend: 8, rest: 2, across: 4 });
    expect(bendOpts({ bones: ["a", "b"], soft: 0.5, shape: "elbow" }).zones.b.a).toBe(BEND_PRESETS.elbow.zone);
  });
  it("chains: ordered by parent, branches / gaps are not a chain", () => {
    const B = [{ id: "ua", parent: "ch" }, { id: "fa", parent: "ua" }, { id: "ha", parent: "fa" }, { id: "ch", parent: null }, { id: "ub", parent: "ch" }];
    expect(chainOf(B, ["fa", "ua"])).toEqual(["ua", "fa"]); expect(chainOf(B, ["ha", "ua", "fa"])).toEqual(["ua", "fa", "ha"]);
    expect(chainOf(B, ["ch", "ua", "ub"])).toBeNull(); expect(chainOf(B, ["ua", "ha"])).toBeNull(); expect(chainOf(B, ["ua"])).toBeNull();
  });
  it("mesh rows: few outside the zone, dense inside, the cells in the zone marked; never over 24", () => {
    const w: BendWarp = { kind: "bend", L: [1, 0, 0, 1, 0, 0], Li: [1, 0, 0, 1, 0, 0], ...chain(0), g: { ax: 0, zs: [70, 130], bend: 8, rest: 2, across: 4 } };
    const g = gridLines(w, 0, 200, -10, 10, 10, 10);
    expect(g.xs.length - 1).toBe(2 + 8 + 2); expect(g.ys.length - 1).toBe(4);
    expect(g.zx.filter(Boolean).length).toBe(8); expect(g.xs.filter((x) => x > 70 && x < 130).length).toBe(7);
    const many = gridLines({ ...w, g: { ...w.g!, bend: 16, rest: 8 } }, 0, 200, -10, 10, 10, 10); expect(many.xs.length - 1).toBeLessThanOrEqual(24);
  });
});

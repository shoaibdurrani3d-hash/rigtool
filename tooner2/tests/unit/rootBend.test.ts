// Owner 2026-12-20 (pigeon, CTA Free-Bone Tools): a root bone BENDS the art along its length - base stays, the turn grows to its tip;
// Density is 1..10 (old files 1..3 read as 3 / 6 / 9).
import { describe, expect, it } from "vitest";
import type { Modifier } from "../../src/core/mods";
import { fbDef, fbSkin, poseFb, skinPoint, normDens, wfOf, wfPatch } from "../../src/core/freeBones";

const bones = JSON.stringify([{ id: "a", n: "Body", par: null, h: [0, 0], t: [100, 0] }, { id: "b", n: "Head", par: "a", h: [100, 0], t: [140, 0] }]);
const P = (p: Modifier["p"] = {}): Modifier["p"] => ({ bones, pins: "", soft: 0.5, ...p });
const sk = (p: Modifier["p"], r: number) => { const d = fbDef(P(p)); return fbSkin(d, poseFb(d, { r_a: r }), 160)!; };

describe("root bone bends (CTA Single Bone Control)", () => {
  it("base stays, tip and child follow the full turn, the middle curves", () => {
    const s = sk({}, 60);
    const base = skinPoint(s, 0, 0); expect(Math.hypot(base[0], base[1])).toBeLessThan(1.5);             // feet stay
    const tip = skinPoint(s, 100, 0); expect(tip[0]).toBeCloseTo(50, 0); expect(tip[1]).toBeCloseTo(86.6, 0);   // the tip has the whole turn
    const head = skinPoint(s, 130, 0); expect(head[0]).toBeCloseTo(65, 0); expect(head[1]).toBeCloseTo(112.6, 0); // the child bone rides as before
    const mid = skinPoint(s, 50, 0), ang = Math.atan2(mid[1], mid[0]) * 180 / Math.PI;
    expect(ang).toBeGreaterThan(8); expect(ang).toBeLessThan(45);                                         // curved: turned less than the tip
  });
  it("off = the old rigid swing round the base", () => {
    const s = sk({ rb: false }, 60), mid = skinPoint(s, 50, 0);
    expect(mid[0]).toBeCloseTo(25, 0); expect(mid[1]).toBeCloseTo(43.3, 0);
  });
  it("a child bone is not bent this way (only bones without a parent)", () => {
    const d = fbDef(P()), s = fbSkin(d, poseFb(d, { r_b: 90 }), 160)!, q = skinPoint(s, 120, 0);
    expect(q[0]).toBeCloseTo(100, 0); expect(q[1]).toBeCloseTo(20, 0);
  });
});

describe("Density 1..10", () => {
  it("old 1..3 files read as 3 / 6 / 9; new files keep their value", () => {
    expect([1, 2, 3].map((d) => normDens({}, d))).toEqual([3, 6, 9]);
    expect(normDens({ dv: 2 }, 2)).toBe(2); expect(normDens({ dv: 2 }, 10)).toBe(10); expect(normDens({}, 7)).toBe(7);
    expect(wfOf({ density: 3 }).d).toBe(9); expect(wfOf({ dv: 2, density: 8 }).d).toBe(8);
  });
  it("a patch converts the stored values once and marks the file", () => {
    const old = { wf: JSON.stringify({ "*": { d: 2 } }) }, p = wfPatch(old, null, { e: 4 }, true);
    expect(p.dv).toBe(2); expect(wfOf({ ...old, ...p }).d).toBe(6); expect(wfOf({ ...old, ...p }).e).toBe(4);
  });
});

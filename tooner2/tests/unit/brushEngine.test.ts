import { describe, expect, it } from "vitest";
import { brushPad, dabsOf, fullRecipe, DYN0, SCAT0, XFER0, type BrushData } from "../../src/core/brushEngine";
import type { Geom, Stroke } from "../../src/core/types";

// BR1: the dab engine (Brush Tip Shape spacing, Shape Dynamics, Scattering, Transfer, taper) - deterministic per stroke
const line: Geom = { type: "bezier", closed: false, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 100, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }] };
const st = (r: Parameters<typeof fullRecipe>[0], extra: Partial<BrushData> = {}, width = 10): Stroke => ({ color: "#000", width, brush: { r: fullRecipe(r), seed: 42, ...extra } });
describe("brush engine", () => {
  it("spacing: one dab every spacing x size along the path", () => {
    const d = dabsOf(line, st({ spacing: 0.25, dyn: { ...DYN0, on: false } }));
    expect(d.length).toBe(41); expect(d[1].x - d[0].x).toBeCloseTo(2.5, 5); expect(d.every((q) => q.s === 10)).toBe(true);
  });
  it("Shape Dynamics: pen pressure sets the size (down to the minimum diameter)", () => {
    const d = dabsOf(line, st({ spacing: 0.1, dyn: { ...DYN0, on: true, sizeC: "pressure", minD: 0.2 } }, { pr: [0, 1] }));
    expect(d[0].s).toBeCloseTo(2, 5); expect(d[d.length - 1].s).toBeGreaterThan(9.5);
  });
  it("angle Direction follows the path; jitter is the same for the same seed", () => {
    const v: Geom = { type: "bezier", closed: false, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 0, y: 50, ix: 0, iy: 0, ox: 0, oy: 0 }] };
    expect(dabsOf(v, st({ dyn: { ...DYN0, on: true, sizeC: "off", angC: "direction" } }))[3].a).toBeCloseTo(Math.PI / 2, 5);
    const a = dabsOf(line, st({ dyn: { ...DYN0, on: true, sizeJ: 0.5, angJ: 1 } })), b = dabsOf(line, st({ dyn: { ...DYN0, on: true, sizeJ: 0.5, angJ: 1 } }));
    expect(a).toEqual(b); expect(new Set(a.map((q) => q.s.toFixed(3))).size).toBeGreaterThan(5);
  });
  it("Scattering: count dabs per step, spread across the path within scatter x size", () => {
    const d = dabsOf(line, st({ spacing: 0.5, dyn: { ...DYN0, on: false }, scat: { ...SCAT0, on: true, scatter: 2, count: 3 } }));
    expect(d.length).toBe(21 * 3); expect(Math.max(...d.map((q) => Math.abs(q.y)))).toBeLessThanOrEqual(10.0001); expect(Math.max(...d.map((q) => Math.abs(q.y)))).toBeGreaterThan(3);
    expect(brushPad(st({ scat: { ...SCAT0, on: true, scatter: 2 } }))).toBeGreaterThan(17);
  });
  it("Transfer: flow and pressure-controlled opacity per dab; taper thins the ends", () => {
    const d = dabsOf(line, st({ flow: 0.5, dyn: { ...DYN0, on: false }, xfer: { ...XFER0, on: true, opC: "pressure", minOp: 0 } }, { pr: [0.2, 0.2] }));
    expect(d[5].o).toBeCloseTo(0.1, 3);
    const t = dabsOf(line, st({ taper: 0.4, dyn: { ...DYN0, on: false } }));
    expect(t[0].s).toBeLessThan(1); expect(t[Math.floor(t.length / 2)].s).toBe(10);
  });
});

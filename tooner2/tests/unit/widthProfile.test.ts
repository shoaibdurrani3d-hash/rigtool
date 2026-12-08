// K2b: line weight along a line - an open stroke becomes a ribbon (filled, its widths kept), a width set at one place blends along the
// line, profiles (even / taper / start / end).
import { describe, expect, it } from "vitest";
import { makeShape } from "../../src/core/doc";
import { geomBox } from "../../src/core/geom";
import { applyProfile, canWidth, nearestSample, ribbonOf, setWidthAt, toRibbon } from "../../src/core/widthProfile";

const line = () => { const n = makeShape({ type: "bezier", closed: false, nodes: [{ x: -100, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 100, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }] }, 0, 0, "#000", "line"); n.fill = null; n.stroke = { color: "#223344", width: 6 }; return n; };
describe("K2b width profile", () => {
  it("an open stroke -> a filled ribbon of its width; closed / filled shapes are not lines", () => {
    const n = line(); expect(canWidth(n)).toBe(true);
    const r = toRibbon(n)!, rb = ribbonOf(r)!; expect(r.stroke).toBeNull(); expect(r.fill).toEqual({ type: "solid", color: "#223344" });
    expect(rb.w.every((w) => w === 6)).toBe(true); const b = geomBox(r.geom); expect(b.y1 - b.y0).toBeGreaterThan(5); expect(b.y1 - b.y0).toBeLessThan(7.5);
    const sq = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#000"); expect(canWidth(sq)).toBe(false);
  });
  it("a width at one place blends along the line (the far end keeps its width)", () => {
    const rb = ribbonOf(toRibbon(line())!)!, i = nearestSample(rb, 0, 0).i, w = setWidthAt(rb, i, 40, 60);
    expect(w.w[i]).toBeCloseTo(40); expect(w.w[0]).toBeCloseTo(6); expect(w.w[w.w.length - 1]).toBeCloseTo(6);
    const k = w.w.findIndex((_, q) => Math.abs(rb.c[q][0] - 30) < 6); expect(w.w[k]).toBeGreaterThan(6); expect(w.w[k]).toBeLessThan(40);
  });
  it("profiles: taper = thin ends, start / end = thin at that end", () => {
    const rb = ribbonOf(toRibbon(line())!)!, n = rb.w.length, t = applyProfile(rb, "taper", 20), s = applyProfile(rb, "start", 20), e = applyProfile(rb, "end", 20), ev = applyProfile(rb, "even", 20);
    expect(t.w[0]).toBeLessThan(1); expect(t.w[Math.floor(n / 2)]).toBeGreaterThan(19); expect(s.w[0]).toBeLessThan(1); expect(s.w[n - 1]).toBeCloseTo(20); expect(e.w[n - 1]).toBeLessThan(1); expect(ev.w.every((w) => w === 20)).toBe(true);
  });
});

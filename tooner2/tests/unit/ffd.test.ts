// V6 FFD core: the cage maths, keys + curves, layers adding up, intensity, presets, clips
import { describe, expect, it } from "vitest";
import { bezierField, cageRest, clipKeysAt, clipOf, curveAt, FFD_CURVES, FFD_GROUPS, FFD_PRESETS, fieldOf, ffdPoint, keysAt, layerOf, layerPts, layerSpan, perspField, presetAt, resample } from "../../src/core/ffd";

const zero = (n: number) => new Array(n * n * 2).fill(0);
const B = { x0: 100, y0: 50, x1: 300, y1: 450 };

describe("V6 FFD core", () => {
  it("a cage at rest changes nothing; a moved point bends the art smoothly and the corners follow exactly", () => {
    expect(fieldOf([{ L: layerOf({ nx: 5, ny: 5 }), pts: zero(5) }])).toBeNull();
    const pts = zero(3); pts[(1 * 3 + 2) * 2] = 0.2;      // the middle-right point 20 % of the width to the right
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(Math.hypot(...bezierField(pts, 3, 3, u, v))).toBeLessThan(1e-12);      // corners stay
    const c = zero(3); c[(2 * 3 + 2) * 2] = 0.1; c[(2 * 3 + 2) * 2 + 1] = -0.05;      // move the bottom-right corner
    const d = bezierField(c, 3, 3, 1, 1); expect(d[0]).toBeCloseTo(0.1, 12); expect(d[1]).toBeCloseTo(-0.05, 12);
    let prev = -1; for (let v = 0; v <= 0.5; v += 0.05) { const x = bezierField(pts, 3, 3, 1, v)[0]; expect(x).toBeGreaterThanOrEqual(prev - 1e-12); prev = x; }      // the right edge bulges smoothly to the middle
    const F = fieldOf([{ L: layerOf({ nx: 3, ny: 3 }), pts }])!, p = ffdPoint(F, B, 300, 250); expect(p[0]).toBeGreaterThan(300 + 0.2 * 200 * 0.4);
  });

  it("2x2 perspective is a projective map: corners exact, straight lines stay straight, the far side shrinks", () => {
    const q = zero(2); q[0] = 0.25; q[2] = -0.25;      // the top corners pulled together (a sign leaning back)
    expect(perspField(q, 2, 2, 0, 0)[0]).toBeCloseTo(0.25, 12); expect(perspField(q, 2, 2, 1, 0)[0]).toBeCloseTo(-0.25, 12); expect(Math.hypot(...perspField(q, 2, 2, 0, 1))).toBeLessThan(1e-12);
    const P = (u: number, v: number) => { const d = perspField(q, 2, 2, u, v); return [u + d[0], v + d[1]]; };
    const a = P(0.3, 0), b = P(0.3, 1), m = P(0.3, 0.5), cross = (b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0]);
    expect(Math.abs(cross)).toBeLessThan(1e-9);      // the line u = 0.3 stays straight
    expect(P(0.5, 0.5)[1]).toBeLessThan(0.5);      // the middle row moves toward the far (narrow) top: rows bunch up there
    const bil = (u: number, v: number) => { const d = bezierField(q, 2, 2, u, v); return [u + d[0], v + d[1]]; };
    expect(Math.abs(P(0.5, 0.5)[1] - bil(0.5, 0.5)[1])).toBeGreaterThan(0.01);      // not the same as the smooth (bilinear) 2x2
  });

  it("keys interpolate with every curve; before the first / after the last key they hold", () => {
    const k0 = zero(2), k1 = zero(2); k1[0] = 1;
    for (const [c] of FFD_CURVES) {
      const ks = [{ f: 10, pts: k0, c }, { f: 20, pts: k1 }];
      expect(keysAt(ks, 2, 2, 5)[0]).toBe(0); expect(keysAt(ks, 2, 2, 25)[0]).toBe(1); expect(keysAt(ks, 2, 2, 20)[0]).toBeCloseTo(1, 9);
      const mid = keysAt(ks, 2, 2, 15)[0]; expect(mid).toBeCloseTo(curveAt(c, 0.5), 12);
    }
    expect(curveAt("linear", 0.25)).toBeCloseTo(0.25); expect(curveAt("hold", 0.99)).toBe(0); expect(curveAt("in", 0.5)).toBeLessThan(0.5); expect(curveAt("out", 0.5)).toBeGreaterThan(0.5);
    expect(resample(k1, 5 * 5 * 2, 5, 5).length).toBe(50);      // a key of another cage size is resampled
  });

  it("layers add; intensity 0 = off, 200 % = twice", () => {
    const L1 = layerOf({ nx: 2, ny: 2, keys: JSON.stringify([{ f: 0, pts: [0.1, 0, 0, 0, 0, 0, 0, 0] }]) }), L2 = layerOf({ preset: "stretch", start: 0, len: 12 });
    const a = fieldOf([{ L: L1, pts: layerPts(L1, 6) }])!(0, 0), b = fieldOf([{ L: L2, pts: layerPts(L2, 6) }])!(0, 0), ab = fieldOf([{ L: L1, pts: layerPts(L1, 6) }, { L: L2, pts: layerPts(L2, 6) }])!(0, 0);
    expect(ab[0]).toBeCloseTo(a[0] + b[0], 12); expect(ab[1]).toBeCloseTo(a[1] + b[1], 12);
    expect(fieldOf([{ L: L2, pts: layerPts(L2, 6, 0) }])).toBeNull();
    const twice = fieldOf([{ L: L2, pts: layerPts(L2, 6, 2) }])!(0, 0); expect(twice[1]).toBeCloseTo(2 * b[1], 12);
  });

  it("40 presets in 6 groups; once presets start and end at rest, loops are seamless; a bar has its span", () => {
    expect(FFD_PRESETS.length).toBe(40); expect(new Set(FFD_PRESETS.map((p) => p.id)).size).toBe(40);
    expect(FFD_GROUPS.map((g) => FFD_PRESETS.filter((p) => p.group === g).length)).toEqual([7, 8, 4, 5, 10, 6]);
    for (const P of FFD_PRESETS) {
      const at = (lf: number) => presetAt(P.id, lf, P.len, 2, "right", "bottom"), peak = Math.max(...Array.from({ length: P.len + 1 }, (_, i) => Math.max(...at(i).map(Math.abs))));
      expect(peak, P.id + " moves").toBeGreaterThan(0.01); expect(peak, P.id + " stays sane").toBeLessThan(0.6);
      if (P.loop) { const a = at(0), b = at(P.len - 1e-9); expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]))), P.id + " seamless").toBeLessThan(0.02); }
      else { expect(Math.max(...at(0).map(Math.abs)), P.id + " starts at rest").toBeLessThan(0.02); expect(Math.max(...at(P.len).map(Math.abs)), P.id + " ends at rest").toBeLessThan(0.03); }
      expect(Math.max(...presetAt(P.id, -1, P.len, 2, "right", "bottom").map(Math.abs))).toBe(0);      // before the bar: at rest
    }
    const L = layerOf({ preset: "breathe", start: 10, len: 72, loops: 3 }); expect(layerSpan(L)).toEqual([10, 10 + 216]);
    const D = layerOf({ preset: "speedOff", dir: "right" }), E = layerOf({ preset: "speedOff", dir: "left" }); expect(layerPts(D, 4)[0]).toBeCloseTo(-layerPts(E, 4)[0], 12);      // direction mirrors
    const sq = (a: string) => presetAt("squash", 6, 12, 1, "right", a as "bottom"), bottomRow = (p: number[]) => p.slice(40).filter((_, i) => i % 2 === 1);
    expect(Math.max(...bottomRow(sq("bottom")).map(Math.abs))).toBeLessThan(1e-12);      // anchored at the bottom: the feet stay on the ground
    expect(Math.max(...bottomRow(sq("top")).map(Math.abs))).toBeGreaterThan(0.05);
  });

  it("a clip keeps its keys from frame 0 in box units and fits another object", () => {
    const L = layerOf({ nx: 3, ny: 3, keys: JSON.stringify([{ f: 30, pts: zero(3), c: "ease" }, { f: 42, pts: zero(3).map((_, i) => (i === 8 ? 0.2 : 0)) }]) });
    const c = clipOf(L, "My squash"); expect(c.keys.map((k) => k.f)).toEqual([0, 12]); expect(clipKeysAt(c, 100).map((k) => k.f)).toEqual([100, 112]);
    const F = fieldOf([{ L, pts: keysAt(clipKeysAt(c, 0), 3, 3, 12) }])!;
    for (const box of [B, { x0: 0, y0: 0, x1: 40, y1: 20 }]) { const w = box.x1 - box.x0, p = ffdPoint(F, box, box.x0 + w / 2, box.y0 + (box.y1 - box.y0) / 2); expect((p[0] - box.x0) / w).toBeCloseTo(0.5 + F(0.5, 0.5)[0], 12); }
    expect(cageRest(3, 2)).toEqual([[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]);
  });
});

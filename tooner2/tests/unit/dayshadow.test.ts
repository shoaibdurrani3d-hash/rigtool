// Round 9c: blob shadows (turned / stretched by the light) and day-shaped shadows (morph between kept outlines by the sun's hour)
import { describe, expect, it } from "vitest";
import { blobShape, dayShadowAt, setDayKey, sunStretch } from "../../src/core/dayshadow";
import { parseD } from "../../src/core/paths";

describe("blob shadows", () => {
  it("side view: flat at the base, slid away from the light, longer when the sun is low", () => {
    const noLight = blobShape(100, 0, 200, 300, null, 1, false);
    expect(noLight.cx).toBe(150); expect(noLight.cy).toBe(300); expect(noLight.ry).toBeLessThan(noLight.rx);
    const right = blobShape(100, 0, 200, 300, [1, 0.2], 2.5, false), left = blobShape(100, 0, 200, 300, [-1, 0.2], 2.5, false);
    expect(right.cx).toBeGreaterThan(150); expect(left.cx).toBeLessThan(150); expect(right.rx).toBeGreaterThan(noLight.rx);
  });
  it("top view: under the middle, turned toward 'away', stretched", () => {
    const b = blobShape(0, 0, 100, 100, [0, 1], 2, true);
    expect(b.cx).toBeCloseTo(50); expect(b.cy).toBeGreaterThan(50); expect(b.rot).toBeCloseTo(Math.PI / 2); expect(b.rx).toBeGreaterThan(b.ry);
    expect(sunStretch(1)).toBe(1); expect(sunStretch(0.1)).toBeGreaterThan(2);
  });
});
describe("day-shaped shadows", () => {
  const noon = "M 0 0 L 100 0 L 100 40 L 0 40 Z", eve = "M 0 0 L 300 0 L 300 40 L 0 40 Z";
  it("holds before / after, morphs between kept hours", () => {
    const keys = setDayKey(setDayKey([], 17, eve), 12, noon);
    expect(keys.map((k) => k.t)).toEqual([12, 17]);
    expect(dayShadowAt(keys, 8)).toBe(noon); expect(dayShadowAt(keys, 20)).toBe(eve);
    expect(parseD(dayShadowAt(keys, 14.5)!)[0].nodes[1].x).toBeCloseTo(200);
    expect(setDayKey(keys, 12, eve).filter((k) => k.t === 12)).toHaveLength(1);      // keeping the same hour replaces it
    expect(dayShadowAt([], 12)).toBeNull();
  });
});

// Round 7 phase 5: light direction, shadows from lights (far / near), inner shade layers
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newLight } from "../../src/gen/lightsets";
import { lightDir, lightShadows, lightSources, shadeLayers, defaultShade } from "../../src/core/shading";

describe("light direction", () => {
  it("points to the sun, else the strongest nearby light, else the key light, else top-left", () => {
    const s0 = emptyScene(); expect(lightDir(s0, 0, 0)).toEqual([-0.6, -0.8]);
    const d = lightDir(s0, 100, 100, { x: 100, y: 0 }); expect(d[0]).toBeCloseTo(0); expect(d[1]).toBeCloseTo(-1);
    const L = { ...newLight("point", 1920, 1080), x: 500, y: 100, radius: 600, intensity: 1 }, s = { ...s0, lights: [L] };
    const e = lightDir(s, 500, 400); expect(e[0]).toBeCloseTo(0); expect(e[1]).toBeCloseTo(-1);
    const k = { ...s0, lights: [{ ...newLight("sun", 1920, 1080), angle: 0 }] }; expect(lightDir(k, 0, 0)[0]).toBeCloseTo(1);
  });
});
describe("shadows from lights", () => {
  it("far shadow points away, longer + softer further; near is short and sharp-ish; a light below throws none", () => {
    const src = lightSources({ ...emptyScene(), lights: [{ ...newLight("point", 1920, 1080), x: 400, y: 300, radius: 1500, intensity: 1 }] });
    const near = lightShadows(src, 600, 800, { near: true, far: true, blur: 6, sharp: false }), far = lightShadows(src, 1300, 800, { near: true, far: true, blur: 6, sharp: false });
    expect(near.length).toBe(2); expect(near[0].angle).toBeLessThan(90);      // light on the left -> shadow to the right
    expect(far[0].length).toBeGreaterThan(near[0].length); expect(far[0].blur).toBeGreaterThan(near[0].blur);
    expect(near[1].near).toBe(true); expect(near[1].length).toBeLessThan(near[0].length);
    const left = lightShadows(src, 100, 800, { near: false, far: true, blur: 6, sharp: true }); expect(left[0].angle).toBeGreaterThan(90); expect(left[0].blur).toBe(0);
    expect(lightShadows(src, 600, 200, { near: true, far: true, blur: 6, sharp: false })).toEqual([]);
  });
});
describe("inner shade", () => {
  it("soft = a ramp, edge = one crescent, duo = shade + rim toward the light, tone = own colours darker / lighter", () => {
    const d = defaultShade();
    expect(shadeLayers({ ...d, type: "soft" }).length).toBe(6);
    expect(shadeLayers({ ...d, type: "edge" }).length).toBe(1);
    const duo = shadeLayers({ ...d, type: "duo" }); expect(duo.map((q) => q.toward)).toEqual([true, false]);
    const tone = shadeLayers({ ...d, type: "tone", tone: 0.2 }), p = { type: "solid" as const, color: "#808080" };
    expect((tone[0].paint(p) as { color: string }).color).toBe("#666666"); expect((tone[tone.length - 1].paint(p) as { color: string }).color).toBe("#999999");
  });
});

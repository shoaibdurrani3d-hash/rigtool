// Round 7 phase 5: light direction, shadows from lights (far / near), inner shade layers
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newLight } from "../../src/gen/lightsets";
import { lightDir, lightShadows, lightSources, shadeLayers, defaultShade, shadeFrom, mainLight, topShadows } from "../../src/core/shading";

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
  it("one shadow per light, pointing away; a near light gives a sharper, shorter, darker shadow than a far one; a light below throws none", () => {
    const L = { ...newLight("point", 1920, 1080), x: 400, y: 300, radius: 1500, intensity: 1 };
    const src = lightSources({ ...emptyScene(), lights: [L] });
    const near = lightShadows(src, 450, 800, { blur: 6, sharp: false }), far = lightShadows(src, 1300, 800, { blur: 6, sharp: false });
    expect(near.length).toBe(1); expect(far.length).toBe(1); expect(near[0].angle).toBeLessThan(90);      // light on the left -> shadow to the right
    expect(far[0].length).toBeGreaterThan(near[0].length); expect(far[0].blur).toBeGreaterThan(near[0].blur); expect(far[0].op).toBeLessThan(near[0].op);
    expect(lightShadows(src, 600, 200, { blur: 6, sharp: false })).toEqual([]);
    // the light's own settings: sharp edge, colour, strength; switched off = no shadows from it
    const sharp = lightSources({ ...emptyScene(), lights: [{ ...L, shadow: { kind: "sharp", color: "#300000", op: 0.9 } }] });
    const a = lightShadows(sharp, 100, 800, { blur: 6, sharp: false }); expect(a[0].angle).toBeGreaterThan(90); expect(a[0].blur).toBe(0); expect(a[0].color).toBe("#300000");
    expect(lightSources({ ...emptyScene(), lights: [{ ...L, shadow: { on: false } }] })).toEqual([]);
    // the object's own settings win when ticked
    expect(lightShadows(sharp, 100, 800, { blur: 6, sharp: false, own: true })[0].blur).toBeGreaterThan(0);
  });
});
describe("inner shade", () => {
  it("soft = one feathered crescent (no bands), edge = one crescent, duo = shade + rim toward the light, tone = own colours darker / lighter", () => {
    const d = defaultShade();
    const soft = shadeLayers({ ...d, type: "soft" }); expect(soft.length).toBe(1); expect(soft[0].soft).toBeGreaterThan(0);
    expect(shadeLayers({ ...d, type: "edge" }).length).toBe(1);
    const duo = shadeLayers({ ...d, type: "duo" }); expect(duo.map((q) => q.toward)).toEqual([true, false]);
    const tone = shadeLayers({ ...d, type: "tone", tone: 0.2 }), p = { type: "solid" as const, color: "#808080" };
    expect((tone[0].paint(p) as { color: string }).color).toBe("#666666"); expect((tone[tone.length - 1].paint(p) as { color: string }).color).toBe("#999999");
  });
});
describe("shade settings from the light", () => {
  it("the ruling light's shade amount / opacity / colour, unless the object has its own settings or a fixed angle", () => {
    const L = { ...newLight("point", 1920, 1080), x: 400, y: 300, radius: 1500, intensity: 1, shadow: { shade: 0.8, shadeOp: 0.9, shadeColor: "#200040" } };
    const src = lightSources({ ...emptyScene(), lights: [L] }), m = mainLight(500, 400, src), d = defaultShade();
    expect(shadeFrom(d, m)).toMatchObject({ amount: 0.8, opacity: 0.9, color: "#200040" });
    expect(shadeFrom({ ...d, own: true }, m).amount).toBe(d.amount);
    expect(shadeFrom({ ...d, light: "angle" }, m).amount).toBe(d.amount);
    expect(shadeFrom(d, null)).toBe(d);
  });
});
describe("top view shadows", () => {
  it("pushed away from the lamp about its position; lower lamp or taller object = longer; out of reach = none", () => {
    const L = { ...newLight("point", 1920, 1080), x: 960, y: 540, radius: 1500, intensity: 1 };
    const src = lightSources({ ...emptyScene(), lights: [L] }), [a] = topShadows(src, 600, 700, 60, { blur: 6, sharp: false });
    expect(a.x).toBe(960); expect(a.y).toBe(540); expect(a.f).toBeCloseTo(400 / 340);      // light height 400 by default
    const low = topShadows(lightSources({ ...emptyScene(), lights: [{ ...L, shadow: { height: 120 } }] }), 600, 700, 60, { blur: 6, sharp: false })[0];
    expect(low.f).toBeGreaterThan(a.f); expect(topShadows(src, 600, 700, 200, { blur: 6, sharp: false })[0].f).toBeGreaterThan(a.f);
    expect(topShadows(src, 600, 700, 5000, { blur: 6, sharp: false })[0].f).toBe(6);      // taller than the light: capped
    // a point of the object maps away from the lamp
    const px = 600, py = 700, qx = a.x + (px - a.x) * a.f, qy = a.y + (py - a.y) * a.f; expect(qx).toBeLessThan(px); expect(qy).toBeGreaterThan(py);
    expect(topShadows(src, 5000, 5000, 60, { blur: 6, sharp: false })).toEqual([]);
  });
});

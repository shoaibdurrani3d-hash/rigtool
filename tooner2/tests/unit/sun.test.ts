// Phase 3: Sun & time of day
import { describe, expect, it } from "vitest";
import { applySun, defaultSun, kelvinRGB, shadowAim, shadowXform, sunState, clock } from "../../src/core/sun";
import { applyPose, setKey, SUNK, newAnim } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { affApply } from "../../src/core/geom";

const S = (time: number, p = {}) => sunState({ ...defaultSun(), time, ...p }, 1920, 1080);
describe("sun & time", () => {
  it("the sun rises on one side, is highest at noon, sets on the other", () => {
    const a = S(7), n = S(12), e = S(17);
    expect(a.x).toBeLessThan(n.x); expect(e.x).toBeGreaterThan(n.x); expect(n.y).toBeLessThan(a.y); expect(n.elev).toBeCloseTo(1);
    expect(S(12, { dir: -1 }).x).toBeCloseTo(960); expect(S(7, { dir: -1 }).x).toBeGreaterThan(960);
  });
  it("colour temperature: warm at sunrise, neutral-cool at noon; warmth shifts it", () => {
    expect(S(6.3).K).toBeLessThan(3000); expect(S(12).K).toBeGreaterThan(5500); expect(S(12, { warmth: 2000 }).K).toBeLessThan(S(12).K);
    const w = kelvinRGB(2000), c = kelvinRGB(9000); expect(w[0]).toBeGreaterThan(w[2]); expect(c[2]).toBeGreaterThan(c[0] - 0.05);
  });
  it("light level, exposure and shadows follow the day; night is dark with the moon", () => {
    expect(S(12).level).toBeGreaterThan(S(7).level); expect(S(23).level).toBeLessThan(0.3); expect(S(23).moon).toBe(true);
    expect(S(12).exposure).toBeCloseTo(0, 1); expect(S(23).exposure).toBeLessThan(-1);
    expect(S(12).shadowOp).toBeCloseTo(1); expect(S(12, { cloud: 1 }).shadowOp).toBeLessThan(0.2); expect(S(5.8).shadowOp).toBeLessThan(0.05);
  });
  it("sky colour: blue at noon, warm at sunset, dark at night", () => {
    const hx = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const noon = hx(S(12).sky), dusk = hx(S(18).sky), night = hx(S(1).sky);
    expect(noon[2]).toBeGreaterThan(noon[0]); expect(dusk[0]).toBeGreaterThan(dusk[2]); expect(night.reduce((a, b) => a + b)).toBeLessThan(120);
  });
  it("shadows: low sun = long, noon = short, pointing away from the sun", () => {
    expect(shadowAim(S(7), 960, 1920, 1080).length).toBeGreaterThan(shadowAim(S(12), 960, 1920, 1080).length * 1.5);
    const morning = shadowAim(S(7), 960, 1920, 1080), evening = shadowAim(S(17), 960, 1920, 1080);
    expect(Math.cos((morning.angle * Math.PI) / 180)).toBeGreaterThan(0); expect(Math.cos((evening.angle * Math.PI) / 180)).toBeLessThan(0);
  });
  it("shadowXform turns a shadow cast at (a0, l0) into one cast at (a1, l1)", () => {
    const shA = (a: number, l: number, f: number, x: number, y: number) => { const r = (a * Math.PI) / 180, cx = Math.cos(r) * l, sy = Math.sin(r) * 0.5, ky = l * (Math.abs(sy) < 0.08 ? 0.08 : sy); return [f * x - y * cx, -y * ky]; };
    const M = shadowXform(30, 0.8, 1, 150, 1.6), p0 = shA(30, 0.8, 1, 10, -50), p1 = shA(150, 1.6, 1, 10, -50), q = affApply(M, p0[0], p0[1]);
    expect(q[0]).toBeCloseTo(p1[0], 6); expect(q[1]).toBeCloseTo(p1[1], 6);
  });
  it("applySun: grade, sky and key light change; off = unchanged; the time is keyable (timelapse)", () => {
    let s: import("../../src/core/types").Scene = { ...emptyScene(), sun: { ...defaultSun(), time: 18 } };
    const r = applySun(s); expect(r.scene.frame.bg).not.toBe(s.frame.bg); expect(r.scene.lights!.some((l) => l.type === "sun")).toBe(true); expect(r.scene.look.grade.tintAmount).toBeGreaterThan(0.3);
    const off = { ...s, sun: { ...s.sun!, on: false } }; expect(applySun(off).scene).toBe(off);
    s = { ...s, anim: { ...newAnim(), frames: 120 } }; s = setKey(s, SUNK, "time", 0, 6); s = setKey(s, SUNK, "time", 120, 18);
    expect(applyPose(s, 60).sun!.time).toBeCloseTo(12); expect(clock(6.5)).toBe("06:30");
  });
});

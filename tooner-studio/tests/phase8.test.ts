import { describe, expect, it } from "vitest";
import { FX_PRESETS, newFx, particlesAt } from "../src/engine/particles";
import { useStore } from "../src/ui/store";
import { newProject } from "../src/engine/project";
import type { PropLayer } from "../src/engine/types";

describe("particles", () => {
  it("are worked out from the time alone (same time = same picture)", () => {
    const fx = { ...newFx("Sparks"), seed: 7 };
    expect(particlesAt(fx, 0.8)).toEqual(particlesAt(fx, 0.8));
    expect(particlesAt(fx, 0.8)).not.toEqual(particlesAt(fx, 0.9));
    expect(particlesAt(fx, -1).length).toBe(0);
  });
  it("a burst throws its particles once and they die; a stream keeps going", () => {
    const boom = { ...newFx("Explosion"), seed: 3 };
    expect(particlesAt(boom, 0.1).length).toBeGreaterThan(60);
    expect(particlesAt(boom, 5).length).toBe(0);
    const fire = { ...newFx("Fire"), seed: 3 };
    expect(particlesAt(fire, 5).length).toBeGreaterThan(20);
  });
  it("gravity pulls down and the floor bounces", () => {
    const d = { ...newFx("Sparks"), seed: 2, ground: 50, bounce: 0.5 };
    for (const p of particlesAt(d, 0.6)) expect(p.y).toBeLessThanOrEqual(50.0001);
  });
  it("every preset draws something", () => { for (const p of FX_PRESETS) expect(particlesAt({ ...p, seed: 1 }, p.burst ? p.life * 0.3 : p.life + 0.5).length, p.name).toBeGreaterThan(0); });
});
describe("library assets into the scene", () => {
  it("a particle effect, a sprite sheet and an object become objects with their settings", () => {
    const st = useStore.getState();
    st.load(newProject()); st.setTime(1.5);
    st.addAsset({ id: "a", name: "Fire", kind: "fx", fx: newFx("Fire") });
    st.addAsset({ id: "b", name: "Drop", kind: "sheet", items: [{ kind: "image", src: "data:x", w: 400, h: 200, m: [1, 0, 0, 1, 0, 0] }], w: 400, h: 200, sheet: { cols: 4, rows: 2, frames: 8, fps: 12, loop: true }, blend: "add" }, [300, 400]);
    const L = useStore.getState().project.layers as PropLayer[];
    expect(L[0].fx?.name).toBe("Fire");
    expect(L[0].start).toBe(1.5);
    expect(L[1].sheet?.cols).toBe(4);
    expect([L[1].w, L[1].h]).toEqual([100, 100]);                        // one cell
    expect(L[1].blend).toBe("add");
    expect(L[1].tracks.x[0].v).toBe(300);
  });
});

// ---- lighting
import { applyLightPreset, LIGHT_PRESETS, lightRigAt, newLight, sunDir, mixColor } from "../src/engine/lighting";
describe("lighting", () => {
  it("sun direction: angle around, height up (world Y down, Z into the screen)", () => {
    const r = sunDir(0, 45), f = sunDir(90, 45), b = sunDir(270, 45), up = sunDir(0, 89.5);
    expect(r[0]).toBeGreaterThan(0.6); expect(r[1]).toBeLessThan(-0.6);
    expect(f[2]).toBeLessThan(-0.6);                  // from the camera side
    expect(b[2]).toBeGreaterThan(0.6);                // from behind
    expect(up[1]).toBeLessThan(-0.99);
  });
  it("new lights carry every value; presets set colours and values", () => {
    const L = newLight("Sunset", "l1");
    expect(L.type).toBe("sun"); expect(L.cast).toBe(true);
    for (const k of ["angle", "height", "band", "rim", "castOp", "radius"]) expect(L.tracks[k]?.length).toBe(1);
    expect(L.tracks.height[0].v).toBe(10);
    applyLightPreset(L, "Noon", 0);
    expect(L.color).toBe("#fffaf0"); expect(L.tracks.height[0].v).toBe(75);
    expect(LIGHT_PRESETS.length).toBeGreaterThanOrEqual(8);
  });
  it("presets key animated values at the playhead", () => {
    const L = newLight("Morning", "l2");
    L.trackAnim = { angle: true };
    applyLightPreset(L, "Sunset", 3);
    expect(L.tracks.angle.map((k) => k.t)).toEqual([0, 3]);
    expect(L.tracks.angle[1].v).toBe(170);
  });
  it("the scene rig: none without lights; keyed sun; points; darkest ambient", () => {
    const p = newProject();
    expect(lightRigAt(p, 0)).toBeNull();
    const S = newLight("Noon", "s"); S.tracks.angle = [{ t: 0, v: 0 }, { t: 2, v: 180 }];
    const P = newLight("Indoor lamp", "p");
    p.layers.push(S, P);
    const a = lightRigAt(p, 0)!, b = lightRigAt(p, 2)!;
    expect(a.key!.dir[0]).toBeGreaterThan(0); expect(b.key!.dir[0]).toBeLessThan(0);
    expect(a.points.length).toBe(1);
    expect(a.ambient).toBeCloseTo(0.65);
    S.visible = false; P.visible = false;
    expect(lightRigAt(p, 0)).toBeNull();
  });
  it("colour mixing", () => {
    expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixColor("#ff0000", "#0000ff", 0)).toBe("#ff0000");
  });
});

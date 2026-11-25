// Stage 3 part 4: light setups (from the reference images), lights saved in the file, depth sorting across generators.
import { describe, expect, it } from "vitest";
import { addGenerator, defaultSpec } from "../../src/gen/generate";
import { LIGHT_SETUPS, applySetup, newLight } from "../../src/gen/lightsets";
import { drawOrder, emptyScene, newDoc } from "../../src/core/doc";
import { fromJSON, toJSON } from "../../src/core/serialize";
import type { GroupNode } from "../../src/core/types";

describe("Light setups", () => {
  it("every setup has a key light or a point light, a background and a look", () => {
    expect(LIGHT_SETUPS.length).toBeGreaterThanOrEqual(8);
    for (const q of LIGHT_SETUPS) { expect(q.lights.length).toBeGreaterThan(0); expect(q.bg).toMatch(/^#[0-9a-f]{6}$/i); expect(q.look).toBeTruthy(); }
  });
  it("applying a setup replaces the lights (frame units), patches the look and recolours the sky", () => {
    let s = emptyScene();
    s = addGenerator(s, defaultSpec("sky", "area", undefined, { area: { x0: 0, y0: 0, x1: 1920, y1: 1080 } })).scene;
    s = { ...s, lights: [newLight("point", 1920, 1080)] };
    const q = LIGHT_SETUPS.find((x) => x.id === "neon-backlight")!, out = applySetup(s, q);
    expect(out.lights!.length).toBe(q.lights.length);
    const glow = out.lights!.find((L) => L.name === "Street glow")!;
    expect(glow.x).toBeCloseTo(0.5 * 1920); expect(glow.y).toBeCloseTo(0.97 * 1080);
    expect(out.frame.bg).toBe(q.bg); expect(out.look.bloom.strength).toBe(q.look.bloom!.strength);
    const sky = Object.values(out.nodes).find((n): n is GroupNode => n.kind === "group" && n.gen?.asset === "sky")!;
    expect(sky.gen!.colors).toEqual(q.pal!.sky);
    const kept = applySetup(s, q, false), sky2 = Object.values(kept.nodes).find((n): n is GroupNode => n.kind === "group" && n.gen?.asset === "sky")!;
    expect(sky2.gen!.colors).not.toEqual(q.pal!.sky);      // "Recolour the scene" off: colours stay
  });
  it("lights, auto lights and depth sort are saved in the file", () => {
    const d = newDoc(); d.scene = { ...d.scene, lights: [newLight("spot", 1920, 1080)], autoLights: false, depthSort: false };
    const back = fromJSON(toJSON(d)).doc.scene;
    expect(back.lights![0].type).toBe("spot"); expect(back.autoLights).toBe(false); expect(back.depthSort).toBe(false);
  });
});

describe("Depth sort across generators", () => {
  const two = () => {
    let s = emptyScene();
    s = addGenerator(s, defaultSpec("grass", "single", undefined, { points: [{ x: 900, y: 900, s: 1, seed: 1 }] })).scene;      // near grass first
    s = addGenerator(s, defaultSpec("roundtree", "single", undefined, { points: [{ x: 960, y: 600, s: 1, seed: 2 }] })).scene;      // a far tree added later
    return s;
  };
  it("a far tree added later draws behind near grass", () => {
    const order = drawOrder(two()).map((n) => n.name);
    expect(order.findIndex((n) => n.startsWith("Round tree"))).toBeLessThan(order.findIndex((n) => n.startsWith("Grass")));
  });
  it("Depth sort off: plain generator order", () => {
    const order = drawOrder({ ...two(), depthSort: false }).map((n) => n.name);
    expect(order.findIndex((n) => n.startsWith("Round tree"))).toBeGreaterThan(order.findIndex((n) => n.startsWith("Grass")));
  });
});

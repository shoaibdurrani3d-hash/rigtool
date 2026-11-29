// Owner round 6 phase 2: Warp styles, Time freeze, rotated floor, keyed physics settings
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { freezeTime, newMod } from "../../src/core/mods";
import { warpPt, deformShape } from "../../src/core/deform";
import { physicsAt, resetPhysics } from "../../src/core/physics";
import { newAnim, setKey, MODK } from "../../src/core/anim";
import { geomBox } from "../../src/core/geom";
import type { Scene, ShapeNode } from "../../src/core/types";

describe("warp", () => {
  it("every style keeps the centre-ish and moves the edges; bend 0 changes nothing", () => {
    for (const st of ["arc", "arcLower", "arcUpper", "arch", "bulge", "shellLower", "shellUpper", "flag", "wave", "fish", "rise", "fisheye", "inflate", "squeeze", "twist"]) {
      expect(warpPt(st, 0, 0.5, 0.3).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.5, 0.3]);
      const P0 = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]];
      const moved = P0.some(([x, y]) => { const q = warpPt(st, 0.6, x, y); return Math.hypot(q[0] - x, q[1] - y) > 0.05; });
      expect(moved, st).toBe(true);
    }
  });
  it("arch lifts the middle of the top edge; bulge makes the middle taller; the deformer reshapes a rect", () => {
    expect(warpPt("arch", 0.5, 0, -1)[1]).toBeCloseTo(-1.5); expect(warpPt("bulge", 0.5, 0, 1)[1]).toBeCloseTo(1.5);
    const r = makeShape({ type: "rect", w: 200, h: 100 }, 500, 500, "#f00", "R") as ShapeNode; const s = addNodes(emptyScene(), [r]);
    const m = { ...newMod("warp", [r.id]), p: { style: "bulge", orient: "h", bend: 50, dh: 0, dv: 0 } };
    const out = deformShape({ ...s, mods: [m] }, r, [{ m, target: r.id, i: 0 }], 0)!;
    const b = geomBox(out.geom); expect(b.y1 - b.y0).toBeGreaterThan(140); expect(b.x1 - b.x0).toBeCloseTo(200, 0);
  });
});
describe("time freeze", () => {
  const p = { at: 24, length: 24, ramp: 0, resume: "continue" };
  it("runs, holds, then continues from the frozen pose (or jumps)", () => {
    expect(freezeTime(10 / 24, p, 24) * 24).toBeCloseTo(10); expect(freezeTime(30 / 24, p, 24) * 24).toBeCloseTo(24);
    expect(freezeTime(60 / 24, p, 24) * 24).toBeCloseTo(36); expect(freezeTime(60 / 24, { ...p, resume: "jump" }, 24) * 24).toBeCloseTo(60);
    expect(freezeTime(500 / 24, { ...p, length: 0 }, 24) * 24).toBeCloseTo(24);
  });
  it("a ramp slows the clock smoothly into the hold", () => {
    const q = { ...p, ramp: 12 }, fs = [12, 15, 18, 21, 24, 30].map((f) => freezeTime(f / 24, q, 24) * 24);
    for (let i = 1; i < fs.length; i++) expect(fs[i]).toBeGreaterThanOrEqual(fs[i - 1] - 1e-9);
    expect(fs[1] - fs[0]).toBeGreaterThan(fs[3] - fs[2]); expect(fs[4]).toBeCloseTo(18); expect(fs[5]).toBeCloseTo(18);
  });
});
describe("floor angle + keyed physics settings", () => {
  const ball = (x: number, y: number) => makeShape({ type: "ellipse", rx: 30, ry: 30 }, x, y, "#f00", "Ball");
  it("a ball lands on a sloped floor and rolls down it", () => {
    const b = ball(800, 300); let s: Scene = addNodes(emptyScene(), [b]);
    s = { ...s, anim: { ...newAnim(), frames: 200 }, mods: [newMod("gravity", [b.id]), { ...newMod("collide", [b.id]), p: { floor: 800, angle: 20, px: 960, walls: false, bodies: true, bounce: 0.2, friction: 0.2 } }] };
    resetPhysics();
    const p40 = physicsAt(s, 40)!.get(b.id)!, p120 = physicsAt(s, 120)!.get(b.id)!;
    expect(p120.dx).toBeGreaterThan(p40.dx + 50);      // slope goes down to the right (angle +20 = right side lower)
    const x = 800 + p120.dx, y = 300 + p120.dy, floorY = 800 + Math.tan((20 * Math.PI) / 180) * (x - 960);
    expect(Math.abs(y - (floorY - 30 / Math.cos((20 * Math.PI) / 180)))).toBeLessThan(12);      // resting on the slope
  });
  it("a keyed gravity strength is read per frame (off until frame 30)", () => {
    const b = ball(500, 100); let s: Scene = addNodes(emptyScene(), [b]);
    const g = newMod("gravity", [b.id]); s = { ...s, anim: { ...newAnim(), frames: 100 }, mods: [g] };
    s = setKey(s, MODK + g.id, "p.strength", 0, 0); s = setKey(s, MODK + g.id, "p.strength", 29, 0); s = setKey(s, MODK + g.id, "p.strength", 30, 1);
    resetPhysics();
    expect(Math.abs(physicsAt(s, 29)!.get(b.id)!.dy)).toBeLessThan(0.5); expect(physicsAt(s, 50)!.get(b.id)!.dy).toBeGreaterThan(50);
  });
});

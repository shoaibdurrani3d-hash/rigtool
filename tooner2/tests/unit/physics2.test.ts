// Phase 5: exact-shape collisions
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene, makeShape } from "../../src/core/doc";
import { newMod } from "../../src/core/mods";
import { physicsAt, resetPhysics } from "../../src/core/physics";
import { newAnim } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";

const setup = (nodes: ReturnType<typeof makeShape>[], exact = true, floor = 900): Scene => {
  const s = addNodes(emptyScene(), nodes), ids = nodes.map((n) => n.id);
  return { ...s, anim: { ...newAnim(), frames: 240 }, mods: [newMod("gravity", ids), { ...newMod("collide", ids), p: { floor, angle: 0, px: 960, walls: true, bodies: true, bounce: 0.2, friction: 0.6, exact } }] };
};
it("modifiers made in the same moment never share an id", () => { const ids = Array.from({ length: 5000 }, () => newMod("gravity", []).id); expect(new Set(ids).size).toBe(5000); });
describe("exact collisions", () => {
  it("a flat box lands on its bottom (not floating like a circle) and stays upright", () => {
    const b = makeShape({ type: "rect", w: 300, h: 60 }, 960, 300, "#f00", "Plank"); const s = setup([b]); resetPhysics();
    const o = physicsAt(s, 200)!.get(b.id)!;
    expect(Math.abs(300 + o.dy + 30 - 900)).toBeLessThan(4);      // bottom edge on the floor
    expect(Math.abs(o.drot)).toBeLessThan(2);
    resetPhysics(); const c = physicsAt(setup([b], false), 200)!.get(b.id)!;      // circle mode: radius (300+60)/4 = 90 -> centre 90 above the floor
    expect(300 + c.dy).toBeLessThan(900 - 80);
  });
  it("a box dropped on its corner tips over onto a side", () => {
    const b = { ...makeShape({ type: "rect", w: 160, h: 160 }, 960, 300, "#f00", "Box"), t: { x: 960, y: 300, rot: 30, sx: 1, sy: 1 } }; const s = setup([b]); resetPhysics();
    const r = 30 + physicsAt(s, 230)!.get(b.id)!.drot, m = ((r % 90) + 90) % 90;
    expect(Math.min(m, 90 - m)).toBeLessThan(6);      // resting flat on a side (0 / 90 / ...)
  });
  it("two boxes stack (the top one rests on the lower one)", () => {
    const a = makeShape({ type: "rect", w: 200, h: 100 }, 960, 700, "#f00", "Low"), c = makeShape({ type: "rect", w: 120, h: 100 }, 960, 400, "#00f", "Top"); const s = setup([a, c]); resetPhysics();
    const P = physicsAt(s, 220)!, yA = 700 + P.get(a.id)!.dy, yC = 400 + P.get(c.id)!.dy;
    expect(Math.abs(yA - 850)).toBeLessThan(6); expect(Math.abs(yC - 750)).toBeLessThan(10);
  });
});

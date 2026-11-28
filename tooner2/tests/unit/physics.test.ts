import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { newMod } from "../../src/core/mods";
import { bakePhysics, physicsAt, resetPhysics } from "../../src/core/physics";
import { newAnim, setKey } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";

const ball = (x: number, y: number, r = 40, name = "Ball") => makeShape({ type: "ellipse", rx: r, ry: r }, x, y, "#f00", name);
const withMods = (s: Scene, ...mods: ReturnType<typeof newMod>[]): Scene => ({ ...s, anim: newAnim(), mods });
const at = (s: Scene, id: string, f: number) => { const o = physicsAt(s, f)!.get(id)!; return { x: s.nodes[id].t.x + o.dx, y: s.nodes[id].t.y + o.dy, rot: s.nodes[id].t.rot + o.drot }; };
describe("Physics (A4)", () => {
  it("gravity + floor: falls, bounces, comes to rest on the floor; deterministic", () => {
    const b = ball(500, 100); let s = addNodes(emptyScene(), [b]);
    s = withMods(s, { ...newMod("gravity", [b.id]) }, { ...newMod("collide", [b.id]), p: { floor: 1000, walls: true, bodies: true, bounce: 0.6, friction: 0.4 } });
    resetPhysics();
    expect(at(s, b.id, 10).y).toBeGreaterThan(150);
    const ys = Array.from({ length: 120 }, (_, f) => at(s, b.id, f).y);
    const firstHit = ys.findIndex((y, i) => i > 0 && y < ys[i - 1]) - 1;      // the last frame going down expect(firstHit).toBeGreaterThan(5);
    expect(Math.min(...ys.slice(firstHit + 1, firstHit + 30))).toBeLessThan(940);      // bounced up again
    expect(Math.abs(ys[119] - 960)).toBeLessThan(6);                                // resting on the floor (radius 40)
    resetPhysics(); expect(at(s, b.id, 77).y).toBeCloseTo(ys[77], 6);                 // same result every time
  });
  it("spring follows keyframes with overshoot (follow-through)", () => {
    const b = ball(0, 500); let s = addNodes(emptyScene(), [b]); s = { ...s, anim: newAnim() };
    s = setKey(s, b.id, "t.x", 0, 0); s = setKey(s, b.id, "t.x", 10, 500);
    s = { ...s, mods: [{ ...newMod("spring", [b.id]), p: { stiffness: 150, damping: 4, mass: 1, rot: 0.5 } }] };
    const xs = Array.from({ length: 60 }, (_, f) => { const o = physicsAt(s, f)!.get(b.id)!; const kx = f >= 10 ? 500 : f * 50; return kx + o.dx; });
    expect(Math.max(...xs)).toBeGreaterThan(510); expect(Math.abs(xs[59] - 500)).toBeLessThan(15);
  });
  it("attractor pulls in, repulsor pushes out, vortex spins around, air blows, drag slows", () => {
    const b = ball(400, 540); let s = addNodes(emptyScene(), [b]);
    const d0 = 560; let s2 = withMods(s, { ...newMod("attract", [b.id]), p: { cx: 960, cy: 540, strength: 2000, radius: 2000, mode: "attract" } });
    expect(960 - at(s2, b.id, 20).x).toBeLessThan(d0 - 50);
    s2 = withMods(s, { ...newMod("attract", [b.id]), p: { cx: 960, cy: 540, strength: 2000, radius: 2000, mode: "repel" } }); expect(at(s2, b.id, 20).x).toBeLessThan(380);
    s2 = withMods(s, { ...newMod("vortex", [b.id]), p: { cx: 960, cy: 540, spin: 3000, pull: 0, radius: 2000 } }); expect(Math.abs(at(s2, b.id, 20).y - 540)).toBeGreaterThan(30);
    s2 = withMods(s, { ...newMod("air", [b.id]), p: { speed: 600, angle: 0, gust: 0, gustFreq: 0.5, turb: 0, push: 3 } }); const xa = at(s2, b.id, 30).x; expect(xa).toBeGreaterThan(450);
    const s3 = withMods(s, { ...newMod("air", [b.id]), p: { speed: 600, angle: 0, gust: 0, gustFreq: 0.5, turb: 0, push: 3 } }, { ...newMod("drag", [b.id]), p: { linear: 6, angular: 2 } }); expect(at(s3, b.id, 30).x).toBeLessThan(xa);
  });
  it("buoyancy floats at the water line; bodies do not overlap; bake writes keys", () => {
    const b = ball(500, 200); let s = addNodes(emptyScene(), [b]);
    s = withMods(s, newMod("gravity", [b.id]), { ...newMod("buoyancy", [b.id]), p: { surface: 600, density: 2, resist: 4, wave: 0, waveSpeed: 0 } });
    const y = at(s, b.id, 200).y; expect(y).toBeGreaterThan(560); expect(y).toBeLessThan(680);
    const a1 = ball(400, 900, 50, "A"), a2 = ball(420, 700, 50, "B"); let t = addNodes(emptyScene(), [a1, a2]);
    t = withMods(t, newMod("gravity", [a1.id, a2.id]), { ...newMod("collide", [a1.id, a2.id]), p: { floor: 1000, walls: true, bodies: true, bounce: 0.2, friction: 0.5 } });
    const p1 = at(t, a1.id, 90), p2 = at(t, a2.id, 90); expect(Math.hypot(p1.x - p2.x, p1.y - p2.y)).toBeGreaterThan(95);
    const baked = bakePhysics(t, 2); expect(baked.anim!.tracks[a1.id]["t.y"].length).toBeGreaterThan(30); expect(baked.mods!.every((m) => !m.on)).toBe(true);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import { loadJolt, simulateJolt, fieldAccel, quatToModelEuler, modelEulerToQuat } from "../src/engine/jolt";
import type { Body, World } from "../src/engine/physics";

const U = 180;
const ball = (over: Partial<Body> = {}): Body => ({ id: "ball", name: "ball", kind: "dynamic", shape: { type: "sphere", r: 0.15 * U }, mass: 1, bounce: 0.6, friction: 0.5, pos: [0, -2 * U, 0], vel: [0, 0, 0], ...over });
const world = (bodies: Body[], over: Partial<World> = {}): World => ({ gravity: 9.8 * U, groundY: 0, units: U, bodies, t0: 0, t1: 2, sample: 30, ...over });

beforeAll(async () => { expect(await loadJolt()).toBe(true); }, 30000);

describe("12B Jolt solver", () => {
  it("drops a ball on the ground: it falls, bounces and comes to rest on it, with contacts", () => {
    const r = simulateJolt(world([ball()], { t1: 3 }));
    const tr = r.tracks.ball;
    expect(tr.length).toBeGreaterThan(50);
    expect(tr[0].pos[1]).toBeCloseTo(-2 * U, 0);
    const low = Math.max(...tr.map((k) => k.pos[1]));
    expect(low).toBeLessThan(2);                                    // never below the ground (its middle stays ~r above)
    expect(low).toBeGreaterThan(-0.15 * U - 6);
    const ups = tr.filter((k, i) => i && k.vel[1] < -0.5 * U && tr[i - 1].vel[1] > 0).length;
    expect(ups).toBeGreaterThanOrEqual(1);                          // it bounced
    expect(r.contacts.some((c) => c.a === "ground" || c.b === "ground")).toBe(true);
  });
  it("follows its keys until a time, then flies on with that speed (Animated switched off)", () => {
    const follow = (t: number): [number, number, number] => [t * 3 * U, -1 * U, 0];
    const r = simulateJolt(world([ball({ follow, freeAt: 0.5, kick: [0, -2 * U, 0] })]));
    const tr = r.tracks.ball, at = (t: number) => tr.find((k) => k.t >= t - 1e-6)!;
    expect(at(0.4).pos[0]).toBeCloseTo(1.2 * U, -1);
    expect(at(0.4).pos[1]).toBeCloseTo(-1 * U, -1);                 // no gravity while it follows
    expect(r.released!.ball).toBeCloseTo(0.5, 1);
    expect(at(0.7).pos[0]).toBeGreaterThan(at(0.5).pos[0] + 0.4 * U);   // keeps going right
    expect(at(0.6).pos[1]).toBeLessThan(-1 * U);                    // the push up
  });
  it("a touch sets a following body free (it runs into a wall and is knocked back)", () => {
    const wall: Body = { id: "wall", name: "wall", kind: "static", shape: { type: "box", h: [0.1 * U, U, U] }, mass: 1, bounce: 0.2, friction: 0.5, pos: [1 * U, -U, 0], vel: [0, 0, 0] };
    const r = simulateJolt(world([ball({ follow: (t) => [t * 4 * U, -0.5 * U, 0], freeOnContact: true }), wall]));
    expect(r.released!.ball).toBeGreaterThan(0.1);
    expect(r.released!.ball).toBeLessThan(0.3);
    expect(Math.max(...r.tracks.ball.map((k) => k.pos[0]))).toBeLessThan(1 * U);
    expect(r.contacts.some((c) => [c.a, c.b].includes("wall"))).toBe(true);
  });
  it("a bouncy surface (rebound) throws back harder than a plain one", () => {
    const pad = (react?: Body["react"]): Body => ({ id: "pad", name: "pad", kind: "static", shape: { type: "box", h: [U, 0.05 * U, U] }, mass: 1, bounce: 0.1, friction: 0.5, pos: [0, -0.5 * U, 0], vel: [0, 0, 0], react });
    const peak = (r: ReturnType<typeof simulateJolt>) => { const tr = r.tracks.ball, i = tr.findIndex((k) => k.vel[1] < -0.2 * U && k.t > 0.3); return Math.min(...tr.slice(i).map((k) => k.pos[1])); };
    const plain = peak(simulateJolt(world([ball({ bounce: 0.1 }), pad()]))), tramp = peak(simulateJolt(world([ball({ bounce: 0.1 }), pad(() => ({ rebound: 1 }))])));
    expect(tramp).toBeLessThan(plain - 0.5 * U);                    // higher (y up is negative)
  });
  it("wind pushes, a vortex turns, drag slows", () => {
    const wind = { id: "w", kind: "wind" as const, pos: [0, 0, 0] as [number, number, number], dir: [1, 0, 0] as [number, number, number], strength: 6, radius: 0, falloff: 0 };
    const r = simulateJolt(world([ball({ pos: [0, -3 * U, 0] })], { t1: 0.7 }), { fields: [wind] });
    expect(r.tracks.ball[r.tracks.ball.length - 1].pos[0]).toBeGreaterThan(0.8 * U);
    const v = fieldAccel({ ...wind, kind: "vortex", dir: [0, -1, 0] }, [U, 0, 0], [0, 0, 0], 0, U);
    expect(Math.abs(v[2])).toBeGreaterThan(Math.abs(v[0]));          // round the axis, a little inward
    expect(fieldAccel({ ...wind, kind: "drag", strength: 1 }, [0, 0, 0], [100, 0, 0], 0, U)[0]).toBeCloseTo(-100);
    expect(fieldAccel({ ...wind, radius: U }, [2 * U, 0, 0], [0, 0, 0], 0, U)[0]).toBe(0);   // out of reach
    expect(fieldAccel({ ...wind, t0: 1 }, [0, 0, 0], [0, 0, 0], 0.5, U)[0]).toBe(0);           // not yet on
  });
  it("a soft sheet (trampoline mat) gives under a falling body and throws it back up", () => {
    const r = simulateJolt(world([ball({ pos: [0, -2.5 * U, 0], mass: 20, shape: { type: "sphere", r: 0.25 * U } })], { t1: 2.5 }), { softs: [{ id: "mat", top: [0, -1 * U, 0], half: [U, U], stiffness: 0.5, damping: 0.1 }] });
    const dip = Math.max(...r.soft.mat.map((q) => q.dip));
    expect(dip).toBeGreaterThan(0.05 * U);
    const tr = r.tracks.ball, hit = tr.findIndex((k) => k.pos[1] > -1.3 * U);
    expect(hit).toBeGreaterThan(0);
    expect(tr.slice(hit).some((k) => k.vel[1] < -0.5 * U)).toBe(true);   // thrown back up
    expect(Math.max(...tr.map((k) => k.pos[1]))).toBeLessThan(-0.4 * U); // never through the mat to the floor
  });
  it("model turn keys <-> rotation round-trip", () => {
    for (const [a, b, c] of [[10, 20, 30], [-40, 170, 5], [80, -30, -60]]) {
      const e = quatToModelEuler(modelEulerToQuat(a, b, c));
      expect(e.rx).toBeCloseTo(a, 3); expect(e.ry).toBeCloseTo(b, 3); expect(e.rot).toBeCloseTo(c, 3);
    }
  });
});

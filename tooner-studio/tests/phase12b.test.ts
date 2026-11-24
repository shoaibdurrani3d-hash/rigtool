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

import { newProject } from "../src/engine/project";
import { newPropTracks } from "../src/engine/props";
import { bakePhysics, defaultPhysics } from "../src/engine/bake";
import { newHelper, helperDir, drawHelpers } from "../src/engine/helpers";
import type { Project, PropLayer } from "../src/engine/types";
import { evalKeys } from "../src/engine/keys";

describe("12B bake with Jolt: colliders and force fields as scene objects", () => {
  const scene = () => {
    const p = newProject(); p.units = U; p.duration = 2.5; p.layers = [];
    const box: PropLayer = { id: "box", kind: "prop", name: "Box", visible: true, items: [], w: 0.4 * U, h: 0.4 * U, z: 0, tracks: newPropTracks(960, p.groundY - 3 * U), attach: null, physics: { ...defaultPhysics("prop"), bounce: 0.05 } };
    p.layers.push(box);
    return { p, box };
  };
  const last = (p: Project, k: string) => { const L = p.layers.find((l) => l.id === "box") as PropLayer; const tr = L.tracks[k]; return tr[tr.length - 1].v; };
  it("a box falls onto a collider object (not through it to the ground)", () => {
    const { p } = scene();
    const C = newHelper(p, "collider", "box"); C.tracks.x = [{ t: 0, v: 960 }]; C.tracks.y = [{ t: 0, v: p.groundY - 0.5 * U }];      // a 1 m block standing on the ground
    p.layers.push(C);
    const rec = bakePhysics(p, { tolerance: 0, solver: "jolt" });
    expect(rec.notes.join(" ")).toMatch(/solver: Jolt/);
    expect(last(p, "y")).toBeLessThan(p.groundY - 1 * U);           // rests on the block's top (1 m up), its middle 0.2 m above
    expect(last(p, "y")).toBeGreaterThan(p.groundY - 1.3 * U);
  });
  it("a wind field blows it sideways while it falls; outside the field's time nothing", () => {
    const a = scene(); bakePhysics(a.p, { tolerance: 0, solver: "jolt" });
    const b = scene(); const F = newHelper(b.p, "field", "wind"); (F.helper as { strength: number }).strength = 8; b.p.layers.push(F);
    bakePhysics(b.p, { tolerance: 0, solver: "jolt" });
    expect(last(b.p, "x") - last(a.p, "x")).toBeGreaterThan(0.5 * U);
    const c = scene(); const F2 = newHelper(c.p, "field", "wind"); Object.assign(F2.helper!, { strength: 8, t0: 5 }); c.p.layers.push(F2);
    bakePhysics(c.p, { tolerance: 0, solver: "jolt" });
    expect(Math.abs(last(c.p, "x") - last(a.p, "x"))).toBeLessThan(2);
    // turned 180° about up: it blows the other way
    const d = scene(); const F3 = newHelper(d.p, "field", "wind"); (F3.helper as { strength: number }).strength = 8; F3.tracks.ry = [{ t: 0, v: 180 }]; d.p.layers.push(F3);
    expect(helperDir(F3, 0)[0]).toBeCloseTo(-1, 5);
    bakePhysics(d.p, { tolerance: 0, solver: "jolt" });
    expect(last(d.p, "x")).toBeLessThan(last(a.p, "x") - 0.5 * U);
  });
  it("follows its keys, then physics takes over at a time (Blender's Animated off)", () => {
    const { p, box } = scene();
    box.tracks.x = [{ t: 0, v: 400 }, { t: 1, v: 400 + 2 * U }];
    box.physics = { ...box.physics!, start: "time", t0: 0.6 };
    bakePhysics(p, { tolerance: 0, solver: "jolt" });
    const L = p.layers.find((l) => l.id === "box") as PropLayer;
    expect(Math.abs(evalKeys(L.tracks.x, 0.3, 0) - (400 + 0.6 * U))).toBeLessThan(25);       // (its own eased keys until then)
    expect(evalKeys(L.tracks.y, 0.5, 0)).toBeCloseTo(p.groundY - 3 * U, -1);     // held up by its keys
    expect(evalKeys(L.tracks.y, 1.2, 0)).toBeGreaterThan(p.groundY - 2.5 * U);   // then it falls
    expect(evalKeys(L.tracks.x, 1.0, 0)).toBeGreaterThan(400 + 1.2 * U);          // carrying its speed on
  });
  it("the classic solver is still there", () => {
    const { p } = scene();
    const rec = bakePhysics(p, { tolerance: 0, solver: "classic" });
    expect(rec.notes.join(" ")).not.toMatch(/Jolt/);
    expect(last(p, "y")).toBeGreaterThan(p.groundY - 0.3 * U);
  });
  it("helpers have no picture in the render and draw as wireframes in the editor", () => {
    const p = newProject(); p.layers = [newHelper(p, "collider", "sphere"), newHelper(p, "field", "vortex")];
    const ops: string[] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (k === "canvas" ? { width: 100, height: 100 } : typeof k === "string" && /^(save|restore|beginPath|moveTo|lineTo|stroke|fill|arc|fillText|setLineDash)$/.test(k) ? () => ops.push(k) : undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
    const cam = { project: (q: [number, number, number]) => ({ x: q[0], y: q[1], s: 1, depth: 1000 }), pos: [0, 0, -1000], forward: [0, 0, 1], right: [1, 0, 0], down: [0, 1, 0], focal: 1000 } as never;
    const hits = drawHelpers(ctx, p, 0, cam, 1, null);
    expect(hits.length).toBe(2);
    expect(ops.filter((o) => o === "lineTo").length).toBeGreaterThan(50);
  });
});

describe("12C regressions: terrain and full-body ragdoll", () => {
  const hill = (x: number, z: number) => -0.6 * U * Math.exp(-((x * x + z * z) / (2 * (2 * U) ** 2)));   // a hill 0.6 m high round x = z = 0
  it("things land and stay on a terrain (its surface faces up), even past the mesh's edge", () => {
    const r = simulateJolt(world([ball({ pos: [0.3 * U, -3 * U, 0] }), ball({ id: "far", pos: [40 * U, -3 * U, 0] })], { t1: 3, groundAt: hill }));
    const tr = r.tracks.ball, end = tr[tr.length - 1].pos;
    expect(end[1]).toBeLessThan(hill(end[0], end[2]) + 2);                       // on (above) the hill's surface
    expect(Math.max(...tr.map((k) => k.pos[1] - hill(k.pos[0], k.pos[2])))).toBeLessThan(0.15 * U);   // never sank into it
    expect(r.tracks.far[r.tracks.far.length - 1].pos[1]).toBeGreaterThan(-0.5 * U);   // the far one still stops (the floor under it all)
    expect(r.tracks.far[r.tracks.far.length - 1].pos[1]).toBeLessThan(0.1 * U);
  });
  it("a character goes limp as a ragdoll: every part collides, nothing ends up under the ground", () => {
    const J: Record<string, [number, number, number]> = { hip: [0, -0.9 * U, 0], chest: [0, -1.25 * U, 0], neckTop: [0, -1.45 * U, 0], headC: [0, -1.65 * U, 0], elbowR: [-0.25 * U, -1.1 * U, 0], handR: [-0.35 * U, -0.85 * U, 0], elbowL: [0.25 * U, -1.1 * U, 0], handL: [0.35 * U, -0.85 * U, 0], kneeR: [-0.1 * U, -0.48 * U, 0], ankleR: [-0.1 * U, -0.06 * U, 0], kneeL: [0.1 * U, -0.48 * U, 0], ankleL: [0.1 * U, -0.06 * U, 0] };
    const lift = (t: number) => Object.fromEntries(Object.entries(J).map(([k, q]) => [k, [q[0] + t * 2 * U, q[1] - 0.8 * U, q[2]]])) as typeof J;
    const step: Body = { id: "step", name: "step", kind: "static", shape: { type: "box", h: [0.3 * U, 0.2 * U, U] }, mass: 1, bounce: 0.1, friction: 0.6, pos: [1.6 * U, -0.2 * U, 0], vel: [0, 0, 0] };
    const who: Body = { id: "rusty", name: "Rusty", kind: "dynamic", shape: { type: "capsule", r: 0.2 * U, h: 1.6 * U }, mass: 50, bounce: 0.1, friction: 0.6, pos: [0, -0.8 * U, 0], vel: [0, 0, 0],
      follow: (t) => [t * 2 * U, -0.8 * U, 0], freeAt: 0.4, rag: { at: lift, thick: { torso: 0.15 * U, limb: 0.05 * U, head: 0.16 * U } } };
    const r = simulateJolt(world([who, step], { t1: 3 }));
    const F = r.rag.rusty;
    expect(F.length).toBeGreaterThan(40);
    expect(Object.keys(F[0].J).sort()).toEqual(Object.keys(J).sort());
    const lowest = Math.max(...F.flatMap((f) => Object.values(f.J).map((q) => q[1])));
    expect(lowest).toBeLessThan(0.02 * U);                                        // no joint under the ground
    expect(r.contacts.some((c) => /rusty#/.test(c.a + c.b) && /step/.test(c.a + c.b))).toBe(true);   // a part (not a capsule) hit the step
    const last = F[F.length - 1].J, span = Math.max(...Object.values(last).map((q) => q[1])) - Math.min(...Object.values(last).map((q) => q[1]));
    expect(span).toBeLessThan(0.9 * U);                                           // lying down at the end, not standing
    // bones keep their length (the joints hold together)
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    expect(d(last.kneeR, last.ankleR)).toBeCloseTo(d(J.kneeR, J.ankleR), -1);
  });
});

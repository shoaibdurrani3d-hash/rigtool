// Phase 10D: physics engine, shards, modifiers, script syntax for physics / riders / motion, nodes
import { describe, expect, it } from "vitest";
import { simulate, simplify } from "../src/engine/physics";
import { voronoi } from "../src/story/phys";
import { parseModifiers } from "../src/story/modifiers";
import { parseRule } from "../src/story/rules";
import { parseScript } from "../src/story/script";
import { DEF, compile, connect, fromScript, makeNode, type Graph } from "../src/story/nodes";
import { drawParticles, particlesAt, FX_PRESETS } from "../src/engine/particles";

const U = 250, G = 9.8 * U;
describe("physics engine", () => {
  it("a dropped ball falls, bounces lower each time and comes to rest", () => {
    const r = simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 4, bodies: [{ id: "b", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.6, friction: 0.4, pos: [0, -500, 0], vel: [0, 0, 0] }] });
    const hits = r.contacts.filter((c) => c.b === "ground");
    expect(hits.length).toBeGreaterThan(2);
    for (let i = 1; i < hits.length; i++) expect(hits[i].speed).toBeLessThan(hits[i - 1].speed);
    expect(hits[0].t).toBeCloseTo(Math.sqrt((2 * 470) / G), 1);       // free fall time from 470 px
    expect(r.tracks.b.at(-1)!.pos[1]).toBeCloseTo(-30, 0);
  });
  it("bounces off a box and is pushed by a moving (kinematic) body", () => {
    let r = simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 1.5, bodies: [
      { id: "b", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.6, friction: 0.4, pos: [0, -200, 0], vel: [1500, -300, 0] },
      { id: "c", name: "Crate", kind: "static", shape: { type: "box", h: [100, 100, 100] }, mass: 50, bounce: 0.3, friction: 0.5, pos: [800, -100, 0], vel: [0, 0, 0] }] });
    expect(r.contacts.some((c) => c.b === "c")).toBe(true);
    expect(r.tracks.b.at(-1)!.pos[0]).toBeLessThan(700);               // came back off the crate
    r = simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 2, bodies: [
      { id: "b", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.5, friction: 0.3, pos: [0, -30, 0], vel: [0, 0, 0], sleep: true },
      { id: "car", name: "Car", kind: "kinematic", shape: { type: "box", h: [250, 150, 120] }, mass: 900, bounce: 0.2, friction: 0.5, pos: [0, 0, 0], vel: [0, 0, 0], path: (t) => [-1500 + t * 2000, -150, 0] }] });
    expect(r.tracks.b.at(-1)!.pos[0]).toBeGreaterThan(500);
  });
  it("two bodies trade momentum; same group never collides; deterministic", () => {
    const w = (group?: string) => simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 1, bodies: [
      { id: "a", name: "A", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.9, friction: 0.2, pos: [0, -30, 0], vel: [800, 0, 0], group },
      { id: "b", name: "B", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.9, friction: 0.2, pos: [400, -30, 0], vel: [0, 0, 0], group }] });
    const r = w();
    expect(r.contacts.some((c) => c.a === "a" && c.b === "b")).toBe(true);
    expect(r.tracks.b.at(-1)!.pos[0]).toBeGreaterThan(r.tracks.a.at(-1)!.pos[0]);
    expect(JSON.stringify(w())).toBe(JSON.stringify(r));
    expect(w("g").contacts.some((c) => c.b === "b")).toBe(false);
  });
  it("simplify keeps the shape with fewer keys", () => {
    const r = simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 3, bodies: [{ id: "b", name: "B", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.5, friction: 0.5, pos: [0, -400, 0], vel: [300, 0, 0] }] });
    const s = simplify(r.tracks.b);
    expect(s.length).toBeLessThan(r.tracks.b.length);
    expect(s[0]).toEqual(r.tracks.b[0]); expect(s.at(-1)).toEqual(r.tracks.b.at(-1));
  });
});

describe("shards, modifiers, rules", () => {
  it("voronoi cells cover the picture without overlap", () => {
    let seed = 3; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const cells = voronoi(200, 100, 8, rnd);
    expect(cells.length).toBeGreaterThanOrEqual(6);
    const area = (P: [number, number][]) => Math.abs(P.reduce((s, [x, y], i) => { const [x2, y2] = P[(i + 1) % P.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
    expect(cells.reduce((s, c) => s + area(c), 0)).toBeCloseTo(200 * 100, -1);
  });
  it("parses a modifier stack", () => {
    expect(parseModifiers("spin 180 + float 0.1 2, squash")).toEqual([{ name: "spin", args: ["180"] }, { name: "float", args: ["0.1", "2"] }, { name: "squash", args: [] }]);
  });
  it("rules know breaks", () => { const r = parseRule("when Crate breaks: Bo: shocked 1s", 1); expect(typeof r === "object" && r.trig.k).toBe("breaks"); });
  it("particles know when they were born (for trails)", () => {
    const ps = particlesAt(FX_PRESETS.find((p) => p.name === "Fire")!, 1);
    expect(ps.length).toBeGreaterThan(10); expect(ps.every((p) => p.b >= 0 && p.b <= 1)).toBe(true);
    expect(typeof drawParticles).toBe("function");
  });
});

describe("script and nodes", () => {
  const S = `STORY: 2
CAST:
  Bo = man (kit)
  Car = vehicle (car.svg) | size: 3m | mass: 900kg
  Crate = prop (crate.svg) | size: 0.7m | physics: dynamic | breakable: 4 | modifiers: jiggle
  Fireball = prop (ball.svg) | size: 0.2m
  Flames = effect (fire) | on: Fireball | mode: trail
SHOT 1: wide
DURATION: 4s
EVENTS:
  - 1-2s: Car drives to (5, 0, 0)
  - 2.5s: Crate push (2, 1, 0)
`;
  it("object events become timed items for objects; riders and physics options parse", () => {
    const d = parseScript(S);
    expect(d.errors).toEqual([]);
    const items = d.shots[0].items.filter((i) => i.kind === "timed");
    expect(items.map((i) => i.kind === "timed" && i.who)).toEqual(["Car", "Crate"]);
    const fl = d.objects!.find((o) => o.name === "Flames")!;
    expect(fl.opts.on).toBe("Fireball"); expect(fl.opts.mode).toBe("trail");
    expect(d.objects!.find((o) => o.name === "Crate")!.opts.breakable).toBe("4");
  });
  it("nodes: object physics widgets and Object Motion round-trip", () => {
    const g = fromScript(S), r = compile(g);
    expect(g.nodes.filter((n) => n.type === "motion").length).toBe(2);
    expect(r.text).toMatch(/Crate = prop \(crate\.svg\) \| size: 0\.7m \| physics: dynamic \| breakable: 4 \| modifiers: jiggle/);
    expect(r.text).toMatch(/Flames = effect \(fire\) \| on: Fireball \| mode: trail/);
    expect(r.text).toMatch(/EVENTS:\n  - 1-2s: Car drives to \(5, 0, 0\)\n  - 2\.5s: Crate push \(2, 1, 0\)/);
    expect(parseScript(r.text).errors).toEqual([]);
  });
  it("an Object Motion wires into a Shot's events only", () => {
    let g: Graph = { nodes: [makeNode("object", 0, 0, { name: "Car" }), makeNode("motion", 300, 0), makeNode("shot", 600, 0)], wires: [] };
    const [o, m, sh] = g.nodes;
    g = connect(g, o.id, "out", m.id, "what"); g = connect(g, m.id, "out", sh.id, "events");
    expect(g.wires.length).toBe(2);
    expect(DEF.shot.ins.find((i) => i.k === "events")!.t).toEqual(["event"]);
  });
});

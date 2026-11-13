// Phase 10E: the thrower's grace window, elastic joint settings, script syntax for cloth / joints / rule physics, nodes
import { describe, expect, it } from "vitest";
import { simulate } from "../src/engine/physics";
import { parseElastic } from "../src/story/elastic";
import { parseHit, HIT_DEFAULT } from "../src/story/hits";
import { parseScript } from "../src/story/script";
import { parseRule } from "../src/story/rules";
import { DEF, compile, connect, fromScript, makeNode, type Graph } from "../src/story/nodes";

const U = 250, G = 9.8 * U;
describe("physics", () => {
  it("what you let go of misses you only for a moment", () => {
    const world = (until: number) => simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 2, bodies: [
      { id: "me", name: "Me", kind: "kinematic", shape: { type: "capsule", r: 60, h: 400 }, mass: 70, bounce: 0.2, friction: 0.6, pos: [0, 0, 0], vel: [0, 0, 0], path: () => [0, 0, 0] },
      { id: "wall", name: "Wall", kind: "static", shape: { type: "box", h: [40, 300, 300] }, mass: 1e4, bounce: 0.8, friction: 0.1, pos: [500, -300, 0], vel: [0, 0, 0] },
      { id: "ball", name: "Ball", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 0.5, bounce: 0.8, friction: 0.1, pos: [70, -250, 0], vel: [1800, -100, 0], t0: 0, ignore: { id: "me", until } }] });
    const r = world(0.3);
    expect(r.contacts.some((c) => c.b === "wall")).toBe(true);
    expect(r.contacts.some((c) => c.b === "me")).toBe(true);            // it comes back off the wall and hits the thrower
    expect(world(99).contacts.some((c) => c.b === "me")).toBe(false);    // (with a grace window forever, it never would)
  });
  it("a flight can end (picked up again)", () => {
    const r = simulate({ gravity: G, groundY: 0, units: U, t0: 0, t1: 3, bodies: [{ id: "b", name: "B", kind: "dynamic", shape: { type: "sphere", r: 30 }, mass: 1, bounce: 0.5, friction: 0.5, pos: [0, -300, 0], vel: [0, 0, 0], t0: 0.5, t1: 1.5 }] });
    expect(r.tracks.b[0].t).toBeGreaterThanOrEqual(0.5); expect(r.tracks.b.at(-1)!.t).toBeLessThanOrEqual(1.5 + 1e-6);
  });
});

describe("elastic joints", () => {
  it("parses the styles", () => {
    expect(parseElastic("elastic 0.6")).toMatchObject({ amount: 0.6 });
    expect(parseElastic("bouncy")!.damping).toBeLessThan(parseElastic("elastic")!.damping);
    expect(parseElastic("stiff")!.freq).toBeGreaterThan(parseElastic("springy")!.freq);
    expect(parseElastic("off")).toBeNull(); expect(parseElastic(undefined)).toBeNull();
  });
});

describe("body-part hits", () => {
  it("parses the hit options", () => {
    expect(parseHit("strength 1.5 pressure 0.6 spread 0.2 arms ik legs fk ragdoll 90")).toMatchObject({ strength: 1.5, pressure: 0.6, spread: 0.2, arms: "ik", legs: "fk", ragdoll: 90 });
    expect(parseHit(undefined)).toEqual(HIT_DEFAULT);
    expect(parseHit("no ragdoll").ragdoll).toBe(Infinity);
  });
});

describe("script and nodes", () => {
  const S = `STORY: 2
MOTION: overshoot elastic 0.6
CAST:
  Rusty = man (kit) | joints: bouncy 0.8 | hit: strength 1.2 legs fk
  Bo = man (kit)
  Scarf = scarf | on: Rusty neck | length: 0.7m | width: 0.12m | color: red | wind: 0.5
  Cape = cape | on: Bo back | length: 1m
  Barrel = prop (barrel.glb) | size: 1m | breakable: 3 | pieces: 12
SHOT 1: wide
DURATION: 3s
RULES:
  - when Barrel breaks: Bo: ragdoll
  - at 1s: Barrel: breaks
`;
  it("cloth, joints and rule physics parse", () => {
    const d = parseScript(S);
    expect(d.errors).toEqual([]);
    expect(d.cast.find((c) => c.name === "Rusty")!.joints).toBe("bouncy 0.8");
    const sc = d.objects!.find((o) => o.name === "Scarf")!, cp = d.objects!.find((o) => o.name === "Cape")!;
    expect(sc.kind).toBe("cloth"); expect(sc.opts.on).toBe("Rusty neck"); expect(cp.opts.cloth_kind).toBe("cape");
    for (const r of d.shots[0].rules || []) expect(typeof parseRule(r.text, 1)).toBe("object");
  });
  it("nodes: Cloth node, joints on Character, Do: Physics choices, breaks trigger round-trip", () => {
    const g = fromScript(S), r = compile(g);
    expect(r.errors).toEqual([]);
    expect(g.nodes.filter((n) => n.type === "cloth").length).toBe(2);
    expect(g.nodes.find((n) => n.type === "character" && n.v.name === "Rusty")!.v.joints).toBe("bouncy");
    expect(r.text).toMatch(/Rusty = man \(kit\) \| joints: bouncy 0\.8 \| hit: strength 1\.2 legs fk/);
    expect(r.text).toMatch(/Scarf = scarf \| on: Rusty neck \| length: 0\.7m/);
    expect(r.text).toMatch(/when Barrel breaks: Bo: ragdoll/);
    expect(parseScript(r.text).errors).toEqual([]);
    expect(DEF.do_physics.widgets.find((w) => w.k === "what")!.options).toContain("ragdoll");
  });
  it("a Cloth node needs a character", () => {
    let g: Graph = { nodes: [makeNode("story", 0, 0), makeNode("cloth", 0, 200), makeNode("character", -300, 200, { name: "Ann" })], wires: [] };
    expect(compile(g).errors.some((e) => /not wired to a character/.test(e))).toBe(true);
    g = connect(g, g.nodes[2].id, "out", g.nodes[1].id, "who");
    expect(compile(g).text).toMatch(/Scarf = scarf \| on: Ann neck/);
  });
});

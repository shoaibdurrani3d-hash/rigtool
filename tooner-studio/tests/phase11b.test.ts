// Phase 11B: physics set up on layers and baked into keys (rigid bodies, takeover, modifiers, zones, bake options)
import { describe, expect, it } from "vitest";
import { newProject } from "../src/engine/project";
import { newPropTracks } from "../src/engine/props";
import { bakePhysics, clearBake, defaultPhysics, newModifier, newZone, zoneWeight } from "../src/engine/bake";
import { evalKeys } from "../src/engine/keys";
import type { PropLayer, Project } from "../src/engine/types";

const U = 180;
function prop(p: Project, name: string, x: number, y: number, w: number, h: number): PropLayer {
  const L: PropLayer = { id: name.toLowerCase(), kind: "prop", name, visible: true, items: [], w, h, z: 0, tracks: newPropTracks(x, y), attach: null };
  L.tracks.z = [{ t: 0, v: 0 }];
  p.layers.push(L);
  return L;
}
function world() { const p = newProject(); p.units = U; p.duration = 3; p.layers = []; return p; }

describe("zones", () => {
  it("circle, rectangle and drawn path, with a soft edge and invert", () => {
    const c = { ...newZone("circle"), x: 0.5, y: 0.5, w: 0.4, h: 0.4, falloff: 0.1 };
    expect(zoneWeight(c, 0.5, 0.5)).toBe(1);
    expect(zoneWeight(c, 0.9, 0.5)).toBe(0);
    expect(zoneWeight(c, 0.69, 0.5)).toBeGreaterThan(0); expect(zoneWeight(c, 0.69, 0.5)).toBeLessThan(1);
    expect(zoneWeight({ ...c, invert: true }, 0.9, 0.5)).toBe(1);
    const r = { ...newZone("rect"), x: 0.5, y: 0.5, w: 0.6, h: 0.2, falloff: 0.01 };
    expect(zoneWeight(r, 0.75, 0.5)).toBe(1); expect(zoneWeight(r, 0.5, 0.7)).toBe(0);
    const pth = { ...newZone("path"), points: [[0, 0], [1, 0], [0, 1]] as [number, number][], falloff: 0.01 };
    expect(zoneWeight(pth, 0.2, 0.2)).toBe(1); expect(zoneWeight(pth, 0.8, 0.8)).toBe(0);
  });
});

describe("the physics bake", () => {
  it("a dynamic ball falls on a static floor block, keyed at the rate asked, and clear puts it back", () => {
    const p = world();
    const ball = prop(p, "Ball", 600, 200, 40, 40); ball.physics = { ...defaultPhysics("prop"), collider: { shape: "sphere" }, bounce: 0.5 };
    const block = prop(p, "Block", 600, 800, 600, 100); block.physics = { ...defaultPhysics("prop"), body: "static" };
    const rec = bakePhysics(p, { every: 3, tolerance: 0 });
    const ys = ball.tracks.y;
    expect(ys.length).toBeGreaterThan(20);
    expect(Math.abs((ys[2].t - ys[1].t) * 30 - 3)).toBeLessThan(0.05);                 // a key every 3 frames
    expect(Math.max(...ys.map((k) => k.v))).toBeLessThan(800 - 50 - 20 + 2);            // rests on the block, never inside it
    expect(rec.notes.some((n) => /baked 1 bodies/.test(n))).toBe(true);
    clearBake(p);
    expect(p.layers.find((l) => l.id === "ball")!.kind === "prop" && (p.layers.find((l) => l.id === "ball") as PropLayer).tracks.y.length).toBe(1);
  });
  it("a bouncy pad (rebound 1.2) throws a ball back higher than a plain one — only in its zone", () => {
    const run = (rebound: number | null, zoneMiddle = false, x = 600) => {
      const p = world();
      const ball = prop(p, "Ball", x, 200, 40, 40); ball.physics = { ...defaultPhysics("prop"), collider: { shape: "sphere" }, bounce: 0.3 };
      const pad = prop(p, "Pad", 600, 800, 600, 60); pad.physics = { ...defaultPhysics("prop"), body: "static", modifiers: rebound ? [{ ...newModifier("bouncy"), rebound } as never] : [] };
      if (zoneMiddle && pad.physics) { const z = { ...newZone("rect"), x: 0.5, y: 0.5, w: 0.3, h: 1.4, falloff: 0.01 }; pad.physics.zones = [z]; (pad.physics.modifiers[0] as { zone?: string }).zone = z.id; }
      bakePhysics(p, { tolerance: 0 });
      const ys = ball.tracks.y.map((k) => k.v), low = ys.indexOf(Math.max(...ys));
      return { top: Math.min(...ys.slice(low)), p, pad };
    };
    const plain = run(null), bouncy = run(1.2), edge = run(1.2, true, 820), mid = run(1.2, true, 600);
    expect(bouncy.top).toBeLessThan(plain.top - 200);                                   // y down: higher = smaller
    expect(mid.top).toBeLessThan(edge.top - 150);                                       // the mat bounces, the rim does not
    expect((bouncy.pad.tracks.sy || []).length).toBeGreaterThan(2);                     // the pad squashes where it was hit
  });
  it("a keyed object follows its keys until it touches something, then flies on (takeover on contact)", () => {
    const p = world();
    const cart = prop(p, "Cart", 200, 600, 60, 60); cart.physics = { ...defaultPhysics("prop"), start: "contact", collider: { shape: "sphere" } };
    cart.tracks.x = [{ t: 0, v: 200, ease: "linear" }, { t: 2, v: 1400, ease: "linear" }];
    const wall = prop(p, "Wall", 700, 500, 40, 400); wall.physics = { ...defaultPhysics("prop"), body: "static" };
    bakePhysics(p, { tolerance: 0 });
    expect(evalKeys(cart.tracks.x, 0.3, 0)).toBeCloseTo(200 + 600 * 0.3, -1);            // still on its keys before
    expect(Math.max(...cart.tracks.x.filter((k) => k.t > 1).map((k) => k.v))).toBeLessThan(700);   // stopped by the wall, not through it
  });
  it("a breakable pane breaks into pieces when hit fast enough; the hitter goes through, keeping some speed", () => {
    const p = world();
    const ball = prop(p, "Ball", 200, 500, 40, 40); ball.physics = { ...defaultPhysics("prop"), collider: { shape: "sphere" }, vel0: [8, 1, 0] };
    const pane = prop(p, "Pane", 700, 500, 20, 300); pane.physics = { ...defaultPhysics("prop"), body: "static", modifiers: [{ ...newModifier("breakable"), strength: 3, pieces: 6, keepSpeed: 0.6 } as never] };
    pane.items = [{ kind: "image", src: "data:image/png;base64,", w: 20, h: 300, m: [1, 0, 0, 1, 0, 0] }];
    const rec = bakePhysics(p, { tolerance: 0 });
    expect(rec.notes.some((n) => /Pane breaks/.test(n))).toBe(true);
    expect(p.layers.filter((l) => /Pane piece/.test(l.name)).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...ball.tracks.x.map((k) => k.v))).toBeGreaterThan(800);              // through it
    expect(evalKeys(pane.tracks.opacity, 2.5, 1)).toBe(0);
    const strong = world();
    const b2 = prop(strong, "Ball", 200, 500, 40, 40); b2.physics = { ...defaultPhysics("prop"), collider: { shape: "sphere" }, vel0: [8, 1, 0] };
    const p2 = prop(strong, "Pane", 700, 500, 20, 300); p2.physics = { ...defaultPhysics("prop"), body: "static", modifiers: [{ ...newModifier("breakable"), strength: 30 } as never] };
    bakePhysics(strong, { tolerance: 0 });
    expect(Math.max(...b2.tracks.x.map((k) => k.v))).toBeLessThan(700);                  // too strong: it bounces back
  });
});

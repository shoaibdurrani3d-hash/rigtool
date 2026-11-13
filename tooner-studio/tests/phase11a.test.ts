// Phase 11A: objects on bones that never flip or squash, hand-offs that blend, terrain physics
import { describe, expect, it } from "vitest";
import { newProject, newCharacter, makeClip } from "../src/engine/project";
import { newPropTracks, propFrame } from "../src/engine/props";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { setTrack } from "../src/engine/tracks";
import { simulate } from "../src/engine/physics";
import type { PropLayer } from "../src/engine/types";

function scene(follow?: { rot?: "3d" | "2d" | "none"; scale?: boolean }) {
  const p = newProject();
  const c = newCharacter(p, "man");
  c.clips.push(makeClip("pose", "relaxed", 0));
  p.layers.push(c);
  const prop: PropLayer = { id: "pp", kind: "prop", name: "sign", visible: true, items: [], w: 40, h: 80, z: 0, tracks: newPropTracks(p.width / 2, p.height / 2), attach: { layer: c.id, joint: "handR", at: 1, ...(follow ? { follow } : {}) } };
  prop.tracks.ox = [{ t: 0, v: 0 }]; prop.tracks.oy = [{ t: 0, v: 0 }];
  p.layers.push(prop);
  const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
  return { p, c, prop, cam };
}
const area = (f: { ax: [number, number]; ay: [number, number] }) => f.ax[0] * f.ay[1] - f.ax[1] * f.ay[0];

describe("objects on bones (11A)", () => {
  it("an arm swung all the way up overhead: the object never mirrors (in 3D)", () => {
    const { p, prop, cam, c } = scene();
    const signs = new Set<number>();
    for (let a = -180; a <= 180; a += 3) { setTrack(c, "a0", 0, a); const f = propFrame(p, prop, 0.5, cam); if (f && Math.abs(area(f)) > 1) signs.add(Math.sign(area(f))); }
    expect(signs.size).toBe(1);
  });
  it("flat (2D) follow: never squashes, turns with the arm on screen", () => {
    const { p, prop, cam, c } = scene({ rot: "2d", scale: false });
    const sizes: number[] = [], rots: number[] = [];
    for (let a = -180; a <= 180; a += 10) { setTrack(c, "a0", 0, a); const f = propFrame(p, prop, 0.5, cam)!; sizes.push(Math.abs(area(f))); rots.push(f.rot); }
    expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.02);      // the same size whatever the arm does
    expect(new Set(rots.map((r) => Math.round(r * 10))).size).toBeGreaterThan(10);   // but it turns
  });
  it("position only: stays upright", () => {
    const { p, prop, cam, c } = scene({ rot: "none" });
    for (let a = -90; a <= 90; a += 30) { setTrack(c, "a0", 0, a); const f = propFrame(p, prop, 0.5, cam)!; expect(Math.abs(f.rot)).toBeLessThan(1e-6); }
  });
  it("a hand-off with a blend eases over (no jump at the switch, the new parent after it)", () => {
    const { p, prop, cam, c } = scene({ rot: "2d" });
    prop.parents = [{ t: 1, to: { layer: c.id, joint: "handL", at: 1, follow: { rot: "2d" }, blend: 0.4 } }];
    const at = (t: number) => propFrame(p, prop, t, cam)!;
    const before = at(1 - 1e-3), after = at(1 + 1e-3), mid = at(1.2), end = at(1.5), L = propFrame(p, prop, 1.5, cam, prop.parents[0].to)!;
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(2);
    expect(Math.hypot(end.x - L.x, end.y - L.y)).toBeLessThan(0.5);
    expect(Math.hypot(mid.x - L.x, mid.y - L.y)).toBeGreaterThan(1);
  });
});

describe("terrain physics (11A)", () => {
  it("a ball dropped on a slope bounces off it sideways and rolls down", () => {
    const U = 180, slope = 0.4;
    const groundAt = (x: number) => 1000 - slope * x;                       // y down: the ground rises to the right
    const n = Math.hypot(slope, 1);
    const r = simulate({ gravity: 9.8 * U, groundY: 1000, units: U, t0: 0, t1: 3, groundAt: (x) => groundAt(x), groundN: () => [-slope / n, -1 / n, 0], bodies: [{ id: "b", name: "B", kind: "dynamic", shape: { type: "sphere", r: 20 }, mass: 1, bounce: 0.5, friction: 0.3, pos: [500, 400, 0], vel: [0, 0, 0] }] });
    const xs = r.tracks.b.map((k) => k.pos[0]), ys = r.tracks.b.map((k) => k.pos[1]);
    expect(xs[xs.length - 1]).toBeLessThan(450);                             // went down the slope (to the left)
    ys.forEach((y, i) => expect(y + 20).toBeLessThanOrEqual(groundAt(xs[i]) + 2));   // never inside it
  });
});

// 3D-look world + Turntable: projection / picking, the world group, faces seen from the camera, lake reflections, turntable views.
import { describe, expect, it } from "vitest";
import { buildWorld, camera, clipRect, defaultWorld, newObj, pick, pt2, removeWorld, setWorld } from "../../src/world/engine";
import { turnItem } from "../../src/world/turntable";
import { emptyScene } from "../../src/core/doc";
import type { Item } from "../../src/gen/assets";

describe("World camera", () => {
  it("a ground point projects to the screen and picks back to itself", () => {
    const P = camera({ x: 0, z: -1600, h: 260, yaw: 20, pitch: 12, fov: 50 }, 1920, 1080), s = pt2(P, [300, 0, 900])!, g = pick(P, s[0], s[1])!;
    expect(g[0]).toBeCloseTo(300, 0); expect(g[1]).toBeCloseTo(900, 0);
  });
  it("clipRect keeps polygons inside the frame", () => { const q = clipRect([[-500, 10], [500, 10], [500, 50], [-500, 50]], 0, 0, 100, 100); expect(Math.min(...q.map((p) => p[0]))).toBe(0); expect(Math.max(...q.map((p) => p[0]))).toBe(100); });
});
describe("World build", () => {
  const withHouse = (yaw: number) => setWorld(emptyScene(), { ...defaultWorld(), cam: { ...defaultWorld().cam, yaw }, objs: [newObj("building", 0, 0, { opts: { w: 520, d: 460, h: 600, roof: "gable" } })] });
  const names = (s: ReturnType<typeof withHouse>) => Object.values(s.nodes).map((n) => n.name);
  it("the world is one locked group at the back; removing it leaves the scene clean", () => {
    const s = withHouse(0), g = s.nodes[s.world!.group!];
    expect(g.locked).toBe(true); expect(s.root[0]).toBe(g.id);
    expect(Object.keys(removeWorld(s).nodes).length).toBe(0);
  });
  it("the camera sees the front from the front and other walls from behind", () => {
    expect(names(withHouse(0)).filter((n) => n === "front wall").length).toBe(1);
    const back = setWorld(emptyScene(), { ...defaultWorld(), cam: { x: 0, z: 1600, h: 260, yaw: 180, pitch: 8, fov: 50 }, objs: [newObj("building", 0, 0, { opts: { w: 520, d: 460, h: 600, roof: "gable" } })] });
    expect(names(back).filter((n) => n === "front wall").length).toBe(0);
  });
  it("a lake gets depth bands and reflections of the things around it", () => {
    const lake = newObj("lake", 0, 1000, { pts: [[-800, 600], [800, 600], [900, 1400], [-900, 1400]] });
    const s = buildWorld({ ...emptyScene(), world: { ...defaultWorld(), objs: [lake, newObj("pine", 0, 1800), newObj("building", 600, 1900)] } }), n = Object.values(s.nodes).map((q) => q.name);
    expect(n.filter((x) => x === "lake depth").length).toBe(3); expect(n.some((x) => /reflection$/.test(x))).toBe(true); expect(n).toContain("ground (around the water)");
  });
});
describe("Turntable", () => {
  const face: Item = { h: 240, parts: [{ name: "head", d: "M -100 -120 L 100 -120 L 100 120 L -100 120 Z", fill: { type: "solid", color: "#f6d2ae" } }, { name: "eye", d: "M 30 -20 L 50 -20 L 50 0 L 30 0 Z", fill: { type: "solid", color: "#222222" } }] };
  it("round: the back hides the face details; a side view keeps the body", () => {
    expect(turnItem(face, 180, "round").parts.map((p) => p.name)).toEqual(["head"]);
    expect(turnItem(face, -80, "round").parts.some((p) => p.name === "head")).toBe(true);
  });
  it("box: a turned view adds a side wall", () => { expect(turnItem(face, 40, "box").parts.some((p) => p.name === "side wall")).toBe(true); });
  it("tilt: from above a box shows its top; a round body gets shorter", async () => {
    const { parseD } = await import("../../src/core/paths");
    expect(turnItem(face, 30, "box", 35).parts.some((p) => p.name === "top")).toBe(true);
    const h = (it: Item) => { const ys = it.parts.flatMap((p) => parseD(p.d!).flatMap((q) => q.nodes.map((v) => v.y))); return Math.max(...ys) - Math.min(...ys); };
    expect(h(turnItem(face, 0, "round", 40))).toBeLessThan(h(face) * 0.85);
    expect(h(turnItem(face, 0, "round", 40))).toBeGreaterThan(h(face) * 0.6);
  });
});
describe("World replace", () => {
  it("setting a new world removes the old world's shapes", () => {
    const a = setWorld(emptyScene(), { ...defaultWorld(), objs: [newObj("building", 0, 0)] }), n1 = Object.keys(a.nodes).length;
    const b = setWorld(a, { ...defaultWorld(), objs: [newObj("building", 0, 0)] });
    expect(Math.abs(Object.keys(b.nodes).length - n1)).toBeLessThan(5); expect(b.root.length).toBe(1);
  });
});

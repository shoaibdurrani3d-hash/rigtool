// Stacking order: front / forward / backward / back keep each object's place and size on screen.
import { describe, it, expect } from "vitest";
import { arrange, stackItems } from "../src/engine/arrange";
import { newProject } from "../src/engine/project";
import { propFrame } from "../src/engine/props";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { Project, PropLayer } from "../src/engine/types";

const mk = (id: string, x: number, z: number): PropLayer => ({ id, kind: "prop", name: id, visible: true, items: [{ kind: "image", src: "", w: 100, h: 100, m: [1, 0, 0, 1, 0, 0] }], w: 100, h: 100, z, billboard: false, unlit: true,
  tracks: { x: [{ t: 0, v: x }], y: [{ t: 0, v: 500 }], z: [{ t: 0, v: z }], scale: [{ t: 0, v: 1 }], opacity: [{ t: 0, v: 1 }], rot: [{ t: 0, v: 0 }], rx: [{ t: 0, v: 0 }], ry: [{ t: 0, v: 0 }] } });
function scene(): Project { const p = newProject(); p.layers = [mk("near", 700, 0), mk("mid", 900, 500), mk("far", 1100, 1200)]; return p; }
const order = (p: Project) => stackItems(p, 0).map((q) => q.id);
const screen = (p: Project, id: string) => { const cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height), f = propFrame(p, p.layers.find((l) => l.id === id) as PropLayer, 0, cam)!; return { x: f.x, y: f.y, s: f.s }; };

describe("Stacking order", () => {
  it("lists what is in front first", () => { expect(order(scene())).toEqual(["near", "mid", "far"]); });
  it("send to back puts it behind everything", () => { const p = scene(); expect(arrange(p, "near", "back", 0)).toBe(true); expect(order(p)).toEqual(["mid", "far", "near"]); });
  it("bring to front puts it in front of everything", () => { const p = scene(); expect(arrange(p, "far", "front", 0)).toBe(true); expect(order(p)).toEqual(["far", "near", "mid"]); });
  it("forward / backward swap with the neighbour only", () => {
    const p = scene(); arrange(p, "far", "forward", 0); expect(order(p)).toEqual(["near", "far", "mid"]);
    arrange(p, "near", "backward", 0); expect(order(p)).toEqual(["far", "near", "mid"]);
  });
  it("at the front or back already, there is nothing to do", () => {
    const p = scene(); expect(arrange(p, "near", "front", 0)).toBe(false); expect(arrange(p, "near", "forward", 0)).toBe(false); expect(arrange(p, "far", "back", 0)).toBe(false); expect(arrange(p, "far", "backward", 0)).toBe(false);
  });
  it("the object keeps its place and size on screen, whatever the move", () => {
    for (const act of ["front", "back", "forward", "backward"] as const) {
      const p = scene(), before = screen(p, "mid"); arrange(p, "mid", act, 0); const after = screen(p, "mid");
      expect(after.x).toBeCloseTo(before.x, 1); expect(after.y).toBeCloseTo(before.y, 1); expect(after.s * 100).toBeCloseTo(before.s * 100, 1);
    }
  });
  it("also with a turned and tilted camera", () => {
    const p = scene(); Object.assign(p.camera.base, { yaw: 22, pitch: -9, roll: 4 });
    const before = screen(p, "far"); arrange(p, "far", "front", 0); const after = screen(p, "far");
    expect(after.x).toBeCloseTo(before.x, 1); expect(after.y).toBeCloseTo(before.y, 1); expect(after.s * 100).toBeCloseTo(before.s * 100, 1);
    expect(order(p)[0]).toBe("far");
  });
  it("characters are listed (so you can see where an object sits relative to them) but never moved", () => {
    const p = scene(); const items = stackItems(p, 0); expect(items.every((q) => q.kind === "object")).toBe(true);
    expect(arrange(p, "nope", "front", 0)).toBe(false);
  });
});

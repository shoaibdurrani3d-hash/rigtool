// Phase 14F item 1: vector layers under a turned camera: no shear, parallax, overscan, no culling.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { bleedPaths, frameInLayer, importSvgLayers, shapeAt, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { newProject } from "../src/engine/project";
import { shapeScreenPaths } from "../src/engine/render";
import { makeProjector, cameraStateAt } from "../src/engine/camera";
import { rectPath } from "../src/vector/geom";
import type { ShapeLayer } from "../src/engine/types";

const SVG = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const setup = () => { const p = newProject(); return { p, layers: vectorLayersFromSvg(p, importSvgLayers(SVG, "shot-night-yard.svg"), { parallax: true }) }; };
const camAt = (p: ReturnType<typeof newProject>, yaw: number, pitch: number, roll: number) => makeProjector({ ...cameraStateAt(p.camera, 0), yaw, pitch, roll }, p.width, p.height);
const POSES: [number, number, number][] = [[0, 0, 0], [0, 0, 10], [0, 0, -10], [0, 0, 25], [0, 0, -25], [5, 0, 0], [-5, 0, 0], [0, 5, 0], [0, -5, 0], [5, 5, 10], [-5, -5, -25]];
// the layer as drawn: parallax depth, then overscan for this camera (what renderFrame does)
function drawn(l: ShapeLayer, p: ReturnType<typeof newProject>, cam: ReturnType<typeof makeProjector>) {
  let E = shapeAt(l, p, 0);
  const fr = frameInLayer(E, cam, p.width, p.height, 0); if (E.bleed && fr) E = bleedPaths(E, fr);
  return shapeScreenPaths(E, cam);
}
// is the point inside the (convex, rectangle) screen polygon of path 0 ...
const inside = (poly: { x: number; y: number }[], x: number, y: number) => {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x); if (Math.abs(c) < 1e-6) continue; const s = Math.sign(c); if (sign && s !== sign) return false; sign = s; }
  return true;
};

describe("14F camera: vector layers under a turned camera", () => {
  it("backdrop layers (background rect, sky) always cover the whole frame", () => {
    const { p, layers } = setup();
    for (const [yaw, pitch, roll] of POSES) {
      const cam = camAt(p, yaw, pitch, roll);
      for (const name of ["00-background", "01-sky-prop1"]) {
        const sp = drawn(layers.find((l) => l.name === name)!, p, cam)!;
        const poly = sp.paths[0].nodes.slice(0, 4);
        for (let gx = 0; gx <= 8; gx++) for (let gy = 0; gy <= 4; gy++) expect(inside(poly, (gx / 8) * p.width, (gy / 4) * p.height), `${name} ${yaw}/${pitch}/${roll} at ${gx},${gy}`).toBe(true);
      }
    }
  });
  it("the sky was a finite page before the overscan (it ran out when yawed 5 degrees)", () => {
    const { p, layers } = setup(), sky = layers.find((l) => l.name === "01-sky-prop1")!;
    const sp = shapeScreenPaths(shapeAt(sky, p, 0), camAt(p, 5, 0, 0))!, xs = sp.paths[0].nodes.map((n) => n.x);
    expect(Math.max(...xs)).toBeLessThan(p.width);            // without bleed: edge visible
    const ok = drawn(sky, p, camAt(p, 5, 0, 0))!, xs2 = ok.paths[0].nodes.map((n) => n.x);
    expect(Math.max(...xs2)).toBeGreaterThanOrEqual(p.width);
  });
  it("a unit square stays a square under roll, yaw and pitch (no shear / squash)", () => {
    const { p } = setup();
    const sq: ShapeLayer = { id: "sq", kind: "shape", name: "sq", visible: true, paths: [rectPath(-50, -50, 100, 100)], appearance: { items: [] }, x: 700, y: 300, z: 600, rotation: 0, scale: 1 };
    for (const [yaw, pitch, roll] of POSES) {
      const n = shapeScreenPaths(sq, camAt(p, yaw, pitch, roll))!.paths[0].nodes, d = (a: number, b: number) => Math.hypot(n[a].x - n[b].x, n[a].y - n[b].y);
      const w = d(0, 1), h = d(1, 2);
      expect(w).toBeCloseTo(h, 6); expect(d(2, 3)).toBeCloseTo(w, 6);
      const dot = (n[1].x - n[0].x) * (n[2].x - n[1].x) + (n[1].y - n[0].y) * (n[2].y - n[1].y);
      expect(dot).toBeCloseTo(0, 4);                             // right angles
    }
  });
  it("roll turns the whole frame about its centre: every layer by the same angle", () => {
    const { p, layers } = setup();
    const ang = (L: ShapeLayer, roll: number) => { const n = shapeScreenPaths(shapeAt(L, p, 0), camAt(p, 0, 0, roll))!.paths[0].nodes; return Math.atan2(n[1].y - n[0].y, n[1].x - n[0].x); };
    const rect = layers.find((l) => l.name === "05-main-shapes")!, floorless = layers.find((l) => l.name === "00-background")!;
    for (const L of [rect, floorless]) expect(ang(L, 25) - ang(L, 0)).toBeCloseTo((-25 * Math.PI) / 180, 6);
    // the point at the frame centre stays at the frame centre
    const cam = camAt(p, 0, 0, 25), c = cam.project([p.camera.base.tx, p.camera.base.ty, p.camera.base.tz])!;
    expect(c.x).toBeCloseTo(p.width / 2, 6); expect(c.y).toBeCloseTo(p.height / 2, 6);
  });
  it("a small yaw / pitch shifts layers by their depth (far moves more than near), shapes keep their proportions", () => {
    const { p, layers } = setup();
    const at = (n: string, yaw: number, pitch: number) => { const L = layers.find((l) => l.name === n)!, b = shapeScreenPaths(shapeAt(L, p, 0), camAt(p, yaw, pitch, 0))!.paths.flatMap((q) => q.nodes); return { x0: Math.min(...b.map((q) => q.x)), x1: Math.max(...b.map((q) => q.x)), y0: Math.min(...b.map((q) => q.y)), y1: Math.max(...b.map((q) => q.y)) }; };
    const far = at("03-sky-prop3", 0, 0), farY = at("03-sky-prop3", 5, 0), near = at("06-main-char-rufB", 0, 0), nearY = at("06-main-char-rufB", 5, 0);
    const dFar = Math.abs(farY.x0 - far.x0), dNear = Math.abs(nearY.x0 - near.x0);
    expect(dFar).toBeGreaterThan(20); expect(dFar).toBeGreaterThan(dNear * 0.9);
    expect((farY.x1 - farY.x0) / (farY.y1 - farY.y0)).toBeCloseTo((far.x1 - far.x0) / (far.y1 - far.y0), 6);   // not stretched (same proportions)
    expect((nearY.x1 - nearY.x0) / (nearY.y1 - nearY.y0)).toBeCloseTo((near.x1 - near.x0) / (near.y1 - near.y0), 6);
    const pt = at("04-mid-prop1", 0, 5), pt0 = at("04-mid-prop1", 0, 0);
    expect(pt.y0).not.toBeCloseTo(pt0.y0, 1);
  });
  it("nothing is culled: every layer that overlaps the frame is drawn, at any of the poses", () => {
    const { p, layers } = setup();
    for (const [yaw, pitch, roll] of POSES) {
      const cam = camAt(p, yaw, pitch, roll);
      for (const l of layers) {
        const sp = drawn(l, p, cam);
        expect(sp, `${l.name} ${yaw}/${pitch}/${roll}`).not.toBeNull();
        expect(sp!.paths.length).toBe(l.paths.length);
      }
    }
  });
  it("same picture as before when the camera is not turned (14E look kept)", () => {
    const { p, layers } = setup(), cam = camAt(p, 0, 0, 0);
    const sky = shapeScreenPaths(shapeAt(layers[1], p, 0), cam)!.paths[0].nodes;   // no overscan here: the camera is at rest
    expect(Math.min(...sky.map((n) => n.x))).toBeCloseTo(0, 3); expect(Math.max(...sky.map((n) => n.x))).toBeCloseTo(1920, 3);
    const door = shapeScreenPaths(shapeAt(layers[8], p, 0), cam)!.paths[0].nodes;
    expect(door.length).toBeGreaterThan(0);
  });
  it("bleed keeps a gradient where it was (sky colours do not stretch)", () => {
    const { layers } = setup(), sky = layers.find((l) => l.name === "01-sky-prop1")!;
    const grown = bleedPaths(sky, { x0: -2000, y0: -2000, x1: 4000, y1: 4000 });
    const g = grown.looks![grown.pathLook![0]].items[0].paint;
    expect(g.type).toBe("linear");
    if (g.type === "linear" && g.p0 && g.p1) {
      const b = { x0: Math.min(...grown.paths[0].nodes.map((n) => n.x)), x1: Math.max(...grown.paths[0].nodes.map((n) => n.x)), y0: Math.min(...grown.paths[0].nodes.map((n) => n.y)), y1: Math.max(...grown.paths[0].nodes.map((n) => n.y)) };
      const ys = [b.y0 + g.p0[1] * (b.y1 - b.y0), b.y0 + g.p1[1] * (b.y1 - b.y0)];
      const o = sky.paths[0].nodes.map((n) => n.y);
      expect(ys[0]).toBeCloseTo(Math.min(...o), 3); expect(ys[1]).toBeCloseTo(Math.max(...o), 3);   // still runs from the old top to the old bottom
    }
  });
});

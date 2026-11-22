// Phase 14F item 3: the move / rotate / scale gizmo on vector layers, with keys.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { applyShapeGizmo, importSvgLayers, setShapeValAuto, shapeAt, shapeVal, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { newProject } from "../src/engine/project";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { dragGizmo3d, gizmo3d, hitGizmo3d } from "../src/ui/gizmo3d";
import type { ShapeLayer } from "../src/engine/types";

const SVG = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const setup = () => { const p = newProject(); const layers = vectorLayersFromSvg(p, importSvgLayers(SVG, "shot-night-yard.svg"), { parallax: true }); return { p, layers, by: (n: string) => layers.find((l) => l.name === n)! }; };
const v0Of = (l: ShapeLayer, t: number) => ({ x: shapeVal(l, "x", t), y: shapeVal(l, "y", t), z: shapeVal(l, "z", t), rot: shapeVal(l, "rot", t), scale: shapeVal(l, "scale", t) });
const clone = (l: ShapeLayer): ShapeLayer => JSON.parse(JSON.stringify(l));

describe("14F gizmo on vector layers", () => {
  it("every kind of vector layer gets a gizmo at its place (background, set piece, character)", () => {
    const { p, layers } = setup(), cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    for (const l of layers) { const E = shapeAt(l, p, 0), g = gizmo3d(cam, [E.x, E.y, E.z], "move", 78); expect(g, l.name).not.toBeNull(); expect(g!.ends.x && g!.ends.y).toBeTruthy(); }
  });
  it("dragging the X arrow 100 screen px moves the layer 100 px on screen, whatever its parallax depth", () => {
    const { p, layers } = setup(), cam = makeProjector(cameraStateAt(p.camera, 0), p.width, p.height);
    for (const name of ["06-main-char-rufB", "04-mid-prop1", "01-sky-prop1"]) {
      const L = layers.find((l) => l.name === name)!, E = shapeAt(L, p, 0), g = gizmo3d(cam, [E.x, E.y, E.z], "move", 78)!;
      const ax = hitGizmo3d(g, (g.o.x + g.ends.x!.x) / 2, (g.o.y + g.ends.x!.y) / 2, 1);
      expect(ax).toBe("x");
      const v = dragGizmo3d(g, "x", g.o.x + 40, g.o.y, g.o.x + 140, g.o.y), T = clone(L), f = shapeVal(L, "scale", 0) / E.scale;
      applyShapeGizmo(T, v0Of(L, 0), f, { mode: "move", axis: "x", v }, 0, false);
      const before = cam.project([E.x, E.y, E.z])!, E2 = shapeAt(T, p, 0), after = cam.project([E2.x, E2.y, E2.z])!;
      expect(after.x - before.x, name).toBeCloseTo(100, 3); expect(after.y - before.y).toBeCloseTo(0, 3);
    }
  });
  it("Y moves up on screen, Z changes the depth, free moves along the screen, rotate turns, scale scales", () => {
    const { by } = setup(), L = by("06-main-char-rufB"), v0 = v0Of(L, 0);
    let T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "move", axis: "y", v: 40 }, 0, false); expect(T.y).toBeCloseTo(L.y - 40, 6);
    T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "move", axis: "z", v: 40 }, 0, false); expect(T.z).toBeCloseTo(L.z + 40, 6);
    T = clone(L); applyShapeGizmo(T, v0, 0.5, { mode: "move", axis: "free", v: 0, free: [20, -10] }, 0, false); expect([T.x, T.y]).toEqual([L.x + 10, L.y - 5]);
    T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "rotate", axis: "z", v: 33.33 }, 0, false); expect(T.rotation).toBeCloseTo(33.3, 6);
    T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "rotate", axis: "x", v: 20 }, 0, false); expect(T.rotation).toBe(L.rotation);   // a flat layer only turns about Z
    T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "scale", axis: "x", v: 1.5 }, 0, false); expect(T.scale).toBeCloseTo(L.scale * 1.5, 6);
    T = clone(L); applyShapeGizmo(T, v0, 1, { mode: "scale", axis: "x", v: 0.0001 }, 0, false); expect(T.scale).toBeGreaterThanOrEqual(0.02);
  });
  it("Auto-key off: the value changes, no keys. Auto-key on: a key at the playhead, and the next drag edits that key", () => {
    const { by } = setup(), L = by("06-main-char-rufB"), t = 1.5;
    let T = clone(L); applyShapeGizmo(T, v0Of(T, t), 1, { mode: "move", axis: "x", v: 50 }, t, false);
    expect(T.tracks?.x).toBeUndefined(); expect(T.x).toBeCloseTo(L.x + 50, 6);
    T = clone(L); applyShapeGizmo(T, v0Of(T, t), 1, { mode: "move", axis: "x", v: 50 }, t, true);
    expect(T.tracks!.x).toEqual([{ t, v: L.x + 50, ease: "smooth" }]); expect(T.trackAnim!.x).toBe(true); expect(T.tracks!.y).toBeUndefined();
    const k2 = clone(T); applyShapeGizmo(k2, v0Of(k2, t), 1, { mode: "move", axis: "x", v: 20 }, t, true);   // same time: edits the key, still one key
    expect(k2.tracks!.x.length).toBe(1); expect(k2.tracks!.x[0].v).toBeCloseTo(L.x + 70, 6);
    const k3 = clone(T); setShapeValAuto(k3, "x", 3, 999, false); expect(k3.tracks!.x.length).toBe(2);        // animated: a new key at another time even without auto-key
    expect(shapeVal(k3, "x", 3)).toBe(999);
  });
  it("each drag frame is applied from the values at the start of the drag (same result however many frames; the undo step itself is the viewport's commit, not tested here)", () => {
    const { by } = setup(), L = by("06-main-char-rufB"), v0 = v0Of(L, 0);
    const T = clone(L);
    for (const v of [5, 20, 60]) applyShapeGizmo(T, v0, 1, { mode: "move", axis: "x", v }, 0, true);
    expect(T.tracks!.x.length).toBe(1); expect(T.tracks!.x[0].v).toBeCloseTo(L.x + 60, 6);
  });
  it("several selected layers move together by the same amount", () => {
    const { by } = setup(), A = by("06-main-char-rufB"), B = by("05-main-shapes");
    for (const L of [A, B]) { const T = clone(L); applyShapeGizmo(T, v0Of(L, 0), 1, { mode: "move", axis: "x", v: 30 }, 0, true); expect(T.tracks!.x[0].v).toBeCloseTo(L.x + 30, 6); }
  });
});

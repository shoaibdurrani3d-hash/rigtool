// Phase 14E: an SVG imported as vector layers (one per top-level group), keyable, with shape keys.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importSvgLayers, lookRuns, saveShapeKey, setShapeVal, shapeAt, shapeKeyProblem, shapeKeyTrack, shapeVal, toggleShapeAnim, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { newProject } from "../src/engine/project";
import { newShapeLayer } from "../src/engine/shapes";
import { shapeScreenPaths } from "../src/engine/render";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { ShapeLayer } from "../src/engine/types";

const SVG = readFileSync(new URL("../examples/assets/layered-scene.svg", import.meta.url), "utf8");
const fills = (L: ShapeLayer) => (L.looks || []).map((a) => a.items.find((i) => i.kind === "fill")?.paint);
const solid = (L: ShapeLayer) => fills(L).map((p) => (p && p.type === "solid" ? p.color : p?.type));
const scene = (parallax = false) => { const p = newProject(); return { p, layers: vectorLayersFromSvg(p, importSvgLayers(SVG, "layered-scene.svg"), { parallax }) }; };
const proj = (p: ReturnType<typeof newProject>, t: number) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height);

describe("SVG as vector layers: import", () => {
  it("one layer per top-level group, named after it, back to front", () => {
    const { layers } = scene();
    expect(layers.map((l) => l.name)).toEqual(["sky", "far-mountains", "near-hills", "house", "tree", "foreground"]);
    for (const l of layers) expect(l.kind).toBe("shape");
  });
  it("every path keeps its own colour (nested groups flattened, order kept)", () => {
    const house = scene().layers.find((l) => l.name === "house")!;
    expect(solid(house)).toEqual(["#e8b07a", "#b6413f", "#6b3b2a", "#ffe08a", undefined]);   // walls, roof, door, window, fence (stroke only)
    expect(house.paths.length).toBe(house.pathLook!.length);
    const roof = house.looks![1].items.find((i) => i.kind === "stroke");
    expect(roof && roof.paint.type === "solid" && roof.paint.color).toBe("#2a1a2e");
    const fence = house.looks![4].items.find((i) => i.kind === "stroke");
    expect(fence && fence.kind === "stroke" && fence.dash.length).toBe(2);                     // dashes kept
    expect(solid(scene().layers.find((l) => l.name === "far-mountains")!)).toEqual(["#6b3f6e", "#f3d6e4"]);   // CSS class colours
  });
  it("the sky gradient and the sun's opacity are kept", () => {
    const sky = scene().layers[0];
    const g = fills(sky)[0]!;
    expect(g.type).toBe("linear");
    if (g.type === "linear") { expect(g.stops.length).toBe(4); expect(g.stops[0].c).toBe("#2b1b4a"); expect(Math.round(g.angle)).toBe(90); }
    expect(sky.looks![1].items[0].opacity).toBeCloseTo(0.95, 5);
  });
  it("loose top-level shapes go into one layer named after the file", () => {
    const svg = '<svg viewBox="0 0 100 100"><g id="back"><rect width="100" height="100" fill="#00f"/></g><circle cx="10" cy="10" r="5" fill="red"/><rect x="50" y="50" width="5" height="5" fill="#0f0"/></svg>';
    const r = importSvgLayers(svg, "props.svg");
    expect(r.groups.map((g) => g.name)).toEqual(["back", "props"]);
    expect(r.groups[1].items.length).toBe(2);
  });
  it("layers keep their places: art fills the 1920x1080 frame like a picture", () => {
    const { p, layers } = scene();
    const cam = proj(p, 0), sky = shapeScreenPaths(shapeAt(layers[0], p, 0), cam)!;
    const xs = sky.paths[0].nodes.map((n) => n.x), ys = sky.paths[0].nodes.map((n) => n.y);
    expect(Math.min(...xs)).toBeCloseTo(0, 3); expect(Math.max(...xs)).toBeCloseTo(1920, 3);
    expect(Math.min(...ys)).toBeCloseTo(0, 3); expect(Math.max(...ys)).toBeCloseTo(1080, 3);
    const house = shapeScreenPaths(shapeAt(layers[3], p, 0), cam)!;           // the door's corner stays where it was drawn
    const door = house.paths[2].nodes; expect(Math.min(...door.map((n) => n.x))).toBeCloseTo(620, 2);
  });
  it("parallax from order: sky far, foreground near; same picture at the camera's rest, different when it pans", () => {
    const { p, layers } = scene(true);
    expect(layers[0].depth).toBeCloseTo(0.1, 5); expect(layers[5].depth).toBeCloseTo(1.3, 5);
    const at = (L: ShapeLayer, t: number) => shapeScreenPaths(shapeAt(L, p, t), proj(p, t))!.paths[0].nodes[0];
    const flat = scene(false);
    expect(at(layers[3], 0).x).toBeCloseTo(shapeScreenPaths(flat.layers[3], proj(flat.p, 0))!.paths[0].nodes[0].x, 3);
    p.camera.keys.tx = [{ t: 0, v: 960 }, { t: 1, v: 1160 }];                  // pan 200 px right
    const move = (L: ShapeLayer) => at(L, 1).x - at(L, 0).x;
    expect(move(layers[0])).toBeCloseTo(-20, 1);                               // sky: x0.1
    expect(move(layers[5])).toBeCloseTo(-260, 1);                              // foreground: x1.3
    expect(shapeAt(layers[0], p, 0).z).toBeGreaterThan(shapeAt(layers[5], p, 0).z);
  });
});

describe("SVG as vector layers: animation", () => {
  it("a keyed x evaluates between keys; without a stopwatch the value is the layer's own", () => {
    const { p, layers } = scene(); const L = layers[4];
    const x0 = L.x;
    setShapeVal(L, "x", 0, x0 + 10); expect(L.x).toBe(x0 + 10); expect(L.tracks).toBeUndefined();
    toggleShapeAnim(L, "x", 0); setShapeVal(L, "x", 2, x0 + 110);
    expect(shapeVal(L, "x", 1)).toBeGreaterThan(x0 + 10); expect(shapeVal(L, "x", 1)).toBeLessThan(x0 + 110);
    expect(shapeAt(L, p, 2).x).toBeCloseTo(x0 + 110, 5);
    toggleShapeAnim(L, "opacity", 0); setShapeVal(L, "opacity", 1, 0);
    expect(shapeAt(L, p, 0.5).opacity!).toBeLessThan(1);
  });
  it("a shape key morphs the drawing by its weight track", () => {
    const { p, layers } = scene(); const L = layers[3];
    const id = saveShapeKey(L, "squash");
    const roof = L.paths[1].nodes[1], y0 = roof.y;
    L.shapeKeys![0].paths[1].nodes[1].y = y0 + 40;                              // the key: the roof's peak lower
    expect(shapeKeyProblem(L.paths, L.shapeKeys![0])).toBeNull();
    L.tracks = { [shapeKeyTrack(id)]: [{ t: 0, v: 0 }, { t: 1, v: 1 }] };
    expect(shapeAt(L, p, 0).paths[1].nodes[1].y).toBeCloseTo(y0, 5);
    expect(shapeAt(L, p, 0.5).paths[1].nodes[1].y).toBeGreaterThan(y0 + 5);
    expect(shapeAt(L, p, 1).paths[1].nodes[1].y).toBeCloseTo(y0 + 40, 5);
  });
  it("a key with other point counts is reported, and left out instead of breaking", () => {
    const { p, layers } = scene(); const L = layers[3];
    const id = saveShapeKey(L); L.shapeKeys![0].paths[0].nodes.pop();
    expect(shapeKeyProblem(L.paths, L.shapeKeys![0])).toMatch(/points/);
    L.tracks = { [shapeKeyTrack(id)]: [{ t: 0, v: 1 }] };
    expect(shapeAt(L, p, 0).paths).toEqual(L.paths);
  });
});

describe("SVG as vector layers: save / load and old projects", () => {
  it("a .tooner round trip keeps looks, keys and shape keys", () => {
    const { p, layers } = scene(true); const L = layers[3];
    toggleShapeAnim(L, "rot", 0); setShapeVal(L, "rot", 1, 30); saveShapeKey(L, "a");
    p.layers.push(...layers);
    const q = JSON.parse(JSON.stringify(p));
    const M = q.layers.find((l: ShapeLayer) => l.id === L.id) as ShapeLayer;
    expect(M.looks).toEqual(L.looks); expect(M.pathLook).toEqual(L.pathLook); expect(M.shapeKeys).toEqual(L.shapeKeys); expect(M.depth).toBe(L.depth);
    expect(shapeAt(M, q, 0.5)).toEqual(shapeAt(L, p, 0.5));
    expect(lookRuns(M, M.paths).length).toBe(5);
  });
  it("an old shape layer without the new fields is drawn exactly as before", () => {
    const p = newProject();
    const old = newShapeLayer("Old", 500, 400, 0, [{ closed: true, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 50, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 0, y: 50, ix: 0, iy: 0, ox: 0, oy: 0 }] }]);
    const loaded = JSON.parse(JSON.stringify(old)) as ShapeLayer;
    expect(shapeAt(loaded, p, 3)).toBe(loaded);                                  // untouched object
    expect(shapeScreenPaths(shapeAt(loaded, p, 3), proj(p, 3))).toEqual(shapeScreenPaths(old, proj(p, 3)));
    expect(loaded.looks).toBeUndefined();
  });
});

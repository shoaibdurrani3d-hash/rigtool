// Phase 14F item 4: split a vector layer into the parts it was imported from, and merge layers.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importSvgLayers, setShapeVal, shapeAt, toggleShapeAnim, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { canMerge, canSplit, mergeLayers, splitLayer } from "../src/engine/vectorSplit";
import { newProject } from "../src/engine/project";
import { shapeScreenPaths } from "../src/engine/render";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import type { Project, ShapeLayer } from "../src/engine/types";

const SVG = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const setup = (parallax = true) => { const p = newProject(); p.layers.push(...vectorLayersFromSvg(p, importSvgLayers(SVG, "shot-night-yard.svg"), { parallax })); return p; };
const find = (p: Project, name: string) => p.layers.find((l) => l.name === name) as ShapeLayer;
const proj = (p: Project, t: number) => makeProjector(cameraStateAt(p.camera, t), p.width, p.height);
// every path's screen nodes of a layer at t, as "x,y" strings
const screen = (L: ShapeLayer, p: Project, t: number) => shapeScreenPaths(shapeAt(L, p, t), proj(p, t))!.paths.map((q) => q.nodes.map((n) => [Math.round(n.x * 100) / 100, Math.round(n.y * 100) / 100].join(",")).join(" "));

describe("14F split / merge: import remembers the sub-groups", () => {
  it("the colonnade has 3 sub-groups (arches, columns, wall), named from the SVG; flat layers have none", () => {
    const p = setup(), col = find(p, "04-mid-prop1");
    expect(col.groupNames).toEqual(["arches", "columns", "wall"]);
    expect(col.pathGroup!.length).toBe(col.paths.length);
    expect(new Set(col.pathGroup)).toEqual(new Set([0, 1, 2]));
    expect(canSplit(col)).toBe(true);
    expect(canSplit(find(p, "00-background"))).toBe(false);
    expect(find(p, "torch-left").pathGroup).toBeUndefined();         // loose shapes only: one part
  });
});

describe("14F split", () => {
  it("3 sub-groups -> 3 layers at the same screen positions, in the same stack place", () => {
    const p = setup(), col = find(p, "04-mid-prop1"), i = p.layers.indexOf(col), n = p.layers.length;
    const before = screen(col, p, 0);
    const ids = splitLayer(p, col.id);
    expect(ids.length).toBe(3); expect(p.layers.length).toBe(n + 2);
    expect(p.layers.slice(i, i + 3).map((l) => l.id)).toEqual(ids);
    expect(p.layers.slice(i, i + 3).map((l) => l.name)).toEqual(["arches", "columns", "wall"]);
    expect(p.layers.some((l) => l.id === col.id)).toBe(false);
    const parts = ids.map((id) => p.layers.find((l) => l.id === id) as ShapeLayer);
    expect(parts.map((q) => q.paths.length).reduce((a, b) => a + b, 0)).toBe(col.paths.length);
    expect(parts.flatMap((q) => screen(q, p, 0))).toEqual(before);   // same nodes, same places (also with parallax depth)
    for (const q of parts) { expect(q.depth).toBe(col.depth); expect(canSplit(q)).toBe(false); expect(q.looks!.length).toBeGreaterThan(0); expect(q.pathLook!.every((k) => k < q.looks!.length)).toBe(true); }
    // each part's origin moved to its own middle (so its gizmo is on the part)
    expect(new Set(parts.map((q) => Math.round(q.y))).size).toBeGreaterThan(1);
  });
  it("with the camera panned / rolled the parts stay within a few px of the whole layer (each part is its own flat layer now)", () => {
    const p = setup(), col = find(p, "04-mid-prop1");
    p.camera.keys.roll = [{ t: 1, v: 10, ease: "smooth" } as never]; p.camera.keys.tx = [{ t: 1, v: p.camera.base.tx + 300, ease: "smooth" } as never];
    const before = screen(col, p, 1), ids = splitLayer(p, col.id);
    const after = ids.map((id) => screen(p.layers.find((l) => l.id === id) as ShapeLayer, p, 1)).flat();
    expect(after.length).toBe(before.length);
    after.forEach((s, i) => { const a = s.split(" ")[0].split(",").map(Number), b = before[i].split(" ")[0].split(",").map(Number); expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(3); });
  });
  it("keyframes of the original are copied to every part (x / y shifted with the part's origin)", () => {
    const p = setup(), col = find(p, "04-mid-prop1");
    toggleShapeAnim(col, "x", 0); setShapeVal(col, "x", 2, col.x + 120); toggleShapeAnim(col, "opacity", 0); setShapeVal(col, "opacity", 2, 0.5);
    const before0 = screen(col, p, 0), before2 = screen(col, p, 2), mid = screen(col, p, 1);
    const parts = splitLayer(p, col.id).map((id) => p.layers.find((l) => l.id === id) as ShapeLayer);
    for (const q of parts) { expect(q.tracks!.x.length).toBe(2); expect(q.tracks!.opacity.length).toBe(2); expect(q.trackAnim!.x).toBe(true); }
    expect(parts.flatMap((q) => screen(q, p, 0))).toEqual(before0);
    expect(parts.flatMap((q) => screen(q, p, 2))).toEqual(before2);
    expect(parts.flatMap((q) => screen(q, p, 1))).toEqual(mid);          // in between, too
    expect(shapeAt(parts[0], p, 1).opacity).toBeCloseTo(0.75, 6);
    // the originals' keys are not shared objects (editing one part does not touch the others)
    parts[0].tracks!.opacity[0].v = 0.1; expect(parts[1].tracks!.opacity[0].v).toBe(1);
  });
  it("a layer with nothing to split is left alone", () => {
    const p = setup(), n = p.layers.length;
    expect(splitLayer(p, find(p, "00-background").id)).toEqual([]); expect(p.layers.length).toBe(n);
  });
});

describe("14F merge", () => {
  it("merge selected layers into one, drawings at the same places; it can be split again", () => {
    const p = setup(false), a = find(p, "05-main-shapes"), b = find(p, "torch-left"), c = find(p, "torch-right");
    const before = [a, b, c].flatMap((l) => screen(l, p, 0)), n = p.layers.length, at = Math.min(...[a, b, c].map((l) => p.layers.indexOf(l)));
    expect(canMerge(p.layers, [a.id, b.id, c.id])).toBe(true);
    const id = mergeLayers(p, [a.id, b.id, c.id])!, M = p.layers.find((l) => l.id === id) as ShapeLayer;
    expect(p.layers.length).toBe(n - 2); expect(p.layers.indexOf(M)).toBe(at);                       // at the place of the lowest
    expect(M.paths.length).toBe(a.paths.length + b.paths.length + c.paths.length);
    expect(M.groupNames).toEqual([a.name, b.name, c.name]);
    expect(screen(M, p, 0).map((s) => s)).toEqual(before);
    const back = splitLayer(p, M.id).map((x) => p.layers.find((l) => l.id === x) as ShapeLayer);
    expect(back.map((l) => l.name)).toEqual([a.name, b.name, c.name]);
    expect(back.flatMap((l) => screen(l, p, 0))).toEqual(before);
  });
  it("layers at different parallax depths merge without moving at the camera's rest", () => {
    const p = setup(true), a = find(p, "05-main-shapes"), b = find(p, "06-main-char-rufB");
    const before = [a, b].flatMap((l) => screen(l, p, 0));
    const mid = mergeLayers(p, [a.id, b.id])!, M = p.layers.find((l) => l.id === mid) as ShapeLayer;
    expect(screen(M, p, 0).length).toBe(before.length);
    screen(M, p, 0).forEach((s, i) => { const x = s.split(" ")[0].split(",").map(Number), y = before[i].split(" ")[0].split(",").map(Number); expect(x[0]).toBeCloseTo(y[0], 1); expect(x[1]).toBeCloseTo(y[1], 1); });
  });
  it("fewer than two vector layers: nothing to merge", () => {
    const p = setup(), a = find(p, "05-main-shapes");
    expect(canMerge(p.layers, [a.id])).toBe(false); expect(mergeLayers(p, [a.id])).toBeNull();
  });
});

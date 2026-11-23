// Phase 14K item 5: which Timeline / Outliner row lights up, and which row a selection scrolls to.
import { describe, it, expect } from "vitest";
import { makeGroup, selectionState, visibleRowFor } from "../src/engine/groups";
import { newProject } from "../src/engine/project";
import type { Layer, ShapeLayer } from "../src/engine/types";

const shape = (id: string): Layer => ({ id, kind: "shape", name: id, visible: true, paths: [], appearance: { items: [] }, x: 0, y: 0, z: 0, rotation: 0, scale: 1 } as ShapeLayer);
describe("14K selection highlight / scroll target", () => {
  it("selected = 1, inside a selected group = 2 (also nested), others 0", () => {
    const p = newProject(); p.layers.push(shape("a"), shape("b"), shape("c"));
    const g = makeGroup(p, ["a", "b"], "G")!, o = makeGroup(p, [g, "c"], "O")!;
    const st = (id: string, sel: string[]) => selectionState(p, p.layers.find((l) => l.id === id)!, sel);
    expect(st("a", ["a"])).toBe(1);
    expect(st("a", [g])).toBe(2); expect(st("b", [g])).toBe(2); expect(st("c", [g])).toBe(0);
    expect(st("a", [o])).toBe(2); expect(st(g, [o])).toBe(2);
    expect(st("a", ["c", "b"])).toBe(0);
  });
  it("a layer inside a folded group scrolls to the outermost folded group's row", () => {
    const p = newProject(); p.layers.push(shape("a"), shape("b"), shape("c"));
    const g = makeGroup(p, ["a", "b"], "G")!, o = makeGroup(p, [g, "c"], "O")!;
    expect(visibleRowFor(p, "a")).toBe("a");
    (p.layers.find((l) => l.id === g) as { collapsed?: boolean }).collapsed = true; expect(visibleRowFor(p, "a")).toBe(g);
    (p.layers.find((l) => l.id === o) as { collapsed?: boolean }).collapsed = true; expect(visibleRowFor(p, "a")).toBe(o);
    expect(visibleRowFor(p, "nope")).toBe("nope");
  });
});

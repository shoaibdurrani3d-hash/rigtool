// Phase 14K item 3: marquee hit-testing.
import { describe, it, expect } from "vitest";
import { applyMarquee, boxesTouch, boxOfPoints, marqueeLayers, marqueeMode, normBox, partsInBox, segTouchesBox, type MarqueeItem } from "../src/engine/marquee";
import { makeGroup } from "../src/engine/groups";
import { newProject } from "../src/engine/project";
import type { Layer, Project, ShapeLayer } from "../src/engine/types";

const shape = (id: string): Layer => ({ id, kind: "shape", name: id, visible: true, paths: [], appearance: { items: [] }, x: 0, y: 0, z: 0, rotation: 0, scale: 1 } as ShapeLayer);
const setup = () => { const p = newProject(); p.layers.push(shape("a"), shape("b"), shape("c"), shape("d")); return p; };
const items: MarqueeItem[] = [{ id: "a", box: [0, 0, 10, 10] }, { id: "b", box: [20, 0, 30, 10] }, { id: "c", box: [0, 20, 10, 30] }, { id: "d", box: [100, 100, 110, 110] }];

describe("14K marquee", () => {
  it("boxes: normalised, touching counts (not only containing)", () => {
    expect(normBox({ x0: 5, y0: 9, x1: 1, y1: 2 })).toEqual([1, 2, 5, 9]);
    expect(boxesTouch([0, 0, 10, 10], [10, 10, 20, 20])).toBe(true);
    expect(boxesTouch([0, 0, 10, 10], [11, 0, 20, 20])).toBe(false);
    expect(boxOfPoints([{ x: 3, y: 4 }, { x: -1, y: 9 }])).toEqual([-1, 4, 3, 9]);
  });
  it("selects every layer whose bounds the box touches", () => {
    const p = setup();
    expect(marqueeLayers(p, items, [5, 5, 25, 25])).toEqual(["a", "b", "c"]);
    expect(marqueeLayers(p, items, [50, 50, 60, 60])).toEqual([]);
  });
  it("Shift adds, Alt removes, plain replaces", () => {
    expect(marqueeMode({})).toBe("set"); expect(marqueeMode({ shiftKey: true })).toBe("add"); expect(marqueeMode({ altKey: true, shiftKey: true })).toBe("remove");
    expect(applyMarquee(["d"], ["a", "b"], "set")).toEqual(["a", "b"]);
    expect(applyMarquee(["d", "a"], ["a", "b"], "add")).toEqual(["d", "a", "b"]);
    expect(applyMarquee(["d", "a", "b"], ["a", "b"], "remove")).toEqual(["d"]);
  });
  it("a group is selected as one unless entered", () => {
    const p = setup(), g = makeGroup(p, ["a", "b"], "G")!;
    expect(marqueeLayers(p, items, [0, 0, 5, 5])).toEqual([g]);               // touching one member selects the group
    expect(marqueeLayers(p, items, [0, 0, 25, 5])).toEqual([g]);              // touching both: still once
    expect(marqueeLayers(p, items, [0, 0, 25, 25])).toEqual([g, "c"]);
    expect(marqueeLayers(p, items, [0, 0, 25, 5], g)).toEqual(["a", "b"]);    // entered: members one by one
    const outer = makeGroup(p, [g, "c"], "O")!;
    expect(marqueeLayers(p, items, [0, 0, 5, 5])).toEqual([outer]);
    expect(marqueeLayers(p, items, [0, 0, 5, 5], outer)).toEqual([g]);        // entered the outer group: the inner one is a single item
    expect(marqueeLayers(p, items, [0, 0, 5, 5], g)).toEqual(["a"]);
  });
  it("locked layers / groups are skipped", () => {
    const p = setup() as Project, g = makeGroup(p, ["a", "b"], "G")!;
    p.layers.find((l) => l.id === g)!.locked = true;
    expect(marqueeLayers(p, items, [0, 0, 25, 25])).toEqual(["c"]);
    p.layers.find((l) => l.id === "c")!.locked = true;
    expect(marqueeLayers(p, items, [0, 0, 25, 25])).toEqual([]);
  });
  it("rig / character parts: the parts whose bones the box touches", () => {
    const P = (x: number, y: number) => ({ x, y, s: 1, depth: 1 });
    const J = { neck: P(0, 0), headTop: P(0, -40), hip: P(0, 100), chest: P(0, 20), hipR: P(10, 100), kneeR: P(10, 160), ankleR: P(10, 220) } as never;
    expect(segTouchesBox({ x: 0, y: 0 }, { x: 100, y: 0 }, [40, -5, 60, 5])).toBe(true);
    expect(segTouchesBox({ x: 0, y: 0 }, { x: 100, y: 0 }, [40, 5, 60, 15])).toBe(false);
    const got = partsInBox(J, true, [-20, -50, 20, -10]);
    expect(got).toContain("head"); expect(got).not.toContain("legR_lo");
    expect(partsInBox(J, true, [0, 150, 30, 200])).toContain("legR_lo");
  });
});

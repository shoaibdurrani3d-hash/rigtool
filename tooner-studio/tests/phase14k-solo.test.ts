// Phase 14K item 4: solo logic (not saved, restores, several, groups, attached objects, export ignores it by default).
import { describe, it, expect } from "vitest";
import { applySolo, soloShown, soloVisible, toggleSolo } from "../src/engine/solo";
import { makeGroup } from "../src/engine/groups";
import { newProject } from "../src/engine/project";
import type { Layer, Project, ShapeLayer } from "../src/engine/types";

const shape = (id: string, visible = true): Layer => ({ id, kind: "shape", name: id, visible, paths: [], appearance: { items: [] }, x: 0, y: 0, z: 0, rotation: 0, scale: 1 } as ShapeLayer);
const setup = () => {
  const p = newProject(); p.layers.push(shape("a"), shape("b"), shape("c"), shape("hid", false));
  p.layers.push({ id: "char", kind: "character", name: "char", visible: true } as unknown as Layer, { id: "kit", kind: "facekit", name: "kit", visible: true, attach: { layer: "char" } } as unknown as Layer, { id: "sun", kind: "light", name: "sun", visible: true } as unknown as Layer);
  return p;
};
const vis = (p: Project) => p.layers.filter((l) => l.visible).map((l) => l.id);

describe("14K solo", () => {
  it("no solo: the same project object", () => { const p = setup(); expect(applySolo(p, [])).toBe(p); expect(applySolo(p, ["gone"])).toBe(p); });
  it("hides everything not soloed in the shown copy only; the saved flags are untouched; un-solo restores", () => {
    const p = setup(), before = JSON.stringify(p), s = toggleSolo([], "a");
    expect(vis(applySolo(p, s))).toEqual(["a", "sun"]);             // lights stay (they are not objects in the picture)
    expect(JSON.stringify(p)).toBe(before);                          // the project is not changed
    expect(vis(applySolo(p, toggleSolo(s, "a")))).toEqual(vis(p));  // un-solo: everything back
  });
  it("several can be soloed; a hidden (eye off) layer stays hidden even when soloed", () => {
    const p = setup();
    expect(vis(applySolo(p, ["a", "c", "hid"]))).toEqual(["a", "c", "sun"]);
    expect(toggleSolo(["a", "c"], "b")).toEqual(["a", "c", "b"]);
  });
  it("a soloed group shows everything inside (nested too)", () => {
    const p = setup(), g = makeGroup(p, ["a", "b"], "G")!, o = makeGroup(p, [g, "c"], "O")!;
    expect([...soloShown(p, [g])].sort()).toEqual([g, "a", "b"].sort());
    expect(vis(applySolo(p, [o])).filter((i) => ["a", "b", "c", "char", "kit"].includes(i))).toEqual(["a", "b", "c"]);
    expect(soloVisible(p, p.layers.find((l) => l.id === "b")!, [g])).toBe(true);
    expect(soloVisible(p, p.layers.find((l) => l.id === "c")!, [g])).toBe(false);
  });
  it("a soloed character brings what is attached to it (face kit); a soloed face keeps its character", () => {
    const p = setup();
    expect(vis(applySolo(p, ["char"]))).toEqual(["char", "kit", "sun"]);
    expect(vis(applySolo(p, ["kit"]))).toEqual(["char", "kit", "sun"]);
  });
  it("export ignores solo unless asked: the project passed through unchanged is the saved one", () => {
    const p = setup(); applySolo(p, ["a"]);
    expect(vis(p)).toEqual(["a", "b", "c", "char", "kit", "sun"]);
  });
});

// P6 layer order keys (CTA Motion Key Editor › Layer): a group's children order as a hold-keyed value
import { describe, expect, it } from "vitest";
import { ORDER, getProp, holdAt, orderedChildren, poseNode, setKey, setProp } from "../../src/core/anim";
import type { GroupNode, Scene } from "../../src/core/types";

const group = (children: string[]): GroupNode => ({ id: "g", name: "G", kind: "group", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children } as unknown as GroupNode);
describe("layer order keys", () => {
  it("reads and sets a group's order; unknown ids are skipped, unnamed children stay in front", () => {
    const g = group(["a", "b", "c"]);
    expect(getProp(g, ORDER)).toBe("a,b,c");
    expect((setProp(g, ORDER, "c,a,b") as GroupNode).children).toEqual(["c", "a", "b"]);
    expect(orderedChildren(["a", "b", "c"], "b,gone")).toEqual(["b", "a", "c"]);      // "gone" was deleted; a and c were not named: they stay on top, in their order
    expect(setProp(g, ORDER, "a,b,c")).toBe(g);      // the same order = the same node object
    expect(setProp(g, ORDER, "")).toBe(g);
  });
  it("holds between keys: the order jumps at a key", () => {
    let s = { nodes: { g: group(["a", "b"]) }, root: ["g"], anim: { fps: 24, frames: 60, tracks: {} } } as unknown as Scene;
    s = setKey(s, "g", ORDER, 0, "a,b"); s = setKey(s, "g", ORDER, 30, "b,a");
    const keys = s.anim!.tracks.g[ORDER];
    expect(keys.every((k) => k.o === "hold")).toBe(true);
    expect(holdAt(keys, 29)).toBe("a,b"); expect(holdAt(keys, 30)).toBe("b,a");
    const at = (f: number) => (poseNode(s, s.nodes.g, f) as GroupNode).children.join(",");
    expect([at(0), at(15), at(29.9), at(30), at(59)]).toEqual(["a,b", "a,b", "a,b", "b,a", "b,a"]);
  });
});

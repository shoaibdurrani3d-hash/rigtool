import { describe, expect, it } from "vitest";
import { leftOver, unsaved, whenAgo, type Kept } from "../../src/ui/recover";
import { newDoc } from "../../src/core/doc";

const K = (id: string, at: number, n = 1): Kept => ({ id, at, build: "b", files: Array.from({ length: n }, () => ({ doc: newDoc(), fileName: null })) });
describe("work kept for a crash", () => {
  it("offers only what no open window holds, newest first", () => {
    expect(leftOver([K("a", 1), K("b", 5), K("c", 9), K("me", 10), K("empty", 11, 0)], ["c"], "me").map((k) => k.id)).toEqual(["b", "a"]);
  });
  it("keeps the unsaved files that hold something", () => {
    const d = newDoc(), full = { ...d, scene: { ...d.scene, nodes: { x: {} as never } } };
    expect(unsaved([{ doc: d, dirty: true, fileName: null }, { doc: full, dirty: false, fileName: "a" }, { doc: full, dirty: true, fileName: "b" }]).map((f) => f.fileName)).toEqual(["b"]);
  });
  it("says when", () => { expect(whenAgo(2e4)).toBe("less than a minute ago"); expect(whenAgo(6e4)).toBe("1 minute ago"); expect(whenAgo(5 * 36e5)).toBe("5 hours ago"); expect(whenAgo(3 * 864e5)).toBe("3 days ago"); });
});

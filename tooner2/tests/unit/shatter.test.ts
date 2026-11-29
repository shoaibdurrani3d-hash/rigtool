// Phase 5: Shatter cells / pieces, point jiggle, generator far / near + path clusters + shadow onto
import { describe, expect, it } from "vitest";
import { area, shatterCells, shatterPieces } from "../../src/core/shatter";
import { addNodes, emptyScene, makeShape } from "../../src/core/doc";
import { newMod } from "../../src/core/mods";
import { deformShape } from "../../src/core/deform";
import { newAnim, setKey } from "../../src/core/anim";
import { geomBox } from "../../src/core/geom";
import { addGenerator, defaultSpec, instances } from "../../src/gen/generate";
import type { ShapeNode } from "../../src/core/types";

const B = { x0: -200, y0: -100, x1: 200, y1: 100 };
describe("shatter", () => {
  it("every style cuts the box into pieces that cover it", () => {
    for (const style of ["shards", "voronoi", "chunks", "bricks", "splinters", "dust"]) {
      const cells = shatterCells(B, { style, pieces: 16, seed: 3, sizeVar: 0.6 });
      expect(cells.length, style).toBeGreaterThan(3);
      const tot = cells.reduce((a, c) => a + Math.abs(area(c)), 0); expect(Math.abs(tot - 400 * 200) / (400 * 200), style).toBeLessThan(0.08);
    }
  });
  it("mix splits some cells again; dust makes many small ones", () => {
    const a = shatterCells(B, { style: "voronoi", pieces: 10, seed: 1 }).length, b = shatterCells(B, { style: "voronoi", pieces: 10, seed: 1, mix: 1, mixStyle: "dust" }).length;
    expect(b).toBeGreaterThan(a * 2); expect(shatterCells(B, { style: "dust", pieces: 10, seed: 1 }).length).toBeGreaterThan(20);
  });
  it("pieces: none before the frame, then they fly apart, fall and fade", () => {
    const p = { at: 10, style: "voronoi", pieces: 12, power: 800, gravity: 1, life: 20, fade: 10, seed: 4 }, W: [number, number, number, number, number, number] = [1, 0, 0, 1, 960, 500];
    expect(shatterPieces(B, p, 9, 24, W)).toBeNull();
    const p0 = shatterPieces(B, p, 10, 24, W)!, p1 = shatterPieces(B, p, 22, 24, W)!;
    const moved = p1.map((q, i) => Math.hypot(q.T[4] - p0[i].T[4], q.T[5] - p0[i].T[5]));
    expect(Math.min(...moved)).toBeGreaterThan(20);
    const late = shatterPieces(B, p, 10 + 20 * 1 + 12, 24, W)!; expect(late.every((q) => q.op < 1)).toBe(true); expect(late.some((q) => q.op === 0)).toBe(true);
  });
});
describe("point jiggle", () => {
  it("a keyed move makes the far side of the outline lag behind (pinned base stays)", () => {
    const n = makeShape({ type: "rect", w: 100, h: 200 }, 300, 500, "#f00", "J") as ShapeNode; let s = addNodes(emptyScene(), [n]); s = { ...s, anim: newAnim() };
    s = setKey(s, n.id, "t.x", 0, 300); s = setKey(s, n.id, "t.x", 10, 900);
    const m = { ...newMod("jiggle", [n.id]), p: { amount: 1.5, stiffness: 60, damping: 3, pin: "bottom", lag: 0 } };
    const out = deformShape({ ...s, mods: [m] }, n, [{ m, target: n.id, i: 0 }], 12 / 24)!;
    const b = geomBox(out.geom); expect(b.x1 - b.x0).toBeGreaterThan(105);      // the top swings out sideways
  });
});
describe("generators phase 5", () => {
  it("far / near for brush items: higher = smaller + deeper", () => {
    const spec = { ...defaultSpec("pine", "brush"), points: [{ x: 300, y: 300, s: 1, seed: 1 }, { x: 600, y: 900, s: 1, seed: 2 }], variation: 0, opts: { farNear: true, persp: 0.4, nearSize: 1.2 }, depthFar: 0.6, depthNear: 1.1 };
    const it = instances(spec as never); const top = it.find((q) => q.y === 300)!, bot = it.find((q) => q.y === 900)!;
    expect(top.s).toBeLessThan(bot.s * 0.5); expect(top.depth).toBeCloseTo(0.6); expect(bot.depth).toBeCloseTo(1.1);
  });
  it("shadow onto: the cast shadow node gets a mask of that object; size makes it longer", () => {
    const table = makeShape({ type: "rect", w: 600, h: 40 }, 960, 700, "#864", "Table"); let s = addNodes(emptyScene(), [table]);
    const spec = { ...defaultSpec("bench", "single"), points: [{ x: 960, y: 680, s: 1, seed: 1 }], shadow: { type: "soft", angle: 30, length: 0.8, color: "#000000", opacity: 0.5, fade: false, multiply: false, fromLight: false, onto: table.id, size: 1.5 } };
    const r = addGenerator(s, spec as never); s = r.scene;
    const sh = Object.values(s.nodes).find((n) => n.name.endsWith("cast shadow"))!;
    expect((sh.extra as { mask?: { id: string } }).mask!.id).toBe(table.id); expect((sh.extra as { sh: number[] }).sh[1]).toBeCloseTo(1.2);
  });
});

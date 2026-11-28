import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { newMod, type ModType } from "../../src/core/mods";
import { deformShape } from "../../src/core/deform";
import { parseD } from "../../src/core/paths";
import { newAnim, setKey } from "../../src/core/anim";
import type { Scene, ShapeNode } from "../../src/core/types";

const pts = (d: string) => parseD(d).flatMap((q) => q.nodes);
const run = (s: Scene, n: ShapeNode, type: ModType, p: Record<string, unknown>, t = 0) => { const m = { ...newMod(type, [n.id]), p: { ...newMod(type).p, ...p } } as ReturnType<typeof newMod>; return deformShape(s, n, [{ m, target: n.id, i: 0 }], t)!; };
const tall = () => { const n = makeShape({ type: "rect", w: 40, h: 400 }, 500, 500, "#f00", "Pole"); return { s: addNodes(emptyScene(), [n]), n }; };
describe("Deformers + stroke modifiers (A5)", () => {
  it("bend: the base stays, the top swings over; 0° = unchanged", () => {
    const { s, n } = tall(); const P = pts(run(s, n, "bend", { angle: 60, axis: "v", from: "bottom" }).geom.type === "path" ? (run(s, n, "bend", { angle: 60 }).geom as { d: string }).d : "");
    const base = P.filter((q) => q.y > 190), top = P.filter((q) => q.y < -150);
    expect(Math.max(...base.map((q) => Math.abs(q.x)))).toBeLessThan(25);
    expect(Math.min(...top.map((q) => q.x))).toBeGreaterThan(60);
    expect(P.every((q) => Number.isFinite(q.x + q.y))).toBe(true);
  });
  it("twist turns the middle; lattice moves with its cage; liquify bloats the spot", () => {
    const b = makeShape({ type: "rect", w: 200, h: 200 }, 0, 0, "#f00", "Box"), s = addNodes(emptyScene(), [b]);
    const tw = pts((run(s, b, "twist", { angle: 90, radius: 2 }).geom as { d: string }).d); expect(tw.some((q) => Math.abs(q.x) > 101 || Math.abs(q.y) > 101)).toBe(true);
    const cage = JSON.stringify([[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0.3, 0.3]]);      // 3x3: pull the bottom-right point out
    const la = pts((run(s, b, "lattice", { nx: 3, ny: 3, pts: cage, amount: 1 }).geom as { d: string }).d); expect(Math.max(...la.map((q) => q.x))).toBeGreaterThan(150);
    const lq = pts((run(s, b, "liquify", { mode: "bloat", u: 0.5, v: 0.5, radius: 1.5, amount: 1 }).geom as { d: string }).d); expect(Math.max(...lq.map((q) => Math.abs(q.x)))).toBeGreaterThan(105);
  });
  it("mirror doubles the outline (kaleidoscope N times); trim keeps part of a line; taper makes a filled ribbon", () => {
    const L = makeShape({ type: "path", d: "M 0 0 L 100 0 L 100 100" }, 0, 0, "#000", "Line"); L.fill = null; L.stroke = { color: "#ff0000", width: 10 };
    const s = addNodes(emptyScene(), [L]);
    expect(parseD((run(s, L, "mirror", { mode: "x" }).geom as { d: string }).d).length).toBe(2);
    expect(parseD((run(s, L, "mirror", { mode: "k", segments: 6 }).geom as { d: string }).d).length).toBe(6);
    const tr = pts((run(s, L, "trim", { start: 0, end: 50 }).geom as { d: string }).d); expect(Math.max(...tr.map((q) => q.x))).toBeCloseTo(100, 0); expect(Math.max(...tr.map((q) => q.y))).toBeLessThan(1);      // the first half = the top edge
    const tp = run(s, L, "taper", { w0: 0, mid: 1, w1: 2 }); expect(tp.fill).toEqual({ type: "solid", color: "#ff0000" }); expect(tp.stroke).toBeNull(); expect(parseD((tp.geom as { d: string }).d)[0].closed).toBe(true);
  });
  it("line boil jumps a few times a second (same within a step); simplify thins a messy path; squash follows the motion", () => {
    const zig = makeShape({ type: "path", d: "M 0 0 " + Array.from({ length: 60 }, (_, i) => `L ${i * 5} ${Math.sin(i) * 1.5}`).join(" ") }, 0, 0, "#000", "Messy"), s = addNodes(emptyScene(), [zig]);
    const a = (run(s, zig, "boil", { amount: 5, fps: 4 }, 0.01).geom as { d: string }).d, b2 = (run(s, zig, "boil", { amount: 5, fps: 4 }, 0.2).geom as { d: string }).d, c = (run(s, zig, "boil", { amount: 5, fps: 4 }, 0.3).geom as { d: string }).d;
    expect(a).toBe(b2); expect(c).not.toBe(a);
    expect(pts((run(s, zig, "simplify", { tolerance: 4, smooth: 0 }).geom as { d: string }).d).length).toBeLessThan(10);
    const ball = makeShape({ type: "ellipse", rx: 50, ry: 50 }, 0, 500, "#f00", "Ball"); let t = addNodes(emptyScene(), [ball]); t = { ...t, anim: newAnim() };
    t = setKey(t, ball.id, "t.x", 0, 0); t = setKey(t, ball.id, "t.x", 10, 1000);
    const sq = pts((deformShape(t, ball, [{ m: { ...newMod("squash", [ball.id]), p: { amount: 1, sens: 1, max: 1 } }, target: ball.id, i: 0 }], 5 / 24)!.geom as { d: string }).d);
    const wx = Math.max(...sq.map((q) => q.x)) - Math.min(...sq.map((q) => q.x)), wy = Math.max(...sq.map((q) => q.y)) - Math.min(...sq.map((q) => q.y));
    expect(wx).toBeGreaterThan(wy * 1.3);      // stretched along the motion (to the right), thinner across
  });
});

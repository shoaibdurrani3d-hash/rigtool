import { describe, expect, it } from "vitest";
import { ringPath, trace, tracedSvg, type Img } from "../../src/core/trace";
import { parseD } from "../../src/core/paths";
import { cubicAt } from "../../src/core/geom";

const pic = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): Img => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x + 0.5, y + 0.5), (y * w + x) * 4); return { w, h, data }; };
// anti-aliased: 4 x 4 samples per pixel
const aa = (w: number, h: number, f: (x: number, y: number) => [number, number, number]) => pic(w, h, (x, y) => { const c = [0, 0, 0]; for (let i = 0; i < 16; i++) { const q = f(x - 0.375 + (i % 4) * 0.25, y - 0.375 + (i >> 2) * 0.25); q.forEach((v, k) => { c[k] += v / 16; }); } return [c[0], c[1], c[2], 255]; });
const box = (d: string) => { const n = parseD(d).flatMap((s) => s.nodes.flatMap((a, i) => { const b = s.nodes[(i + 1) % s.nodes.length]; return Array.from({ length: 21 }, (_, k) => { const [x, y] = cubicAt([a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y], k / 20); return { x, y }; }); })); return [Math.min(...n.map((q) => q.x)), Math.min(...n.map((q) => q.y)), Math.max(...n.map((q) => q.x)), Math.max(...n.map((q) => q.y))]; };
describe("picture to shapes (H2)", () => {
  it("a square and a disc: exact places, sharp corners, hardly any points, no edge colours", () => {
    const t = trace(aa(120, 80, (x, y) => (x > 10 && x < 50 && y > 10 && y < 50 ? [220, 40, 60] : Math.hypot(x - 85, y - 40) < 25 ? [40, 90, 210] : [255, 255, 255])), { colors: 8 });
    expect(t.colors.length).toBe(3); expect(t.shapes.length).toBe(3); const sq = t.shapes.find((q) => q.fill === "#dc283c")!, di = t.shapes.find((q) => q.fill === "#285ad2")!; box(sq.d).forEach((v, i) => expect(Math.abs(v - [10, 10, 50, 50][i])).toBeLessThan(0.8)); expect(parseD(sq.d)[0].nodes.length).toBe(4); box(di.d).forEach((v, i) => expect(Math.abs(v - [60, 15, 110, 65][i])).toBeLessThan(1)); expect(parseD(di.d)[0].nodes.length).toBeLessThan(10); expect(Math.abs(di.area - Math.PI * 625)).toBeLessThan(60);
  });
  it("the big area runs on under the small one; a hole that is see-through stays a hole", () => {
    const t = trace(pic(90, 60, (x, y) => (Math.hypot(x - 25, y - 30) < 8 ? [20, 20, 20, 255] : Math.hypot(x - 65, y - 30) < 10 ? [0, 0, 0, 0] : [240, 200, 60, 255])), { colors: 4 }), big = t.shapes[0]; expect(big.fill).toBe("#f0c83c"); expect(parseD(big.d).length).toBe(2); expect(Math.abs(big.area - (5400 - Math.PI * 100))).toBeLessThan(60); expect(t.shapes[1].fill).toBe("#141414");
  });
  it("specks go, thin lines stay when the picture is read finer; the background can be left out", () => {
    const im = pic(100, 60, (x, y) => (Math.abs(x - 20.5) < 1 && Math.abs(y - 20.5) < 1 ? [0, 0, 0, 255] : Math.abs(y - 40) < 2.1 && x > 10 && x < 90 ? [30, 30, 30, 255] : [250, 250, 250, 255])), a = trace(im, { colors: 3, speck: 10 }); expect(a.shapes.length).toBe(2); const b = trace(im, { colors: 3, speck: 10, bg: true }); expect(b.shapes.length).toBe(1); expect(b.shapes[0].fill).toBe("#1e1e1e"); expect(trace(pic(20, 20, () => [0, 0, 0, 0])).shapes).toEqual([]);
  });
  it("is valid SVG; the same picture gives the same shapes; a finer copy gives the size of the real picture", () => { const f = (k: number) => aa(60 * k, 40 * k, (x, y) => (Math.hypot(x / k - 30, y / k - 20) < 12 ? [200, 60, 60] : [240, 240, 230])), a = trace(f(1)), b = trace(f(3), {}, 3); expect(tracedSvg(a)).toBe(tracedSvg(trace(f(1)))); expect(tracedSvg(a)).toMatch(/^<svg [^>]*viewBox="0 0 60 40">(<path [^>]*\/>)+<\/svg>$/); expect(b.w).toBeCloseTo(60); box(b.shapes[1].d).forEach((v, i) => expect(Math.abs(v - [18, 8, 42, 32][i])).toBeLessThan(0.6)); });
  it("a ring with one corner (a drop) is not taken for a line", () => { const P: [number, number][] = Array.from({ length: 80 }, (_, i) => { const a = (i / 80) * Math.PI * 2, r = 20 * Math.sin(a / 2); return [40 + r * Math.cos(a) * 1.2, 40 + r * Math.sin(a)]; }); expect(parseD(ringPath(P, { corner: 48, tol: 0.7, smooth: 0 }).d)[0].nodes.length).toBeGreaterThan(2); });
});

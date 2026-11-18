// Phase 14C: manual cut-out pixel work.
import { describe, it, expect } from "vitest";
import { extractCut, featherMask, fillHole, growMask, maskArea, maskFromAlpha, splitPicture, type Pix } from "../src/engine/cutout";

const W = 40, H = 30;
const solid = (r: number, g: number, b: number): Pix => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; } return { data: d, width: W, height: H }; };
const rect = (x0: number, y0: number, x1: number, y1: number) => { const m = new Uint8Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 255; return m; };
const px = (p: Pix, x: number, y: number) => Array.from(p.data.slice((y * W + x) * 4, (y * W + x) * 4 + 4));

describe("Phase 14C: cut-out", () => {
  it("maskFromAlpha thresholds a drawn selection", () => {
    const d = new Uint8ClampedArray(W * H * 4); d[3] = 255; d[7] = 30;
    const m = maskFromAlpha({ data: d, width: W, height: H });
    expect(m[0]).toBe(255); expect(m[1]).toBe(0); expect(maskArea(m)).toBe(1);
  });
  it("grow widens by whole pixels, shrink narrows, 0 is a copy", () => {
    const m = rect(10, 10, 20, 20);
    expect(maskArea(growMask(m, W, H, 2))).toBe(14 * 14);
    expect(maskArea(growMask(m, W, H, -2))).toBe(6 * 6);
    expect(maskArea(growMask(m, W, H, 0))).toBe(100);
  });
  it("feather keeps the middle solid and softens the edge", () => {
    const f = featherMask(rect(10, 8, 30, 22), W, H, 2);
    expect(f[15 * W + 20]).toBe(255);
    expect(f[15 * W + 9]).toBeGreaterThan(0); expect(f[15 * W + 9]).toBeLessThan(255);
    expect(f[0]).toBe(0);
  });
  it("the cut keeps the picture's colour inside, and is empty outside", () => {
    const src = solid(200, 50, 20), alpha = Uint8ClampedArray.from(rect(5, 5, 15, 15));
    const cut = extractCut(src, alpha);
    expect(px(cut, 10, 10)).toEqual([200, 50, 20, 255]); expect(px(cut, 20, 20)).toEqual([0, 0, 0, 0]);
  });
  it("the hole is filled from around it, not left as the cut colour", () => {
    // sky blue picture with a red blob: after the cut the blob's place is blue
    const src = solid(80, 160, 240); for (let y = 10; y < 20; y++) for (let x = 15; x < 25; x++) { const i = (y * W + x) * 4; src.data[i] = 255; src.data[i + 1] = 0; src.data[i + 2] = 0; }
    const out = fillHole(src, rect(15, 10, 25, 20));
    for (const [x, y] of [[15, 10], [20, 15], [24, 19]]) { const [r, g, b] = px(out, x, y); expect(Math.abs(r - 80)).toBeLessThan(3); expect(Math.abs(g - 160)).toBeLessThan(3); expect(Math.abs(b - 240)).toBeLessThan(3); }
    expect(px(out, 2, 2)).toEqual([80, 160, 240, 255]);    // outside untouched
  });
  it("a gradient is continued into the hole", () => {
    const src = solid(0, 0, 0); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) src.data[(y * W + x) * 4] = x * 6;
    const out = fillHole(src, rect(15, 10, 25, 20));
    expect(px(out, 20, 15)[0]).toBeGreaterThan(80); expect(px(out, 20, 15)[0]).toBeLessThan(160);
  });
  it("an empty or total selection changes nothing / does not hang", () => {
    const src = solid(1, 2, 3);
    expect(fillHole(src, new Uint8Array(W * H)).data).toEqual(src.data);
    expect(fillHole(src, new Uint8Array(W * H).fill(255)).data).toEqual(src.data);
  });
  it("splitPicture gives a same-size cut and background", () => {
    const src = solid(10, 20, 30), sel = rect(10, 10, 20, 20), r = splitPicture(src, sel, { grow: 2, feather: 1, smooth: 0 });
    expect(r.cut.width).toBe(W); expect(r.background.height).toBe(H);
    expect(px(r.cut, 15, 15)[3]).toBe(255); expect(px(r.cut, 0, 0)[3]).toBe(0);
    expect(maskArea(r.hole)).toBe(14 * 14);
  });
});

describe("Phase 14C: cut-out speed", () => {
  it("fills a big hole in a 2K picture quickly", () => {
    const w = 2048, h = 1152, d = new Uint8ClampedArray(w * h * 4).fill(180), hole = new Uint8Array(w * h);
    for (let y = 300; y < 1000; y++) for (let x = 600; x < 1300; x++) hole[y * w + x] = 255;
    const t0 = performance.now();
    const r = splitPicture({ data: d, width: w, height: h }, hole, { grow: 3, feather: 2 });
    const ms = performance.now() - t0;
    expect(r.background.data[(600 * w + 900) * 4]).toBeGreaterThan(170);
    console.log("2K split ms", Math.round(ms));
    expect(ms).toBeLessThan(8000);
  });
});

import { fillStretch } from "../src/engine/cutout";
describe("Phase 14C: stretch fill", () => {
  it("sideways keeps horizontal bands: a sky gradient + a hill line cross the hole unchanged", () => {
    const src = solid(0, 0, 0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, hill = y >= 20; src.data[i] = hill ? 30 : 80 + y * 4; src.data[i + 1] = hill ? 150 : 150; src.data[i + 2] = hill ? 40 : 240; }
    const out = fillStretch(src, rect(15, 5, 25, 28), "x", 0);
    for (let y = 5; y < 28; y++) for (const x of [15, 20, 24]) { const a = px(out, x, y), b = px(src, 2, y); expect(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])).toBeLessThanOrEqual(3); }
  });
  it("vertical keeps vertical bands", () => {
    const src = solid(0, 0, 0); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) src.data[(y * W + x) * 4] = x * 6;
    const out = fillStretch(src, rect(15, 5, 25, 25), "y", 0);
    expect(px(out, 20, 15)[0]).toBe(120);
  });
  it("a hole touching the edge copies from the one side that exists; a fully hidden row copies a neighbour row", () => {
    const src = solid(10, 20, 30), hole = rect(0, 3, 12, 6); for (let x = 0; x < W; x++) hole[10 * W + x] = 255;   // row 10 entirely a hole
    const out = fillStretch(src, hole, "x", 0);
    expect(px(out, 3, 4)).toEqual([10, 20, 30, 255]); expect(px(out, 20, 10)).toEqual([10, 20, 30, 255]);
  });
  it("defaults to sideways in splitPicture", () => {
    const src = solid(5, 5, 5), r = splitPicture(src, rect(10, 10, 20, 20));
    expect(px(r.background, 15, 15)).toEqual([5, 5, 5, 255]);
  });
});

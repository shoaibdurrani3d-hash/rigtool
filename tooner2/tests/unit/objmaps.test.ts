import { describe, expect, it } from "vitest";
import { buildMaps, inflate, parts } from "../../src/core/objmaps";

const img = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number] | null) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(x + 0.5, y + 0.5); if (c) px.set(c, (y * w + x) * 4); }
  return px;
};
const nAt = (m: Uint8Array, w: number, x: number, y: number) => { const o = (y * w + x) * 4; return [m[o] / 127.5 - 1, m[o + 1] / 127.5 - 1, m[o + 2] / 127.5 - 1]; /* x right, y UP, z */ };

describe("object maps (9d)", () => {
  it("a disk inflates to a ball: height ~ sqrt(R² - r²), normals point outward, flat at the centre", () => {
    const W = 101, R = 45, px = img(W, W, (x, y) => (Math.hypot(x - 50.5, y - 50.5) < R ? [200, 80, 60, 255] : null));
    const L = new Int32Array(W * W); for (let i = 0; i < L.length; i++) L[i] = px[i * 4 + 3] ? 1 : 0;
    const H = inflate(L, W, W);
    expect(H[50 * W + 50]).toBeGreaterThan(R * 0.9); expect(H[50 * W + 50]).toBeLessThan(R * 1.1);
    expect(H[50 * W + 50 + 30]).toBeCloseTo(Math.sqrt(R * R - 30 * 30), -1);
    const { normal, mask } = buildMaps(px, W, W, { detail: 0, rimW: 0.04 });
    const c = nAt(normal, W, 50, 50), r = nAt(normal, W, 85, 50), t = nAt(normal, W, 50, 15);
    expect(Math.abs(c[0])).toBeLessThan(0.1); expect(c[2]).toBeGreaterThan(0.9);
    expect(r[0]).toBeGreaterThan(0.6);      // right side faces right
    expect(t[1]).toBeGreaterThan(0.6);      // top faces up (green = up)
    expect(mask[(50 * W + 94) * 4]).toBeGreaterThan(200);      // rim strip at the edge
    expect(mask[(50 * W + 70) * 4]).toBe(0);      // not inside
  });
  it("a long strip inflates to a cylinder: normals sweep across, none along it", () => {
    const W = 160, H0 = 40, px = img(W, H0, (x, y) => (y > 5 && y < 35 ? [90, 120, 200, 255] : null));
    const { normal } = buildMaps(px, W, H0, { detail: 0, rimW: 0.02 });
    const top = nAt(normal, W, 80, 10), mid = nAt(normal, W, 80, 20);
    expect(top[1]).toBeGreaterThan(0.5); expect(Math.abs(top[0])).toBeLessThan(0.1); expect(Math.abs(mid[1])).toBeLessThan(0.15);
  });
  it("colour parts split at colour edges, not along a gradient; seams get inner rims", () => {
    const W = 80, px = img(W, 40, (x) => (x < 40 ? [Math.round(100 + x), 50, 50, 255] : [30, 160, 60, 255]));
    const L = parts(px, W, 40);
    expect(L[20 * W + 2]).toBe(L[20 * W + 38]); expect(L[20 * W + 2]).not.toBe(L[20 * W + 60]);
    const { mask } = buildMaps(px, W, 40, { detail: 0.5, rimW: 0.03 });
    expect(mask[(20 * W + 40) * 4 + 1]).toBeGreaterThan(200); expect(mask[(20 * W + 20) * 4 + 1]).toBe(0);
  });
});

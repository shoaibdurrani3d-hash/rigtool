// owner 2026-12-11 (the spring demo played at 9-22 fps): core/skinFast gives the same blend as the plain inverse-distance loop
import { describe, expect, it } from "vitest";
import { skinBlend } from "../../src/core/skinFast";

function plain(b: number[], k: number, eps: number, x: number, y: number): [number, number] {
  let ox = 0, oy = 0, s = 0;
  for (let i = 0; i + 9 < b.length; i += 10) {
    const hx = b[i + 6], hy = b[i + 7], vx = b[i + 8] - hx, vy = b[i + 9] - hy, L2 = vx * vx + vy * vy || 1e-9, u = Math.max(0, Math.min(1, ((x - hx) * vx + (y - hy) * vy) / L2));
    const wt = 1 / Math.pow(Math.hypot(x - hx - vx * u, y - hy - vy * u) + eps, k); s += wt; ox += wt * (b[i] * x + b[i + 2] * y + b[i + 4]); oy += wt * (b[i + 1] * x + b[i + 3] * y + b[i + 5]);
  }
  return s > 0 ? [ox / s, oy / s] : [x, y];
}
describe("skinFast", () => {
  it("matches the plain blend (bones in a chain, pins counted 4 times)", () => {
    const b: number[] = []; let x = 0, y = 0;
    for (let i = 0; i < 6; i++) { const a = 0.3 * i, c = Math.cos(a), s = Math.sin(a); b.push(c, s, -s, c, i * 3, -i * 2, x, y, x + 60, y - 30); x += 60; y -= 30; }
    for (let p = 0; p < 3; p++) for (let k = 0; k < 4; k++) b.push(1, 0, 0, 1, 0, 0, p * 40, 50, p * 40, 50);
    for (const k of [2.5, 4.75, 7]) {
      const key = {}; let worst = 0;
      for (let i = 0; i < 500; i++) { const px = (i * 37) % 420 - 20, py = ((i * 53) % 300) - 200, A = plain(b, k, 3, px, py), B = skinBlend(b, k, 3, px, py, key); worst = Math.max(worst, Math.hypot(A[0] - B[0], A[1] - B[1])); }
      expect(worst).toBeLessThan(1e-6);
    }
  });
  it("no bones = the point as it is", () => { expect(skinBlend([], 4, 1, 3, 4, {})).toEqual([3, 4]); });
});

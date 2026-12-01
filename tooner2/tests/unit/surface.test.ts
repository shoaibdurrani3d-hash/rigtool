// Round 9a: surface maps made from each shape's outline (distance -> height -> normal + rim mask), profiles, auto surfaces by kind
import { describe, expect, it } from "vitest";
import { autoSurf, heightOf, insideDistance, surfaceMap, surfaceOf, surfKey, SURF_DEF } from "../../src/core/surface";
import { emptyScene } from "../../src/core/doc";

const disc = (n: number) => { const px = new Uint8ClampedArray(n * n * 4), c = (n - 1) / 2, r = n * 0.45; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = Math.hypot(x - c, y - c) <= r ? 255 : 0; } return px; };
describe("surface maps", () => {
  it("profiles rise from the edge (0) to the inside (1)", () => {
    for (const p of ["round", "soft", "bevel", "flat", "cone"] as const) { expect(heightOf(p, 0)).toBeCloseTo(0); expect(heightOf(p, 1)).toBeCloseTo(1); }
    expect(heightOf("round", 0.2)).toBeGreaterThan(heightOf("bevel", 0.2));      // round rises fast at the rim
  });
  it("inside distance: 0 outside, growing toward the middle", () => {
    const n = 41, d = insideDistance(disc(n), n, n), c = 20;
    expect(d[0]).toBe(0); expect(d[c * n + c]).toBeGreaterThan(17); expect(d[c * n + c]).toBeGreaterThan(d[c * n + 5]);
  });
  it("a disc becomes a ball: normals point outward at the edges, flat in the middle; rim strongest at the outline", () => {
    const n = 81, px = disc(n); surfaceMap(px, n, n, { profile: "round", edge: 1 });
    const at = (x: number, y: number) => { const i = (y * n + x) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; }, c = 40;
    expect(at(6, c)[0]).toBeLessThan(90); expect(at(74, c)[0]).toBeGreaterThan(165);      // left edge faces left, right edge right
    expect(at(c, 6)[1]).toBeLessThan(90); expect(at(c, 74)[1]).toBeGreaterThan(165);      // top faces up, bottom down (y down)
    expect(Math.abs(at(c, c)[0] - 128)).toBeLessThan(12); expect(Math.abs(at(c, c)[1] - 128)).toBeLessThan(12);
    expect(at(5, c)[2]).toBeGreaterThan(200); expect(at(c, c)[2]).toBeLessThan(10); expect(at(c, c)[3]).toBe(255);
  });
  it("flat + edge: only a thin edge slopes", () => {
    const n = 81, px = disc(n); surfaceMap(px, n, n, { profile: "flat", edge: 0.15 });
    expect(Math.abs(px[(40 * n + 20) * 4] - 128)).toBeLessThan(6);      // half way in: already flat
  });
  it("auto surfaces by kind, scene defaults, map key", () => {
    expect(autoSurf("pine")?.profile).toBe("round"); expect(autoSurf("rock")?.profile).toBe("bevel"); expect(autoSurf("building")?.profile).toBe("flat");
    expect(autoSurf("sky")).toBeNull(); expect(autoSurf("water")).toBeNull(); expect(autoSurf("mountains")).toBeNull(); expect(autoSurf("skyline")).toBeNull();
    expect(surfaceOf(emptyScene()).on).toBe(false); expect(surfaceOf({ ...emptyScene(), surface: { on: true } }).elev).toBe(40);
    expect(surfKey(SURF_DEF)).toBe(surfKey({ ...SURF_DEF, depth: 2, rim: 0, shine: 1 }));      // depth / rim / shine do not need a new map
    expect(surfKey(SURF_DEF)).not.toBe(surfKey({ ...SURF_DEF, profile: "bevel" }));
  });
});

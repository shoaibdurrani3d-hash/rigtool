// V6 FFD (plan rev 2): the art sticks to its lattice points, local edits stay local, smooth between points; curves, keys, layers, library
import { describe, expect, it } from "vitest";
import { cageField, cageRest, curveAt, FFD_CURVES, fieldOf, ffdPoint, keysAt, layerOf, layerPts, perspField, resample } from "../../src/core/ffd";
import { CLIP_BY_ID, CLIPS, clipKeys, clipTr } from "../../src/core/ffdLib";

const zero = (nx: number, ny = nx) => new Array(nx * ny * 2).fill(0);
const B = { x0: 100, y0: 50, x1: 300, y1: 450 };
const at = (pts: number[], nx: number, ny: number, i: number, j: number) => cageField(pts, nx, ny, "smooth", i / (nx - 1), j / (ny - 1));

describe("V6 FFD engine", () => {
  it("the art passes exactly through every lattice point; a move stays local (two cells round it)", () => {
    const pts = zero(5); const k = (2 * 5 + 1) * 2; pts[k] = -0.3; pts[k + 1] = 0.12;      // row 2, column 1 (the head of a dinosaur, say)
    const d = at(pts, 5, 5, 1, 2); expect(d[0]).toBeCloseTo(-0.3, 12); expect(d[1]).toBeCloseTo(0.12, 12);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (i !== 1 || j !== 2) expect(Math.hypot(...at(pts, 5, 5, i, j))).toBeLessThan(1e-12);      // every other point stays
    expect(Math.hypot(...cageField(pts, 5, 5, "smooth", 0.95, 0.5))).toBeLessThan(1e-12);      // far away: untouched (not a Bezier cage)
    expect(Math.hypot(...cageField(pts, 5, 5, "smooth", 0.1, 0.45))).toBeGreaterThan(0.1);      // near it: follows strongly
  });

  it("moving every point by one affine map (turn + scale + move) is exact everywhere; the bend is smooth across cells", () => {
    const a = 0.4, s = 1.2, c = Math.cos(a) * s, sn = Math.sin(a) * s, pts: number[] = [];
    for (const [X, Y] of cageRest(4, 6)) { const u = (X + 1) / 2, v = (Y + 1) / 2; pts.push(c * u - sn * v + 0.1 - u, sn * u + c * v - 0.2 - v); }
    for (const [u, v] of [[0.13, 0.77], [0.5, 0.5], [0.91, 0.04]]) { const d = cageField(pts, 4, 6, "smooth", u, v); expect(u + d[0]).toBeCloseTo(c * u - sn * v + 0.1, 10); expect(v + d[1]).toBeCloseTo(sn * u + c * v - 0.2, 10); }
    const p = zero(5); p[(2 * 5 + 2) * 2] = 0.4; const e = 1e-5, x0 = 0.5, slope = (u: number) => (cageField(p, 5, 5, "smooth", u + e, 0.3)[0] - cageField(p, 5, 5, "smooth", u - e, 0.3)[0]) / (2 * e);
    expect(Math.abs(slope(x0 - 1e-3) - slope(x0 + 1e-3))).toBeLessThan(0.05);      // no kink at the column line u = 0.5
    expect(Math.abs(slope(0.75 - 1e-3) - slope(0.75 + 1e-3))).toBeLessThan(0.05);
  });

  it("Straight = flat cells; 2x2 perspective is projective (corners exact, lines straight)", () => {
    const p = zero(3); p[(1 * 3 + 1) * 2] = 0.2; const d = cageField(p, 3, 3, "straight", 0.25, 0.5); expect(d[0]).toBeCloseTo(0.1, 12);
    const q = zero(2); q[0] = 0.25; q[2] = -0.25;
    expect(perspField(q, 2, 2, 0, 0)[0]).toBeCloseTo(0.25, 12);
    const P = (u: number, v: number) => { const r = perspField(q, 2, 2, u, v); return [u + r[0], v + r[1]]; }, A = P(0.3, 0), C = P(0.3, 1), M = P(0.3, 0.5);
    expect(Math.abs((C[0] - A[0]) * (M[1] - A[1]) - (C[1] - A[1]) * (M[0] - A[0]))).toBeLessThan(1e-9); expect(P(0.5, 0.5)[1]).toBeLessThan(0.5);
  });

  it("12 curves: ends exact; Anticipate dips first, Overshoot / Elastic pass the target; keys hold before / after", () => {
    expect(FFD_CURVES.length).toBe(12);
    for (const [c] of FFD_CURVES) { expect(curveAt(c, 0)).toBe(0); expect(curveAt(c, 1)).toBe(1); }
    expect(curveAt("anticipate", 0.2)).toBeLessThan(0); expect(curveAt("overshoot", 0.8)).toBeGreaterThan(1); expect(curveAt("hold", 0.99)).toBe(0); expect(curveAt("pause", 0.3)).toBe(0);
    const k0 = zero(2), k1 = zero(2); k1[0] = 1, k1[7] = -1;
    for (const [c] of FFD_CURVES) { const ks = [{ f: 10, pts: k0, c }, { f: 20, pts: k1 }]; expect(keysAt(ks, 8, 5)[0]).toBe(0); expect(keysAt(ks, 8, 25)[7]).toBe(-1); expect(keysAt(ks, 8, 15)[0]).toBeCloseTo(curveAt(c, 0.5), 12); }
  });

  it("layers add; intensity 0 = off, 2 = twice; a key of another grid is resampled with its look", () => {
    const L1 = layerOf({ nx: 3, ny: 3, keys: JSON.stringify([{ f: 0, pts: zero(3).map((_, i) => (i === 8 ? 0.2 : 0)) }]) }), L2 = layerOf({ nx: 5, ny: 4, keys: JSON.stringify([{ f: 0, pts: zero(5, 4).map((_, i) => (i === 1 ? 0.1 : 0)) }]) });
    const part = (L: typeof L1, k = 1) => ({ nx: L.nx, ny: L.ny, m: L.mode, pts: layerPts(L, 0, k) });
    const a = fieldOf([part(L1)])!(0.2, 0.3), b = fieldOf([part(L2)])!(0.2, 0.3), ab = fieldOf([part(L1), part(L2)])!(0.2, 0.3);
    expect(ab[0]).toBeCloseTo(a[0] + b[0], 12); expect(ab[1]).toBeCloseTo(a[1] + b[1], 12);
    expect(fieldOf([part(L1, 0)])).toBeNull(); expect(fieldOf([part(L1, 2)])!(0.2, 0.3)[0]).toBeCloseTo(2 * a[0], 12);
    const r = resample(layerPts(L1, 0), 3, 3, "smooth", 5, 5); expect(cageField(r, 5, 5, "smooth", 0.5, 0.5)[0]).toBeCloseTo(cageField(layerPts(L1, 0), 3, 3, "smooth", 0.5, 0.5)[0], 9);
    const p = ffdPoint(fieldOf([part(L1)])!, B, 200, 250); expect(p[0]).toBeCloseTo(200 + 0.2 * 200, 9);      // the middle point moved 20 % of the width: the art there too
    expect(layerOf({ mode: "persp", nx: 6 }).nx).toBe(2);
  });

  it("library clips: sampled into a few keys; loops are seamless; L / R mirror; entrances grow from nothing, exits end gone", () => {
    expect(CLIPS.length).toBeGreaterThanOrEqual(14);
    let nk = 0, nf = 0;
    for (const c of CLIPS) {
      const ks = clipKeys(c); expect(ks[0].f).toBe(0); expect(ks[ks.length - 1].f).toBe(c.len); nk += ks.length; nf += c.len + 1;
      for (const k of ks) expect(Math.max(...k.pts.map(Math.abs)), c.id).toBeLessThan(3);
      if (c.loop) expect(Math.max(...ks[0].pts.map((v, i) => Math.abs(v - ks[ks.length - 1].pts[i]))), c.id + " seamless").toBeLessThan(0.02);
    }
    expect(nk).toBeLessThan(nf * 0.8);      // thinned: straight stretches are one segment
    const L = clipKeys(CLIP_BY_ID.get("hitL")!), R = clipKeys(CLIP_BY_ID.get("hitR")!), n = 5, f = 3, pl = keysAt(L, 50, f), pr = keysAt(R, 50, f);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (j * n + i) * 2, b = (j * n + (n - 1 - i)) * 2; expect(pr[b]).toBeCloseTo(-pl[a], 3); expect(pr[b + 1]).toBeCloseTo(pl[a + 1], 3); }
    const pump = clipKeys(CLIP_BY_ID.get("pumpUp")!)[0].pts, rest = cageRest(5, 5); expect(Math.max(...rest.map(([, Y], k) => Math.abs((Y + 1) / 2 + pump[k * 2 + 1] - 1)))).toBeLessThan(1e-3);      // starts flat on its base line
    expect(clipTr(CLIP_BY_ID.get("melt")!).at(-1)!.v.op).toBeLessThan(0.01);
  });
});

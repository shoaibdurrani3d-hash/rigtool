// V6 FFD (plan rev 2): the art sticks to its lattice points, local edits stay local, smooth between points; curves, keys, layers, library
import { describe, expect, it } from "vitest";
import { cageField, cageRest, curveAt, FFD_CURVES, FFD_MAX, fieldOf, ffdPoint, keysAt, layerOf, layerPts, perspField, relax, resample, subdivide } from "../../src/core/ffd";
import { CLIP_BY_ID, CLIPS, clipKeys, clipTr } from "../../src/core/ffdLib";
import { applyClip, ffdClipSpan, retimeFfdClip } from "../../src/core/ffdScene";
import { emptyScene } from "../../src/core/doc";
import { newAnim, setKey } from "../../src/core/anim";
import { addStickPerson } from "../../src/core/stickPerson";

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

  it("as many rows / columns as wanted: a 40 x 30 lattice stays exact and local; subdivide keeps the shape; relax smooths a lump", () => {
    expect(FFD_MAX).toBeGreaterThanOrEqual(64); expect(layerOf({ nx: 40, ny: 30 }).nx).toBe(40);
    const nx = 40, ny = 30, p = zero(nx, ny), k = (12 * nx + 20) * 2; p[k] = 0.05;
    expect(at(p, nx, ny, 20, 12)[0]).toBeCloseTo(0.05, 12); expect(Math.abs(cageField(p, nx, ny, "smooth", 23 / 39, 12 / 29)[0])).toBeLessThan(1e-12);      // 3 columns away: untouched
    const q = zero(4); q[(1 * 4 + 2) * 2 + 1] = -0.2; const sd = subdivide(q, 4, 4, "smooth"); expect(sd.nx).toBe(7);
    for (const [u, v] of [[0.3, 0.4], [0.62, 0.35], [0.9, 0.8]]) expect(cageField(sd.pts, 7, 7, "smooth", u, v)[1]).toBeCloseTo(cageField(q, 4, 4, "smooth", u, v)[1], 2);
    const lump = zero(5); lump[(2 * 5 + 2) * 2 + 1] = 0.3; const r = relax(lump, 5, 5, new Set([12]), 0.5); expect(r[(2 * 5 + 2) * 2 + 1]).toBeCloseTo(0.15, 12);
  });

  it("arc in-betweens: a part that turns keeps its size (straight shrinks it); still points stay put; keys exact; Overshoot carries the turn", () => {
    const nx = 5, ny = 6, n = nx * ny * 2, r = 1.5, arc = { nx, ny, aspect: r };      // a box 1.5 x as wide as tall: turns in the real shape
    const turn = (deg: number, px: number, py: number, wt: (i: number, j: number) => number) => { const out: number[] = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = (deg * Math.PI / 180) * wt(i, j), X = (i / (nx - 1)) * r - px, Y = j / (ny - 1) - py;
        out.push((px + X * Math.cos(a) - Y * Math.sin(a)) / r - i / (nx - 1), py + X * Math.sin(a) + Y * Math.cos(a) - j / (ny - 1)); } return out; };
    const real = (p: number[], k: number) => [((k % nx) / (nx - 1) + p[k * 2]) * r, Math.floor(k / nx) / (ny - 1) + p[k * 2 + 1]], dist = (p: number[], a: number, b: number) => Math.hypot(real(p, a)[0] - real(p, b)[0], real(p, a)[1] - real(p, b)[1]);
    // the whole lattice turned 60 deg about its bottom-left corner: half way it is turned 30 deg, every point exact (straight: 13 % smaller)
    const ks = [{ f: 0, pts: zero(nx, ny), c: "linear" as const }, { f: 10, pts: turn(60, 0, 1, () => 1) }], mid = keysAt(ks, n, 5, arc), want = turn(30, 0, 1, () => 1);
    for (let k = 0; k < n; k++) expect(mid[k]).toBeCloseTo(want[k], 6);
    expect(dist(keysAt(ks, n, 5), 4, 25) / dist(ks[0].pts, 4, 25)).toBeCloseTo(Math.cos(Math.PI / 6), 9);
    // only the head turns (top rows 40 deg about the neck, the next row half), the bottom rows stay: they stay exactly; the head keeps its size
    const head = turn(40, 0.75, 0.6, (_, j) => (j <= 2 ? 1 : j === 3 ? 0.5 : 0)), hk = [{ f: 0, pts: zero(nx, ny), c: "linear" as const }, { f: 10, pts: head }], hm = keysAt(hk, n, 5, arc);
    for (let k = 4 * nx * 2; k < n; k++) expect(hm[k]).toBe(0);
    const size0 = dist(hk[0].pts, 0, 4), sizeArc = dist(hm, 0, 4) / size0, sizeStr = dist(keysAt(hk, n, 5), 0, 4) / size0;
    expect(sizeArc).toBeGreaterThan(0.995); expect(sizeStr).toBeLessThan(0.95);
    // the keys themselves are exact; Overshoot carries the turn past the key; arc off = straight
    expect(keysAt(hk, n, 0, arc)).toEqual(hk[0].pts); expect(keysAt(hk, n, 10, arc)).toEqual(head);
    const os = [{ ...ks[0], c: "overshoot" as const }, ks[1]], t = curveAt("overshoot", 0.8), po = keysAt(os, n, 8, arc), wo = turn(60 * t, 0, 1, () => 1); expect(t).toBeGreaterThan(1.03);
    for (let k = 0; k < n; k++) expect(po[k]).toBeCloseTo(wo[k], 6);
    const L = layerOf({ nx, ny, keys: JSON.stringify(hk) }), S = layerOf({ nx, ny, keys: JSON.stringify(hk), arc: false }); expect(L.arc).toBe(true); expect(S.arc).toBe(false);
    expect(layerPts(L, 5, 1, r)).toEqual(hm); expect(layerPts(S, 5, 1, r)).toEqual(keysAt(hk, n, 5));
  });

  it("Softness: 0 = exactly through the points, 1 = extra smooth (corners still exact, a zig-zag smoothed out)", () => {
    const N = 8, z = zero(N); for (let i = 0; i < N; i++) z[i * 2 + 1] = i % 2 ? 0.2 : -0.2;
    expect(cageField(z, N, N, "smooth", 3 / 7, 0, 0)[1]).toBeCloseTo(0.2, 12);      // soft 0: on the point
    const s1 = cageField(z, N, N, "smooth", 3 / 7, 0, 1)[1]; expect(Math.abs(s1)).toBeLessThan(0.1);      // soft 1: the peak flattened
    expect(cageField(z, N, N, "smooth", 0, 0, 1)[1]).toBeCloseTo(-0.2, 12); expect(cageField(z, N, N, "smooth", 1, 0, 1)[1]).toBeCloseTo(0.2, 12);      // corners exact
    const rough = (so: number) => { let r = 0; for (let i = 1; i < 69; i++) { const f = (u: number) => cageField(z, N, N, "smooth", u, 0, so)[1]; r += Math.abs(f((i + 1) / 70) - 2 * f(i / 70) + f((i - 1) / 70)); } return r; };
    expect(rough(1)).toBeLessThan(rough(0) * 0.6); expect(layerOf({ soft: 3, detail: 9 })).toMatchObject({ soft: 1, detail: 3 });
  });
  it("FFD Clip track: moving / re-speeding a clip's bar retimes its keys and the clip's own moves of the object (and nothing else)", () => {
    let s0 = addStickPerson({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } }, 400, 600, 300); const id = s0.id;
    let s = setKey(s0.scene, id, "t.x", 100, 999);      // a key of the user's outside the clip: stays where it is
    const r = applyClip(s, id, "plopDown", 10)!; s = r.scene; const fy0 = s.anim!.tracks[id]["t.y"].map((k) => k.f), [a, b] = ffdClipSpan(s, r.id)!;
    expect(a).toBe(10); expect(fy0[0]).toBe(10);
    let m = retimeFfdClip(s, r.id, 30, 30 + b - a); expect(ffdClipSpan(m, r.id)).toEqual([30, 30 + b - a]); expect(m.anim!.tracks[id]["t.y"].map((k) => k.f)).toEqual(fy0.map((f) => f + 20));
    expect(m.anim!.tracks[id]["t.x"].find((k) => k.f === 100)?.v).toBe(999);
    m = retimeFfdClip(s, r.id, 10, 10 + (b - a) / 2); const fy = m.anim!.tracks[id]["t.y"].map((k) => k.f);      // twice as fast
    expect(ffdClipSpan(m, r.id)).toEqual([10, 10 + (b - a) / 2]); expect(Math.max(...fy)).toBeLessThanOrEqual(10 + (b - a) / 2); expect(fy[0]).toBe(10);
  });
});


// Owner 2026-12-20 (pigeon, CTA Free-Bone Tools): a root bone BENDS the art along its length - base stays, the turn grows to its tip;
// Density is 1..10 (old files 1..3 read as 3 / 6 / 9).
import { describe, expect, it } from "vitest";
import type { Modifier } from "../../src/core/mods";
import { fbDef, fbSkin, poseFb, skinPoint, normDens, wfOf, wfPatch, rootArc } from "../../src/core/freeBones";
import { buildSubMesh, meshAt, bendMesh, meshLocate, subSize } from "../../src/core/subdiv";

const bones = JSON.stringify([{ id: "a", n: "Body", par: null, h: [0, 0], t: [100, 0] }, { id: "b", n: "Head", par: "a", h: [100, 0], t: [140, 0] }]);
const P = (p: Modifier["p"] = {}): Modifier["p"] => ({ bones, pins: "", soft: 0.5, ...p });
const sk = (p: Modifier["p"], r: number) => { const d = fbDef(P(p)); return fbSkin(d, poseFb(d, { r_a: r, ...p }), 160)!; };

describe("root bone bends (CTA Single Bone Control)", () => {
  it("base stays, tip and child follow the full turn, the middle curves", () => {
    const s = sk({}, 60);
    const base = skinPoint(s, 0, 0); expect(Math.hypot(base[0], base[1])).toBeLessThan(1.5);             // feet stay
    const tip = skinPoint(s, 100, 0); expect(tip[0]).toBeCloseTo(50, 0); expect(tip[1]).toBeCloseTo(86.6, 0);   // the tip has the whole turn
    const d = fbDef(P({})), Q = poseFb(d, { r_a: 60 }), hb = Q.get("b")!;                                    // the head bone: carried from the tip, tilted with the arc's end (2 x 60)
    expect(hb.H[0]).toBeCloseTo(50, 3); expect(hb.H[1]).toBeCloseTo(86.6, 1); expect(((hb.a * 180) / Math.PI + 360) % 360).toBeCloseTo(120, 1);
    const mid = skinPoint(s, 50, 0), ang = Math.atan2(mid[1], mid[0]) * 180 / Math.PI;
    expect(ang).toBeGreaterThan(20); expect(ang).toBeLessThan(40);                                        // on the arc (the chord to the middle turns ~30)
    const arc = rootArc(d.bones[0], Q.get("a")!); expect(Math.hypot(arc(0.5)[0] - mid[0], arc(0.5)[1] - mid[1])).toBeLessThan(1.5);
  });
  it("off = the old rigid swing round the base", () => {
    const s = sk({ rb: false }, 60), mid = skinPoint(s, 50, 0);
    expect(mid[0]).toBeCloseTo(25, 0); expect(mid[1]).toBeCloseTo(43.3, 0);
  });
  it("squash: the tip dragged nearer -> a shorter arc, the base still and not turned", () => {
    const s = sk({ s_a: 0.6 } as never, 30), base = skinPoint(s, 0, 0), near = skinPoint(s, 4, 0);
    expect(Math.hypot(base[0], base[1])).toBeLessThan(1.5); expect(Math.atan2(near[1] - base[1], near[0] - base[0])).toBeLessThan(0.15);
  });
  it("a child bone is not bent this way (only bones without a parent)", () => {
    const d = fbDef(P()), s = fbSkin(d, poseFb(d, { r_b: 90 }), 160)!, q = skinPoint(s, 120, 0);
    expect(q[0]).toBeCloseTo(100, 0); expect(q[1]).toBeCloseTo(20, 0);
  });
});

describe("Density 1..10", () => {
  it("old 1..3 files read as 3 / 6 / 9; new files keep their value", () => {
    expect([1, 2, 3].map((d) => normDens({}, d))).toEqual([3, 6, 9]);
    expect(normDens({ dv: 2 }, 2)).toBe(2); expect(normDens({ dv: 2 }, 10)).toBe(10); expect(normDens({}, 7)).toBe(7);
    expect(wfOf({ density: 3 }).d).toBe(9); expect(wfOf({ dv: 2, density: 8 }).d).toBe(8);
  });
  it("a patch converts the stored values once and marks the file", () => {
    const old = { wf: JSON.stringify({ "*": { d: 2 } }) }, p = wfPatch(old, null, { e: 4 }, true);
    expect(p.dv).toBe(2); expect(wfOf({ ...old, ...p }).d).toBe(6); expect(wfOf({ ...old, ...p }).e).toBe(4);
  });
});

describe("Subdivision mesh (CTA Density / Expand / Alignment)", () => {
  const sq = (r: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]; });
  it("triangles fill the outline; more Density = smaller triangles; Alignment rows add points along the edge", () => {
    const lo = buildSubMesh([sq(100, 40)], subSize(200, 2))!, hi = buildSubMesh([sq(100, 40)], subSize(200, 10))!;
    expect(hi.T.length).toBeGreaterThan(lo.T.length * 3);
    const area = (M: NonNullable<typeof lo>) => { let a = 0; for (let t = 0; t < M.T.length; t += 3) { const [i, j, k] = [M.T[t], M.T[t + 1], M.T[t + 2]]; a += Math.abs((M.V[2 * j] - M.V[2 * i]) * (M.V[2 * k + 1] - M.V[2 * i + 1]) - (M.V[2 * k] - M.V[2 * i]) * (M.V[2 * j + 1] - M.V[2 * i + 1])) / 2; } return a; };
    expect(area(hi) / (Math.PI * 100 * 100)).toBeGreaterThan(0.95);
    const rows = buildSubMesh([sq(100, 40)], subSize(200, 6), "", [sq(90, 60), sq(80, 60)])!, plain = buildSubMesh([sq(100, 40)], subSize(200, 6))!;
    const has = (M: NonNullable<typeof lo>, x: number, y: number) => { for (let i = 0; i < M.V.length; i += 2) if (Math.hypot(M.V[i] - x, M.V[i + 1] - y) < 1e-9) return true; return false; };
    expect(sq(90, 60).every(([x, y]) => has(rows, x, y))).toBe(true); expect(sq(90, 60).filter(([x, y]) => has(plain, x, y)).length).toBe(0);      // the rows are mesh corners: triangles line up with the outline
  });
  it("a point goes with its triangle: an unbent mesh keeps every point, a moved mesh carries it", () => {
    const M = buildSubMesh([sq(100, 40)], 20)!, same = bendMesh(M, (x, y) => [x, y]), moved = bendMesh(M, (x, y) => [x + 10, y * 2]);
    for (const [x, y] of [[0, 0], [30, -40], [70, 10]] as const) { const a = meshAt(M, same, x, y)!, b = meshAt(M, moved, x, y)!; expect(a[0]).toBeCloseTo(x, 6); expect(a[1]).toBeCloseTo(y, 6); expect(b[0]).toBeCloseTo(x + 10, 6); expect(b[1]).toBeCloseTo(y * 2, 6); }
    expect(meshLocate(M, 500, 500)).toBeNull();
  });
});

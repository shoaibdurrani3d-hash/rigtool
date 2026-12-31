// 🐛 Motion Pilot, Body along the way: the front goes with the mouse, the body follows the same curve (core/pilotBend.ts); the examples of the
// two Motion Pilot page videos (core/pilotArt2.ts)
import { describe, expect, it } from "vitest";
import { applyPose, newAnim, readVal } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { parseKeys } from "../../src/core/ffd";
import { PROP_MOTIONS, legAt, BIKE } from "../../src/core/objAnims";
import { PILOT_DEFAULT, PUPPET_DEFAULT } from "../../src/core/pilot";
import { sampleOpts } from "../../src/core/pilotArt";
import { ALL_SAMPLES } from "../../src/core/pilotArt2";
import { bendOf, bendPts, bendPush } from "../../src/core/pilotBend";
import { BEND_NAME, partsNamed, pilotPath, type PSource } from "../../src/core/pilotRun";
import type { Scene } from "../../src/core/types";

const O = { neck: 20, rip: 0, ripN: 1.5, hump: false }, BOX = { x0: -200, y0: -20, x1: 100, y1: 20 };
// where a point of the middle line is drawn
const mid = (B: ReturnType<typeof bendOf>, p: number[], i: number): [number, number] => { const k = (B.nx + i) * 2, W = B.box.x1 - B.box.x0, H = B.box.y1 - B.box.y0; return [B.box.x0 + (W * i) / (B.nx - 1) + p[k] * W, p[k + 1] * H]; };
describe("the body along the way", () => {
  it("straight on = nothing bends; the front never does", () => {
    const B = bendOf(BOX, 90, 0, 1); for (let i = 0; i < 40; i++) bendPush(B, 10, 0); expect(bendPts(B, O, 1).every((v) => Math.abs(v) < 1e-6)).toBe(true);
    const C = bendOf(BOX, 90, 0, 1); for (let i = 0; i < 40; i++) bendPush(C, 10, i * 3); const p = bendPts(C, O, 1), n = C.nx; for (let i = 0; i < n; i++) if (i / (n - 1) >= 0.8) expect(mid(C, p, i)[1]).toBeCloseTo(0, 6);
  });
  it("on a circle the body lies on the circle, and it keeps its length", () => {
    const R = 260, B = bendOf(BOX, 90, 0, 1); let h = 0; for (let i = 0; i < 120; i++) { h += (8 / R) * (180 / Math.PI); bendPush(B, 8, h); } const p = bendPts(B, O, 1), neck: [number, number] = [40, 0];
    let len = 0, q: [number, number] | null = null; for (let i = 0; i < B.nx; i++) { const m = mid(B, p, i); if (m[0] > neck[0] + 1 && Math.abs(m[1]) < 1e-9) continue; expect(Math.abs(Math.hypot(m[0] - neck[0], m[1] - R) - R)).toBeLessThan(6); if (q) len += Math.hypot(m[0] - q[0], m[1] - q[1]); q = m; }
    expect(len).toBeGreaterThan(200); expect(len).toBeLessThan(246);
  });
  it("a drawing that points up bends the same way, and a full round does not unwind it", () => {
    const B = bendOf({ x0: -20, y0: -100, x1: 20, y1: 200 }, 0, 0, 1); expect(B.ny).toBeGreaterThan(B.nx); let h = 0; for (let i = 0; i < 200; i++) { h += 3; bendPush(B, 10, h); } const a = bendPts(B, O, 1); for (let i = 0; i < 40; i++) { h += 3; bendPush(B, 10, h); } const b = bendPts(B, O, 1); a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(1e-3)); expect(a.some((v) => Math.abs(v) > 0.1)).toBe(true);
  });
  it("the crawl wave: both ways for a snake, only up for a caterpillar", () => {
    const run = (hump: boolean) => { const B = bendOf(BOX, 90, 0, 2), ys: number[] = []; for (let i = 0; i < 60; i++) { bendPush(B, 9, 0); const p = bendPts(B, { ...O, rip: 10, hump }, 1); for (let k = 0; k < B.nx; k++) ys.push(mid(B, p, k)[1]); } return [Math.min(...ys), Math.max(...ys)]; };
    const s = run(false), c = run(true); expect(s[0]).toBeLessThan(-20); expect(s[1]).toBeGreaterThan(20); expect(c[0]).toBeLessThan(-20); expect(c[1]).toBeLessThan(3);
  });
});
const src = (id: string | null | undefined): PSource => { const a = PROP_MOTIONS.find((q) => q.id === id); return a ? { kind: "anim", anim: a } : null; };
const scene = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } });
describe("the examples of the two videos", () => {
  it("the caterpillar: one layer, kept over two takes; a take without it straightens the body", () => {
    const q = ALL_SAMPLES.find((z) => z.id === "caterpillar")!, m = q.make!(scene()), id = m.ids[0], k = sampleOpts(q, m.ids), n0 = m.scene.nodes[id].t, way = (i: number) => ({ x: n0.x + i * 6, y: n0.y + 90 * Math.sin(i / 9), click: false });
    const L = (s: Scene) => (s.mods ?? []).filter((z) => z.name === BEND_NAME), a = pilotPath(m.scene, m.ids, k.o, k.set, null, 0, 50, way).scene, b = pilotPath(a, m.ids, k.o, k.set, null, 40, 50, way).scene, c = pilotPath(b, m.ids, { ...k.o, bend: false }, k.set, null, 60, 20, way).scene;
    expect(L(a).length).toBe(1); expect(L(b).length).toBe(1); const K = parseKeys(L(b)[0].p.keys); expect(K[0].f).toBe(0); expect(K[K.length - 1].f).toBeGreaterThan(80); expect(K.some((z) => z.pts.some((v) => Math.abs(v) > 0.05))).toBe(true);
    expect(L(c).length).toBe(1); expect(parseKeys(L(c)[0].p.keys).filter((z) => z.f >= 60 && z.f <= 79).every((z) => z.pts.every((v) => v === 0))).toBe(true);
  });
  it("the cyclist's foot stays on the pedal all round", () => {
    for (let t = 0; t < 360; t += 15) { const [a, b] = legAt(t).map((v) => (v * Math.PI) / 180), N = BIKE.leg, x = BIKE.hip[0] - Math.sin(a) * N - Math.sin(a + b) * N, y = BIKE.hip[1] + Math.cos(a) * N + Math.cos(a + b) * N, r = (t * Math.PI) / 180; expect(Math.hypot(x - BIKE.crank[0] - BIKE.r * Math.cos(r), y - BIKE.crank[1] - BIKE.r * Math.sin(r))).toBeLessThan(0.01); }
    const q = ALL_SAMPLES.find((z) => z.id === "cyclist")!, m = q.make!(scene()), k = sampleOpts(q, m.ids), n0 = m.scene.nodes[m.ids[0]].t, s = pilotPath(m.scene, [m.ids[0]], k.o, k.set, src(k.o.mId), 0, 50, (i) => ({ x: n0.x + i * 9, y: n0.y, click: false })).scene, shin = partsNamed(m.scene, m.ids[0], "Shin a")[0]; expect(new Set([10, 14, 18, 22, 26].map((f) => Math.round(Number(readVal(applyPose(s, f), shin, "t.rot"))))).size).toBeGreaterThan(3);
  });
  it("objects with their own settings are there", () => { for (const q of ALL_SAMPLES) if (q.own) { const m = q.make!(scene()); for (const i of q.own.ids) expect(m.ids[i], q.id).toBeTruthy(); } expect(PILOT_DEFAULT.bend).toBe(false); expect(PUPPET_DEFAULT.lazy).toBeGreaterThan(0); });
});

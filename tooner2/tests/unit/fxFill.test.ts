// ▨ Effect area: the effect comes out of what is drawn and flies free (owner 2027-01-01: "do not bound the effect inside the shape ... make the
// option that effect starts from edges of the painted brush or inside it naturally")
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { addGuide, cutsOff, setArea, type FxArea } from "../../src/core/fxArea";
import { bornIn, fitTo, fitWhole, measure, shares, type Piece } from "../../src/core/fxFill";
import { fxLayers } from "../../src/core/fxScene";
import { addEmitter } from "../../src/core/particlePresets";
import { F_N, PF, drawnAt, emitOf, snapAt, zoneOf } from "../../src/core/particles";
import type { Geom, Scene, ShapeNode } from "../../src/core/types";

const I = [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number], path = (d: string): Geom => ({ type: "path", d }), stroke = (d: string, w: number, m = I): Piece => ({ z: zoneOf(path(d)), a: m, b: m, w, open: true }), shape = (d: string): Piece => ({ z: zoneOf(path(d)), a: I, b: I, w: 0, open: false });
const rnd = (i: number, c: number) => { const v = Math.sin(i * 127.1 + c * 311.7) * 43758.5453; return v - Math.floor(v); }, pts = (P: Piece[], edge: boolean, n = 400) => { const W = shares(P, edge); return Array.from({ length: n }, (_, i) => { const q = bornIn(P, W, edge, i + 1, (c) => rnd(i + 1, c)), m = q.p.b; return { ...q, wx: m[0] * q.x + m[2] * q.y + m[4], wy: m[1] * q.x + m[3] * q.y + m[5] }; }); };
const dist = (x: number, y: number, a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - dx * u, y - a[1] - dy * u); };
describe("born on a painted stroke or a drawn outline", () => {
  const line = stroke("M 0 0 L 400 0", 60);
  it("inside a stroke: everywhere on it, evenly, its round ends too", () => {
    const q = pts([line], false); for (const p of q) expect(dist(p.wx, p.wy, [0, 0], [400, 0])).toBeLessThan(30.5);
    const bins = [0, 0, 0, 0, 0, 0, 0, 0]; for (const p of q) bins[Math.max(0, Math.min(7, Math.floor(p.wx / 50)))]++; expect(Math.min(...bins)).toBeGreaterThan(30); expect(q.some((p) => p.wx < -10)).toBe(true); expect(q.some((p) => p.wy > 20)).toBe(true); expect(q.some((p) => p.wy < -20)).toBe(true);
  });
  it("from its edges: exactly on the outline of the paint, and it knows which way is out", () => {
    for (const p of pts([line], true)) { expect(dist(p.wx, p.wy, [0, 0], [400, 0])).toBeCloseTo(30, 0); expect(Math.hypot(p.nx, p.ny)).toBeCloseTo(1, 3); expect(dist(p.wx + p.nx * 5, p.wy + p.ny * 5, [0, 0], [400, 0])).toBeGreaterThan(33); }
  });
  it("two strokes over each other are one place: no edge where they cross", () => {
    const cross = stroke("M 200 -200 L 200 200", 60); for (const p of pts([line, cross], true)) { const a = dist(p.wx, p.wy, [0, 0], [400, 0]), b = dist(p.wx, p.wy, [200, -200], [200, 200]); expect(Math.min(a, b)).toBeGreaterThan(28); }
  });
  it("a closed drawing with a dent: inside is inside, out of the edge is outside", () => {
    const u = shape("M 0 0 L 100 0 L 100 200 L 200 200 L 200 0 L 300 0 L 300 300 L 0 300 Z"), inU = (x: number, y: number) => x > 0 && x < 300 && y > 0 && y < 300 && !(x > 100 && x < 200 && y < 200);
    for (const p of pts([u], false)) expect(inU(p.wx, p.wy)).toBe(true); for (const p of pts([u], true)) { expect(inU(p.wx + p.nx * 4, p.wy + p.ny * 4)).toBe(false); expect(inU(p.wx - p.nx * 4, p.wy - p.ny * 4)).toBe(true); }
  });
  it("size and amount fit the place: thin = small flames, long = more of them", () => {
    expect(measure([line]).thick).toBeCloseTo(60); const thin = fitTo([stroke("M 0 0 L 400 0", 20)], false, 170, [150, 37], 11, 999), wide = fitTo([stroke("M 0 0 L 400 0", 90)], false, 170, [150, 37], 11, 999), long = fitTo([stroke("M 0 0 L 1200 0", 90)], false, 170, [150, 37], 11, 999);
    expect(thin.k).toBeLessThan(0.4); expect(wide.k).toBeGreaterThan(thin.k * 1.8); expect(long.k).toBeCloseTo(wide.k, 2); expect(long.n).toBeGreaterThan(wide.n * 2); expect(fitTo([line], false, 170, [150, 37], 11, 60).n * 11).toBeLessThanOrEqual(60.01); expect(fitTo([line], false, 170, [150, 37], 11, 999, true).k).toBeGreaterThan(fitTo([line], false, 170, [150, 37], 11, 999).k);
  });
});
describe("an effect out of a painted S", () => {
  const D = "M 700 800 C 560 700 600 600 700 520", make = (fx: string, a: Partial<FxArea> = {}, w = 60) => { const s0: Scene = { ...emptyScene(), anim: { ...newAnim(), fps: 24, frames: 200 } }, r = addEmitter(s0, fx, [1300, 900]), g = addGuide(r.scene, "area", path(D), 0, 0, 1, w), L = fxLayers(g.scene, r.id)!.list.filter((q) => emitOf(g.scene.nodes[q])); return { s: setArea(g.scene, L, { areas: [g.id], born: "in", ...a }), L }; };
  it("all its layers are born there, not where the effect stood, and the fire goes over the top of the paint", () => {
    const { s, L } = make("fire-blue"); for (const id of L) { const q = snapAt(s, id, 60)!; expect(q.n).toBeGreaterThan(8); let top = 1e9; for (let i = 0; i < q.n; i++) { const o = i * F_N; expect(q.s[o + PF.bx]).toBeLessThan(760); expect(q.s[o + PF.bx]).toBeGreaterThan(540); top = Math.min(top, q.s[o + 3]); } if (s.nodes[L[1]] && id === L[1]) expect(top).toBeLessThan(480); }
  });
  it("nothing is cut off unless you ask for it; flames, puffs and sparks shrink together", () => {
    const { s, L } = make("fire-camp"), a = (s.nodes[L[0]].extra as { fxa: FxArea }).fxa; expect(cutsOff(a)).toBe(false); expect(cutsOff({ ...a, clip: true })).toBe(true); expect(cutsOff({ ...a, inv: true })).toBe(true); expect(cutsOff({ ...a, born: "" })).toBe(true); const sc = L.map((id) => snapAt(s, id, 60)!.s[PF.sc]); expect(sc[1]).toBeLessThan(0.9); expect(sc[2]).toBeCloseTo(sc[1], 3); expect(sc[0]).toBeGreaterThan(sc[1]);
    const big = make("fire-camp", { size: 2, dens: 0.5 }); expect(snapAt(big.s, big.L[1], 60)!.s[PF.sc]).toBeCloseTo(sc[1] * 2, 3); expect(snapAt(big.s, big.L[1], 60)!.n).toBeLessThan(snapAt(s, L[1], 60)!.n);
  });
  it("effects that always stand there (a small fire) burn on the paint too", () => {
    const { s, L } = make("fire-small"), n = s.nodes[L[0]] as ShapeNode, d = drawnAt(s, n, 2, s.camera)!.real!; expect(d.n).toBeGreaterThan(4); for (let i = 0; i < d.n; i++) { const x = d.data[i * 24]; expect(x).toBeGreaterThan(520); expect(x).toBeLessThan(780); }
  });
  it("from the edges: away from the paint, or inwards", () => {
    const go = (way: FxArea["way"]) => { const { s, L } = make("smoke-chimney", { born: "edge", way }), q = snapAt(s, L[0], 60)!; let out = 0; for (let i = 0; i < q.n; i++) { const o = i * F_N, side = q.s[o + PF.bx] - 635; if (Math.abs(side) > 20 && q.s[o + PF.by] > 600 && q.s[o + PF.by] < 700) out += Math.sign(q.s[o + 2] - q.s[o + PF.bx]) === Math.sign(side) ? 1 : -1; } return out; }; expect(go("out")).toBeGreaterThan(go("in"));
  });
  it("a water burst: several next to each other on a long line, one on a small spot", () => {
    const long = fitWhole([stroke("M 0 0 L 900 0", 26)], false, 330), dot = fitWhole([stroke("M 0 0 L 6 0", 60)], false, 330); expect(long.n).toBeGreaterThan(3); expect(long.k).toBeLessThan(0.6); expect(dot.n).toBe(1);
    const { s, L } = make("wa-burst"), q = snapAt(s, L[0], 5)!; expect(q.n).toBeGreaterThan(1);
  });
  it("the same frame is the same picture, also after a jump", () => { const { s, L } = make("fire-blue"), a = [...snapAt(s, L[0], 50)!.s.slice(0, 200)]; snapAt(s, L[0], 5); const t = make("fire-blue"); void t; const b = [...snapAt({ ...s }, L[0], 50)!.s.slice(0, 200)]; expect(b).toEqual(a); });
});

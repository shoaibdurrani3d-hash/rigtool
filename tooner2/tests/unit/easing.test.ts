// Timeline pro: easing presets, Bezier handles in the graph, scaling keys in time
import { describe, expect, it } from "vitest";
import { fxCurve, fxKeys, scaleKeys, valueAt, easeKeys, type Key } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import type { Scene } from "../../src/core/types";

const sample = (fn: (u: number) => number) => Array.from({ length: 201 }, (_, i) => fn(i / 200));
describe("easing presets", () => {
  it("every preset starts at 0 and ends at 1", () => {
    for (const k of ["overshoot", "elastic", "bounce", "anticipate", "smooth"] as const) { expect(fxCurve({ k }, 0)).toBe(0); expect(fxCurve({ k }, 1)).toBe(1); expect(Math.abs(fxCurve({ k }, 0.999) - 1)).toBeLessThan(0.08); }
  });
  it("overshoot goes past the target, more with a bigger amount", () => {
    const m1 = Math.max(...sample((u) => fxCurve({ k: "overshoot", a: 1 }, u))), m2 = Math.max(...sample((u) => fxCurve({ k: "overshoot", a: 2 }, u)));
    expect(m1).toBeGreaterThan(1.05); expect(m2).toBeGreaterThan(m1);
  });
  it("anticipate dips back first", () => { expect(Math.min(...sample((u) => fxCurve({ k: "anticipate" }, u)))).toBeLessThan(-0.05); });
  it("bounce never passes the target and touches it once per bounce", () => {
    const v = sample((u) => fxCurve({ k: "bounce", n: 3, a: 0.5 }, u));
    expect(Math.max(...v)).toBeLessThanOrEqual(1 + 1e-9);
    let touches = 0; for (let i = 1; i < v.length - 1; i++) if (v[i] > v[i - 1] && v[i] >= v[i + 1] && v[i] > 0.97) touches++;
    expect(touches).toBeGreaterThanOrEqual(3);
  });
  it("elastic wobbles around the target n times", () => {
    const v = sample((u) => fxCurve({ k: "elastic", n: 3, d: 2 }, u)); let cross = 0;
    for (let i = 1; i < v.length; i++) if ((v[i - 1] - 1) * (v[i] - 1) < 0) cross++;
    expect(cross).toBeGreaterThanOrEqual(4);
  });
  it("a preset on a key drives the segment after it", () => {
    const keys: Key[] = [{ f: 0, v: 0, fx: { k: "overshoot", a: 2 } }, { f: 10, v: 100 }];
    expect(Math.max(...Array.from({ length: 11 }, (_, i) => valueAt(keys, i) as number))).toBeGreaterThan(105);
  });
});
describe("bezier handles", () => {
  it("default handles reproduce linear; flat handles = easy ease", () => {
    expect(valueAt([{ f: 0, v: 0, ho: [1 / 3, 100 / 3] }, { f: 10, v: 100 }], 5)).toBeCloseTo(50, 3);
    const e = valueAt([{ f: 0, v: 0, ho: [1 / 3, 0], o: "ease" }, { f: 10, v: 100, i: "ease" }], 2) as number;
    expect(e).toBeLessThan(20); expect(e).toBeGreaterThan(0);
  });
  it("a handle can push the value past the key (overshoot on a flat segment too)", () => {
    const v = Array.from({ length: 11 }, (_, i) => valueAt([{ f: 0, v: 50, ho: [0.4, 80] }, { f: 10, v: 50, hi: [0.4, 80] }], i) as number);
    expect(Math.max(...v)).toBeGreaterThan(100); expect(v[10]).toBeCloseTo(50);
  });
});
describe("editing keys", () => {
  const sc = (): Scene => ({ ...emptyScene(), anim: { fps: 24, frames: 100, tracks: { A: { "t.x": [{ f: 10, v: 0 }, { f: 20, v: 5 }, { f: 30, v: 9 }] } } } });
  it("scale keys around a pivot", () => {
    const s = scaleKeys(sc(), [{ id: "A", p: "t.x", f: 20 }, { id: "A", p: "t.x", f: 30 }], 10, 2);
    expect(s.anim!.tracks.A["t.x"].map((k) => k.f)).toEqual([10, 30, 50]);
    const s2 = scaleKeys(sc(), [{ id: "A", p: "t.x", f: 10 }, { id: "A", p: "t.x", f: 20 }, { id: "A", p: "t.x", f: 30 }], 10, 0.5);
    expect(s2.anim!.tracks.A["t.x"].map((k) => k.f)).toEqual([10, 15, 20]);
  });
  it("presets are set and cleared; plain easing clears handles + presets", () => {
    let s = fxKeys(sc(), [{ id: "A", p: "t.x", f: 10 }], { k: "bounce", n: 2 }); expect(s.anim!.tracks.A["t.x"][0].fx!.k).toBe("bounce");
    s = easeKeys(s, [{ id: "A", p: "t.x", f: 10 }], "ease"); expect(s.anim!.tracks.A["t.x"][0].fx).toBeUndefined();
  });
});

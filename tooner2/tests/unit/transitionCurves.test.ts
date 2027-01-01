// Cartoon Animator's 15 Transition Curves, on a motion clip's blend AND on the way from one key to the next (right-click the later key)
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addNodes } from "../../src/core/doc";
import { newAnim, setKey, transitionKeys, transitionOf, valueAt } from "../../src/core/anim";
import { CURVE_NAME, MCURVES, STRONG, curveAt } from "../../src/core/curves";
import type { Scene, ShapeNode } from "../../src/core/types";

describe("the 15 curves", () => {
  it("all of Cartoon Animator's names are there, each starts at 0 and ends at 1", () => {
    expect(MCURVES.map((c) => c[1])).toEqual(["Linear", "Accelerate", "Decelerate", "Smooth", "Pause and Move", "Gain Momentum before Move", "Damping", "Gain Momentum and Damp", "Stutter Start", "End in a Bounce", "Stuttering Start and End", "Elastic Start and Sudden End", "Sudden Start with Elastic End", "Elastic Start and End", "Step"]);
    for (const [c] of MCURVES) { expect(curveAt(0, c), c).toBeCloseTo(0, 6); expect(curveAt(1, c), c).toBeCloseTo(1, 6); for (let i = 0; i <= 50; i++) { const v = curveAt(i / 50, c); expect(Number.isFinite(v), c).toBe(true); expect(v, c).toBeGreaterThan(-0.45); expect(v, c).toBeLessThan(1.45); } }
  });
  it("each has its own character", () => {
    expect(curveAt(0.25, "momentum")).toBeLessThan(0); expect(curveAt(0.2, "momdamp")).toBeLessThan(0); expect(curveAt(0.8, "momdamp")).toBeGreaterThan(0.8); expect(curveAt(0.8, "momdamp")).toBeLessThanOrEqual(1.001);
    const speed = (c: "stutter" | "stutter2" | "linear", t: number) => (curveAt(t + 0.004, c) - curveAt(t - 0.004, c)) / 0.008;
    expect(Math.abs(speed("stutter", 1 / 3))).toBeLessThan(0.35); expect(speed("stutter", 0.93)).toBeGreaterThan(0.8);      // it stops and goes at the start, runs at the end
    expect(Math.abs(speed("stutter2", 0.25))).toBeLessThan(0.45); expect(Math.abs(speed("stutter2", 0.75))).toBeLessThan(0.45); expect(speed("stutter2", 0.5)).toBeGreaterThan(0.9);
    expect(Math.max(...[0.1, 0.15, 0.2, 0.3].map((t) => curveAt(t, "elastic")))).toBeGreaterThan(1.02);      // past the end, right after a sudden start
    expect(Math.min(...[0.7, 0.8, 0.85, 0.9].map((t) => curveAt(t, "elasticin")))).toBeLessThan(-0.02); expect(curveAt(0.5, "elastic2")).toBeCloseTo(0.5, 3);
    for (const c of ["accelerate", "decelerate", "smooth", "pausemove"] as const) { expect(STRONG.has(c)).toBe(true); expect(curveAt(0.3, c, 0.1)).not.toBeCloseTo(curveAt(0.3, c, 0.9), 2); }
    expect(curveAt(0.3, "damping", 0.1)).toBe(curveAt(0.3, "damping", 0.9)); expect(CURVE_NAME.bounce).toBe("End in a Bounce");
  });
});
describe("a Transition Curve on a key", () => {
  const box = (): Scene => { let s: Scene = { ...emptyScene(), anim: newAnim() }; const n = { id: "b", kind: "shape", name: "Box", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, r: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 50, h: 50 }, fill: "#fff" } as unknown as ShapeNode; s = addNodes(s, [n]); for (const [f, v] of [[0, 0], [20, 100], [40, 300]]) s = setKey(s, "b", "t.x", f, v); return s; };
  const at = (s: Scene, f: number) => Number(valueAt(s.anim!.tracks.b["t.x"], f));
  it("right-click the LATER key: only the way into it changes", () => {
    const s = box(), k = { id: "b", p: "t.x", f: 40 }, out = transitionKeys(s, [k], "bounce");
    expect(transitionOf(out, k)).toEqual({ k: "tc", c: "bounce", a: 0.5 }); expect(transitionOf(out, { ...k, f: 20 })).toBeNull();
    for (const f of [0, 5, 10, 20, 40]) expect(at(out, f)).toBeCloseTo(at(s, f), 6);      // the keys and the way before: as they were
    expect(at(out, 30)).toBeCloseTo(100 + 200 * curveAt(0.5, "bounce"), 4); expect(at(out, 30)).not.toBeCloseTo(at(s, 30), 0);
  });
  it("Strength, another curve, none, the first key, two keys", () => {
    const k = { id: "b", p: "t.x", f: 20 }; let s = transitionKeys(box(), [k], "accelerate", 1); expect(at(s, 10)).toBeCloseTo(100 * Math.pow(0.5, 4), 4);
    s = transitionKeys(s, [k], "step"); expect(at(s, 19)).toBe(0); expect(at(s, 20)).toBe(100);
    const plain = box(), none = transitionKeys(s, [k], null); expect(transitionOf(none, k)).toBeNull(); expect(at(none, 10)).toBeCloseTo(at(plain, 10), 6);
    expect(transitionKeys(plain, [{ id: "b", p: "t.x", f: 0 }], "bounce")).toBe(plain);
    const two = transitionKeys(plain, [k, { ...k, f: 40 }], "damping"); expect(transitionOf(two, k)?.c).toBe("damping"); expect(transitionOf(two, { ...k, f: 40 })?.c).toBe("damping");
  });
});

// Phase 14B: ambient motion (pure functions of time).
import { describe, it, expect } from "vitest";
import { ambientAt, type Ambient } from "../src/engine/ambient";

describe("Phase 14B: ambient motion", () => {
  it("none or zero amount does nothing", () => {
    expect(ambientAt(undefined, 3)).toEqual({ dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1, swing: 0 });
    expect(ambientAt({ kind: "sway", amount: 0, speed: 1 }, 3).rot).toBe(0);
  });
  it("is deterministic and loops after one period", () => {
    for (const kind of ["sway", "pulse", "flicker", "twinkle", "drift"] as const) {
      const a: Ambient = { kind, amount: 0.5, speed: 0.5 };
      const x = ambientAt(a, 0.7), y = ambientAt(a, 0.7 + 2);
      for (const k of Object.keys(x) as (keyof typeof x)[]) expect(y[k]).toBeCloseTo(x[k], 6);
    }
  });
  it("sway stays within its amount, in degrees", () => {
    const a: Ambient = { kind: "sway", amount: 6, speed: 0.3 };
    let m = 0; for (let t = 0; t < 10; t += 0.05) m = Math.max(m, Math.abs(ambientAt(a, t).rot));
    expect(m).toBeLessThanOrEqual(6 + 1e-9); expect(m).toBeGreaterThan(3);
  });
  it("flicker and twinkle only dim, never brighten or go negative", () => {
    for (const kind of ["flicker", "twinkle"] as const) for (let t = 0; t < 5; t += 0.1) { const al = ambientAt({ kind, amount: 0.8, speed: 2 }, t).alpha; expect(al).toBeLessThanOrEqual(1); expect(al).toBeGreaterThanOrEqual(0.2 - 1e-9); }
  });
  it("drift goes from 0 up to its amount, then loops", () => {
    const a: Ambient = { kind: "drift", amount: 300, speed: 0.1 };
    expect(ambientAt(a, 0).dx).toBe(0);
    expect(ambientAt(a, 5).dx).toBeCloseTo(150);
    expect(ambientAt(a, 10).dx).toBeCloseTo(0);
  });
  it("phase offsets layers", () => {
    expect(ambientAt({ kind: "pulse", amount: 0.2, speed: 1, phase: 0.25 }, 0).scale).toBeCloseTo(1.2);
  });
});

import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { effectOf, modIndex, newMod } from "../../src/core/mods";
import { applyPose, autoKey, setKey, toggleTrack } from "../../src/core/anim";
import { swayBend } from "../../src/core/motion";

const two = () => { const a = makeShape({ type: "rect", w: 10, h: 10 }, 100, 100, "#f00", "A"), b = makeShape({ type: "rect", w: 10, h: 10 }, 300, 100, "#0f0", "B"); return { s: addNodes(emptyScene(), [a, b]), a: a.id, b: b.id }; };
const eff = (s: ReturnType<typeof two>["s"], id: string, t: number) => effectOf(s, id, modIndex(s).get(id) ?? [], t);
describe("Modifiers (A3)", () => {
  it("only objects in the affect list move; off = nothing", () => {
    let { s, a, b } = two(); const m = newMod("wiggle", [a]); s = { ...s, mods: [m] };
    const ea = eff(s, a, 1.3), eb = eff(s, b, 1.3); expect(Math.abs(ea.dx) + Math.abs(ea.dy)).toBeGreaterThan(0.01); expect(eb.dx).toBe(0);
    s = { ...s, mods: [{ ...m, on: false }] }; expect(eff(s, a, 1.3).dx).toBe(0);
  });
  it("wave, orbit, blink, flicker, stagger, path follow", () => {
    let { s, a, b } = two();
    s = { ...s, mods: [{ ...newMod("wave", [a]), p: { prop: "y", shape: "sine", amp: 20, freq: 1, phase: 0, spread: 0 } }] };
    expect(eff(s, a, 0.25).dy).toBeCloseTo(20); expect(eff(s, a, 0.75).dy).toBeCloseTo(-20);
    s = { ...s, mods: [{ ...newMod("orbit", [a]), p: { rx: 50, ry: 50, speed: 1, dir: 1, spread: 0 } }] };
    expect(eff(s, a, 0).dx).toBeCloseTo(0); expect(eff(s, a, 0.5).dx).toBeCloseTo(-100); expect(eff(s, a, 0.25).dy).toBeCloseTo(50);
    s = { ...s, mods: [{ ...newMod("blink", [a]), p: { rate: 1, duty: 0.5, spread: 0 } }] }; expect(eff(s, a, 0.2).op).toBe(1); expect(eff(s, a, 0.7).op).toBe(0);
    s = { ...s, mods: [newMod("flicker", [a])] }; const ops = [0.1, 0.5, 1.7].map((t) => eff(s, a, t).op); expect(Math.min(...ops)).toBeLessThan(1); expect(Math.min(...ops)).toBeGreaterThanOrEqual(0);
    s = { ...s, mods: [{ ...newMod("stagger", [a, b]), p: { step: 5, random: 0 } }] }; expect(eff(s, a, 0).df + 0).toBe(0); expect(eff(s, b, 0).df).toBe(-5);
    const line = makeShape({ type: "path", d: "M 0 0 L 1000 0" }, 0, 500, "#000", "Road"); s = addNodes(s, [line]);
    s = { ...s, mods: [{ ...newMod("path", [a]), p: { path: line.id, progress: 50, speed: 0, auto: false, orient: true, spread: 0 } }] };
    const e = eff(s, a, 0); expect(100 + e.dx).toBeCloseTo(500); expect(100 + e.dy).toBeCloseTo(500); expect(e.drot).toBeCloseTo(0);
  });
  it("modifier settings are keyable: pose + auto-key", () => {
    let { s, a } = two(); const m = newMod("wave", [a]); s = { ...s, mods: [m] };
    const id = "mod:" + m.id; s = setKey(s, id, "p.amp", 0, 0); s = setKey(s, id, "p.amp", 10, 100);
    expect(applyPose(s, 5).mods![0].p.amp).toBeCloseTo(50);
    s = toggleTrack(s, id, "p.freq", 0); const edited = { ...s, mods: s.mods!.map((q) => ({ ...q, p: { ...q.p, freq: 3 } })) };
    expect(autoKey(s, edited, 20).anim!.tracks[id]["p.freq"].map((k) => [k.f, k.v])).toEqual([[0, 0.5], [20, 3]]);
  });
  it("wind: tall things sway through a smaller angle and slower than grass", () => {
    const w = { strength: 1, direction: 1, gustSize: 600, gustSpeed: 120 };
    const ang = (h: number) => { let m = 0; for (let t = 0; t < 10; t += 0.05) m = Math.max(m, Math.abs(swayBend(w, 100, t, h, 1, 0.5, 0.3, 0.8))); return m / h; };
    const cross = (h: number) => { let c = 0, prev = 0; for (let t = 0; t < 10; t += 0.01) { const v = swayBend({ ...w, strength: 0.3, gustSpeed: 0 }, 100, t, h, 1, 0.5, 0.3, 0.8, 1) - swayBend({ ...w, strength: 0.3, gustSpeed: 0 }, 100, t, h, 1, 0.5, 0.3, 0.8, 0); if (prev && Math.sign(v) !== Math.sign(prev)) c++; prev = v; } return c; };
    expect(ang(30)).toBeGreaterThan(ang(600) * 2);
    expect(cross(30)).toBeGreaterThan(cross(600) * 1.5);
  });
});

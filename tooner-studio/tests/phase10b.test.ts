import { describe, expect, it } from "vitest";
import { parseRule, runRules, type Fact, type RuleCtx } from "../src/story/rules";
import { modifier, overlay, parseWalk, posture, walkSpeed } from "../src/story/behave";
import { parseScript } from "../src/story/script";
import { evalKeys } from "../src/engine/keys";
import type { Animated } from "../src/engine/types";

const ctx = (log: string[], extra: Partial<RuleCtx> = {}): RuleCtx => ({
  duration: 10, isName: (n) => ["bob", "ann", "lampa", "anvil", "fire"].includes(n.toLowerCase()), near: () => [],
  run: (a, t) => { log.push(`${t.toFixed(2)} ${a}`); const m = /^(\w+) smiles/.exec(a); return m ? [{ type: "expression", who: m[1], mix: [{ name: "happy", w: 100 }], t }] : []; }, ...extra
});

describe("rules: parsing", () => {
  it("reads triggers, conditions and actions", () => {
    const r = parseRule("when Bob hits Anvil with Hammer once delay 0.2s:\n  LampA: intensity x1.8 over 0.05s, back over 0.4s\n  effect: sparks at contact | burst 40", 5);
    expect(typeof r).toBe("object");
    if (typeof r === "string") return;
    expect(r.trig).toMatchObject({ k: "hits", who: "Bob", target: "Anvil", with: "Hammer" });
    expect([r.once, r.delay, r.actions.length]).toEqual([true, 0.2, 2]);
    expect((parseRule("when Ann near Bob < 1.5m: Ann smiles", 1) as { trig: { d: number } }).trig.d).toBe(1.5);
    expect((parseRule('when Bob says "ticket": Ann: look_at Bob', 1) as { trig: { word: string } }).trig.word).toBe("ticket");
    expect((parseRule("when Bob expression angry > 50: LampA: color red 0.5s", 1) as { trig: object }).trig).toMatchObject({ k: "expression", name: "angry", op: ">", v: 50 });
    expect((parseRule("every 2s while Fire: effect embers at Fire", 1) as { trig: object }).trig).toMatchObject({ k: "every", dt: 2, while: "Fire" });
    expect(typeof parseRule("when Bob dances wildly: x", 1)).toBe("string");
    expect(typeof parseRule("when Bob turns_face to Ann", 1)).toBe("string");          // no ":"
  });
});

describe("rules: running", () => {
  it("fires on matching facts, chains, and honours once / cooldown / delay", () => {
    const log: string[] = [];
    const rules = [
      parseRule("when Bob turns_face to Ann: Ann smiles 0.8s", 1),
      parseRule("when Ann expression happy > 50: LampA: intensity x2 over 0.1s", 2),        // chained from the smile
      parseRule("when Bob hits Anvil cooldown 1s: effect: sparks at contact", 3),
      parseRule("when Bob hits Anvil once delay 0.5s: camera: shake 0.2", 4),
    ].filter((q): q is Exclude<typeof q, string> => typeof q !== "string");
    const facts: Fact[] = [
      { type: "turns_face", who: "Bob", target: "Ann", t: 1 },
      { type: "hits", who: "Bob", target: "Anvil", t: 2 }, { type: "hits", who: "Bob", target: "Anvil", t: 2.5 }, { type: "hits", who: "Bob", target: "Anvil", t: 3.2 },
    ];
    const res = runRules(rules, facts, ctx(log));
    expect(log).toEqual(["1.00 Ann smiles 0.8s", "1.00 LampA: intensity x2 over 0.1s", "2.00 effect: sparks at contact", "2.50 camera: shake 0.2", "3.20 effect: sparks at contact"]);
    expect(res.firings.length).toBe(5);
    expect(res.firings[1].because).toContain("Ann expression happy");
  });
  it("expression thresholds fire when crossed, not every time; variables gate rules", () => {
    const log: string[] = [];
    const rules = [parseRule("when Bob expression angry > 50: count += 1", 1), parseRule("when Bob hits Anvil if count >= 2: LampA: off", 2)].filter((q): q is Exclude<typeof q, string> => typeof q !== "string");
    const ex = (t: number, w: number): Fact => ({ type: "expression", who: "Bob", mix: [{ name: "angry", w }], t });
    const facts = [ex(0, 80), ex(1, 90), ex(2, 10), ex(3, 70), { type: "hits", who: "Bob", target: "Anvil", t: 4 } as Fact];
    const res = runRules(rules, facts, ctx(log));
    expect(res.firings.filter((f) => f.src === 1).length).toBe(2);          // 0 s and 3 s (crossings), not 1 s
    expect(log).toEqual(["4.00 LampA: off"]);
  });
  it("at / every / near make their own facts; says matches words", () => {
    const log: string[] = [];
    const rules = [parseRule("at 1.5s: camera: shake 0.1", 1), parseRule("every 3s: effect embers at Fire", 2), parseRule("when Ann near Bob < 1m: Ann smiles", 3), parseRule('when Bob says "ticket": Ann: look_at Bob', 4)].filter((q): q is Exclude<typeof q, string> => typeof q !== "string");
    runRules(rules, [{ type: "says", who: "Bob", word: "ticket", t: 4.2 }], ctx(log, { near: () => [5.5] }));
    expect(log).toEqual(["1.50 camera: shake 0.1", "3.00 effect embers at Fire", "4.20 Ann: look_at Bob", "5.50 Ann smiles", "6.00 effect embers at Fire", "9.00 effect embers at Fire"]);
  });
  it("a rule that triggers itself stops", () => {
    const rules = [parseRule("when Ann expression happy > 50: Ann smiles", 1)].filter((q): q is Exclude<typeof q, string> => typeof q !== "string");
    const res = runRules(rules, [{ type: "expression", who: "Ann", mix: [{ name: "happy", w: 100 }], t: 0 }], ctx([]));
    expect(res.firings.length).toBe(1);                                  // the second smile is no new crossing
  });
});

describe("behaviour helpers", () => {
  const L = () => ({ id: "c", kind: "character", tracks: {}, yaw: [{ t: 0, v: 90 }], x: [], z: [] } as unknown as Animated);
  it("overlay adds on top of what a track already does", () => {
    const k = overlay([{ t: 0, v: 5, ease: "smooth" }], 1, 2, (u) => 10 * Math.sin(Math.PI * u));
    expect(evalKeys(k, 0.5, 0)).toBeCloseTo(5, 5);
    expect(evalKeys(k, 1.5, 0)).toBeCloseTo(15, 0);
  });
  it("modifiers key the right tracks and fade in / out", () => {
    const a = L();
    expect(modifier(a, "lean_forward 0.3", 1, 3, 1)).toBe(true);
    expect(evalKeys(a.tracks!.b, 2, 0)).toBeGreaterThan(4); expect(evalKeys(a.tracks!.b, 0.5, 0)).toBe(0); expect(Math.abs(evalKeys(a.tracks!.b, 3.2, 0))).toBeLessThan(0.01);
    expect(modifier(a, "posture: slump 0.6", 0, 4, 1)).toBe(true);
    expect(evalKeys(a.tracks!.h, 2, 0)).toBeGreaterThan(4);
    expect(modifier(a, "nod", 5, 6, 1)).toBe(true);
    expect(modifier(a, "head_turn 35° left", 6, 7, 1)).toBe(true);
    expect(evalKeys(a.tracks!.t, 6.5, 0)).toBeLessThan(-20);
    expect(modifier(a, "juggle", 0, 1, 1)).toBe(false);
  });
  it("posture follows the emotion mix", () => {
    const a = L();
    posture(a, [{ name: "sad", w: 100 }], 1);
    expect(evalKeys(a.tracks!.h, 2, 0)).toBeGreaterThan(8);
    posture(a, [{ name: "happy", w: 50 }, { name: "sad", w: 50 }], 3);
    const h = evalKeys(a.tracks!.h, 4, 0); expect(h).toBeGreaterThan(0); expect(h).toBeLessThan(8);
  });
  it("walk lines and speeds", () => {
    expect(parseWalk("walk to left_of Anvil 0.75m")).toMatchObject({ to: "left_of Anvil 0.75m", run: false });
    expect(parseWalk("run from (0, 0, 0) to Car | speed: fast | arrive_pose: stand")).toMatchObject({ from: "(0, 0, 0)", to: "Car", run: true, speed: "fast", arrive: "stand" });
    expect(parseWalk("wave")).toBeNull();
    expect(walkSpeed(true)).toBeGreaterThan(walkSpeed(false) * 2);
    expect(walkSpeed(false, "slow")).toBeLessThan(walkSpeed(false));
  });
  it("named lights in the CAST", () => {
    const d = parseScript("STORY: 2\nCAST:\n  Bob = man\n  LampA = light (point) | at: Bob | color: warm | intensity: 0.8 | radius: 3m\nSHOT 1: wide\nCHARACTERS:\n  Bob:\n    start: { position: center }");
    expect(d.errors).toEqual([]);
    expect(d.objects![0]).toMatchObject({ name: "LampA", kind: "light", opts: { at: "Bob", color: "warm", intensity: "0.8", radius: "3m" } });
  });
});

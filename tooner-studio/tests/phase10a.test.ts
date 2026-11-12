import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { parseScript } from "../src/story/script";
import { expressionMix, lightDir, opts, strongest } from "../src/story/script2";

const TXT = fs.readFileSync(new URL("./fixtures/story2-lost-ticket.txt", import.meta.url), "utf8");

describe("Story 2.0 parser", () => {
  const d = parseScript(TXT);
  it("reads the global part", () => {
    expect(d.errors).toEqual([]);
    expect(d.version).toBe(2);
    expect(d.title).toBe("The Lost Ticket");
    expect(d.size).toEqual([1920, 1080]);
    expect(d.units).toBe(180);
    expect(d.cast.map((c) => c.name)).toEqual(["Bob", "Ann"]);
    expect(d.objects!.map((o) => [o.name, o.kind])).toEqual([["Fire", "effect"], ["Grill", "prop"]]);
    expect(d.marks!.fire).toBe("(0, 0, 0)");
    expect(d.motion).toBe("bouncy");
  });
  it("reads shots: framing, duration, camera", () => {
    expect(d.shots.length).toBe(3);
    const [a, b, c] = d.shots;
    expect([a.framing, a.dur, a.move, a.angle, a.on]).toEqual(["wide", 4.2, "dolly-in", "low", ["Bob"]]);
    expect([b.framing, b.lens, b.on, b.move]).toEqual(["close", 85, ["Ann"], "static"]);
    expect([c.framing, c.move, c.orbit, c.speed, c.on]).toEqual(["two", "orbit-left", 25, "slow", ["Bob", "Ann"]]);
  });
  it("reads lighting and cascades it", () => {
    const [a, b, c] = d.shots;
    expect(a.lights!.key).toMatchObject({ intensity: 0.8, angle: 135, color: "#ffd7a0", style: "soft" });
    expect(a.lights!.fill!.intensity).toBe(0.35);
    expect(a.lights!.rim!.intensity).toBe(0);
    expect(b.lights!.key!.angle).toBe(45);
    expect(b.lights!.rim!.intensity).toBe(0.25);
    expect(c.lights).toBe(b.lights);                // shot 3 says nothing: the light carries on
    expect(a.env).toMatchObject({ location: "amusement_park_entrance", time: "afternoon" });
  });
  it("reads characters: start, end, behaviour, dialogue", () => {
    const a = d.shots[0];
    expect(a.chars![0]).toMatchObject({ name: "Bob", start: { position: "(0, 0, 2.5)", facing: "camera", pose: "standing_relaxed", expression: "happy" }, end: { facing: "camera" } });
    const timed = a.items.filter((i) => i.kind === "timed");
    expect(timed.map((i) => i.kind === "timed" && [i.t0, i.t1, i.what])).toEqual([[0, 1.2, "wave (right_hand)"], [0, 1.2, "smile"], [1.2, 4.2, "idle_talk"], [1.2, 4.2, "slight_sway"]]);
    expect(a.items.find((i) => i.kind === "line")).toMatchObject({ who: "Bob", text: "Hello there! How are you doing today?" });
    const c = d.shots[2];
    expect(c.chars![0].start).toMatchObject({ position: "left_of Ann 1.6m", facing: "Ann", expression: "concerned 70, sad 30" });
    expect(c.chars![1].start!.expression).toBe("sad 70, tired 30");          // from DEFINE via use:
    expect(d.shots[1].items.some((i) => i.kind === "timed" && i.what.startsWith("expr:"))).toBe(true);
  });
  it("transitions: out of one shot becomes in of the next", () => {
    expect(d.shots[0].trans.kind).toBe("cut");
    expect(d.shots[1].trans).toEqual({ kind: "dissolve", dur: 0.4 });
    expect(d.shots[2].trans).toEqual({ kind: "whip", dur: 0.3 });
  });
  it("effects, post, rules", () => {
    const c = d.shots[2];
    expect(c.effects!.map((e) => [e.what, e.at, e.mode, e.t])).toEqual([["fire_embers", "Fire", "continuous", undefined], ["sparks", "Bob", "burst", 3.2]]);
    expect(c.effects![1].part).toBe("head");
    expect(c.post).toEqual(["vignette", "warm_grade"]);
    expect(c.rules![0].text).toContain("turns_face to Ann");
  });
  it("helpers", () => {
    expect(expressionMix("sad 20, angry 80")).toEqual([{ name: "sad", w: 20 }, { name: "angry", w: 80 }]);
    expect(strongest("-> worried 60, sad 40 over 0.4s")).toBe("worried");
    expect(lightDir("30° left")).toMatchObject({ angle: 120 });
    expect(lightDir("above-right")).toMatchObject({ angle: 0, height: 72 });
    expect(lightDir("behind").angle).toBe(270);
    expect(opts("{ position: right_of_frame, facing: Bob }")).toEqual({ position: "right_of_frame", facing: "Bob" });
  });
  it("the one-line format still works, and errors carry line numbers", () => {
    const o = parseScript("CAST: Bob = man\nSHOT wide | dolly-in\nBob (happy): Hi.");
    expect(o.errors).toEqual([]); expect(o.version).toBeUndefined();
    const bad = parseScript("STORY: 2\nSHOT 1: wide\nCAMERA:\n  movement: zigzag\nCHARACTERS:\n  Zed:\n    flies: yes");
    expect(bad.errors.map((e) => e.line)).toEqual([4, 7, 6]);
  });
});

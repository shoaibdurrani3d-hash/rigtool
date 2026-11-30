// Round 7 phase 7a: Text Motion - layout per unit, style layers, timing, In / Emphasis / Out states, count-up, looks
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes } from "../../src/core/doc";
import { TM_LOOKS, buildTM, countText, defaultTM, layoutTM, lookSpec, makeTM, setTM, tmDisplay, tmOf, tmState, tmTimes, type TMSpec } from "../../src/core/textmotion";

const spec = (p: Partial<TMSpec> = {}): TMSpec => ({ ...defaultTM(), ...p });
describe("layout", () => {
  it("letters / words / lines, accents from {braces}, CAPS, aside after", () => {
    const s = spec({ text: "Gods {can't}\nfight", aside: "(signed: you)" });
    const L = layoutTM(s); expect(L.units.filter((u) => !u.aside).map((u) => u.text).join("")).toBe("GODSCAN'TFIGHT");
    expect(L.units.filter((u) => u.accent).map((u) => u.text).join("")).toBe("CAN'T");
    expect(L.units.some((u) => u.aside)).toBe(true);
    const W = layoutTM({ ...s, anim: { ...s.anim, unit: "word" } }); expect(W.units.filter((u) => !u.aside).map((u) => u.text)).toEqual(["GODS", "CAN'T", "FIGHT"]);
    const N = layoutTM({ ...s, anim: { ...s.anim, unit: "line" } }); expect(new Set(N.units.filter((u) => !u.aside).map((u) => u.key)).size).toBe(2);
    const ys = W.units.filter((u) => !u.aside).map((u) => u.y); expect(ys[2]).toBeGreaterThan(ys[0]);      // the second line is lower
  });
  it("style layers: shadow, extrude steps, outlines, face per unit", () => {
    const s = spec({ text: "AB", style: { ...defaultTM().style, outlines: [{ color: "#000000", width: 4 }, { color: "#ffffff", width: 3 }], extrude: { depth: 8, angle: 45, color: "#333333" } } });
    const k = buildTM(s, "g", 1); const per = k.filter((q) => (q.extra as { tmu: { i: number } }).tmu.i === 0).map((q) => (q.extra as { tmu: { layer: string } }).tmu.layer);
    expect(per[0]).toBe("shadow"); expect(per.filter((x) => x === "extrude").length).toBe(4); expect(per.filter((x) => x === "outline").length).toBe(2); expect(per[per.length - 1]).toBe("face");
    const ol = k.filter((q) => (q.extra as { tmu: { layer: string; i: number } }).tmu.layer === "outline" && (q.extra as { tmu: { i: number } }).tmu.i === 0); expect(ol[0].stroke!.width).toBe(14); expect(ol[1].stroke!.width).toBe(8);      // outer first, cumulative
  });
});
describe("animation", () => {
  it("timing: stagger, hold, out; units start in order", () => {
    const a = { ...defaultTM().anim, at: 10, inDur: 10, stagger: 2, hold: 20, outDur: 5, outStagger: 1 };
    expect(tmTimes(a, 5)).toEqual({ inEnd: 28, outStart: 48, end: 57 });
    expect(tmState(a, { i: 2, n: 5, layer: "face" }, 13, 24, 100).op).toBe(0);      // unit 2 starts at 14
    const mid = tmState({ ...a, inP: "slideUp" }, { i: 0, n: 5, layer: "face" }, 15, 24, 100); expect(mid.dy).toBeGreaterThan(0); expect(mid.op).toBeGreaterThan(0);
    const settled = tmState(a, { i: 0, n: 5, layer: "face" }, 30, 24, 100); expect(settled).toMatchObject({ dx: 0, dy: 0, sx: 1, sy: 1, op: 1 });
    expect(tmState(a, { i: 4, n: 5, layer: "face" }, 70, 24, 100).op).toBe(0);      // gone after fade out
    expect(tmState({ ...a, outP: "stay" }, { i: 4, n: 5, layer: "face" }, 500, 24, 100).op).toBe(1);
  });
  it("emphasis moves settled units; scramble shows other letters first; typewriter backspace goes from the end", () => {
    const a = { ...defaultTM().anim, at: 0, inDur: 4, stagger: 0, hold: 100, emP: "wave" };
    expect(Math.abs(tmState(a, { i: 1, n: 3, layer: "face" }, 20, 24, 100).dy)).toBeGreaterThan(0);
    const sc = tmState({ ...a, inP: "scramble", inDur: 20 }, { i: 0, n: 3, layer: "face", ch: "A" }, 5, 24, 100); expect(sc.text).toBeDefined();
    const b = { ...a, emP: "none", hold: 0, outP: "typeOff", outDur: 0, outStagger: 2 }, end = tmTimes(b, 3).outStart;
    expect(tmState(b, { i: 2, n: 3, layer: "face" }, end, 24, 100).op).toBe(0); expect(tmState(b, { i: 0, n: 3, layer: "face" }, end, 24, 100).op).toBe(1);
  });
  it("count-up keeps the number's format and places", () => {
    expect(countText("4,200", { i: 0, n: 5, layer: "face" }, 1)).toBe("4,200");
    expect(countText("4,200", { i: 0, n: 5, layer: "face" }, 0.5)).toBe("2,100");
    expect(countText("4,200", { i: 0, n: 5, layer: "face", ch: "4" }, 0.01)).toBe(" ");      // 42: the first places are still blank
    expect(countText("4,200", { i: 4, n: 5, layer: "face", ch: "0" }, 0.01)).toBe("2");
  });
});
describe("block", () => {
  it("make, edit (rebuild keeps the group), looks", () => {
    const { group, kids } = makeTM(spec({ text: "Hi" }), 100, 100); let s = addNodes(emptyScene(), [group]); s = { ...s, nodes: { ...s.nodes, ...Object.fromEntries(kids.map((k) => [k.id, k])) } };
    s = setTM(s, group.id, { text: "Hello" }); expect(tmOf(s.nodes[group.id])!.text).toBe("Hello");
    expect((s.nodes[group.id] as { children: string[] }).children.filter((c) => (s.nodes[c].extra as { tmu: { layer: string } }).tmu.layer === "face").length).toBe(5);
    expect(TM_LOOKS.length).toBeGreaterThanOrEqual(12);
    const l = lookSpec(spec({ text: "Mine" }), "retro"); expect(l.text).toBe("Mine"); expect(l.style.extrude).not.toBeNull();
    expect(tmDisplay(spec({ text: "a {b}" }))).toBe("A B");
  });
});

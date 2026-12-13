// F10: lip key strength - kept in the key's value (shape index + (% - 100) / 1000), the shape unchanged; Smooth Mode scales the shape's
// mix, Sprite Mode sizes the drawing (below 25 % the mouth rests); one key / a voice's keys / from loudness; moving the voice keeps it
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { keyLip, lipAt, lipFk, lipIndex, lipKeys, lipStrength, lipValue, linkVoice, LIPS, setLipStrength, setLipStrengths, shiftLips, strengthsFromLoudness, withLip } from "../../src/core/lips";
import type { FaceFx } from "../../src/core/faceSetup";
import type { Scene } from "../../src/core/types";

const AEI = LIPS.indexOf("AEI"), O = LIPS.indexOf("O");
const smooth = { frame: "f", mode: { eye: "smooth", mouth: "smooth" }, exp: { mouth: { Open: { layers: {} }, Surprise: { layers: {} } } } } as unknown as FaceFx;
const sprite = { frame: "f", mode: { eye: "smooth", mouth: "sprite" }, exp: { mouth: { AEI: { layers: { M: { spr: 1 } } }, O: { layers: { M: { spr: 9 } } } } } } as unknown as FaceFx;
const scene = (): Scene => ({ ...emptyScene(), nodes: { c: { id: "c", kind: "group", name: "c", parent: null, children: [], visible: true, locked: false, opacity: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, extra: { rig: { bones: [], parts: [] } } } as never }, root: ["c"], anim: { ...newAnim(), frames: 120 } });

describe("F10 lip key strength", () => {
  it("the strength rides on the key's value; the shape stays; old keys are 100 %", () => {
    expect(lipValue(AEI)).toBe(AEI); expect(lipIndex(lipValue(AEI, 50))).toBe(AEI); expect(lipStrength(lipValue(AEI, 50))).toBe(50);
    expect(lipStrength(lipValue(O, 200))).toBe(200); expect(lipStrength(lipValue(O, 0))).toBe(0); expect(lipStrength(O)).toBe(100); expect(lipStrength(lipValue(O, 999))).toBe(200);
  });
  it("Smooth Mode: the shape's mix × the strength", () => {
    expect(withLip(smooth, {}, lipValue(AEI, 100))["mouth.Open"]).toBeCloseTo(0.8); expect(withLip(smooth, {}, lipValue(AEI, 50))["mouth.Open"]).toBeCloseTo(0.4);
    expect(withLip(smooth, {}, lipValue(O, 150))["mouth.Surprise"]).toBeCloseTo(1.2);
  });
  it("Sprite Mode: the drawing at any strength from 25 %, sized by it; below 25 % the mouth rests", () => {
    expect(withLip(sprite, {}, lipValue(AEI, 60))["mouth.AEI"]).toBeGreaterThan(1); expect(withLip(sprite, {}, lipValue(AEI, 20))["mouth.AEI"]).toBeUndefined();
    expect(lipFk(sprite, lipValue(AEI, 100))).toBeUndefined(); const big = lipFk(sprite, lipValue(AEI, 150), { "k.M.sy": 0.1 })!, small = lipFk(sprite, lipValue(AEI, 50))!;
    expect(big["k.M.sy"]).toBeCloseTo(0.1 + 0.275); expect(small["k.M.sy"]).toBeLessThan(0); expect(small["k.M.sx"]).toBeLessThan(0);
  });
  it("one key, every key of a voice, from the voice's loudness; moving the voice keeps the strengths", () => {
    let s = scene(); s = keyLip(s, "c", 10, AEI); s = keyLip(s, "c", 14, O); s = keyLip(s, "c", 18, 0); s = linkVoice(s, "c", { clip: "v", at: 10, len: 10 });
    s = setLipStrength(s, "c", 14, 40); expect(lipStrength(Number(lipKeys(s, "c").find((k) => k.f === 14)!.v))).toBe(40); expect(lipAt(s, "c", 15)).toBe(O);
    expect(lipKeys(keyLip(s, "c", 14, AEI, 40), "c").find((k) => k.f === 14)!.v).toBeCloseTo(lipValue(AEI, 40));
    const all = setLipStrengths(s, "c", 10, 20, 130), ks = lipKeys(all, "c"); expect(ks.filter((k) => lipIndex(Number(k.v))).every((k) => lipStrength(Number(k.v)) === 130)).toBe(true);
    expect(lipStrength(Number(ks.find((k) => k.f === 18)!.v))).toBe(100);      // the rest key is not touched
    const loud = strengthsFromLoudness(s, "c", 10, [0.1, 0.1, 0.1, 0.1, 1, 1, 1, 1, 0, 0]), kl = lipKeys(loud, "c");
    expect(lipStrength(Number(kl.find((k) => k.f === 14)!.v))).toBeGreaterThan(lipStrength(Number(kl.find((k) => k.f === 10)!.v)));
    const moved = shiftLips(all, "v", 5); expect(lipStrength(Number(lipKeys(moved, "c").find((k) => k.f === 19)!.v))).toBe(130);
  });
});

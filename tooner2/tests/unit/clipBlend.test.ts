// F7: blending facial clips - overlapping clips crossfade, touching clips blend through the first one's last pose, Blend in / out from /
// to the keys or neutral, ease / linear curve, ↔ Blend into the next
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { addFClip, blendIntoNext, clipVals, fadeIn, fclipsOf, type FClip } from "../../src/core/faceClips";
import type { Scene } from "../../src/core/types";

const clip = (id: string, at: number, len: number, hx: number, p: Partial<FClip> = {}): FClip => ({ id, char: "c", name: id, at, len, keys: { "rig.hx": [{ f: 0, v: hx }] }, ...p });
const hx = (clips: FClip[], f: number, tr?: Record<string, { f: number; v: number }[]>) => clipVals(clips, f, tr as never)["rig.hx"];

describe("F7 clip blending", () => {
  it("overlapping clips crossfade over the overlap (ease: slow-fast-slow)", () => {
    const L = [clip("a", 0, 20, 0), clip("b", 15, 20, 1)];
    expect(fadeIn(L, 1)).toBe(5); expect(hx(L, 14)).toBe(0); expect(hx(L, 15)).toBe(0); expect(hx(L, 17.5)).toBeCloseTo(0.5); expect(hx(L, 16)).toBeLessThan(0.2); expect(hx(L, 20)).toBe(1);
    const lin = [clip("a", 0, 20, 0), clip("b", 15, 20, 1, { curve: "linear" })]; expect(hx(lin, 16)).toBeCloseTo(0.2);
  });
  it("touching clips: the first holds its last pose while the next fades in over its Blend in", () => {
    const L = [clip("a", 0, 20, 0.2), clip("b", 20, 20, 1, { blendIn: 6 })];
    expect(hx(L, 19)).toBeCloseTo(0.2); expect(hx(L, 20)).toBeCloseTo(0.2); expect(hx(L, 23)).toBeCloseTo(0.6); expect(hx(L, 26)).toBeCloseTo(1);
    const cut = [clip("a", 0, 20, 0.2), clip("b", 20, 20, 1)]; expect(hx(cut, 20)).toBe(1);      // no blend = a cut
  });
  it("Blend out to neutral, Blend in from the keys before the clip", () => {
    const out = [clip("a", 0, 20, 1, { blendOut: 4 })]; expect(hx(out, 15)).toBe(1); expect(hx(out, 19)).toBe(0); expect(hx(out, 17)).toBeGreaterThan(0.3); expect(hx(out, 17)).toBeLessThan(0.8);
    const fromKeys = [clip("a", 10, 20, 1, { blendIn: 4 })], tr = { "rig.hx": [{ f: 0, v: -1 }] };
    expect(hx(fromKeys, 10, tr)).toBe(-1); expect(hx(fromKeys, 12, tr)).toBeCloseTo(0); expect(hx(fromKeys, 14, tr)).toBe(1);
  });
  it("↔ Blend into the next: a gap closes (the next clip moves up to touch) and it fades in over n frames; an overlap is kept", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 120 } } as Scene;
    s = addFClip(addFClip(s, clip("a", 0, 20, 0)), clip("b", 30, 20, 1)); s = blendIntoNext(s, "a", 8);
    expect(fclipsOf(s).find((q) => q.id === "b")).toMatchObject({ at: 20, blendIn: 8 });
    let t: Scene = addFClip(addFClip({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } } as Scene, clip("a", 0, 20, 0)), clip("b", 14, 20, 1)); t = blendIntoNext(t, "a", 4);
    expect(fclipsOf(t).find((q) => q.id === "b")).toMatchObject({ at: 14, blendIn: 4 }); expect(fadeIn(fclipsOf(t), 1)).toBe(6);      // the 6-frame overlap is longer
  });
});

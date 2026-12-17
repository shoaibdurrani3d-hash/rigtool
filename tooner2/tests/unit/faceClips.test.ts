// F6: facial clips - a take as one clip (thinned keys), it drives its values while it plays (neutral outside), keys added inside its range
// win, move / loop / speed, Break at a frame, Flatten into keys
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { applyRigs, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { ensureFx } from "../../src/core/faceSetup";
import { quickSetup } from "../../src/core/head360Edit";
import { addFClip, breakFClip, clipFromFrames, clipVals, durOf, fclipsOf, flattenFClip, localFrame, setFClip } from "../../src/core/faceClips";
import type { Scene } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g><g id="eye_l"><ellipse cx="85" cy="45" rx="7" ry="5"/></g><g id="eye_r"><ellipse cx="115" cy="45" rx="7" ry="5"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g><g id="mouth"><ellipse cx="100" cy="70" rx="9" ry="3"/></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } } as Scene, SVG, "biped"); let s = autoAttachByNames(r.scene, r.id!).scene; s = quickSetup(applyRigs(s), r.id!); s = ensureFx(s, r.id!).scene; return { s: applyRigs(s), id: r.id! }; };
const take = (n: number) => Array.from({ length: n }, (_, i) => ({ "rig.hx": i / (n - 1), "rig.e.mouth.Open": i % 2 ? 1 : 0, "rig.e.browL.Raise": 0.5 }));
const R = (s: Scene, id: string) => rigOf(s.nodes[id])!;

describe("F6 facial clips", () => {
  it("a take becomes one clip: thinned keys (a value that does not change is not repeated)", () => {
    const c = clipFromFrames("x", "Take 1", 10, take(11));
    expect(c.len).toBe(11); expect(c.keys["rig.hx"].length).toBe(11); expect(c.keys["rig.e.browL.Raise"].map((k) => k.f)).toEqual([0, 10]);
  });
  it("while it plays it drives the face; before / after it the values are neutral; loop + speed", () => {
    const { s, id } = make(); let s1 = addFClip(s, clipFromFrames(id, "Take 1", 10, take(11)));
    expect(R(applyPose(s1, 15), id).hx).toBeCloseTo(0.5); expect(R(applyPose(s1, 15), id).fv?.["mouth.Open"]).toBe(1); expect(R(applyPose(s1, 5), id).hx).toBe(0); expect(R(applyPose(s1, 25), id).hx).toBe(0);
    const c = fclipsOf(s1)[0]; s1 = setFClip(s1, c.id, { loop: 2 }); expect(durOf(fclipsOf(s1)[0])).toBe(22); expect(R(applyPose(s1, 26), id).hx).toBeCloseTo(0.5);      // second pass
    s1 = setFClip(s1, c.id, { loop: 1, speed: 2 }); expect(durOf(fclipsOf(s1)[0])).toBe(6); expect(localFrame(fclipsOf(s1)[0], 12)).toBe(4); expect(R(applyPose(s1, 12), id).hx).toBeCloseTo(0.4);
  });
  it("keys added inside a clip's range win for that value (the others still play); keys outside it keep their own frames", () => {
    const { s, id } = make(); let s1 = addFClip(s, clipFromFrames(id, "Take 1", 10, take(11)));
    s1 = setKey(s1, id, "rig.hx", 14, -1); const a = R(applyPose(s1, 18), id); expect(a.hx).toBe(-1); expect(a.fv?.["mouth.Open"] ?? 0).toBe(0); expect(R(applyPose(s1, 19), id).fv?.["mouth.Open"]).toBe(1);
    const s2 = setKey(addFClip(s, clipFromFrames(id, "T", 10, take(11))), id, "rig.hx", 40, -1); expect(R(applyPose(s2, 15), id).hx).toBeCloseTo(0.5); expect(R(applyPose(s2, 40), id).hx).toBe(-1);
    expect(clipVals(fclipsOf(s1), 15, s1.anim!.tracks[id])).not.toHaveProperty("rig.hx");
  });
  it("Break at a frame = two clips that play the same; Flatten = ordinary keys with the same values, the clip gone", () => {
    const { s, id } = make(); const s1 = setFClip(addFClip(s, clipFromFrames(id, "Take 1", 10, take(11))), fclipsOf(addFClip(s, clipFromFrames(id, "Take 1", 10, take(11))))[0]?.id ?? "", {});
    const base = addFClip(s, clipFromFrames(id, "Take 1", 10, take(11))), c = fclipsOf(base)[0]; void s1;
    const b = breakFClip(base, c.id, 14), parts = fclipsOf(b); expect(parts.map((q) => [q.at, q.len])).toEqual([[10, 4], [14, 7]]);
    for (const f of [11, 14, 18]) expect(R(applyPose(b, f), id).hx).toBeCloseTo(R(applyPose(base, f), id).hx!);
    const fl = flattenFClip(base, c.id); expect(fclipsOf(fl).length).toBe(0); expect(fl.anim!.tracks[id]["rig.hx"].length).toBe(11);
    for (const f of [10, 15, 20]) expect(R(applyPose(fl, f), id).hx).toBeCloseTo(R(applyPose(base, f), id).hx!);
  });
  it("a take recorded in a scene with no animation yet: the scene still plays (it went blank)", () => {
    const m = make(), s0: Scene = { ...m.s, anim: undefined }, s = addFClip(s0, clipFromFrames(m.id, "Take 1", 0, take(6)));
    expect(s.anim!.tracks).toEqual({}); expect(() => applyPose(s, 3)).not.toThrow(); expect(fclipsOf(s).length).toBe(1);
  });
});

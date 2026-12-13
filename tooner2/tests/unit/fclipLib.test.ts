// F8: facial clips copied / pasted onto another character (carried by part: the head bone, the face layers) and the library's
// Ready-made clips (the Face Puppet presets along a mouse path, made for the character they go on); fclip presets
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, rigOf } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { ensureFx } from "../../src/core/faceSetup";
import { quickSetup } from "../../src/core/head360Edit";
import { addFClip, clipFromFrames, fclipsOf } from "../../src/core/faceClips";
import { clipData, clipParts, placeClip, readyData, READY_CLIPS } from "../../src/core/fclipLib";
import { fpickLayer, headBoneOf } from "../../src/core/faceKeys";
import { makePreset, parsePresets } from "../../src/core/presets";
import type { Scene } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="face"><circle cx="100" cy="50" r="40"/></g><g id="eye_l"><ellipse cx="85" cy="45" rx="7" ry="5"/></g><g id="eye_r"><ellipse cx="115" cy="45" rx="7" ry="5"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g><g id="mouth"><ellipse cx="100" cy="70" rx="9" ry="3"/></g></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const add = (s0: Scene) => { const r = importCharacter(s0, SVG, "biped"); let s = autoAttachByNames(r.scene, r.id!).scene; s = quickSetup(applyRigs(s), r.id!); s = ensureFx(s, r.id!).scene; return { s: applyRigs(s), id: r.id! }; };
const two = () => { const a = add({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } } as Scene), b = add(a.s); return { s: b.s, a: a.id, b: b.id }; };

describe("F8 facial clip copy / paste + library", () => {
  it("a clip is carried by part: head tilt and per-frame part moves land on the other character's own bone / layers", () => {
    const { s, a, b } = two(), hbA = headBoneOf(s, a)!, hbB = headBoneOf(s, b)!, mA = fpickLayer(s, a, "mouth")!, mB = fpickLayer(s, b, "mouth")!;
    expect(hbA).toBeTruthy(); expect(mA).not.toBe(mB);
    const frames = Array.from({ length: 10 }, (_, i) => ({ "rig.hx": i / 9, ["rig.r." + hbA]: i, [`rig.k.${mA}.sy`]: i / 20, "rig.e.mouth.Open": i % 2 }));
    const s1 = addFClip(s, clipFromFrames(a, "Take", 0, frames)), d = clipData(s1, fclipsOf(s1)[0]);
    expect(Object.keys(d.keys).sort()).toEqual(["rig.e.mouth.Open", "rig.hx", "rig.k.@mouth.sy", "rig.r.@head"]);
    const r = placeClip(s1, b, d, 30); expect(r.dropped).toBe(0);
    expect(Object.keys(r.clip!.keys).sort()).toEqual(["rig.e.mouth.Open", "rig.hx", `rig.k.${mB}.sy`, "rig.r." + hbB].sort());
    expect(r.clip!.at).toBe(30); expect(r.clip!.char).toBe(b); expect(fclipsOf(r.scene, b).length).toBe(1);
    const p = applyPose(r.scene, 39), rb = rigOf(p.nodes[b])!; expect(rb.hx).toBeCloseTo(1); expect(rb.fv?.["mouth.Open"]).toBe(1);
    expect(rigOf(applyPose(r.scene, 39).nodes[a])!.hx).toBe(0);      // the original's own clip is at 0-10: neutral at 39
  });
  it("values the other face cannot show are left out (and counted)", () => {
    const { s, a, b } = two(), d = { name: "X", len: 5, keys: { "rig.e.mouth.Open": [{ f: 0, v: 1 }], "rig.e.mouth.No Such Shape": [{ f: 0, v: 1 }], "rig.k.@nothere.x": [{ f: 0, v: 3 }] } };
    const r = placeClip(s, b, d, 0); expect(r.dropped).toBe(2); expect(Object.keys(r.clip!.keys)).toEqual(["rig.e.mouth.Open"]);
    expect(placeClip(s, a, { name: "Y", len: 5, keys: { "rig.e.mouth.Nope": [{ f: 0, v: 1 }] } }, 0).clip).toBeNull();
  });
  it("Ready-made clips are made for the character: their length, what they move, blend 4 in / out", () => {
    const { s, a } = two(), talk = readyData(s, a, READY_CLIPS.find((q) => q.id === "talk")!, 24)!, nod = readyData(s, a, READY_CLIPS.find((q) => q.id === "nod")!, 24)!;
    expect(talk.len).toBe(72); expect(clipParts(talk.keys)).toContain("Mouth"); expect(clipParts(talk.keys)).toContain("Head"); expect(talk.blendIn).toBe(4); expect(talk.blendOut).toBe(4);
    expect(clipParts(nod.keys)).toEqual(["Head"]); expect(Math.min(...nod.keys["rig.hy"].map((k) => Number(k.v)))).toBeLessThan(-0.3);
    expect(READY_CLIPS.every((r) => readyData(s, a, r) !== null)).toBe(true);
  });
  it("a facial clip is a preset kind (saved / exported / imported like the others)", () => {
    const p = makePreset("fclip", "Shy look", { name: "Shy look", len: 3, keys: {} });
    expect(parsePresets(JSON.stringify(p), "fclip").length).toBe(1); expect(parsePresets(JSON.stringify(p), "pose").length).toBe(0);
  });
});

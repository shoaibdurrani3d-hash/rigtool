// The hand drawings of a 3D motion (owner 2026-12-30): a fist in a run, the next motion takes it back; a hand you pick rules from its frame on
import { describe, expect, it } from "vitest";
import { applyPose, autoKey, getProp, newAnim, setProp } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { mclipsOf, mend, putMClips } from "../../src/core/motionClips";
import LIB from "../../src/data/stickrigLib.json";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import type { GroupNode, Scene } from "../../src/core/types";
const lib = toLib3D(LIB as unknown as MotionLib), an = (id: string) => ({ kind: "lib" as const, anim: lib.anims.find((q) => q.id === id)! });
const start = () => { const b = addBody({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } }, newSpec("comic"), 960, 900), hand = (b.scene.nodes[b.id] as GroupNode).children.find((q) => b.scene.nodes[q].name === "hand_R")!; return { s: b.scene, id: b.id, p: "rig.p." + hand }; };
const at = (s: Scene, id: string, p: string, f: number) => Number(getProp(applyPose(s, f).nodes[id], p) ?? 0);
const clip = (s: Scene, id: string, m: string, f: number, loops: number): Scene => { const c = bakeMClip(s, id, an(m), { kind: "lib", id: m } as never, { ...M3_DEFAULT, loops, blend: 0, start: f }, f, m)!; return settleClips(putMClips(s, [...mclipsOf(s), c]), id); };
describe("hands of a 3D motion", () => {
  it("a run makes fists; the walk after it gives the own hand back", () => {
    const { s, id, p } = start(), a = clip(s, id, "run", 0, 1), end = mend(mclipsOf(a)[0]), b = clip(a, id, "walk", end, 1);
    expect(at(b, id, p, 6)).toBeGreaterThan(0); expect(at(b, id, p, end + 10)).toBe(0);
  });
  it("a hand you pick while the motion plays is a key of its own: it shows from that frame on, not before, also in the next motion", () => {
    const { s, id, p } = start(), a = clip(s, id, "run", 0, 2), end = mend(mclipsOf(a)[0]), m = clip(a, id, "walk", end, 1), s20 = applyPose(m, 20), was = at(m, id, p, 10), mine = was + 3;
    const k = autoKey(s20, { ...s20, nodes: { ...s20.nodes, [id]: setProp(s20.nodes[id], p, mine) } }, 20);
    expect(k.anim!.tracks[id]["mfix." + p]).toBeUndefined(); expect([10, 20, 30, end + 6].map((f) => at(k, id, p, f))).toEqual([was, mine, mine, mine]);
  });
});

// 3D-1: Import 3D Motion's mark in / out - only part of a motion is used (it starts at its own frame 0, travel / turn counted from the mark)
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { rigOf } from "../../src/core/rig";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyMotion3D, M3_DEFAULT, sourceLen, trimFrames, type M3Opts, type M3Source } from "../../src/core/motion3d";
import type { LibAnim, MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib, anim = (id: string): M3Source => ({ kind: "lib", anim: lib.anims.find((a) => a.id === id) as LibAnim });
const make = () => { const r = addStickPerson({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } }, 960, 900, 300); return { s: r.scene, id: r.id }; };
const O = (p: Partial<M3Opts>): M3Opts => ({ ...M3_DEFAULT, blend: 0, loops: 1, ...p });
const fr = (t: number) => ({ pose: { thR: t }, fw: {}, rx: 0, ry: 0, fwd: t * 2, lat: 0, yaw: t });

describe("3D-1 mark in / out", () => {
  it("trimFrames: frames [a, b] from 0, travel and turn counted from the mark in; none = the motion as it is", () => {
    const M = { at: fr, len: 20, keys: [0, 5, 10, 15, 20] }, T = trimFrames(M, 5, 15);
    expect(T.len).toBe(10); expect(T.keys).toEqual([0, 5, 10]); expect(T.at(0).pose.thR).toBe(5); expect(T.at(10).pose.thR).toBe(15);
    expect(T.at(0).fwd).toBe(0); expect(T.at(10).yaw).toBe(10); expect(T.at(99).pose.thR).toBe(15);
    expect(trimFrames(M)).toBe(M); expect(trimFrames(M, 0, 20)).toBe(M); expect(trimFrames(M, 18, 3).len).toBe(1);
  });
  it("a trimmed motion is shorter on the timeline and starts with the pose at its mark in", () => {
    const { s, id } = make(), src = anim("walk"), L = sourceLen(src);
    const full = applyMotion3D(s, id, src, O({})), part = applyMotion3D(s, id, src, O({ mIn: 6, mOut: Math.min(L, 18) }));
    expect(full.end - full.start).toBeGreaterThan(part.end - part.start); expect(part.end - part.start).toBeLessThanOrEqual(13);
    const at = (r: typeof full, f: number) => rigOf(applyPose(r.scene, f).nodes[id])!.pose.thR ?? 0;
    const want = rigOf(applyPose(full.scene, full.start + 6).nodes[id])!.pose.thR ?? 0;
    expect(at(part, part.start)).toBeCloseTo(want, 0);
  });
});

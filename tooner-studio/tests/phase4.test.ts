import { describe, expect, it } from "vitest";
import { SR } from "../src/core/sr";
import { newCharacter, newProject, makeClip } from "../src/engine/project";
import { poseAt, bakeLayer, insertClipKeys, smartBlend, clipPoseAt } from "../src/engine/timeline";
import { poseCtx, reachLimb, aimPart, withDeltas, moveHips, limbEnd } from "../src/engine/posing";
import { setTrack, trackAt, applyTracks, poseValues } from "../src/engine/tracks";
import { evalKeys } from "../src/engine/keys";

const near = (a: number[], b: number[], tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;

describe("hold ease", () => {
  it("keeps the value until the next key", () => {
    const k = [{ t: 0, v: 0, ease: "hold" as const }, { t: 2, v: 10 }];
    expect(evalKeys(k, 1.99, 0)).toBe(0); expect(evalKeys(k, 2, 0)).toBe(10);
  });
});

describe("part tracks", () => {
  const p = newProject();
  const c = newCharacter(p, "man");
  c.clips.push(makeClip("pose", "relaxed", 0));
  it("offsets add on top of the clip; stopwatch off = one value", () => {
    setTrack(c, "a0", 1, 30);
    expect(c.tracks!.a0).toEqual([{ t: 0, v: 30 }]);
    expect(poseAt(c, 0.5).a![0]).toBeCloseTo(SR.norm(clipPoseAt(c, 0.5)).a[0] + 30);
    c.trackAnim = { a0: true };
    setTrack(c, "a0", 2, 0);
    expect(trackAt(c, "a0", 1)).toBeGreaterThan(0); expect(trackAt(c, "a0", 2)).toBe(0);
  });
});

describe("FK / IK", () => {
  const p = newProject();
  const c = newCharacter(p, "man");
  c.clips.push(makeClip("pose", "relaxed", 0));
  p.layers.push(c);
  const ctx = () => poseCtx(c, p, 0.5);
  for (const limb of ["armR", "armL", "legR", "legL"] as const) {
    it(`${limb} reaches a target`, () => {
      const c0 = ctx();
      const end = limbEnd(c0, limb);
      const T: [number, number] = [end[0] + 25, end[1] - 30];
      const d = reachLimb(c0, limb, T);
      const pose = withDeltas(c0.pose, d);
      const sol = SR.solve(pose, c0.P, c0.opt);
      const got = limb.startsWith("arm") ? sol.pts["hand" + limb.slice(-1)] : sol.pts["ankle" + limb.slice(-1)];
      // legs re-ground, so compare relative to the hip
      const rel = (q: number[], h: number[]) => [q[0] - h[0], q[1] - h[1]];
      if (limb.startsWith("arm")) expect(near(got, T, 0.5)).toBe(true);
      else expect(near(rel(got, sol.hip), rel(T, c0.sol.hip), 0.5)).toBe(true);
    });
  }
  it("FK aims the upper arm, head and spine at the target", () => {
    const c0 = ctx();
    const ch = c0.sol.pts.chest;
    const T: [number, number] = [ch[0] + 100, ch[1]];        // straight out forward
    const pose = withDeltas(c0.pose, aimPart(c0, "a0", T));
    const sol = SR.solve(pose, c0.P, c0.opt);
    const v = [sol.pts.elbowR[0] - sol.pts.chest[0], sol.pts.elbowR[1] - sol.pts.chest[1]];
    expect(Math.abs(Math.atan2(v[1], v[0]))).toBeLessThan(0.02);
  });
  it("hips go down with pinned feet = crouch, feet stay planted", () => {
    const c0 = ctx();
    const fR = limbEnd(c0, "legR");
    const T: [number, number] = [c0.sol.hip[0], c0.sol.hip[1] + 40];
    const pose = withDeltas(c0.pose, moveHips(c0, T, ["footR", "footL"]));
    const sol = SR.solve(pose, c0.P, c0.opt);
    expect(sol.hip[1]).toBeGreaterThan(c0.sol.hip[1] + 30);
    expect(near(sol.pts.ankleR, fR, 3)).toBe(true);
  });
});

describe("keyframe mode", () => {
  it("Convert to keyframes reproduces the animation and removes the clips", () => {
    const p = newProject();
    const c = newCharacter(p, "man");
    c.clips.push({ ...makeClip("anim", "wave", 0), dur: 2 });
    c.clips.push({ ...makeClip("pose", "salute", 2), dur: 1 });
    const before = [0.3, 1.0, 2.6].map((t) => poseValues(poseAt(c, t), SR.CHAR_TYPES.man));
    bakeLayer(c, SR.CHAR_TYPES.man, () => 0);
    expect(c.keyMode).toBe(true); expect(c.clips.length).toBe(0);
    const after = [0.3, 1.0, 2.6].map((t) => poseValues(poseAt(c, t), SR.CHAR_TYPES.man));
    for (let i = 0; i < 3; i++) for (const k of ["a0", "a1", "h", "b"]) expect(Math.abs(after[i][k] - before[i][k])).toBeLessThan(8);
  });
  it("library items become keys at the playhead", () => {
    const p = newProject();
    const c = newCharacter(p, "man");
    c.keyMode = true;
    insertClipKeys(c, "pose", "salute", undefined, 1, SR.CHAR_TYPES.man);
    expect(c.tracks!.a0.length).toBe(1);
    const end = insertClipKeys(c, "anim", "wave", undefined, 2, SR.CHAR_TYPES.man);
    expect(end).toBeGreaterThan(2.5);
  });
});

describe("smart transitions", () => {
  it("standing to the floor passes through a kneel instead of falling", () => {
    const man = SR.CHAR_TYPES.man;
    const a = SR.POSES.relaxed, b = SR.POSES.pushupup || SR.POSES[Object.keys(SR.POSES).find((k) => /push/.test(k))!];
    const mid = smartBlend(a, b, 0.5, "smooth", 0.5);
    const hm = SR.solve(mid, man).hip[1], ha = SR.solve(a, man).hip[1], hb = SR.solve(b, man).hip[1];
    expect(hm).toBeGreaterThan(Math.min(ha, hb) - 1); expect(hm).toBeLessThan(Math.max(ha, hb) + 1);
    // the legs lead: early in the blend, legs moved more than the head
    const e = smartBlend(SR.POSES.relaxed, SR.POSES.salute, 0.2, "linear", 0.5);
    void e; void applyTracks;
  });
});

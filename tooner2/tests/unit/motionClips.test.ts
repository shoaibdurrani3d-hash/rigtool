// 3D-4 Motion clips: Apply to Timeline = ONE clip played live (move / loop / speed / trim / break give the same poses as the keys did),
// blend in from the clip before, Align with previous (feet), fixes on top (auto-key while a clip plays), Flatten and Collect keep the poses.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, autoKey, getProp, newAnim, poseNode } from "../../src/core/anim";
import { applyMotion3D, M3_DEFAULT, type M3Opts } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { addLayeredCharacter, CHAR_EXAMPLES } from "../fixtures/charExamples";
import { breakMClip, edgeMClip, FIX, fixFrames, mclipsOf, mend, ownAt, putMClips, setMClip } from "../../src/core/motionClips";
import { alignClips, bakeMClip, collectMClips, flattenMClip, settleClips } from "../../src/core/motionClipOps";
import { rigOf, setRigProp } from "../../src/core/rig";
import { ends } from "../../src/core/motion3d";
import { affApply, affOf } from "../../src/core/geom";
import LIB from "../../src/data/stickrigLib.json";
import type { Scene } from "../../src/core/types";

const lib3 = toLib3D(LIB as unknown as MotionLib), A = (id: string) => lib3.anims.find((a) => a.id === id)!;
const ben = () => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); return { s: r.scene, id: r.id }; };
const O = (o: Partial<M3Opts> = {}): M3Opts => ({ ...M3_DEFAULT, proj: 45, loops: 2, blend: 0, start: 0, ...o });
const clipOn = (s: Scene, id: string, anim: string, o: Partial<M3Opts> = {}, at = 0) => { const c = bakeMClip(s, id, { kind: "lib", anim: A(anim) }, { kind: "lib", id: anim }, O(o), at, A(anim).n)!; return settleClips(putMClips(s, [...mclipsOf(s), c]), id); };
const P = ["rig.r.uaR", "rig.f.thL", "rig.r.faL", "rig.view", "t.x", "rig.root.y"];
const vals = (s: Scene, id: string, f: number) => { const n = applyPose(s, f).nodes[id]; return P.map((p) => Number(getProp(n, p) ?? 0)); };
const near = (a: number[], b: number[], tol = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) <= tol * Math.max(1, Math.abs(b[i])));

describe("3D-4 motion clips", () => {
  it("one clip plays the same poses as the old keys (walk x2 at 45, root motion, foot contact)", () => {
    const b = ben(), keyed = applyMotion3D(b.s, b.id, { kind: "lib", anim: A("walk") }, O()).scene, clip = clipOn(b.s, b.id, "walk");
    const c = mclipsOf(clip, b.id)[0]; expect(mclipsOf(clip).length).toBe(1); expect(c.loop).toBe(2); expect(mend(c)).toBe(48);
    expect(clip.anim!.tracks[b.id]).toBeUndefined();      // no keys written
    for (const f of [0, 5, 12, 23, 24, 31, 47]) expect(near(vals(clip, b.id, f), vals(keyed, b.id, f), 2e-3)).toBe(true);
  });
  it("move / loop / speed / left-edge trim / break play the same motion at the new frames", () => {
    const b = ben(), s0 = clipOn(b.s, b.id, "walk"), c = mclipsOf(s0)[0];
    const moved = setMClip(s0, c.id, { at: 10 }); for (const f of [0, 7, 20]) expect(near(vals(moved, b.id, f + 10), vals(s0, b.id, f))).toBe(true);
    const looped = setMClip(s0, c.id, edgeMClip(c, "loop", 24)); expect(mend(mclipsOf(looped)[0])).toBe(72);
    expect(near(vals(looped, b.id, 50).slice(0, 3), vals(s0, b.id, 2).slice(0, 3))).toBe(true);      // 3rd pass = the 1st's bones...
    expect(vals(looped, b.id, 50)[4]).toBeGreaterThan(vals(s0, b.id, 47)[4] - 1e-6);      // ...further along the ground
    const fast = setMClip(s0, c.id, edgeMClip(c, "speed", -24)); expect(mclipsOf(fast)[0].speed).toBeCloseTo(2, 5);
    for (const f of [3, 10, 20]) expect(near(vals(fast, b.id, f).slice(0, 4), vals(s0, b.id, 2 * f).slice(0, 4))).toBe(true);
    const trim = setMClip(s0, c.id, edgeMClip(c, "left", 6)); expect(mclipsOf(trim)[0].at).toBe(6); for (const f of [6, 15, 40]) expect(near(vals(trim, b.id, f).slice(0, 4), vals(s0, b.id, f).slice(0, 4))).toBe(true);
    const br = breakMClip(s0, c.id, 20); expect(mclipsOf(br).length).toBe(2); for (const f of [0, 19, 20, 21, 40, 47]) expect(near(vals(br, b.id, f), vals(s0, b.id, f))).toBe(true);
  });
  it("Blend in: the next clip fades in from where the one before ended (no jump), Align feet: it starts where the walk stopped", () => {
    const b = ben(); let s = clipOn(b.s, b.id, "wave", { proj: 45, loops: 1 }, 0);
    s = clipOn(s, b.id, "sitdown", { proj: 45, loops: 1, blend: 8 }, 24);
    const sit = mclipsOf(s).find((q) => (q.src as { id: string }).id === "sitdown")!; expect(sit.blendIn).toBe(8);
    const a = vals(s, b.id, 23)[0], m = vals(s, b.id, 28)[0], e = vals(s, b.id, 33)[0]; expect(Math.abs(m - a)).toBeLessThan(Math.abs(e - a) + 1e-6); expect(Math.abs(m - a)).toBeGreaterThan(1e-3);
    // walk, then sit: with Align feet the sit starts where the walk ended; Off = back at the start
    let w = clipOn(b.s, b.id, "walk", { loops: 2 }, 0); w = clipOn(w, b.id, "sitdown", { loops: 1 }, 48);
    const st = mclipsOf(w).find((q) => (q.src as { id: string }).id === "sitdown")!; expect(st.align).toBe("feet");
    const ank = (sc: Scene, f: number) => { const n = applyPose(sc, f).nodes[b.id], e = ends(rigOf(n)!, ["shR", "shL"]).view, w = affOf(n.t); return { R: affApply(w, e.shR[0], e.shR[1]), L: affApply(w, e.shL[0], e.shL[1]) }; };
    const pe = ank(w, 47), down = pe.R[1] >= pe.L[1] ? "R" : "L", on = ank(w, 48);
    expect(Math.abs(on[down][0] - pe[down][0])).toBeLessThan(1.5);      // the standing foot stays on its spot
    const off = alignClips(setMClip(w, st.id, { align: "off" }), b.id), x0 = vals(off, b.id, 0)[4]; expect(Math.abs(vals(off, b.id, 48)[4] - x0)).toBeLessThan(1);      // Off: back where the walk began
  });
  it("fixes on top: posing during a clip writes a fix (the difference), it rides on the clip until the next fix key", () => {
    const b = ben(), s0 = clipOn(b.s, b.id, "walk"), f = 10, before = applyPose(s0, f), n = before.nodes[b.id], v0 = Number(getProp(n, "rig.r.uaR"));
    const after = { ...before, nodes: { ...before.nodes, [b.id]: setRigProp(n, "rig.r.uaR", v0 + 30) } }, keyed = autoKey(before, after, f);
    expect(keyed.anim!.tracks[b.id]?.["rig.r.uaR"]).toBeUndefined(); expect(keyed.anim!.tracks[b.id][FIX + "rig.r.uaR"].map((k) => [k.f, Math.round(Number(k.v))])).toEqual([[f - 4, 0], [f, 30]]);      // it comes in over 4 frames: what was before stays
    expect(Number(getProp(applyPose(keyed, f).nodes[b.id], "rig.r.uaR"))).toBeCloseTo(v0 + 30, 3);
    const g = 30, plain = Number(getProp(applyPose(s0, g).nodes[b.id], "rig.r.uaR")); expect(Number(getProp(applyPose(keyed, g).nodes[b.id], "rig.r.uaR"))).toBeCloseTo(plain + 30, 3);
    expect(fixFrames(keyed.anim!.tracks[b.id])).toEqual([{ f: f - 4, zero: true }, { f, zero: false }]); expect(Number(getProp(applyPose(keyed, f - 4).nodes[b.id], "rig.r.uaR"))).toBeCloseTo(Number(getProp(applyPose(s0, f - 4).nodes[b.id], "rig.r.uaR")), 3);
    expect(Number(getProp(poseNode(keyed, keyed.nodes[b.id], g), "rig.r.uaR"))).toBeCloseTo(plain + 30, 3);      // poseNode sees clips + fixes too
  });
  it("Flatten and Collect keep the poses", () => {
    const b = ben(); let s = clipOn(b.s, b.id, "walk", { loops: 1 }, 0); s = clipOn(s, b.id, "wave", { loops: 1, blend: 4 }, 24);
    const ref = [0, 10, 23, 26, 40].map((f) => vals(s, b.id, f));
    const col = collectMClips(s, b.id, 0, 60); expect(mclipsOf(col).length).toBe(1); expect(mclipsOf(col)[0].src.kind).toBe("collect");
    [0, 10, 23, 26, 40].forEach((f, i) => expect(near(vals(col, b.id, f), ref[i], 0.03)).toBe(true));
    const fl = flattenMClip(s, mclipsOf(s).find((q) => (q.src as { id: string }).id === "wave")!.id); expect(mclipsOf(fl).length).toBe(1);
    [0, 10, 23, 26, 40].forEach((f, i) => expect(near(vals(fl, b.id, f), ref[i], 0.05)).toBe(true));
  });
  it("example 28: three clips on Ben's 🎥 row, the wave aligned / blended, the hand-on-hip fix rides on the wave only", () => {
    const ex = CHAR_EXAMPLES.find((q) => q.id === "mclips")!.make(), s = ex.scene, id = ex.select!, cl = mclipsOf(s, id).sort((a, b) => a.at - b.at);
    expect(cl.map((c) => c.name)).toEqual(["Walk", "Wave", "Sit Down (on Chair)"]); expect(cl[1].align).toBe("feet"); expect(cl[2].blendIn).toBe(8);
    expect(fixFrames(s.anim!.tracks[id]).map((q) => q.zero)).toEqual([false, false, true]);
    const w = cl[1], mid = w.at + 10, n = applyPose(s, mid).nodes[id], plain = applyPose({ ...s, anim: { ...s.anim!, tracks: {} } }, mid).nodes[id];
    expect(Number(getProp(n, "rig.r.faL")) - Number(getProp(plain, "rig.r.faL"))).toBeCloseTo(95, 3);
    expect(Number(getProp(applyPose(s, mend(cl[2]) - 1).nodes[id], "rig.r.faL"))).toBeCloseTo(Number(getProp(applyPose({ ...s, anim: { ...s.anim!, tracks: {} } }, mend(cl[2]) - 1).nodes[id], "rig.r.faL")), 3);
  });
  it("Time Warp: the clip's own time runs on a curve - the first and last frame stay, the middle moves; Flatten keeps it; Break takes it off", () => {
    const b = ben(), clip = clipOn(b.s, b.id, "walk"), c = mclipsOf(clip, b.id)[0], last = mend(c) - 1;
    const warped = setMClip(clip, c.id, { tw: "accelerate", tws: 0.5 }), w = mclipsOf(warped, b.id)[0];
    expect(ownAt(w, c.at)).toEqual(ownAt(c, c.at)); expect(ownAt(w, last)![0]).toBeCloseTo(ownAt(c, last)![0], 6); expect(ownAt(w, last)![1]).toBe(ownAt(c, last)![1]);
    expect(near(vals(warped, b.id, 0), vals(clip, b.id, 0))).toBe(true); expect(near(vals(warped, b.id, last), vals(clip, b.id, last))).toBe(true);
    const lin = (q: typeof c, f: number) => { const o = ownAt(q, f)!; return o[0] - q.off + o[1] * q.len; };      // own frames played so far
    expect(lin(w, 12)).toBeLessThan(lin(c, 12) - 3);      // Accelerate: a slow start
    for (let f = c.at + 1; f <= last; f++) expect(lin(w, f)).toBeGreaterThanOrEqual(lin(w, f - 1) - 1e-9);      // never backwards
    expect(near(vals(warped, b.id, 12), vals(clip, b.id, 12))).toBe(false);
    const flat = flattenMClip(warped, w.id); expect(mclipsOf(flat, b.id).length).toBe(0); expect(near(vals(flat, b.id, 12), vals(warped, b.id, 12), 0.05)).toBe(true);
    const br = mclipsOf(breakMClip(warped, w.id, 20), b.id); expect(br.length).toBe(2); expect(br.every((q) => q.tw === undefined)).toBe(true);
    expect(ownAt(setMClip(clip, c.id, { tw: "linear" }) && { ...c, tw: "linear" as const }, 12)).toEqual(ownAt(c, 12));      // Linear = off
  });
});

// Cartoon Animator: "hold Alt and drag a template onto the character to replace the current clip". The new motion takes the old clip's
// place: same id, same start, same join with the clip before and the same layer settings; the old motion's trims, loops and speed go.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, getProp, newAnim } from "../../src/core/anim";
import { M3_DEFAULT, type M3Opts } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { mclipsOf, mend, putMClips, setMClip } from "../../src/core/motionClips";
import { bakeMClip, replaceMClip, settleClips } from "../../src/core/motionClipOps";
import LIB from "../../src/data/stickrigLib.json";
import type { Scene } from "../../src/core/types";

const lib3 = toLib3D(LIB as unknown as MotionLib), anims = lib3.anims.filter((a) => a.len > 8), A = anims[0], B = anims.find((a) => a.id !== A.id && a.len !== A.len) ?? anims[1], C = anims.find((a) => a.id !== A.id && a.id !== B.id)!;
const O = (o: Partial<M3Opts> = {}): M3Opts => ({ ...M3_DEFAULT, proj: 45, loops: 1, blend: 0, start: 0, ...o });
const person = () => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900); return { s: b.scene, id: b.id }; };
const bake = (s: Scene, id: string, a: typeof A, at: number) => bakeMClip(s, id, { kind: "lib", anim: a }, { kind: "lib", id: a.id }, O(), at, a.n)!;
const put = (s: Scene, id: string, a: typeof A, at: number) => settleClips(putMClips(s, [...mclipsOf(s), bake(s, id, a, at)]), id);
const pose = (s: Scene, id: string, f: number) => { const n = applyPose(s, f).nodes[id]; return ["rig.r.uaR", "rig.r.uaL", "rig.f.thL", "rig.f.thR", "rig.r.faL"].map((p) => Number(getProp(n, p) ?? 0)); };

describe("a motion takes the place of a clip", () => {
  it("same id, start and join; the new motion plays; the old trims and speed are gone", () => {
    const p = person(); let s = put(p.s, p.id, A, 0); const first = mclipsOf(s, p.id)[0]; s = put(s, p.id, B, mend(first)); const old = mclipsOf(s, p.id).find((c) => c.id !== first.id)!;
    s = setMClip(s, old.id, { blendIn: 6, curve: "damping", strength: 0.7, speed: 2, off: 3, len: Math.max(2, old.len - 6), mask: { _root: 1 }, fadeOut: 4 });
    const out = replaceMClip(s, old.id, (w, c) => bake(w, c.char, C, c.at)), n = mclipsOf(out, p.id).find((c) => c.id === old.id)!;
    expect(mclipsOf(out, p.id).length).toBe(2); expect(n.at).toBe(old.at); expect(n.src).toEqual({ kind: "lib", id: C.id, ...(n.src.kind === "lib" && n.src.d3 ? { d3: true } : {}) }); expect(n.name).toBe(C.n);
    expect([n.blendIn, n.curve, n.strength, n.fadeOut]).toEqual([6, "damping", 0.7, 4]); expect(n.mask).toEqual({ _root: 1 }); expect(n.speed ?? 1).toBe(1); expect(n.off).toBe(0); expect(n.len).toBe(n.full);
    expect(mclipsOf(out, p.id).find((c) => c.id === first.id)).toEqual(mclipsOf(s, p.id).find((c) => c.id === first.id));      // the clip before is untouched
    expect(out.anim!.frames).toBeGreaterThanOrEqual(mend(n));
  });
  it("it plays the new motion: the same poses as that motion put there fresh", () => {
    const p = person(), s = put(p.s, p.id, A, 10), old = mclipsOf(s, p.id)[0], out = replaceMClip(s, old.id, (w, c) => bake(w, c.char, B, c.at)), fresh = put(p.s, p.id, B, 10), mid = 10 + Math.floor(B.len / 2);
    const a = pose(out, p.id, mid), b = pose(fresh, p.id, mid); a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 3)); expect(pose(s, p.id, mid).some((v, i) => Math.abs(v - a[i]) > 0.5)).toBe(true);
  });
  it("an unknown clip, or a motion that cannot be made, changes nothing", () => {
    const p = person(), s = put(p.s, p.id, A, 0); expect(replaceMClip(s, "nothing", () => null)).toBe(s); expect(replaceMClip(s, mclipsOf(s)[0].id, () => null)).toBe(s);
  });
});

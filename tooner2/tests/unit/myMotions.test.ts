// 3D-9 ★ My 3D motions + retarget, and projection keys inside a clip: a clip saved without the character's own ids, put back on Ben
// (the same values), on a short stick kid (bone turns copied, hip / root motion scaled by leg length), a part the kid lacks skipped;
// a clip whose projection turns 0 -> 90 between two keys.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, getProp, newAnim } from "../../src/core/anim";
import { legOf, M3_DEFAULT, type M3Opts } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import { addStickPerson } from "../../src/core/stickPerson";
import { mclipsOf, putMClips } from "../../src/core/motionClips";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { boneMap } from "../../src/core/boneMap";
import { clipFromMotion, MINC_ALL, motionFromClip } from "../../src/core/myMotions";
import { rigOf } from "../../src/core/rig";
import LIB from "../../src/data/stickrigLib.json";
import type { Scene } from "../../src/core/types";

const lib3 = toLib3D(LIB as unknown as MotionLib), A = (id: string) => lib3.anims.find((a) => a.id === id)!;
const O = (o: Partial<M3Opts> = {}): M3Opts => ({ ...M3_DEFAULT, proj: 0, loops: 1, blend: 0, start: 0, ...o });
const setup = () => { const b = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }), k = addStickPerson(b.scene, 900, 500, 180, "Kid"); return { s: k.scene, ben: b.id, kid: k.id }; };
const val = (s: Scene, id: string, p: string, f: number) => Number(getProp(applyPose(s, f).nodes[id], p) ?? 0);

describe("3D-9 my 3D motions", () => {
  it("save = generic keys; back on Ben = the same motion; on the kid = bone turns as they are, hip drop scaled by leg length", () => {
    const { s, ben, kid } = setup(), c = bakeMClip(s, ben, { kind: "lib", anim: A("t3_kneeldown") }, { kind: "lib", id: "t3_kneeldown" }, O(), 0, "Kneel")!;
    const { m } = motionFromClip(s, c, MINC_ALL), rb = rigOf(s.nodes[ben])!, rk = rigOf(s.nodes[kid])!, bmB = boneMap(rb), bmK = boneMap(rk);
    expect(Object.keys(m.keys)).toContain("rig.r.@thL"); expect(Object.keys(m.keys).some((p) => p.includes(bmB.thL!) && bmB.thL !== "thL")).toBe(false);
    expect(m.leg).toBeCloseTo(legOf(rb), 3);
    // back on Ben
    const back = clipFromMotion(s, ben, m, { id: "x", name: "Kneel" }, 0); expect(back.kLeg).toBeCloseTo(1, 5);
    const sB = settleClips(putMClips(s, [back.clip!]), ben), sO = settleClips(putMClips(s, [c]), ben);
    for (const f of [0, 12, 23]) for (const p of ["rig.r." + bmB.thL, "rig.f." + bmB.shR, "rig.root.y"]) expect(val(sB, ben, p, f)).toBeCloseTo(val(sO, ben, p, f), 2);
    // on the kid
    const onKid = clipFromMotion(s, kid, m, { id: "x", name: "Kneel" }, 0), kL = legOf(rk) / legOf(rb); expect(onKid.kLeg).toBeCloseTo(kL, 5); expect(kL).toBeLessThan(0.5);
    const sK = settleClips(putMClips(s, [onKid.clip!]), kid);
    expect(val(sK, kid, "rig.r." + bmK.thL, 12)).toBeCloseTo(val(sO, ben, "rig.r." + bmB.thL, 12), 2);
    const dropB = val(sO, ben, "rig.root.y", 23) - val(sO, ben, "rig.root.y", 0), dropK = val(sK, kid, "rig.root.y", 23) - val(sK, kid, "rig.root.y", 0);
    expect(Math.abs(dropB)).toBeGreaterThan(5); expect(dropK).toBeCloseTo(dropB * kL, 1);
    expect(onKid.clip!.src).toEqual({ kind: "my", id: "x", name: "Kneel" });
  });
  it("a part the character does not have is skipped and named", () => {
    const { s, kid } = setup(), m = { v: 1 as const, len: 10, leg: 100, arm: 80, inc: MINC_ALL, from: "Ben", keys: { "rig.fc.@haL/0.index": [{ f: 0, v: 0 }, { f: 9, v: 100 }], "rig.r.#Tail": [{ f: 0, v: 5 }] } };
    const r = clipFromMotion(s, kid, m, { id: "y", name: "Fist" }, 0);
    expect(r.skipped.length).toBe(2); expect(r.skipped.join(" ")).toMatch(/bone hand/); expect(r.skipped.join(" ")).toMatch(/Tail/);
    expect(Object.keys(r.clip!.keys)).toEqual(["t.x"]);
  });
  it("projection keys inside a clip: the character turns from 0 to 90 degrees while it walks", () => {
    const { s, ben } = setup(), c = bakeMClip(s, ben, { kind: "lib", anim: A("walk") }, { kind: "lib", id: "walk" }, O({ loops: 2, pk: [{ f: 0, v: 0 }, { f: 20, v: 90 }] }), 0, "Walk")!;
    const s1 = settleClips(putMClips(s, [...mclipsOf(s), c]), ben), v0 = val(s1, ben, "rig.view", 0), v10 = val(s1, ben, "rig.view", 10), v20 = val(s1, ben, "rig.view", 20);
    expect(v20 - v0).toBeCloseTo(90, 0); expect(v10 - v0).toBeGreaterThan(30); expect(v10 - v0).toBeLessThan(60);
    expect(c.loop).toBe(1); expect(c.full).toBeGreaterThan(40); expect(val(s1, ben, "rig.view", 36) - v0).toBeCloseTo(90, 0);      // 2 loops baked in: the 2nd pass stays at the side (no extra turn)
  });
});

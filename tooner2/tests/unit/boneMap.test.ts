// 3D-L: the motion library + 3D motion on any biped skeleton (core/boneMap.ts): the person skeleton (unchanged), a stickman (no chest,
// neck, hands, feet) and a full body (3-bone spine, shoulders, toes, mocap names) - the same pose looks the same on all three.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { boneTip, poseBones, restAt, rigOf, withPins, type Bone, type Rig } from "../../src/core/rig";
import { autoMap, boneMap, roleOfName } from "../../src/core/boneMap";
import { canUseLibrary, capturePose, libMissing, libPoseRig, myPoseRig, type MotionLib } from "../../src/core/motionLib";
import { applyMotion3D, M3_DEFAULT } from "../../src/core/motion3d";
import { toLib3D } from "../../src/core/lib3d";
import { fullBodySkeleton, stickmanSkeleton } from "../../src/core/skelVariants";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib, lib3 = toLib3D(lib);
const make = (kind: "person" | "stick" | "full") => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); let s = r.scene; if (kind === "stick") s = stickmanSkeleton(s, r.id); if (kind === "full") s = fullBodySkeleton(s, r.id); return { s, id: r.id, r: rigOf(s.nodes[r.id])! }; };
// a bone's direction on screen (deg) and where its tip is, as seen in view a
const dirOf = (r: Rig, id: string, a: number) => { const M = poseBones(withPins({ ...r, view: a }, a), a), m = M.get(id)!; return (Math.atan2(m[1], m[0]) * 180) / Math.PI; };
const tipOf = (r: Rig, id: string, a: number) => { const M = poseBones(withPins({ ...r, view: a }, a), a), b = r.bones.find((q) => q.id === id)!; return boneTip(M.get(id)!, restAt(b, a).len); };
const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

describe("3D-L bone mapping", () => {
  it("finds the slots on every kind of skeleton", () => {
    const P = make("person"), S = make("stick"), F = make("full");
    expect(boneMap(P.r)).toEqual(Object.fromEntries(["hips", "chest", "neck", "head", "uaR", "faR", "haR", "uaL", "faL", "haL", "thR", "shR", "ftR", "thL", "shL", "ftL"].map((k) => [k, k])));
    expect(boneMap(S.r)).toEqual({ hips: "body", head: "skull", uaR: "armR1", faR: "armR2", uaL: "armL1", faL: "armL2", thR: "legR1", shR: "legR2", thL: "legL1", shL: "legL2" });
    const fm = boneMap(F.r); expect(fm.chest).toBe("Spine2"); expect(fm.uaR).toBe("RightArm"); expect(fm.ftL).toBe("LeftFoot"); expect(fm.neck).toBe("Neck");
    expect([P, S, F].every((q) => canUseLibrary(q.r))).toBe(true); expect(libMissing(S.r)).toEqual(["chest", "neck", "haR", "haL", "ftR", "ftL"]);
    // a skeleton with roles left as "extra": found by the names (mocap / Biped names)
    const nm: Bone[] = ["Pelvis", "Spine", "Neck", "Head", "R Clavicle", "R UpperArm", "R Forearm", "R Hand", "L Clavicle", "L UpperArm", "L Forearm", "L Hand", "R Thigh", "R Calf", "R Foot", "L Thigh", "L Calf", "L Foot"].map((n, i) => ({ id: "j" + i, name: n, role: "extra", side: "C", parent: null, rest: {} }) as Bone);
    const par: Record<number, number> = { 1: 0, 2: 1, 3: 2, 4: 1, 5: 4, 6: 5, 7: 6, 8: 1, 9: 8, 10: 9, 11: 10, 12: 0, 13: 12, 14: 13, 15: 0, 16: 15, 17: 16 }; for (const [k, v] of Object.entries(par)) nm[+k].parent = "j" + v;
    expect(autoMap({ bones: nm } as unknown as Rig)).toEqual({ hips: "j0", chest: "j1", neck: "j2", head: "j3", uaR: "j5", faR: "j6", haR: "j7", uaL: "j9", faL: "j10", haL: "j11", thR: "j12", shR: "j13", ftR: "j14", thL: "j15", shL: "j16", ftL: "j17" });
    expect(roleOfName("mixamorig:LeftUpLeg")).toBe("thigh"); expect(roleOfName("RightShoulder")).toBe("clav");
    // the owner's change wins ("" = no bone)
    expect(boneMap({ ...F.r, libMap: { ftL: "" , haR: "RightForeArm" } }).ftL).toBeUndefined();
  });
  it("a 2D and a 3D library pose look the same on the person, the stickman and the full body (arms, legs, head)", () => {
    const P = make("person"), S = make("stick"), F = make("full"), sm = boneMap(S.r), fm = boneMap(F.r);
    for (const [pid, use3] of [[lib.poses[0].id, false], [lib.poses[0].id, true], ...lib.poses.filter((p) => /cheer|wave|kick|bow|sit/i.test(p.n)).slice(0, 6).map((p) => [p.id, true] as [string, boolean])] as [string, boolean][]) {
      const p = (use3 ? lib3 : lib).poses.find((q) => q.id === pid) ?? lib.poses[0];
      const rp = libPoseRig(P.r, p), rs = libPoseRig(S.r, p), rf = libPoseRig(F.r, p), a = p.v === "f" ? 0 : 90;
      for (const k of ["uaR", "faR", "uaL", "faL", "thR", "shR", "thL", "shL", "head"]) {
        expect(Math.abs(wrap(dirOf(rf, fm[k], a) - dirOf(rp, k, a))), `${p.id} full ${k}`).toBeLessThan(6);
        if (sm[k]) expect(Math.abs(wrap(dirOf(rs, sm[k], a) - dirOf(rp, k, a))), `${p.id} stick ${k}`).toBeLessThan(6);
      }
      // the full body's spine: the bend shared by its 3 bones (by length), the shoulders stay at rest
      expect(rf.pose.RightShoulder ?? 0).toBe(0); expect(Math.abs((rf.fw?.Spine ?? 0) - 3 * (rf.fw?.Spine2 ?? 0))).toBeLessThan(1e-6);      // shared by length: 60% / 20% / 20%
    }
  });
  it("a pose saved on one skeleton plays on another; 3D Motion (library walk) runs on all three", () => {
    const P = make("person"), S = make("stick"), F = make("full");
    const p = lib3.poses.find((q) => q.v === "f" && (q.a?.[0] ?? 0) > 60)!, mine = { id: "m", n: "m", cat: "User Created", native: capturePose(libPoseRig(F.r, p)) };
    const back = myPoseRig(P.r, mine), ref = libPoseRig(P.r, p);
    for (const k of ["uaR", "faR", "thL"]) expect(Math.abs(wrap(dirOf(back, k, 0) - dirOf(ref, k, 0)))).toBeLessThan(2);
    const walk = lib3.anims.find((a) => a.id === "walk") ?? lib3.anims.find((a) => !!a.travel)!;
    for (const q of [P, S, F]) {
      const out = applyMotion3D(q.s, q.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 45, loops: 1 }), tr = out.scene.anim!.tracks[q.id];
      const m = boneMap(q.r); expect(tr["rig.f." + m.thR]?.length, q.id).toBeGreaterThan(3);
      const ys = (tr["rig.f." + m.thR] ?? []).map((k) => k.v as number); expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(20);      // the legs swing
    }
    // the full body's shoulders and toes are not keyed with motion of their own; its spine bones are
    const o = applyMotion3D(F.s, F.id, { kind: "lib", anim: walk }, { ...M3_DEFAULT, proj: 0, loops: 1 }).scene.anim!.tracks[F.id];
    expect(o["rig.r.Spine1"]?.length).toBeGreaterThan(0); expect((o["rig.r.RightShoulder"] ?? []).every((k) => k.v === 0)).toBe(true); expect(o["rig.r.RightToeBase"]).toBeUndefined();
    void tipOf;
  });
});

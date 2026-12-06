// V5.1 true 3D (owner 2026-12-06: "on some animations hands and legs are cutting out on character rotation view"): a bone's two angles are a
// real 3D turn, projected per view. Small angles = the old blend exactly (nothing that worked changes); a pose aimed at the camera keeps its
// shape from the front / back (Fight Idle's guard: the fists stay up instead of the forearms hanging down); posing / IK stay exact.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { addStickPerson } from "../../src/core/stickPerson";
import { boneAngle, boneTip, dispRot, poseBones, restAt, rigOf, setRig, solveIK2, turnBone, viewRig, type Rig } from "../../src/core/rig";
import { applyLibAnim, type LibAnim, type MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib, A = (id: string) => lib.anims.find((a) => a.id === id) as LibAnim;
const make = () => addStickPerson({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } }, 960, 900, 300);
const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

describe("true 3D views", () => {
  it("small angles: exactly the old blend (side x cos + forward x sin down the chain)", () => {
    const { scene, id } = make(), r0 = rigOf(scene.nodes[id])!;
    const r: Rig = { ...r0, pose: { uaR: 4, faR: -3, thL: 2, shL: -4 }, fw: { uaR: 5, faR: 6, thL: -4, shL: 5 } };
    for (const a of [0, 30, 60, 90, 120, 150, 180]) {
      const M = poseBones(r, a), by = new Map(r.bones.map((b) => [b.id, b]));
      for (const id2 of ["faR", "shL"]) {
        let sum = 0; for (let b = by.get(id2); b && b.parent; b = by.get(b.parent)) sum += dispRot(r, b, a);      // the blend, summed down the chain (the hips do not turn here)
        const want = restAt(by.get(id2)!, a).ang + sum;
        expect(Math.abs(wrap(boneAngle(M.get(id2)!) - want)), `${id2} at ${a}`).toBeLessThan(0.15);
      }
    }
  });
  it("Fight Idle's guard keeps the fists up seen from the front and the back (they hung down before)", () => {
    const { scene, id } = make(); let s = applyLibAnim(scene, id, A("fightidle"), { start: 0, loops: 1, travel: false }).scene;
    for (const v of [0, 180, 45, 90]) {
      s = setRig(s, id, (q) => ({ ...q, view: v }));
      const r = rigOf(applyPose(s, 4).nodes[id])!, vr = viewRig(r), a = v > 180 ? 360 - v : v, M = poseBones(vr, a);
      for (const sd of ["R", "L"]) {
        const el = boneTip(M.get("ua" + sd)!, restAt(vr.bones.find((b) => b.id === "ua" + sd)!, a).len), hd = boneTip(M.get("fa" + sd)!, restAt(vr.bones.find((b) => b.id === "fa" + sd)!, a).len);
        expect(hd[1], `view ${v}: the ${sd} fist above its elbow`).toBeLessThan(el[1]);
      }
    }
  });
  it("posing stays exact: a bone swung far forward turns by what you drag, in every view", () => {
    const { scene, id } = make(), r = { ...rigOf(scene.nodes[id])!, fw: { faR: 110, uaR: 40 }, pose: { faR: 15 } };
    for (const a of [0, 20, 45, 70, 90, 120, 160, 180]) {
      const m0 = poseBones(r, a).get("faR")!, m1 = poseBones(turnBone(r, "faR", 25, a), a).get("faR")!;
      expect(wrap(boneAngle(m1) - boneAngle(m0)), `view ${a}`).toBeCloseTo(25, 3);
    }
  });
  it("IK reaches its target exactly between the front and the side (a bend toward the camera shortens the limb)", () => {
    const { scene, id } = make(), r = rigOf(scene.nodes[id])!;
    for (const a of [30, 60, 135, 160]) {
      const M = poseBones(r, a), sh = M.get("uaR")!, t: [number, number] = [sh[4] + 30, sh[5] + 55];
      const q = solveIK2(r, "uaR", "faR", t[0], t[1], a), M2 = poseBones(q, a), tip = boneTip(M2.get("faR")!, restAt(q.bones.find((b) => b.id === "faR")!, a).len);
      expect(Math.hypot(tip[0] - t[0], tip[1] - t[1]), `view ${a}`).toBeLessThan(0.5);
    }
  });

  it("the hips' forward bend is a 3D pitch of the whole body: the same as before from the side; from the front / back the body leans toward / away (shorter), not upright", () => {
    const a = make(), r0 = rigOf(a.scene.nodes[a.id])!, hips = r0.bones.find((b) => !b.parent)!, head = r0.bones.find((b) => b.id === "head")!;
    const up = (r: Rig, v: number) => { const M = poseBones(r, v); return M.get(hips.id)![5] - M.get(head.id)![5]; }, bent = { ...r0, fw: { ...(r0.fw ?? {}), [hips.id]: 80 } };
    expect(up(bent, 0)).toBeLessThan(up(r0, 0) * 0.45); expect(up(bent, 180)).toBeLessThan(up(r0, 180) * 0.45);      // seen end-on: much shorter
    expect(Math.abs(up(bent, 90))).toBeLessThan(up(r0, 90) * 0.3);      // from the side: lying forward (as before)
    const crawl = applyPose(applyLibAnim(a.scene, a.id, A("crawl"), { start: 0, loops: 1, travel: false }).scene, 20), r = rigOf(crawl.nodes[a.id])!;
    expect(up(r, 180)).toBeLessThan(up(r0, 180) * 0.6);      // crawling seen from the back: low, not standing
  });
});

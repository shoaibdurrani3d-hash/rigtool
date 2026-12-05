// E2 Bones & IK: which bones carry an IK handle (default hands / feet, set per bone), the bend direction of an IK limb, mirror pose, limits.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { boneTip, clampRig, ikChain, isIkEnd, mirrorPose, poseBones, restAt, rigOf, solveIK2, turnBone, type Rig } from "../../src/core/rig";

const rig = (): Rig => { const a = addStickPerson(emptyScene(), 500, 800, 300); return rigOf(a.scene.nodes[a.id])!; };
const b = (r: Rig, id: string) => r.bones.find((q) => q.id === id)!;
const withBone = (r: Rig, id: string, p: object): Rig => ({ ...r, bones: r.bones.map((q) => (q.id === id ? { ...q, ...p } : q)) });
const elbow = (r: Rig) => { const M = poseBones(r, 0); return [M.get("faR")![4], M.get("faR")![5]]; };
describe("Bones & IK (E2)", () => {
  it("IK handles: hands / feet by default; a bone can be switched to FK, another to IK (needs two bones above it)", () => {
    const r = rig(); expect(isIkEnd(r, b(r, "haR"))).toBe(true); expect(isIkEnd(r, b(r, "faR"))).toBe(false);
    expect(isIkEnd(withBone(r, "haR", { ik: false }), b(withBone(r, "haR", { ik: false }), "haR"))).toBe(false);
    const r2 = withBone(r, "head", { ik: true }); expect(isIkEnd(r2, b(r2, "head"))).toBe(true); expect(ikChain(r2, "head")).toEqual(["neck", "head"]);
  });
  it("bend direction: the elbow goes to the chosen side; the hand reaches the target either way", () => {
    const r = rig(), M = poseBones(r, 0), ua = M.get("uaR")!, L = restAt(b(r, "uaR"), 0).len + restAt(b(r, "faR"), 0).len, tx = ua[4], ty = ua[5] + L * 0.6;      // straight below, the arm bent
    const A = solveIK2(withBone(r, "faR", { bend: 1 }), "uaR", "faR", tx, ty, 0), B = solveIK2(withBone(r, "faR", { bend: -1 }), "uaR", "faR", tx, ty, 0);
    const ea = elbow(A), eb = elbow(B); expect(Math.sign(ea[0] - tx)).toBe(-Math.sign(eb[0] - tx)); expect(Math.abs(ea[0] - eb[0])).toBeGreaterThan(10);
    for (const q of [A, B]) { const m = poseBones(q, 0).get("faR")!, [x, y] = boneTip(m, restAt(b(q, "faR"), 0).len); expect(Math.hypot(x - tx, y - ty)).toBeLessThan(1); }
  });
  it("mirror pose: the right arm's pose goes to the left arm, flipped; limits clamp a turn", () => {
    const r = { ...rig(), pose: { uaR: 40, faR: -30 } }, m = mirrorPose(r); expect(m.pose.uaL).toBe(-40); expect(m.pose.faL).toBe(30); expect(m.pose.uaR).toBeUndefined();
    const lim = withBone(rig(), "uaR", { min: -10, max: 10 }); expect(clampRig(turnBone(lim, "uaR", 60, 0)).pose.uaR).toBe(10);
  });
});

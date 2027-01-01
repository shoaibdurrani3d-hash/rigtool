// 🤝 Contact: a hand of one character holds on to another character or to an object for some frames (handshake, hug, hand on a shoulder)
import { describe, expect, it } from "vitest";
import { addNodes, emptyScene } from "../../src/core/doc";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { addHold, applyHolds, bonesSeen, cleanHolds, holdPoint, holdWeight, holdsOf, pickHoldTarget, removeHold, setHold, type Hold } from "../../src/core/holds";
import { rigOf, setRig } from "../../src/core/rig";
import type { Scene, ShapeNode } from "../../src/core/types";

const two = () => { let s: Scene = { ...emptyScene(), anim: newAnim() }; const a = addBody(s, newSpec("comic"), 800, 900); s = a.scene; const b = addBody(s, newSpec("comic"), 905, 900); s = b.scene; return { s, a: a.id, b: b.id }; };
const bone = (s: Scene, id: string, role: string, side: string) => rigOf(s.nodes[id])!.bones.find((q) => q.role === role && (q.side ?? "") === side)!.id;
const palm = (s: Scene, id: string, b: string): [number, number] => { const q = bonesSeen(s, id)!.pts.get(b)!; return [(q.h[0] + q.t[0]) / 2, (q.h[1] + q.t[1]) / 2]; };
const d = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);

describe("a hand holds on to the other character", () => {
  it("how much it holds: eases in before its first frame and out after its last", () => {
    const h = { f0: 20, f1: 40, ease: 4 } as Hold; expect([10, 16, 18, 20, 30, 40, 42, 44, 60].map((f) => +holdWeight(h, f).toFixed(3))).toEqual([0, 0, 0.5, 1, 1, 1, 0.5, 0, 0]); expect(holdWeight({ ...h, ease: 0 }, 19)).toBe(0);
  });
  it("the hand lies on the other one's chest while it holds, and is free before and after", () => {
    const { s, a, b } = two(), hand = bone(s, a, "hand", "L"), chest = rigOf(s.nodes[b])!.bones.find((q) => q.role === "chest" || q.id === "chest")!.id, free = palm(applyPose(s, 0), a, hand);
    const r = addHold(s, { char: a, end: hand, to: b, bone: chest, at: 0.5, f0: 10, f1: 30, ease: 4 }), T = holdPoint(applyPose(r.scene, 20), holdsOf(r.scene)[0])!;
    expect(d(free, T)).toBeGreaterThan(30); expect(d(palm(applyPose(r.scene, 20), a, hand), T)).toBeLessThan(4); expect(d(palm(applyPose(r.scene, 10), a, hand), T)).toBeLessThan(4); expect(d(palm(applyPose(r.scene, 30), a, hand), T)).toBeLessThan(4);
    expect(d(palm(applyPose(r.scene, 0), a, hand), free)).toBeLessThan(0.01); expect(d(palm(applyPose(r.scene, 40), a, hand), free)).toBeLessThan(0.01);
    const half = d(palm(applyPose(r.scene, 8), a, hand), free); expect(half).toBeGreaterThan(5); expect(half).toBeLessThan(d(free, T) - 5);      // on its way there
    expect(JSON.stringify(rigOf(applyPose(r.scene, 20).nodes[b])!.pose)).toBe(JSON.stringify(rigOf(applyPose(s, 20).nodes[b])!.pose));      // the other one is not moved
    // the app carries the posed scene on from frame to frame: after the hold the hand is free again, and no lock of the character's own is made
    let run = r.scene; for (const f of [5, 12, 20, 28, 33, 36, 45]) run = applyPose(run, f); expect(rigOf(run.nodes[a])!.hp).toBeUndefined(); expect(rigOf(run.nodes[a])!.pins).toBeUndefined(); expect(d(palm(run, a, hand), free)).toBeLessThan(0.01);
    const mid = applyPose(applyPose(r.scene, 5), 20); expect(d(palm(mid, a, hand), T)).toBeLessThan(4); expect(rigOf(removeHold(mid, r.id).nodes[a])!.hp).toBeUndefined();      // taken away: it lets go at once
  });
  it("it follows: the other one moves, the hand goes along", () => {
    const { s, a, b } = two(), hand = bone(s, a, "hand", "L"), upper = bone(s, b, "upperArm", "R"); let q = addHold(s, { char: a, end: hand, to: b, bone: upper, at: 0, f0: 0, f1: 60 }).scene;
    q = setKey(setKey(q, b, "t.y", 0, 900), b, "t.y", 40, 860); const p0 = palm(applyPose(q, 0), a, hand), p1 = palm(applyPose(q, 40), a, hand); expect(p0[1] - p1[1]).toBeGreaterThan(25);
    for (const f of [0, 20, 40]) expect(d(palm(applyPose(q, f), a, hand), holdPoint(applyPose(q, f), holdsOf(q)[0])!)).toBeLessThan(5);
  });
  it("meet half way (a handshake): both hands come to the same point", () => {
    const { s, a, b } = two(), ha = bone(s, a, "hand", "L"), hb = bone(s, b, "hand", "R"), q = addHold(s, { char: a, end: ha, to: b, bone: hb, f0: 0, f1: 20, meet: 1 }).scene, P = applyPose(q, 10), fa = palm(applyPose(s, 10), a, ha), fb = palm(applyPose(s, 10), b, hb), mid: [number, number] = [(fa[0] + fb[0]) / 2, (fa[1] + fb[1]) / 2];
    expect(d(palm(P, a, ha), palm(P, b, hb))).toBeLessThan(6); expect(d(palm(P, a, ha), mid)).toBeLessThan(5);
  });
  it("a character that faces the other way holds on just the same", () => {
    const { s, a, b } = two(), hips = rigOf(s.nodes[b])!.bones.find((q) => !q.parent)!.id;      // (with the hand that is on the other one's side in that view)
    for (const view of [45, 300, 180, 135, 225]) { const t = setRig(s, a, (r) => ({ ...r, view })), T0 = holdPoint(applyPose(t, 5), { to: b, bone: hips, at: 1 })!, hand = [bone(s, a, "hand", "L"), bone(s, a, "hand", "R")].sort((x, y) => d(palm(applyPose(t, 5), a, x), T0) - d(palm(applyPose(t, 5), a, y), T0))[0];
      const q = addHold(t, { char: a, end: hand, to: b, bone: hips, at: 1, f0: 0, f1: 10 }).scene, P = applyPose(q, 5); expect(d(palm(P, a, hand), holdPoint(P, holdsOf(q)[0])!), "view " + view).toBeLessThan(6); }
  });
  it("on to an object; picking by a click; a deleted character takes its holds along", () => {
    let { s, a, b } = two(); const hand = bone(s, a, "hand", "L"); s = addNodes(s, [{ id: "knob", kind: "shape", name: "Knob", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 880, y: 700, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 6, ry: 6 }, fill: { type: "solid", color: "#ffcc00" }, stroke: null } as unknown as ShapeNode]);
    const r = addHold(s, { char: a, end: hand, to: "knob", f0: 0, f1: 10 }), P = applyPose(r.scene, 5); expect(d(palm(P, a, hand), [880, 700])).toBeLessThan(3);
    const B = bonesSeen(s, b)!.pts.get(bone(s, b, "hand", "L"))!, hit = pickHoldTarget(s, B.t[0], B.t[1], a, 12)!; expect(hit.to).toBe(b); expect(hit.bone).toBe(bone(s, b, "hand", "L")); expect(hit.at).toBe(1); expect(pickHoldTarget(s, 100, 100, a, 12)).toBeNull(); expect(pickHoldTarget(s, B.t[0], B.t[1], b, 12)?.to ?? a).toBe(a);
    const nodes = { ...r.scene.nodes }; delete nodes.knob; const gone = cleanHolds({ ...r.scene, nodes, root: r.scene.root.filter((q) => q !== "knob") }); expect(holdsOf(gone).length).toBe(0); expect(applyHolds(gone, 5)).toBe(gone);
    expect(holdsOf(setHold(r.scene, r.id, { f1: 50 }))[0].f1).toBe(50); expect(holdsOf(removeHold(r.scene, r.id)).length).toBe(0); expect("holds" in removeHold(r.scene, r.id)).toBe(false);
  });
});

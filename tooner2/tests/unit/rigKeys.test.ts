// 3D-6 Motion Key Editor for rigged characters (Ben): locks keyed (straight paths between keys, red / grey pose keys), Constraints off,
// Keep End Effector Angle, Stretch Bone, Keep Bend Direction + Reverse Joint Angle, E (a bone's own move), Flip Hip, Set Key / Reset.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, getProp, newAnim, setKey } from "../../src/core/anim";
import { applyRigs, boneAngle, boneTip, effView, pinTarget, poseBones, restAt, reverseJoint, rigOf, setRig, viewSide, withPins, type Rig } from "../../src/core/rig";
import { flipHip, keyLocks, poseKeys, resetBones, toggleLock } from "../../src/core/rigKeys";
import { keyRigChanges } from "../../src/ui/boneTool";
import { addLayeredCharacter, CHAR_EXAMPLES } from "../fixtures/charExamples";
import type { Scene } from "../../src/core/types";

const ben = (v = 90) => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); return { s: setRig(applyRigs(r.scene), r.id, (q) => ({ ...q, view: v })), id: r.id }; };
const rigAt = (s: Scene, id: string) => rigOf(s.nodes[id])!;
const tip = (r: Rig, b: string) => { const a = viewSide(r.view).a, M = poseBones(withPins(r, a), a), bb = r.bones.find((q) => q.id === b)!; return boneTip(M.get(b)!, restAt(bb, effView(r, a).get(b)!.a).len); };
const ang = (r: Rig, b: string) => { const a = viewSide(r.view).a; return boneAngle(poseBones(withPins(r, a), a).get(b)!); };
const lower = (r: Rig, dy: number, dx = 0): Rig => ({ ...r, root: { x: (r.root?.x ?? 0) + dx, y: (r.root?.y ?? 0) + dy } });

describe("3D-6 Motion Key Editor core", () => {
  it("locks hold the feet while the hips go down; Constraints off = they do nothing; Keep End Effector Angle keeps the shoes flat", () => {
    const b = ben(); let s = toggleLock(b.s, b.id, "ftR", 0, false); s = toggleLock(s, b.id, "ftL", 0, false);
    const r0 = rigAt(s, b.id), a0 = tip(r0, "shR"), sq = lower(r0, 80, 20), a1 = tip(sq, "shR");
    expect(Math.hypot(a1[0] - a0[0], a1[1] - a0[1])).toBeLessThan(1.5);
    const off = tip({ ...sq, ik: { on: false } }, "shR"); expect(off[1] - a0[1]).toBeGreaterThan(60);
    const f0 = ang(r0, "ftR"), loose = ang(sq, "ftR"), kept = ang({ ...sq, ik: { keepAngle: true } }, "ftR");
    expect(Math.abs(loose - f0)).toBeGreaterThan(5); expect(Math.abs(kept - f0)).toBeLessThan(1);
  });
  it("Stretch Bone: a locked foot out of reach - on = the leg grows to it, off = it comes away", () => {
    const b = ben(); const s = toggleLock(b.s, b.id, "ftR", 0, false), up = lower(rigAt(s, b.id), -90), target = pinTarget(up, "ftR", 90)!;
    const off = tip(up, "shR"), on = tip({ ...up, ik: { stretch: true } }, "shR");
    expect(Math.hypot(off[0] - target.x, off[1] - target.y)).toBeGreaterThan(30); expect(Math.hypot(on[0] - target.x, on[1] - target.y)).toBeLessThan(2);
  });
  it("lock keys: the locked foot goes in a straight line between keys (red keys), unlocked keys are grey", () => {
    const b = ben(); let s = b.s;
    for (const e of ["ftR", "ftL", "haR", "haL"]) s = toggleLock(s, b.id, e, 0, false);
    s = keyLocks(s, b.id, 0); s = setRig(s, b.id, (r) => ({ ...r, pins: { ...r.pins!, ftR: { ...r.pins!.ftR, x: r.pins!.ftR.x + 60, y: r.pins!.ftR.y - 40 } } })); s = keyLocks(s, b.id, 20);
    s = toggleLock(s, b.id, "haL", 30, true);
    const pk = poseKeys(s, b.id); expect(pk.map((k) => [k.f, k.red])).toEqual([[0, true], [20, true], [30, false]]); expect(pk[0].arrow).toBe(20);
    const at = (f: number) => tip(rigAt(applyPose(s, f), b.id), "shR"), p0 = at(0), p1 = at(20), pm = at(10);
    expect(Math.hypot(pm[0] - (p0[0] + p1[0]) / 2, pm[1] - (p0[1] + p1[1]) / 2)).toBeLessThan(1.5);      // the middle of the path = the middle of the line
    expect(String(getProp(applyPose(s, 30).nodes[b.id], "rig.lock"))).toBe("ftL,ftR,haR");
  });
  it("Reverse Joint Angle: the elbow bends the other way, the wrist stays; Keep Bend Direction keeps that side", () => {
    const b = ben(0), r = { ...rigAt(b.s, b.id), pose: { ...rigAt(b.s, b.id).pose, uaR: -95, faR: -70 } }, w0 = tip(r, "faR"), rr = reverseJoint(r, "faR"), w1 = tip(rr, "faR");
    expect(Math.hypot(w1[0] - w0[0], w1[1] - w0[1])).toBeLessThan(1); expect(Math.sign(rr.pose.faR ?? 0)).toBe(-Math.sign(r.pose.faR)); expect(rr.bendDir?.faR).toBeTruthy();
  });
  it("E: a bone moved on its own carries its children; keyed and played back", () => {
    const b = ben(0), before = b.s, after = setRig(before, b.id, (r) => ({ ...r, mv: { shR: [12, -30] } })), keyed = keyRigChanges(before, after, b.id, 10, false);
    expect(keyed.anim!.tracks[b.id]["rig.my.shR"].map((k) => [k.f, k.v])).toEqual([[0, 0], [10, -30]]);      // the first key also keeps frame 0 as it was
    const M0 = poseBones(rigAt(before, b.id), 0), M1 = poseBones(rigAt(applyPose(keyed, 10), b.id), 0);
    expect(M1.get("ftR")![5] - M0.get("ftR")![5]).toBeCloseTo(-30, 3); expect(M1.get("thR")![5]).toBeCloseTo(M0.get("thR")![5], 3);
  });
  it("Flip Hip: from the key on, Ben is drawn mirrored (90 -> -90); Reset All puts every bone back", () => {
    const b = ben(90), s = flipHip(b.s, b.id, 12); expect(s.anim!.tracks[b.id]["rig.fh"].map((k) => [k.f, k.v])).toEqual([[0, 0], [12, 1]]);
    const at = (f: number) => applyPose(s, f), n0 = at(0).nodes[b.id], n1 = at(20).nodes[b.id];
    expect(getProp(n0, "rig.fh")).toBe(0); expect(getProp(n1, "rig.fh")).toBe(1);
    const parts = (sc: Scene) => { const d = applyRigs(sc), ch = d.nodes[b.id] as { children: string[] }; return ch.children.map((c) => [Math.round(d.nodes[c].t.x * 10) / 10, Math.round(d.nodes[c].t.sx * 100) / 100]); };
    const turned = setRig(at(20), b.id, (r) => ({ ...r, fh: 0, view: -90 }));
    expect(parts(at(20))).toEqual(parts(turned)); expect(parts(at(20))).not.toEqual(parts(at(0)));      // drawn exactly as turned to -90
    const bent = setRig(b.s, b.id, (r) => ({ ...r, pose: { ...r.pose, uaR: 40, shL: 20 }, mv: { faR: [5, 5] } })), rs = rigAt(resetBones(bent, b.id, null), b.id);
    expect(rs.pose.uaR).toBe(0); expect(rs.pose.shL).toBe(0); expect(rs.mv?.faR).toBeUndefined();
    const part = rigAt(resetBones(bent, b.id, ["uaR"]), b.id); expect(part.pose.uaR).toBe(0); expect(part.pose.shL).toBe(20);
  });
  it("a lock key set by hand plays back: unlocked before it, locked after", () => {
    const b = ben(); const s = setKey(toggleLock(b.s, b.id, "ftR", 10, true), b.id, "rig.r.uaR", 0, 0);
    expect(getProp(applyPose(s, 0).nodes[b.id], "rig.lock")).toBe(""); expect(getProp(applyPose(s, 15).nodes[b.id], "rig.lock")).toBe("ftR");
  });
  it("example 29: the locked Ben's wrist goes straight and his feet stay; the unlocked one swings and slides; both meet at the keys", () => {
    const sc = CHAR_EXAMPLES.find((e) => e.id === "mke")!.make().scene, by = (n: string) => Object.values(sc.nodes).find((q) => q.name === n)!.id, L = by("Ben (locked)"), U = by("Ben (not locked)");
    const at = (id: string, f: number, b: string) => tip(rigAt(applyPose(sc, f), id), b), d = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const w0 = at(L, 0, "faR"), w24 = at(L, 24, "faR"), w12 = at(L, 12, "faR");
    expect(d(w12, [(w0[0] + w24[0]) / 2, (w0[1] + w24[1]) / 2])).toBeLessThan(2); expect(d(at(L, 12, "shR"), at(L, 0, "shR"))).toBeLessThan(1.5);
    expect(d(at(U, 12, "faR"), [(w0[0] + w24[0]) / 2, (w0[1] + w24[1]) / 2])).toBeGreaterThan(20); expect(d(at(U, 12, "shR"), at(U, 0, "shR"))).toBeGreaterThan(8);
    for (const f of [0, 24]) expect(d(at(U, f, "faR"), at(L, f, "faR"))).toBeLessThan(2);
    expect(poseKeys(sc, L).every((k) => k.red)).toBe(true); expect(poseKeys(sc, U).some((k) => k.red)).toBe(false);
  });
});

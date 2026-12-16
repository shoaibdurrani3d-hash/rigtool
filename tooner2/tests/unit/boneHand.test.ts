// 3D-5 bone hands on Ben: 22 bones, templates, finger keys that blend, the template from the 3D wrist, sprite <-> bone keeps the keys
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, getRigProp, hfFace, hfFlip, rigKeyProps, rigOf, setRig } from "../../src/core/rig";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import { BH_GESTURES, curlsOf, drawBoneHand, gestureOfName, lerpCurls, nearestGesture } from "../../src/core/boneHand";
import * as SE from "../../src/core/spriteEls";
import type { Scene } from "../../src/core/types";

const ben = () => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); const s = applyRigs(setRig(applyRigs(r.scene), r.id, (q) => ({ ...q, view: 0 }))), R = rigOf(s.nodes[r.id])!; return { s, id: r.id, hR: R.parts.find((p) => p.bone === "haR")!.node, hL: R.parts.find((p) => p.bone === "haL")!.node }; };
const slots = (s: Scene, part: string) => (s.nodes[part] as { children: string[] }).children.map((c) => s.nodes[c]).filter((n) => n && (n.extra as { sprSlot?: number } | undefined)?.sprSlot !== undefined && n.visible);
const own = (s: Scene, part: string) => (s.nodes[part] as { children: string[] }).children.map((c) => s.nodes[c]).filter((n) => n && (n.extra as { sprSlot?: number } | undefined)?.sprSlot === undefined && n.visible);

describe("3D-5 bone hands", () => {
  it("22 bones (hand + 4 per finger and thumb) in every template; gestures by name; nearest gesture", () => {
    for (const t of ["front", "back", "up", "down"] as const) { const d = drawBoneHand(BH_GESTURES.Open, t); expect(d.bones.length).toBe(6); expect(d.bones.reduce((n, b) => n + b.length - 1, 0)).toBe(22); }
    expect(gestureOfName("Fist side")).toBe(BH_GESTURES.Fist); expect(gestureOfName("Relaxed")).toBe(BH_GESTURES.Relaxed); expect(gestureOfName("3/4")).toBeNull();
    expect(nearestGesture(BH_GESTURES.Point)).toBe("Point"); expect(nearestGesture({ ...BH_GESTURES.Open, index: 1, ring: 1 })).toBe("Custom"); expect(lerpCurls(BH_GESTURES.Open, BH_GESTURES.Fist, 0.5).index).toBeCloseTo(0.5);
    const m = drawBoneHand(BH_GESTURES.Open, "front", undefined, true); expect(m.bones[5].every(([, y], i) => i === 0 || y <= 0)).toBe(true);      // mirrored: the thumb on -y
  });
  it("Make bone hands: Ben's colours, drawn in the slots, his own drawings hidden; back to sprite hand keeps the keys", () => {
    const b = ben(); let s = SE.setBoneHand(b.s, b.id, b.hR, true);
    expect(rigOf(s.nodes[b.id])!.bh![b.hR].col).toEqual(["#f2caae", "#eba68f", "#402d49"]);
    s = applyRigs(s); expect(slots(s, b.hR).length).toBeGreaterThan(4); expect(own(s, b.hR).length).toBe(0); expect(slots(s, b.hL).length).toBe(0);
    expect(rigKeyProps(rigOf(s.nodes[b.id])!, s.nodes[b.id]).filter((p) => p.startsWith("rig.fc." + b.hR)).length).toBe(7);
    s = SE.keyFingers(s, b.id, b.hR, 10, BH_GESTURES.Fist);
    const back = applyRigs(SE.setBoneHand(s, b.id, b.hR, false)); expect(slots(back, b.hR).length).toBe(0); expect(own(back, b.hR).length).toBeGreaterThan(0);
    expect(back.anim!.tracks[b.id]["rig.fc." + b.hR + ".index"].length).toBe(2);      // the finger keys stay (unused)
  });
  it("finger keys blend: open -> fist in between; the first key keeps frame 0; the Fingers row names the keys", () => {
    const b = ben(); let s = SE.setBoneHand(b.s, b.id, b.hR, true);
    s = SE.keyFingers(s, b.id, b.hR, 6, BH_GESTURES.Open); s = SE.keyFingers(s, b.id, b.hR, 18, BH_GESTURES.Fist);
    const at = (f: number) => curlsOf(rigOf(applyPose(s, f).nodes[b.id])!.fc, b.hR);
    expect(at(6).index).toBeCloseTo(0, 2); expect(at(18).index).toBeCloseTo(1, 2); expect(at(12).index).toBeGreaterThan(0.3); expect(at(12).index).toBeLessThan(0.7);
    expect(SE.fingerKeys(s, b.id, b.hR).map((k) => `${k.f}:${k.name}`)).toEqual(["0:Relaxed", "6:Open", "18:Fist"]);
    const d12 = applyPose(s, 12), d18 = applyPose(s, 18); expect(slots(d12, b.hR).map((n) => (n as { geom: { d: string } }).geom.d).join()).not.toBe(slots(d18, b.hR).map((n) => (n as { geom: { d: string } }).geom.d).join());
    expect(getRigProp(applyPose(s, 18).nodes[b.id], `rig.fc.${b.hR}.index`)).toBeCloseTo(100, 1);
    const del = SE.removeFingerKeys(s, b.id, b.hR, 18); expect(SE.fingerKeys(del, b.id, b.hR).map((k) => k.f)).toEqual([0, 6]);
  });
  it("one joint alone (Ctrl + drag): an offset key on that joint only, blends, shows as Custom; a gesture straightens it again", () => {
    const b = ben(); let s = SE.setBoneHand(b.s, b.id, b.hR, true);
    s = SE.keyFingers(s, b.id, b.hR, 0, BH_GESTURES.Open); s = SE.keyJoint(s, b.id, b.hR, 10, "index", 3, 0.9);
    const c10 = curlsOf(rigOf(applyPose(s, 10).nodes[b.id])!.fc, b.hR), c5 = curlsOf(rigOf(applyPose(s, 5).nodes[b.id])!.fc, b.hR);
    expect(c10.index).toBeCloseTo(0, 2); expect(c10.j?.index?.[2]).toBeCloseTo(0.9, 2); expect(c10.j?.index?.[0] ?? 0).toBe(0); expect(c5.j?.index?.[2]).toBeCloseTo(0.45, 2);
    const open = drawBoneHand(BH_GESTURES.Open, "front"), bent = drawBoneHand(c10, "front"), ix = open.names!.indexOf("index");
    expect(bent.bones[ix].slice(0, 4)).toEqual(open.bones[ix].slice(0, 4)); expect(bent.bones[ix][4]).not.toEqual(open.bones[ix][4]);      // only the last segment moved
    expect(SE.fingerKeys(s, b.id, b.hR).map((k) => `${k.f}:${k.name}`)).toEqual(["0:Open", "10:Custom"]);
    const g = SE.keyFingers(s, b.id, b.hR, 20, BH_GESTURES.Fist, "reset"); expect(curlsOf(rigOf(applyPose(g, 20).nodes[b.id])!.fc, b.hR).j).toBeUndefined();
    expect(SE.fingerKeys(SE.removeFingerKeys(s, b.id, b.hR, 10), b.id, b.hR).map((k) => k.f)).toEqual([0]);
  });
  it("Hands Facing: Front / Up / Down / Flip values; the template from the 3D wrist changes the drawing", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(hfFace)).toEqual([0, 1, 2, 0, 1, 2, 3, 3]); expect([0, 3, 6, 7].map(hfFlip)).toEqual([false, true, false, true]);
    const b = ben(), s0 = SE.setBoneHand(b.s, b.id, b.hR, true), d = (s: Scene) => slots(applyRigs(s), b.hR).map((n) => (n as { geom: { d: string } }).geom.d).join();
    const rest = d(s0), wave = d(setRig(s0, b.id, (r) => ({ ...r, pose: { ...r.pose, uaR: 150, faR: 25 } })));
    expect(rest).not.toBe(""); expect(wave).not.toBe(rest);
    const up = d(SE.keyFacing(s0, b.id, b.hR, 0, 1)), down = d(SE.keyFacing(s0, b.id, b.hR, 0, 2)), front = d(SE.keyFacing(s0, b.id, b.hR, 0, 6));
    expect(new Set([up, down, front]).size).toBe(3);
  });
});

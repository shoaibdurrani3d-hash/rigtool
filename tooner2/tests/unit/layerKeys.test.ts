// 3D-8 Layer Editor on Ben: layer keys move parts on top of the auto draw order (whole limbs), hold until the next key, Release = auto
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyLay, applyRigs, rigOf, setRig } from "../../src/core/rig";
import { addLayeredCharacter } from "../fixtures/charExamples";
import * as L from "../../src/core/layerKeys";
import type { Scene } from "../../src/core/types";

const ben = () => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); return { s: applyRigs(setRig(applyRigs(r.scene), r.id, (q) => ({ ...q, view: 0, pose: { ...q.pose, uaR: -12, faR: -95, uaL: 12, faL: 95 } }))), id: r.id }; };
const nm = (s: Scene, id: string) => L.drawnOrder(s, id).map((c) => s.nodes[c]?.name);
const part = (s: Scene, id: string, name: string) => (s.nodes[id] as { children: string[] }).children.find((c) => s.nodes[c]?.name === name)!;

describe("3D-8 layer keys", () => {
  it("applyLay: groups keep their order; top / bottom / above / below", () => {
    expect(applyLay(["a", "b", "c", "d"], "a+c|top")).toEqual(["b", "d", "a", "c"]);
    expect(applyLay(["a", "b", "c", "d"], "c+d|bottom")).toEqual(["c", "d", "a", "b"]);
    expect(applyLay(["a", "b", "c", "d"], "a|above=c")).toEqual(["b", "c", "a", "d"]);
    expect(applyLay(["a", "b", "c", "d"], "d|below=b;a|top")).toEqual(["d", "b", "c", "a"].filter((x) => x !== "a").concat("a"));
    expect(applyLay(["a", "b"], "x|top;a|above=zz")).toEqual(["a", "b"]);      // missing parts / targets: nothing moves
  });
  it("Move to Bottom on both arms (whole limb) = hands behind his back; Release = auto again; keys hold", () => {
    const b = ben(), aL = part(b.s, b.id, "arm_L"), aR = part(b.s, b.id, "arm_R");
    expect(L.limbParts(rigOf(b.s.nodes[b.id])!, aL).map((q) => b.s.nodes[q].name).sort()).toEqual(["arm_L", "hand_L"]);
    const o0 = nm(b.s, b.id); expect(o0.indexOf("arm_L")).toBeGreaterThan(o0.indexOf("body"));      // auto: arms over the belly
    let s = L.layerMove(b.s, b.id, aL, "bottom", 12, true).scene; s = L.layerMove(s, b.id, aR, "bottom", 12, true).scene;
    const o1 = nm(s, b.id); for (const p of ["arm_L", "hand_L", "arm_R", "hand_R"]) expect(o1.indexOf(p)).toBeLessThan(o1.indexOf("body"));
    expect(o1.indexOf("hand_L")).toBeGreaterThan(o1.indexOf("arm_L"));      // the hand stays over its own sleeve
    expect(s.anim!.tracks[b.id]["rig.lay"].map((k) => k.f)).toEqual([0, 12]);
    expect(nm(applyPose(s, 5), b.id).indexOf("arm_L")).toBeGreaterThan(nm(applyPose(s, 5), b.id).indexOf("body"));      // before the key: auto
    expect(nm(applyPose(s, 30), b.id).indexOf("arm_L")).toBeLessThan(nm(applyPose(s, 30), b.id).indexOf("body"));      // held after it
    const t = setRig(applyPose(s, 30), b.id, (r) => ({ ...r, view: 45 })); expect(nm(t, b.id).indexOf("hand_R")).toBeLessThan(nm(t, b.id).indexOf("body"));      // another view: still behind
    const rel = L.layerMove(applyPose(s, 30), b.id, aL, "release", 30, true).scene; expect(nm(rel, b.id).indexOf("arm_L")).toBeGreaterThan(nm(rel, b.id).indexOf("body"));
    expect(L.describeLay(s, rigOf(s.nodes[b.id])!.lay!)).toBe("Left arm + Left hand: Bottom · Right arm + Right hand: Bottom");
  });
  it("Send to Front / Back step past the next part; a dragged row goes exactly there; one part alone when 'whole limb' is off", () => {
    const b = ben(), hR = part(b.s, b.id, "hand_R"), aR = part(b.s, b.id, "arm_R"), o0 = nm(b.s, b.id);
    const f = L.layerMove(b.s, b.id, aR, "front", 0, true).scene, o1 = nm(f, b.id);
    expect(o1.indexOf("arm_R")).toBeGreaterThan(o0.indexOf("arm_R")); expect(o1.indexOf("hand_R")).toBe(o1.indexOf("arm_R") + 1);
    const top = L.layerMove(b.s, b.id, aR, "top", 0, true).scene; expect(nm(top, b.id).slice(-2)).toEqual(["arm_R", "hand_R"]);
    expect(L.layerMove(top, b.id, aR, "front", 0, true).err).toMatch(/front of everything/);
    const bk = L.layerMove(b.s, b.id, hR, "back", 0, false).scene, o2 = nm(bk, b.id); expect(o2.indexOf("hand_R")).toBe(o0.indexOf("hand_R") - 1);
    const pl = setRig(b.s, b.id, (r) => ({ ...r, lay: L.placeValue(b.s, b.id, aR, 0, true) })); expect(nm(pl, b.id).slice(0, 2)).toEqual(["arm_R", "hand_R"]);
  });
});

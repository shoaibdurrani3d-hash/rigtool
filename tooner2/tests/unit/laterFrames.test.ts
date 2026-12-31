// owner 2026-12-31 (two videos): "the moment in later frames I put the hand behind the body it replace it on all motion and on previous
// keyframes" + the character with two heads. In Character mode a character that moves takes every change from the playhead on.
import { beforeEach, describe, expect, it } from "vitest";
import { applyPose, newAnim } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { healParts } from "../../src/core/charParts";
import { putFace } from "../../src/core/composer";
import { duplicateNodes, groupNodes, newDoc } from "../../src/core/doc";
import { faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import { newHistory } from "../../src/core/history";
import { partLibrary } from "../../src/core/partLib";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { mclipsOf, putMClips } from "../../src/core/motionClips";
import { unpackRecorded } from "../../src/core/recorded";
import { rigOf } from "../../src/core/rig";
import type { FaceParams } from "../../src/core/faceCreator";
import { defaultTurn } from "../../src/core/faceCreator/turn";
import type { Id, Scene } from "../../src/core/types";
import { groupSel } from "../../src/ui/actions";
import { useBones } from "../../src/ui/boneTool";
import { partActs } from "../../src/ui/partPanel";
import { pickedPart, setWhole } from "../../src/ui/partHandles";
import { useApp } from "../../src/ui/store";
import RAW from "../../src/data/recorded.json";

const S = () => useApp.getState(), R = unpackRecorded(RAW as never), clip = (id: string) => R.find((c) => c.id === "rec_" + id)!;
const kids = (s: Scene, id: Id) => (s.nodes[id] as { children: Id[] }).children, named = (s: Scene, id: Id, n: string) => kids(s, id).find((k) => s.nodes[k].name === n)!;
let id = "";
// a body with a head that has its own side and back drawings (its 360 made by hand), walking around
function walker(): Scene { const b = addBody({ ...newDoc().scene, anim: newAnim() }, newSpec("shapes"), 960, 900), P = { ...faceOfSpec(faceSpec(null, "cartoon")), turn: { ...defaultTurn(), ed: { "1:0": 1 } } } as unknown as FaceParams; id = b.id; return putFace(b.scene, id, P); }
function motion(s: Scene) { const c = clip("105_62"), m = bakeMClip(s, id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, proj: 0, loops: 1 }, 0, "t")!; return settleClips(putMClips(s, [...mclipsOf(s), m]), id); }
const open = (s: Scene, frame = 0) => { useApp.setState({ mode: "character", doc: { ...newDoc(), scene: s }, history: newHistory(), frame: 0, selection: [] }); S().setFrame(frame); };
const idx = (f: number, n: string) => { S().setFrame(f); return kids(S().doc.scene, id).indexOf(named(S().doc.scene, id, n)); };
const look = (f: number) => { S().setFrame(f); const s = S().doc.scene; return JSON.stringify(kids(s, id).map((k) => [s.nodes[k].name, s.nodes[k].visible, s.nodes[k].t])); };
beforeEach(() => { useBones.getState().set({ autoKey: false, soft: true }); setWhole(false); });

describe("changes in Character mode on a character that moves", () => {
  it("a motion switches 'Edits go to' to keys by itself; Setup (base) picked by hand stays until the next motion", () => {
    open(walker()); expect(useBones.getState().autoKey).toBe(false); S().setScene(motion(S().doc.scene), "motion", null, true); expect(useBones.getState().autoKey).toBe(true);
    useBones.getState().set({ autoKey: false }); S().select([named(S().doc.scene, id, "arm_R")]); expect(useBones.getState().autoKey).toBe(false);
    S().setScene(settleClips(putMClips(S().doc.scene, [...mclipsOf(S().doc.scene), { ...mclipsOf(S().doc.scene)[0], id: "m2", at: 900 }]), id), "second", null, true); expect(useBones.getState().autoKey).toBe(true);
  });
  it("order, flip, another drawing, move: from this frame on; every earlier frame and key stays", () => {
    open(walker()); S().setScene(motion(S().doc.scene), "motion", null, true); const F = [0, 5, 10, 30, 49], was = F.map(look), same = (n: number) => F.slice(0, n).forEach((f, i) => expect(look(f), "frame " + f).toBe(was[i]));
    // (picked on the canvas: a pair that is alike trades places when the body turns left, the picked one is followed)
    const pick = (f: number) => { S().setFrame(f); S().select([named(S().doc.scene, id, "hand_R")]); }, me = () => S().selection[0], place = () => kids(S().doc.scene, id).indexOf(me()), last = kids(S().doc.scene, id).length - 1;
    pick(20); partActs.order(id, me(), "top"); expect(place()).toBe(last); S().setFrame(29); expect(place()).toBe(last); const at30 = look(30); same(3);
    pick(60); partActs.order(id, me(), "bottom"); expect(place()).toBe(0); S().setFrame(66); expect(place()).toBe(0); same(3); expect(look(30)).toBe(at30);
    expect(S().doc.scene.anim!.tracks[id]["rig.lay"].map((k) => k.f)).toEqual([0, 20, 60]);
    pick(70); const h = pickedPart()!.part; partActs.flip(id, h); const flip = (f: number) => { S().setFrame(f); return rigOf(S().doc.scene.nodes[id])!.flip?.[h] ?? 0; }; expect([flip(0), flip(60), flip(70), flip(90)]).toEqual([0, 0, 1, 1]);
    S().setFrame(80); const own = rigOf(S().doc.scene.nodes[id])!.sprite?.[h] ?? 0, sp = partLibrary(S().doc.scene, id, h)[0].items[4].make()!; partActs.use(id, h, sp); const spr = (f: number) => { S().setFrame(f); return rigOf(S().doc.scene.nodes[id])!.sprite?.[h] ?? 0; }; expect(spr(90)).toBeGreaterThan(own); expect(spr(50)).toBe(own); same(3); expect(look(30)).toBe(at30);
  });
  it("Setup (base) picked by hand: the order key that rules here changes, not the ones after it", () => {
    open(motion(walker())); const hand = named(S().doc.scene, id, "torso"); S().setFrame(40); useBones.getState().set({ autoKey: true }); partActs.order(id, hand, "top"); useBones.getState().set({ autoKey: false });
    S().setFrame(50); partActs.order(id, hand, "bottom"); expect(S().doc.scene.anim!.tracks[id]["rig.lay"].map((k) => k.f)).toEqual([0, 40]); expect(idx(45, "torso")).toBe(0);
  });
});
describe("one head", () => {
  const heads = (s: Scene) => Object.values(s.nodes).filter((n) => /^head(_side|_back34|_back)?$/.test(n.name) && n.kind === "group" && n.visible && kids(s, id).concat(kids(s, id).flatMap((k) => (s.nodes[k].kind === "group" ? kids(s, k) : []))).includes(n.id)).length;
  const worst = () => { let w = 0; for (let f = 0; f < 200; f += 5) { S().setFrame(f); w = Math.max(w, heads(S().doc.scene)); } return w; };
  it("a head put into a group comes back to its bone: on open, and Ctrl+G does not take it", () => {
    const s0 = motion(walker()); expect(rigOf(s0.nodes[id])!.parts.some((p) => s0.nodes[p.node].name === "head_side")).toBe(true); open(s0); expect(worst()).toBe(1);
    const bad = groupNodes(s0, [named(s0, id, "head")]).scene; open(bad); expect(worst()).toBeGreaterThan(1);      // (what the video shows)
    const back = fromJSON(toJSON({ ...newDoc(), scene: bad })).doc.scene; expect(kids(back, id).length).toBe(kids(s0, id).length); expect(Object.values(back.nodes).some((n) => n.name === "Group")).toBe(false); open(back); expect(worst()).toBe(1);
    open(s0); S().select([named(s0, id, "head")]); groupSel(); expect(worst()).toBe(1); expect(S().message).toMatch(/not grouped/);
    S().setScene(groupNodes(S().doc.scene, [named(s0, id, "head"), named(s0, id, "arm_R")]).scene, "group"); expect(worst()).toBe(1); expect(healParts(s0)).toBe(s0);
  });
  it("a copy of a part hangs on the same bone", () => {
    const s0 = motion(walker()), hand = named(s0, id, "torso"), d = duplicateNodes(s0, [hand], 0, 0), c = d.ids[0]; const s = applyPose(d.scene, 60), q = applyPose(d.scene, 90);
    expect(s.nodes[c].t.x).toBeCloseTo(s.nodes[hand].t.x, 3); expect(q.nodes[c].t.rot).toBeCloseTo(q.nodes[hand].t.rot, 3); expect(q.nodes[c].t.x).not.toBeCloseTo(s.nodes[c].t.x, 1);
  });
});

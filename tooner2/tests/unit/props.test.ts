// Props in hands: a ready-made prop sits in the hand and follows it (pose, every view incl. the mirror), is drawn just above the hand,
// any object can be attached where it is, the grip adjusts, detach leaves it where it is.
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes, makeShape } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { boneTip, counterparts, poseBones, restAt, rigOf, setRig, viewRig, withPins } from "../../src/core/rig";
import { worldAff } from "../../src/core/geom";
import { addProp, attachObject, detachProp, moveProp, PROP_KINDS, propsOfChar, setGrip } from "../../src/core/props";
import type { Scene, ShapeNode } from "../../src/core/types";

const make = () => addStickPerson(emptyScene(), 960, 900, 300);
// the hand's grip point on screen (world) at the character's current view
function handWorld(s: Scene, id: string, bone: string): [number, number] {
  const ch = s.nodes[id], r = rigOf(ch)!, v = ((r.view % 360) + 360) % 360, mir = v > 180, a = mir ? 360 - v : v, vr = viewRig(r), tb = mir ? counterparts(r).get(bone) ?? bone : bone, b = vr.bones.find((q) => q.id === tb)!;      // V4: mirrored views draw the twin flipped - the real right hand is the twin's left one
  const [x, y] = boneTip(poseBones(withPins(vr, a), a).get(tb)!, restAt(b, a).len * 0.55), W = worldAff(s, ch, false), X = mir ? -x : x;
  return [W[0] * X + W[2] * y + W[4], W[1] * X + W[3] * y + W[5]];
}
const at = (s: Scene, pid: string): [number, number] => { const W = worldAff(s, s.nodes[pid], false); return [W[4], W[5]]; };
const near = (p: [number, number], q: [number, number], tol = 1) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol;

describe("props", () => {
  it("12 ready-made props", () => expect(PROP_KINDS.length).toBe(12));
  it("a cup in the right hand follows the hand: posed, side view, mirrored view", () => {
    const { scene, id } = make(); let r = addProp(scene, id, "cup", "haR"), s = r.scene; const pid = r.id!;
    expect(near(at(s, pid), handWorld(s, id, "haR"))).toBe(true);
    s = setRig(s, id, (q) => ({ ...q, pose: { ...q.pose, uaR: 70, faR: 40 } })); expect(near(at(s, pid), handWorld(s, id, "haR"))).toBe(true);
    s = setRig(s, id, (q) => ({ ...q, view: 90, fw: { uaR: 60 } })); expect(near(at(s, pid), handWorld(s, id, "haR"))).toBe(true);
    s = setRig(s, id, (q) => ({ ...q, view: 270 })); expect(near(at(s, pid), handWorld(s, id, "haR"), 2)).toBe(true);
    expect(propsOfChar(s, id).map((p) => p.bone)).toEqual(["haR"]);
    const hl = Object.values(s.nodes).find((q) => q.name === "Hand L")!, hw = worldAff(s, hl, false);      // the right arm swung forward: the right hand is where the twin draws "Hand L"
    expect(Math.hypot(hw[4] - at(s, pid)[0], hw[5] - at(s, pid)[1])).toBeLessThan(40);
  });
  it("is drawn just above the hand", () => {
    const { scene, id } = make(), r = addProp(scene, id, "phone", "haR"), s = setRig(r.scene, id, (q) => q), kids = (s.nodes[id] as { children: string[] }).children;
    const hand = kids.find((k) => s.nodes[k].name === "Hand R")!; expect(kids.indexOf(r.id!)).toBe(kids.indexOf(hand) + 1);
  });
  it("any object attaches where it is; grip adjusts; move to the other hand; detach leaves it where it is", () => {
    const { scene, id } = make(); const box = makeShape({ type: "rect", w: 20, h: 30, r: 2 }, 1000, 700, "#f00", "Box") as ShapeNode;
    let s = attachObject(addNodes(scene, [box]), id, box.id, "haL"); const w0 = at(s, box.id);
    expect(s.root.includes(box.id)).toBe(false); expect(s.nodes[box.id].parent).toBe(id);
    expect(near(at(setRig(s, id, (q) => q), box.id), w0, 0.5)).toBe(true);      // did not jump
    s = setGrip(s, id, box.id, { x: 10, y: 0, rot: 0, s: 1 }); expect(near(at(s, box.id), w0, 0.5)).toBe(false);
    s = moveProp(s, id, box.id, "haR"); expect(propsOfChar(s, id)[0].bone).toBe("haR");
    const before = at(s, box.id); s = detachProp(s, id, box.id);
    expect(s.root.includes(box.id)).toBe(true); expect(near(at(s, box.id), before, 0.5)).toBe(true); expect(propsOfChar(s, id).length).toBe(0);
  });
});

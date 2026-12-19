// P2 bone characters (Cartoon Animator layers): Make Bone Character gives each layer of a group one bone in its middle (Bone_N); each
// layer bends ONLY by its own bones - a bone of another layer hanging from it (Connect) still follows it, but turning that bone does
// not bend this layer; moving / deleting layers keeps the bones right.
import { describe, expect, it } from "vitest";
import { addNodes, deleteNodes, emptyScene, groupNodes, makeShape } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";
import { charOf, fbDef, fbSkin, layerOf, poseFb, restrictSkin, skinBindFor, skinPoint } from "../../src/core/freeBones";
import { charMod, deleteLayers, layersOf, makeBoneChar, moveLayers, nextBoneName } from "../../src/core/boneChar";
import { ffdParts } from "../../src/core/deform";

function body(): { s: Scene; g: string; torso: string; arm: string; head: string } {
  const torso = makeShape({ type: "rect", w: 60, h: 120 }, 0, 0, "#888", "Torso"), arm = makeShape({ type: "rect", w: 100, h: 20 }, 80, -40, "#d33", "Arm"), head = makeShape({ type: "ellipse", rx: 25, ry: 25 }, 0, -90, "#fc9", "Head");
  let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 48 } }; s = addNodes(s, [torso, arm, head]);
  const r = groupNodes(s, [torso.id, arm.id, head.id], "Mummy");
  return { s: r.scene, g: r.id!, torso: torso.id, arm: arm.id, head: head.id };
}
const setBones = (s: Scene, id: string, f: (b: ReturnType<typeof fbDef>["bones"]) => ReturnType<typeof fbDef>["bones"]): Scene => { const m = charMod(s, id)!; return { ...s, mods: s.mods!.map((q) => (q.id === m.id ? { ...q, p: { ...q.p, bones: JSON.stringify(f(fbDef(q.p).bones)) } } : q)) }; };
const setP = (s: Scene, id: string, patch: Record<string, number>): Scene => { const m = charMod(s, id)!; return { ...s, mods: s.mods!.map((q) => (q.id === m.id ? { ...q, p: { ...q.p, ...patch } } : q)) }; };

describe("P2 bone characters", () => {
  it("Make Bone Character: a layer per child, one bone each in its middle, named after the layer", () => {
    const { s: s0, g, torso, arm, head } = body(), s = makeBoneChar(s0, g), m = charMod(s, g)!, bones = fbDef(m.p).bones;
    expect(layersOf(s, g)).toEqual([torso, arm, head]);
    expect(bones.map((b) => b.n)).toEqual(["Torso", "Arm", "Head"]);      // CTA: a layer's first bone takes the layer's name
    expect(bones.map((b) => b.l)).toEqual([torso, arm, head]);
    const a = bones.find((b) => b.l === arm)!; expect(a.h[0]).toBeCloseTo(80, 0); expect(a.h[1]).toBeCloseTo(-40, 0); expect(a.t[1]).toBeLessThan(a.h[1]);      // the arm's middle, pointing up
    expect(charOf(s, arm)).toBe(g); expect(layerOf(s, g, arm)).toBe(arm); expect(layerOf(s, g, g)).toBeNull();
    expect(fbDef(charMod(makeBoneChar(s, g), g)!.p).bones.length).toBe(3);      // again: layers that have bones keep them
    expect(nextBoneName([{ n: "Bone_2" }, { n: "Tail" }])).toBe("Bone_3");
  });
  it("a single picture: one bone in its middle, no layers", () => {
    const sh = makeShape({ type: "rect", w: 80, h: 40 }, 10, 20, "#888", "Pic"); let s: Scene = addNodes({ ...emptyScene(), anim: newAnim() }, [sh]); s = makeBoneChar(s, sh.id);
    const b = fbDef(charMod(s, sh.id)!.p).bones; expect(b.length).toBe(1); expect(b[0].l).toBeUndefined(); expect(b[0].h).toEqual([0, 0]); expect(layersOf(s, sh.id)).toEqual([sh.id]);
  });
  it("each layer bends only by its own bones; a connected bone of another layer still follows", () => {
    const B = body(); let s = makeBoneChar(B.s, B.g);
    const bones = fbDef(charMod(s, B.g)!.p).bones, torsoB = bones.find((b) => b.l === B.torso)!, armB = bones.find((b) => b.l === B.arm)!;
    s = setBones(s, B.g, (bs) => bs.map((b) => (b.id === armB.id ? { ...b, par: torsoB.id } : b)));      // Connect: the arm hangs from the torso
    const P = (s2: Scene) => ffdParts(s2, B.g, 0)!.fb!, at = (s2: Scene, node: string, x: number, y: number) => { const sk = restrictSkin(P(s2), skinBindFor(s2, B.g, node, s2.nodes[node].extra, P(s2))); return sk ? skinPoint(sk, x, y) : [x, y]; };
    // turn the arm bone: the arm moves, the torso does not
    let s1 = setP(s, B.g, { ["r_" + armB.id]: 40 });
    expect(Math.hypot(at(s1, B.arm, 120, -40)[0] - 120, at(s1, B.arm, 120, -40)[1] + 40)).toBeGreaterThan(5);
    const tp = at(s1, B.torso, 25, -40); expect(tp[0]).toBeCloseTo(25, 6); expect(tp[1]).toBeCloseTo(-40, 6);
    // turn the torso bone: the torso turns AND the arm (hanging from it) follows; the head (not connected) stays
    s1 = setP(s, B.g, { ["r_" + torsoB.id]: 30 });
    expect(Math.hypot(at(s1, B.torso, 20, -50)[0] - 20, at(s1, B.torso, 20, -50)[1] + 50)).toBeGreaterThan(3);
    expect(Math.hypot(at(s1, B.arm, 120, -40)[0] - 120, at(s1, B.arm, 120, -40)[1] + 40)).toBeGreaterThan(5);
    const hp = at(s1, B.head, 0, -90); expect(hp[0]).toBeCloseTo(0, 6); expect(hp[1]).toBeCloseTo(-90, 6);
    // a layer without bones does not bend; a free pin of a layer holds only that layer
    const sk = fbSkin(fbDef({ bones: JSON.stringify([{ ...torsoB }]), pins: JSON.stringify([[0, 0, "", B.arm]]) }), poseFb(fbDef({ bones: JSON.stringify([torsoB]) }), {}), 100)!;
    expect(sk.lay).toEqual([...Array(17).fill(B.torso), B.arm, B.arm, B.arm, B.arm]);      // the root torso bone bends in 17 pieces
    expect(restrictSkin(sk, { layer: B.head })).toBeNull(); expect(restrictSkin(sk, { layer: B.torso })!.b.length).toBe(170);
  });
  it("plain groups / Character Mask parts keep their own binding", () => {
    const B = body(); expect(skinBindFor(B.s, B.g, B.arm, { fbBind: { only: ["x"] } }, { b: [], k: 1, eps: 1, lay: ["", ""] })).toEqual({ only: ["x"] });
  });
  it("Layer Manager: drag order (front at the top) and delete layers (bones re-hung)", () => {
    const B = body(); let s = makeBoneChar(B.s, B.g);
    s = moveLayers(s, B.g, [B.torso], 0); expect(layersOf(s, B.g)).toEqual([B.arm, B.head, B.torso]);      // torso to the top = in front
    s = moveLayers(s, B.g, [B.torso, B.arm], 3); expect([...layersOf(s, B.g)].reverse()).toEqual([B.head, B.torso, B.arm]);
    const bones = fbDef(charMod(s, B.g)!.p).bones, torsoB = bones.find((b) => b.l === B.torso)!, armB = bones.find((b) => b.l === B.arm)!, headB = bones.find((b) => b.l === B.head)!;
    s = setBones(s, B.g, (bs) => bs.map((b) => (b.id === armB.id ? { ...b, par: headB.id } : b.id === headB.id ? { ...b, par: torsoB.id } : b)));
    s = deleteLayers(s, B.g, [B.head], deleteNodes);
    expect(s.nodes[B.head]).toBeUndefined(); const left = fbDef(charMod(s, B.g)!.p).bones;
    expect(left.length).toBe(2); expect(left.find((b) => b.id === armB.id)!.par).toBe(torsoB.id);
  });
});

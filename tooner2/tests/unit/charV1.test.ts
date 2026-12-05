// V1 Character Editor (TOONER2_FEATURE_PLAN.md section 9): several parts attached at once (each by its name / nearest, or all to one bone),
// "Attach the rest", bending several parts on / off, and Auto-fit of the person skeleton onto the named parts.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { restAt, rigOf } from "../../src/core/rig";
import { attachParts, attachRest, bendParts, isAttached, partCentre, partOrder } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import type { Scene } from "../../src/core/types";

const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } });
const sample = () => { const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"); return { s: r.scene, id: r.id! }; };
const part = (s: Scene, id: string, nm: string) => partOrder(s, id).find((q) => s.nodes[q].name === nm)!;
describe("V1 character editor helpers", () => {
  it("Attach the rest: every part not attached yet goes on (by its name, else the nearest bone); attached ones stay", () => {
    const { s, id } = sample(); expect(partOrder(s, id).every((q) => !isAttached(s, id, q))).toBe(true);
    const s1 = attachParts(s, id, [part(s, id, "head")], "chest");      // one already on (on purpose on the wrong bone)
    const r = attachRest(s1, id), rig = rigOf(r.scene.nodes[id])!, on = (nm: string) => rig.parts.find((q) => q.node === part(r.scene, id, nm))?.bone;
    expect(r.done.length).toBe(partOrder(s, id).length - 1);
    expect(partOrder(r.scene, id).every((q) => isAttached(r.scene, id, q))).toBe(true);
    expect(on("head")).toBe("chest");      // kept
    expect(on("arm_r")).toBe("uaR"); expect(on("hand_l")).toBe("haL"); expect(on("leg_l")).toBe("thL"); expect(on("foot_r")).toBe("ftR");
    expect(on("scarf")).toBeTruthy();      // no body-part name: the nearest bone
  });
  it("several parts to one chosen bone; bend on / off for several parts", () => {
    const { s, id } = sample(), arms = [part(s, id, "arm_r"), part(s, id, "arm_l")];
    const s1 = attachParts(s, id, arms, "chest"); expect(rigOf(s1.nodes[id])!.parts.filter((q) => arms.includes(q.node)).map((q) => q.bone)).toEqual(["chest", "chest"]);
    const s2 = bendParts(attachParts(s, id, arms), id, arms, true), r2 = rigOf(s2.nodes[id])!;
    expect(arms.map((a) => r2.parts.find((q) => q.node === a)!.skin?.bones.join("+"))).toEqual(["uaR+faR", "uaL+faL"]);
    const s3 = bendParts(s2, id, arms, false); expect(rigOf(s3.nodes[id])!.parts.filter((q) => arms.includes(q.node)).every((q) => !q.skin)).toBe(true);
  });
  it("Auto-fit: the elbows / knees land inside the arm / leg parts, the shoulders and hips at their top ends", () => {
    const { s, id } = sample(), s1 = autoFitPerson(s, id), r = rigOf(s1.nodes[id])!;
    expect(s1).not.toBe(s);
    const tip = (b: string) => { const q = restAt(r.bones.find((x) => x.id === b)!, 0); return [q.x + Math.cos((q.ang * Math.PI) / 180) * q.len, q.y + Math.sin((q.ang * Math.PI) / 180) * q.len]; };
    const head = (b: string) => { const q = restAt(r.bones.find((x) => x.id === b)!, 0); return [q.x, q.y]; };
    for (const [bone, nm] of [["uaR", "arm_r"], ["uaL", "arm_l"], ["thR", "leg_r"], ["thL", "leg_l"]] as const) {
      const c = partCentre(s1, id, part(s1, id, nm)), j = tip(bone), h = head(bone);
      expect(Math.hypot(j[0] - c[0], j[1] - c[1])).toBeLessThan(25);      // the middle joint at the limb's middle
      expect(h[1]).toBeLessThan(c[1]);      // the upper end above it
    }
    const hd = partCentre(s1, id, part(s1, id, "head")), ht = tip("head"); expect(Math.abs(ht[0] - hd[0])).toBeLessThan(8); expect(ht[1]).toBeLessThan(hd[1]);
    const before = JSON.stringify(Object.values(s.nodes).filter((n) => n.kind === "shape").map((n) => n.t));
    expect(JSON.stringify(Object.values(s1.nodes).filter((n) => n.kind === "shape").map((n) => n.t))).toBe(before);      // the art never moves
  });
});

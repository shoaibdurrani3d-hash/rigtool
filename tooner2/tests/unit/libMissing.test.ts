// The pose library on a person skeleton that is missing some bones (removed in the Character Editor, a character without feet):
// it still poses the bones that are there and names the missing ones; a non-person skeleton is refused.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { canUseLibrary, libMissing, libPoseRig } from "../../src/core/motionLib";
import { rigOf, chainBones, type Rig } from "../../src/core/rig";
import LIB from "../../src/data/stickrigLib.json";

describe("library with missing bones", () => {
  it("poses what is there, names what is missing", () => {
    const a = addStickPerson(emptyScene(), 500, 800, 300), r0 = rigOf(a.scene.nodes[a.id])!;
    const r: Rig = { ...r0, bones: r0.bones.filter((b) => b.id !== "ftL" && b.id !== "uaL").map((b) => (b.parent === "uaL" ? { ...b, parent: "chest" } : b)) };
    expect(canUseLibrary(r)).toBe(true); expect(libMissing(r)).toEqual(["uaL", "ftL"]);
    const pose = (LIB as unknown as { poses: Parameters<typeof libPoseRig>[1][] }).poses.find((p) => p.v !== "f")!;
    const out = libPoseRig(r, pose); expect(Object.values(out.pose).every(Number.isFinite)).toBe(true); expect(Object.values(out.fw ?? {}).some((v) => v !== 0)).toBe(true);
    expect(canUseLibrary({ ...r0, bones: chainBones(300, 4) })).toBe(false);
  });
});

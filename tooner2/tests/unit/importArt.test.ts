// Top bar › Import of a layered SVG: each named group = a layer (Make Bone Character turns them into the character's layers); an unnamed
// group that only wraps named groups (Ben's file) is looked through - it gave one layer for the whole body
import { it, expect } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { artFromSvg } from "../../src/ui/importArt";
import { LAYERED_CHARACTER_SVG } from "../../src/data/layeredCharacter";
it("Ben's layered SVG imports as his 10 layers", () => {
  const r = artFromSvg(emptyScene(), LAYERED_CHARACTER_SVG, "Ben"), g = r.scene.nodes[r.id] as { children: string[] };
  expect(g.children.map((c) => r.scene.nodes[c].name).sort()).toEqual(["arm_L", "arm_R", "body", "foot_L", "foot_R", "hand_L", "hand_R", "head", "leg_L", "leg_R"]);
});

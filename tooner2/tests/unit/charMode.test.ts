// V2 canvas modes (TOONER2_FEATURE_PLAN.md section 9 / V2): each mode's tools, the Edit-mode fade of the other parts.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import mode, { importCharacter } from "../../src/modes/character";
import { editFade, toolsFor } from "../../src/ui/charMode";
import { partOrder } from "../../src/core/charImport";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import type { Scene } from "../../src/core/types";

const ids = (m: Parameters<typeof toolsFor>[1]) => toolsFor(mode.tools, m).map((t) => t.id);
describe("V2 character canvas modes", () => {
  it("each mode shows only its own tools; Fit joints / Add bones are gone (Character Editor)", () => {
    expect(ids("object")).toEqual(["select", "stage", "xform"]);
    expect(ids("pose")).toEqual(["bones", "a360", "stage"]);      // 3D-A: the 360 Angle Creator tool
    const e = ids("edit");
    for (const t of ["direct", "pen", "curve", "freehand", "paintbrush", "rect", "ellipse", "polygon", "star", "addpt", "delpt", "liquify", "gradient", "xform"]) expect(e).toContain(t);
    expect(e).not.toContain("bones"); expect(e).not.toContain("select");
    expect(mode.tools.map((t) => t.id)).not.toContain("fitjoints"); expect(mode.tools.map((t) => t.id)).not.toContain("addbones");
    expect(mode.tools.every((t) => t.sub && t.sub.length && t.group)).toBe(true);      // every tool says its modes and its rail group
  });
  it("Edit mode: the other parts of the chosen part's character fade to 25 %, the part and everything else stay", () => {
    const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } }, SAMPLE_CHARACTER_SVG, "biped"), s: Scene = r.scene, id = r.id!;
    const parts = partOrder(s, id), torso = parts.find((q) => s.nodes[q].name === "torso")!, out = editFade(s, id, torso);
    expect(out.nodes[torso]).toBe(s.nodes[torso]); expect(out.nodes[id]).toBe(s.nodes[id]);
    for (const q of parts) if (q !== torso) expect(out.nodes[q].opacity).toBeCloseTo(s.nodes[q].opacity * 0.25);
    expect(editFade(s, id, null)).toBe(s);      // no part chosen: nothing fades
    expect(editFade(s, null, torso)).toBe(s);
  });
});

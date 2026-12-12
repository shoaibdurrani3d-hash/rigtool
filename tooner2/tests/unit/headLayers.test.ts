// F1: a head from your own layers - features found by name, ✂ mask by the Face in every view, Auto mask, order, ◐ attach to the head
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { rigOf, SLOTS } from "../../src/core/rig";
import { autoAttachByNames } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { autoMask, bindToHead, faceLayer, featureOf, headLayers, maskState, orderHead, setMasked } from "../../src/core/headLayers";
import type { Scene } from "../../src/core/types";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400">
  <g id="head"><g id="hair_back"><rect x="60" y="0" width="80" height="90"/></g><g id="face"><circle cx="100" cy="50" r="40"/></g>
    <g id="eye_l"><circle cx="85" cy="45" r="5"/></g><g id="eye_r"><circle cx="115" cy="45" r="5"/></g>
    <g id="brow_l"><rect x="78" y="34" width="14" height="3"/></g><g id="brow_r"><rect x="108" y="34" width="14" height="3"/></g>
    <g id="nose"><circle cx="100" cy="55" r="3"/></g><g id="mouth"><rect x="90" y="68" width="20" height="4"/></g></g>
  <g id="ear_l"><circle cx="58" cy="50" r="8"/></g>
  <g id="torso"><rect x="70" y="100" width="60" height="120"/></g><g id="leg_l"><rect x="72" y="220" width="20" height="170"/></g><g id="leg_r"><rect x="108" y="220" width="20" height="170"/></g></svg>`;
const make = () => { const r = importCharacter({ ...emptyScene(), anim: { ...newAnim(), frames: 24 } } as Scene, SVG, "biped"); return { s: autoAttachByNames(r.scene, r.id!).scene, id: r.id! }; };
const byName = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!.id;

describe("F1 head layers", () => {
  it("features are found by name in any spelling", () => {
    expect(featureOf("eye_l")).toBe("eye"); expect(featureOf("EyeR")).toBe("eye"); expect(featureOf("Left brow")).toBe("brow");
    expect(featureOf("hair back")).toBe("hairB"); expect(featureOf("Hair_front")).toBe("hairF"); expect(featureOf("mouth-open")).toBe("mouth");
    expect(featureOf("Face")).toBe("face"); expect(featureOf("earring L")).toBe("ear"); expect(featureOf("torso")).toBe(null);
  });
  it("rows: the head part, its layers front first; a feature part not on the Head bone (ear_l) listed unbound; ◐ binds it", () => {
    const { s, id } = make(), rows = headLayers(s, id);
    expect(rows.find((q) => q.name === "head")).toMatchObject({ depth: 0, kids: 8, bound: true });
    expect(rows.filter((q) => q.depth === 1).map((q) => q.name)).toEqual(["mouth", "nose", "brow_r", "brow_l", "eye_r", "eye_l", "face", "hair_back"]);
    const ear = rows.find((q) => q.name === "ear_l")!; expect(ear.bound).toBe(false); expect(ear.side).toBe("L");
    const s2 = bindToHead(s, id, ear.id); expect(headLayers(s2, id).find((q) => q.name === "ear_l")!.bound).toBe(true);
    expect(rigOf(s2.nodes[id])!.parts.find((p) => p.node === ear.id)!.bone).toBe("head");
  });
  it("✂ Auto mask: eyes + brows clipped by the Face in every view; switch one off; Face found by name", () => {
    const { s, id } = make(), face = faceLayer(s, id)!; expect(s.nodes[face].name).toBe("face");
    const a = autoMask(s, id); expect(a.ids.map((q) => a.scene.nodes[q].name).sort()).toEqual(["brow_l", "brow_r", "eye_l", "eye_r"]);
    for (const q of SLOTS) expect(rigOf(a.scene.nodes[id])!.clip![q]![byName(s, "eye_l")]).toEqual({ by: face });
    expect(maskState(a.scene, id, byName(s, "eye_r"), face)).toBe("on"); expect(maskState(a.scene, id, byName(s, "nose"), face)).toBe("off");
    const off = setMasked(a.scene, id, [byName(s, "eye_r")], false); expect(maskState(off, id, byName(s, "eye_r"), face)).toBe("off");
    expect(setMasked(a.scene, id, [face], true)).toBe(a.scene);      // the face never masks itself
  });
  it("no layer named Face: the biggest plain layer is the mask shape", () => {
    const { s, id } = make(), f = byName(s, "face"), s2 = { ...s, nodes: { ...s.nodes, [f]: { ...s.nodes[f], name: "Layer 3" } } };
    expect(faceLayer(s2, id)).toBe(f);
  });
  it("drag order: layers inside the head part (every view); head parts among themselves keep the body's per-view order", () => {
    const { s, id } = make(), head = byName(s, "head"), rows = headLayers(s, id).filter((q) => q.depth === 1).map((q) => q.id);
    const nose = byName(s, "nose"), next = [nose, ...rows.filter((q) => q !== nose)];
    const s2 = orderHead(s, id, head, next); expect((s2.nodes[head] as { children: string[] }).children.at(-1)).toBe(nose);
    const ear = byName(s, "ear_l"), ch0 = (s.nodes[id] as { children: string[] }).children;
    const s3 = orderHead(s, id, id, [head, ear]), ch = (s3.nodes[id] as { children: string[] }).children;
    expect(ch.indexOf(ear)).toBeLessThan(ch.indexOf(head)); expect(ch.filter((q) => q !== ear && q !== head)).toEqual(ch0.filter((q) => q !== ear && q !== head));
  });
});

// 3D-7 Sprite Editor / Hand Pose Editor / Hand tab on Ben: element drawings, sprite keys (Auto = the angle's drawing), Hands Facing,
// Auto Hand Flip (palm to the camera in a wave), flip, delete / rename / duplicate / replace, the angle table
import { beforeAll, describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, getProp, newAnim } from "../../src/core/anim";
import { applyRigs, elOfShape, rigOf, setRig, type Rig } from "../../src/core/rig";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import * as E from "../../src/core/spriteEls";
import { spriteSetOf } from "../../src/core/sprites";
import { packCharacter, placeCharacter } from "../../src/core/myChars";
import { skinMode } from "../../src/core/skin";
import type { Scene } from "../../src/core/types";

beforeAll(() => { skinMode.mesh = false; });
const ben = () => { const r = addLayeredCharacter({ ...emptyScene(), anim: newAnim() }); return { s: applyRigs(r.scene), id: r.id }; };
const partOf = (s: Scene, id: string, bone: string) => rigOf(s.nodes[id])!.parts.find((p) => p.bone === bone)!.node;
// which element drawing(s) the part shows after posing at view v
const shows = (s: Scene, id: string, part: string, v: number, f?: (r: Rig) => Rig) => { const q = applyRigs(setRig(s, id, (r) => (f ? f({ ...r, view: v }) : { ...r, view: v }))), g = q.nodes[part] as { children: string[] };
  return [...new Set(g.children.map((c) => q.nodes[c]).filter((n) => n?.visible && elOfShape(n)).map((n) => elOfShape(n)))].join(","); };
const wave = (r: Rig): Rig => ({ ...r, pose: { ...r.pose, uaR: 150, faR: 25 } }), punch = (r: Rig): Rig => ({ ...r, pose: { ...r.pose, uaR: 0, faR: 0 }, fw: { ...(r.fw ?? {}), uaR: 90, faR: 0 } });

describe("3D-7 sprites on Ben", () => {
  it("elements: his hand's sheet drawings with their angles; the missing sheet hands can be added", () => {
    const b = ben(), h = partOf(b.s, b.id, "haR"), els = E.elementsOf(b.s, h);
    expect(els.map((e) => e.name)).toEqual(["Relaxed", "3/4", "Side", "Back", "Palm"]);
    expect(els.find((e) => e.name === "Relaxed")!.angles).toEqual([0]); expect(els.find((e) => e.name === "Back")!.angles).toEqual([135, 180]);
    expect(E.sheetMissing(b.s, b.id, h)).toEqual(["Fist", "Fist side", "On knee"]);
    const s1 = E.addSheetEl(b.s, b.id, h, "Fist"); expect(E.elementsOf(s1, h).map((e) => e.name)).toContain("Fist"); expect(E.sheetMissing(s1, b.id, h)).toEqual(["Fist side", "On knee"]);
    expect(E.angleTable(b.s, h)).toEqual({ 0: "relaxed", 45: "34", 90: "side", 135: "back", 180: "back" });
  });
  it("a placed copy of Ben (Ready-made, My characters: new ids) still has his sheet hands", () => {
    const b = ben(), c = packCharacter(b.s, b.id, "Ben", "ben")!, pl = placeCharacter({ ...emptyScene(), anim: newAnim() }, c, 500, 900), s = applyRigs(pl.scene), h = partOf(s, pl.id, "haR");
    expect(E.elementsOf(s, h).map((e) => e.name)).toEqual(["Relaxed", "3/4", "Side", "Back", "Palm"]); expect(E.sheetMissing(s, pl.id, h)).toEqual(["Fist", "Fist side", "On knee"]);
    const s1 = E.addSheetEl(s, pl.id, h, "Palm"); expect(E.elementsOf(s1, h).length).toBe(5);      // already there: not added twice
  });
  it("a sprite key forces an element at every angle; Auto (0) goes back to the angle's drawing; keys hold", () => {
    const b = ben(), h = partOf(b.s, b.id, "haR"); let s = E.addSheetEl(b.s, b.id, h, "Fist");
    expect(shows(s, b.id, h, 45, punch)).toBe("34");
    s = E.keyElement(s, b.id, h, 10, { sheet: "Fist" }); s = E.keyElement(s, b.id, h, 30, null);
    expect(spriteSetOf(s.nodes[h])!.list).toEqual([{ sheet: "Fist" }]);
    expect(shows(applyPose(s, 20), b.id, h, 45, punch)).toBe("fist"); expect(shows(applyPose(s, 20), b.id, h, 180)).toBe("fist");
    expect(shows(applyPose(s, 30), b.id, h, 45, punch)).toBe("34"); expect(shows(applyPose(s, 5), b.id, h, 45, punch)).toBe("34");
    expect(getProp(applyPose(s, 25).nodes[b.id], "rig.p." + h)).toBe(1);
  });
  it("Auto Hand Flip: a wave shows the palm from the front and the back from behind; standing / a punch keep the angle's drawing; off = angle only", () => {
    const b = ben(), h = partOf(b.s, b.id, "haR");
    expect(shows(b.s, b.id, h, 0)).toBe("relaxed"); expect(shows(b.s, b.id, h, 90)).toBe("side"); expect(shows(b.s, b.id, h, 45, punch)).toBe("34");
    expect(shows(b.s, b.id, h, 0, wave)).toBe("palm"); expect(shows(b.s, b.id, h, 45, wave)).toBe("palm"); expect(shows(b.s, b.id, h, 180, wave)).toBe("back");
    const off = E.setHand(b.s, b.id, (q) => ({ ...q, auto: false })); expect(shows(off, b.id, h, 0, wave)).not.toBe("palm");
    const swapped = E.setHandPart(b.s, b.id, h, "back", true); expect(shows(swapped, b.id, h, 0, wave)).toBe("back");      // Palm Facing: Back
  });
  it("Hands Facing keys: Up = Palm, Down = Back, Flip = mirrored about the wrist", () => {
    const b = ben(), h = partOf(b.s, b.id, "haR");
    let s = E.keyFacing(b.s, b.id, h, 0, 1); expect(shows(s, b.id, h, 45)).toBe("palm");
    s = E.keyFacing(s, b.id, h, 10, 2); expect(shows(applyPose(s, 12), b.id, h, 45)).toBe("back");
    const tx = (q: Scene) => applyRigs(q).nodes[h].t; s = E.keyFacing(b.s, b.id, h, 0, 3);
    expect(Math.sign(tx(s).sx * tx(b.s).sx * tx(s).sy * tx(b.s).sy)).toBe(-1);      // mirrored
    expect(shows(s, b.id, h, 0)).toBe("relaxed");
  });
  it("delete / rename / duplicate / flip / replace / angle table", () => {
    const b = ben(), h = partOf(b.s, b.id, "haR"); let s = E.addSheetEl(b.s, b.id, h, "Fist");
    expect(E.deleteEl(s, b.id, h, { tag: "relaxed" }).err).toMatch(/0°/);      // still the 0° drawing
    s = E.keyElement(s, b.id, h, 0, { sheet: "Palm" }); s = E.keyElement(s, b.id, h, 10, { sheet: "Fist" });
    expect(E.deleteEl(s, b.id, h, { tag: "palm" }).err).toMatch(/1 pad point/);      // Palm = his hand pointing at the camera
    const d = E.deleteEl(s, b.id, h, { tag: "fist" }); expect(d.err).toBeUndefined();
    expect(d.scene.anim!.tracks[b.id]["rig.p." + h].map((k) => k.v)).toEqual([1, 0]); expect(E.elementsOf(d.scene, h).map((e) => e.tag)).not.toContain("fist");
    const r = E.renameEl(s, h, "fist", "Punch"); expect(E.elementsOf(r, h).map((e) => e.name)).toContain("Punch"); expect(spriteSetOf(r.nodes[h])!.list.some((q) => "sheet" in q && q.sheet === "Punch")).toBe(true);
    const du = E.duplicateEl(s, h, "fist"); expect(du.name).toBe("Fist 2"); expect(E.elementsOf(du.scene, h).length).toBe(E.elementsOf(s, h).length + 1);
    const t = E.setAngleEl(s, h, 0, "fist"); expect(E.angleTable(t, h)[0]).toBe("fist"); expect(shows(t, b.id, h, 0)).toBe("fist");
    const fl = E.flipEl(s, b.id, h, { tag: "fist" }), dOf = (q: Scene) => (q.nodes[E.elementsOf(q, h).find((e) => e.tag === "fist")!.ids[0]] as { geom: { d: string } }).geom.d; expect(dOf(fl)).not.toBe(dOf(s));
    const lib = E.libSprite(34)!, rp = E.replaceEl(s, b.id, h, { tag: "fist" }, lib); expect(E.elementsOf(rp, h).find((e) => e.tag === "fist")!.ids.length).toBe(lib.items.length);
    const g = E.keyElement(b.s, b.id, h, 0, { lib: "hands", i: 33 }); expect(shows(g, b.id, h, 0)).toBe("");      // a library hand in the slot: no element drawing shows
  });
});

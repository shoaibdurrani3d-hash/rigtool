// B1: SVG character import (parts by name, whole limbs bend), Attach (no jump; loose objects pulled in; animated ones keep their motion),
// layer order per view.
import { isBent } from "../../src/core/skin";
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes } from "../../src/core/doc";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { rigOf, setRig } from "../../src/core/rig";
import { worldAff } from "../../src/core/geom";
import { attachAtJoint, attachTo, autoAttachByNames, detachPart, isAttached, moveInOrder, partOrder, partsReport, setPartOrder } from "../../src/core/charImport";
import { fitTemplate, importCharacter } from "../../src/modes/character";
import { SAMPLE_CHARACTER_SVG } from "../../src/data/sampleCharacter";
import type { Scene, ShapeNode } from "../../src/core/types";
import GUIDE_APP from "../../src/data/characterGuide.md?raw";
import GUIDE_ROOT from "../../../TOONER2_CHARACTER_SVG_GUIDE.md?raw";

const base = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } });
const byName = (s: Scene, ch: string, nm: string) => Object.values(s.nodes).find((n) => n.parent === ch && n.name === nm)!;
describe("B1 character import + attach", () => {
  it("the in-app naming guide is the same text as TOONER2_CHARACTER_SVG_GUIDE.md", () => {
    expect(GUIDE_APP.length).toBeGreaterThan(1000); expect(GUIDE_APP).toBe(GUIDE_ROOT);
  });
  it("part names from any drawing program: Inkscape labels, Illustrator escaped ids, data-name", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 100 200">
      <g inkscape:groupmode="layer" id="layer1" inkscape:label="head"><circle cx="50" cy="20" r="18"/></g>
      <g id="torso_1_"><rect x="30" y="40" width="40" height="60"/></g>
      <g id="arm_x5F_l"><rect x="72" y="42" width="10" height="60"/></g>
      <g id="g77" data-name="leg_r"><rect x="32" y="100" width="14" height="96"/></g></svg>`;
    const r = importCharacter(base(), svg, "biped");
    expect(partOrder(r.scene, r.id!).map((q) => r.scene.nodes[q].name)).toEqual(["head", "torso", "arm_l", "leg_r"]);
  });
  it("import: every named group is a part, NOTHING attached; Auto-attach by names (when pressed) binds by name, whole limbs bend", () => {
    const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"), id = r.id!;
    expect(partOrder(r.scene, id).map((q) => r.scene.nodes[q].name).sort()).toEqual(["arm_l", "arm_r", "foot_l", "foot_r", "hand_l", "hand_r", "head", "leg_l", "leg_r", "scarf", "torso"]);
    expect(rigOf(r.scene.nodes[id])!.parts.length).toBe(0);
    for (const n of Object.values(r.scene.nodes)) if (n.parent) expect((r.scene.nodes[n.parent] as { children: string[] }).children).toContain(n.id);      // a sound tree
    const H = r.scene.frame.h, ch = r.scene.nodes[id]; expect(Math.abs(worldAff(r.scene, ch)[5] - H * 0.92)).toBeLessThan(H * 0.05);
    const a = autoAttachByNames(r.scene, id), rows = partsReport(a.scene, id), row = (nm: string) => rows.find((q) => q.name === nm)!;
    expect(a.done.length).toBe(10); expect(row("head").bone).toBe("head"); expect(row("hand_l").bone).toBe("haL"); expect(row("foot_r").bone).toBe("ftR");
    expect(row("arm_l").bends).toEqual(["Upper arm L", "Forearm L"]); expect(row("leg_r").bends).toEqual(["Thigh R", "Shin R"]);
    expect(isAttached(a.scene, id, byName(a.scene, id, "scarf").id)).toBe(false);      // no body-part name: left for the user
  });
  it("drop on a joint = bends over both bones; detach = back to free, where it is", () => {
    const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"), id = r.id!, arm = byName(r.scene, id, "arm_r").id;
    const w0 = worldAff(r.scene, r.scene.nodes[arm]), j = attachAtJoint(r.scene, id, arm, "uaR", "faR"), p = rigOf(j.nodes[id])!.parts.find((q) => q.node === arm)!;
    expect(p.bone).toBe("uaR"); expect(p.skin!.bones).toEqual(["uaR", "faR"]); worldAff(j, j.nodes[arm]).forEach((v, i) => expect(v).toBeCloseTo(w0[i], 4));
    const bent = setRig(j, id, (q) => ({ ...q, pose: { faR: 60 } })); const shape = bent.nodes[bent.nodes[arm].kind === "group" ? (bent.nodes[arm] as { children: string[] }).children[0] : arm] as ShapeNode; expect(shape.warp || isBent(shape)).toBeTruthy();
    const d = detachPart(j, id, arm); expect(isAttached(d, id, arm)).toBe(false);
    const ft = fitTemplate(j, id, "biped"); expect(rigOf(ft.nodes[id])!.parts.length).toBe(0);
  });
  it("attach: a part moves to another bone without jumping and then follows it", () => {
    const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"), id = r.id!, sc = byName(r.scene, id, "scarf");
    const before = worldAff(r.scene, sc), s1 = attachTo(r.scene, id, sc.id, "head"), after = worldAff(s1, s1.nodes[sc.id]);
    before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 4));
    expect(rigOf(s1.nodes[id])!.parts.find((q) => q.node === sc.id)!.bone).toBe("head");
    const turned = setRig(s1, id, (q) => ({ ...q, pose: { head: 30 } })); expect(turned.nodes[sc.id].t.rot).not.toBeCloseTo(s1.nodes[sc.id].t.rot, 1);
  });
  it("attach: a loose animated object comes in through a holder and keeps its own keys", () => {
    let s = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped").scene; const id = Object.values(s.nodes).find((n) => rigOf(n))!.id;
    const bag: ShapeNode = { id: "bag", kind: "shape", name: "Bag", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 700, y: 600, rot: 0, sx: 1, sy: 1 }, geom: { type: "rect", w: 40, h: 60 }, fill: { type: "solid", color: "#80f" }, stroke: null };
    s = addNodes(s, [bag]); s = setKey(setKey(s, "bag", "t.rot", 0, -20), "bag", "t.rot", 24, 20);
    const w0 = worldAff(applyPose(s, 0), applyPose(s, 0).nodes.bag), a = attachTo(s, id, "bag", "haR"), hold = a.nodes.bag.parent!;
    expect(a.nodes[hold].parent).toBe(id); expect(rigOf(a.nodes[id])!.parts.some((q) => q.node === hold)).toBe(true);
    const p0 = applyPose(a, 0), p24 = applyPose(a, 24); worldAff(p0, p0.nodes.bag).forEach((v, i) => expect(v).toBeCloseTo(w0[i], 3));
    expect(p24.nodes.bag.t.rot).toBeCloseTo(20, 4); expect(a.root.includes("bag")).toBe(false);
  });
  it("layer order: per view (back to front); several parts move together", () => {
    const r = importCharacter(base(), SAMPLE_CHARACTER_SVG, "biped"), id = r.id!, o = partOrder(r.scene, id), head = byName(r.scene, id, "head").id, torso = byName(r.scene, id, "torso").id;
    const moved = moveInOrder(o, [head, torso], o[0]); expect(moved.slice(0, 2)).toEqual(o.filter((q) => q === head || q === torso));
    const s1 = setPartOrder(r.scene, id, moved); expect(partOrder(s1, id).slice(0, 2)).toEqual(moved.slice(0, 2));
    const side = setRig(s1, id, (q) => ({ ...q, view: 90 })); expect(rigOf(side.nodes[id])!.order?.[90]).toBeUndefined();
  });
});

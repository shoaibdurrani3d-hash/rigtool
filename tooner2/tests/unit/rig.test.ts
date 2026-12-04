// Phase C1 rig core: FK, views (rest layouts + drawings, morph / swap, mirror), draw order per view, IK, edits written back, auto bind.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyRigs, autoBindPart, boneTip, charOf, geomAt, getRigProp, morphGeom, poseBones, restAt, rigOf, setRig, setRigProp, solveIK2, viewSide, viewsOf, TEMPLATES } from "../../src/core/rig";
import { worldAff, affApply, geomBox } from "../../src/core/geom";
import type { Scene, ShapeNode } from "../../src/core/types";

const make = () => addStickPerson(emptyScene(), 960, 900, 300);
const byName = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const at = (s: Scene, nm: string) => { const n = byName(s, nm); return affApply(worldAff(s, n, false), 0, 0); };

describe("rig core", () => {
  it("a stick person: parts follow their bones; feet on the ground at the character's position", () => {
    const { scene, id } = make(), r = rigOf(scene.nodes[id])!;
    expect(r.bones.length).toBe(16); expect(r.parts.length).toBe(15);
    const [fx, fy] = at(scene, "Shin R");
    expect(fy).toBeGreaterThan(900 - 300 * 0.3); expect(fy).toBeLessThan(900);
    const [hx, hy] = at(scene, "Head"); expect(hx).toBeCloseTo(960, 0); expect(hy).toBeLessThan(900 - 300 * 0.75);
    expect(fx).toBeLessThan(960);      // the right leg is on screen left from the front
  });
  it("FK: turning the upper arm carries the forearm and hand", () => {
    const { scene, id } = make(), h0 = at(scene, "Hand R");
    const s2 = setRig(scene, id, (r) => ({ ...r, pose: { ...r.pose, uaR: 60 } })), h1 = at(s2, "Hand R");
    expect(Math.hypot(h1[0] - h0[0], h1[1] - h0[1])).toBeGreaterThan(40);
    expect(at(s2, "Hand L")).toEqual(at(scene, "Hand L"));
  });
  it("views: shoulders stack from the side, right / left change sides from the back, mirror for 270", () => {
    const { scene, id } = make(), view = (v: number) => setRig(scene, id, (r) => ({ ...r, view: v }));
    const gap = (s: Scene) => Math.abs(at(s, "Upper arm R")[0] - at(s, "Upper arm L")[0]);
    expect(gap(view(90))).toBeLessThan(gap(view(0)) * 0.3);
    expect(at(view(180), "Upper arm R")[0]).toBeGreaterThan(960);
    const a90 = at(view(90), "Foot R"), a270 = at(view(270), "Foot R");
    expect(a270[0] - 960).toBeCloseTo(-(a90[0] - 960), 3);      // 270 = the side view mirrored
    expect(viewSide(300)).toEqual({ a: 60, mirror: true });
    expect(restAt(rigOf(scene.nodes[id])!.bones.find((b) => b.id === "uaR")!, 22.5).x).toBeCloseTo((-0.16 * 300 + -0.09 * 300) / 2, 3);      // halfway between front and 3/4
  });
  it("drawings: the face morphs between front and side (same points), hides from behind; torso narrower from the side", () => {
    const { scene, id } = make(), view = (v: number) => setRig(scene, id, (r) => ({ ...r, view: v }));
    const face = (s: Scene) => byName(s, "Face") as ShapeNode;
    expect(face(view(0)).visible).toBe(true); expect(face(view(180)).visible).toBe(false);
    const g45 = face(view(45)).geom, g67 = face(view(67.5)).geom, g90 = face(view(90)).geom;
    expect(g67.type).toBe("path"); expect(g67).not.toEqual(g45); expect(g67).not.toEqual(g90);      // in between: a morph
    const w = (s: Scene) => { const b = geomBox((byName(s, "Torso") as ShapeNode).geom); return b.x1 - b.x0; };
    expect(w(view(90))).toBeLessThan(w(view(0)) * 0.8);
  });
  it("draw order per view: from the side the far (left) arm is behind the torso, the near one in front", () => {
    const { scene, id } = make(), s = setRig(scene, id, (r) => ({ ...r, view: 90 })), kids = s.nodes[id].kind === "group" ? s.nodes[id].children : [];
    const idx = (nm: string) => kids.indexOf(byName(s, nm).id);
    expect(idx("Upper arm L")).toBeLessThan(idx("Torso")); expect(idx("Upper arm R")).toBeGreaterThan(idx("Torso"));
    const f = setRig(scene, id, (r) => ({ ...r, view: 0 })), k0 = f.nodes[id].kind === "group" ? f.nodes[id].children : [];
    expect(k0.indexOf(byName(f, "Upper arm L").id)).toBeGreaterThan(k0.indexOf(byName(f, "Torso").id));
  });
  it("morph or swap: same points morph, different outlines swap at the middle", () => {
    const a = { type: "path" as const, d: "M 0 0 L 10 0 L 10 10 Z" }, b = { type: "path" as const, d: "M 0 0 L 20 0 L 20 20 Z" }, c = { type: "ellipse" as const, rx: 5, ry: 5 };
    expect((morphGeom(a, b, 0.5) as { d: string }).d).toContain("15");
    expect(morphGeom(a, c, 0.4)).toBe(a); expect(morphGeom(a, c, 0.6)).toBe(c);
    expect(geomAt({ 0: a, 90: b }, 45)).toEqual(morphGeom(a, b, 0.5));
  });
  it("IK: the hand reaches a point; the elbow bends the way it bends", () => {
    const { scene, id } = make(), r = rigOf(scene.nodes[id])!, tgt = { x: 0, y: -160 };
    const r2 = solveIK2({ ...r, pose: { ...r.pose, faR: 30 } }, "uaR", "faR", tgt.x, tgt.y);
    const M = poseBones(r2, 0), tip = boneTip(M.get("faR")!, restAt(r.bones.find((b) => b.id === "faR")!, 0).len);
    expect(Math.hypot(tip[0] - tgt.x, tip[1] - tgt.y)).toBeLessThan(1);
  });
  it("an edit to a shape while the view sits on a drawn slot is kept in that slot", () => {
    const { scene, id } = make(), s90 = setRig(scene, id, (r) => ({ ...r, view: 90 })), torso = byName(s90, "Torso") as ShapeNode;
    const edited = { type: "path" as const, d: "M -10 -10 L 10 -10 L 10 10 L -10 10 Z" };
    const s2 = applyRigs({ ...s90, nodes: { ...s90.nodes, [torso.id]: { ...torso, geom: edited } } });
    expect(viewsOf(s2.nodes[torso.id])![90]).toEqual(edited);
    const back = setRig(setRig(s2, id, (r) => ({ ...r, view: 0 })), id, (r) => ({ ...r, view: 90 }));
    expect((byName(back, "Torso") as ShapeNode).geom).toEqual(edited);
    expect(viewsOf(back.nodes[torso.id])![0]).not.toEqual(edited);
  });
  it("keyable rig values, character lookup, auto bind by name and distance, templates", () => {
    const { scene, id } = make(), ch = scene.nodes[id];
    expect(getRigProp(setRigProp(ch, "rig.view", 90), "rig.view")).toBe(90);
    expect(getRigProp(setRigProp(ch, "rig.r.uaR", 25), "rig.r.uaR")).toBe(25);
    expect(charOf(scene, byName(scene, "Face").id)?.id).toBe(id);
    const r = rigOf(ch)!;
    expect(autoBindPart(r, "left_hand", 0, 0)).toBe("haL");
    expect(autoBindPart(r, "blob", 0, -0.95 * 300)).toBe("head");
    for (const t of TEMPLATES) expect(t.bones(200).length).toBeGreaterThan(t.id === "custom" ? 0 : 3);      // "your own bones" starts with one root bone
  });
});

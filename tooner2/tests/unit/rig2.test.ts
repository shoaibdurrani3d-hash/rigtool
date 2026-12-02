// Phase C2: depth solver (limbs swinging in front of / behind the body), own view turn (head over the shoulder), foreshortening, shape
// sets (hand open -> fist), own left-side drawings, keyable z / v / s, a keyed swing checked on every frame.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyRigs, drawOf, drawingAt, getRigProp, poseBones, rigOf, setRig, setRigProp } from "../../src/core/rig";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { geomBox } from "../../src/core/geom";
import type { Scene, ShapeNode } from "../../src/core/types";

const make = () => addStickPerson(emptyScene(), 960, 900, 300);
const byName = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!;
const kids = (s: Scene, id: string) => { const n = s.nodes[id]; return n.kind === "group" ? n.children.map((c) => s.nodes[c].name) : []; };
const before = (s: Scene, id: string, a: string, b: string) => kids(s, id).indexOf(a) < kids(s, id).indexOf(b);

describe("C2 depth + views", () => {
  it("front view: an arm swung back goes behind the body, swung forward in front (hand and forearm follow)", () => {
    const { scene, id } = make();
    const back = setRig(scene, id, (r) => ({ ...r, z: { uaR: -0.8 } }));
    for (const p of ["Upper arm R", "Forearm R", "Hand R"]) expect(before(back, id, p, "Torso")).toBe(true);
    expect(before(back, id, "Torso", "Upper arm L")).toBe(true);      // the other arm stays in front
    const fwd = setRig(scene, id, (r) => ({ ...r, z: { uaR: 0.8 } }));
    expect(before(fwd, id, "Torso", "Hand R")).toBe(true);
    const bk = setRig(scene, id, (r) => ({ ...r, view: 180, z: { uaR: 0.8 } }));      // from the back, forward = away from the camera
    expect(before(bk, id, "Upper arm R", "Torso")).toBe(true);
  });
  it("side view: near limbs in front and far limbs behind whatever they swing (a keyed walk swing, every frame)", () => {
    const { scene, id } = make();
    let s: Scene = { ...setRig(scene, id, (r) => ({ ...r, view: 90 })), anim: newAnim() };
    for (const [f, v] of [[0, 1], [12, -1], [24, 1]]) for (const [b, k] of [["uaR", 1], ["uaL", -1], ["thR", -1], ["thL", 1]] as const) { s = setKey(s, id, `rig.z.${b}`, f, v * k); s = setKey(s, id, `rig.r.${b}`, f, v * k * -25); }
    for (let f = 0; f <= 24; f++) {
      const p = applyPose(s, f);
      expect(before(p, id, "Upper arm L", "Torso") && before(p, id, "Thigh L", "Torso")).toBe(true);
      expect(before(p, id, "Torso", "Upper arm R")).toBe(true);
    }
  });
  it("own view turn: the head looks over the shoulder (side drawing, one eye) while the body faces front", () => {
    const { scene, id } = make();
    const s = setRig(scene, id, (r) => ({ ...r, vo: { head: 90 } }));
    const face = byName(s, "Face") as ShapeNode, face0 = byName(scene, "Face") as ShapeNode;
    expect(face.geom).not.toEqual(face0.geom);
    const w = (g: ShapeNode["geom"]) => { const b = geomBox(g); return b.x1 - b.x0; };
    expect(w(face.geom)).toBeLessThan(w(face0.geom) * 0.5);      // one eye
    expect((byName(s, "Torso") as ShapeNode).geom).toEqual((byName(scene, "Torso") as ShapeNode).geom);
    const sl = setRig(scene, id, (r) => ({ ...r, vo: { head: -90 } }));      // looking the other way = the side drawing mirrored
    expect((byName(sl, "Face") as ShapeNode).t.sx * (byName(sl, "Face") as ShapeNode).t.sy).toBeLessThan(0);
  });
  it("foreshortening: an arm reaching toward the camera looks shorter from the front, not from the side", () => {
    const { scene, id } = make(), r = rigOf(scene.nodes[id])!;
    const len = (rr: typeof r, a: number) => { const m = poseBones(rr, a).get("uaR")!; return Math.hypot(m[0], m[1]); };
    expect(len({ ...r, z: { uaR: 1 } }, 0)).toBeCloseTo(0.65, 2);
    expect(len({ ...r, z: { uaR: 1 } }, 90)).toBeCloseTo(1, 3);
  });
  it("shape sets: a second hand shape, the slider morphs, an edit on a whole shape goes into that set", () => {
    const { scene, id } = make(), hand = byName(scene, "Torso") as ShapeNode, d0 = drawOf(hand)!;
    const fist = Object.fromEntries(Object.entries(d0.views!).map(([k, g]) => [k, { type: "path", d: (g as { d: string }).d.replace(/(\d+\.\d+)/, "5.5") }]));
    let s: Scene = { ...scene, nodes: { ...scene.nodes, [hand.id]: { ...hand, extra: { ...(hand.extra as object), sets: [fist], setNames: ["Fist"] } as never } } };
    s = setRig(s, id, (r) => ({ ...r, shape: { [hand.id]: 0.5 } }));
    const mid = (byName(s, "Torso") as ShapeNode).geom;
    expect(mid).not.toEqual(d0.views![0]); expect(mid).not.toEqual(fist[0]);
    s = setRig(s, id, (r) => ({ ...r, shape: { [hand.id]: 1 } }));
    expect((byName(s, "Torso") as ShapeNode).geom).toEqual(fist[0]);
    const ed = { type: "path" as const, d: "M 0 0 L 9 0 L 9 9 Z" }, t = byName(s, "Torso") as ShapeNode;
    s = applyRigs({ ...s, nodes: { ...s.nodes, [t.id]: { ...t, geom: ed } } });
    expect(drawOf(s.nodes[t.id])!.sets![0][0]).toEqual(ed); expect(drawOf(s.nodes[t.id])!.views![0]).toEqual(d0.views![0]);
  });
  it("own left-side drawings: used only when the view is mirrored", () => {
    const g = { type: "ellipse" as const, rx: 5, ry: 5 }, gl = { type: "ellipse" as const, rx: 9, ry: 2 };
    const d = { views: { 0: g, 90: g }, viewsL: { 90: gl }, noMirror: true };
    expect(drawingAt(d, 90, 0, false)).toBe(g); expect(drawingAt(d, 90, 0, true)).toBe(gl);
    expect(drawingAt({ ...d, noMirror: false }, 90, 0, true)).toBe(g);
  });
  it("keyable: rig.z / rig.v / rig.s", () => {
    const { scene, id } = make(), ch = scene.nodes[id];
    expect(getRigProp(setRigProp(ch, "rig.z.uaR", -0.5), "rig.z.uaR")).toBe(-0.5);
    expect(getRigProp(setRigProp(ch, "rig.v.head", 45), "rig.v.head")).toBe(45);
    expect(getRigProp(setRigProp(ch, "rig.s.p1", 1.5), "rig.s.p1")).toBe(1.5);
  });
});

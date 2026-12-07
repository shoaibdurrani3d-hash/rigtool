// S1 (owner 2026-12-07, the base character charactorMain.svg): a character drawn only from the front turns with its view - the head / body
// narrow from the side, the face / pocket / strings slide round and are out of sight from the back - and its limbs layer by view (the near
// arm in front of the body from the side, the far one behind), the front keeping the drawing's own order.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { rigOf, setRig } from "../../src/core/rig";
import { attachRest } from "../../src/core/charImport";
import { importCharacter } from "../../src/modes/character";
import { autoFitPerson } from "../../src/ui/charEditor";
import { BASE_CHARACTER_SVG } from "../../src/data/baseCharacter";
import { geomBox, worldAff } from "../../src/core/geom";
import type { Id, Scene } from "../../src/core/types";

const make = () => { const r = importCharacter({ ...emptyScene(), anim: newAnim() }, BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id! }; };
const part = (s: Scene, id: Id, nm: string) => (s.nodes[id] as unknown as { children: Id[] }).children.find((c) => s.nodes[c].name === nm)!;
const shapes = (s: Scene, p: Id) => subtree(s, p, []).map((q) => s.nodes[q]).filter((n) => n.kind === "shape");
const width = (s: Scene, p: Id) => { let x0 = Infinity, x1 = -Infinity; for (const n of shapes(s, p)) { if (!n.visible || n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const X = W[0] * x + W[2] * y + W[4]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); } } return x1 - x0; };

describe("auto turn of front-only art + view layer order", () => {
  it("the head / body turn: narrower from the side, the face goes out of sight from the back, back to the drawing at the front", () => {
    let { s, id } = make(); const head = part(s, id, "head"), body = part(s, id, "body"), n0 = shapes(s, head).length, w0 = width(s, body);
    s = setRig(s, id, (r) => ({ ...r, view: 90 })); expect(width(s, body)).toBeLessThan(w0 * 0.8); const v90 = shapes(s, head).filter((n) => n.visible).length; expect(v90).toBeLessThan(n0); expect(v90).toBeGreaterThan(2);
    s = setRig(s, id, (r) => ({ ...r, view: 180 })); expect(shapes(s, head).filter((n) => n.visible).length).toBeLessThanOrEqual(3);      // skin + hair (+ an ear): no eyes / mouth / brows
    s = setRig(s, id, (r) => ({ ...r, view: 270 })); expect(shapes(s, head).filter((n) => n.visible).length).toBe(v90);      // the other side: the same, mirrored
    s = applyPose(setRig(s, id, (r) => ({ ...r, view: 0 })), 0); expect(shapes(s, head).every((n) => n.visible)).toBe(true); expect(Math.abs(width(s, body) - w0)).toBeLessThan(0.5);
  });
  it("a drawing made for a view wins; autoTurn off = the front art in every view", () => {
    let { s, id } = make(); s = setRig(s, id, (r) => ({ ...r, autoTurn: false, view: 180 })); const head = part(s, id, "head");
    expect(shapes(s, head).every((n) => n.visible)).toBe(true);
  });
  it("limbs layer by view: from the side the near arm is in front of the body, the far one behind; the front keeps the drawing's order", () => {
    let { s, id } = make(); const order0 = [...(s.nodes[id] as unknown as { children: Id[] }).children];
    s = setRig(s, id, (r) => ({ ...r, view: 90 })); const k = (s.nodes[id] as unknown as { children: Id[] }).children, at = (nm: string) => k.indexOf(part(s, id, nm));
    expect(at("arm_L")).toBeLessThan(at("body")); expect(at("arm_R")).toBeGreaterThan(at("body"));
    s = setRig(s, id, (r) => ({ ...r, view: 0 })); expect((s.nodes[id] as unknown as { children: Id[] }).children).toEqual(order0);
    expect(rigOf(s.nodes[id])!.order?.[0]).toEqual(order0);
  });
});

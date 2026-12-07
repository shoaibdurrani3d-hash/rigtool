// S1 (owner 2026-12-07, the base character charactorMain.svg): a character drawn only from the front turns with its view - the head / body
// narrow from the side, the face / pocket / strings slide round and are out of sight from the back - and its limbs layer by view (the near
// arm in front of the body from the side, the far one behind), the front keeping the drawing's own order.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { fitPart, rigOf, setRig } from "../../src/core/rig";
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

describe("fit a part to its bone (move / turn / size round its joint)", () => {
  it("a foot moved up 12 and turned 10 degrees stays so in every view; Reset = as attached", () => {
    const { s, id } = make(), foot = part(s, id, "foot_R"), at = (q: Scene, v: number) => { const r = setRig(q, id, (x) => ({ ...x, view: v })), W = worldAff(r, r.nodes[foot], false); return [W[4], W[5], Math.atan2(W[1], W[0])]; };
    const f = fitPart(s, id, foot, { x: 0, y: -12, r: 10, s: 1 }), k = (s.nodes[id].t.sy);
    for (const v of [0, 45, 90, 180]) { const a = at(s, v), b = at(f, v); expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(5 * k); expect(Math.abs(Math.abs(b[2] - a[2]) * 180 / Math.PI - 10)).toBeLessThan(0.5); }
    const a0 = at(s, 0), b0 = at(f, 0); expect(b0[1] - a0[1]).toBeLessThan(0);      // up (from the front)
    expect(rigOf(f.nodes[id])!.parts.find((p) => p.node === foot)!.fit).toEqual({ x: 0, y: -12, r: 10, s: 1 });
    const back = fitPart(f, id, foot, null), c0 = at(back, 0); expect(Math.hypot(c0[0] - a0[0], c0[1] - a0[1])).toBeLessThan(1e-6); expect(rigOf(back.nodes[id])!.parts.find((p) => p.node === foot)!.fit).toBeUndefined();
  });
});

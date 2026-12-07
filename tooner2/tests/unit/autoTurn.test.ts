// S1 (owner 2026-12-07, the base character charactorMain.svg): a character drawn only from the front turns with its view - the head / body
// narrow from the side, the face / pocket / strings slide round and are out of sight from the back - and its limbs layer by view (the near
// arm in front of the body from the side, the far one behind), the front keeping the drawing's own order.
import { describe, expect, it } from "vitest";
import { emptyScene, subtree } from "../../src/core/doc";
import { newAnim, applyPose } from "../../src/core/anim";
import { drawOf, fitPart, rigOf, setRig } from "../../src/core/rig";
import { clipOf, ensureViews, reshapeShapes, setClip, shapesBox, startFromNearest } from "../../src/core/charViews";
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
    expect(at("arm_L")).toBeGreaterThan(at("body")); expect(at("arm_R")).toBeLessThan(at("body"));      // the file names sides by the picture: arm_L = the character's RIGHT arm, the near one from this side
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

// S1 round 2 (owner 2026-12-07: "continue S1 with hand and foot side views ... FFD in the view studio ... path clipping options")
describe("hands / feet turn; the Views studio reshape (FFD) and clip, per view", () => {
  const box = (s: Scene, p: Id) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const n of shapes(s, p)) { if (!n.visible || n.kind !== "shape") continue; const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x1, b.y0]]) { const X = W[0] * x + W[2] * y + W[4], Y = W[1] * x + W[3] * y + W[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } } return { x0, x1, y0, y1 }; };
  it("a shoe drawn from the front is long from the side (2.4 x its height) and reaches forward from the ankle; a hand narrows", () => {
    let { s, id } = make(); const foot = part(s, id, "foot_R"), hand = part(s, id, "hand_R"), f0 = box(s, foot), h0 = box(s, hand);
    s = setRig(s, id, (r) => ({ ...r, view: 90 })); const f1 = box(s, foot), h1 = box(s, hand), ank = worldAff(s, s.nodes[foot], false);
    expect(f1.x1 - f1.x0).toBeGreaterThan((f0.x1 - f0.x0) * 1.15); expect(f1.x1 - f1.x0).toBeGreaterThan(2.2 * (f0.y1 - f0.y0)); void h0; void h1; const hw = (q: Scene, p: Id) => Math.max(...shapes(q, p).map((n) => n.kind === "shape" ? geomBox(n.geom).x1 - geomBox(n.geom).x0 : 0));      // the hand's own width (it also turns with the arm)
    const f = make(); expect(hw(s, hand)).toBeLessThan(hw(f.s, part(f.s, f.id, "hand_R")) * 0.9);
    const mid = (f1.x0 + f1.x1) / 2; expect(Math.abs(mid - ank[4])).toBeGreaterThan(1);      // the toe reaches forward: the shoe is not centred on the ankle
    s = setRig(s, id, (r) => ({ ...r, view: 0 })); const f2 = box(s, foot); expect(Math.abs((f2.x1 - f2.x0) - (f0.x1 - f0.x0))).toBeLessThan(0.5);
  });
  it("Start from nearest view starts a front-only shoe from the turned drawing you see", () => {
    let { s, id } = make(); s = setRig(ensureViews(s, id), id, (r) => ({ ...r, view: 90 })); const foot = part(s, id, "foot_R"), seen = box(s, foot);
    s = startFromNearest(s, [foot], 90); for (const n of shapes(s, foot)) expect(Object.keys(drawOf(n)!.views!).sort()).toEqual(["0", "90"]);
    s = setRig(s, id, (r) => ({ ...r, view: 90 })); const b = box(s, foot); expect(Math.abs((b.x1 - b.x0) - (seen.x1 - seen.x0))).toBeLessThan(0.5);
  });
  it("Reshape: the lattice bends the part in this view only (the front keeps its drawing)", () => {
    let { s, id } = make(); s = setRig(ensureViews(s, id), id, (r) => ({ ...r, view: 45 })); const body = part(s, id, "body"), ids = shapes(s, body).map((n) => n.id), b0 = box(s, body), B = shapesBox(s, ids)!;
    s = setRig(reshapeShapes(s, ids, B, (u) => [0.1 * u, 0]), id, (r) => r); const b1 = box(s, body);      // the right side pulled out 10 %
    expect(b1.x1 - b1.x0).toBeGreaterThan((b0.x1 - b0.x0) * 1.07); expect(Math.abs(b1.x0 - b0.x0)).toBeLessThan(0.5);
    for (const n of shapes(s, body)) expect(drawOf(n)!.views![45]).toBeTruthy();
    s = setRig(s, id, (r) => ({ ...r, view: 0 })); const f = make(); expect(Math.abs((box(s, body).x1 - box(s, body).x0) - (box(f.s, part(f.s, f.id, "body")).x1 - box(f.s, part(f.s, f.id, "body")).x0))).toBeLessThan(0.5);
  });
  it("Clip: in the side view the far arm is cut by the body (a mask), not in the front; removed = no mask", () => {
    let { s, id } = make(); const arm = part(s, id, "arm_L"), body = part(s, id, "body");
    s = setClip(s, id, [arm], [90], body, true); const m = (q: Scene) => (q.nodes[arm].extra as { mask?: { id: Id; invert?: boolean } } | undefined)?.mask;
    expect(m(s)).toBeUndefined();      // front: no clip
    s = setRig(s, id, (r) => ({ ...r, view: 90 })); expect(m(s)).toEqual({ id: body, mode: "alpha", invert: true }); expect(clipOf(s, id, arm, 90)).toEqual({ by: body, out: true });
    s = setRig(s, id, (r) => ({ ...r, view: 0 })); expect(m(s)).toBeUndefined();
    s = setClip(setRig(s, id, (r) => ({ ...r, view: 90 })), id, [arm], [90], null); expect(m(s)).toBeUndefined(); expect(clipOf(s, id, arm, 90)).toBeNull();
  });
});

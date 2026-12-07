// K2a: the Create step's draft - parts, strokes moved into a part, symmetry (live mirror + make real, arm_L -> arm_R), the draft ->
// a rigged character; the Curvature pen's re-smoothing.
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes, subtree } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { affApply, geomBox, worldAff } from "../../src/core/geom";
import { rigOf } from "../../src/core/rig";
import { rigSelection } from "../../src/modes/character";
import { DRAFT_PARTS, draftParts, draftToParts, makeMirrorReal, mirrorPlan, moveInto, newDraft, partStatus, withMirror } from "../../src/core/charDraft";
import { resmooth } from "../../src/ui/tools";
import type { Id, Scene, ShapeNode } from "../../src/core/types";

const box = (s: Scene, id: Id) => { const n = s.nodes[id] as ShapeNode, b = geomBox(n.geom), W = worldAff(s, n, false), P = [affApply(W, b.x0, b.y0), affApply(W, b.x1, b.y1), affApply(W, b.x0, b.y1), affApply(W, b.x1, b.y0)]; return { x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), y1: Math.max(...P.map((p) => p[1])) }; };
const part = (s: Scene, d: Id, nm: string) => draftParts(s, d).find((c) => s.nodes[c].name === nm)!;
function drawn() {
  let s: Scene = { ...emptyScene(), anim: newAnim() }; const r = newDraft(s, 500); s = r.scene; const d = r.id;
  const half = makeShape({ type: "bezier", closed: true, nodes: [{ x: 0, y: -100, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: -60, y: -90, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: -70, y: 100, ix: 0, iy: 0, ox: 0, oy: 0 }, { x: 0, y: 100, ix: 0, iy: 0, ox: 0, oy: 0 }] }, 500, 400, "#6cc09a", "hoodie half");
  const head = makeShape({ type: "ellipse", rx: 50, ry: 60 }, 500, 220, "#f2c9a0", "head");
  const arm = makeShape({ type: "rect", w: 24, h: 160 }, 400, 420, "#6cc09a", "sleeve"); arm.t.rot = 12;
  const legs = [makeShape({ type: "rect", w: 40, h: 200 }, 470, 600, "#3e4a6a", "jeans")];
  s = addNodes(s, [half, head, arm, ...legs]);
  s = moveInto(s, [half.id], part(s, d, "Body")); s = moveInto(s, [head.id], part(s, d, "Head")); s = moveInto(s, [arm.id], part(s, d, "arm_L")); s = moveInto(s, [legs[0].id], part(s, d, "leg_L"));
  return { s, d, half: half.id, head: head.id, arm: arm.id };
}
describe("K2a Create step draft", () => {
  it("a new draft has the 10 parts; strokes go into a part where they were drawn", () => {
    const { s, d, arm } = drawn();
    expect(draftParts(s, d).map((c) => s.nodes[c].name)).toEqual(DRAFT_PARTS);
    expect(s.root).toEqual([d]); const b = box(s, arm); expect(Math.abs((b.x0 + b.x1) / 2 - 400)).toBeLessThan(0.5);
    const st = partStatus(s, d); expect(st.find((q) => q.name === "Body")!.shapes).toBe(1); expect(st.find((q) => q.name === "arm_R")!.shapes).toBe(0);
  });
  it("symmetry: left-of-axis shapes mirror live into the same part (Body) or the other side's part (arm_L -> arm_R); the centred head does not", () => {
    const { s, d, half, arm } = drawn(), plan = mirrorPlan(s, d);
    expect(plan.map((m) => m.src.name).sort()).toEqual(["hoodie half", "jeans", "sleeve"]);
    const live = withMirror(s, d), armR = part(live, d, "arm_R"), m = (live.nodes[armR] as { children: Id[] }).children.find((c) => c === "mir:" + arm)!;
    expect(m).toBeTruthy(); expect(live.nodes[m].opacity).toBe(0.5);
    const a = box(s, arm), b = box(live, m); expect(Math.abs(b.x0 - (1000 - a.x1))).toBeLessThan(0.5); expect(Math.abs(b.y0 - a.y0)).toBeLessThan(0.5);
    const real = makeMirrorReal(s, d), body = subtree(real, part(real, d, "Body"), []).filter((q) => real.nodes[q].kind === "shape");
    expect(body.length).toBe(2); const h = box(real, half), h2 = box(real, body.find((q) => q !== half)!); expect(Math.abs(h2.x1 - (1000 - h.x0))).toBeLessThan(0.5);
    expect(mirrorPlan(real, d).length).toBe(0);      // made once: no second mirror
    expect(Object.keys(withMirror(s, d).nodes).length).toBe(Object.keys(s.nodes).length + 3); expect(Object.keys(s.nodes).length).toBe(Object.keys(drawn().s.nodes).length);      // the live mirror changes nothing
  });
  it("Next: the draft becomes loose parts (mirror made real, empty parts dropped) and then a rigged character", () => {
    const { s, d } = drawn(), r = draftToParts(s, d);
    expect(r.scene.nodes[d]).toBeUndefined(); expect(r.parts.map((p) => r.scene.nodes[p].name).sort()).toEqual(["Body", "Head", "arm_L", "arm_R", "leg_L", "leg_R"]);
    const c = rigSelection(r.scene, r.parts, "biped"); expect(c.id).toBeTruthy(); expect(rigOf(c.scene.nodes[c.id!])).toBeTruthy();
  });
  it("Curvature pen: moving a smooth point keeps the curve smooth through it (handles from its neighbours)", () => {
    const sp = { closed: false, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 10, oy: 0 }, { x: 50, y: 50, ix: -10, iy: 0, ox: 10, oy: 0 }, { x: 100, y: 0, ix: -10, iy: 0, ox: 0, oy: 0 }] };
    const moved = resmooth({ ...sp, nodes: sp.nodes.map((q, i) => (i === 1 ? { ...q, y: 80 } : q)) }, [0, 1, 2]), m = moved.nodes[1];
    expect(m.ox).toBeCloseTo(100 / 6); expect(m.oy).toBeCloseTo(0); expect(m.ix).toBeCloseTo(-m.ox);
    const corner = resmooth({ closed: true, nodes: [{ x: 0, y: 0, ix: 0, iy: 0, ox: 0, oy: 0 }, ...sp.nodes.slice(1)] }, [0]); expect(corner.nodes[0].ox).toBe(0);      // a corner stays a corner
  });
});

// Character views studio helpers: views for every shape, start a view from its neighbour (same points = morph), hide / back to the
// in-between, morph or swap between slots, new strokes into a part (only in that view, where they were drawn).
import { describe, expect, it } from "vitest";
import { emptyScene, addNodes, makeShape } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { drawOf, rigOf, setRig } from "../../src/core/rig";
import { adoptStrokes, clearIn, ensureViews, hideIn, morphsBetween, partState, shapesOf, startFromNearest, viewProgress } from "../../src/core/charViews";
import { worldAff, geomBox } from "../../src/core/geom";
import { parseD, toD } from "../../src/core/paths";
import type { Scene, ShapeNode } from "../../src/core/types";

const make = () => addStickPerson(emptyScene(), 960, 900, 300);
const part = (s: Scene, nm: string) => Object.values(s.nodes).find((n) => n.name === nm)!.id;

describe("character views studio", () => {
  it("every shape gets views; a view started from its neighbour morphs; hide / in-between", () => {
    const { scene, id } = make(); let s = ensureViews(scene, id);
    const ua = part(s, "Upper arm R");
    expect(drawOf(s.nodes[ua])!.views![0]).toBeTruthy();
    expect(partState(s, ua, 90)).toBe("inherited");
    s = startFromNearest(s, [ua], 90); expect(partState(s, ua, 90)).toBe("drawn");
    expect(morphsBetween(s, ua, 0, 90)).toBe("same");
    // edit the side drawing's points (same count): it morphs
    const n = s.nodes[ua] as ShapeNode, v = drawOf(n)!.views!, sp = parseD((v[90] as { d: string }).d); sp[0].nodes[1].y += 20;
    s = { ...s, nodes: { ...s.nodes, [ua]: { ...n, extra: { ...(n.extra as object), views: { ...v, 90: { type: "path", d: toD(sp) } } } as never } } };
    expect(morphsBetween(s, ua, 0, 90)).toBe("morph");
    s = hideIn(s, [ua], 135); expect(partState(s, ua, 135)).toBe("hidden");
    s = clearIn(s, [ua], 135); expect(partState(s, ua, 135)).toBe("inherited");
    expect(viewProgress(s, id)[90].drawn).toBeGreaterThanOrEqual(1);
  });
  it("a stroke drawn in a view goes into the part (a shape part becomes a group), stays where it was drawn, only in that view", () => {
    const { scene, id } = make(); let s = setRig(ensureViews(scene, id), id, (r) => ({ ...r, view: 90 }));
    const ua = part(s, "Upper arm R"), stroke = makeShape({ type: "ellipse", rx: 10, ry: 6 }, 900, 700, "#ff0000", "Sleeve") as ShapeNode;
    s = addNodes(s, [stroke]);
    const before = worldAff(s, s.nodes[stroke.id], false), b0 = geomBox(stroke.geom);
    const r = adoptStrokes(s, id, ua, [stroke.id], 90); s = r.scene;
    expect(r.part).not.toBe(ua); expect(s.nodes[r.part!].kind).toBe("group");
    expect(rigOf(s.nodes[id])!.parts.some((q) => q.node === r.part)).toBe(true);
    expect(s.root.includes(stroke.id)).toBe(false); expect(s.nodes[stroke.id].parent).toBe(r.part);
    const after = worldAff(s, s.nodes[stroke.id], false);
    expect(Math.hypot(after[4] + after[0] * b0.x0 - (before[4] + before[0] * b0.x0), after[5] - before[5])).toBeLessThan(0.5);      // drawn where it was
    expect(shapesOf(s, r.part!).length).toBe(2);
    const v = drawOf(s.nodes[stroke.id])!.views!; expect(v[90]).toBeTruthy(); expect(v[0]).toBeNull(); expect(v[180]).toBeNull();
    expect(setRig(s, id, (q) => ({ ...q, view: 0 })).nodes[stroke.id].visible).toBe(false);      // not seen from the front
  });
  it("a stroke with no part chosen becomes a new part on the nearest bone", () => {
    const { scene, id } = make(); let s = ensureViews(scene, id);
    const stroke = makeShape({ type: "ellipse", rx: 8, ry: 8 }, 960, 900 - 280, "#00ff00", "Hat") as ShapeNode;      // near the head
    s = addNodes(s, [stroke]); const r = adoptStrokes(s, id, null, [stroke.id], 0);
    const p = rigOf(r.scene.nodes[id])!.parts.find((q) => q.node === r.part)!; expect(p.bone).toBe("head");
  });
});

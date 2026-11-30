// Round 7 phase 7b: callouts (arrow geometry, draw-on trim, follow), draw-on paths, plate, perspective
import { describe, expect, it } from "vitest";
import { emptyScene, makeShape, addNodes } from "../../src/core/doc";
import { applyFollow, arrowPoints, boxEdge, defaultArrow, drawOnGeom, headGeom, rebaseFollow, trimPoints, anchorOf } from "../../src/core/callout";
import { buildTM, defaultTM, makeTM } from "../../src/core/textmotion";
import { applyPose, setKey } from "../../src/core/anim";
import { geomBox } from "../../src/core/geom";
import type { Scene, ShapeNode } from "../../src/core/types";

describe("arrow geometry", () => {
  it("styles start and end on the points; bracket has an elbow; trim by length", () => {
    for (const st of ["curve", "hand", "straight", "bracket"] as const) { const p = arrowPoints([0, 0], [100, 50], st, 0.3); expect(p[0]).toEqual([0, 0]); expect(p[p.length - 1][0]).toBeCloseTo(100); expect(p[p.length - 1][1]).toBeCloseTo(50); }
    expect(arrowPoints([0, 0], [100, 50], "bracket", 0)).toEqual([[0, 0], [100, 0], [100, 50]]);
    const t = trimPoints([[0, 0], [100, 0]], 0.25); expect(t[t.length - 1]).toEqual([25, 0]);
    expect(boxEdge(0, 0, 50, 20, 200, 0, 10)).toEqual([60, 0]);
  });
  it("pin head: its box holds the tip and the head above it (no arcs, boxes read right)", () => {
    const h = headGeom("pin", [100, 100], 0, 1, 30)!; const b = geomBox(h.geom); expect(b.y1).toBeCloseTo(100, 0); expect(b.y0).toBeLessThan(70); expect(h.filled).toBe(true);
  });
});
describe("follow", () => {
  it("a label keeps its offset from a keyed target; moving the label re-bases it", () => {
    const box = { ...makeShape({ type: "rect", w: 100, h: 100 }, 500, 500, "#ff0000", "Box") } as ShapeNode;
    const spec = { ...defaultTM(), callout: { target: box.id, px: 0, py: 0, side: "center" as const, follow: true, arrow: defaultArrow() } };
    const { group, kids } = makeTM(spec, 500, 300); let s: Scene = addNodes(emptyScene(), [box, group]); s = { ...s, nodes: { ...s.nodes, ...Object.fromEntries(kids.map((k) => [k.id, k])) } };
    s = rebaseFollow(emptyScene(), s);      // a new label: base = now
    s = setKey(s, box.id, "t.x", 0, 500); s = setKey(s, box.id, "t.x", 10, 800);
    const p = applyPose(s, 10); expect(p.nodes[group.id].t.x).toBeCloseTo(800); expect(p.nodes[group.id].t.y).toBeCloseTo(300);
    const moved = { ...p, nodes: { ...p.nodes, [group.id]: { ...p.nodes[group.id], t: { ...p.nodes[group.id].t, y: 250 } } } }, r = rebaseFollow(p, moved);
    expect(applyPose(r, 0).nodes[group.id].t).toMatchObject({ x: 500, y: 250 });      // the new offset holds at other frames
    expect(applyFollow(r, { ...r, nodes: { ...r.nodes, [group.id]: { ...r.nodes[group.id], t: { ...r.nodes[group.id].t, x: 1 } } } })).toBe(r);      // a label being dragged is left alone
    expect(anchorOf(s, box.id, "top")).toEqual([500, 450]);
  });
});
describe("draw-on, plate, perspective", () => {
  it("draw-on trims an open path; plate goes behind; perspective shrinks the far letters", () => {
    const line = { ...makeShape({ type: "path", d: "M 0 0 L 100 0 L 100 100" }, 0, 0, "#000000", "Route"), extra: { drawOn: { at: 0, dur: 10 } } } as ShapeNode;
    const g = drawOnGeom(line, 0.5); expect(geomBox(g)).toMatchObject({ x1: 100, y1: 0 });
    const sp = { ...defaultTM(), text: "ABCD", style: { ...defaultTM().style, plate: { shape: "pill" as const, color: "#000000", pad: 10, border: null, borderW: 0, opacity: 1 }, persp: { taper: 0.5, tilt: 0 } } };
    const k = buildTM(sp, "g", 1); expect((k[0].extra as { tmu: { layer: string } }).tmu.layer).toBe("plate");
    const faces = k.filter((q) => (q.extra as { tmu: { layer: string } }).tmu.layer === "face"); expect(faces[3].t.sx).toBeLessThan(faces[0].t.sx);
  });
});

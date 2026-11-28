import { describe, expect, it } from "vitest";
import { addNodes, deleteNodes, drawOrder, duplicateNodes, emptyScene, makeShape, moveBy, newDoc, updateNodes } from "../../src/core/doc";
import { newHistory, record, redo, undo, COALESCE_MS } from "../../src/core/history";
import { fromJSON, toJSON } from "../../src/core/serialize";
import { affApply, affInv, affMul, affOf, geomBox } from "../../src/core/geom";
import { Atlas } from "../../src/render/atlas";
import { bucket } from "../../src/render/renderer";
import type { GroupNode } from "../../src/core/types";

const rect = (x = 0, y = 0) => makeShape({ type: "rect", w: 100, h: 50 }, x, y, "#ff0000");

describe("document operations", () => {
  it("add / update / move / delete keep the old scene untouched (structural sharing)", () => {
    const s0 = emptyScene(), a = rect(10, 20), b = rect(30, 40);
    const s1 = addNodes(s0, [a, b]);
    expect(s0.root).toEqual([]);
    expect(s1.root).toEqual([a.id, b.id]);
    const s2 = moveBy(s1, [a.id], 5, -5);
    expect(s2.nodes[a.id].t).toMatchObject({ x: 15, y: 15 });
    expect(s1.nodes[a.id].t).toMatchObject({ x: 10, y: 20 });
    expect(s2.nodes[b.id]).toBe(s1.nodes[b.id]);
    const s3 = deleteNodes(s2, [a.id]);
    expect(s3.root).toEqual([b.id]);
    expect(s3.nodes[a.id]).toBeUndefined();
    expect(updateNodes(s3, ["nope"], (n) => n)).toBe(s3);
  });
  it("locked nodes do not move", () => {
    const a = { ...rect(), locked: true }, s = addNodes(emptyScene(), [a]);
    expect(moveBy(s, [a.id], 9, 9).nodes[a.id].t.x).toBe(0);
  });
  it("duplicate copies subtrees, places the copy right after the original, offsets it", () => {
    const g: GroupNode = { id: "g1", kind: "group", name: "G", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] };
    let s = addNodes(emptyScene(), [g, rect()]);
    const c = rect(5, 5); s = addNodes(s, [c], "g1");
    const r = duplicateNodes(s, ["g1"]);
    expect(r.ids).toHaveLength(1);
    expect(r.scene.root[1]).toBe(r.ids[0]);
    const copy = r.scene.nodes[r.ids[0]] as GroupNode;
    expect(copy.children).toHaveLength(1);
    expect(copy.children[0]).not.toBe(c.id);
    expect(r.scene.nodes[copy.children[0]].parent).toBe(copy.id);
    expect(copy.t.x).toBe(20);
    expect(drawOrder(r.scene)).toHaveLength(3);
  });
  it("delete removes a group with its children", () => {
    const g: GroupNode = { id: "g1", kind: "group", name: "G", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 }, children: [] };
    let s = addNodes(emptyScene(), [g]); const c = rect(); s = addNodes(s, [c], "g1");
    s = deleteNodes(s, ["g1"]);
    expect(Object.keys(s.nodes)).toHaveLength(0);
  });
});

describe("history", () => {
  it("undo / redo restore exact scenes; a coalesce key merges quick edits of one field", () => {
    const s0 = emptyScene(), s1 = addNodes(s0, [rect()]), s2 = moveBy(s1, s1.root, 1, 0), s3 = moveBy(s2, s1.root, 1, 0);
    let h = record(newHistory(), s0, "add", null, 0);
    h = record(h, s1, "edit x", "x", 1000);
    h = record(h, s2, "edit x", "x", 1000 + COALESCE_MS / 2);      // merged into the previous step
    expect(h.past).toHaveLength(2);
    const u = undo(h, s3)!;
    expect(u.scene).toBe(s1);
    const r = redo(u.h, u.scene)!;
    expect(r.scene).toBe(s3);
    expect(undo(newHistory(), s0)).toBeNull();
    const late = record(record(newHistory(), s1, "e", "x", 0), s2, "e", "x", COALESCE_MS * 2);
    expect(late.past).toHaveLength(2);
  });
});

describe("file format", () => {
  it("round-trips a document exactly", () => {
    const d = newDoc("Test"); d.scene = addNodes(d.scene, [rect(1, 2), makeShape({ type: "path", d: "M 0 0 L 10 0 L 10 10 Z" }, 3, 4, "#00ff00")]);
    const back = fromJSON(toJSON(d));
    expect(back.warnings).toEqual([]);
    expect(back.doc).toEqual(d);
  });
  it("keeps unknown fields, repairs broken links, rejects other formats and newer versions", () => {
    const raw = { format: "tooner2", version: 1, meta: { name: "x" }, scene: { frame: { w: 100, h: 50, bg: "#000000" }, root: ["a", "ghost"], nodes: {
      a: { kind: "shape", name: "A", parent: null, t: { x: 1 }, geom: { type: "rect", w: 1, h: 1 }, fill: null, stroke: null, sparkle: 3 },
      b: { kind: "shape", parent: "missing", geom: { type: "ellipse", rx: 1, ry: 1 } },
      c: { kind: "spaceship" } } } };
    const r = fromJSON(JSON.stringify(raw));
    expect(r.doc.scene.nodes.a.extra).toEqual({ sparkle: 3 });
    expect(r.doc.scene.nodes.b.parent).toBeNull();
    expect(r.doc.scene.root).toEqual(["a", "b"]);
    expect(r.doc.scene.nodes.c).toBeUndefined();
    expect(r.warnings.length).toBe(2);
    expect(() => fromJSON("{\"format\":\"other\"}")).toThrow(/Not a Tooner 2 scene/);
    expect(() => fromJSON(JSON.stringify({ ...raw, version: 99 }))).toThrow(/newer Tooner 2/);
    expect(() => fromJSON("not json")).toThrow(/Not a valid JSON/);
  });
});

describe("geometry + renderer helpers", () => {
  it("affine maths and bounds", () => {
    const m = affMul(affOf({ x: 10, y: 0, rot: 90, sx: 2, sy: 1 }), affOf({ x: 1, y: 0, rot: 0, sx: 1, sy: 1 }));
    const p = affApply(m, 0, 0);
    expect(p[0]).toBeCloseTo(10); expect(p[1]).toBeCloseTo(2);
    const q = affApply(affInv(m), p[0], p[1]);
    expect(q[0]).toBeCloseTo(0); expect(q[1]).toBeCloseTo(0);
    expect(geomBox({ type: "path", d: "M -5 2 L 7 9 C 1 1 3 3 4 -1 Z" })).toEqual({ x0: -5, y0: -1, x1: 7, y1: 9 });
  });
  it("zoom buckets are half-octave steps", () => {
    expect(bucket(1)).toBe(1); expect(bucket(1.1)).toBe(1); expect(bucket(1.3)).toBeCloseTo(Math.SQRT2); expect(bucket(1000)).toBe(32);
  });
  it("atlas packs without overlap and reports full", () => {
    const a = new Atlas(256, 1), slots = [];
    for (let i = 0; i < 40; i++) { const s = a.alloc(30, 20 + (i % 3) * 5); if (s) slots.push(s); }
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      const p = slots[i], q = slots[j];
      expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true);
    }
    expect(slots.every((s) => s.x + s.w <= 256 && s.y + s.h <= 256)).toBe(true);
    expect(a.alloc(300, 10)).toBeNull();
  });
});

describe("Group / ungroup", () => {
  it("shapes stay where they are on the page; order kept; ungroup restores", async () => {
    const { emptyScene, makeShape, addNodes, groupNodes, ungroupNodes } = await import("../../src/core/doc");
    const { worldAff } = await import("../../src/core/geom");
    const a = makeShape({ type: "rect", w: 10, h: 10 }, 100, 50, "#f00", "A"), b = makeShape({ type: "rect", w: 10, h: 10 }, 300, 80, "#0f0", "B"), c = makeShape({ type: "rect", w: 10, h: 10 }, 0, 0, "#00f", "C");
    let s = addNodes(emptyScene(), [a, b, c]);
    const r0 = groupNodes(s, [b.id, a.id]); s = r0.scene; const r = { id: r0.id! };
    expect(s.root).toEqual([r.id, c.id]); expect((s.nodes[r.id] as { children: string[] }).children).toEqual([a.id, b.id]);
    expect(s.nodes[a.id].parent).toBe(r.id);
    s = { ...s, nodes: { ...s.nodes, [r.id]: { ...s.nodes[r.id], t: { x: 20, y: 0, rot: 90, sx: 2, sy: 2 } } } };      // move the group
    const before = worldAff(s, s.nodes[a.id], false);
    const u = ungroupNodes(s, [r.id]); s = u.scene;
    expect(s.nodes[r.id]).toBeUndefined(); expect(s.root).toEqual([a.id, b.id, c.id]);
    const after = worldAff(s, s.nodes[a.id], false);
    before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 6));
    const g2 = groupNodes(s, [a.id]); const n2 = groupNodes(g2.scene, [b.id, g2.id!]);      // nested + other parent
    expect(n2.scene.nodes[a.id].parent).toBe(g2.id); expect(n2.scene.nodes[g2.id!].parent).toBe(n2.id);
  });
});

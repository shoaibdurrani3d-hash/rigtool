// Phase 14K item 1: layer groups (make / ungroup / nested / the group carries its layers / save-load / keys).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importSvgLayers, setShapeVal, shapeAt, toggleShapeAnim, vectorLayersFromSvg } from "../src/engine/vectorLayers";
import { ancestors, applyGroupGizmo, descendants, groupVal, hiddenByGroup, lockedByGroup, makeGroup, setGroupVal, setParent, toggleGroupAnim, treeRows, ungroup, withDescendants } from "../src/engine/groups";
import { newProject } from "../src/engine/project";
import type { GroupLayer, LayerMeta, Project, ShapeLayer as SL } from "../src/engine/types";

type ShapeLayer = SL & LayerMeta;
const SVG = readFileSync(new URL("../examples/assets/shot-night-yard.svg", import.meta.url), "utf8");
const setup = () => { const p = newProject(); p.layers.push(...vectorLayersFromSvg(p, importSvgLayers(SVG, "shot-night-yard.svg"), { parallax: false })); return p; };
const shape = (p: Project, name: string) => p.layers.find((l) => l.name === name) as ShapeLayer;
const group = (p: Project, id: string) => p.layers.find((l) => l.id === id) as GroupLayer & LayerMeta;
const at = (p: Project, name: string, t = 0) => { const E = shapeAt(shape(p, name), p, t); return [E.x, E.y, E.rotation, E.scale, (E.opacity ?? 1)].map((v) => Math.round(v * 1000) / 1000); };
const two = (p: Project) => { const [a, b] = p.layers.filter((l): l is ShapeLayer => l.kind === "shape").slice(0, 2); return [a, b]; };

describe("14K groups: make / ungroup", () => {
  it("makes a group (members get parent, group sits before them), ungroup restores the layers", () => {
    const p = setup(), [a, b] = two(p), n = p.layers.length, before = JSON.stringify(p.layers);
    const gid = makeGroup(p, [a.id, b.id], "Yard")!;
    expect(group(p, gid).name).toBe("Yard");
    expect(p.layers.length).toBe(n + 1);
    expect(a.parent).toBe(gid); expect(b.parent).toBe(gid);
    expect(p.layers.indexOf(group(p, gid))).toBeLessThan(p.layers.indexOf(a));
    expect(descendants(p, gid).map((l) => l.id).sort()).toEqual([a.id, b.id].sort());
    expect(ungroup(p, gid).length).toBe(2);
    expect(p.layers.length).toBe(n);
    expect(JSON.stringify(p.layers)).toBe(before);            // identity group: layers exactly as before
  });
  it("nested groups: a group inside a group; chosen layers already in a chosen group are left to it", () => {
    const p = setup(), [a, b, c] = p.layers.filter((l): l is ShapeLayer => l.kind === "shape");
    const inner = makeGroup(p, [a.id, b.id], "inner")!, outer = makeGroup(p, [inner, c.id, a.id], "outer")!;
    expect(group(p, inner).parent).toBe(outer); expect(c.parent).toBe(outer); expect(a.parent).toBe(inner);
    expect(ancestors(p, a).map((g) => g.id)).toEqual([inner, outer]);
    expect(withDescendants(p, [outer]).sort()).toEqual([outer, inner, a.id, b.id, c.id].sort());
    expect(treeRows(p).filter((r) => r.layer.id === a.id)[0].depth).toBe(2);
    group(p, inner).collapsed = true;
    expect(treeRows(p).some((r) => r.layer.id === a.id)).toBe(false);          // folded: members are not listed
    expect(setParent(p, outer, inner)).toBe(false);                             // no loops
    expect(setParent(p, c.id, null)).toBe(true); expect(c.parent).toBeUndefined();
  });
  it("hidden / locked groups act on every member", () => {
    const p = setup(), [a, b] = two(p), g = makeGroup(p, [a.id, b.id])!;
    expect(hiddenByGroup(p, a)).toBe(false);
    group(p, g).visible = false; expect(hiddenByGroup(p, a)).toBe(true);
    group(p, g).locked = true; expect(lockedByGroup(p, b)).toBe(true);
  });
});

describe("14K groups: the group carries its layers", () => {
  it("move, turn and scale about the pivot move every member as one; the members' own values are untouched", () => {
    const p = setup(), [a, b] = two(p), A0 = at(p, a.name), B0 = at(p, b.name), gid = makeGroup(p, [a.id, b.id])!, G = group(p, gid);
    expect(at(p, a.name)).toEqual(A0);                                           // grouping alone changes nothing
    G.x = 100; G.y = -40;
    expect(at(p, a.name)).toEqual([A0[0] + 100, A0[1] - 40, A0[2], A0[3], A0[4]]);
    G.x = 0; G.y = 0; G.scale = 2;
    const [cx, cy] = G.pivot;
    expect(at(p, b.name)).toEqual([Math.round((cx + 2 * (B0[0] - cx)) * 1000) / 1000, Math.round((cy + 2 * (B0[1] - cy)) * 1000) / 1000, B0[2], B0[3] * 2, B0[4]]);
    G.scale = 1; G.rotation = 90;
    const R = at(p, a.name); expect(R[2]).toBe(90);
    expect(R[0]).toBeCloseTo(cx - (A0[1] - cy), 2); expect(R[1]).toBeCloseTo(cy + (A0[0] - cx), 2);   // quarter turn about the pivot
    G.rotation = 0; G.opacity = 0.5; expect(at(p, a.name)[4]).toBeCloseTo(0.5, 5);
    expect(a.x).toBe(A0[0]); expect(b.x).toBe(B0[0]);
  });
  it("nested groups multiply (outer move carries the inner group's layers)", () => {
    const p = setup(), [a, b, c] = p.layers.filter((l): l is ShapeLayer => l.kind === "shape"), A0 = at(p, a.name);
    const inner = makeGroup(p, [a.id, b.id])!, outer = makeGroup(p, [inner, c.id])!;
    group(p, inner).x = 10; group(p, outer).x = 5; group(p, outer).y = 7;
    expect(at(p, a.name)).toEqual([A0[0] + 15, A0[1] + 7, A0[2], A0[3], A0[4]]);
  });
  it("keys on the group apply to all children; children keep their own keys", () => {
    const p = setup(), [a, b] = two(p), gid = makeGroup(p, [a.id, b.id])!, G = group(p, gid), A0 = at(p, a.name), B0 = at(p, b.name);
    toggleShapeAnim(a, "x", 0); setShapeVal(a, "x", 2, a.x + 30);              // the child's own move
    toggleGroupAnim(G, "x", 0); setGroupVal(G, "x", 2, 200);
    expect(G.tracks!.x.length).toBe(2);
    expect(groupVal(G, "x", 1)).toBeCloseTo(100, 3);
    expect(at(p, b.name, 1)[0]).toBeCloseTo(B0[0] + 100, 2);                    // b carried by the group
    expect(at(p, a.name, 2)[0]).toBeCloseTo(A0[0] + 30 + 200, 2);               // a: its own key + the group's
    expect(a.tracks!.x.length).toBe(2);
  });
  it("ungroup bakes the group's move / turn / size so layers stay where they are", () => {
    const p = setup(), [a, b] = two(p), gid = makeGroup(p, [a.id, b.id])!, G = group(p, gid);
    G.x = 30; G.rotation = 20; G.scale = 1.5; G.opacity = 0.8;
    const A1 = at(p, a.name), B1 = at(p, b.name);
    ungroup(p, gid);
    expect(a.parent).toBeUndefined();
    expect(at(p, a.name)).toEqual(A1); expect(at(p, b.name)).toEqual(B1);
  });
  it("the gizmo maths: move / rotate / scale a group, un-turned inside a turned parent", () => {
    const p = setup(), [a, b] = two(p), gid = makeGroup(p, [a.id, b.id])!, G = group(p, gid), v0 = { x: 0, y: 0, rot: 0, scale: 1 };
    applyGroupGizmo(G, v0, { mode: "move", axis: "x", v: 50 }, 0, false); expect(G.x).toBe(50);
    applyGroupGizmo(G, v0, { mode: "move", axis: "y", v: 50 }, 0, false); expect(G.y).toBe(-50);
    applyGroupGizmo(G, v0, { mode: "rotate", axis: "z", v: 30 }, 0, false); expect(G.rotation).toBe(30);
    applyGroupGizmo(G, v0, { mode: "scale", axis: "free", v: 2 }, 0, false); expect(G.scale).toBe(2);
    applyGroupGizmo(G, v0, { mode: "move", axis: "x", v: 10 }, 1, true); expect(G.tracks!.x[0]).toMatchObject({ t: 1, v: 10 });   // Auto-key
    applyGroupGizmo(G, { x: 0, y: 0, rot: 0, scale: 1 }, { mode: "move", axis: "x", v: 10 }, 0, false, { rot: 90, scale: 1 });
    // (x is keyed now: the key at 0 would be added)
    expect(G.tracks!.x.some((k) => k.t === 0 && Math.abs(k.v ?? 0) < 1e-6)).toBe(true);
  });
  it("save / load round trip keeps groups; a project without groups is unchanged", () => {
    const p = setup(), plain = JSON.stringify(p), [a, b] = two(p), gid = makeGroup(p, [a.id, b.id], "G")!;
    toggleGroupAnim(group(p, gid), "rot", 0); setGroupVal(group(p, gid), "rot", 1, 45); group(p, gid).collapsed = true; group(p, gid).locked = true;
    const q = JSON.parse(JSON.stringify(p)) as Project;
    expect(q).toEqual(p);
    expect(at(q, a.name, 1)).toEqual(at(p, a.name, 1));
    const old = JSON.parse(plain) as Project;
    expect(old.layers.every((l) => !l.parent && l.kind !== "group")).toBe(true);
    expect(shapeAt(old.layers[0] as ShapeLayer, old, 0)).toBeTruthy();
  });
});

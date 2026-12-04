// C7: Build canvas (drawn slot states that morph, a drawn mouth lip-syncs) and face on anything (a tree: follows its keys and its sway).
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import type { Scene, SceneNode, ShapeNode } from "../../src/core/types";
import { addDrawnState, addFace, addFaceTo, facePieces, faceIn, faceOf, lipSync, removeDrawnState, DEFAULT_FACE } from "../../src/core/face";
import { applyPose, setKey } from "../../src/core/anim";
import { worldAff } from "../../src/core/geom";

const shape = (id: string, x: number, y: number, d: string, extra: Partial<ShapeNode> = {}): ShapeNode => ({ id, kind: "shape", name: id, parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x, y, rot: 0, sx: 1, sy: 1 }, geom: { type: "path", d }, fill: { type: "solid", color: "#333" }, stroke: { color: "#000", width: 2 }, ...extra });
const put = (s: Scene, ...ns: ShapeNode[]): Scene => ({ ...s, nodes: { ...s.nodes, ...Object.fromEntries(ns.map((n) => [n.id, n])) }, root: [...s.root, ...ns.map((n) => n.id)] });
const mouthAt = (s: Scene, fid: string) => { const k = (s.nodes[fid] as { children: string[] }).children.filter((c) => c.includes("Drawn_mouth")); return k.map((c) => ((s.nodes[c] as ShapeNode).geom as { d: string }).d).join("|"); };

describe("Build canvas", () => {
  it("a drawn mouth with 3 states (closed, half, open) replaces the made mouth and lip-syncs", () => {
    let { scene: s, id: fid } = addFace({ ...emptyScene(), anim: { fps: 24, frames: 48, tracks: {} } }, null, "round", { x: 500, y: 400 });
    const R = faceOf(s.nodes[fid])!.size, y = 400 + 0.45 * R;
    // three drawings at the mouth: a line, a small oval, a big oval (different point counts: auto morph)
    s = put(s, shape("m1", 500, y, `M -15 0 L 15 0`)); s = addDrawnState(s, fid, "mouth", ["m1"]);
    s = put(s, shape("m2", 500, y, `M -12 0 C -12 -6 12 -6 12 0 C 12 6 -12 6 -12 0 Z`)); s = addDrawnState(s, fid, "mouth", ["m2"]);
    s = put(s, shape("m3", 500, y, `M -14 0 C -14 -14 14 -14 14 0 C 14 14 -14 14 -14 0 Z`)); s = addDrawnState(s, fid, "mouth", ["m3"]);
    expect(faceOf(s.nodes[fid])!.drawn!.mouth!.length).toBe(3);
    expect(s.nodes.m1).toBeUndefined();      // the drawings went into the face
    const kids = (s.nodes[fid] as { children: string[] }).children; expect(kids.some((c) => c.endsWith("~Mouth"))).toBe(false); expect(kids.some((c) => c.includes("Drawn_mouth"))).toBe(true);
    const K = (q: Scene, i: string, p: string, f: number, v: number) => setKey(q, i, p, f, v);
    s = lipSync(s, fid, [0, 0, 0.5, 0.5, 1, 1, 0.25, 0.25, 0], 0, K);
    const d0 = mouthAt(applyPose(s, 0), fid), d2 = mouthAt(applyPose(s, 2), fid), d4 = mouthAt(applyPose(s, 4), fid), d3 = mouthAt(applyPose(s, 3), fid);
    expect(new Set([d0, d2, d4]).size).toBe(3); expect(d3).not.toBe(d2); expect(d3).not.toBe(d4);      // closed, half, open + a morph between
    s = removeDrawnState(s, fid, "mouth", "all"); expect((s.nodes[fid] as { children: string[] }).children.some((c) => c.endsWith("~Mouth"))).toBe(true);
  });
  it("a drawn eye slides round the head and hides on the far side", () => {
    const P = { ...DEFAULT_FACE, drawn: { eyeL: [[{ d: "M 0.3 -0.1 L 0.45 -0.1 L 0.45 0 Z", fill: "#000", stroke: null, w: 0 }]] } };
    const at = (a: number) => facePieces(P, a).filter((q) => q.name === "Drawn left eye");
    expect(at(0).length).toBe(1); expect(facePieces(P, 0).some((q) => q.name === "Eye white L")).toBe(false);
    expect(at(-120).length).toBe(0);
  });
});
describe("face on anything", () => {
  it("a face on a tree: in one group with it, its keys move the group, the face bends with the tree's sway", () => {
    let s = put({ ...emptyScene(), anim: { fps: 24, frames: 48, tracks: {} } }, shape("tree", 600, 700, "M -20 0 L 20 0 L 10 -300 L -10 -300 Z", { motion: [{ type: "sway", strength: 0.8, stiffness: 0.4, flutter: 0.3 }] }));
    s = setKey(setKey(s, "tree", "t.x", 0, 600), "tree", "t.x", 20, 800);
    const r = addFaceTo(s, "tree", "western")!; s = r.scene;
    const F = s.nodes[r.id] as SceneNode & { children: string[] }, W = s.nodes[F.parent!];
    expect(W.kind).toBe("group"); expect((W as { children: string[] }).children).toEqual(["tree", r.id]); expect(s.root).toContain(W.id);
    expect(s.anim!.tracks[W.id]["t.x"].length).toBe(2);
    const fx = (sc: Scene) => worldAff(sc, sc.nodes[r.id], false)[4]; expect(fx(applyPose(s, 20)) - fx(applyPose(s, 0))).toBeCloseTo(200, 3);
    const sh = s.nodes[F.children[0]] as ShapeNode, sw = sh.motion![0] as { type: string; root: number; h: number; seedId: string };
    expect(sw.type).toBe("sway"); expect(sw.seedId).toBe("tree"); expect(sw.h).toBeCloseTo(300, 0);
    expect(sw.root).toBeCloseTo(700 - (700 + F.t.y) + 0 + 0, 0);      // the tree's base, in the face's coordinates (0 - face y)
    expect(faceIn(s, W.id)).toBe(r.id); expect(faceIn(s, F.children[0])).toBe(r.id);
  });
});

// Face rig v2: SVG sets (lip-sync mouths kept pixel-exact from the owner's sheet, traced chibi parts), part transforms, line mode,
// gender + detail, viseme lip-sync, head shapes, hand edits that stay.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import type { Scene, ShapeNode } from "../../src/core/types";
import { DEFAULT_FACE, addFace, addHeadShapes, facePieces, faceOf, keyVisemes, registerFaceSets, setFace, visemesFromAudio, type FaceSet } from "../../src/core/face";
import { setKey } from "../../src/core/anim";
import DATA from "../../src/data/faceSets.json";
registerFaceSets((DATA as unknown as { sets: FaceSet[] }).sets);
const names = (p: object) => facePieces({ ...DEFAULT_FACE, ...p }, 0).map((q) => q.name);
describe("face rig v2", () => {
  it("sets: 12 lip-sync mouths + 40 chibi hair / eyes / brows / mouths; a set drawing replaces the made part", () => {
    const sets = (DATA as unknown as { sets: FaceSet[] }).sets; expect(sets.find((q) => q.id === "lipsync")!.items.length).toBe(12);
    for (const k of ["hair", "eyes", "brows", "mouth"]) expect(sets.find((q) => q.id === "chibi-" + k)!.items.length).toBe(40);
    const n = names({ hairSet: "chibi-hair", hairV: 3 }); expect(n.some((q) => q.startsWith("Set hair"))).toBe(true); expect(n).not.toContain("Hair");
    const m = names({ mouthSet: "lipsync", mouthV: 9 }); expect(m.some((q) => q.startsWith("Set mouth"))).toBe(true); expect(m).not.toContain("Mouth");
  });
  it("the lip-sync mouths keep the sheet's original paths (scaled only)", () => {
    const set = (DATA as unknown as { sets: FaceSet[] }).sets.find((q) => q.id === "lipsync")!, src = set.items[0].paths;
    const ps = facePieces({ ...DEFAULT_FACE, mouthSet: "lipsync", mouthV: 0 }, 0).filter((q) => q.name.startsWith("Set mouth"));
    expect(ps.length).toBe(src.length); expect(ps.map((q) => q.fill)).toEqual(src.map((q) => q.fill));
  });
  it("part position / size / opacity and line mode", () => {
    const a = facePieces(DEFAULT_FACE, 0).find((q) => q.name === "Eye white L")!, b = facePieces({ ...DEFAULT_FACE, eyesSc: 1.5, eyesOp: 0.5, eyesLine: 1 }, 0).find((q) => q.name === "Eye white L")!;
    expect(b.d).not.toBe(a.d); expect(b.op).toBeCloseTo(0.5); expect(b.fill).toBeNull(); expect(b.stroke).toBeTruthy();
  });
  it("gender and detail: flat has no shine, full detail has lower lashes, female adds lashes", () => {
    expect(names({ detail: 0 }).some((q) => q.startsWith("Shine"))).toBe(false);
    expect(names({ detail: 1 }).some((q) => q.startsWith("Lower lash"))).toBe(true);
    expect(names({ detail: 1, gender: "female" }).some((q) => q.startsWith("Lash "))).toBe(true);
  });
  it("visemes from sound: silence = closed (B M P), hiss = S group, loud vowel = open shape; keyed as hold keys", () => {
    const sr = 16000, fps = 24, x = new Float32Array(sr); let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 5333; i < 10666; i++) x[i] = rnd() * 0.5;      // hiss
    for (let i = 10666; i < sr; i++) x[i] = Math.sin((i / sr) * 2 * Math.PI * 220) * 0.9;      // a loud low vowel
    const v = visemesFromAudio(x, sr, fps); expect(v[2]).toBe("BMP"); expect(["CDGKNRSTXYZ", "CHJSH", "FV"]).toContain(v[12]); expect(["O", "U", "AEI", "L"]).toContain(v[20]);
    const { scene, id } = addFace({ ...emptyScene(), anim: { fps, frames: 24, tracks: {} } }, null, "round"), K = (q: Scene, i: string, p: string, f: number, val: number) => setKey(q, i, p, f, val);
    const s = keyVisemes(scene, id, v, 0, K); expect(faceOf(s.nodes[id])!.mouthSet).toBe("lipsync"); const tr = s.anim!.tracks[id]["face.mouthV"]; expect(tr.every((k) => k.o === "hold")).toBe(true);
  });
  it("head shapes: a cut masks the head, an add joins its outline; a hand edit stays", () => {
    let { scene: s, id } = addFace(emptyScene(), null, "round", { x: 500, y: 400 }); const R = faceOf(s.nodes[id])!.size;
    const c: ShapeNode = { id: "c1", kind: "shape", name: "c", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 500, y: 400 - R, rot: 0, sx: 1, sy: 1 }, geom: { type: "ellipse", rx: 8, ry: 8 }, fill: { type: "solid", color: "#000" }, stroke: null };
    s = addHeadShapes({ ...s, nodes: { ...s.nodes, c1: c }, root: [...s.root, "c1"] }, id, ["c1"], "cut");
    expect(s.nodes.c1).toBeUndefined(); expect((s.nodes[id + "~Head"].extra as { mask?: { invert: boolean } }).mask?.invert).toBe(true);
    expect(names({ headShapes: [{ mode: "add", d: "M 0 -1 L 0.3 -1.4 L 0.5 -0.9 Z" }] })).toContain("Head add 0");
    // move the nose by hand: the edit is kept, also after a slider change
    const nose = s.nodes[id + "~Nose"] as ShapeNode; s = { ...s, nodes: { ...s.nodes, [nose.id]: { ...nose, t: { ...nose.t, x: 5 } } } };
    s = setFace(s, id, { smile: 0.9 }); expect(faceOf(s.nodes[id])!.edits?.Nose?.d).toBeTruthy();
  });
});

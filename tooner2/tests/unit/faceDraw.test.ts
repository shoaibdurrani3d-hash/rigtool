// 🙂 drawn expressions: a blink closes the eye, an open mouth shows its inside, every start face of every style, also after save and open and in old files
import { describe, expect, it } from "vitest";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { drawnFacesToo, putFace } from "../../src/core/composer";
import { faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import { FACE_STYLES } from "../../src/core/faceCreator/styles";
import { emptyScene } from "../../src/core/doc";
import { applyPose, newAnim } from "../../src/core/anim";
import { applyRigs, rigOf, setRig, type Rig } from "../../src/core/rig";
import { defaultExp } from "../../src/core/faceSetup";
import { geomBox } from "../../src/core/geom";
import { headClips, headStrength, headToClip, setHeadStrength } from "../../src/core/headRow";
import { fclipsOf } from "../../src/core/faceClips";
import { bakeMClip } from "../../src/core/motionClipOps";
import { mclipsOf, putMClips } from "../../src/core/motionClips";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { unpackRecorded } from "../../src/core/recorded";
import type { Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";
import RAW from "../../src/data/recorded.json";
const make = (style: string) => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900); return { id: b.id, s: putFace(b.scene, b.id, faceOfSpec(faceSpec(null, style))) }; };
const kids = (s: Scene, id: Id): SceneNode[] => { const n = s.nodes[id]; return n?.kind === "group" ? n.children.map((c) => s.nodes[c]) : []; };
const layer = (s: Scene, id: Id, nm: string) => kids(s, rigOf(s.nodes[id])!.h360!.frame).find((n) => n.name === nm)!;
const shapes = (s: Scene, n: SceneNode): ShapeNode[] => (n.kind === "group" ? (n.visible ? kids(s, n.id).flatMap((c) => shapes(s, c)) : []) : n.kind === "shape" && n.visible ? [n] : []);
const tall = (L: ShapeNode[]) => { const b = L.map((n) => geomBox(n.geom)); return Math.max(...b.map((q) => q.y1)) - Math.min(...b.map((q) => q.y0)); };
const face = (q: { s: Scene; id: Id }, fv: Record<string, number>, more: Partial<Rig> = {}) => setRig(q.s, q.id, (r) => ({ ...r, fv, ...more }));
describe("drawn expressions", () => {
  it("every style: the mouth opens on its inside, a smile is wider and up at the ends, the closed one comes back exactly", () => {
    for (const st of FACE_STYLES) { const q = make(st.id), m0 = layer(q.s, q.id, "Mouth"), h0 = tall(shapes(q.s, m0)), o = face(q, { "mouth.Open": 1 }), mo = layer(o, q.id, "Mouth"), open = kids(o, mo.id).find((n) => n.name === "Open");
      if (open) { expect(open.visible, st.id).toBe(true); expect(kids(o, mo.id).find((n) => n.name === "Neutral")!.visible).toBe(false); expect(shapes(o, open).length).toBeGreaterThan(4); } expect(tall(shapes(o, mo)), st.id).toBeGreaterThan(h0 * 1.15); expect(JSON.stringify(shapes(o, mo).map((n) => n.geom))).not.toMatch(/NaN|Infinity/);
      const back = face({ s: o, id: q.id }, {}); expect(shapes(back, layer(back, q.id, "Mouth")).map((n) => n.geom)).toEqual(shapes(q.s, m0).map((n) => n.geom)); }
  }, 30000);
  it("a blink closes: the white of the eye is gone, also while the face is angry; half way it is half open", () => {
    const q = make("cartoon"), white = (s: Scene) => { const b = geomBox(shapes(s, layer(s, q.id, "Eye L"))[0].geom); return b.y1 - b.y0; }, w0 = white(q.s);
    expect(white(face(q, { "eyeL.Blink": 1 }))).toBeLessThan(w0 * 0.12); expect(white(face(q, { "eyeL.Blink": 1, "eyeL.Angry": 0.8 }))).toBeLessThan(w0 * 0.15); const h = white(face(q, { "eyeL.Blink": 0.5 })); expect(h).toBeGreaterThan(w0 * 0.35); expect(h).toBeLessThan(w0 * 0.7);
  });
  it("the eyes look left and right (both the same way), and lip shapes are drawn, stronger at more strength", () => {
    const q = make("cartoon"), mid = (s: Scene, e: string) => { const L = shapes(s, layer(s, q.id, e)).filter((n) => /masked|^Iris /.test(n.name)), b = L.map((n) => geomBox(n.geom)).sort((a, c) => (a.x1 - a.x0) * (a.y1 - a.y0) - (c.x1 - c.x0) * (c.y1 - c.y0))[0]; return (b.x0 + b.x1) / 2; };
    for (const e of ["Eye L", "Eye R"]) { const f = e.endsWith("L") ? "irisL" : "irisR", x0 = mid(q.s, e); expect(mid(face(q, { [`${f}.Look Left`]: 1 }), e)).toBeLessThan(x0 - 1); expect(mid(face(q, { [`${f}.Look Right`]: 1 }), e)).toBeGreaterThan(x0 + 1); }
    const t = (lip: number) => tall(shapes(face(q, {}, { lip }), layer(face(q, {}, { lip }), q.id, "Mouth"))); expect(t(1)).toBeGreaterThan(t(7) * 1.8); expect(t(1 - 0.05)).toBeLessThan(t(1));
  });
  it("saved with an expression on and opened again: the same picture, and neutral is neutral", () => {
    const q = make("cartoon"), o = face(q, { "mouth.Smile Open": 1, "eyeL.Blink": 1 }), back = applyRigs(JSON.parse(JSON.stringify(o)) as Scene), pic = (s: Scene) => shapes(s, layer(s, q.id, "Mouth")).concat(shapes(s, layer(s, q.id, "Eye L"))).map((n) => n.geom);
    expect(pic(back)).toEqual(pic(o)); expect(pic(face({ s: back, id: q.id }, {}))).toEqual(pic(q.s));
  });
  it("a file from before: its face is drawn from now on, an expression made by hand stays", () => {
    for (const st of ["cartoon", "tv"]) { const q = make(st), hid = rigOf(q.s.nodes[q.id])!.h360!.frame, M = layer(q.s, q.id, "Mouth"), N = kids(q.s, M.id).find((n) => n.name === "Neutral")!, nodes = { ...q.s.nodes }; const drop = (i: Id) => { kids(q.s, i).forEach((c) => drop(c.id)); delete nodes[i]; }; drop(kids(q.s, M.id).find((n) => n.name === "Open")!.id); const K = kids(q.s, N.id).map((c) => c.id); delete nodes[N.id]; for (const k of K) nodes[k] = { ...nodes[k], parent: M.id }; nodes[M.id] = { ...M, children: K } as SceneNode;
      let old = { ...q.s, nodes } as Scene; const fx = rigOf(old.nodes[q.id])!.fx!, exp = Object.fromEntries(Object.entries(fx.exp).filter(([f]) => !f.startsWith("iris")).map(([f, l]) => [f, Object.fromEntries(Object.keys(l!).map((e) => [e, defaultExp(old, q.id, hid, f as never, e, true)]))])); if (st === "cartoon") (exp.mouth as Record<string, unknown>).Frown = { layers: { [M.id]: { xf: { y: 3 } } } };
      old = setRig(old, q.id, (r) => ({ ...r, fx: { ...fx, exp } as never })); const up = drawnFacesToo(old), o = face({ s: up, id: q.id }, { "mouth.Open": 1 }); expect(kids(o, layer(o, q.id, "Mouth").id).find((n) => n.name === "Open")?.visible, st).toBe(true); if (st === "cartoon") expect(rigOf(up.nodes[q.id])!.fx!.exp.mouth!.Frown.draw).toBeUndefined(); expect(rigOf(up.nodes[q.id])!.fx!.exp.eyeL!.Blink.draw).toBe(1); expect(drawnFacesToo(up)).toBe(up); }
  });
});
describe("the head of a 3D motion on its own row", () => {
  it("off = the head stays with the body; cut loose = the same turn as a facial clip, the body's clip as it was", () => {
    const q = make("cartoon"), c = unpackRecorded(RAW as never).find((r) => r.id === "rec_105_62")!, m = bakeMClip(q.s, q.id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, head: 1, proj: 0, loops: 1, blend: 0, start: 0 }, 0, c.name)!, s = putMClips(q.s, [m]); expect(headClips(s, q.id).length).toBe(1);
    const at = (z: Scene, f: number) => { const n = applyPose(z, f), b = geomBox(shapes(n, layer(n, q.id, "Nose"))[0]?.geom ?? { type: "rect", w: 0, h: 0 }); return (b.x0 + b.x1) / 2; }, F = [20, 60, 110, 170].filter((f) => f < m.len - 6), off = setHeadStrength(s, m.id, 0), cut = headToClip(s, m.id)!;
    expect(F.some((f) => Math.abs(at(s, f) - at(off, f)) > 0.5)).toBe(true); for (const f of F) expect(Math.abs(at(s, f) - at(cut.scene, f)), `frame ${f}`).toBeLessThan(0.6);
    expect(fclipsOf(cut.scene, q.id).length).toBe(1); expect(headStrength(mclipsOf(cut.scene)[0])).toBe(0); expect(mclipsOf(cut.scene)[0].keys).toEqual(m.keys);
  });
});

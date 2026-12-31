// 😀 Expression editor (owner 2026-12-31): the Face Creator's settings as an expression: saved, clicked at any frame, on other characters too;
// and a 3D motion that leaves the face alone
import { describe, expect, it } from "vitest";
import { applyPose, newAnim } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { putFace } from "../../src/core/composer";
import { emptyScene } from "../../src/core/doc";
import type { FaceParams } from "../../src/core/faceCreator";
import { exprHost } from "../../src/core/faceCreator/exprHost";
import { faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import { applyOwn, exprOf, faceP, featsOf, mixNow, ownList, removeExp, startP } from "../../src/core/faceExpr";
import { applyTemplate, TEMPLATE_STYLES } from "../../src/core/faceKeys";
import { M3_DEFAULT } from "../../src/core/motion3d";
import { bakeMClip, settleClips } from "../../src/core/motionClipOps";
import { putMClips } from "../../src/core/motionClips";
import { unpackRecorded } from "../../src/core/recorded";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import type { Id, Scene } from "../../src/core/types";
import RAW from "../../src/data/recorded.json";

const make = (style = "cartoon", s0: Scene = { ...emptyScene(), anim: newAnim() }) => { const b = addBody(s0, newSpec("comic"), 500, 900); return { s: putFace(b.scene, b.id, faceOfSpec(faceSpec(null, style))), id: b.id }; };
const layer = (s: Scene, id: Id, n: string) => { const h = rigOf(s.nodes[id])!.fx!.frame, k = (s.nodes[h] as { children: Id[] }).children.find((c) => s.nodes[c].name === n)!, walk = (q: Id): unknown[] => { const m = s.nodes[q]; return !m.visible ? [] : m.kind === "group" ? m.children.flatMap(walk) : m.kind === "shape" ? [[m.geom, m.fill]] : []; }; return JSON.stringify(walk(k)); };
const own = (s: Scene, id: Id, P: Record<string, unknown>, n = "Grin") => { const P0 = faceOfSpec(faceSpec(faceP(s, id))); return exprOf(n, P0, { ...P0, ...P } as FaceParams); };
describe("expressions made by hand", () => {
  for (const style of ["cartoon", "tv", "manga"]) it(`${style}: sliders -> an expression of the features they change; clicked at 30 it is there, at 0 the face is as it was, between them on the way`, () => {
    const { s, id } = make(style), o = own(s, id, { corners: 1.2, mouthOpen: 0.8, browY: 0.9 }); expect(featsOf(faceP(s, id)!, o).sort()).toEqual(["browL", "browR", "mouth"]);
    const a = applyOwn(s, id, 30, o); expect(ownList(a, id).map((q) => q.n)).toEqual(["Grin"]); const at = (f: number, n: string) => layer(applyPose(a, f), id, n), rest = layer(applyRigs(s), id, "Mouth");
    expect(at(0, "Mouth")).toBe(rest); expect(at(30, "Mouth")).not.toBe(rest); expect(at(15, "Mouth")).not.toBe(at(30, "Mouth")); expect(at(30, "Eye L")).toBe(layer(applyRigs(s), id, "Eye L"));
  });
  it("a second one at a later frame leaves the first alone; changing one changes every frame that uses it; deleted = gone with its keys", () => {
    const { s, id } = make(); let a = applyOwn(s, id, 12, own(s, id, { corners: 1.2 })); const m12 = layer(applyPose(a, 12), id, "Mouth"); a = applyOwn(a, id, 30, own(a, id, { mouthOpen: 1, xShut: 1 }, "Shout")); expect(layer(applyPose(a, 12), id, "Mouth")).toBe(m12); expect(layer(applyPose(a, 12), id, "Eye L")).toBe(layer(applyRigs(s), id, "Eye L"));
    const b = applyOwn(a, id, 50, own(a, id, { corners: -1.2 })); expect(layer(applyPose(b, 12), id, "Mouth")).not.toBe(m12); expect(ownList(b, id).length).toBe(2);
    const c = removeExp(b, id, "Shout"); expect(ownList(c, id).map((q) => q.n)).toEqual(["Grin"]); expect(Object.keys(c.anim!.tracks[id]).some((k) => /Shout/.test(k))).toBe(false);
    // a ready one after it: the face is that one alone
    const h = applyTemplate(b, id, 70, TEMPLATE_STYLES.Comic[0], 1), r = rigOf(applyPose(h, 70).nodes[id])!; expect(r.fv!["mouth.Grin"] ?? 0).toBe(0); expect(r.fv!["mouth.Smile Open"]).toBe(1);
  });
  it("a wink is one eye; both eyes look the same way", () => {
    const { s, id } = make(), w = own(s, id, { xShut: 1, xEyes: "left" }); expect(featsOf(faceP(s, id)!, w)).toEqual(["browL", "eyeL"]); const l = own(s, id, { xLook: 1 }, "Look"), a = applyPose(applyOwn(s, id, 0, l), 0), x = (n: string) => { const t = JSON.parse(layer(a, id, n)) as [{ d: string }][], z = JSON.parse(layer(applyRigs(s), id, n)) as [{ d: string }][], mid = (d: string) => { const v = (d.match(/-?[\d.]+/g) ?? []).map(Number).filter((_, i) => i % 2 === 0); return (Math.min(...v) + Math.max(...v)) / 2; }; return Math.max(...t.map((q, i) => mid(q[0].d) - mid(z[i][0].d))) + Math.min(...t.map((q, i) => mid(q[0].d) - mid(z[i][0].d))); }; expect(x("Eye L")).toBeGreaterThan(0.2); expect(x("Eye R")).toBeGreaterThan(0.2);
  });
  it("fits another face (the same change), stays when the head is made again, and a face of the sliders can be kept", () => {
    const A = make("cartoon"), B = make("manga"), o = own(A.s, A.id, { corners: 1.2, browTilt: 0.6 }), b = applyOwn(B.s, B.id, 0, o); expect(layer(applyPose(b, 0), B.id, "Mouth")).not.toBe(layer(applyRigs(B.s), B.id, "Mouth"));
    const again = putFace(b, B.id, { ...faceP(B.s, B.id)!, mouthW: 1.3 } as FaceParams); expect(ownList(again, B.id).map((q) => q.n)).toEqual(["Grin"]); expect(rigOf(again.nodes[B.id])!.fx!.exp.mouth!.Grin.own).toBeTruthy();
    const t = applyTemplate(A.s, A.id, 0, TEMPLATE_STYLES.Comic[2], 0.6), m = mixNow(t, A.id, "Cross"); expect(m.mix!["browL.Angry"]).toBeCloseTo(0.6, 2); const k = applyOwn(applyTemplate(t, A.id, 20, TEMPLATE_STYLES.Basic[0], 1), A.id, 40, m); expect(rigOf(applyPose(k, 40).nodes[A.id])!.fv!["browL.Angry"]).toBeCloseTo(0.6, 2); expect(rigOf(applyPose(k, 20).nodes[A.id])!.fv!["browL.Angry"]).toBe(0);
  });
  it("the editor's page: starts with pictures, only feature sliders, the face of a wink on the canvas", () => {
    const { s, id } = make(), P0 = faceOfSpec(faceSpec(faceP(s, id))), H = exprHost(s, id, P0, []); expect(H.startsX().length).toBe(16); expect(H.startsX().every((q) => q.pic.length > 800)).toBe(true); expect(H.tabs.map((t) => t[0])).toEqual(["xstart", "feyes", "xbrows", "xnose", "xmouth", "shape"]);
    const sp = faceSpec(startP(s, id, TEMPLATE_STYLES.Comic[0])!); for (const t of ["eyes", "brows", "nose", "mouth"]) expect(H.ctls(sp, t).length, t).toBeGreaterThan(3); expect(H.ctls(sp, "mouth").every((c) => c.grp === "Mouth")).toBe(true);
    const w = H.front({ ...faceSpec(P0), P: { ...P0, xShut: 1, xEyes: "left" } as unknown as FaceParams }), z = H.front(faceSpec(P0)), eye = (q: typeof w, n: string) => JSON.stringify(q.parts.filter((p) => p.id.startsWith(n.replace(" ", "_"))).map((p) => p.a)); expect(eye(w, "Eye L")).not.toBe(eye(z, "Eye L")); expect(eye(w, "Eye R")).toBe(eye(z, "Eye R"));
  });
});
describe("a 3D motion leaves the face alone", () => {
  it("the head does not look round or nod by itself; with 'Head looks round' it does", () => {
    const { s, id } = make(), c = unpackRecorded(RAW as never).find((q) => q.id === "rec_105_62")!, on = (o: object) => { const m = bakeMClip(s, id, { kind: "bvh", clip: c }, { kind: "bvh", id: c.id, name: c.name }, { ...M3_DEFAULT, proj: 0, loops: 1, ...o }, 0, "t")!; return settleClips(putMClips(s, [m]), id); }, turns = (q: Scene) => { let m = 0; for (let f = 0; f < c.n; f += 6) m = Math.max(m, ...Object.values(rigOf(applyPose(q, f).nodes[id])!.vo ?? {}).map((v) => Math.abs(Number(v) || 0))); return m; };
    expect(turns(on({}))).toBeLessThan(0.01); expect(turns(on({ head: 1 }))).toBeGreaterThan(15);
    const b = applyRigs(setRig(s, id, (r) => ({ ...r, fw: { chest: 30 } }))), a = applyRigs(s); expect(layer(b, id, "Mouth")).toBe(layer(a, id, "Mouth"));
  });
});

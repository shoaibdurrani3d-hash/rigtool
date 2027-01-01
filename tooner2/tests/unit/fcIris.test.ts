// 🙂 Face Creator faces: the iris (iris, pupil, shine) is a layer of its own inside its eye - "Iris L / R" in both 360 Turn windows
import { describe, expect, it } from "vitest";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { irisLayersToo, putFace } from "../../src/core/composer";
import { faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import { FACE_STYLES } from "../../src/core/faceCreator/styles";
import { irisId } from "../../src/core/faceCreator/toScene";
import { layersAt, quickTurn, setPointXf, splitFace, toCharHead, turnOf, turnSVG } from "../../src/core/faceCreator/turn";
import { emptyScene } from "../../src/core/doc";
import { newAnim } from "../../src/core/anim";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { fixOnRig, headAt, readyTurn, setFix } from "../../src/core/turnRig";
import { affApply, geomBox, worldAff } from "../../src/core/geom";
import type { Id, Scene, SceneNode, ShapeNode } from "../../src/core/types";
const make = (style: string) => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900), s = readyTurn(putFace(b.scene, b.id, faceOfSpec(faceSpec(null, style))), b.id); return { id: b.id, s, hid: rigOf(s.nodes[b.id])!.h360!.frame }; };
const shapesIn = (s: Scene, id: Id): ShapeNode[] => { const n = s.nodes[id]; return !n ? [] : n.kind === "group" ? n.children.flatMap((c) => shapesIn(s, c)) : n.kind === "shape" && !(n.extra as { isMask?: boolean } | undefined)?.isMask ? [n] : []; };
/** the middle of some shapes on the canvas */
const mid = (s: Scene, L: ShapeNode[]): [number, number] => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const n of L) { const b = geomBox(n.geom), M = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = affApply(M, x, y); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } } return [(x0 + x1) / 2, (y0 + y1) / 2]; };
const kid = (s: Scene, hid: Id, nm: string) => (s.nodes[hid] as SceneNode & { children: Id[] }).children.map((c) => s.nodes[c]).find((n) => n.name === nm)!;

describe("the iris of a Face Creator face", () => {
  it("every style: each eye holds its iris as a group of its own, and no other shape changed its id", () => {
    for (const st of FACE_STYLES) { const q = make(st.id), dots = faceOfSpec(faceSpec(null, st.id)).eyeType === "black dot";
      for (const sd of ["L", "R"]) { const g = q.s.nodes[irisId(q.hid, sd)], eye = kid(q.s, q.hid, "Eye " + sd); if (dots) { expect(g, st.id).toBeUndefined(); continue; }
        expect(g?.kind, st.id).toBe("group"); expect(g.name).toBe("Iris " + sd); const mine = shapesIn(q.s, g.id); expect(mine.length, st.id).toBeGreaterThan(0);
        expect(shapesIn(q.s, eye.id).length).toBeGreaterThan(mine.length);      // the white and the lids are not in it
        const all = shapesIn(q.s, eye.id).map((n) => +/_(\d+)$/.exec(n.id)![1]); expect(all).toEqual([...all].sort((a, b) => a - b)); for (let i = 1; i < all.length; i++) expect(all[i] - all[i - 1]).toBeLessThanOrEqual(3); } }      // ids run on as before (the group took none)
  });
  it("360 Turn on the character: Eye and Iris are two names, L is the eye on the left of the picture, the iris lies right in front of its eye", () => {
    const q = make("cartoon"), h = rigOf(q.s.nodes[q.id])!.h360!, sets = h.sets!; for (const n of ["Eye L", "Eye R", "Iris L", "Iris R"]) expect(Object.keys(sets)).toContain(n);
    expect(sets["Iris L"]).toEqual([irisId(q.hid, "L")]); expect(sets["Eye L"]).toEqual([kid(q.s, q.hid, "Eye L").id]);
    const at = headAt(q.s, q.id, 0, 0); expect(at.box["Eye L"][0]).toBeLessThan(at.box["Eye R"][0]); expect(at.box["Iris L"][0]).toBeGreaterThanOrEqual(at.box["Eye L"][0] - 0.5); expect(at.box["Iris L"][2]).toBeLessThanOrEqual(at.box["Eye L"][2] + 0.5);
    expect(at.order.indexOf("Iris L")).toBe(at.order.indexOf("Eye L") + 1); expect(at.order.indexOf("Iris R")).toBe(at.order.indexOf("Eye R") + 1);
  });
  it("a change at a point: the iris moves alone inside its eye; the eye takes its iris along once, not twice", () => {
    const q = make("cartoon"), iris = irisId(q.hid, "L"), eye = kid(q.s, q.hid, "Eye L").id, white = (s: Scene) => shapesIn(s, eye).filter((n) => n.parent === eye).slice(0, 1);
    const at = (xf: Record<string, { x?: number; y?: number; h?: number }>) => applyRigs(setRig(setFix(q.s, q.id, { ...fixOnRig(q.s, q.id), pts: { "1:0": { xf } } }), q.id, (r) => ({ ...r, hx: 0.4, hy: 0 })));
    const none = at({}), a = at({ "Iris L": { x: 0.06 } }), b = at({ "Eye L": { y: -0.1 } }), c = at({ "Eye L": { y: -0.1 }, "Iris L": { x: 0.06 } }), I = (s: Scene) => mid(s, shapesIn(s, iris)), W = (s: Scene) => mid(s, white(s)), I0 = I(none), W0 = W(none);
    expect(I(a)[0] - I0[0]).toBeGreaterThan(0.5); expect(Math.abs(W(a)[0] - W0[0])).toBeLessThan(0.01); expect(Math.abs(mid(a, shapesIn(a, irisId(q.hid, "R")))[0] - mid(none, shapesIn(none, irisId(q.hid, "R")))[0])).toBeLessThan(0.01);
    const dy = W(b)[1] - W0[1]; expect(dy).toBeLessThan(-0.5); expect(I(b)[1] - I0[1]).toBeCloseTo(dy, 1);      // with its eye, by the same way
    expect(I(c)[1] - I0[1]).toBeCloseTo(dy, 1); expect(I(c)[0] - I0[0]).toBeCloseTo(I(a)[0] - I0[0], 1);
    const T = (s: Scene, n: string) => headAt(s, q.id, 0.4, 0).T[n]; expect(T(c, "Iris L")![5]).toBeCloseTo(T(b, "Eye L")![5], 6);
    const hid = at({ "Iris L": { h: 1 } }); expect(hid.nodes[iris].opacity).toBe(0); expect(hid.nodes[eye].opacity).toBeGreaterThan(0.9);
    const back = applyRigs(setRig(a, q.id, (r) => ({ ...r, hx: 0, hy: 0 }))); expect(I(back)[0]).toBeCloseTo(mid(applyRigs(q.s), shapesIn(q.s, iris))[0], 2);      // at the front it is where it was drawn
  });
  it("the Face Creator's own 360 Turn: Iris L / R are layers inside their eyes", () => {
    const P0 = faceOfSpec(faceSpec(null, "manga")), P = { ...P0, turn: quickTurn(P0, turnOf(P0)) }, S = splitFace(P); expect(S.order.indexOf("Iris L")).toBe(S.order.indexOf("Eye L") + 1); expect(S.inner["Iris R"].of).toBe("Eye R");
    const e = S.box["Eye L"], i = S.box["Iris L"]; expect(i[0]).toBeGreaterThan(e[0] - 6); expect(i[2]).toBeLessThan(e[2] + 6); expect((i[0] + i[2]) / 2).toBeLessThan(0);      // where it is seen: on the left
    const key = "1:0", t0 = turnOf(P), svg0 = turnSVG(P, 1, 0, { tag: true }), moved = { ...P, turn: setPointXf(t0, key, "Iris L", { x: 0.05 }) }, svg1 = turnSVG(moved, 1, 0, { tag: true });
    expect(svg0).toContain('data-tl="Iris L"'); expect(svg1).not.toBe(svg0); const part = (v: string, n: string) => v.split(`data-tl="${n}"`)[1].split("data-tl=")[0];
    expect(part(svg1, "Iris R")).toBe(part(svg0, "Iris R")); expect(part(svg1, "Iris L")).not.toBe(part(svg0, "Iris L")); expect(svg1).not.toMatch(/NaN|data-iris/);
    const A = layersAt(moved, turnOf(moved), 1, 0); expect(A.at["Iris L"].own).toBeTruthy(); expect(A.order.indexOf("Iris L")).toBe(A.order.indexOf("Eye L") + 1);
    const gone = { ...P, turn: setPointXf(t0, key, "Iris L", { h: 1 }) }, svg2 = turnSVG(gone, 1, 0, { tag: true }); expect(svg2).not.toContain('data-tl="Iris L"'); expect(svg2).toContain('data-tl="Eye L"'); expect(svg2).toContain('data-tl="Iris R"');
    const H = toCharHead(turnOf(moved), "head", { "Eye L": "e", "Iris L": "i", Face: "f" }, 100); expect(H.pts[key].xf!.i.x).toBeCloseTo(5, 6); for (const p of Object.values(H.pts)) expect(p.order?.head ?? []).not.toContain("i");
  });
  it("a file made before: its iris shapes go into the group, nothing moves, and it happens once", () => {
    const q = make("anime"), flat = (s: Scene): Scene => { const nodes = { ...s.nodes }; for (const sd of ["L", "R"]) { const g = nodes[irisId(q.hid, sd)] as SceneNode & { children: Id[] }, up = nodes[g.parent!] as SceneNode & { children: Id[] }; nodes[up.id] = { ...up, children: up.children.flatMap((c) => (c === g.id ? g.children : [c])) } as SceneNode; for (const c of g.children) nodes[c] = { ...nodes[c], parent: up.id } as SceneNode; delete nodes[g.id]; } return { ...s, nodes }; };
    const old = flat(q.s); expect(old.nodes[irisId(q.hid, "L")]).toBeUndefined(); const now = irisLayersToo(old);
    for (const sd of ["L", "R"]) { const a = q.s.nodes[irisId(q.hid, sd)] as SceneNode & { children: Id[] }, b = now.nodes[irisId(q.hid, sd)] as SceneNode & { children: Id[] }; expect(b.children).toEqual(a.children); expect((now.nodes[b.parent!] as SceneNode & { children: Id[] }).children).toEqual((q.s.nodes[a.parent!] as SceneNode & { children: Id[] }).children); for (const c of b.children) expect(now.nodes[c].parent).toBe(b.id); }
    expect(irisLayersToo(now)).toBe(now); expect(irisLayersToo(q.s)).toBe(q.s);
  });
});

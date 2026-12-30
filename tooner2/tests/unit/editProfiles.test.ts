// The same editor on every profile (2026-12-29): a face of any style as shapes for the builder's tools, your changes on it (they stay when a
// slider moves and reach the canvas), a body's own drawing at one angle, the order of parts, shapes that melt together in every pose and view.
import { beforeAll, describe, expect, it } from "vitest";
import "../../src/core/rig";
import { drawBody } from "../../src/core/bodyMaker/draw";
import { carrier, carryPath, segs, type Edits } from "../../src/core/bodyMaker/edit";
import { front } from "../../src/core/bodyMaker/host";
import { addBody, applyBody } from "../../src/core/bodyMaker/scene";
import { newSpec, STYLES } from "../../src/core/bodyMaker/styles";
import { emptyScene } from "../../src/core/doc";
import { geomBox } from "../../src/core/geom";
import { engine, type FaceParams } from "../../src/core/faceCreator";
import { FACE_W, FACE_Y, faceShapes } from "../../src/core/faceCreator/edit";
import { faceHost, faceOfSpec, faceSpec } from "../../src/core/faceCreator/host";
import { FACE_STYLES, styleStarts } from "../../src/core/faceCreator/styles";
import { addFaceCreatorChar, faceToLayers, fcHeadOf } from "../../src/core/faceCreator/toScene";
import { applyRigs, rigOf, setRig } from "../../src/core/rig";
import { putFace } from "../../src/core/composer";
import { skinMode } from "../../src/core/skin";
import type { ShapeNode } from "../../src/core/types";

beforeAll(() => { skinMode.mesh = false; });
const face = (st: string, more: FaceParams = {}): FaceParams => ({ ...engine().defaults(), ...styleStarts(st)[0].p, ...more }), bottom = (d: string) => geomBox({ type: "path", d }).y1, bad = (d: string) => /NaN|undefined|Infinity/.test(d);
const pull = (d: string, by: number): string => { const L = segs(d), y = bottom(d); return carryPath(d, Object.assign((p: [number, number]) => (p[1] > y - 25 ? [p[0], p[1] + by] : p) as [number, number], { from: (p: [number, number], a: [number, number]) => (a[1] > y - 25 ? [p[0], p[1] + by] : p) as [number, number] })) + (L.length ? "" : ""); };

describe("a face in the editor", () => {
  it.each(FACE_STYLES.map((s) => s.id))("%s: every shape has few points, lines are lines", (st) => {
    const F = faceShapes(faceToLayers(face(st), "f", FACE_W, FACE_Y)); expect(F.length).toBeGreaterThan(30); expect(new Set(F.map((f) => f.key)).size).toBe(F.length);
    for (const f of F) { expect(bad(f.a), f.key).toBe(false); expect(segs(f.a)[0].S.length, f.key).toBeLessThan(140); } expect(F.filter((f) => f.kind === "l").length).toBeGreaterThan(8); expect(F.find((f) => f.key === "Face/f0")!.edge).toBeTruthy();
    const P = faceHost.front(faceSpec(face(st))).parts; expect(P.some((p) => p.id === "Face/f0")).toBe(true); expect(P.every((p) => p.pts.every((q) => Number.isFinite(q.x + q.y)))).toBe(true); expect(faceHost.ctls(faceSpec(face(st)), "head").length).toBeGreaterThan(3);
  });
  it("a changed chin: the outline goes along, a slider keeps it, it is on the character and turns", () => {
    const P0 = face("cartoon"), a = faceShapes(faceToLayers(P0, "f", FACE_W, FACE_Y)).find((f) => f.key === "Face/f0")!.a, ed: Edits = { ed: { "Face/f0": { a, b: pull(a, 20) } }, add: [] }, low = (P: FaceParams, w = FACE_W, y = FACE_Y) => { const L = faceToLayers(P, "f", w, y), g = Object.values(L.nodes).filter((n): n is ShapeNode => n.kind === "shape" && /^Face_/.test((n.parent ?? "").slice(2)) && n.geom.type === "path" && !(n.extra as { isMask?: boolean })?.isMask); return g.map((n) => bottom((n.geom as { d: string }).d)).sort((x, z) => z - x); };
    const b0 = low(P0), b1 = low({ ...P0, ed }); expect(b1[0] - b0[0]).toBeGreaterThan(15); expect(b1[1] - b0[1]).toBeGreaterThan(15);      // the skin and its outline
    const w0 = low({ ...P0, jawW: P0.jawW * 1.2 }), w1 = low({ ...P0, jawW: P0.jawW * 1.2, ed }); expect(w1[0] - w0[0]).toBeGreaterThan(13);
    const small = low({ ...P0, ed }, FACE_W / 2, 0), s0 = low(P0, FACE_W / 2, 0); expect(small[0] - s0[0]).toBeCloseTo((b1[0] - b0[0]) / 2, 0);
    const r = addFaceCreatorChar(emptyScene(), 0, 0, { ...P0, ed }), h = fcHeadOf(r.scene, r.id)!; expect((r.scene.nodes[h].extra as { faceCreator: FaceParams }).faceCreator.ed).toBeTruthy(); for (const v of [0, 40, -40, 90]) { const s = applyRigs(setRig(r.scene, r.id, (q) => ({ ...q, view: v }))); for (const n of Object.values(s.nodes)) if (n.kind === "shape" && n.geom.type === "path") expect(bad(n.geom.d)).toBe(false); }
  });
  it("colour, hide, own drawing, order, opened again", () => {
    const P0 = face("comic"), S0 = faceSpec(P0), parts = faceHost.front(S0).parts, brow = parts.find((p) => p.grp === "Left brow")!, nose = parts.find((p) => p.grp === "Nose")!, skin = parts.find((p) => p.id === "Face/f0")!, n0 = Object.values(faceToLayers(P0, "f", 100).nodes).length;
    const ed: Edits = { ed: { "Face/f0": { a: skin.a, b: skin.a, fill: { type: "solid", color: "#12ab34" } }, [brow.id]: { a: brow.a, b: brow.a, hid: true } }, add: [{ id: "u1", n: "Star", on: "Face/f0", a: skin.a, d: "M-10 -150C0 -160 10 -160 10 -150C10 -140 0 -140 -10 -150Z", fill: { type: "solid", color: "#ff0000" }, inside: true }], over: [["Mouth", "Hair_front"]], po: {} };
    const L = faceToLayers({ ...P0, ed }, "f", 100), N = Object.values(L.nodes) as ShapeNode[]; expect(N.some((n) => (n.fill as { color?: string })?.color === "#12ab34")).toBe(true); expect(N.some((n) => n.name === "Star")).toBe(true); expect(N.length).toBeLessThanOrEqual(n0 + 1); expect(L.names.indexOf("Mouth")).toBeGreaterThan(L.names.indexOf("Hair front"));
    const back = faceSpec(faceOfSpec({ ...S0, ed })); expect(back.ed).toEqual(ed); expect(back.P.ed).toBeUndefined(); expect(nose).toBeTruthy();
  });
  it("ear and face melt on a body, turned too", () => {
    const P = { ...face("cartoon"), ed: { ed: {}, add: [], blend: [{ id: "g", on: true, parts: ["Ear_R/f0", "Face/f0"], r: 20, s: 2.6, keep: 0.9, grow: 0, w: 1 }] } as Edits }, b = addBody(emptyScene(), newSpec("shapes"), 0, 0), s = putFace(b.scene, b.id, P); expect(rigOf(s.nodes[b.id])!.blend).toHaveLength(1);
    for (const v of [0, 35, -35]) { const t = applyRigs(setRig(s, b.id, (r) => ({ ...r, view: v }))), n = t.nodes[`${b.id}~melt_fcg`] as ShapeNode; expect(n, String(v)).toBeTruthy(); expect(bad((n.geom as { d: string }).d)).toBe(false); }
  });
});
describe("a body in the editor", () => {
  it("a change at 3/4 stays at 3/4; one on the front goes everywhere", () => {
    const s = newSpec("comic"), p0 = front(s).parts.find((p) => p.id === "torso/top")!, p45 = front(s, 45).parts.find((p) => p.id === "torso/top")!, wide = (d: string) => { const b = geomBox({ type: "path", d }); return b.x1 - b.x0; }, out = (d: string) => carryPath(d, Object.assign((q: [number, number]) => [q[0] * 1.3, q[1]] as [number, number], { from: (q: [number, number]) => [q[0] * 1.3, q[1]] as [number, number] })), V = (ed: Edits) => drawBody({ ...s, ed }).parts.find((p) => p.key === "torso")!.prims.find((q) => q.key === "top")!.v, was = V({ ed: {}, add: [] });
    const a = V({ ed: {}, add: [], at: { 45: { ed: { "torso/top": { a: p45.a, b: out(p45.a) } }, add: [] } } }); expect(wide(a[45]!)).toBeGreaterThan(wide(was[45]!) * 1.2); expect(a[0]).toBe(was[0]); expect(a[90]).toBe(was[90]);
    const f = V({ ed: { "torso/top": { a: p0.a, b: out(p0.a) } }, add: [] }); for (const v of [0, 45, 90, 180] as const) expect(wide(f[v]!)).toBeGreaterThan(wide(was[v]!) * 1.1);
  });
  it("order: a whole part behind another at every angle, a shape inside its part", () => {
    const s = newSpec("comic"), B = drawBody({ ...s, ed: { ed: {}, add: [], over: [["torso", "arm_R"]], po: { torso: ["collar", "top"] } } }); for (const v of [0, 45, 90, 135, 180] as const) expect(B.order[v].indexOf("torso")).toBeGreaterThan(B.order[v].indexOf("arm_R")); const t = B.parts.find((p) => p.key === "torso")!.prims.map((q) => q.key); expect(t.indexOf("collar")).toBeLessThan(t.indexOf("top")); expect(t.length).toBe(drawBody(s).parts.find((p) => p.key === "torso")!.prims.length);
  });
  it.each(STYLES.filter((q) => q.id !== "stick").map((q) => q.id))("%s: sleeves and top melt in every view and pose; off = the old lines", (st) => {
    const plain = addBody(emptyScene(), newSpec(st as never), 0, 0), arm = plain.scene.nodes[`${plain.id}_arm_R_sleeve`] ? "sleeve" : "arm", top = ["top", "body", "spine"].find((q) => plain.scene.nodes[`${plain.id}_torso_${q}`]) ?? "top", ed = (on: boolean): Edits => ({ ed: {}, add: [], blend: [{ id: "g", on, parts: [`arm_R/${arm}`, `torso/${top}`, `arm_L/${arm}`], r: 34, s: 2, keep: 0.4, grow: 0, w: 1 }] }), r = addBody(emptyScene(), { ...newSpec(st as never), ed: ed(true) }, 0, 0);
    for (const v of [0, 45, 90, 135, 180, -45]) for (const pose of [{}, { uaR: 50, uaL: -30 }] as Record<string, number>[]) { const s = applyRigs(setRig(r.scene, r.id, (q) => ({ ...q, view: v, pose: { ...q.pose, ...pose } }))), n = s.nodes[`${r.id}~melt_g`] as ShapeNode; expect(n, `${v} ${JSON.stringify(pose)}`).toBeTruthy(); const d = (n.geom as { d: string }).d; expect(bad(d)).toBe(false); const b = geomBox(n.geom), t = geomBox((s.nodes[`${r.id}_torso_${top}`] as ShapeNode).geom); expect(b.y1 - b.y0).toBeGreaterThan((t.y1 - t.y0) * 0.8); }
    expect(Object.values(r.scene.nodes).some((n) => (n.extra as { mb?: unknown } | undefined)?.mb)).toBe(true); const off = applyBody(r.scene, r.id, { ...newSpec(st as never), ed: ed(false) }); expect(Object.keys(off.nodes).filter((k) => /~melt_/.test(k) && Object.values(off.nodes).some((n) => n.kind === "group" && n.children.includes(k)))).toHaveLength(0); expect(Object.values(off.nodes).some((n) => (n.extra as { mb?: unknown } | undefined)?.mb)).toBe(false);
  });
  it("the joined shape is in one part only when the drawing order changes from pose to pose", () => {
    const ed: Edits = { ed: {}, add: [], blend: [{ id: "g", on: true, parts: ["arm_R/sleeve", "torso/top", "arm_L/sleeve"], r: 39, s: 2, keep: 0.4, grow: 0, w: 1 }] }, r = addBody(emptyScene(), { ...newSpec("shapes"), ed }, 0, 0); let s = r.scene; const homes = new Set<string>();
    for (const [v, pose] of [[0, {}], [45, { uaR: -60 }], [-45, { uaL: 70 }], [135, {}], [0, { uaR: 40 }]] as [number, Record<string, number>][]) { s = applyRigs(setRig(s, r.id, (q) => ({ ...q, view: v, pose }))); const id = `${r.id}~melt_g`, P = Object.values(s.nodes).filter((n) => n.kind === "group" && n.children.includes(id)); expect(P, String(v)).toHaveLength(1); expect(P[0].id).toBe(s.nodes[id].parent); homes.add(P[0].id); }
    expect(homes.size).toBeGreaterThan(1);
  });
  it("a place is found on an outline with another number of curves", () => { const f = carrier("M0 0C10 0 20 0 30 0C40 0 50 0 60 0", "M0 10C20 10 40 10 60 10"), q = f([30, 5]); expect(q[0]).toBeCloseTo(30, 0); expect(q[1]).toBeCloseTo(15, 0); });
});

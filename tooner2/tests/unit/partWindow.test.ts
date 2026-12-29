// The Part window's engine (owner 2026-12-29: "every part of the character can be changed at any moment: its position, scale, rotation,
// flip it, change its order ... by replacing that part"): the same steps on every kind of character the app has.
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { applyPose, autoKey, newAnim, setKey } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { HANDS, handShapes } from "../../src/core/bodyMaker/hands";
import { HAND_KINDS, newSpec } from "../../src/core/bodyMaker/styles";
import { attachRest } from "../../src/core/charImport";
import { addDexChar, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene, subtree } from "../../src/core/doc";
import { affOf, geomBox, worldAff, affApply } from "../../src/core/geom";
import { keyLay, layerMove, placeValue } from "../../src/core/layerKeys";
import { fitDrawing, partLibrary, pictureDrawing } from "../../src/core/partLib";
import { captureDrawing, copyDrawing, foldDrawings, followPicked, jointOf, partDelta, restPart, setPartVal, truePart, useDrawing } from "../../src/core/partOps";
import { applyRigs, rigOf, setRig, type Rig } from "../../src/core/rig";
import { rigAuto } from "../../src/core/anim";
import { skinMode } from "../../src/core/skin";
import { spritesFromSvg } from "../../src/core/sprites";
import type { Id, Scene, ShapeNode } from "../../src/core/types";
import { importCharacter } from "../../src/modes/character";
import { addBaseChar, loadBaseChar } from "../../src/modes/baseChars";
import { autoFitPerson } from "../../src/ui/charEditor";
import { BASE_CHARACTER_SVG } from "../fixtures/baseCharacter";

const dex = (): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, document: { createElement: () => ({ getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() { /* no pictures here */ } }), toDataURL: () => "" }) } });
  runInContext(src, c); return JSON.parse(runInContext("(()=>{const s=character(CHARS[0]);s.mode='body';s.B=newBody('m');setBody(s);return JSON.stringify(tnExport(s))})()", c)); };
const KINDS: [string, () => Promise<{ s: Scene; id: Id }>][] = [
  ["Body Creator", async () => { const r = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 500, 500); return { s: r.scene, id: r.id }; }],
  ["Max (Cartoon Animator mode)", async () => { const r = addBaseChar({ ...emptyScene(), anim: newAnim() }, await loadBaseChar("max"), 500, 500); return { s: r.scene, id: r.id }; }],
  ["Dex (builder)", async () => { const r = addDexChar({ ...emptyScene(), anim: newAnim() }, dex(), 500, 500); return { s: r.scene, id: r.id }; }],
  ["own drawing", async () => { const r = importCharacter({ ...emptyScene(), anim: newAnim() }, BASE_CHARACTER_SVG, "biped"); return { s: attachRest(autoFitPerson(r.scene, r.id!), r.id!).scene, id: r.id! }; }],
];
const under = (s: Scene, id: Id) => subtree(s, id, []).map((q) => s.nodes[q]).filter((n): n is ShapeNode => n?.kind === "shape" && n.visible && !(n.extra as { isMask?: boolean })?.isMask);
const size = (s: Scene, id: Id) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const n of under(s, id)) { const b = geomBox(n.geom), W = worldAff(s, n, false); for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const q = affApply(W, x, y); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } } return { w: x1 - x0, h: y1 - y0, d: Math.hypot(x1 - x0, y1 - y0) }; };
const by = (s: Scene, id: Id, bone: RegExp) => rigOf(s.nodes[id])!.parts.find((p) => bone.test(p.bone))!.node;
const put = (s: Scene, id: Id, r: Rig | null) => applyRigs(setRig(s, id, () => r!));
beforeAll(() => { skinMode.mesh = false; });

describe.each(KINDS)("any part, any frame: %s", (_n, make) => {
  let s: Scene, id: Id, arm: Id, hand: Id, foot: Id;
  beforeAll(async () => { const m = await make(); s = applyRigs(m.s); id = m.id; arm = by(s, id, /^uaR$/); hand = by(s, id, /^haR$/); foot = by(s, id, /^(ft|fo)L$/); }, 30000);
  it("size of the arm: the hand comes along; only this part: it does not; the shoulder stays", () => {
    const j0 = jointOf(s, arm)!, a = put(s, id, setPartVal(s, id, arm, true, "k", 1.5)), j1 = jointOf(a, arm)!; expect(Math.hypot(j1.x - j0.x, j1.y - j0.y)).toBeLessThan(0.5);
    expect(size(a, hand).d / size(s, hand).d).toBeCloseTo(1.5, 1); const b = put(s, id, setPartVal(s, id, arm, false, "k", 1.5)); expect(size(b, hand).d / size(s, hand).d).toBeCloseTo(1, 2); expect(size(b, arm).d).toBeGreaterThan(size(s, arm).d * 1.2);
  });
  it.each([0, 45, -45, 90, 180])("a drag on the canvas lands where it was dropped, flip keeps the joint (turned %i)", (v) => {
    const t = applyRigs(setRig(s, id, (r) => ({ ...r, view: v }))), r = rigOf(t.nodes[id])!;
    for (const [p, whole] of [[hand, true], [hand, false], [foot, false]] as [Id, boolean][]) { const j = jointOf(t, p)!, from = affOf(t.nodes[p].t), a = 0.4, k = 1.3, c = Math.cos(a) * k, q = Math.sin(a) * k, W = affOf(t.nodes[id].t), jx = (j.x - W[4]) / W[0], jy = (j.y - W[5]) / W[3], R = [c, q, -q, c, jx + 9 - c * jx + q * jy, jy - 6 - q * jx - c * jy], to = [R[0] * from[0] + R[2] * from[1], R[1] * from[0] + R[3] * from[1], R[0] * from[2] + R[2] * from[3], R[1] * from[2] + R[3] * from[3], R[0] * from[4] + R[2] * from[5] + R[4], R[1] * from[4] + R[3] * from[5] + R[5]] as [number, number, number, number, number, number];
      const o = put(t, id, partDelta(t, id, r, p, from, to, whole)), q2 = followPicked(t, o, [p])[0], j2 = jointOf(o, q2)!, at2 = Math.atan2(j2.dy, j2.dx) - Math.atan2(j.dy, j.dx); expect(Math.hypot(j2.x - j.x - 9 * W[0], j2.y - j.y + 6 * W[3]), `place ${v} ${whole}`).toBeLessThan(1.2); expect(Math.abs(((at2 - a + 9 * Math.PI) % (2 * Math.PI)) - Math.PI), `turn ${v} ${whole}`).toBeLessThan(0.03); expect(Math.hypot(o.nodes[q2].t.sx, o.nodes[q2].t.sy) / Math.hypot(t.nodes[p].t.sx, t.nodes[p].t.sy), `size ${v} ${whole}`).toBeCloseTo(k, 1); }
    const j0 = jointOf(t, hand)!, me = truePart(t, id, hand), f = applyRigs(setRig(t, id, (q) => ({ ...q, flip: { ...(q.flip ?? {}), [me]: 1 } }))), j1 = jointOf(f, me)!; expect(followPicked(t, f, [hand])[0]).toBe(me); expect(Math.hypot(j1.x - j0.x, j1.y - j0.y)).toBeLessThan(1);
  });
  it("replace: every new hand sits at the wrist in the hand's own size; from frame 10 on, earlier frames keep the old one", () => {
    const L = partLibrary(s, id, hand), g = L.find((q) => q.id === "h-natural")!; expect(g.items).toHaveLength(28); expect(L.filter((q) => q.id.startsWith("h-"))).toHaveLength(HAND_KINDS.length);
    const s0 = setKey(setRig(s, id, (r) => ({ ...r, view: 0 })), id, "rig.view", 0), was = under(applyPose(s0, 0), hand).map((n) => JSON.stringify(n.geom)).join(), own = size(s, hand).d;
    for (const i of [4, 14, 23]) { const sp = g.items[i].make()!, u = applyRigs(useDrawing(s0, id, hand, sp)); expect(size(u, hand).d, HANDS[i].n).toBeGreaterThan(own * 0.4); expect(size(u, hand).d, HANDS[i].n).toBeLessThan(own * 1.9); rigAuto.on = true; const k = autoKey(s0, u, 10); rigAuto.on = false; const now = (f: number) => under(applyPose(k, f), hand).map((n) => JSON.stringify(n.geom)).join(); expect(now(0)).toBe(was); expect(now(9)).toBe(was); expect(now(10)).not.toBe(was); expect(now(30)).toBe(now(10)); }
  });
  it("edit from a frame on: a copy; the changed point stays in that drawing only", () => {
    const c = applyRigs(copyDrawing(s, id, arm)!), sh = under(c, arm).find((n) => n.fill)!, ed = { ...c, nodes: { ...c.nodes, [sh.id]: { ...sh, fill: { type: "solid" as const, color: "#123456" } } } }, o = applyRigs(foldDrawings(c, ed));
    expect(under(o, arm).some((n) => (n.fill as { color?: string })?.color === "#123456")).toBe(true); const back = applyRigs(setRig(o, id, (r) => ({ ...r, sprite: { ...(r.sprite ?? {}), [arm]: 0 } }))); expect(under(back, arm).some((n) => (n.fill as { color?: string })?.color === "#123456")).toBe(false);
  });
  it("a file: SVG and a picture take the place of the part's own drawing", () => {
    const own = size(s, foot), box = captureDrawing(s, foot, "x")!.box, sp = fitDrawing(s, id, foot, spritesFromSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60"><rect x="5" y="5" width="80" height="50" fill="#f00"/></svg>`, "Box")[0]); expect(sp.box.y0).toBeCloseTo(box.y0, 1); expect(sp.box.y1).toBeCloseTo(box.y1, 1);
    const tex = { id: "t1", name: "pic", kind: "image" as const, data: "", w: 80, h: 50 }, pic = pictureDrawing(s, id, foot, tex)!; expect(size(applyRigs(useDrawing(s, id, foot, pic)), foot).h / own.h).toBeGreaterThan(0.6); expect((pic.items[0].fill as { type: string }).type).toBe("texture"); expect(pictureDrawing(s, id, hand, tex)).toBeTruthy();
  });
  it("order: to the front, exactly in front of another part, release", () => {
    const order = (q: Scene) => (q.nodes[id] as { children: Id[] }).children, m = layerMove(s, id, foot, "top", 5, false); expect(m.err ?? "").toBe(""); const t = applyPose(m.scene, 5); expect(order(t).indexOf(foot)).toBe(order(t).length - 1); expect(order(applyPose(m.scene, 0))).toEqual(order(applyPose(s, 0)));
    const kids = order(s).filter((k) => k !== foot), ex = applyPose(keyLay(s, id, 5, placeValue(s, id, foot, kids.indexOf(arm) + 1, false)), 5); expect(order(ex).indexOf(foot)).toBe(order(ex).indexOf(arm) + 1);
    const rel = layerMove(t, id, foot, "release", 5, false); expect(order(applyPose(rel.scene, 5))).toEqual(order(applyPose(s, 5)));
  });
  it("Release: the part stands by itself again", () => {
    let r = setPartVal(s, id, hand, false, "x", 12)!; r = setPartVal(put(s, id, r), id, hand, true, "k", 1.4)!; const t = put(s, id, { ...r, flip: { ...(r.flip ?? {}), [hand]: 1 } }), o = put(t, id, restPart(t, id, hand)), a = affOf(o.nodes[hand].t), b = affOf(applyRigs(setRig(s, id, (q) => ({ ...q, flip: { ...(q.flip ?? {}), [hand]: 0 } }))).nodes[hand].t); a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 2));
  });
});
describe("the new hands", () => {
  it("28 drawings in 5 shapes: a palm and every finger its own closed shape, no holes in the numbers", () => {
    expect(HANDS).toHaveLength(28); expect(new Set(HANDS.map((h) => h.n)).size).toBe(28);
    for (const [k] of HAND_KINDS) for (let i = 0; i < 28; i++) { const H = handShapes(i, { finger: 1, tip: 0.2 }, k); expect(H.over.length, HANDS[i].n + " " + k).toBeGreaterThanOrEqual(4); expect(H.over.some((q) => q.key === "thumb")).toBe(true); for (const q of [H.palm, ...H.over]) { expect(q.p.length).toBeGreaterThan(4); for (const z of q.p) expect(Number.isFinite(z[0] + z[1])).toBe(true); } }
  });
});

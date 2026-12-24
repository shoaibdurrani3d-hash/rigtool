// The Character Creator's 360 Creator: hand edits per part and angle, sheets for hands / feet, layer order, the smooth turn and the turn animations
import { describe, expect, it } from "vitest";
import { addBodyChar, bodyPicture, bodyRigDef, clearEdits, clone, frameCount, framesOf, fromFront, getEdit, isEdited, KEY_VIEWS, LIBRARY, loadBody, mirrorEdits, newSheet, PREMADE, saveBody, setEdit, sheetFromSvg, sheetLayers, START_BODIES, type BodyParams } from "../../src/core/bodyCreator";
import { applyPose, newAnim } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { applyRigs, rigOf, setRig, type Slot } from "../../src/core/rig";
import { keyTurnAnim, TURN_ANIMS } from "../../src/core/turnAnims";
import type { Scene } from "../../src/core/types";
const V = KEY_VIEWS as readonly Slot[], theo = () => clone(START_BODIES[8].p), all = (P: BodyParams, k: string, e: object) => V.reduce((q, v) => setEdit(q, "base", v, k, () => e), P);
const bad = (s: string) => /NaN|undefined|Infinity/.test(s), stage = (P: BodyParams) => addBodyChar({ ...emptyScene(), anim: newAnim() } as Scene, 0, 0, P);

describe("360 Creator: edits", () => {
  it("the body stays as the sliders make it without edits; an edit changes only its angle", () => {
    const P = theo(), a = V.map((v) => bodyPicture(P, v).replace(/bm\w+_/g, "")), Q = setEdit(P, "base", 45, "uaR", () => ({ r: 40 })), b = V.map((v) => bodyPicture(Q, v).replace(/bm\w+_/g, ""));
    expect(b.map((x, i) => x === a[i])).toEqual([true, false, true, true, true]); expect(isEdited(Q, 45, "uaR")).toBe(true); expect(isEdited(Q, 0, "uaR")).toBe(false);
    expect(V.map((v) => bodyPicture(clearEdits(Q, null, "uaR"), v).replace(/bm\w+_/g, ""))).toEqual(a);
  });
  it("a part carries what hangs on it: the torso its arms and head, an arm its hand; the size is not passed on", () => {
    const P = theo(), E0 = bodyRigDef(P).ed[0], E = bodyRigDef(all(P, "torso", { x: 0.1 })).ed[0], H = P.H;
    for (const j of ["uaR", "haL", "neck", "head"]) expect(E.joint(j)[0] - E0.joint(j)[0]).toBeCloseTo(0.1 * H, 1); expect(E.joint("thR")).toEqual(E0.joint("thR"));
    const W = bodyRigDef(all(P, "torso", { sx: 1.4 })).ed[0]; expect(Math.abs(W.joint("uaR")[0])).toBeGreaterThan(Math.abs(E0.joint("uaR")[0]) * 1.2); expect(W.M("haR")[0]).toBeCloseTo(1, 6);
    const R = bodyRigDef(setEdit(P, "base", 0, "uaR", () => ({ r: 90 }))).ed[0]; expect(R.turn("haR")).toBe(90); expect(Math.hypot(R.joint("haR")[0] - R.joint("uaR")[0], R.joint("haR")[1] - R.joint("uaR")[1])).toBeCloseTo(Math.hypot(E0.joint("haR")[0] - E0.joint("uaR")[0], E0.joint("haR")[1] - E0.joint("uaR")[1]), 4);
  });
  it("targets fade in with the body morph", () => {
    const P = setEdit(theo(), "heavy", 0, "torso", () => ({ x: 0.1 })), x = (fat: number) => bodyRigDef({ ...P, morph: { fat, muscle: 50 } }).ed[0].M("torso")[4]; expect(x(50)).toBeCloseTo(0, 5); expect(x(100)).toBeGreaterThan(x(75)); expect(x(75)).toBeGreaterThan(1);
  });
  it("from the front, mirror, save and open; a bad file brings nothing in", () => {
    let P = fromFront(setEdit(theo(), "base", 0, "haR", () => ({ y: 0.02, sx: 1.3 })), "haR"); for (const v of V) expect(getEdit(P, "base", v, "haR").sx).toBe(1.3);
    P = mirrorEdits(P, "haR"); expect(getEdit(P, "base", 0, "haL").sx).toBe(1.3); P = { ...P, edits: { ...P.edits, order: { 45: ["armL", "torso"] } } };
    const Q = loadBody(saveBody(P)); expect(Q.edits!.order).toEqual(P.edits!.order); for (const v of V) for (const k of ["haR", "haL"]) expect(getEdit(Q, "base", v, k)).toEqual(getEdit(P, "base", v, k)); const evil = JSON.parse(saveBody(P)); (evil.params ?? evil).edits = { t: { base: { 0: { torso: { x: '"><script>' } } } }, draw: [{ part: "torso", v: 0, pts: [["a", 1]], col: '"/><script>', w: 1 }] }; let R: BodyParams | null = null; try { R = loadBody(JSON.stringify(evil)); } catch { /* refused = fine */ } if (R) expect(bodyPicture(R, 0)).not.toMatch(/script/);
  });
  it("deform, points, strokes and layer order give sound drawings at every angle and on the rig", () => {
    let P = theo(); for (const v of V) { P = setEdit(P, "base", v, "torso", () => ({ grid: 3, dv: Array.from({ length: 18 }, (_, i) => (i % 5) * 0.03) })); P = setEdit(P, "base", v, "thL", () => ({ pts: [[0.2, 0.5, 0.2, 0]] })); }
    P = { ...P, edits: { ...P.edits, order: { 0: [...bodyRigDef(P).order[0]].reverse() }, draw: [{ part: "torso", v: 0, pts: Array.from({ length: 24 }, (_, i): [number, number] => [i / 23, 0.5]), col: "#ff0000", w: 0.006 }] } };
    for (const v of V) expect(bad(bodyPicture(P, v))).toBe(false); expect(bodyRigDef(P).order[0][0]).toBe([...bodyRigDef(theo()).order[0]].reverse()[0]); expect(bad(JSON.stringify(stage(P).scene.nodes))).toBe(false);
  });
});
describe("sheets for hands and feet", () => {
  it("every premade set: the same layers and points in every drawing, for both sides, and between drawings", () => {
    const P = theo(), S = bodyRigDef(P).S; for (const q of PREMADE) { const sh = newSheet(q.id, q.name, q.role), n = frameCount(P, sh); expect(n).toBeGreaterThan(1); const sig = (f: number, s: "R" | "L") => sheetLayers(P, S, sh, q.role, s, 0, f).map((l) => l.sp.map((x) => x.length).join()).join("|"), a = sig(0, "R"); for (let f = 0; f < n; f += n > 20 ? 7 : 1) { expect(sig(f, "R")).toBe(a); expect(sig(Math.min(n - 1, f + 0.5), "L")).toBe(a); } }
  });
  it("an imported sheet is on the character as a slider that blends (Morph) or switches", () => {
    const g = (d: string) => `<g><path d="${d}" fill="#eebb99" stroke="#221111" stroke-width="2"/></g>`, svg = `<svg xmlns="http://www.w3.org/2000/svg">${g("M0 0 L20 0 L20 30 L0 30 Z")}${g("M50 0 L80 0 L80 20 L50 30 Z")}${g("M100 0 L120 5 L110 30 Z")}</svg>`, sh = sheetFromSvg(svg, "mine", "hand"); expect(framesOf(theo(), sh).length).toBe(3);
    const { scene, id } = stage({ ...theo(), sheets: { hand: sh } }), r = rigOf(scene.nodes[id])!, hand = r.parts.map((p) => p.node).find((n) => scene.nodes[n].name === "Hand R")!, spr = (scene.nodes[hand].extra as { spr?: { list: unknown[]; morph?: boolean } }).spr!; expect(spr.list.length).toBe(3); expect(spr.morph).toBe(true);
    const at = (v: number) => { const s = applyRigs(setRig(scene, id, (q) => ({ ...q, sprite: { ...(q.sprite ?? {}), [hand]: v } }))); return (s.nodes[hand] as unknown as { children: string[] }).children.map((c) => s.nodes[c]).filter((n) => n.visible).map((n) => JSON.stringify((n as unknown as { geom: unknown }).geom)).join(); }; const a = at(1), b = at(1.5), c = at(2); expect(new Set([a, b, c]).size).toBe(3); expect(bad(a + b + c)).toBe(false);
    expect(() => sheetFromSvg("<svg></svg>", "empty", "hand")).toThrow();
  });
  it("every library part can be put on every start body", () => { for (const b of START_BODIES.slice(0, 12)) for (const row of LIBRARY) for (const q of row.parts) { const Q = q.put(b.p); expect(q.on(Q)).toBe(true); } });
});
describe("the turn", () => {
  it("goes round in small even steps: no part jumps between two near angles", () => {
    const { scene, id } = stage(theo()), r = rigOf(scene.nodes[id])!, parts = r.parts.map((p) => p.node), at = (v: number) => { const s = applyRigs(setRig(scene, id, (q) => ({ ...q, view: v }))); return parts.map((n) => [s.nodes[n].t.x, s.nodes[n].t.y]); };
    let was = at(0), most = 0; for (let v = 3; v <= 180; v += 3) { const now = at(v); now.forEach((p, i) => { most = Math.max(most, Math.hypot(p[0] - was[i][0], p[1] - was[i][1])); }); was = now; } expect(most).toBeLessThan(330 * 0.03);
  });
  it("the head goes on turning past the side and never falls back to the front before the back of the head shows", () => {
    const { scene, id } = stage(theo()), head = Object.values(scene.nodes).find((n) => n.name === "Nose" && n.parent && scene.nodes[n.parent].name === "head")!, x = (v: number) => applyRigs(setRig(scene, id, (q) => ({ ...q, view: v }))).nodes[head.id].t.x; expect(x(60)).toBeGreaterThan(x(30)); expect(x(90)).toBeGreaterThan(x(60)); expect(x(108)).toBeGreaterThanOrEqual(x(90) - 1e-6);
    const show = (v: number) => { const s = applyRigs(setRig(scene, id, (q) => ({ ...q, view: v }))); return ["head", "head_back"].map((n) => (s.nodes[id] as unknown as { children: string[] }).children.map((c) => s.nodes[c]).find((q) => q.name === n)!.visible); }; for (const v of [0, 45, 90, 110]) expect(show(v)).toEqual([true, false]); for (const v of [116, 135, 180]) expect(show(v)).toEqual([false, true]);
  });
  it("every turn animation: eased keys, ends where it says, the view never jumps", () => {
    const { scene, id } = stage(theo()); for (const a of TURN_ANIMS) for (const dir of [1, -1] as const) { const s = keyTurnAnim(scene, id, a, 5, a.len, dir), end = a.view[a.view.length - 1][1] * dir, view = (f: number) => rigOf(applyPose(s, f).nodes[id])!.view; expect(view(5 + a.len)).toBeCloseTo(end, 3); let was = view(5), most = 0; for (let f = 6; f <= 5 + a.len; f++) { most = Math.max(most, Math.abs(view(f) - was)); was = view(f); } expect(most).toBeLessThan(16); expect(s.anim!.frames).toBeGreaterThanOrEqual(5 + a.len); }
  });
});

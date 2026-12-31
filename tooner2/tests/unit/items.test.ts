// 🎒 owner 2026-12-31: "add some new art on any body part, it has to be controlled by the bone, like a rifle on the back, a water pot in the hand";
// 〰 "bone rubber, elastic options": they ride on their bone at every angle, change places by keys, hang level, dangle; the limbs bend like a hose,
// get longer when the hand is pulled away, and stretch with their speed
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { addDexChar, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { addItem, dropPlace, goPlace, ITEM_ART, itemsOf, placesOf, setHold, setLevel, setSwing, takeOff, toPlace, wearObject } from "../../src/core/items";
import { upOf } from "../../src/core/itemPose";
import { applyRigs, boneTip, moveEnd, poseBones, rigOf, setRig, turnBone, viewRig, viewSide } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import type { Id, Scene, SceneNode } from "../../src/core/types";

const dex = (): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(CHARS[7]);s.mode='body';s.B=newBody('f');setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
let Z: { s: Scene; id: Id };
const kids = (s: Scene) => (s.nodes[Z.id] as { children: Id[] }).children, named = (s: Scene, n: string) => kids(s).find((k) => s.nodes[k].name === n)!, rig = (s: Scene) => rigOf(s.nodes[Z.id])!;
const face = (s: Scene, v: number) => applyRigs(setRig(s, Z.id, (r) => ({ ...r, view: v })));
/** the item's grip in the character's space, and the hand bone it should be at */
const grip = (s: Scene, it: Id) => { const p = rig(s).parts.find((q) => q.node === it)!, h = p.holds![Math.max(0, rig(s).it?.[it] ?? 0)]; return affApply(affOfNode(s.nodes[it]), h.g[0], h.g[1]); };
const affOfNode = (n: SceneNode) => worldAff({ ...emptyScene(), nodes: { [n.id]: { ...n, parent: null } } } as Scene, { ...n, parent: null } as SceneNode, false);
const handAt = (s: Scene, side: "R" | "L") => { const r = rig(s), { a, mirror } = viewSide(r.view), w = viewRig(r), b = r.bones.find((q) => q.role === "hand" && q.side === side)!, id = mirror ? r.bones.find((q) => q.role === "hand" && q.side !== side)!.id : b.id, M = poseBones(w, a).get(id)!, t = boneTip(M, 0); return [mirror ? -t[0] : t[0], t[1]]; };
const above = (s: Scene, a: Id, b: Id) => kids(s).indexOf(a) - kids(s).indexOf(b);

describe("🎒 items on the bones", () => {
  beforeAll(() => { skinMode.mesh = false; const r = addDexChar(emptyScene(), dex(), 0, 0); Z = { s: { ...r.scene, anim: { ...newAnim(), frames: 60 } }, id: r.id }; });
  it("every ready item goes on, at a place this character has, and has a picture", () => {
    const P = new Set(placesOf(rig(Z.s)).map((p) => p.id)); expect([...P]).toEqual(expect.arrayContaining(["handR", "handL", "back", "chest", "head", "hipR", "hipL"])); expect(new Set(ITEM_ART.map((q) => q.id)).size).toBe(ITEM_ART.length);
    for (const a of ITEM_ART) { expect(P.has(a.to), a.id).toBe(true); const r = addItem(Z.s, Z.id, a.id)!; expect(r, a.id).toBeTruthy(); const n = applyRigs(r.scene).nodes[r.id]; expect(n.visible && [n.t.x, n.t.y, n.t.rot, n.t.sx, n.t.sy].every(Number.isFinite), a.id).toBe(true); expect(itemsOf(r.scene, Z.id).length).toBe(1); }
  });
  it("in the hand it stays in the hand at every angle and with the arm in any pose", () => {
    const r = addItem(Z.s, Z.id, "sword", "handR")!, H = 700; for (const arm of [0, 70, -120]) { const s0 = setRig(r.scene, Z.id, (q) => turnBone(q, "uaR", arm, 0)); for (let v = 0; v < 360; v += 30) { const s = face(s0, v), g = grip(s, r.id), h = handAt(s, "R"); expect(Math.hypot(g[0] - h[0], g[1] - h[1]), v + " " + arm).toBeLessThan(H * 0.06); } }
  });
  it("on the back: behind the body from the front, over it from the back, at its side from the side", () => {
    const r = addItem(Z.s, Z.id, "rifle", "back")!, T = named(r.scene, "torso"); expect(above(face(r.scene, 0), r.id, T)).toBeLessThan(0); expect(above(face(r.scene, 180), r.id, T)).toBeGreaterThan(0);
    const x = (v: number) => grip(face(r.scene, v), r.id)[0] - grip(face(r.scene, 0), r.id)[0]; expect(Math.sign(x(90))).toBe(-Math.sign(x(270))); expect(Math.abs(x(90))).toBeGreaterThan(8);
  });
  it("its place is a key: on the back, in the hand from 20, away from 40; a place taken out keeps the keys right", () => {
    const r = addItem(Z.s, Z.id, "rifle", "back")!, two = goPlace(toPlace(r.scene, Z.id, r.id, "handR"), Z.id, r.id, 0); expect(itemsOf(two, Z.id)[0].holds.map((h) => h.n)).toEqual(["Back", "Right hand"]);
    let s = two; for (const [f, v] of [[0, 0], [20, 1], [40, -1]]) s = setKey(s, Z.id, "rig.it." + r.id, f, v); const at = (q: Scene, f: number) => { const a = applyPose(q, f); return [a.nodes[Z.id] && rig(a).it![r.id], applyRigs(a).nodes[r.id].visible]; };
    expect([5, 19, 20, 39, 45].map((f) => at(s, f))).toEqual([[0, true], [0, true], [1, true], [1, true], [-1, false]]);
    const d = dropPlace(s, Z.id, r.id, 0); expect(itemsOf(d, Z.id)[0].holds.length).toBe(1); expect([5, 25, 45].map((f) => at(d, f))).toEqual([[0, true], [0, true], [-1, false]]);
  });
  it("Hang level: the pot stays upright however the arm turns; off = it turns with the hand", () => {
    const r = addItem(Z.s, Z.id, "pot", "handR")!, up = (s0: Scene, arm: number) => { const s = applyRigs(setRig(s0, Z.id, (q) => turnBone(q, "uaR", arm, 0))); return upOf(affOfNode(s.nodes[r.id])); };
    const lv = r.scene; for (const a of [40, 90, -80]) expect(Math.abs(up(lv, a) - up(lv, 0))).toBeLessThan(1); const off = setHold(lv, Z.id, r.id, 0, (h) => setLevel(h, rig(lv), 0)); expect(Math.abs(up(off, 40) - up(off, 0))).toBeGreaterThan(30);
  });
  it("what dangles swings when the arm moves and hangs still when nothing moves", () => {
    const r = addItem(Z.s, Z.id, "pot", "handR")!, sw = (s0: Scene, v: number) => { let s = setRig(setSwing(s0, Z.id, r.id, v), Z.id, (q) => ({ ...q, view: 90 })); for (let f = 0; f <= 48; f += 6) s = setKey(s, Z.id, "rig.f.uaR", f, (f / 6) % 2 ? 45 : -45); return Array.from({ length: 48 }, (_, f) => upOf(affOfNode(applyRigs(applyPose(s, f)).nodes[r.id]))); }, spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    expect(spread(sw(r.scene, 1))).toBeGreaterThan(6); expect(spread(sw(r.scene, 0))).toBeLessThan(1); const still = applyRigs(applyPose(setSwing(r.scene, Z.id, r.id, 1), 30)); expect(Math.abs(upOf(affOfNode(still.nodes[r.id])) - upOf(affOfNode(applyRigs(r.scene).nodes[r.id])))).toBeLessThan(0.5);
  });
  it("your own art: fixed where it is on the canvas it does not jump, it follows its bone, taken off it is a plain object again at the same spot", () => {
    const own: SceneNode = { id: "own1", kind: "shape", name: "Scarf", parent: null, visible: true, locked: false, opacity: 1, depth: 1, t: { x: 60, y: -420, rot: 12, sx: 1.2, sy: 1.2 }, geom: { type: "rect", w: 80, h: 30 }, fill: { type: "solid", color: "#c33" }, stroke: null } as never;
    const s0: Scene = { ...Z.s, nodes: { ...Z.s.nodes, own1: own }, root: [...Z.s.root, "own1"] }, b0 = affApply(worldAff(s0, own, false), 10, 5), r = wearObject(s0, Z.id, "own1", "bone:uaR", true)!, s1 = applyRigs(r.scene), b1 = affApply(worldAff(s1, s1.nodes.own1, false), 10, 5); expect(r.scene.root).not.toContain("own1");
    expect(Math.hypot(b1[0] - b0[0], b1[1] - b0[1])).toBeLessThan(0.5); const s2 = applyRigs(setRig(r.scene, Z.id, (q) => turnBone(q, "uaR", 60, 0))), b2 = affApply(worldAff(s2, s2.nodes.own1, false), 10, 5); expect(Math.hypot(b2[0] - b0[0], b2[1] - b0[1])).toBeGreaterThan(20);
    const off = takeOff(s2, Z.id, r.id), b3 = affApply(worldAff(off, off.nodes.own1, false), 10, 5); expect(Math.hypot(b3[0] - b2[0], b3[1] - b2[1])).toBeLessThan(0.5); expect(itemsOf(off, Z.id).length).toBe(0); expect(off.root).toContain(r.id);
  });
});
describe("〰 rubber and elastic limbs", () => {
  const dist = (s: Scene) => { const r = rig(s), M = poseBones(viewRig(r), 0), a = M.get("uaR")!, h = M.get("haR")!; return Math.hypot(h[4] - a[4], h[5] - a[5]); };
  it("Stretch to reach: the arm gets longer only when the hand is pulled past it", () => {
    const L0 = dist(Z.s), pull = (s: Scene, dx: number, dy: number) => setRig(s, Z.id, (r) => moveEnd(r, "haR", dx, dy)), on = setRig(Z.s, Z.id, (r) => ({ ...r, reach: { uaR: 1 } }));
    expect(dist(pull(Z.s, -400, -100))).toBeLessThan(L0 * 1.12); expect(dist(pull(on, -400, -100))).toBeGreaterThan(L0 * 1.6); const near = pull(on, 10, -40); expect(Object.values(rig(near).ls ?? {}).every((v) => Math.abs((v as number) - 1) < 0.02)).toBe(true);
  });
  it("Rubber: the amount is a key, and a straight arm looks the same", () => {
    const h = (v: number, bend: number) => { const s = applyRigs(setRig(Z.s, Z.id, (r) => turnBone({ ...r, hose: { uaR: v } }, "faR", bend, 0))), a = named(s, "arm_R"), d: string[] = []; const w = (q: Id) => { const n = s.nodes[q]; if (n.kind === "group") n.children.forEach(w); else if (n.kind === "shape" && n.geom.type === "path") d.push(n.geom.d); }; w(a); return d.join(); };
    expect(h(0, 90)).not.toBe(h(1, 90)); let s = setRig(Z.s, Z.id, (r) => ({ ...r, hose: { uaR: 0 } })); s = setKey(setKey(s, Z.id, "rig.hose.uaR", 0, 0), Z.id, "rig.hose.uaR", 20, 1); expect(rig(applyPose(s, 10)).hose!.uaR).toBeGreaterThan(0.2); expect(rig(applyPose(s, 20)).hose!.uaR).toBe(1);
  });
  it("Rubber: the hand pulled close to the body: the arm curves in the picture (it does not come towards you) and keeps its length", () => {
    const s = setRig(Z.s, Z.id, (r) => ({ ...r, hose: { uaR: 1 } })), M0 = poseBones(viewRig(rig(s)), 0), u = M0.get("uaR")!, h = M0.get("haR")!, L0 = Math.hypot(h[4] - u[4], h[5] - u[5]);
    for (const [dx, dy] of [[-L0 * 0.6, -L0 * 0.5], [-L0 * 0.5, -L0 * 0.6], [-20, -L0 * 0.7]]) { let r = rig(s); for (let i = 0; i < 4; i++) r = moveEnd(r, "haR", dx / 4, dy / 4); const M = poseBones(viewRig(r), 0), a = M.get("uaR")!, e = M.get("faR")!, w = M.get("haR")!; expect(Math.hypot(w[4] - h[4] - dx, w[5] - h[5] - dy)).toBeLessThan(0.5);
      expect((Math.hypot(e[4] - a[4], e[5] - a[5]) + Math.hypot(w[4] - e[4], w[5] - e[5])) / L0, dx + " " + dy).toBeGreaterThan(0.93); expect(Math.sign(e[4] - (a[4] + w[4]) / 2)).toBe(Math.sign(a[4] - M.get("chest")![4])); }
  });
  it("Elastic: a fast arm gets longer and comes back, 0 = exactly as before", () => {
    const go = (el: number) => { let s = setRig(Z.s, Z.id, (r) => (el ? { ...r, el: { uaR: el } } : r)); s = setKey(s, Z.id, "rig.f.uaR", 0, 0); s = setKey(s, Z.id, "rig.f.uaR", 10, 0); s = setKey(s, Z.id, "rig.f.uaR", 15, 150); s = setKey(s, Z.id, "rig.f.uaR", 60, 150); return Array.from({ length: 56 }, (_, f) => dist(applyPose(s, f))); };
    const a = go(0), b = go(1); expect(Math.max(...b) / Math.max(...a)).toBeGreaterThan(1.08); expect(Math.abs(b[5] - a[5])).toBeLessThan(1); expect(Math.abs(b[55] - a[55]) / a[55]).toBeLessThan(0.05);
  });
});

// owner 2026-12-31: "after you create an animation then you can add spring or FFD on whole body or on selected parts": nothing comes loose, what
// is held stays, the frames before the playhead stay as they are, taking it off leaves nothing behind
// @ts-expect-error node
import { readFileSync } from "node:fs";
// @ts-expect-error node
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { OUTFITS, dressIn } from "../../src/core/bodyMaker/outfits";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { ffdParts, targetBox } from "../../src/core/deform";
import { addDexChar, type DexData } from "../../src/core/dexter/toRig";
import { emptyScene } from "../../src/core/doc";
import { addFfdLayer, writeFfdKey } from "../../src/core/ffdScene";
import { affApply, worldAff } from "../../src/core/geom";
import { parseD } from "../../src/core/paths";
import { dropSpring, holdWeights, itemFor, putFfd, putSpring, seenBox, springItems, stateOf, stopSpring, type SprSet } from "../../src/core/partSpring";
import { boneTip, poseBones, restAt, rigOf, setRig } from "../../src/core/rig";
import { skinMode } from "../../src/core/skin";
import type { Id, Scene } from "../../src/core/types";

const dex = (): DexData => { const D = "docs/prototypes/dexter/builder/", src = ["core", "data-face", "data-body", "data-hands", "views", "turn2", "sheets", "draw", "blend", "export"].map((n) => readFileSync(D + n + ".js", "utf8")).join("\n"), c = createContext({ console, Math, JSON });
  runInContext(src, c); return JSON.parse(runInContext(`(()=>{const s=character(CHARS[7]);s.mode='body';s.B=newBody('f');setBody(s);return JSON.stringify(tnExport(s))})()`, c)); };
const V: SprSet = { preset: "default", b: 50, s: 45, k: 2 };
/** the arms swing, the body leans and moves, it turns from 45 to 90 */
const move = (s0: Scene, id: Id): Scene => { let s: Scene = { ...s0, anim: { ...newAnim(), frames: 60 } }; for (let f = 0; f <= 60; f += 6) { const q = (f / 6) % 2 ? 1 : -1; for (const [p, v] of [["rig.f.uaR", 40 * q], ["rig.f.uaL", -40 * q], ["rig.f.faR", 50 + 30 * q], ["rig.r.chest", 6 * q], ["rig.r.neck", 5 * q], ["rig.root.x", f * 6 + 10 * q], ["rig.view", 45 + f * 0.75]] as const) s = setKey(s, id, p, f, v); } return applyPose(s, 0); };
const kid = (s: Scene, id: Id, n: string) => (s.nodes[id] as { children: Id[] }).children.find((k) => s.nodes[k].name === n)!;
const pts = (s: Scene, id: Id): [number, number][] => { const o: [number, number][] = [], w = (k: Id) => { const n = s.nodes[k]; if (!n?.visible) return; if (n.kind === "group") n.children.forEach(w); else if (n.geom.type === "path") for (const q of parseD(n.geom.d)) for (const v of q.nodes) o.push(affApply(worldAff(s, n, false), v.x, v.y)); }; w(id); return o; };
let Z: { s: Scene; id: Id }, W: { s: Scene; id: Id };
describe("spring and FFD on an animated character", () => {
  beforeAll(() => { skinMode.mesh = false; const r = addDexChar(emptyScene(), dex(), 0, 0); Z = { s: move(r.scene, r.id), id: r.id }; const q = addBody(emptyScene(), dressIn(newSpec("comic"), OUTFITS.find((o) => o.id === "winter")!, "all"), 0, 0); W = { s: move(q.scene, q.id), id: q.id }; });
  it("knows the pieces: hair, clothes, arms, head, body, legs", () => {
    const L = springItems(Z.s, Z.id).map((q) => q.label); expect(L).toEqual(expect.arrayContaining(["Hair", "Right arm", "Left arm", "Head", "Body", "Right leg"]));
    const C = springItems(W.s, W.id).filter((q) => q.grp === "clothes"); expect(C.map((q) => q.label)).toEqual(["Coat"]); expect(C[0].parts.length).toBe(2);
    expect(itemFor(Z.s, Z.id, kid(Z.s, Z.id, "hair_back"))!.id).toBe("hair"); expect(itemFor(Z.s, Z.id, kid(Z.s, Z.id, "hand_R"))!.bones).toEqual(["haR"]);
  });
  it("on the whole body: it moves, and the hands stay on the arms", () => {
    const s = putSpring(Z.s, Z.id, springItems(Z.s, Z.id), V, 0, true); let most = 0;
    for (let f = 0; f <= 60; f += 5) { const a = applyPose(s, f), r = rigOf(a.nodes[Z.id])!, M = poseBones(r, 0 + r.view); for (const v of Object.values(r.sd ?? {})) most = Math.max(most, Math.abs(v));
      for (const S of ["R", "L"]) { const fa = r.bones.find((b) => b.id === "fa" + S)!, C = worldAff(a, a.nodes[Z.id], false), tip = affApply(C, ...boneTip(M.get(fa.id)!, restAt(fa, r.view).len)), near = (n: string) => Math.min(...pts(a, kid(a, Z.id, n)).map((p) => Math.hypot(p[0] - tip[0], p[1] - tip[1]))); expect(near("arm_" + S)).toBeLessThan(9); expect(near("hand_" + S)).toBeLessThan(9); } }
    expect(most).toBeGreaterThan(8);
  });
  it("hair is held on the head and a coat at the hips; the free end swings", () => {
    const it0 = springItems(Z.s, Z.id).find((q) => q.id === "hair")!, s = putSpring(Z.s, Z.id, [it0], V, 0); let big = 0;
    for (let f = 4; f <= 60; f += 7) { const a = applyPose(s, f), P = ffdParts(a, it0.target!, f)!, sw = P.ls[0]; if (!sw) continue; const w = holdWeights(a, it0.target!, "hair", P.B); w.forEach((q, i) => { const d = Math.hypot(sw.pts[i * 2], sw.pts[i * 2 + 1]); if (q === 0) expect(d).toBe(0); big = Math.max(big, d); }); } expect(big).toBeGreaterThan(0.03);
    const c = springItems(W.s, W.id).find((q) => q.label === "Coat")!, B = seenBox(W.s, [c.target!])!, h = holdWeights(W.s, c.target!, "legs", B); expect(h.slice(0, 5).every((q) => q === 0)).toBe(true); expect(h.slice(-5).every((q) => q > 0.5)).toBe(true);
  });
  it("from a frame on: the frames before stay as they are; it can end; taken off, nothing is left", () => {
    const L = springItems(Z.s, Z.id).filter((q) => q.grp !== "legs"), at = applyPose(Z.s, 30), s = putSpring(at, Z.id, L, V, 30), e = stopSpring(applyPose(s, 45), Z.id, L, 45), same = (a: Scene, b: Scene, f: number) => { const x = applyPose(a, f), y = applyPose(b, f), r = rigOf(x.nodes[Z.id])!; expect(r.sd).toBeUndefined(); expect(ffdParts(x, L[0].target!, f)).toBeNull(); expect(pts(x, kid(x, Z.id, "arm_R"))).toEqual(pts(y, kid(y, Z.id, "arm_R"))); };
    same(s, Z.s, 12); same(s, Z.s, 29); expect(rigOf(applyPose(s, 38).nodes[Z.id])!.sd).toBeDefined(); expect(rigOf(applyPose(e, 44).nodes[Z.id])!.sd).toBeDefined(); same(e, Z.s, 58); expect(stateOf(e, Z.id, L[0], 50)!.on).toBe(false);
    const d = applyPose(dropSpring(applyPose(e, 40), Z.id, L), 40), r = rigOf(d.nodes[Z.id])!; expect(d.mods ?? []).toEqual([]); expect([r.spr, r.sk, r.sd]).toEqual([undefined, undefined, undefined]); expect(Object.keys(d.anim!.tracks[Z.id]).filter((k) => k.startsWith("rig.sk."))).toEqual([]); expect(Object.keys(d.anim!.tracks)).toEqual([Z.id]);
  });
  it("a frame looks the same however you get there; a locked hand stays", () => {
    const L = springItems(Z.s, Z.id).filter((q) => q.kind === "bone"), s = putSpring(Z.s, Z.id, L, V, 0), a = rigOf(applyPose(applyPose(s, 50), 20).nodes[Z.id])!.sd; expect(rigOf(applyPose(JSON.parse(JSON.stringify(s)) as Scene, 20).nodes[Z.id])!.sd).toEqual(a);
    const p = setRig(s, Z.id, (r) => ({ ...r, pins: { haR: { x: 40, y: -200 } } })), sd = rigOf(applyPose(p, 20).nodes[Z.id])!.sd!; expect(sd.uaR ?? sd.faR).toBeUndefined(); expect(sd.uaL).toBeDefined();
  });
  it("FFD: the grid is on what shows, a first bend later leaves the frames before", () => {
    const h = kid(Z.s, Z.id, "hair_back"), r = addFfdLayer(Z.s, h, "x"), m = r.scene.mods![0]; expect(m.p.box).toBe("live"); const B = ffdParts({ ...r.scene, mods: [{ ...m, p: { ...m.p, keys: JSON.stringify([{ f: 0, pts: new Array(50).fill(0.1) }]) } as typeof m.p }] }, h, 0)!.B, T = targetBox(Z.s, h); expect((B.x1 - B.x0) * (B.y1 - B.y0)).toBeLessThan((T.x1 - T.x0) * (T.y1 - T.y0));
    const w = putFfd(applyPose(Z.s, 30), Z.id, null)!; expect(w.target).toBe(Z.id); const k = writeFfdKey(w.scene, w.id, 30, new Array(50).fill(0.1)); expect(ffdParts(applyPose(k, 20), Z.id, 20)).toBeNull(); expect(ffdParts(applyPose(k, 30), Z.id, 30)!.ls.length).toBe(1);
    const b0 = ffdParts(applyPose(k, 30), Z.id, 30)!.B, b1 = ffdParts(applyPose(k, 48), Z.id, 48)!.B; expect(b1.x0 - b0.x0).toBeGreaterThan(60);      // it goes with the body
    const two = putFfd(Z.s, Z.id, [kid(Z.s, Z.id, "arm_R"), kid(Z.s, Z.id, "hand_R")])!; expect(two.scene.mods![0].p.parts).toBe(kid(Z.s, Z.id, "hand_R"));
  });
});

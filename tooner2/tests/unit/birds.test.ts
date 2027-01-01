// 🐦 the ready birds: each stands on its own bones; it pecks with its feet planted, hops, takes off, flies at that height and lands where it stood
import { describe, expect, it } from "vitest";
import { addAnimal } from "../../src/core/animals";
import { addAnimalMove, animalClip, movesFor, turnAnimal } from "../../src/core/animalMoves";
import { addBird, BIRDS } from "../../src/core/birds";
import { applyPose, newAnim } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { settleClips } from "../../src/core/motionClipOps";
import { mclipsOf, mend } from "../../src/core/motionClips";
import { applyRigs, poseBones, rigOf } from "../../src/core/rig";
import type { Id, Scene, SceneNode } from "../../src/core/types";
const make = (id: string, k = 1) => { const r = addBird({ ...emptyScene(), anim: newAnim() }, id, 400, 800, k)!; return { s: applyRigs(r.scene), id: r.id }; };
const at = (s: Scene, f: number) => applyRigs(applyPose(s, f));
const tip = (s: Scene, id: Id, bone: string): [number, number] => { const n = s.nodes[id], r = rigOf(n)!, M = poseBones(r, 0).get(bone)!, L = r.bones.find((b) => b.id === bone)!.rest[0]!.len, p = affApply(M, L, 0); return affApply(worldAff(s, n, false), p[0], p[1]); };
const add = (q: { s: Scene; id: Id }, moves: [string, object?][]) => { let s = q.s; for (const [m, o] of moves) s = settleClips(addAnimalMove(s, q.id, m, undefined, o ?? {})!.scene, q.id); return s; };
describe("ready birds", () => {
  it("every bird: a rigged character, every part on a bone, its legs end on the ground, finite drawings", () => {
    for (const b of BIRDS) { const q = make(b.id), n = q.s.nodes[q.id] as SceneNode & { children: Id[] }, r = rigOf(n)!; expect(r.template).toBe("bird");
      for (const id of ["body", "neck", "head", "tail", "w1R", "w2R", "w1L", "w2L", "lgR", "ftR", "lgL", "ftL"]) expect(r.bones.some((z) => z.id === id), b.id + id).toBe(true);
      for (const c of n.children) expect(r.parts.some((p) => p.node === c)).toBe(true); for (const sd of ["R", "L"]) expect(Math.abs(tip(q.s, q.id, "lg" + sd)[1] - 800), b.id).toBeLessThan(b.leg[1] * 1.6 + 0.5);
      expect(JSON.stringify(Object.values(q.s.nodes).filter((z) => z.kind === "shape").map((z) => (z as { geom: unknown }).geom))).not.toMatch(/NaN|Infinity|undefined/); }
  });
  it("its own moves only: a bird does not walk, a fox does not fly", () => {
    const q = make("crow"), f = addAnimal({ ...emptyScene(), anim: newAnim() }, "fox", 0, 0)!; expect(movesFor(q.s, q.id).map((m) => m.id)).toEqual(["perch", "peck", "hop", "takeoff", "fly", "glide", "land"]);
    expect(animalClip(q.s, q.id, "walk", 0)).toBeNull(); expect(animalClip(f.scene, f.id, "fly", 0)).toBeNull(); expect(movesFor(f.scene, f.id).some((m) => m.id === "fly")).toBe(false);
    for (const b of BIRDS) for (const m of movesFor(q.s, q.id)) { const z = make(b.id), c = animalClip(z.s, z.id, m.id, 0)!; expect(c, b.id + m.id).toBeTruthy(); expect(JSON.stringify(c.keys)).not.toMatch(/NaN|null/); }
  });
  it("take off, fly, glide, land: up, forward at that height, and down again to where it stood, standing as before", () => {
    for (const b of ["sparrow", "eagle"]) { const q = make(b), s = add(q, [["takeoff"], ["fly", { loops: 6 }], ["glide", { loops: 1 }], ["land"]]), [up, fly, gl, ld] = mclipsOf(s, q.id).sort((x, y) => x.at - y.at), len = BIRDS.find((z) => z.id === b)!.len, y = (f: number) => at(s, f).nodes[q.id].t.y, x = (f: number) => at(s, f).nodes[q.id].t.x;
      expect(y(0)).toBeCloseTo(800, 3); expect(y(mend(up) - 1)).toBeLessThan(800 - len * 1.8);
      for (const f of [fly.at + 2, Math.round((fly.at + mend(fly)) / 2), mend(fly) - 1, gl.at + 10, mend(gl) - 1]) expect(Math.abs(y(f) - (800 - len * 2.4)), `${b} f${f}`).toBeLessThan(len * 0.3);      // it keeps the height
      expect(y(mend(ld) - 1)).toBeCloseTo(800, 0); const xs = [0, mend(up) - 1, mend(fly) - 1, mend(gl) - 1, mend(ld) - 1].map(x); for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1] + 5);
      const pose = rigOf(at(s, mend(ld) - 1).nodes[q.id])!.pose; for (const v of Object.values(pose)) expect(Math.abs(v)).toBeLessThan(6);      // standing again, wings folded
      for (let f = up.at; f < mend(ld) - 1; f += 3) expect(Math.abs(x(f + 3) - x(f)), `${b} no jump at ${f}`).toBeLessThan(len * 2.2); }
  });
  it("moves added one after another without lining the clips up in between: the landing still comes down to the ground", () => {
    const q = make("crow"); let s = q.s; for (const m of ["perch", "takeoff", "fly", "land", "perch"]) s = addAnimalMove(s, q.id, m)!.scene; const L = mclipsOf(s, q.id).sort((a, b) => a.at - b.at);
    expect(at(s, mend(L[2]) - 1).nodes[q.id].t.y).toBeLessThan(800 - 100); expect(at(s, mend(L[3]) - 1).nodes[q.id].t.y).toBeCloseTo(800, 0); expect(at(s, mend(L[4]) - 1).nodes[q.id].t.y).toBeCloseTo(800, 0);
  });
  it("it flaps: the wings go well up and down, a pass ends as it began, and a big bird flaps slower", () => {
    const q = make("pigeon"), s = add(q, [["fly", { loops: 3 }]]), c = mclipsOf(s, q.id)[0], w = Array.from({ length: c.len }, (_, f) => rigOf(at(s, f).nodes[q.id])!.pose.w1R ?? 0); expect(Math.max(...w) - Math.min(...w)).toBeGreaterThan(120);
    const pose = (f: number) => JSON.stringify(Object.entries(rigOf(at(s, f).nodes[q.id])!.pose).map(([k, v]) => [k, Math.round(v)]).sort()); expect(pose(c.len)).toBe(pose(0));
    const len = (b: string) => { const z = make(b); return animalClip(z.s, z.id, "fly", 0)!.len; }; expect(len("eagle")).toBeGreaterThan(len("sparrow") + 3);
  });
  it("it pecks with its feet where they were; it hops the way it looks", () => {
    const q = make("duck"), s = add(q, [["peck", { loops: 1 }]]), foot0 = tip(at(s, 0), q.id, "lgR"), beak0 = tip(at(s, 0), q.id, "head")[1]; let low = -1e9; for (let f = 0; f < 36; f++) { const z = at(s, f), p = tip(z, q.id, "lgR"); expect(Math.hypot(p[0] - foot0[0], p[1] - foot0[1]), "f" + f).toBeLessThan(1.5); low = Math.max(low, tip(z, q.id, "head")[1]); }
    expect(low).toBeGreaterThan(beak0 + 20);
    const h = make("sparrow"), a = add(h, [["hop", { loops: 3 }]]), c = mclipsOf(a, h.id)[0]; expect(at(a, mend(c) - 1).nodes[h.id].t.x).toBeGreaterThan(400 + 60); expect(Math.min(...Array.from({ length: c.len }, (_, f) => tip(at(a, f), h.id, "lgR")[1]))).toBeLessThan(800 - 4);
    const t = { s: turnAnimal(h.s, h.id), id: h.id }, b = add(t, [["hop", { loops: 3 }]]); expect(at(b, 40).nodes[h.id].t.x).toBeLessThan(400 - 60);
  });
});

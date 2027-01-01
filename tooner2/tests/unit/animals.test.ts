// 🐾 the ready animals: each is a character on its own bones; its moves are clips that loop, carry it the way it looks and leave no foot sliding
import { describe, expect, it } from "vitest";
import { addAnimal, ANIMALS, LEGS } from "../../src/core/animals";
import { addAnimalMove, ANIMAL_MOVES, moveTravel, turnAnimal } from "../../src/core/animalMoves";
import { applyPose, newAnim } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { settleClips } from "../../src/core/motionClipOps";
import { mclipsOf, mend } from "../../src/core/motionClips";
import { applyRigs, poseBones, rigOf } from "../../src/core/rig";
import type { Id, Scene, SceneNode } from "../../src/core/types";
const make = (id: string, k = 1) => { const r = addAnimal({ ...emptyScene(), anim: newAnim() }, id, 400, 800, k)!; return { s: applyRigs(r.scene), id: r.id }; };
const at = (s: Scene, f: number) => applyRigs(applyPose(s, f));
/** where a bone's far end is on the canvas */
const tip = (s: Scene, id: Id, bone: string): [number, number] => { const n = s.nodes[id], r = rigOf(n)!, M = poseBones(r, 0).get(bone)!, L = r.bones.find((b) => b.id === bone)!.rest[0]!.len, p = affApply(M, L, 0); return affApply(worldAff(s, n, false), p[0], p[1]); };
describe("ready animals", () => {
  it("every animal: a rigged character with all its bones, every part on a bone, its feet on the ground, finite drawings", () => {
    for (const a of ANIMALS) { const q = make(a.id), n = q.s.nodes[q.id] as SceneNode & { children: Id[] }, r = rigOf(n)!; expect(r.template).toBe("quadruped");
      for (const b of ["hips", "chest", "neck", "head", "earR", "earL", "tail", "tail2", "tail3", ...["R", "L"].flatMap((sd) => [...LEGS.f, ...LEGS.h].map((x) => x + sd))]) expect(r.bones.some((z) => z.id === b), a.id + " " + b).toBe(true);
      expect(n.children.length).toBeGreaterThan(20); for (const c of n.children) expect(r.parts.some((p) => p.node === c), a.id).toBe(true);
      for (const sd of ["R", "L"]) for (const e of ["ff", "hf"]) expect(Math.abs(tip(q.s, q.id, e + sd)[1] - 800), `${a.id} ${e}${sd}`).toBeLessThan(1.5);      // the paws end on the ground line
      expect(JSON.stringify(Object.values(q.s.nodes).filter((z) => z.kind === "shape").map((z) => (z as { geom: unknown }).geom))).not.toMatch(/NaN|Infinity|undefined/); }
  });
  it("walk, trot and run: one pass ends as it began, the animal goes the way it looks, and a foot on the ground does not slide", () => {
    for (const a of ["dog", "horse", "rabbit"]) for (const mv of ["walk", "trot", "run"]) { const q = make(a), m = ANIMAL_MOVES.find((z) => z.id === mv)!, r = addAnimalMove(q.s, q.id, mv, 0, { loops: 3 })!, s = settleClips(r.scene, q.id), c = mclipsOf(s, q.id)[0];
      expect(mend(c)).toBe(m.len * 3); const go = moveTravel(mv, rigOf(q.s.nodes[q.id])!); expect(go).toBeGreaterThan(20);
      const x = (f: number) => at(s, f).nodes[q.id].t.x; expect(x(m.len) - x(0)).toBeCloseTo(go, 0); expect(x(m.len * 2) - x(0)).toBeCloseTo(go * 2, 0);      // every pass carries it on
      const pose = (f: number) => JSON.stringify(Object.entries(rigOf(at(s, f).nodes[q.id])!.pose).map(([k, v]) => [k, Math.round(v * 10) / 10]).sort()); expect(pose(m.len)).toBe(pose(0));
      // the near back foot while it stands (the first part of the pass): it stays within a few units of where it came down
      const f1 = Math.max(1, Math.floor(m.len * (mv === "run" ? 0.3 : mv === "trot" ? 0.45 : 0.55))), p0 = tip(at(s, 0), q.id, "hfR")[0], p1 = tip(at(s, f1), q.id, "hfR")[0]; expect(Math.abs(p1 - p0), `${a} ${mv}`).toBeLessThan(go * 0.12);
      const lifted = Math.min(...Array.from({ length: m.len }, (_, f) => tip(at(s, f), q.id, "hfR")[1])); expect(800 - lifted, `${a} ${mv} lifts its paw`).toBeGreaterThan(3); }
  });
  it("it sits and lies down with the paws on the ground, and the next move carries on from where it stopped", () => {
    const q = make("fox"); let s = addAnimalMove(q.s, q.id, "walk", undefined, { loops: 2 })!.scene; s = addAnimalMove(s, q.id, "sit")!.scene; s = settleClips(addAnimalMove(s, q.id, "walk", undefined, { loops: 1 })!.scene, q.id);
    const [w1, st, w2] = mclipsOf(s, q.id).sort((a, b) => a.at - b.at); expect(st.at).toBe(mend(w1)); expect(w2.at).toBe(mend(st));
    const xEnd = at(s, mend(w1) - 1).nodes[q.id].t.x, xSit = at(s, mend(st) - 1).nodes[q.id].t.x; expect(Math.abs(xSit - xEnd)).toBeLessThan(3); expect(at(s, mend(w2) - 1).nodes[q.id].t.x).toBeGreaterThan(xSit + 20);      // it does not jump back to the start
    const up = at(s, 0), sat = at(s, mend(st) - 1), hipY = (z: Scene) => tip(z, q.id, "tail")[1]; expect(hipY(sat)).toBeGreaterThan(hipY(up) + 10);      // the rump is down
    for (const e of ["ffR", "hfR"]) expect(tip(sat, q.id, e)[1]).toBeLessThan(800 + 14);
    const l = make("cow"), ls = settleClips(addAnimalMove(l.s, l.id, "lie")!.scene, l.id), down = at(ls, 59); expect(tip(down, l.id, "neck")[1]).toBeGreaterThan(tip(at(ls, 0), l.id, "neck")[1] + 30);
  });
  it("turned round it walks the other way; a turn at a frame holds from there on", () => {
    const q = make("deer"), t = turnAnimal(q.s, q.id); expect(t.nodes[q.id].t.sx).toBe(-1); const s = settleClips(addAnimalMove(t, q.id, "trot", 0, { loops: 2 })!.scene, q.id); expect(at(s, 20).nodes[q.id].t.x).toBeLessThan(at(s, 0).nodes[q.id].t.x - 20);
    let b = settleClips(addAnimalMove(q.s, q.id, "walk", 0, { loops: 2 })!.scene, q.id); const e = mend(mclipsOf(b, q.id)[0]); b = turnAnimal(b, q.id, e); b = settleClips(addAnimalMove(b, q.id, "walk", undefined, { loops: 2 })!.scene, q.id);
    expect(at(b, e - 1).nodes[q.id].t.sx).toBe(1); expect(at(b, e).nodes[q.id].t.sx).toBe(-1); expect(at(b, 10).nodes[q.id].t.sx).toBe(1);
    const x = (f: number) => at(b, f).nodes[q.id].t.x; expect(x(e - 1)).toBeGreaterThan(x(0) + 20); expect(x(e * 2 - 1)).toBeLessThan(x(e) - 20); expect(Math.abs(x(e * 2 - 1) - x(0))).toBeLessThan(12);      // there and back
  });
  it("every move of every animal gives finite keys; a bigger animal steps further", () => {
    for (const a of ANIMALS) for (const m of ANIMAL_MOVES.filter((z) => !z.k)) { const q = make(a.id), r = addAnimalMove(q.s, q.id, m.id)!; expect(r, a.id + m.id).toBeTruthy(); expect(JSON.stringify(r.clip.keys)).not.toMatch(/NaN|null/); expect(Object.keys(r.clip.keys).length).toBeGreaterThan(1); }
    const one = make("dog", 1), two = make("dog", 2), go = (z: { s: Scene; id: Id }) => addAnimalMove(z.s, z.id, "walk")!.clip.keys["t.x"][1].v as number; expect(go(two)).toBeCloseTo(go(one) * 2, 1);
  });
});

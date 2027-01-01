// 🦋 the ready insects, fish and the snake: on their own bones, their own moves; wings beat, feet do not slide, the snake follows its own track
import { describe, expect, it } from "vitest";
import { addAnimalMove, movesFor } from "../../src/core/animalMoves";
import { applyPose, newAnim } from "../../src/core/anim";
import { addCritter, CRITTERS } from "../../src/core/critters";
import { emptyScene } from "../../src/core/doc";
import { affApply, worldAff } from "../../src/core/geom";
import { mclipsOf, mend } from "../../src/core/motionClips";
import { applyRigs, poseBones, rigOf } from "../../src/core/rig";
import type { Id, Scene, SceneNode } from "../../src/core/types";
const make = (id: string) => { const r = addCritter({ ...emptyScene(), anim: newAnim() }, id, 400, 800)!; return { s: applyRigs(r.scene), id: r.id }; };
const at = (s: Scene, f: number) => applyRigs(applyPose(s, f));
const end = (s: Scene, id: Id, bone: string, far = true): [number, number] => { const n = s.nodes[id], r = rigOf(n)!, p = affApply(poseBones(r, 0).get(bone)!, far ? r.bones.find((b) => b.id === bone)!.rest[0]!.len : 0, 0); return affApply(worldAff(s, n, false), p[0], p[1]); };
describe("ready insects, fish, snake", () => {
  it("each is a rigged character, every part on a bone; every move of its own gives finite keys", () => {
    for (const c of CRITTERS) { const q = make(c.id), n = q.s.nodes[q.id] as SceneNode & { children: Id[] }, r = rigOf(n)!, M = movesFor(q.s, q.id); for (const k of n.children) expect(r.parts.some((p) => p.node === k)).toBe(true);
      if (c.k === "insect") for (const sd of ["R", "L"]) for (const i of [0, 1, 2]) expect(end(q.s, q.id, `k${i}${sd}`)[1], c.id).toBeCloseTo(800, 1);
      expect(M.length, c.id).toBe(c.k !== "insect" ? 3 : c.wing ? 6 : 2); expect(M.every((m) => m.k === c.k)).toBe(true);
      for (const m of M) expect(JSON.stringify(addAnimalMove(q.s, q.id, m.id)!.clip.keys), c.id + m.id).not.toMatch(/NaN|null/);
      expect(JSON.stringify(Object.values(q.s.nodes).filter((z) => z.kind === "shape").map((z) => (z as { geom: unknown }).geom))).not.toMatch(/NaN|Infinity|undefined/); }
  });
  it("wings beat also when a beat is two frames long; it takes off, flies, and lands where it stood with folded wings", () => {
    for (const a of ["butterfly", "bee"]) { const q = make(a), c = CRITTERS.find((z) => z.id === a)!; let s = q.s; for (const m of ["takeoff", "fly", "hover", "land"]) s = addAnimalMove(s, q.id, m)!.scene; const L = mclipsOf(s, q.id).sort((x, y) => x.at - y.at);
      const w = Array.from({ length: 10 }, (_, f) => rigOf(at(s, L[1].at + 10 + f).nodes[q.id])!.pose.wgR); expect(Math.max(...w) - Math.min(...w), a).toBeGreaterThan(70);
      const T = (f: number) => at(s, f).nodes[q.id].t; expect(T(mend(L[1]) - 1).y).toBeLessThan(800 - c.len * 2); expect(T(mend(L[1]) - 1).x).toBeGreaterThan(T(L[1].at).x + 50); expect(Math.abs(T(mend(L[2]) - 1).x - T(L[2].at + 8).x)).toBeLessThan(3);
      expect(T(mend(L[3]) - 1).y).toBeCloseTo(800, 0); expect(Math.abs(rigOf(at(s, mend(L[3]) - 1).nodes[q.id])!.pose.wgR)).toBeLessThan(6); }
  });
  it("an ant's standing foot stays nearly in place while it crawls", () => {
    const q = make("ant"), s = addAnimalMove(q.s, q.id, "crawl")!.scene, go = at(s, 12).nodes[q.id].t.x - 400; expect(go).toBeGreaterThan(5);
    const a = end(at(s, 1), q.id, "k1L")[0], b = end(at(s, 5), q.id, "k1L")[0], a2 = end(at(s, 1), q.id, "k0R")[0], b2 = end(at(s, 5), q.id, "k0R")[0]; expect(Math.min(Math.abs(b - a), Math.abs(b2 - a2))).toBeLessThan(go * 0.25);
  });
  it("the snake slithers in its own track, and a pass ends as it began; a dart runs out", () => {
    const q = make("snake"), s = addAnimalMove(q.s, q.id, "slither", 0, { loops: 2 })!.scene, pc = 180 / 10;      // one piece = 1/6 of a wave = 4 frames
    for (const f of [0, 8]) for (const i of [1, 3, 5]) { const p = end(at(s, f), q.id, "s" + (i + 1), false), z = end(at(s, f + 4), q.id, "s" + i, false); expect(Math.hypot(p[0] - z[0], p[1] - z[1]), `f${f} piece ${i}`).toBeLessThan(pc * 0.3); }
    const r = (f: number) => JSON.stringify(Object.values(rigOf(at(s, f).nodes[q.id])!.pose).map((v) => Math.round(v))); expect(r(24)).toBe(r(0));
    const g = make("goldfish"), d = addAnimalMove(g.s, g.id, "dart")!.scene, x = (f: number) => at(d, f).nodes[g.id].t.x; expect(x(4) - x(0)).toBeGreaterThan((x(23) - x(19)) * 4);
  });
});

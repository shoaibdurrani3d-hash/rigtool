// 🕹 Motion Pilot: the six ready samples, what is seen while recording = what is kept, and Blend with current motion = the takes add up (as
// Cartoon Animator's multi-layer recording: a fish swims its way, a second take makes it smaller)
import { describe, expect, it } from "vitest";
import { applyPose, newAnim, readVal, valueAt } from "../../src/core/anim";
import { emptyScene } from "../../src/core/doc";
import { mclipsOf } from "../../src/core/motionClips";
import { PROP_MOTIONS } from "../../src/core/objAnims";
import { PILOT_SAMPLES, sampleOpts } from "../../src/core/pilotArt";
import { finishSession, partsNamed, pilotPath, showSession, startSession, stepSession, type PSource } from "../../src/core/pilotRun";
import type { Scene } from "../../src/core/types";

const src = (id: string | null | undefined): PSource => { const a = PROP_MOTIONS.find((q) => q.id === id); return a ? { kind: "anim", anim: a } : null; };
const scene = (): Scene => ({ ...emptyScene(), anim: { ...newAnim(), frames: 120 } });
const OBJ = PILOT_SAMPLES.filter((q) => q.id !== "walk"), of = (id: string) => { const q = PILOT_SAMPLES.find((z) => z.id === id)!, m = q.make!(scene()), k = sampleOpts(q, m.ids); return { ...m, ...k, src: src(k.o.mId) }; };
const way = (x: number, y: number) => (i: number) => ({ x: x + i * 8, y: y - i * 3, click: i === 3 });
describe("Motion Pilot samples", () => {
  it("every sample makes its art, its motion exists and finds the parts it moves", () => {
    expect(PILOT_SAMPLES.map((q) => q.id)).toEqual(["walk", "phoenix", "plane", "butterflies", "fish", "car"]);
    for (const q of OBJ) { const m = of(q.id); expect(m.ids.length, q.id).toBe(q.id === "butterflies" ? 7 : 1); if (!m.o.mId) continue; const a = PROP_MOTIONS.find((z) => z.id === m.o.mId); expect(a, q.id).toBeTruthy();
      expect(Object.keys(a!.kids ?? {}).some((n) => partsNamed(m.scene, m.ids[0], n).length), q.id).toBe(true); }
  });
  it("what is seen while recording is what is played back: the object moves AND its parts move", () => {
    for (const q of OBJ) { const m = of(q.id), n0 = m.scene.nodes[m.ids[0]].t, p = way(n0.x, n0.y), S = startSession(m.scene, m.ids, m.o, m.set, m.src, [n0.x, n0.y]); const live: Scene[] = [];
      for (let i = 0; i < 40; i++) { stepSession(S, p(i), true); live.push(showSession(S, m.scene, i)); }
      const done = finishSession(S, m.scene, 0).scene;
      for (const i of [10, 25, 39]) { const a = applyPose(done, i).nodes[m.ids[0]].t, b = live[i].nodes[m.ids[0]].t; expect(Math.abs(a.x - b.x), q.id).toBeLessThan(2); expect(Math.abs(a.y - b.y), q.id).toBeLessThan(2); expect(Math.abs(a.rot - b.rot), q.id).toBeLessThan(1); }
      expect(live[39].nodes[m.ids[0]].t.x - n0.x, q.id).toBeGreaterThan(60); }
  });
  it("Blend with current motion: the second take is added, the first stays; off = replaced", () => {
    const m = of("fish"), id = m.ids[0], n0 = m.scene.nodes[id].t, one = pilotPath(m.scene, m.ids, m.o, m.set, m.src, 0, 60, way(n0.x, n0.y)).scene, T1 = one.anim!.tracks[id];
    const o2 = { ...m.o, move: false, faceOn: false, motion: false, wr: false, scale: true, sw: 2, swAx: "-x" as const, uni: true }, p2 = (i: number) => ({ x: 900 + i * 6, y: 400, click: false });
    const both = pilotPath(one, m.ids, o2, { ...m.set, blend: true, lazy: 0 }, null, 0, 60, p2).scene, T2 = both.anim!.tracks[id];
    expect(T2["t.x"]).toBe(T1["t.x"]); expect(T2["t.y"]).toBe(T1["t.y"]); expect(T2["t.rot"]).toBe(T1["t.rot"]); expect(mclipsOf(both, id).length).toBe(1);
    expect(Number(valueAt(T2["t.sx"], 59))).toBeLessThan(n0.sx * 0.7); expect(Number(valueAt(T2["t.sx"], 0))).toBeCloseTo(n0.sx, 2);
    // a move on top of a move adds up
    const o3 = { ...m.o, faceOn: false, motion: false, wr: false }, up = pilotPath(one, m.ids, o3, { ...m.set, blend: true, lazy: 0 }, null, 0, 60, (i) => ({ x: 900, y: 400 - i * 2, click: false })).scene.anim!.tracks[id];
    expect(up["t.x"]).toBe(T1["t.x"]); for (const f of [20, 59]) expect(Math.abs(Number(valueAt(up["t.y"], f)) - (Number(valueAt(T1["t.y"], f)) - f * 2))).toBeLessThan(3);
    const off = pilotPath(one, m.ids, o2, { ...m.set, blend: false, lazy: 0 }, null, 0, 60, p2).scene; expect(mclipsOf(off, id).length).toBe(0); expect(Math.abs(Number(valueAt(off.anim!.tracks[id]["t.x"], 59)) - n0.x)).toBeLessThan(2);
  });
  it("a click starts the wings of the phoenix", () => {
    const m = of("phoenix"), id = m.ids[0], n0 = m.scene.nodes[id].t, wing = partsNamed(m.scene, id, "Wing near")[0], s = pilotPath(m.scene, m.ids, m.o, m.set, m.src, 0, 60, way(n0.x, n0.y)).scene, at = (f: number) => { const q = applyPose(s, f); return ["t.rot", "t.sy"].map((p) => Number(readVal(q, wing, p))).join(); };
    expect(at(1)).toBe(at(2)); expect(new Set([8, 12, 16, 20, 24].map(at)).size).toBeGreaterThan(3);
  });
});

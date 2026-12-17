// MP-1 Motion Pilot on real art: Ben (rigged) walks under a drawn mouse path (Walk by mouse movement, Flip), free-bone Ben, the Spring
// Library's butterflies as a flock, a plain object with an FFD clip. Each take = one "🕹 Pilot take" clip that plays back what was piloted.
import { describe, expect, it } from "vitest";
import { emptyScene, groupNodes } from "../../src/core/doc";
import { applyPose, getProp, newAnim, poseNode } from "../../src/core/anim";
import type { Scene } from "../../src/core/types";
import { addLayeredCharacter } from "../../src/modes/charExamples";
import LIB from "../../src/data/stickrigLib.json";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { rigOf } from "../../src/core/rig";
import { boneMap } from "../../src/core/boneMap";
import { ends } from "../../src/core/motion3d";
import { affApply, worldAff } from "../../src/core/geom";
import { mclipsOf, mend } from "../../src/core/motionClips";
import { PILOT_DEFAULT, PUPPET_DEFAULT, type PIn } from "../../src/core/pilot";
import { pilotPath, pilotTarget, type PSource } from "../../src/core/pilotRun";
import { SPRING_SAMPLES, addSpringSample } from "../../src/core/springSamples";
import { svgPartGroups } from "../../src/core/charImport";
import { makeBoneChar } from "../../src/core/boneChar";
import { humanBones } from "../../src/core/fbHuman";
import { LAYERED_CHARACTER_SVG } from "../../src/data/layeredCharacter";
import { ffdLayersOf } from "../../src/core/deform";
import { CHAR_EXAMPLES } from "../../src/modes/charExamples";

const L3 = toLib3D(LIB as unknown as MotionLib), WALK: PSource = { kind: "lib", src: { kind: "lib", anim: L3.anims.find((q) => q.id === "walk")! }, id: "walk", name: "Walk" };
const ben = () => { let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const a = addLayeredCharacter(s); s = a.scene; s = { ...s, nodes: { ...s.nodes, [a.id]: { ...s.nodes[a.id], t: { ...s.nodes[a.id].t, x: 500 } } } }; return { s: applyPose(s, 0), id: a.id }; };
const path = (f: (i: number) => [number, number]) => (i: number): PIn => { const [x, y] = f(i); return { x, y, wheel: 0, click: false }; };
const feet = (s: Scene, id: string, f: number) => { const n = poseNode(s, s.nodes[id], f), r = rigOf(applyPose(s, f).nodes[id])!, bm = boneMap(r), e = ends(r, [bm.shR!, bm.shL!]), W = worldAff(s, n, false); return [affApply(W, ...e.view[bm.shR!]), affApply(W, ...e.view[bm.shL!])]; };

describe("MP-1 pilot sessions on real characters", () => {
  it("what the selection pilots: a part of Ben = Ben (rig), a free-bone character, any other object", () => {
    const { s, id } = ben(), part = Object.values(s.nodes).find((n) => n.parent && n.parent !== id && n.kind === "shape")!;
    expect(pilotTarget(s, part.id)).toEqual({ id, kind: "rig" }); expect(pilotTarget(s, undefined)).toBeNull();
  });
  it("Ben walks under the cursor: one take clip, X follows the mouse (Y stays on the floor), the walk's frames follow the travel, he turns (view -90) when it comes back", () => {
    const { s, id } = ben(), y0 = s.nodes[id].t.y, o = { ...PILOT_DEFAULT, moveY: false, face: "flip" as const, motion: true }, set = { ...PUPPET_DEFAULT, lazy: 20, opt: "off" as const };
    const go = (i: number): [number, number] => [800 + (i < 60 ? i * 8 : (120 - i) * 8), 300 + Math.sin(i / 5) * 80];
    const r = pilotPath(s, [id], o, set, WALK, 0, 110, path(go)), t = r.scene, c = mclipsOf(t, id)[0];
    expect(r.clips.length).toBe(1); expect(c.name).toBe("🕹 Pilot take 1"); expect(c.at).toBe(0); expect(mend(c)).toBe(110);
    expect(Object.keys(c.keys).some((p) => p.startsWith("rig.r."))).toBe(true);      // the walk's bones are in the take
    const at = (f: number) => poseNode(t, t.nodes[id], f);
    expect(at(0).t.x).toBeCloseTo(500, 0); expect(at(60).t.x).toBeGreaterThan(500 + 380); expect(at(60).t.y).toBeCloseTo(y0, 3);
    expect(Number(rigOf(at(40))!.view)).toBe(90); expect(Number(rigOf(at(100))!.view)).toBe(-90);
    expect(at(109).t.x).toBeLessThan(at(70).t.x - 200);
    // the standing foot stays planted while he walks (the body follows the walk's own steps, its frames keep up with the mouse)
    const F = Array.from({ length: 41 }, (_, i) => feet(t, id, 15 + i)), floor = Math.max(...F.flatMap((q) => [q[0][1], q[1][1]]));
    let worst = 0, n = 0; for (let i = 0; i < 40; i++) for (const k of [0, 1]) if (F[i][k][1] > floor - 1.5 && F[i + 1][k][1] > floor - 1.5) { n++; worst = Math.max(worst, Math.abs(F[i + 1][k][0] - F[i][k][0])); }
    expect(n).toBeGreaterThan(15); expect(worst).toBeLessThan(3);      // a foot flat on the floor does not slide
    // a still mouse: the walk eases back to the pose he had
    const r2 = pilotPath(s, [id], o, set, WALK, 0, 60, path((i) => [800 + Math.min(i, 20) * 8, 300])), t2 = r2.scene, ps = Object.keys(mclipsOf(t2, id)[0].keys).filter((p) => /^rig\.[rf]\./.test(p));
    expect(ps.length).toBeGreaterThan(5); const end = poseNode(t2, t2.nodes[id], 59);
    expect(Math.max(...ps.map((p) => Math.abs(Number(getProp(end, p)) - Number(getProp(s.nodes[id], p) ?? 0))))).toBeLessThan(8);
  });
  it("Blend with current motion off: the take replaces what was under it; on: a second take is added (two clips)", () => {
    const { s, id } = ben(), o = { ...PILOT_DEFAULT, moveY: false }, p = path((i) => [800 + i * 5, 300]);
    const a = pilotPath(s, [id], o, PUPPET_DEFAULT, null, 0, 40, p).scene, b = pilotPath(a, [id], o, PUPPET_DEFAULT, null, 20, 40, p).scene;
    expect(mclipsOf(b, id).map((c) => c.name)).toEqual(["🕹 Pilot take 1", "🕹 Pilot take 2"]);
    const c = pilotPath(a, [id], o, { ...PUPPET_DEFAULT, blend: false }, null, 20, 40, p).scene; expect(mclipsOf(c, id).map((q) => mend(q))).toEqual([20, 60]);
  });
  it("free-bone Ben walks with Flip (mirrored by his size) and his bones turn", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const r = svgPartGroups(s, LAYERED_CHARACTER_SVG, 500, 1000, 700); s = r.scene;
    const g = groupNodes(s, r.ids, "Ben (free bones)"); s = humanBones(makeBoneChar(g.scene, g.id!), g.id!).scene; const id = g.id!;
    const out = pilotPath(applyPose(s, 0), [id], { ...PILOT_DEFAULT, moveY: false, face: "flip", motion: true }, { ...PUPPET_DEFAULT, lazy: 10 }, WALK, 0, 80, path((i) => [900 + (i < 40 ? i : 80 - i) * 10, 400])).scene;
    const c = mclipsOf(out, id)[0]; expect(c.fb).toBe(1); expect(Object.keys(c.keys).some((p) => p.startsWith("@mod:"))).toBe(true);
    expect(poseNode(out, out.nodes[id], 30).t.sx).toBeGreaterThan(0); expect(poseNode(out, out.nodes[id], 75).t.sx).toBeLessThan(0);
  });
  it("Flock: five butterflies follow the leader's path, each its own take, Uniform = each 6 frames behind the one before", () => {
    let s: Scene = { ...emptyScene(), anim: { ...newAnim(), frames: 200 } }; const bf = SPRING_SAMPLES.find((q) => q.id === "butterfly")!, ids: string[] = [];
    for (let i = 0; i < 5; i++) { const r = addSpringSample(s, bf, 300 + i * 120, 500 + (i % 2) * 60, 0.5); s = r.scene; ids.push(r.id); }
    const o = { ...PILOT_DEFAULT, rot: true, rotLimit: 45, face: "off" as const, wY: true, wY0: -12, wY1: 12, wLen: 10, flock: true, leader: ids[0], members: ids.slice(1), delay: "uniform" as const, delayF: 6 };
    const lead = (i: number): [number, number] => [300 + i * 9, 500 - Math.sin(i / 8) * 150];
    const out = pilotPath(applyPose(s, 0), ids, o, { ...PUPPET_DEFAULT, lazy: 0 }, null, 0, 90, path(lead)).scene;
    expect(ids.map((id) => mclipsOf(out, id).length)).toEqual([1, 1, 1, 1, 1]);
    const X = (id: string, f: number) => poseNode(out, out.nodes[id], f).t.x;
    // follower k at frame f is where the leader was at f - 6k (plus its own start offset)
    for (const k of [1, 2, 4]) expect(X(ids[k], 70) - (300 + k * 120)).toBeCloseTo(X(ids[0], 70 - 6 * k) - 300, 0);
    expect(Math.abs(poseNode(out, out.nodes[ids[0]], 40).t.rot)).toBeGreaterThan(5);      // they bank into the curves
  });
  it("a plain object takes an FFD clip the same way: its frames follow the mouse onto a new FFD layer", () => {
    const { s, id } = ben(), o = { ...PILOT_DEFAULT, motion: true, mKind: "ffd" as const, mId: "breathe", mBlend: false };
    const out = pilotPath(s, [id], o, PUPPET_DEFAULT, { kind: "ffd", id: "breathe" }, 0, 30, path((i) => [800 + i * 6, 300])).scene;
    const L = ffdLayersOf(out, id); expect(L.length).toBe(1); expect(L[0].name).toContain("🕹");
  });
  it("example 35: Ben's walk take + five butterflies' flock takes", () => {
    const ex = CHAR_EXAMPLES.find((q) => q.id === "pilot")!, r = ex.make(), s = r.scene, all = mclipsOf(s);
    expect(all.filter((c) => c.src.kind === "pilot").length).toBe(6); expect(mclipsOf(s, r.select).length).toBe(1);
    const b = poseNode(s, s.nodes[r.select], 60).t.x, e = poseNode(s, s.nodes[r.select], 139).t.x; expect(e).toBeLessThan(b - 100);      // he walked back
    expect(Number(rigOf(applyPose(s, 30).nodes[r.select])!.view)).toBe(90); expect(Number(rigOf(applyPose(s, 120).nodes[r.select])!.view)).toBe(-90);
  });
});

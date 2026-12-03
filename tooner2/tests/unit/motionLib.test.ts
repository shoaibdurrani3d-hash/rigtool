// The imported Tooner Studio library on a Tooner 2 person: every pose's limbs point where the old StickRig solver puts them (front
// poses seen from the front, side poses seen from the side), poses stand on the ground, animations write keys and travel.
import { describe, expect, it } from "vitest";
// @ts-ignore (node modules: the app has no node types)
import * as fs from "fs";
// @ts-ignore
import * as path from "path";
// @ts-ignore
import * as vm from "vm";
declare const __dirname: string;
import { emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { boneAngle, boneTip, poseBones, restAt, rigOf, setRig } from "../../src/core/rig";
import { applyLibAnim, applyLibPose, canUseLibrary, capturePose, keyPoseBehaved, libPoseRig, myPoseRig, type MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";

const lib = LIB as unknown as MotionLib;
const SR = (() => { const ctx: Record<string, unknown> = { console }; vm.createContext(ctx); for (const f of ["core.js", "poses.js", "anims.js", "library.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "..", "..", "src", f), "utf8"), ctx); return ctx.SR as { solve: (p: unknown, P: unknown) => { pts: Record<string, [number, number]> }; CHAR_TYPES: Record<string, unknown> }; })();
const make = () => addStickPerson(emptyScene(), 960, 900, 300);
const ang = (a: [number, number], b: [number, number]) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
const diff = (x: number, y: number) => Math.abs((((x - y) % 360) + 540) % 360 - 180);

describe("Tooner Studio library on a Tooner 2 person", () => {
  it("has 665 poses and 164 animations", () => { expect(lib.poses.length).toBe(665); expect(lib.anims.length).toBe(164); });
  it("every pose's limbs point where StickRig's solver puts them (in the pose's own view)", () => {
    const { scene, id } = make(), r0 = rigOf(scene.nodes[id])!; expect(canUseLibrary(r0)).toBe(true);
    const pairs: [string, string, string][] = [["uaR", "elbowR", "chest"], ["uaL", "elbowL", "chest"], ["faR", "handR", "elbowR"], ["faL", "handL", "elbowL"], ["thR", "kneeR", "hip"], ["thL", "kneeL", "hip"], ["shR", "ankleR", "kneeR"], ["shL", "ankleL", "kneeL"], ["chest", "chest", "hip"]];
    let worst = 0, who = "";
    for (const p of lib.poses.filter((q) => !q.sq)) {      // (squash & stretch poses scale the figure: their angles bend on purpose)
      const sl = p.v === "f" ? 0 : 90, r = { ...libPoseRig(r0, p), view: sl }, M = poseBones(r, sl), pts = SR.solve(p, SR.CHAR_TYPES.man).pts;
      for (const [b, to, from] of pairs) { const d = diff(boneAngle(M.get(b)!), ang(pts[from], pts[to])); if (d > worst) { worst = d; who = `${p.id} ${b}`; } }
    }
    expect(worst, "worst: " + who).toBeLessThan(0.5);
  });
  it("a crouch / kneel stands on the ground (lowest point on the feet line)", () => {
    const { scene, id } = make(), r0 = rigOf(scene.nodes[id])!;
    for (const pid of ["tiptoe", "relaxed", ...lib.poses.filter((q) => /kneel|crouch|squat/i.test(q.n)).slice(0, 4).map((q) => q.id)]) {
      const p = lib.poses.find((q) => q.id === pid)!, sl = p.v === "f" ? 0 : 90, r = libPoseRig(r0, p), M = poseBones(r, sl);
      let low = -Infinity; for (const b of r.bones) { const m = M.get(b.id)!; low = Math.max(low, m[5], boneTip(m, restAt(b, sl).len)[1]); }
      expect(Math.abs(low), pid).toBeLessThan(4);
    }
  });
  it("a side pose reads from the front too (two angles): a side run seen from the front has no sideways arms", () => {
    const { scene, id } = make(), s = applyLibPose(scene, id, lib.anims.find((a) => a.id === "run")!.keys[0][1]), r = rigOf(s.nodes[id])!;
    expect(Object.values(r.pose).every((v) => Math.abs(v) < 1e-9)).toBe(true); expect(Math.abs(r.fw!.thR)).toBeGreaterThan(5);
  });
  it("an animation writes keys for every key pose, loops, and walks forward from the side", () => {
    const { scene, id } = make(); let s = setRig({ ...scene, anim: { fps: 24, frames: 10, tracks: {} } }, id, (r) => ({ ...r, view: 90 }));
    const walk = lib.anims.find((a) => a.id === "walk")!, r = applyLibAnim(s, id, walk, { start: 0, loops: 2 }); s = r.scene;
    const tr = s.anim!.tracks[id];
    expect(r.end).toBe(48); expect(s.anim!.frames).toBe(48);
    expect(tr["rig.f.thR"].length).toBe(walk.keys.length * 2 - 1);
    const tx = tr["t.x"]; expect(tx.length).toBe(3); expect((tx[2].v as number) - (tx[0].v as number)).toBeGreaterThan(50);
  });
  it("exaggerate, mirror and body-part groups (as in Tooner for Blender)", () => {
    const { scene, id } = make(), r0 = rigOf(scene.nodes[id])!, p = lib.poses.find((q) => q.id === "contrapposto")!;
    const a = libPoseRig(r0, p), x2 = libPoseRig(r0, p, { exaggerate: 2 }), m = libPoseRig(r0, p, { mirror: true }), arms = libPoseRig({ ...r0, pose: { thR: 33 } }, p, { groups: ["arms"] });
    expect(x2.pose.uaR).toBeCloseTo(a.pose.uaR * 2, 6);
    expect(m.pose.uaR).toBeCloseTo(-a.pose.uaL, 6); expect(m.pose.thL).toBeCloseTo(-a.pose.thR, 6);
    expect(arms.pose.uaR).toBeCloseTo(a.pose.uaR, 6); expect(arms.pose.thR).toBe(33);      // legs kept
  });
  it("my poses: capture a character's pose, apply it back", () => {
    const { scene, id } = make(), r0 = rigOf(scene.nodes[id])!, posed = { ...r0, pose: { uaR: 40 }, fw: { thL: 25 }, root: { x: 3, y: 9 } };
    const mine = { id: "m1", n: "Mine 1", cat: "Mine" as const, native: capturePose(posed) }, back = myPoseRig(r0, mine);
    expect(back.pose.uaR).toBe(40); expect(back.fw!.thL).toBe(25); expect(back.root).toEqual({ x: 3, y: 9 });
  });
  it("in-betweens: hold (breaks), anticipation, overlap (hands arrive later), snappy / stepped curves", () => {
    const { scene, id } = make(); let s = { ...scene, anim: { fps: 24, frames: 60, tracks: {} } } as typeof scene;
    const r0 = rigOf(s.nodes[id])!, A = libPoseRig(r0, lib.poses.find((q) => q.id === "relaxed")!), B = libPoseRig(r0, lib.poses.find((q) => q.id === "woo")!);
    s = keyPoseBehaved(s, id, A, 0); s = keyPoseBehaved(s, id, B, 20, { style: "snappy", amount: 0.5, hold: 0.25, anticipate: 0.5, overlap: 1 });
    const t = s.anim!.tracks[id]["rig.r.uaR"], fs = t.map((k) => k.f);
    expect(fs).toContain(5);      // hold: the old pose holds 25% of the gap
    const ant = t.find((k) => k.f === 10)!; expect(Math.sign((ant.v as number) - (t[0].v as number))).toBe(-Math.sign((B.pose.uaR ?? 0) - (t[0].v as number)));      // wind-up the other way
    expect(fs).toContain(21);      // upper arm: depth 1 -> 1 frame later
    expect(s.anim!.tracks[id]["rig.r.haR"].map((k) => k.f)).toContain(23);      // hand: depth 3
    expect(t.find((k) => k.f === 10)!.fx?.k).toBe("overshoot");      // the move into the pose is snappy
    s = keyPoseBehaved(s, id, A, 40, { style: "stepped", amount: 0.5, hold: 0, anticipate: 0, overlap: 0 });
    expect(s.anim!.tracks[id]["rig.r.uaR"].find((k) => k.f === 21)!.o).toBe("hold");
  });
});

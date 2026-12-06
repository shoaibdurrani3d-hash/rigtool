// V5 3D Motion -> 2D (TOONER2_FEATURE_PLAN.md section 9 "V5 plan"): the projection is the character's view, flip / back character,
// root motion driven by the standing foot (no sliding), ground offset = crouch with the feet on the ground, Z depth = size, camera
// tracking, blend in; a BVH file read, its joints mapped by name, its turn -> the view (smoothed unless Lock to hip), legs -> two angles.
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, applyPose, CAMK, valueAt } from "../../src/core/anim";
import { boneTip, poseBones, restAt, rigOf, viewRig, viewSide, withPins, counterparts } from "../../src/core/rig";
import { addStickPerson } from "../../src/core/stickPerson";
import { affApply, worldAff } from "../../src/core/geom";
import { applyMotion3D, bvhToClip, M3_DEFAULT, type M3Opts, type M3Source } from "../../src/core/motion3d";
import type { LibAnim, MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";
import type { Id, Scene } from "../../src/core/types";

const lib = LIB as unknown as MotionLib, anim = (id: string): M3Source => ({ kind: "lib", anim: lib.anims.find((a) => a.id === id) as LibAnim });
const make = () => { const r = addStickPerson({ ...emptyScene(), anim: { ...newAnim(), frames: 48 } }, 960, 900, 300); return { s: r.scene, id: r.id }; };
const O = (p: Partial<M3Opts>): M3Opts => ({ ...M3_DEFAULT, blend: 0, ...p });
const track = (s: Scene, id: Id, p: string) => s.anim!.tracks[id]?.[p] ?? [];
// the ankles on screen (world) at frame f
function ankles(s: Scene, id: Id, f: number): Record<string, [number, number]> {
  const sf = applyPose(s, f), r = rigOf(sf.nodes[id])!, { a, mirror } = viewSide(r.view), cp = counterparts(r), M = poseBones(withPins(viewRig(r), a), a), W = worldAff(sf, sf.nodes[id], false), out: Record<string, [number, number]> = {};
  for (const sh of ["shR", "shL"]) { const t = mirror ? cp.get(sh)! : sh, b = r.bones.find((q) => q.id === t)!, p = boneTip(M.get(t)!, restAt(b, a).len); out[sh] = affApply(W, mirror ? -p[0] : p[0], p[1]) as [number, number]; }
  return out;
}
// a little BVH: Y up, facing +Z (its left at +X); hips yaw / left leg swing / hips height per frame
function bvh(n: number, yaw: (f: number) => number, legL: (f: number) => number = () => 0, legR: (f: number) => number = () => 0) {
  const J = (name: string, off: string, body: string, ch = "CHANNELS 3 Zrotation Xrotation Yrotation") => `JOINT ${name}\n{\nOFFSET ${off}\n${ch}\n${body}}\n`;
  const end = (off: string) => `End Site\n{\nOFFSET ${off}\n}\n`;
  const arm = (sd: string, x: number) => J(`${sd}Shoulder`, `${x * 6} 12 0`, J(`${sd}Arm`, `${x * 10} 0 0`, J(`${sd}ForeArm`, "0 -28 0", J(`${sd}Hand`, "0 -25 0", end("0 -8 0")))));
  const leg = (sd: string, x: number) => J(`${sd}UpLeg`, `${x * 9} -2 0`, J(`${sd}Leg`, "0 -42 0", J(`${sd}Foot`, "0 -42 0", J(`${sd}ToeBase`, "0 -4 12", end("0 0 6")))));
  const h = `HIERARCHY\nROOT Hips\n{\nOFFSET 0 90 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${J("Spine", "0 10 0", J("Spine1", "0 25 0", J("Neck", "0 15 0", J("Head", "0 8 0", end("0 18 0"))) + arm("Left", 1) + arm("Right", -1)))}${leg("Left", 1)}${leg("Right", -1)}}\n`;
  // channel order = joint order: Hips(6) Spine Spine1 Neck Head LeftShoulder LeftArm LeftForeArm LeftHand RightShoulder ... LeftUpLeg LeftLeg LeftFoot LeftToeBase RightUpLeg ...
  const rows: string[] = [];
  for (let f = 0; f < n; f++) { const v: number[] = [0, 90, 0, 0, 0, yaw(f)]; for (let k = 0; k < 4 + 8; k++) v.push(0, 0, 0); v.push(0, legL(f), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); v.push(0, legR(f), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); rows.push(v.join(" ")); }
  return h + `MOTION\nFrames: ${n}\nFrame Time: 0.0333333\n` + rows.join("\n") + "\n";
}
describe("V5 3D motion -> 2D", () => {
  it("the projection is the character's view; flip mirrors it; back character turns it round", () => {
    const { s, id } = make();
    for (const [o, want] of [[O({ proj: 45 }), 45], [O({ proj: -90 }), -90], [O({ proj: 90, flip: true }), -90], [O({ proj: 0, backChar: true }), 180]] as [M3Opts, number][]) {
      const r = applyMotion3D(s, id, anim("walk"), o), vs = track(r.scene, id, "rig.view").filter((k) => k.f >= r.start);
      expect(vs.length).toBeGreaterThan(2); expect(vs.every((k) => Math.abs(((((k.v as number) - want) % 360) + 540) % 360 - 180) < 1e-6)).toBe(true);
    }
    const a = applyMotion3D(s, id, anim("walk"), O({ proj: 90 })).scene, b = applyMotion3D(s, id, anim("walk"), O({ proj: 90, flip: true })).scene;
    expect(Number(valueAt(track(b, id, "rig.r.uaR"), 6))).toBeCloseTo(-Number(valueAt(track(a, id, "rig.r.uaL"), 6)), 5);      // mirrored: left <-> right
  });
  it("root motion from the standing foot: a planted foot does not slide (side and 3/4 views)", () => {
    const { s, id } = make();
    for (const proj of [90, 45, -90]) {
      const r = applyMotion3D(s, id, anim("walk"), O({ proj, loops: 2 })), H = 300; let worst = 0;
      const A = Array.from({ length: r.end - r.start + 1 }, (_, i) => ankles(r.scene, id, r.start + i));
      for (const sh of ["shR", "shL"]) { const ys = A.map((q) => q[sh][1]), low = Math.max(...ys); let run: [number, number] | null = null;
        for (const q of A) { if (q[sh][1] > low - 0.01 * H) { if (!run) run = q[sh]; worst = Math.max(worst, Math.abs(q[sh][0] - run[0])); } else run = null; } }
      const x0 = Number(valueAt(track(r.scene, id, "t.x"), r.start)), x1 = Number(valueAt(track(r.scene, id, "t.x"), r.end));
      expect(worst / H).toBeLessThan(0.015); expect(Math.abs(x1 - x0)).toBeGreaterThan(proj === 45 ? 40 : 60);      // it walks (on screen less at 3/4: part of it goes into the depth)
      if (proj === -90) expect(x1).toBeLessThan(x0);
    }
  });
  it("ground offset lower = a crouch: the feet stay on the ground, the knees bend", () => {
    const { s, id } = make(), H = 300, base = applyMotion3D(s, id, anim("walk"), O({ proj: 90 })), low = applyMotion3D(s, id, anim("walk"), O({ proj: 90, ground: -10 }));
    const lowest = (sc: Scene, f: number) => Math.max(...Object.values(ankles(sc, id, f)).map((q) => q[1]));
    const g0 = Math.max(...Array.from({ length: 24 }, (_, i) => lowest(base.scene, base.start + i))), g1 = Math.max(...Array.from({ length: 24 }, (_, i) => lowest(low.scene, low.start + i)));
    expect(Math.abs(g1 - g0) / H).toBeLessThan(0.012);
    const knee = (sc: Scene) => Math.abs(Number(valueAt(track(sc, id, "rig.f.shR"), base.start + 6)));
    expect(knee(low.scene)).toBeGreaterThan(knee(base.scene) + 5);
  });
  it("Z axis: walking toward the camera gets bigger and lower; camera tracking follows; blend in starts from the pose it has", () => {
    const { s, id } = make();
    const z = applyMotion3D(s, id, anim("walk"), O({ proj: 0, zOn: true, zAmount: 600, loops: 3 })), sx = track(z.scene, id, "t.sx");
    expect(Number(valueAt(sx, z.end))).toBeGreaterThan(1.05 * Number(valueAt(sx, z.start)));
    expect(Number(valueAt(track(z.scene, id, "t.y"), z.end))).toBeGreaterThan(Number(valueAt(track(z.scene, id, "t.y"), z.start)));
    const t = applyMotion3D(s, id, anim("walk"), O({ proj: 90, track: true, smooth: 0 })), cx = track(t.scene, CAMK, "x"), tx = track(t.scene, id, "t.x");
    expect(Number(valueAt(cx, t.end)) - Number(valueAt(cx, t.start))).toBeCloseTo(Number(valueAt(tx, t.end)) - Number(valueAt(tx, t.start)), 0);
    const b = applyMotion3D(s, id, anim("walk"), O({ proj: 90, blend: 6, start: 10 }));
    expect(b.start).toBe(10); expect(track(b.scene, id, "rig.r.uaR").find((k) => k.f === 10)?.v).toBe(0);
    expect(track(b.scene, id, "rig.view").find((k) => k.f === 10)?.v).toBe(0);
  });
  it("BVH: read, joints mapped by name, legs -> two angles, the body's turn -> the view (smoothed unless Lock to hip)", () => {
    const { s, id } = make(), H = 300;
    const still = bvhToClip(bvh(31, () => 0), "still"); expect(still.missing).toEqual([]); expect(still.clip.n).toBe(25);
    const r0 = applyMotion3D(s, id, { kind: "bvh", clip: still.clip }, O({ proj: 0, loops: 1 })).scene;
    for (const b of ["thR", "shR", "thL", "shL"]) { expect(Math.abs(Number(valueAt(track(r0, id, "rig.r." + b), 10)))).toBeLessThan(8); expect(Math.abs(Number(valueAt(track(r0, id, "rig.f." + b), 10)))).toBeLessThan(8); }
    const fwd = bvhToClip(bvh(31, () => 0, () => -40), "kick").clip, r1 = applyMotion3D(s, id, { kind: "bvh", clip: fwd }, O({ proj: 90, loops: 1, footContact: false })).scene;
    const sf = applyPose(r1, 10), rr = rigOf(sf.nodes[id])!, M = poseBones(withPins(rr, 90), 90), hip = M.get("thL")!, kn = boneTip(M.get("shL")!, restAt(rr.bones.find((q) => q.id === "shL")!, 90).len);
    expect(kn[0] - hip[4]).toBeGreaterThan(0.12 * H);      // the left leg swung forward: seen from the side it points ahead
    const turn = bvhToClip(bvh(61, (f) => (90 * f) / 60), "turn").clip, rt = applyMotion3D(s, id, { kind: "bvh", clip: turn }, O({ proj: 0, loops: 1, lockHip: true }));
    const v = track(rt.scene, id, "rig.view"); expect(Number(valueAt(v, rt.end)) - Number(valueAt(v, rt.start))).toBeCloseTo(90, 0); expect(rt.turns).toBe(true);
    const off = applyMotion3D(s, id, { kind: "bvh", clip: turn }, O({ proj: 0, loops: 1, turnWith: false })), vo = track(off.scene, id, "rig.view");
    expect(Math.abs(Number(valueAt(vo, off.end)))).toBeLessThan(1e-6);
    const sway = bvhToClip(bvh(91, (f) => 12 * Math.sin((f / 30) * 2 * Math.PI * 2)), "sway").clip, amp = (lock: boolean) => { const q = applyMotion3D(s, id, { kind: "bvh", clip: sway }, O({ proj: 0, loops: 1, lockHip: lock })), t = track(q.scene, id, "rig.view").filter((k) => k.f > q.start + 8 && k.f < q.end - 8); return Math.max(...t.map((k) => Math.abs(k.v as number))); };
    expect(amp(true)).toBeGreaterThan(9); expect(amp(false)).toBeLessThan(amp(true) * 0.6);
  });
});

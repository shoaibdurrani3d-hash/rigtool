// 🎭 Acting track: a row of poses on the Motion layer, each with its way of getting there
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { applyPose, getProp, newAnim } from "../../src/core/anim";
import { addBody } from "../../src/core/bodyMaker/scene";
import { newSpec } from "../../src/core/bodyMaker/styles";
import { ACT_STYLES, actCurve, beatClip, beatsOf, nextBeatAt, removeBeat, setBeat } from "../../src/core/acting";
import { toLib3D } from "../../src/core/lib3d";
import type { MotionLib } from "../../src/core/motionLib";
import { mclipsOf, mend, putMClips } from "../../src/core/motionClips";
import { settleClips } from "../../src/core/motionClipOps";
import LIB from "../../src/data/stickrigLib.json";
import type { Scene } from "../../src/core/types";

const L = toLib3D(LIB as unknown as MotionLib), person = () => { const b = addBody({ ...emptyScene(), anim: newAnim() }, newSpec("comic"), 960, 900); return { s: b.scene, id: b.id }; };
const val = (s: Scene, id: string, p: string, f: number) => Number(getProp(applyPose(s, f).nodes[id], p) ?? 0);
const add = (s: Scene, id: string, pose: (typeof L.poses)[number], o: Parameters<typeof beatClip>[3]) => { const c = beatClip(s, id, pose, o, nextBeatAt(s, id))!; return settleClips(putMClips(s, [...mclipsOf(s), c]), id); };
// two poses whose right upper arm differs a lot
const armOf = (p: (typeof L.poses)[number]) => { const q = person(), c = beatClip(q.s, q.id, p, { style: "smooth" }, 0); return c ? Number(c.keys["rig.r.uaR"]?.[0]?.v ?? 0) : 0; }, P = L.poses.slice(0, 80), A = P[0], B = [...P].sort((x, y) => Math.abs(armOf(y) - armOf(A)) - Math.abs(armOf(x) - armOf(A)))[0];

describe("the acting curves", () => {
  it("every style starts at the old pose and ends on the new one", () => { for (const [k] of ACT_STYLES) { expect(actCurve(k, 0), k).toBeCloseTo(0, 6); expect(actCurve(k, 1), k).toBeCloseTo(1, 6); } });
  it("wind-up goes back first; overshoot and bounce pass the pose; smooth and snap never do", () => {
    const S = (k: Parameters<typeof actCurve>[0]) => Array.from({ length: 41 }, (_, i) => actCurve(k, i / 40));
    expect(Math.min(...S("windup"))).toBeLessThan(-0.08); expect(Math.max(...S("overshoot"))).toBeGreaterThan(1.05); expect(Math.max(...S("bounce"))).toBeGreaterThan(1.05); expect(Math.min(...S("bounce").slice(20))).toBeLessThan(1);
    for (const k of ["smooth", "snap"] as const) { expect(Math.min(...S(k))).toBeGreaterThanOrEqual(0); expect(Math.max(...S(k))).toBeLessThanOrEqual(1.0001); } expect(actCurve("snap", 0.3)).toBeGreaterThan(actCurve("smooth", 0.3) + 0.3); expect(actCurve("heavy", 0.3)).toBeLessThan(actCurve("smooth", 0.3));
  });
});
describe("beats on the Motion layer", () => {
  it("a row: each beat starts where the one before ends; the pose is reached after its move and held", () => {
    const p = person(); let s = add(p.s, p.id, A, { style: "smooth", move: 8, hold: 12, drift: false, follow: false }); s = add(s, p.id, B, { style: "smooth", move: 10, hold: 14, drift: false, follow: false }); const [a, b] = beatsOf(s, p.id);
    expect([a.at, mend(a), b.at, mend(b)]).toEqual([0, 20, 20, 44]); expect(a.act).toBe("smooth"); expect(b.blendIn).toBe(10); const va = armOf(A), vb = armOf(B); expect(Math.abs(va - vb)).toBeGreaterThan(20);
    expect(val(s, p.id, "rig.r.uaR", 15)).toBeCloseTo(va, 1); expect(val(s, p.id, "rig.r.uaR", 40)).toBeCloseTo(vb, 1); const mid = val(s, p.id, "rig.r.uaR", 25); expect(Math.min(va, vb) - 0.5).toBeLessThan(mid); expect(mid).toBeLessThan(Math.max(va, vb) + 0.5);
  });
  it("overshoot passes the pose and comes back; wind-up goes the other way first; the body's place and turn never pass", () => {
    const p = person(), base = add(p.s, p.id, A, { style: "smooth", move: 4, hold: 10, drift: false, follow: false }), va = armOf(A), vb = armOf(B), dir = Math.sign(vb - va);
    const over = add(base, p.id, B, { style: "overshoot", move: 12, hold: 20, drift: false, follow: false }), seq = Array.from({ length: 30 }, (_, i) => val(over, p.id, "rig.r.uaR", 14 + i)); expect(Math.max(...seq.map((v) => (v - vb) * dir))).toBeGreaterThan(2); expect(val(over, p.id, "rig.r.uaR", 40)).toBeCloseTo(vb, 1);
    const wind = add(base, p.id, B, { style: "windup", move: 12, hold: 20, drift: false, follow: false }), ws = Array.from({ length: 8 }, (_, i) => val(wind, p.id, "rig.r.uaR", 14 + i)); expect(Math.min(...ws.map((v) => (v - va) * dir))).toBeLessThan(-1.5);
    for (const sc of [over, wind]) for (let f = 14; f < 30; f++) for (const q of ["t.x", "rig.view", "rig.root.y"]) { const v = val(sc, p.id, q, f), lo = Math.min(val(sc, p.id, q, 13), val(sc, p.id, q, 40)), hi = Math.max(val(sc, p.id, q, 13), val(sc, p.id, q, 40)); expect(v, q + " " + f).toBeGreaterThanOrEqual(lo - 1e-6); expect(v, q + " " + f).toBeLessThanOrEqual(hi + 1e-6); }
  });
  it("limbs follow: the hand starts after the chest; a moving hold never freezes, and stays small", () => {
    const p = person(), base = add(p.s, p.id, A, { style: "smooth", move: 4, hold: 10, drift: false, follow: false }), s = add(base, p.id, B, { style: "smooth", move: 12, hold: 30 }), b = beatsOf(s, p.id)[1];
    expect(b.moff).toBeTruthy(); expect(b.moff!.haR).toBeGreaterThan(b.moff!.uaR ?? 0); expect(b.moff!.chest ?? 0).toBe(0);
    const h1 = val(s, p.id, "rig.r.uaR", b.at + 16), h2 = val(s, p.id, "rig.r.uaR", b.at + 30), h3 = val(s, p.id, "rig.r.uaR", b.at + 40); expect(Math.abs(h2 - h1)).toBeGreaterThan(0.1); expect(Math.abs(h3 - h1)).toBeLessThan(3); expect(Math.abs(val(s, p.id, "rig.view", b.at + 20) - val(s, p.id, "rig.view", b.at + 40))).toBeLessThan(1e-6);
  });
  it("a beat is changed or taken out: the beats after it move along", () => {
    const p = person(); let s = add(p.s, p.id, A, { style: "smooth", move: 8, hold: 12 }); s = add(s, p.id, B, { style: "snap", hold: 10 }); s = add(s, p.id, A, { style: "bounce" }); const [a, b, c] = beatsOf(s, p.id); expect(b.blendIn).toBe(4);
    let t = setBeat(s, a.id, { hold: 30 }); expect(beatsOf(t, p.id).map((q) => q.at)).toEqual([0, 38, b.at + 18 + (mend(b) - b.at) - (mend(b) - b.at)].map((v, i) => (i === 2 ? c.at + 18 : v)));
    t = setBeat(t, b.id, { style: "windup" }); expect(beatsOf(t, p.id)[1].act).toBe("windup"); expect(beatsOf(t, p.id)[1].blendIn).toBe(12); expect(beatsOf(t, p.id)[2].at).toBe(c.at + 18 + 8);
    t = setBeat(t, b.id, { drift: false, follow: false }); expect(beatsOf(t, p.id)[1].moff).toBeUndefined(); expect(beatsOf(t, p.id)[1].keys["rig.r.uaR"].length).toBe(1);
    const u = removeBeat(s, a.id); expect(beatsOf(u, p.id).map((q) => q.at)).toEqual([0, mend(b) - b.at]); expect(setBeat(s, "none", { hold: 3 })).toBe(s);
  });
});

// V5.1: the keyable 3D camera, clearing a band's keys, and the Motion record key reduction
import { describe, expect, it } from "vitest";
import { emptyScene } from "../../src/core/doc";
import { newAnim, setKey, valueAt } from "../../src/core/anim";
import { addStickPerson } from "../../src/core/stickPerson";
import { applyMotion3D, CAM3, clearMotion3D, M3_DEFAULT, reduceKeys, type M3Opts, type M3Source } from "../../src/core/motion3d";
import type { LibAnim, MotionLib } from "../../src/core/motionLib";
import LIB from "../../src/data/stickrigLib.json";
import type { Id, Scene } from "../../src/core/types";

const lib = LIB as unknown as MotionLib, anim = (id: string): M3Source => ({ kind: "lib", anim: lib.anims.find((a) => a.id === id) as LibAnim });
const make = () => { const r = addStickPerson({ ...emptyScene(), anim: { ...newAnim(), frames: 96 } }, 960, 900, 300); return { s: r.scene, id: r.id }; };
const O = (p: Partial<M3Opts>): M3Opts => ({ ...M3_DEFAULT, blend: 0, turnWith: false, ...p });
const track = (s: Scene, id: Id, p: string) => s.anim!.tracks[id]?.[p] ?? [];

describe("V5.1 3D motion: camera keys, clear, reduce", () => {
  it("keys on the 3D camera row turn the view frame by frame; without them the band's angle holds", () => {
    const { s, id } = make();
    const flat = applyMotion3D(s, id, anim("walk"), O({ proj: 45 })).scene, fv = track(flat, id, "rig.view");
    for (const f of [0, 10, 20, 30]) expect(Number(valueAt(fv, f))).toBeCloseTo(45, 3);
    const cam = setKey(setKey(s, id, CAM3, 0, 0), id, CAM3, 40, 90);
    const r = applyMotion3D(cam, id, anim("walk"), O({ proj: 45 })), v = track(r.scene, id, "rig.view");
    expect(Number(valueAt(v, 0))).toBeCloseTo(0, 3);
    expect(Number(valueAt(v, 40))).toBeCloseTo(90, 3);
    const mid = Number(valueAt(v, 20)); expect(mid).toBeGreaterThan(10); expect(mid).toBeLessThan(80);
    for (let f = 1; f <= 40; f++) expect(Number(valueAt(v, f))).toBeGreaterThanOrEqual(Number(valueAt(v, f - 1)) - 1e-6);      // follows the camera, no jumps back
    expect(v.filter((q) => q.f <= r.end).length).toBeGreaterThan(r.end - 2);      // a key every frame while the camera moves
  });

  it("clearMotion3D removes the band's keys inside its range only", () => {
    const { s, id } = make();
    const a = applyMotion3D(s, id, anim("walk"), O({ start: 0 })), b = applyMotion3D(a.scene, id, anim("run"), O({ start: a.end + 6 }));
    const before = track(b.scene, id, "rig.r.thR").filter((q) => q.f > a.end).length;
    const c = clearMotion3D(b.scene, id, a.start, a.end, false);
    expect(track(c, id, "rig.r.thR").filter((q) => q.f <= a.end).length).toBe(0);
    expect(track(c, id, "rig.view").filter((q) => q.f <= a.end).length).toBe(0);
    expect(track(c, id, "rig.r.thR").filter((q) => q.f > a.end).length).toBe(before);
  });

  it("reduceKeys keeps the fewest keys that stay within the tolerance", () => {
    const { s, id } = make(); let t = s;
    for (let f = 0; f <= 40; f++) t = setKey(t, id, "rig.r.uaR", f, 2 * f);      // a straight line
    for (let f = 0; f <= 40; f++) t = setKey(t, id, "rig.r.faR", f, 30 * Math.sin(f / 6));      // a wave
    const r = reduceKeys(t, id, ["rig.r.uaR", "rig.r.faR"], 0, 40, 1.2);
    expect(track(r, id, "rig.r.uaR").map((q) => q.f)).toEqual([0, 40]);
    const w = track(r, id, "rig.r.faR"); expect(w.length).toBeGreaterThan(4); expect(w.length).toBeLessThan(30);
    for (let f = 0; f <= 40; f++) {      // linear between the kept keys stays within the tolerance of the recorded curve
      const i = w.findIndex((q) => q.f >= f), B = w[i], A = w[Math.max(0, i - 1)], u = B.f === A.f ? 0 : (f - A.f) / (B.f - A.f);
      expect(Math.abs((A.v as number) + ((B.v as number) - (A.v as number)) * u - 30 * Math.sin(f / 6))).toBeLessThanOrEqual(1.2 + 1e-9);
    }
    expect(reduceKeys(t, id, ["rig.r.uaR"], 0, 40, 0)).toBe(t);      // 0 % = keep every frame
  });
});

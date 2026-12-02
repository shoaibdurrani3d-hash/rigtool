// Phase C2b: characters on the 3D stage - projection (feet on the ground, size by distance, upright), the view from the camera and the
// heading, snapping with hysteresis, turning to where it walks, stepping (ones / threes, camera separately), depth among world objects,
// the keyable 3D camera.
import { describe, expect, it } from "vitest";
import { drawOrder, emptyScene } from "../../src/core/doc";
import { addStickPerson } from "../../src/core/stickPerson";
import { rigOf, setRig } from "../../src/core/rig";
import { groundAt, snapView, stageSort, stageView } from "../../src/core/stage";
import { applyPose, newAnim, setKey } from "../../src/core/anim";
import { defaultWorld, newObj, setWorld } from "../../src/world/engine";
import type { Scene } from "../../src/core/types";

function stage(objs = [] as ReturnType<typeof newObj>[], x = 0, z = 0, h = 180) {
  let s = setWorld(emptyScene(), { ...defaultWorld(), objs, backdrop: [] });
  const r = addStickPerson(s, 0, 0, 300); s = r.scene;
  s = setRig(s, r.id, (q) => ({ ...q, stage: { on: true, x, z, h } }));
  return { s, id: r.id };
}
const ch = (s: Scene, id: string) => s.nodes[id];
describe("C2b 3D stage", () => {
  it("feet on the ground point, smaller when farther, upright", () => {
    const a = stage([], 0, 0), b = stage([], 0, 1600);
    const g = groundAt(a.s.world!.cam, 1920, 1080, ch(a.s, a.id).t.x, ch(a.s, a.id).t.y)!;
    expect(Math.hypot(g[0], g[1])).toBeLessThan(2);
    expect(ch(b.s, b.id).t.sx).toBeCloseTo(ch(a.s, a.id).t.sx / 2, 2);      // twice as far (1600 -> 3200) = half the size
    expect(Math.abs(ch(a.s, a.id).t.rot)).toBeLessThan(1);
    const hpx = 170 * ch(a.s, a.id).t.sy * (300 / 300); expect(hpx).toBeGreaterThan(40);
  });
  it("the view = camera vs heading: facing the camera = front, screen right = side, away = back; orbiting the camera turns it", () => {
    expect(stageView(0, 180)).toBe(0); expect(stageView(0, 90)).toBe(90); expect(stageView(0, 0)).toBe(180); expect(stageView(0, 270)).toBe(270);
    const a = stage([], 0, 0, 180); expect(rigOf(ch(a.s, a.id))!.view).toBe(0);
    const b = setWorld(a.s, { ...a.s.world!, cam: { ...a.s.world!.cam, yaw: 45 } }), s2 = setRig(b, a.id, (q) => q);
    expect(rigOf(ch(s2, a.id))!.view).toBe(45);
  });
  it("snap to the drawn views with hysteresis (no flicker at the boundary)", () => {
    expect(snapView(20, undefined)).toBe(0); expect(snapView(25, undefined)).toBe(45);
    expect(snapView(25, 0)).toBe(0); expect(snapView(29, 0)).toBe(0); expect(snapView(32, 0)).toBe(45);
  });
  it("turns to where it walks: diagonally toward the camera = 3/4 front, then away = back", () => {
    let { s, id } = stage([], 0, 0, 180); s = setRig(s, id, (q) => ({ ...q, stage: { ...q.stage!, auto: true } }));
    s = { ...s, anim: newAnim() };
    for (const [f, x, z] of [[0, 0, 0], [24, -400, -400], [48, -400, 600]] as const) { s = setKey(s, id, "rig.stage.x", f, x); s = setKey(s, id, "rig.stage.z", f, z); }
    const v = (f: number) => rigOf(applyPose(s, f).nodes[id])!.view;
    expect(v(10)).toBeCloseTo(315, 0);      // moving left and toward the camera: 3/4 front, facing screen left
    expect(v(36)).toBeCloseTo(180, 0);      // moving away: the back
    expect(v(60)).toBeCloseTo(180, 0);      // standing still: keeps the last heading
  });
  it("stepping: a character on threes holds each pose 3 frames; the camera has its own step", () => {
    let { s, id } = stage([], 0, 0, 180); s = { ...s, anim: { ...newAnim(), camStep: 1 } };
    s = setKey(setKey(s, id, "rig.stage.x", 0, 0), id, "rig.stage.x", 24, 480);
    s = setKey(setKey(s, "wcam:", "yaw", 0, 0), "wcam:", "yaw", 24, 24);
    s = setRig(s, id, (q) => ({ ...q, step: 3 }));
    const x = (f: number) => applyPose(s, f).nodes[id].t.x, yaw = (f: number) => applyPose(s, f).world!.cam.yaw;
    expect(rigOf(applyPose(s, 1).nodes[id])!.stage!.x).toBe(0); expect(rigOf(applyPose(s, 2).nodes[id])!.stage!.x).toBe(0); expect(rigOf(applyPose(s, 3).nodes[id])!.stage!.x).toBeCloseTo(60, 3);
    expect(yaw(1)).toBeCloseTo(1, 3); expect(yaw(2)).toBeCloseTo(2, 3);      // the camera on ones
    void x;
    const s3 = { ...s, anim: { ...s.anim!, camStep: 3 } }; expect(applyPose(s3, 2).world!.cam.yaw).toBe(0);
  });
  it("depth among world objects: a building between the camera and the character is drawn over it, one behind it under it", () => {
    for (const [bz, front] of [[-700, true], [900, false]] as const) {
      const { s, id } = stage([newObj("building", 0, bz, { opts: { w: 900, h: 700 } })], 0, 0, 180);
      const list = stageSort(s, drawOrder(s), (n) => n), names = list.map((n) => n.name), torso = list.findIndex((n) => n.name === "Torso" && n.parent === id);
      const wall = names.findIndex((n) => n === "front wall" || n === "wall");
      expect(wall).toBeGreaterThan(-1); expect(torso).toBeGreaterThan(-1);
      if (front) expect(wall).toBeGreaterThan(torso); else expect(wall).toBeLessThan(torso);
    }
  });
  it("the 3D camera is keyable (wcam:) and the world + characters follow", () => {
    let { s, id } = stage([], 0, 0, 180); s = { ...s, anim: newAnim() };
    s = setKey(setKey(s, "wcam:", "yaw", 0, 0), "wcam:", "yaw", 24, 90);
    const p = applyPose(s, 24);
    expect(p.world!.cam.yaw).toBe(90); expect(rigOf(p.nodes[id])!.view).toBe(90);
  });
});

import { describe, expect, it } from "vitest";
import { SR } from "../src/core/sr";
import { cameraStateAt, makeProjector } from "../src/engine/camera";
import { solve3D } from "../src/engine/skeleton3d";
import { makeClip, newCharacter, newProject } from "../src/engine/project";
import { poseAt, travelAt, clipSpeed } from "../src/engine/timeline";
import { evalKeys } from "../src/engine/keys";

const P = SR.CHAR_TYPES.man;
const opt = { headScale: 1, stroke: 8, shoulderWidth: 0, hipWidth: 0 };

describe("3D skeleton matches the 2D library with the default camera", () => {
  const proj = newProject();
  const cam = makeProjector(cameraStateAt(proj.camera, 0), proj.width, proj.height);
  const ids = ["relaxed", "walkcontact", "salute", "chairsit", "supine", "frontkick", "tree", "herolanding", "yay", "golfaddress"];
  for (const id of ids) {
    for (const yaw of [0, 180]) {
      it(`${id} yaw ${yaw}`, () => {
        const pose = SR.POSES[id];
        const sol = SR.solve(pose, P, { headScale: 1, stroke: 8 });
        const sk = solve3D(pose, P, { x: 900, y: 900, z: 0, yaw, scale: 1 }, opt);
        const front = pose.v === "f";
        for (const k of Object.keys(sol.pts)) {
          const pr = cam.project(sk.j[k])!;
          // side poses mirror when facing left; front poses always face the camera
          const ex = 900 + (front || yaw === 0 ? 1 : -1) * sol.pts[k][0];
          expect(pr.x).toBeCloseTo(ex, 6);
          expect(pr.y).toBeCloseTo(900 + sol.pts[k][1], 6);
        }
      });
    }
  }
});

describe("camera", () => {
  it("orbit 90 deg views the character from the front", () => {
    const proj = newProject();
    proj.camera.base.yaw = -90;
    proj.camera.base.tx = 900;
    const cam = makeProjector(cameraStateAt(proj.camera, 0), proj.width, proj.height);
    const sk = solve3D(SR.POSES.point, P, { x: 900, y: 900, z: 0, yaw: 0, scale: 1 }, opt);
    // pointing arm goes forward (+X); seen from the side camera it points along depth -> hand projects near the chest
    const hand = cam.project(sk.j.handR)!, chest = cam.project(sk.j.chest)!;
    expect(Math.abs(hand.x - chest.x)).toBeLessThan(15);
    expect(hand.depth).not.toBeCloseTo(chest.depth, 0);
  });
  it("dolly in makes things bigger", () => {
    const proj = newProject();
    const far = makeProjector(cameraStateAt(proj.camera, 0), 1920, 1080).project([1100, 540, 0])!;
    proj.camera.base.dist *= 0.5;
    const near = makeProjector(cameraStateAt(proj.camera, 0), 1920, 1080).project([1100, 540, 0])!;
    expect(near.s).toBeCloseTo(far.s * 2, 6);
  });
});

describe("timeline", () => {
  it("clips play, blend and travel", () => {
    const proj = newProject();
    const ch = newCharacter(proj);
    ch.clips.push(makeClip("anim", "walk", 0));
    const c2 = makeClip("anim", "wave", 2); c2.blend = 0.5; ch.clips.push(c2);
    // walk at t=0 equals its first key
    expect(poseAt(ch, 0).l![0]).toBeCloseTo(SR.norm(SR.ANIMS.walk.keys[0][1]).l[0], 6);
    // mid-blend is between walk and wave
    const mid = poseAt(ch, 2.25), wv = poseAt(ch, 2.6);
    expect(mid.fv).toBeGreaterThan(0); expect(mid.fv).toBeLessThan(1);
    expect(wv.fv).toBe(1);
    // travel = stride speed x walk time, then stops (wave has no travel)
    const sp = clipSpeed(ch.clips[0], P);
    expect(sp).toBeGreaterThan(50);
    expect(travelAt(ch, P, 1)).toBeCloseTo(sp * 1, 6);
    expect(travelAt(ch, P, 5)).toBeCloseTo(sp * 2, 6);
  });
  it("keys ease", () => {
    expect(evalKeys([{ t: 0, v: 0, ease: "linear" }, { t: 1, v: 10 }], 0.5, 0)).toBeCloseTo(5);
    expect(evalKeys([{ t: 0, v: 0, ease: "overshoot" }, { t: 1, v: 10 }], 0.7, 0)).toBeGreaterThan(10);
  });
});

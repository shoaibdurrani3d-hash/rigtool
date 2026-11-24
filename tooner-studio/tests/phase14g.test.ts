// Camera editing (Blender-style): auto-key, keying every channel, and standard views.
import { describe, it, expect } from "vitest";
import { applyCameraPatch, CAMERA_CHANNELS } from "../src/engine/cameraEdit";
import { cameraStateAt, defaultCamera } from "../src/engine/camera";
import { newProject } from "../src/engine/project";
import { setKey } from "../src/engine/keys";

describe("Camera editing", () => {
  it("a still camera changes its base value", () => {
    const p = newProject(); applyCameraPatch(p, 2, { yaw: 30 }, false);
    expect(p.camera.base.yaw).toBe(30); expect(p.camera.keys.yaw).toBeUndefined();
  });
  it("with auto-key, a change at the playhead becomes a keyframe (and the other channels stay still)", () => {
    const p = newProject(); applyCameraPatch(p, 2, { yaw: 30 }, true);
    expect(p.camera.keys.yaw).toEqual([expect.objectContaining({ t: 2, v: 30 })]); expect(p.camera.keys.pitch).toBeUndefined();
    expect(cameraStateAt(p.camera, 2).yaw).toBe(30);
  });
  it("an animated channel is keyed at the playhead whether or not auto-key is on", () => {
    const p = newProject(); p.camera.keys.yaw = setKey([], 0, 0); p.camera.keys.yaw = setKey(p.camera.keys.yaw, 4, 40);
    applyCameraPatch(p, 2, { yaw: 99 }, false);
    expect(p.camera.keys.yaw!.map((k) => [k.t, k.v])).toEqual([[0, 0], [2, 99], [4, 40]]);
    expect(cameraStateAt(p.camera, 2).yaw).toBe(99);
  });
  it("two keys make the camera move between them", () => {
    const p = newProject(); applyCameraPatch(p, 0, { tx: 100 }, true); applyCameraPatch(p, 4, { tx: 500 }, true);
    const mid = cameraStateAt(p.camera, 2).tx; expect(mid).toBeGreaterThan(100); expect(mid).toBeLessThan(500);
  });
  it("every channel is listed for 'key the camera' (I)", () => {
    for (const k of ["tx", "ty", "tz", "dist", "yaw", "pitch", "roll", "fov", "shiftX", "shiftY"]) expect(CAMERA_CHANNELS).toContain(k);
    const p = newProject(), t = 1.5, cs = cameraStateAt(p.camera, t);
    for (const k of CAMERA_CHANNELS) p.camera.keys[k] = setKey(p.camera.keys[k] || [], t, cs[k] as number);
    expect(cameraStateAt(p.camera, t).yaw).toBe(cs.yaw); expect(p.camera.keys.dist!.length).toBe(1);
  });
  it("the default camera still looks straight at the frame", () => { const c = defaultCamera(1920, 1080); expect(c.base.yaw).toBe(0); expect(c.base.tx).toBe(960); });
});

describe("Viewport views (Blender numpad)", () => {
  // forward = (sin yaw cos pitch, sin pitch, cos yaw cos pitch); world y points DOWN, z away
  const fwd = (yaw: number, pitch: number) => { const D = Math.PI / 180; return [Math.sin(yaw * D) * Math.cos(pitch * D), Math.sin(pitch * D), Math.cos(yaw * D) * Math.cos(pitch * D)]; };
  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.02);
  it("front looks along +z, back along -z", () => { expect(near(fwd(0, 0), [0, 0, 1])).toBe(true); expect(near(fwd(180, 0), [0, 0, -1])).toBe(true); });
  it("left looks toward +x (we stand on the left), right toward -x", () => { expect(near(fwd(90, 0), [1, 0, 0])).toBe(true); expect(near(fwd(-90, 0), [-1, 0, 0])).toBe(true); });
  it("top looks down (+y is down), bottom looks up", () => { expect(near(fwd(0, 89.5), [0, 1, 0])).toBe(true); expect(near(fwd(0, -89.5), [0, -1, 0])).toBe(true); });
});

// Perspective camera. World units = pixels at depth 0 with the default camera
// (so a 2D scene looks exactly like the comp until you move the camera).
// World axes: X right, Y down, Z into the screen.
import { evalKeys } from "./keys";
import type { Camera, CameraState } from "./types";

export type V3 = [number, number, number];
export interface Projected { x: number; y: number; s: number; depth: number }
export interface Projector {
  project(p: V3): Projected | null;
  pos: V3; forward: V3; right: V3; down: V3; focal: number;
}

const D2R = Math.PI / 180;
export function focalFor(fov: number, H: number) { return (H / 2) / Math.tan((fov * D2R) / 2); }

export function defaultCamera(W: number, H: number): Camera {
  const fov = 40;
  return { base: { tx: W / 2, ty: H / 2, tz: 0, dist: focalFor(fov, H), yaw: 0, pitch: 0, roll: 0, fov, shake: 0, shakeSpeed: 1 }, keys: {}, shake: 0 };
}

export function cameraStateAt(cam: Camera, t: number): CameraState {
  const b = cam.base, k = cam.keys;
  const s: CameraState = {
    tx: evalKeys(k.tx, t, b.tx), ty: evalKeys(k.ty, t, b.ty), tz: evalKeys(k.tz, t, b.tz),
    dist: evalKeys(k.dist, t, b.dist), yaw: evalKeys(k.yaw, t, b.yaw), pitch: evalKeys(k.pitch, t, b.pitch),
    roll: evalKeys(k.roll, t, b.roll), fov: evalKeys(k.fov, t, b.fov),
    shake: evalKeys(k.shake, t, b.shake ?? cam.shake ?? 0), shakeSpeed: evalKeys(k.shakeSpeed, t, b.shakeSpeed ?? 1)
  };
  if (s.shake > 0) {
    // smooth pseudo-random shake (sum of sines, deterministic per time); keyable amount + speed
    const a = s.shake, q = t * (s.shakeSpeed || 1);
    s.tx += a * (Math.sin(q * 13.1) * 0.6 + Math.sin(q * 29.7) * 0.4);
    s.ty += a * (Math.sin(q * 17.3 + 1) * 0.6 + Math.sin(q * 23.9 + 2) * 0.4);
    s.roll += a * 0.02 * Math.sin(q * 11.3 + 3);
  }
  return s;
}

export function makeProjector(c: CameraState, W: number, H: number): Projector {
  const y = c.yaw * D2R, p = c.pitch * D2R, r = c.roll * D2R;
  const forward: V3 = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
  let right: V3 = [Math.cos(y), 0, -Math.sin(y)];
  let down: V3 = cross(forward, right);
  if (r) {
    const cr = Math.cos(r), sr = Math.sin(r);
    const r2: V3 = [right[0] * cr + down[0] * sr, right[1] * cr + down[1] * sr, right[2] * cr + down[2] * sr];
    const d2: V3 = [down[0] * cr - right[0] * sr, down[1] * cr - right[1] * sr, down[2] * cr - right[2] * sr];
    right = r2; down = d2;
  }
  const pos: V3 = [c.tx - forward[0] * c.dist, c.ty - forward[1] * c.dist, c.tz - forward[2] * c.dist];
  const focal = focalFor(c.fov, H);
  return {
    pos, forward, right, down, focal,
    project(q: V3) {
      const d: V3 = [q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]];
      const zc = dot(d, forward);
      if (zc < 1) return null;
      const s = focal / zc;
      return { x: W / 2 + dot(d, right) * s, y: H / 2 + dot(d, down) * s, s, depth: zc };
    }
  };
}

export function dot(a: V3, b: V3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross(a: V3, b: V3): V3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

// Screen point -> world point on the plane Z = z (ray cast from the camera)
export function unprojectToPlane(cam: Projector, W: number, H: number, sx: number, sy: number, z: number): V3 | null {
  const dx = (sx - W / 2) / cam.focal, dy = (sy - H / 2) / cam.focal;
  const dir: V3 = [cam.forward[0] + cam.right[0] * dx + cam.down[0] * dy, cam.forward[1] + cam.right[1] * dx + cam.down[1] * dy, cam.forward[2] + cam.right[2] * dx + cam.down[2] * dy];
  if (Math.abs(dir[2]) < 1e-9) return null;
  const k = (z - cam.pos[2]) / dir[2];
  if (k <= 0) return null;
  return [cam.pos[0] + dir[0] * k, cam.pos[1] + dir[1] * k, z];
}

// Perspective camera. World units = pixels at depth 0 with the default camera
// (so a 2D scene looks exactly like the comp until you move the camera).
// World axes: X right, Y down, Z into the screen.
import { evalKeys } from "./keys";
import type { Camera, CameraState } from "./types";
import { pointAt, type Flat } from "../vector/geom";

export type V3 = [number, number, number];
export interface Projected { x: number; y: number; s: number; depth: number }
export interface Projector {
  project(p: V3): Projected | null;
  pos: V3; forward: V3; right: V3; down: V3; focal: number; cx?: number; cy?: number;
  roll?: number;   // radians: the camera's roll about its own axis (flat 2D layers turn with it instead of being sheared by a tilted view)
}

const D2R = Math.PI / 180;
export function focalFor(fov: number, H: number) { return (H / 2) / Math.tan((fov * D2R) / 2); }

export function defaultCamera(W: number, H: number): Camera {
  const fov = 40;
  return { base: { tx: W / 2, ty: H / 2, tz: 0, dist: focalFor(fov, H), yaw: 0, pitch: 0, roll: 0, fov, shake: 0, shakeSpeed: 1 }, keys: {}, shake: 0 };
}

// what a camera path needs from the scene, kept up to date by the renderer (the path's shape in world space,
// and where a followed character's head is at a time)
export const camScene: { paths: Map<string, { flat: Flat; z: number }>; follow: ((id: string, t: number) => V3 | null) | null } = { paths: new Map(), follow: null };

// lens in mm (36 mm sensor across the frame's long side, like Blender's auto fit) <-> vertical field of view
export function fovFromLens(mm: number, W: number, H: number) { const sensorV = W > H ? 36 * (H / W) : 36; return (2 * Math.atan(sensorV / 2 / Math.max(1, mm)) * 180) / Math.PI; }
export function lensFromFov(fov: number, W: number, H: number) { const sensorV = W > H ? 36 * (H / W) : 36; return sensorV / 2 / Math.tan((fov * D2R) / 2); }

// the camera on its path at progress u: position, and the state (target / distance / angles) that gives it
export function activePath(cam: Camera, t: number) { return cam.paths?.find((q) => (q.t0 ?? -Infinity) <= t && t < (q.t1 ?? Infinity)) || null; }
export function pathCamera(cam: Camera, s: CameraState, t: number): { pos: V3; tangent: [number, number] } | null {
  const P = activePath(cam, t), g = P && camScene.paths.get(P.layer);
  if (!P || !g || g.flat.length <= 0) return null;
  const q = pointAt(g.flat, s.along ?? 0);
  return { pos: [q.x, q.y, g.z - s.dist], tangent: [q.tx, q.ty] };
}

export function cameraStateAt(cam: Camera, t: number): CameraState {
  const b = cam.base, k = cam.keys;
  const s: CameraState = {
    tx: evalKeys(k.tx, t, b.tx), ty: evalKeys(k.ty, t, b.ty), tz: evalKeys(k.tz, t, b.tz),
    dist: evalKeys(k.dist, t, b.dist), yaw: evalKeys(k.yaw, t, b.yaw), pitch: evalKeys(k.pitch, t, b.pitch),
    roll: evalKeys(k.roll, t, b.roll), fov: evalKeys(k.fov, t, b.fov),
    shake: evalKeys(k.shake, t, b.shake ?? cam.shake ?? 0), shakeSpeed: evalKeys(k.shakeSpeed, t, b.shakeSpeed ?? 1),
    along: evalKeys(k.along, t, b.along ?? 0), shiftX: evalKeys(k.shiftX, t, b.shiftX ?? 0), shiftY: evalKeys(k.shiftY, t, b.shiftY ?? 0),
    fstop: evalKeys(k.fstop, t, b.fstop ?? 0), focus: evalKeys(k.focus, t, b.focus ?? 0)
  };
  const pc = pathCamera(cam, s, t), CP = activePath(cam, t);
  if (pc && CP) {
    const [px, py, pz] = pc.pos;
    if (CP.mode === "target") {
      // look at the target (a followed character's head, or the keyed point) from where the path puts the camera
      const f = CP.follow && camScene.follow ? camScene.follow(CP.follow, t) : null;
      const T: V3 = f || [s.tx, s.ty, s.tz];
      const dx = T[0] - px, dy = T[1] - py, dz = T[2] - pz, d = Math.max(1, Math.hypot(dx, dy, dz));
      s.tx = T[0]; s.ty = T[1]; s.tz = T[2]; s.dist = d;
      s.yaw = Math.atan2(dx, dz) / D2R; s.pitch = Math.asin(Math.max(-1, Math.min(1, dy / d))) / D2R;
    } else {
      // free: looks ahead (yaw / pitch turn it), the look-at point is dist in front
      const y = s.yaw * D2R, p = s.pitch * D2R, fw: V3 = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
      s.tx = px + fw[0] * s.dist; s.ty = py + fw[1] * s.dist; s.tz = pz + fw[2] * s.dist;
    }
    // banking: lean into the path's turns
    if (CP.bank) s.roll += CP.bank * pc.tangent[0] * 8;
    // blend in: ease from the camera as it was just before this path took over, so there is no jump
    const t0 = CP.t0 ?? -Infinity, bl = CP.blendIn || 0;
    if (bl > 0 && isFinite(t0) && t < t0 + bl) {
      const A = cameraStateAt(cam, t0 - 1e-4), u = Math.max(0, Math.min(1, (t - t0) / bl)), e = u * u * (3 - 2 * u);
      for (const k of Object.keys(s) as (keyof CameraState)[]) { const a = A[k], b = s[k]; if (typeof a === "number" && typeof b === "number") (s as unknown as Record<string, number>)[k] = a + (b - a) * e; }
    }
  }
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
  const cx = W / 2 + (c.shiftX || 0) * W, cy = H / 2 + (c.shiftY || 0) * H;     // lens shift moves the frame without turning the camera
  return {
    pos, forward, right, down, focal, cx, cy, roll: r,
    project(q: V3) {
      const d: V3 = [q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]];
      const zc = dot(d, forward);
      if (zc < 1) return null;
      const s = focal / zc;
      return { x: cx + dot(d, right) * s, y: cy + dot(d, down) * s, s, depth: zc };
    }
  };
}

export function dot(a: V3, b: V3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function cross(a: V3, b: V3): V3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

// Screen point -> world point on the plane Z = z (ray cast from the camera)
export function unprojectToPlane(cam: Projector, W: number, H: number, sx: number, sy: number, z: number): V3 | null {
  const dx = (sx - (cam.cx ?? W / 2)) / cam.focal, dy = (sy - (cam.cy ?? H / 2)) / cam.focal;
  const dir: V3 = [cam.forward[0] + cam.right[0] * dx + cam.down[0] * dy, cam.forward[1] + cam.right[1] * dx + cam.down[1] * dy, cam.forward[2] + cam.right[2] * dx + cam.down[2] * dy];
  if (Math.abs(dir[2]) < 1e-9) return null;
  const k = (z - cam.pos[2]) / dir[2];
  if (k <= 0) return null;
  return [cam.pos[0] + dir[0] * k, cam.pos[1] + dir[1] * k, z];
}

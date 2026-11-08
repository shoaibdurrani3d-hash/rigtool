// 3D skeleton from the library's 2D poses.
// Side-view poses live in the character's forward/up plane, front-view poses in
// its left/up plane while the character turns to face the camera. Blending the
// two (fv) turns the body, so animations between side and front poses rotate.
import { SR, type CharType, type Pose } from "../core/sr";
import type { V3 } from "./camera";

export interface Placement { x: number; y: number; z: number; yaw: number; scale: number }
export interface Skeleton3D {
  j: Record<string, V3>;        // world joints
  headR: number;                // world head radius
  forward: V3; left: V3;        // body facing (world)
  face: { t: number; m: number; o: number; br: number; e: number };
  hg?: number[];
}

const D2R = Math.PI / 180;
const SIDE_OFF: Record<string, string> = {
  elbowR: "arm", handR: "arm", elbowL: "arm", handL: "arm",
  kneeR: "leg", ankleR: "leg", toeR: "leg", kneeL: "leg", ankleL: "leg", toeL: "leg"
};

export function frontWeight(p: Pose): number {
  if (typeof p.fv === "number") return p.fv;
  return p.v === "f" ? 1 : 0;
}
export function lerpAngle(a: number, b: number, w: number) {
  let d = ((b - a) % 360 + 540) % 360 - 180;
  return a + d * w;
}

// Where front-view poses face. Side facings (Right/Left) keep the classic look:
// front poses turn to the camera. Any other facing (¾, Camera, Away, ¾ back)
// is respected, so Away shows the back and ¾ shows a ¾ front pose.
export function frontYaw(f: number): number {
  const a = ((f % 360) + 360) % 360;
  const d = Math.min(Math.abs(a), Math.abs(a - 180), Math.abs(a - 360));     // distance to a pure side
  const u = Math.max(0, Math.min(1, d / 45)), w = u * u * (3 - 2 * u);
  return lerpAngle(90, f, w);
}

export function solve3D(pose: Pose, P: CharType, place: Placement, opt: { headScale: number; stroke: number; shoulderWidth: number; hipWidth: number }): Skeleton3D {
  const sol = SR.solve(pose, P, { headScale: opt.headScale, stroke: opt.stroke });
  const wf = Math.max(0, Math.min(1, frontWeight(pose)));
  const yaw = lerpAngle(place.yaw, frontYaw(place.yaw), wf) * D2R;
  const F: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const Lt: V3 = [Math.sin(yaw), 0, -Math.cos(yaw)];
  const sc = place.scale;
  const j: Record<string, V3> = {};
  for (const k of Object.keys(sol.pts)) {
    const [x2, y2] = sol.pts[k];
    let off = 0;
    const kind = SIDE_OFF[k];
    if (kind) {
      const w = kind === "arm" ? opt.shoulderWidth : opt.hipWidth;
      off = (k.endsWith("L") ? 1 : -1) * w;
    }
    const a = x2 * (1 - wf);
    const b = x2 * wf + off * (1 - wf);
    j[k] = [place.x + (a * F[0] + b * Lt[0]) * sc, place.y + y2 * sc, place.z + (a * F[2] + b * Lt[2]) * sc];
  }
  return { j, headR: P.headR * opt.headScale * sc, forward: F, left: Lt, face: sol.face, hg: sol.hg };
}

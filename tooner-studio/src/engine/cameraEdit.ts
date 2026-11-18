import { setKey } from "./keys";
import type { CameraState, Project } from "./types";

// change camera channels at time t (used by the panels, the gizmo and the Map): a channel that is animated is keyed at t; with auto-key a still channel
// becomes animated; otherwise the still value changes
export function applyCameraPatch(p: Project, t: number, patch: Partial<CameraState>, autoKey: boolean) {
  for (const k of Object.keys(patch) as (keyof CameraState)[]) {
    const v = patch[k] as number, keys = p.camera.keys[k];
    if (keys && keys.length) p.camera.keys[k] = setKey(keys, t, v);
    else if (autoKey) p.camera.keys[k] = setKey([], t, v);
    else p.camera.base[k] = v;
  }
}
export const CAMERA_CHANNELS: (keyof CameraState)[] = ["tx", "ty", "tz", "dist", "yaw", "pitch", "roll", "fov", "shiftX", "shiftY"];

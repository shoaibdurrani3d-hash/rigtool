// A new face layer (kept apart from the face packs so it costs nothing to load).
import type { FaceLayer } from "../engine/types";

// sliders that are percentages (or the default tilt) start at their rest value
export const FACE_TRACK_DEF: Record<string, number> = { eyeSize: 100, browSize: 100, mouthSize: 100, pupilSX: 100, pupilSY: 100, mouthStretchX: 100, mouthStretchY: 100, noseSize: 100, headScale: 100, tilt: 7 };
export function newFace(char = "Man"): Omit<FaceLayer, "id" | "name" | "x" | "y"> {
  return { kind: "face", visible: true, char, z: 0, scale: 1, attach: null, feat: { eyeL: [], eyeR: [], browL: [], browR: [], mouth: [] }, tracks: Object.fromEntries(Object.entries(FACE_TRACK_DEF).map(([k, v]) => [k, [{ t: 0, v }]])), idles: [], actions: [], extras: [], colorEvents: [], colors: {}, opts: { nose: true, ears: true, mouthLines: false, browThick: false } };
}

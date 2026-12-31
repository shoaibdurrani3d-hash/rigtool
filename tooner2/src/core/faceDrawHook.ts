// (rig.ts draws the face through this: faceDraw.ts needs the Face Creator, which needs rig.ts)
import type { FaceFx } from "./faceSetup";
import type { Id, SceneNode } from "./types";
export const drawHook: { f?: (get: (id: Id) => SceneNode | undefined, put: (n: SceneNode) => void, fx: FaceFx, fv: Record<string, number>) => void } = {};

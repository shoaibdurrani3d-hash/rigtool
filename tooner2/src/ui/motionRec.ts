// V5.1 Motion record (owner 2026-12-06: "motion record on bones via dragging ... it needs to add keyframes"): shared by the recorder
// (motion3dPanel) and whatever drags bones (the canvas Bones tool, the 3D widget). While recording the timeline plays; a drag tells the
// recorder WHICH bones it holds and HOW to put them where the pointer is (apply: on the scene of the frame now) - the recorder keys them
// every frame and re-applies the hold after each frame step (so a still pointer keeps the pose instead of the old animation).
import type { Id, Scene } from "../core/types";
export const recState: { on: boolean; held: { char: Id; bones: string[] } | null; apply: ((s: Scene) => Scene) | null } = { on: false, held: null, apply: null };

// 14H: what a rig part faces. "camera" = a billboard (each part is a flat card turned to the camera, the old human-rig look),
// "plane" = it stays in the character's plane (parts keep their places when the camera orbits), "body" = it follows the
// character's own 3D turn.
import type { RigLayer, RigPart } from "./types";
export type Facing = "camera" | "plane" | "body";
export const FACING_LABEL: Record<Facing, string> = { camera: "Face the camera", plane: "Stay flat in the character's plane", body: "Follow the character's turn (3D)" };
export function partFacing(l: RigLayer, part: RigPart): Facing {
  if (part.facing) return part.facing === "flat" ? "plane" : part.facing;
  if (l.skeleton?.bones.length) return l.facing ?? "plane";        // a custom skeleton always was a flat cut-out
  if (part.bone === "TORSO" && l.facing !== "camera") return "plane";   // the torso never billboards unless picked
  return l.facing ?? "camera";
}

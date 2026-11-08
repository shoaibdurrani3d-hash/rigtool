// Selectable body parts for direct posing (premade characters and custom rigs).
import type { Projected } from "./camera";

export interface PartDef {
  id: string; label: string;
  seg: [string, string];          // screen joints of a premade character
  rseg: [string, string];         // screen joints of a custom rig
  track: string;                  // rotation track (FK)
  ik?: "armR" | "armL" | "legR" | "legL";   // drag = IK
  pin?: string;
  bone: string;                   // rig bone (scale)
  bulge?: string;                 // bulge track id (limbs)
}
const side = (s: "R" | "L"): PartDef[] => {
  const i = s === "R" ? 0 : 2, f = s === "R" ? 0 : 1;
  return [
    { id: "arm" + s + "_up", label: "Upper arm " + s, seg: ["chest", "elbow" + s], rseg: ["shoulder" + s, "elbow" + s], track: "a" + i, bone: "ARM_" + s + "_UPPER", bulge: "arm" + s },
    { id: "arm" + s + "_lo", label: "Forearm " + s, seg: ["elbow" + s, "hand" + s], rseg: ["elbow" + s, "wrist" + s], track: "a" + (i + 1), bone: "ARM_" + s + "_LOWER", bulge: "arm" + s },
    { id: "hand" + s, label: "Hand " + s, seg: ["hand" + s, "hand" + s], rseg: ["wrist" + s, "hand" + s], track: "hg" + f, ik: s === "R" ? "armR" : "armL", pin: "hand" + s, bone: "HAND_" + s },
    { id: "leg" + s + "_up", label: "Thigh " + s, seg: ["hip", "knee" + s], rseg: ["hip" + s, "knee" + s], track: "l" + i, bone: "LEG_" + s + "_UPPER", bulge: "leg" + s },
    { id: "leg" + s + "_lo", label: "Shin " + s, seg: ["knee" + s, "ankle" + s], rseg: ["knee" + s, "ankle" + s], track: "l" + (i + 1), bone: "LEG_" + s + "_LOWER", bulge: "leg" + s },
    { id: "foot" + s, label: "Foot " + s, seg: ["ankle" + s, "toe" + s], rseg: ["ankle" + s, "toe" + s], track: "f" + f, ik: s === "R" ? "legR" : "legL", pin: "foot" + s, bone: "FOOT_" + s }
  ];
};
export const PART_DEFS: PartDef[] = [
  { id: "head", label: "Head", seg: ["neckTop", "headC"], rseg: ["neck", "headTop"], track: "h", bone: "HEAD" },
  { id: "torso", label: "Torso (spine)", seg: ["hip", "chest"], rseg: ["hip", "chest"], track: "s", bone: "TORSO" },
  { id: "hips", label: "Hips", seg: ["hip", "hip"], rseg: ["hip", "hip"], track: "b", bone: "HIPS" },
  ...side("R"), ...side("L")
];
export const PART: Record<string, PartDef> = Object.fromEntries(PART_DEFS.map((p) => [p.id, p]));

function segDist(px: number, py: number, a: Projected, b: Projected) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2)) : 0;
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}
export function partSeg(def: PartDef, J: Record<string, Projected>, rig: boolean): [Projected, Projected] | null {
  const [a, b] = rig ? def.rseg : def.seg;
  return J[a] && J[b] ? [J[a], J[b]] : null;
}
// part under a point (comp space); hands, feet, hips and head win over limbs at equal distance
export function pickPart(J: Record<string, Projected>, rig: boolean, x: number, y: number, tol: number): string | null {
  let best: string | null = null, bd = Infinity;
  for (const def of PART_DEFS) {
    const sg = partSeg(def, J, rig);
    if (!sg) continue;
    let d = segDist(x, y, sg[0], sg[1]);
    if (def.id === "head" && !rig) d = Math.max(0, Math.hypot(x - sg[1].x, y - sg[1].y) - Math.hypot(sg[1].x - sg[0].x, sg[1].y - sg[0].y));
    if (def.ik || def.id === "hips" || def.id === "head") d -= tol * 0.35;
    if (d < bd) { bd = d; best = def.id; }
  }
  return bd <= tol ? best : null;
}

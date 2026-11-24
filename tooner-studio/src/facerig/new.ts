// A new face rig layer from a starter set or your SVG.
import type { FaceRigLayer } from "../engine/types";
import { importFaceSvg } from "./import";
import { STARTER_SETS } from "./sets";
import { CONTROLS } from "./controls";

export function newFaceRig(src: { set?: string; svg?: string; name?: string }): Omit<FaceRigLayer, "id" | "name" | "x" | "y"> & { warnings: string[] } {
  const S = STARTER_SETS.find((q) => q.id === src.set) || (src.svg ? null : STARTER_SETS[0]);
  const imp = importFaceSvg(src.svg || S!.svg, src.name || S?.name);
  const tracks: FaceRigLayer["tracks"] = {};
  for (const c of CONTROLS) if (c.def) tracks[c.key] = [{ t: 0, v: c.def }];
  return {
    kind: "facerig", visible: true, set: S ? S.name : src.name || "My face", z: 0, scale: 1, attach: null,
    parts: imp.parts, sphere: S ? { ...S.sphere } : { on: true, flat: 0.8 }, autoTurn: true,
    tracks, extras: [], colorEvents: [], exprs: [], warnings: imp.warnings
  };
}

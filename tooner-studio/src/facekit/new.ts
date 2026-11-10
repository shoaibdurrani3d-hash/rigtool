// A new Face Kit layer: the premade kit, or your own SVG drawn the same way.
import type { FaceKitLayer } from "../engine/types";
import { importKit } from "./import";
import { KIT_TEMPLATE } from "./kitTemplate";
import { addExpressionSet } from "./expressions";

export function newFaceKit(svg?: string, name?: string): Omit<FaceKitLayer, "id" | "name" | "x" | "y"> & { warnings: string[] } {
  const imp = importKit(svg || KIT_TEMPLATE);
  const L = {
    kind: "facekit", visible: true, set: name || "Toon kit", z: 0, scale: 1, attach: null, radius: imp.radius,
    parts: imp.parts, poseKeys: {}, tracks: {}, extras: [], colorEvents: [], exprs: [],
    blink: { auto: false, every: 3.2, random: 1.2, frames: 6, double: 0.15, seed: Math.floor(Math.random() * 1000) },
    warnings: imp.warnings
  };
  addExpressionSet(L as unknown as FaceKitLayer);          // the 35 expressions + the eyes' detail lines
  return L as Omit<FaceKitLayer, "id" | "name" | "x" | "y"> & { warnings: string[] };
}

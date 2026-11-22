// Phase 14F: vector layers use the scene's lights. No second lighting system: a vector layer is handed to the same
// lightBuffer / castShadow as a character (cel band, ambient tint, rim, point lights with falloff, cast ground shadow).
//   object   = a set piece / character-like layer: shaded + rim + cast shadow, point lights fall off by its distance
//   backdrop = sky / far / floor-like layers: ambient tint (+ a pool of light from near point lights)
//   none     = "No light" (emissive: moon, flames, window glows, sky): drawn exactly as drawn
import { bbox } from "../vector/geom";
import type { ShapeLayer } from "./types";
import type { LitAnchor } from "./lighting";

export type LightRole = "none" | "backdrop" | "object";
export type LitAs = "auto" | "object" | "backdrop";

// names that are light sources or the sky: imported as "No light"
export const EMISSIVE_NAME = /sky|star|moon|sun\b|flame|fire|glow|lamp|window|torch|neon|candle|spark/i;

export function shapeLightRole(l: ShapeLayer): LightRole {
  if (l.unlit) return "none";
  if (l.litAs === "object" || l.litAs === "backdrop") return l.litAs;
  if (l.bleed && Object.keys(l.bleed).length) return "backdrop";          // a frame-sized rectangle: sky, ground, page
  if ((l.depth ?? 1) <= 0.35) return "backdrop";                           // far away
  return "object";
}

// where the layer stands (world): bottom centre of its drawing at its depth, and how tall it is
export function shapeLightAnchor(l: ShapeLayer): LitAnchor {
  const b = bbox(l.paths), r = (l.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
  const bx = (b.x0 + b.x1) / 2, by = b.y1;
  return { foot: [l.x + (bx * cr - by * sr) * l.scale, l.y + (bx * sr + by * cr) * l.scale, l.z], size: Math.max(1, (b.y1 - b.y0) * l.scale), s: 1, full: true };
}

// what render hands to the lighting pass (undefined = drawn unlit)
export function shapeLighting(l: ShapeLayer): { A: LitAnchor; mode: "full" | "tint"; cast: boolean } | undefined {
  const role = shapeLightRole(l);
  if (role === "none") return undefined;
  const A = shapeLightAnchor(l);
  return role === "object" ? { A, mode: "full", cast: !l.noCast } : { A, mode: "tint", cast: false };
}

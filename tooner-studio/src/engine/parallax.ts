// Phase 14A: parallax for screen-fixed backgrounds. A layer's Depth says how much of the camera's
// move it follows: 0 = painted on the sky (never moves), 1 = moves like the ground at depth 0,
// above 1 = foreground (moves faster, zooms more). No depth = the old behaviour (ignores the camera).
import { focalFor } from "./camera";
import type { CameraState } from "./types";

export interface ParallaxXf { dx: number; dy: number; zoom: number }

// camera pan (world px at depth 0) and zoom (1 = the comp's own framing) -> how this layer shifts / scales
export function parallaxFor(depth: number | undefined, cs: CameraState, W: number, H: number): ParallaxXf {
  if (!depth) return { dx: 0, dy: 0, zoom: 1 };
  const pan = [cs.tx - W / 2, cs.ty - H / 2], zoomCam = focalFor(cs.fov, H) / Math.max(1, cs.dist);
  return { dx: -pan[0] * depth, dy: -pan[1] * depth, zoom: Math.max(0.05, 1 + (zoomCam - 1) * depth) };
}

// place a cover-fitted image of natural size w x h on a W x H frame with a parallax shift; the shift
// is clamped so the image edge never shows inside the frame (give it overscan > 1 for room to travel)
export function parallaxRect(w: number, h: number, W: number, H: number, xf: ParallaxXf, overscan = 1) {
  const k = Math.max(W / w, H / h) * Math.max(1, overscan) * xf.zoom, rw = w * k, rh = h * k;
  const mx = Math.max(0, (rw - W) / 2), my = Math.max(0, (rh - H) / 2);
  const dx = Math.max(-mx, Math.min(mx, xf.dx)), dy = Math.max(-my, Math.min(my, xf.dy));
  return { x: (W - rw) / 2 + dx, y: (H - rh) / 2 + dy, w: rw, h: rh };
}

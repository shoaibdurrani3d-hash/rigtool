// 14C: turn cut pieces into scene objects (props): each is cropped to its own bounds, so its pivot is the object itself, and it
// has position / turn / roll / scale / opacity as timeline tracks (animatable), shows in the Map, and sits at a depth in the scene.
import type { Pix } from "./cutout";
import { cropPix } from "./imageops";
import { cameraStateAt } from "./camera";
import type { ImageLayer, Key, Project, PropLayer } from "./types";

export interface Bounds { x0: number; y0: number; x1: number; y1: number }          // inclusive pixel box

// the box around the visible pixels (alpha above `min`), with a small margin; null if the piece is empty
export function alphaBounds(p: Pix, min = 8, margin = 2): Bounds | null {
  let x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3] > min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return { x0: Math.max(0, x0 - margin), y0: Math.max(0, y0 - margin), x1: Math.min(p.width - 1, x1 + margin), y1: Math.min(p.height - 1, y1 + margin) };
}
export function cropTo(p: Pix, b: Bounds): Pix { return cropPix(p, b.x0, b.y0, b.x1 - b.x0 + 1, b.y1 - b.y0 + 1); }

// split a piece into separate objects: the connected visible regions (a few small bits are gathered into one extra piece)
export function separateObjects(p: Pix, opts: { minShare?: number; min?: number } = {}): { pix: Pix; area: number }[] {
  const { width: w, height: h } = p, min = opts.min ?? 8, minPix = Math.max(4, Math.round((opts.minShare ?? 0.004) * w * h));
  const label = new Int32Array(w * h).fill(-1), areas: number[] = [];
  for (let s = 0; s < label.length; s++) {
    if (label[s] >= 0 || p.data[s * 4 + 3] <= min) continue;
    const id = areas.length, q = [s]; label[s] = id; let n = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi], x = i % w, y = (i - x) / w; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (label[j] < 0 && p.data[j * 4 + 3] > min) { label[j] = id; q.push(j); } }
    }
    areas.push(n);
  }
  const keep = areas.map((a) => a >= minPix), groups: number[] = [];       // group id per component: big ones alone, small ones together (-2)
  areas.forEach((_, i) => groups.push(keep[i] ? i : -2));
  const ids = Array.from(new Set(groups)).sort((a, b) => (a === -2 ? 1 : b === -2 ? -1 : areas[b] - areas[a]));
  return ids.map((g) => {
    const d = new Uint8ClampedArray(p.data.length); let area = 0;
    for (let i = 0; i < label.length; i++) if (label[i] >= 0 && groups[label[i]] === g) { d.set(p.data.subarray(i * 4, i * 4 + 4), i * 4); area++; }
    return { pix: { data: d, width: w, height: h }, area };
  });
}

// ---- placement ------------------------------------------------------------------------------------------------------
// With the camera at rest, something at depth z is drawn 1 / k times smaller (k = (dist + z) / dist) and pulled toward the
// middle of the frame; growing it by k and pushing it out by k keeps it exactly where it was on screen.
export function depthFactor(project: Project, z: number): { k: number; cx: number; cy: number } {
  const cs = cameraStateAt(project.camera, 0);
  return { k: (cs.dist + z) / cs.dist, cx: cs.tx, cy: cs.ty };
}

export interface PieceSource { kind: "cover"; w: number; h: number; zoom: number }                  // a screen-fixed background (natural w x h, shown cover-fitted)
export interface PieceSourceFree { kind: "free"; layer: ImageLayer }                               // a picture placed in the scene

const track = (v: number): Key<number>[] => [{ t: 0, v }];

// the prop for one piece. `b` = where the piece sits in the source picture (natural px); z = its depth in the scene.
export function pieceToProp(project: Project, art: Pix, b: Bounds, src: ImageLayer, o: { name: string; z?: number; src?: string; unlit?: boolean }): PropLayer {
  const W = project.width, H = project.height, bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  let sx: number, sy: number, scale: number, z = o.z ?? 0;
  if (src.fit === "cover") {
    const kc = Math.max(W / src.w, H / src.h);                                                     // how the background is fitted to the frame
    sx = (W - src.w * kc) / 2 + (b.x0 + bw / 2) * kc; sy = (H - src.h * kc) / 2 + (b.y0 + bh / 2) * kc; scale = kc;
    const D = depthFactor(project, z);
    sx = D.cx + (sx - D.cx) * D.k; sy = D.cy + (sy - D.cy) * D.k; scale *= D.k;                    // same look at rest, whatever the depth
  } else {
    sx = src.x + (b.x0 + bw / 2 - src.w / 2) * src.scale; sy = src.y + (b.y0 + bh / 2 - src.h / 2) * src.scale; scale = src.scale; z = o.z ?? src.z - 5;
  }
  const url = o.src || "";
  return {
    id: "prop_" + Math.random().toString(36).slice(2, 9), kind: "prop", name: o.name, visible: true,
    items: [{ kind: "image", src: url, w: bw, h: bh, m: [1, 0, 0, 1, 0, 0] }], w: bw, h: bh, z,
    tracks: { x: track(sx), y: track(sy), z: track(z), rx: track(0), ry: track(0), rot: track(0), scale: track(scale), opacity: track(1) },
    billboard: false,            // a card standing in the world: turn it in the Map, it keeps its place when the camera moves
    unlit: o.unlit !== false     // looks exactly like the picture; "lit by the scene's lights" is a switch in its panel
  };
}

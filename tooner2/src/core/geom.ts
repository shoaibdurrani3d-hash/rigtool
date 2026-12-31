// Geometry shared by the main thread and the raster workers: affine maths, camera parallax, local bounds, Path2D building, paints, content hashes.
import type { BNode, Camera, Geom, Paint, Scene, SceneNode, Stroke, Texture, Transform } from "./types";

export type Aff = [number, number, number, number, number, number];      // x' = a x + c y + e, y' = b x + d y + f
// Z (depth toward the viewer, Cartoon Animator's Z): a perspective size about the object's own origin - Z_FOCAL units = the camera's
// distance, so z = 500 is twice as big, z = -1000 half as big. Drawing order: zSorted (core/doc.ts).
export const Z_FOCAL = 1000;
export const zScale = (z: number | undefined) => (z ? Z_FOCAL / (Z_FOCAL - Math.min(z, Z_FOCAL * 0.9)) : 1);
export const affOf = (t: Transform): Aff => {
  const r = (t.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), P = zScale(t.z);
  const k = t.k ?? 0; return [c * t.sx * P, s * t.sx * P, (c * k - s * t.sy) * P, (s * k + c * t.sy) * P, t.x, t.y];
};
export const affMul = (m: Aff, n: Aff): Aff => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const affInv = (m: Aff): Aff => {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-12;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
};
export const affApply = (m: Aff, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const affScale = (m: Aff) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export const IDA: Aff = [1, 0, 0, 1, 0, 0];

// 2D camera with parallax: a layer at depth d moves by d x the camera move and zooms by 1 + (zoom - 1) d around the frame centre
// (d = 0: fixed to the frame (sky), d = 1: the main plane, d > 1: foreground, moves more). Camera at rest = identity.
export function camAff(cam: Camera | undefined, fw: number, fh: number, depth: number): Aff {
  if (!cam || (cam.x === 0 && cam.y === 0 && cam.zoom === 1 && !cam.dolly)) return IDA;
  const s = Math.max(0.01, (1 + (cam.zoom - 1) * depth) * (cam.dolly ? Math.max(0.2, 1 + cam.dolly * (1 - depth)) : 1)), cx = fw / 2, cy = fh / 2;
  return [s, 0, 0, s, cx - s * (cx + cam.x * depth), cy - s * (cy + cam.y * depth)];
}
// the camera's tilt: the whole finished picture turned about the frame's middle (null = no tilt). Drawing (Renderer.render), the pointer and the
// canvas overlay (ui/viewPos.ts) go through this one matrix; camAff above stays straight, so what is drawn by position only (effects) turns too.
// Without `corners` it also comes just near enough that the tilted frame stays inside what the frame showed before (a sky moves less than the
// main plane: both are looked at).
export function camView(cam: Camera | undefined, fw: number, fh: number): Aff | null {
  if (!cam?.roll) return null;
  const a = (-cam.roll * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cx = fw / 2, cy = fh / 2; let k = 1;
  if (!cam.corners) { const hx = cx * Math.abs(c) + cy * Math.abs(s), hy = cx * Math.abs(s) + cy * Math.abs(c); for (const d of [1, 0.3]) { const z = Math.max(0.01, 1 + (cam.zoom - 1) * d); k = Math.max(k, hx / Math.max(cx, z * (cx - Math.abs(cam.x) * d)), hy / Math.max(cy, z * (cy - Math.abs(cam.y) * d))); } }
  return [k * c, k * s, -k * s, k * c, cx - k * (c * cx - s * cy), cy - k * (s * cx + c * cy)];
}
/** Depth 0 has two uses: a sky behind everything, and captions / logos stuck to the screen in front. The ones in front stay straight and sharp
 *  when the camera tilts or blurs by depth */
export function onScreen(scene: Scene, n: SceneNode): boolean {
  if (n.depth > 0) return false; let q: SceneNode = n; while (q.parent && scene.nodes[q.parent]) q = scene.nodes[q.parent];
  for (const id of scene.root) { if (id === q.id) return false; let r = scene.nodes[id]; if (!r?.visible) continue; while (r.kind === "group" && r.children.length && scene.nodes[r.children[0]]) r = scene.nodes[r.children[0]];      // (a generated sky's group says 1, what is in it 0)
    if (r.depth > 0) return true; } return true;
}
/** the camera's matrix for one node */
export const nodeCam = (scene: Scene, n: SceneNode, cam: Camera | undefined = scene.camera): Aff => cam?.roll && onScreen(scene, n) ? affInv(camView(scene.camera, scene.frame.w, scene.frame.h) ?? IDA) : camAff(cam, scene.frame.w, scene.frame.h, n.depth);
// world matrix of a node (parents first), seen through the scene camera
export function worldAff(scene: Scene, n: SceneNode, withCamera = true): Aff {
  let m = affOf(n.t), p = n.parent ? scene.nodes[n.parent] : undefined;
  while (p) { m = affMul(affOf(p.t), m); p = p.parent ? scene.nodes[p.parent] : undefined; }
  return withCamera ? affMul(nodeCam(scene, n), m) : m;
}

// ---- local bounds (geometry is centred on the node origin) -------------------
export interface Box { x0: number; y0: number; x1: number; y1: number }
export const KNOWN_BOX = new WeakMap<object, Box>();      // paths made from points (core/paths.ts geomOfPaths): their box is known already
const pathBox = new Map<string, Box>();
function boxOfPath(d: string): Box {
  const hit = pathBox.get(d);
  if (hit) return hit;
  const nums = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) { x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]); }
  const b = x1 >= x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 };
  if (pathBox.size > 5000) pathBox.clear();
  pathBox.set(d, b);
  return b;
}
const bezBox = new WeakMap<object, Box>();
// visit every cubic segment of a bezier node list
export function eachSeg(nodes: BNode[], closed: boolean, f: (p0: number[], c1: number[], c2: number[], p1: number[]) => void) {
  const n = nodes.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = nodes[i], b = nodes[(i + 1) % n];
    f([a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y]);
  }
}
export const cubicAt = (p0: number[], c1: number[], c2: number[], p1: number[], t: number): [number, number] => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * c1[0] + c * c2[0] + d * p1[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p1[1]];
};
function boxOfBezier(g: { nodes: BNode[]; closed: boolean }): Box {
  let b = bezBox.get(g);
  if (b) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const p of g.nodes) add(p.x, p.y);
  eachSeg(g.nodes, g.closed, (p0, c1, c2, p1) => { for (let i = 1; i < 16; i++) { const q = cubicAt(p0, c1, c2, p1, i / 16); add(q[0], q[1]); } });
  b = x1 >= x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 };
  bezBox.set(g, b);
  return b;
}
export function geomBox(g: Geom): Box {
  switch (g.type) {
    case "rect": return { x0: -g.w / 2, y0: -g.h / 2, x1: g.w / 2, y1: g.h / 2 };
    case "ellipse": return { x0: -g.rx, y0: -g.ry, x1: g.rx, y1: g.ry };
    case "polygon": return { x0: -g.radius, y0: -g.radius, x1: g.radius, y1: g.radius };
    case "path": return KNOWN_BOX.get(g) ?? boxOfPath(g.d);
    case "bezier": return boxOfBezier(g);
    case "multi": return boxOfMulti(g);
    case "text": return textBox(g);
  }
}
// text (story captions / dialogue): lines centred on the origin; the width is estimated from the character count (no font metrics off-thread)
export const textLines = (g: { text: string }) => g.text.split("\n");
// the CSS font of a text geom
export const textFont = (g: { size: number; font?: string; bold?: boolean; italic?: boolean; weight?: number }) => `${g.italic ? "italic " : ""}${g.weight ?? (g.bold ? 700 : 400)} ${g.size}px ${g.font || "system-ui, 'Segoe UI', sans-serif"}`;
// measured line widths (real font metrics where a canvas exists - page and raster workers - else an estimate); cleared when fonts load
let mctx: OffscreenCanvasRenderingContext2D | null | undefined; const mcache = new Map<string, number>();
export function measureLine(line: string, font: string, size: number, bold = false): number {
  if (mctx === undefined) mctx = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d") : null;
  if (!mctx) return line.length * size * (bold ? 0.6 : 0.56);
  const k = font + "\u0000" + line; let w = mcache.get(k);
  if (w === undefined) { if (mcache.size > 20000) mcache.clear(); mctx.font = font; w = mctx.measureText(line).width; mcache.set(k, w); }
  return w;
}
export const clearTextMeasures = () => mcache.clear();
export function textBox(g: { text: string; size: number; font?: string; bold?: boolean; italic?: boolean; weight?: number; skew?: number; align?: string; lead?: number }): Box {
  const L = textLines(g), f = textFont(g), pad = g.size * 0.12, sk = Math.abs(Math.tan(((g.skew ?? 0) * Math.PI) / 180)) * g.size * 0.6;
  const w = Math.max(1, ...L.map((l) => measureLine(l, f, g.size, g.bold))) + pad * 2 + sk * 2, h = L.length * g.size * (g.lead ?? 1.25) + pad;
  const x0 = g.align === "left" ? -pad - sk : g.align === "right" ? -w + pad + sk : -w / 2;
  return { x0, y0: -h / 2, x1: x0 + w, y1: h / 2 };
}
const multiBox = new WeakMap<object, Box>();
function boxOfMulti(g: { parts: Geom[] }): Box {
  let b = multiBox.get(g);
  if (b) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of g.parts) { const q = geomBox(p); x0 = Math.min(x0, q.x0); y0 = Math.min(y0, q.y0); x1 = Math.max(x1, q.x1); y1 = Math.max(y1, q.y1); }
  b = x1 >= x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 0, y1: 0 };
  multiBox.set(g, b);
  return b;
}
export const strokePad = (s: Stroke | null) => (s && s.width > 0 ? (s.brush ? s.width * (0.72 + (s.brush.r.scat?.on ? s.brush.r.scat.scatter * 0.5 : 0)) + 1 : (s.width / 2) * (s.pen ? Math.hypot(...s.pen) : 1) + 1) : 1);      // a brush stroke: its dabs (square tips, scatter) reach further

// ---- drawing -----------------------------------------------------------------
type P2D = { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void; closePath(): void; ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number): void; roundRect?(x: number, y: number, w: number, h: number, r: number): void; rect(x: number, y: number, w: number, h: number): void };
export function tracePath(p: P2D, g: Geom) {
  switch (g.type) {
    case "rect": if (g.r && p.roundRect) p.roundRect(-g.w / 2, -g.h / 2, g.w, g.h, Math.min(g.r, g.w / 2, g.h / 2)); else p.rect(-g.w / 2, -g.h / 2, g.w, g.h); break;
    case "ellipse": p.ellipse(0, 0, Math.max(0, g.rx), Math.max(0, g.ry), 0, 0, Math.PI * 2); break;
    case "polygon": {
      const n = Math.max(3, Math.round(g.sides)), star = g.star && g.star > 0 && g.star < 1, k = star ? n * 2 : n;
      for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / k, r = star && i % 2 ? g.radius * g.star! : g.radius; if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r); else p.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      p.closePath();
      break;
    }
    case "bezier": {
      if (!g.nodes.length) break;
      p.moveTo(g.nodes[0].x, g.nodes[0].y);
      eachSeg(g.nodes, g.closed, (_p0, c1, c2, p1) => p.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], p1[0], p1[1]));
      if (g.closed) p.closePath();
      break;
    }
    case "path": case "multi": break;      // built from the path data (see pathOf)
    case "text": { const b = textBox(g); p.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); break; }      // its box (hit tests, outlines)
  }
}
/** the path for a stroke: sub-paths that are only one point repeated are left out (the canvas draws a dot for "M a L a L a"; a hidden
 *  line shrunk to a point must draw nothing, as on the GPU path). Only absolute M / L / C / Q / Z paths are checked; anything else is kept */
const pointOnly = (sp: string) => { if (/[a-z]/.test(sp.replace(/e-?\d/gi, ""))) return false; const n = sp.match(/-?\d*\.?\d+(?:e-?\d+)?/gi); if (!n || n.length < 4) return false; for (let i = 2; i < n.length; i += 2) if (n[i] !== n[0] || n[i + 1] !== n[1]) return false; return true; };
function strokePathOf(g: Geom): Path2D {
  if (g.type !== "path" || !/M[^M]*M|L/.test(g.d)) return pathOf(g);
  const sps = g.d.split(/(?=M)/), keep = sps.filter((sp) => !pointOnly(sp));
  return keep.length === sps.length ? pathOf(g) : new Path2D(keep.join(" ") || "M 0 0");
}
export function pathOf(g: Geom): Path2D {
  if (g.type === "path") return new Path2D(g.d);
  if (g.type === "multi") { const p = new Path2D(); for (const q of g.parts) p.addPath(pathOf(q)); return p; }
  const p = new Path2D();
  tracePath(p as unknown as P2D, g);
  return p;
}

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
const hexRgb = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})/i.exec(c.trim()); const v = m ? parseInt(m[1], 16) : 0x808080; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
// freeform gradient: colour points blended by inverse distance (power 2, "smooth" softens), computed on a small grid and drawn smoothed into the shape
const FF = new WeakMap<object, { cv: OffscreenCanvas; box: Box }>();
function freeformCanvas(p: Extract<Paint, { type: "freeform" }>, box: Box) {
  const hit = FF.get(p);
  if (hit && hit.box.x0 === box.x0 && hit.box.y0 === box.y0 && hit.box.x1 === box.x1 && hit.box.y1 === box.y1) return hit.cv;
  const N = 64, cv = new OffscreenCanvas(N, N), ctx = cv.getContext("2d")!, img = ctx.createImageData(N, N), pts = p.points.map((q) => ({ x: q.x, y: q.y, c: hexRgb(q.color), kx: 1 / Math.max(0.05, q.rx ?? 1), ky: 1 / Math.max(0.05, q.ry ?? 1), cs: Math.cos(((q.rot ?? 0) * Math.PI) / 180), sn: Math.sin(((q.rot ?? 0) * Math.PI) / 180) }));
  const w = box.x1 - box.x0 || 1, h = box.y1 - box.y0 || 1, pw = 2 * (1 + (p.smooth ?? 0.5)), eps = (w + h) * 1e-4;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = box.x0 + ((i + 0.5) / N) * w, y = box.y0 + ((j + 0.5) / N) * h;
    let r = 0, g = 0, b = 0, ws = 0;
    for (const q of pts) { const dx = x - q.x, dy = y - q.y, d = Math.hypot((dx * q.cs + dy * q.sn) * q.kx, (dy * q.cs - dx * q.sn) * q.ky) + eps, wt = 1 / Math.pow(d, pw); r += q.c[0] * wt; g += q.c[1] * wt; b += q.c[2] * wt; ws += wt; }
    const o = (j * N + i) * 4; img.data[o] = r / ws; img.data[o + 1] = g / ws; img.data[o + 2] = b / ws; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  FF.set(p, { cv, box });
  return cv;
}
// pattern: vector primitives in local units (re-rasterised with the shape, so it stays sharp at any zoom)
function drawPattern(ctx: Ctx, p: Extract<Paint, { type: "pattern" }>, box: Box) {
  const s = Math.max(0.5, p.scale), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2 + s;
  const step = Math.max(s, (2 * R) / 400);      // never more than ~400 x 400 primitives
  if (p.bg) { ctx.fillStyle = p.bg; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate((p.angle * Math.PI) / 180);
  ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
  const sz = Math.max(0.02, Math.min(1, p.size));
  if (p.kind === "dots") { ctx.beginPath(); for (let y = -R; y <= R; y += step) for (let x = -R; x <= R; x += step) { ctx.moveTo(x + (sz * step) / 2, y); ctx.arc(x, y, (sz * step) / 2, 0, Math.PI * 2); } ctx.fill(); }
  else if (p.kind === "stripes") { for (let x = -R; x <= R; x += step) ctx.fillRect(x, -R, sz * step, 2 * R); }
  else if (p.kind === "hatch" || p.kind === "grid") { ctx.lineWidth = sz * step * 0.5; ctx.beginPath(); for (let x = -R; x <= R; x += step) { ctx.moveTo(x, -R); ctx.lineTo(x, R); if (p.kind === "grid") { ctx.moveTo(-R, x); ctx.lineTo(R, x); } } ctx.stroke(); }
  else if (p.kind === "checker") { for (let y = -R, j = 0; y <= R; y += step, j++) for (let x = -R, i = 0; x <= R; x += step, i++) if ((i + j) % 2) ctx.fillRect(x, y, step, step); }
  ctx.restore();
}
// textures (image / vector tile) for "texture" fills: registered per thread (main + each raster worker) before shapes that use them are drawn
const TEX = new Map<string, { t: Texture; img?: ImageBitmap }>();
export const texReady = (id: string) => TEX.has(id);
export const texImage = (id: string): ImageBitmap | undefined => TEX.get(id)?.img;      // object maps: an imported normal / mask picture
export async function loadTexture(t: Texture): Promise<void> {
  if (TEX.has(t.id)) return;
  if (t.kind === "vector") { TEX.set(t.id, { t }); return; }
  try { const blob = await (await fetch(t.data)).blob(); TEX.set(t.id, { t, img: await createImageBitmap(blob) }); }
  catch { TEX.set(t.id, { t }); }      // a broken picture: drawn as the background colour only
}
function drawTexture(ctx: Ctx, p: Extract<Paint, { type: "texture" }>, box: Box) {
  if (p.bg) { ctx.fillStyle = p.bg; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); }
  const T = TEX.get(p.tex);
  if (T) {
    const tw = Math.max(0.5, p.scale), k = tw / Math.max(1e-6, T.t.w), th = T.t.h * k, a = (p.angle * Math.PI) / 180;
    ctx.save(); ctx.translate(p.ox, p.oy); ctx.rotate(a);
    const R = Math.hypot(box.x1 - box.x0, box.y1 - box.y0) + Math.hypot(p.ox - (box.x0 + box.x1) / 2, p.oy - (box.y0 + box.y1) / 2) + tw + th;
    let nx = Math.ceil(R / tw), ny = Math.ceil(R / th);
    const lim = 60; if (nx > lim || ny > lim) { const f = Math.max(nx, ny) / lim; nx = Math.ceil(nx / f); ny = Math.ceil(ny / f); }      // never more than 120 x 120 tiles (tiny scale)
    if (T.img) { const pat = ctx.createPattern(T.img, "repeat"); if (pat) { pat.setTransform(new DOMMatrix().scale(k, k)); ctx.fillStyle = pat; ctx.fillRect(-R, -R, 2 * R, 2 * R); } }
    else if (T.t.kind === "vector") {
      for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) for (const sh of T.t.shapes) {
        ctx.save(); ctx.translate(i * tw + sh.t.x * k, j * th + sh.t.y * k); ctx.rotate((sh.t.rot * Math.PI) / 180); ctx.scale(sh.t.sx * k, sh.t.sy * k);
        paintShape(ctx, sh.geom, sh.fill, sh.stroke); ctx.restore();
      }
    }
    ctx.restore();
  }
  if (p.tintAmount > 0) { ctx.globalAlpha = Math.min(1, p.tintAmount); ctx.fillStyle = p.tint; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.globalAlpha = 1; }
}
export function paintFill(ctx: Ctx, path: Path2D, fill: Paint, box: Box, rule: CanvasFillRule = "nonzero") {
  if (fill.type === "solid") { ctx.fillStyle = fill.color; ctx.fill(path, rule); return; }
  if (fill.type === "linear" || fill.type === "radial") {
    const g = fill.type === "linear" ? ctx.createLinearGradient(fill.x0, fill.y0, fill.x1, fill.y1) : ctx.createRadialGradient(fill.cx, fill.cy, 0, fill.cx, fill.cy, Math.max(0.001, fill.r));
    const st = [...fill.stops].sort((a, b) => a.at - b.at);
    for (const s of st) g.addColorStop(Math.max(0, Math.min(1, s.at)), s.color);
    if (!st.length) g.addColorStop(0, "#808080");
    ctx.fillStyle = g; ctx.fill(path, rule); return;
  }
  ctx.save(); ctx.clip(path, rule);
  if (fill.type === "freeform") { if (fill.points.length) { ctx.imageSmoothingEnabled = true; ctx.drawImage(freeformCanvas(fill, box), box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); } }
  else if (fill.type === "texture") drawTexture(ctx, fill, box);
  else drawPattern(ctx, fill, box);
  ctx.restore();
}
// paint the shape into a 2D context whose transform already maps local units to pixels
export function paintShape(ctx: Ctx, g: Geom, fill: Paint | null, stroke: Stroke | null, blurPx = 0) {
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  if (g.type === "multi") {      // each outline filled on its own: overlaps join into one silhouette (no winding holes, no double darkening)
    const box = geomBox(g);
    if (fill) for (const q of g.parts) paintFill(ctx, pathOf(q), fill, box);
    ctx.filter = "none";
    return;
  }
  if (g.type === "text") { paintText(ctx, g, fill, stroke); if (blurPx > 0) ctx.filter = "none"; return; }
  const p = pathOf(g), box = geomBox(g);
  if (fill && (g.type !== "bezier" || g.closed)) paintFill(ctx, p, fill, box, g.type === "path" && g.evenodd ? "evenodd" : "nonzero");
  if (stroke && stroke.width > 0) { ctx.strokeStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.lineJoin = "round"; ctx.lineCap = "round"; if (stroke.dash) ctx.setLineDash([stroke.dash, stroke.dash * 0.8]); if (stroke.pen) { const [a, b, c, d] = stroke.pen, k = a * d - b * c || 1, q = new Path2D(); q.addPath(strokePathOf(g), new DOMMatrix([d / k, -b / k, -c / k, a / k, 0, 0])); ctx.save(); ctx.transform(a, b, c, d, 0, 0); ctx.stroke(q); ctx.restore(); } else ctx.stroke(strokePathOf(g)); if (stroke.dash) ctx.setLineDash([]); }
  if (blurPx > 0) ctx.filter = "none";
}
function paintText(ctx: Ctx, g: Extract<Geom, { type: "text" }>, fill: Paint | null, stroke: Stroke | null) {
  const L = textLines(g), lh = g.size * (g.lead ?? 1.25), y0 = -((L.length - 1) * lh) / 2;
  ctx.save();
  if (g.skew) ctx.transform(1, 0, -Math.tan((g.skew * Math.PI) / 180), 1, 0, 0);      // slant
  ctx.font = textFont(g);
  ctx.textAlign = (g.align ?? "center") as CanvasTextAlign; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  let fs: string | CanvasGradient = "#fff";
  if (fill) {
    if (fill.type === "solid") fs = fill.color;
    else if (fill.type === "linear" || fill.type === "radial") {      // a real gradient across the text (positions in the text's own units)
      const gr = fill.type === "linear" ? ctx.createLinearGradient(fill.x0, fill.y0, fill.x1, fill.y1) : ctx.createRadialGradient(fill.cx, fill.cy, 0, fill.cx, fill.cy, Math.max(1e-3, fill.r));
      for (const st of fill.stops) { try { gr.addColorStop(Math.max(0, Math.min(1, st.at)), st.color); } catch { /* bad colour */ } }
      fs = gr;
    } else if ("color" in fill) fs = (fill as { color: string }).color;
  }
  L.forEach((l, i) => {
    if (stroke && stroke.width > 0) { ctx.strokeStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.strokeText(l, 0, y0 + i * lh); }
    if (fill) { ctx.fillStyle = fs; ctx.fillText(l, 0, y0 + i * lh); }
  });
  ctx.restore();
}
// the glow sprite: the silhouette in the glow colour, blurred (drawn additively behind the shape)
export function paintGlow(ctx: Ctx, g: Geom, color: string, blurPx: number) {
  ctx.filter = `blur(${Math.max(0.5, blurPx)}px)`;
  ctx.fillStyle = color;
  const p = pathOf(g);
  if (g.type !== "bezier" || g.closed) ctx.fill(p); else { ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.stroke(p); }
  ctx.filter = "none";
}

// ---- content hash (what the raster depends on) ---------------------------------
export function hashStr(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}
export const contentKey = (g: Geom, fill: Paint | null, stroke: Stroke | null) => hashStr(JSON.stringify([g, fill, stroke]));      // (VFX: a drawing used as a particle, the outline of an object with a shader effect)

// move a bezier path so its box is centred on the node origin; returns the offset to add to the node position
export function recentre(nodes: BNode[], closed: boolean): { nodes: BNode[]; cx: number; cy: number } {
  const b = boxOfBezier({ nodes, closed }), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { nodes: nodes.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy })), cx, cy };
}

// Phase 14E: an SVG imported as vector layers. Each top-level group of the SVG (an Illustrator layer such as
// "sky", "house", "tree") becomes one Shape layer that keeps every path's own fills, strokes, gradients and
// dashes (looks + pathLook). Shape layers gain keyframes (x y z rot scale opacity depth), a parallax depth
// and shape keys (morph targets). A shape layer without any of this is drawn exactly as before.
import { collect, isSvgDrawable, prepSvg, svgNodeName, type VecItem, type PartItem } from "../rig/svg";
import { mapPath, type VPath } from "../vector/geom";
import { morphPath } from "../vector/muscle";
import type { Appearance } from "../vector/stroke";
import { evalKeys, setKey } from "./keys";
import { uid } from "./project";
import type { Project, ShapeLayer } from "./types";

// ------------------------------------------------------------------ import --
export interface SvgLayerGroup { name: string; items: VecItem[] }
export interface SvgLayers { width: number; height: number; groups: SvgLayerGroup[]; warnings: string[] }

// top-level groups -> one entry each (deeper groups flattened, drawing order kept); loose top-level shapes -> one entry named after the file
export function importSvgLayers(text: string, fileName = "SVG"): SvgLayers {
  const { css, ids, width, height, container, m0, st0, warnings } = prepSvg(text);
  const groups: SvgLayerGroup[] = [];
  let loose: SvgLayerGroup | null = null, n = 0;
  const base = fileName.replace(/\.[^.]+$/, "") || "SVG";
  const vec = (items: PartItem[]) => {
    if (items.some((i) => i.kind === "image")) warnings.push("Embedded bitmaps inside a vector layer were skipped (import them as pictures).");
    return items.filter((i): i is VecItem => i.kind === "vector");
  };
  for (const c of container.children) {
    if (!isSvgDrawable(c)) continue;
    const items: PartItem[] = [];
    collect(c, m0, st0, items, css, ids, warnings, 1);
    const v = vec(items);
    if (!v.length) continue;
    if (c.tag === "g") { n++; groups.push({ name: svgNodeName(c) || "Layer " + n, items: v }); }
    else if (loose) loose.items.push(...v);
    else { loose = { name: base, items: v }; groups.push(loose); }   // stays at the place of its first shape in the stack
  }
  return { width, height, groups, warnings: Array.from(new Set(warnings)) };
}

// parallax depth for layer i of n (back -> front): sky 0.1 ... foreground 1.3
export function depthFromOrder(i: number, n: number): number {
  if (n <= 1) return 1;
  return Math.round((0.1 + (1.2 * i) / (n - 1)) * 100) / 100;
}

// the groups as Shape layers, placed so the art fills the frame like a cover-fitted picture at the camera's rest framing
export function vectorLayersFromSvg(p: Project, svg: SvgLayers, opts: { parallax?: boolean } = {}): ShapeLayer[] {
  const cb = p.camera.base, W = p.width, H = p.height;
  const k = Math.max(W / svg.width, H / svg.height), ox = cb.tx - W / 2 + (W - svg.width * k) / 2, oy = cb.ty - H / 2 + (H - svg.height * k) / 2;
  return svg.groups.map((g, i) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const it of g.items) for (const q of it.paths) for (const nd of q.nodes) { x0 = Math.min(x0, nd.x); y0 = Math.min(y0, nd.y); x1 = Math.max(x1, nd.x); y1 = Math.max(y1, nd.y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const paths: VPath[] = [], pathLook: number[] = [], looks: Appearance[] = [];
    g.items.forEach((it, j) => { looks.push(it.appearance); for (const q of it.paths) { paths.push(mapPath(q, (x, y) => [x - cx, y - cy])); pathLook.push(j); } });
    const L: ShapeLayer = {
      id: uid("shape"), kind: "shape", name: g.name, visible: true, paths, x: ox + cx * k, y: oy + cy * k, z: 0, rotation: 0, scale: k,
      appearance: looks[0] ? JSON.parse(JSON.stringify(looks[0])) : { items: [] }, looks, pathLook, opacity: 1
    };
    if (opts.parallax) L.depth = depthFromOrder(i, svg.groups.length);
    return L;
  });
}

// ------------------------------------------------------- keyable channels --
// track name -> layer field
export const SHAPE_CHANNELS = { x: "x", y: "y", z: "z", rot: "rotation", scale: "scale", opacity: "opacity", depth: "depth" } as const;
export type ShapeChannel = keyof typeof SHAPE_CHANNELS;
const baseOf = (l: ShapeLayer, k: ShapeChannel): number => {
  const v = l[SHAPE_CHANNELS[k]];
  return v ?? (k === "opacity" || k === "depth" ? 1 : 0);
};
export const isShapeAnim = (l: ShapeLayer, k: string) => !!l.tracks?.[k]?.length;
// a channel's value at t: its keyframes when the stopwatch is on, otherwise the layer's own value
export function shapeVal(l: ShapeLayer, k: ShapeChannel, t: number): number {
  return isShapeAnim(l, k) ? evalKeys(l.tracks![k], t, baseOf(l, k)) : baseOf(l, k);
}
// set a channel: keyed at t when animated, otherwise the one value
export function setShapeVal(l: ShapeLayer, k: ShapeChannel, t: number, v: number) {
  if (isShapeAnim(l, k)) l.tracks![k] = setKey(l.tracks![k], t, v);
  else (l as unknown as Record<string, number>)[SHAPE_CHANNELS[k]] = v;
}
// stopwatch: on = one key at t with the current value; off = keys removed, the value at t stays
export function toggleShapeAnim(l: ShapeLayer, k: ShapeChannel, t: number) {
  const v = shapeVal(l, k, t);
  if (isShapeAnim(l, k)) { delete l.tracks![k]; (l as unknown as Record<string, number>)[SHAPE_CHANNELS[k]] = v; }
  else l.tracks = { ...(l.tracks || {}), [k]: [{ t, v, ease: "smooth" }] };
  l.trackAnim = { ...(l.trackAnim || {}), [k]: isShapeAnim(l, k) };
}
// ◆: add a key at t (starts animating) or remove the key that is there
export function toggleShapeKeyAt(l: ShapeLayer, k: ShapeChannel, t: number) {
  const tr = l.tracks?.[k];
  if (tr?.some((q) => Math.abs(q.t - t) < 1e-3)) {
    const rest = tr.filter((q) => Math.abs(q.t - t) >= 1e-3);
    if (rest.length) l.tracks![k] = rest; else toggleShapeAnim(l, k, t);
    return;
  }
  if (!tr?.length) { toggleShapeAnim(l, k, t); return; }
  l.tracks![k] = setKey(tr, t, shapeVal(l, k, t));
}

// --------------------------------------------------------------- shape keys --
// why a key cannot morph this drawing (null = it can)
export function shapeKeyProblem(paths: VPath[], key: { paths: VPath[] }): string | null {
  if (key.paths.length !== paths.length) return `The drawing has ${paths.length} paths, the key has ${key.paths.length}: it cannot morph. Save the key again from the current points.`;
  const bad = paths.findIndex((q, i) => q.nodes.length !== key.paths[i].nodes.length);
  if (bad >= 0) return `Path ${bad + 1} has ${paths[bad].nodes.length} points, the key has ${key.paths[bad].nodes.length}: it cannot morph. Add / remove the same points, or save the key again.`;
  return null;
}
export function saveShapeKey(l: ShapeLayer, name?: string): string {
  const id = uid("sk");
  l.shapeKeys = [...(l.shapeKeys || []), { id, name: name || "Key " + ((l.shapeKeys?.length || 0) + 1), paths: JSON.parse(JSON.stringify(l.paths)) }];
  return id;
}
export const shapeKeyTrack = (id: string) => "shape." + id;
export function shapeKeyWeight(l: ShapeLayer, id: string, t: number): number { return evalKeys(l.tracks?.[shapeKeyTrack(id)], t, 0); }
// the drawing at t: the base points blended toward every key with a weight (keys that do not match are left out)
export function morphedPaths(l: ShapeLayer, t: number): VPath[] {
  if (!l.shapeKeys?.length) return l.paths;
  let paths = l.paths;
  for (const k of l.shapeKeys) {
    const w = shapeKeyWeight(l, k.id, t);
    if (w <= 1e-4 || shapeKeyProblem(l.paths, k)) continue;
    paths = paths.map((q, i) => morphPath(q, k.paths[i], w));
  }
  return paths;
}

// ----------------------------------------------------------- placement ----
// the layer as it is at t: keyed channels, shape keys, and the parallax depth turned into a real
// distance (and size) that looks the same at the camera's rest framing but moves less / more when it pans
export function shapeAt(l: ShapeLayer, p: Project, t: number): ShapeLayer {
  if (!l.tracks && l.depth === undefined && !l.shapeKeys?.length) return l;
  let x = shapeVal(l, "x", t), y = shapeVal(l, "y", t), z = shapeVal(l, "z", t), scale = shapeVal(l, "scale", t);
  const d = l.depth !== undefined || isShapeAnim(l, "depth") ? shapeVal(l, "depth", t) : 1;
  if (d !== 1) {
    const cb = p.camera.base, k = 1 / Math.max(0.02, d);
    x = cb.tx + (x - cb.tx) * k; y = cb.ty + (y - cb.ty) * k; z = cb.tz + (z - cb.tz + cb.dist) * k - cb.dist; scale *= k;
  }
  return { ...l, x, y, z, scale, rotation: shapeVal(l, "rot", t), opacity: shapeVal(l, "opacity", t), paths: morphedPaths(l, t) };
}

// paths drawn together with the same look (consecutive runs, so the stacking order is kept)
export function lookRuns(l: ShapeLayer, paths: VPath[]): { look: number; paths: VPath[] }[] {
  const out: { look: number; paths: VPath[] }[] = [];
  paths.forEach((q, i) => {
    const look = Math.min((l.looks?.length || 1) - 1, l.pathLook?.[i] ?? (l.looks?.length || 1) - 1);
    const last = out[out.length - 1];
    if (last && last.look === look) last.paths.push(q); else out.push({ look, paths: [q] });
  });
  return out;
}
// which look a path uses (-1 = the layer has one appearance for everything)
export function lookOfPath(l: ShapeLayer, pi: number): number { return l.looks?.length ? Math.min(l.looks.length - 1, l.pathLook?.[pi] ?? l.looks.length - 1) : -1; }

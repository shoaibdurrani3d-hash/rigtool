// Phase 14E: an SVG imported as vector layers. Each top-level group of the SVG (an Illustrator layer such as
// "sky", "house", "tree") becomes one Shape layer that keeps every path's own fills, strokes, gradients and
// dashes (looks + pathLook). Shape layers gain keyframes (x y z rot scale opacity depth), a parallax depth
// and shape keys (morph targets). A shape layer without any of this is drawn exactly as before.
import { collect, isSvgDrawable, prepSvg, svgNodeName, type VecItem, type PartItem } from "../rig/svg";
import { bbox, mapPath, type VPath } from "../vector/geom";
import { morphPath } from "../vector/muscle";
import type { Appearance, Paint } from "../vector/stroke";
import { evalKeys, setKey } from "./keys";
import { uid } from "./project";
import { EMISSIVE_NAME } from "./vectorLight";
import { ancestors, placeInGroups } from "./groups";
import { groupImported } from "./svgGroups";
import type { Layer, LayerMeta, Project, ShapeLayer } from "./types";

// ------------------------------------------------------------------ import --
export interface SvgLayerGroup { name: string; items: VecItem[]; itemPart?: number[]; partNames?: string[] }   // itemPart: the direct sub-group (index into partNames) every item came from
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
    // a group is collected one direct child at a time (same transform / style as the whole group), so every path remembers its sub-group
    const items: VecItem[] = [], itemPart: number[] = [], partNames: string[] = [];
    let looseIdx = -1;
    if (c.tag === "g") {
      for (const ch of c.children) {
        if (!isSvgDrawable(ch)) continue;
        const raw: PartItem[] = [];
        collect({ ...c, children: [ch] }, m0, st0, raw, css, ids, warnings, 1);
        const vv = vec(raw);
        if (!vv.length) continue;
        let pi: number;
        if (ch.tag === "g") { pi = partNames.length; partNames.push(svgNodeName(ch) || "part " + (pi + 1)); looseIdx = -1; }
        else if (looseIdx >= 0) pi = looseIdx;                                          // neighbouring loose shapes are one part
        else { pi = looseIdx = partNames.length; partNames.push("part " + (pi + 1)); }
        for (const it of vv) { items.push(it); itemPart.push(pi); }
      }
    } else { const raw: PartItem[] = []; collect(c, m0, st0, raw, css, ids, warnings, 1); items.push(...vec(raw)); }
    const v = items;
    if (!v.length) continue;
    if (c.tag === "g") { n++; groups.push({ name: svgNodeName(c) || "Layer " + n, items: v, itemPart, partNames }); }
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
    const paths: VPath[] = [], pathLook: number[] = [], looks: Appearance[] = [], pathGroup: number[] = [];
    g.items.forEach((it, j) => { looks.push(it.appearance); for (const q of it.paths) { paths.push(mapPath(q, (x, y) => [x - cx, y - cy])); pathLook.push(j); pathGroup.push(g.itemPart?.[j] ?? 0); } });
    const L: ShapeLayer = {
      id: uid("shape"), kind: "shape", name: g.name, visible: true, paths, x: ox + cx * k, y: oy + cy * k, z: 0, rotation: 0, scale: k,
      appearance: looks[0] ? JSON.parse(JSON.stringify(looks[0])) : { items: [] }, looks, pathLook, opacity: 1
    };
    if (g.partNames && g.partNames.length > 1) { L.pathGroup = pathGroup; L.groupNames = g.partNames.slice(); }
    if (opts.parallax) L.depth = depthFromOrder(i, svg.groups.length);
    if (EMISSIVE_NAME.test(g.name)) L.unlit = true;      // sky, moon, flames, glows: "No light" (switch it back on in the panel)
    const bl = bleedMasks(paths, { x0: (-ox) / k - cx, y0: (-oy) / k - cy, x1: (W - ox) / k - cx, y1: (H - oy) / k - cy });
    if (Object.keys(bl).length) L.bleed = bl;
    return L;
  });
}

// 14K: the same, with the objects built as groups (see svgGroups.ts); groupParts false = one flat layer per SVG group as before
export function vectorLayersWithGroups(p: Project, svg: SvgLayers, opts: { parallax?: boolean; groupParts?: boolean } = {}): Layer[] {
  const layers = vectorLayersFromSvg(p, svg, opts);
  return opts.groupParts === false ? layers : groupImported(p, layers);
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
// Auto-key: a channel that is not animated yet starts animating with a key at t (like the ⏱ stopwatch, then the value); otherwise as setShapeVal
export function setShapeValAuto(l: ShapeLayer, k: ShapeChannel, t: number, v: number, auto: boolean) {
  if (auto && !isShapeAnim(l, k)) { l.tracks = { ...(l.tracks || {}), [k]: [{ t, v, ease: "smooth" }] }; l.trackAnim = { ...(l.trackAnim || {}), [k]: true }; return; }
  setShapeVal(l, k, t, v);
}
// The Move / Rotate / Scale gizmo on a vector layer. `v` is dragGizmo3d's value (world px along an axis / degrees / scale factor),
// `f` converts the layer's drawn (parallax-scaled) world units back to its own channels (= its depth), v0 = the channels when the drag began.
// Move X / Y / Z, free = a screen move already in world px ([dx, dy]); Rotate turns about Z (the flat layer's only turn); Scale is uniform.
export type ShapeGizmo = { mode: "move" | "rotate" | "scale"; axis: "x" | "y" | "z" | "free"; v: number; free?: [number, number] };
export function applyShapeGizmo(l: ShapeLayer, v0: Record<"x" | "y" | "z" | "rot" | "scale", number>, f: number, g: ShapeGizmo, t: number, auto: boolean) {
  const set = (k: ShapeChannel, v: number) => setShapeValAuto(l, k, t, v, auto);
  if (g.mode === "move") {
    if (g.axis === "x") set("x", v0.x + g.v * f);
    else if (g.axis === "y") set("y", v0.y - g.v * f);
    else if (g.axis === "z") set("z", v0.z + g.v * f);
    else if (g.free) { set("x", v0.x + g.free[0] * f); set("y", v0.y + g.free[1] * f); }
  } else if (g.mode === "rotate") {
    if (g.axis === "z" || g.axis === "free") set("rot", Math.round((v0.rot + g.v) * 10) / 10);
  } else set("scale", Math.max(0.02, v0.scale * g.v));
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
  const grouped = !!(l as LayerMeta).parent && ancestors(p, l as unknown as Layer).length > 0;   // 14K: carried by the group(s) it sits in
  if (!grouped && !l.tracks && l.depth === undefined && !l.shapeKeys?.length) return l;
  let x = shapeVal(l, "x", t), y = shapeVal(l, "y", t), z = shapeVal(l, "z", t), scale = shapeVal(l, "scale", t), rotation = shapeVal(l, "rot", t), opacity = shapeVal(l, "opacity", t);
  if (grouped) ({ x, y, rotation, scale, opacity } = placeInGroups(p, l as unknown as Layer, { x, y, rotation, scale, opacity }, t));
  const d = l.depth !== undefined || isShapeAnim(l, "depth") ? shapeVal(l, "depth", t) : 1;
  if (d !== 1) {
    const cb = p.camera.base, k = 1 / Math.max(0.02, d);
    x = cb.tx + (x - cb.tx) * k; y = cb.ty + (y - cb.ty) * k; z = cb.tz + (z - cb.tz + cb.dist) * k - cb.dist; scale *= k;
  }
  return { ...l, x, y, z, scale, rotation, opacity, paths: morphedPaths(l, t) };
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

// ----------------------------------------------------------- overscan ----
// A backdrop rectangle (sky, ground, a black page) that reaches a frame edge must never run out when the camera rolls, pans or
// zooms out: its edges that reach the frame edge are marked at import (`bleed`) and grown at render time just far enough to cover
// the camera's view at that moment (bleedLayer). Gradients keep their exact place (only the paint's end points are re-expressed).
const L_ = 1, T_ = 2, R_ = 4, B_ = 8;
const isRect = (q: VPath) => q.closed && q.nodes.length >= 4 && q.nodes.length <= 5 && q.nodes.every((n) => !n.ix && !n.iy && !n.ox && !n.oy && !n.r);
// frame = the visible frame in the layer's local coordinates; a side counts when the rectangle reaches (or passes) that frame edge along at least half of it
export function bleedMasks(paths: VPath[], frame: { x0: number; y0: number; x1: number; y1: number }): Record<number, number> {
  const out: Record<number, number> = {}, fw = frame.x1 - frame.x0, fh = frame.y1 - frame.y0, e = Math.max(1, Math.min(fw, fh) * 0.002);
  paths.forEach((q, i) => {
    if (!isRect(q)) return;
    const xs = q.nodes.map((n) => n.x), ys = q.nodes.map((n) => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (!q.nodes.every((n) => (Math.abs(n.x - x0) < 1e-6 || Math.abs(n.x - x1) < 1e-6) && (Math.abs(n.y - y0) < 1e-6 || Math.abs(n.y - y1) < 1e-6))) return;   // axis-aligned
    const along = (a0: number, a1: number, f0: number, f1: number) => Math.min(a1, f1) - Math.max(a0, f0) >= (f1 - f0) * 0.5;
    let m = 0;
    if (x0 <= frame.x0 + e && along(y0, y1, frame.y0, frame.y1)) m |= L_;
    if (x1 >= frame.x1 - e && along(y0, y1, frame.y0, frame.y1)) m |= R_;
    if (y0 <= frame.y0 + e && along(x0, x1, frame.x0, frame.x1)) m |= T_;
    if (y1 >= frame.y1 - e && along(x0, x1, frame.x0, frame.x1)) m |= B_;
    if (m) out[i] = m;
  });
  return out;
}
type Box = { x0: number; y0: number; x1: number; y1: number };
// the same paint, its gradient end points re-expressed for a bigger box so the colours stay where they were
export function rebasePaint(paint: Paint, o: Box, n: Box): Paint {
  if (paint.type === "solid") return paint;
  const ow = o.x1 - o.x0, oh = o.y1 - o.y0, nw = Math.max(1e-6, n.x1 - n.x0), nh = Math.max(1e-6, n.y1 - n.y0);
  const fx = (x: number) => (x - n.x0) / nw, fy = (y: number) => (y - n.y0) / nh;
  const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
  if (paint.type === "linear") {
    let ax: number, ay: number, bx: number, by: number;
    if (paint.p0 && paint.p1) { ax = o.x0 + paint.p0[0] * ow; ay = o.y0 + paint.p0[1] * oh; bx = o.x0 + paint.p1[0] * ow; by = o.y0 + paint.p1[1] * oh; }
    else { const a = (paint.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), half = Math.abs(dx) * ow / 2 + Math.abs(dy) * oh / 2 || 1; ax = cx - dx * half; ay = cy - dy * half; bx = cx + dx * half; by = cy + dy * half; }
    return { ...paint, p0: [fx(ax), fy(ay)], p1: [fx(bx), fy(by)] };
  }
  let mx = cx, my = cy, r = Math.max(ow, oh) / 2 || 1;
  if (paint.p0 && paint.p1) { mx = o.x0 + paint.p0[0] * ow; my = o.y0 + paint.p0[1] * oh; r = Math.max(1, Math.hypot((paint.p1[0] - paint.p0[0]) * ow, (paint.p1[1] - paint.p0[1]) * oh)); }
  return { ...paint, p0: [fx(mx), fy(my)], p1: [fx(mx) + r / nw, fy(my)] };
}
// the layer with its marked backdrop rectangles grown to cover `frame` (the visible area in the layer's local coordinates)
export function bleedPaths(l: ShapeLayer, frame: Box): ShapeLayer {
  if (!l.bleed) return l;
  const idx = Object.keys(l.bleed).map(Number).filter((i) => l.paths[i]);
  if (!idx.length) return l;
  const paths = l.paths.slice(), grown = new Set<number>();
  for (const i of idx) {
    const m = l.bleed[i], q = l.paths[i], b = bbox([q]);
    const nx0 = m & L_ ? Math.min(b.x0, frame.x0) : b.x0, nx1 = m & R_ ? Math.max(b.x1, frame.x1) : b.x1, ny0 = m & T_ ? Math.min(b.y0, frame.y0) : b.y0, ny1 = m & B_ ? Math.max(b.y1, frame.y1) : b.y1;
    if (nx0 === b.x0 && nx1 === b.x1 && ny0 === b.y0 && ny1 === b.y1) continue;
    paths[i] = mapPath(q, (x, y) => [Math.abs(x - b.x0) < 1e-6 ? nx0 : Math.abs(x - b.x1) < 1e-6 ? nx1 : x, Math.abs(y - b.y0) < 1e-6 ? ny0 : Math.abs(y - b.y1) < 1e-6 ? ny1 : y]);
    grown.add(i);
  }
  if (!grown.size) return l;
  if (!l.looks?.length) return { ...l, paths };
  // gradients: one rebased copy of the look for the paths that grew
  const looks = l.looks.slice(), pathLook = (l.pathLook || l.paths.map(() => l.looks!.length - 1)).slice();
  for (const i of grown) {
    const li = Math.min(l.looks.length - 1, pathLook[i]), o = bbox([l.paths[i]]), n = bbox([paths[i]]);
    const ap = l.looks[li];
    if (!ap.items.some((it) => it.paint.type !== "solid")) continue;
    looks.push({ items: ap.items.map((it) => (it.paint.type === "solid" ? it : { ...it, paint: rebasePaint(it.paint, o, n) })) });
    pathLook[i] = looks.length - 1;
  }
  return { ...l, paths, looks, pathLook };
}
// the visible frame (plus a little around it, seen outside the frame while editing) in a layer's local coordinates, for the camera `cam`
export function frameInLayer(l: { x: number; y: number; z: number; rotation: number; scale: number }, cam: { project(p: [number, number, number]): { x: number; y: number; s: number } | null; roll?: number }, W: number, H: number, pad = 0.12): Box | null {
  const c = cam.project([l.x, l.y, l.z]);
  if (!c) return null;
  const k = c.s * l.scale, rc = cam.roll || 0, kc = Math.cos(rc), ks = Math.sin(rc), r = (l.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
  const px = W * pad, py = H * pad;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [sx, sy] of [[-px, -py], [W + px, -py], [W + px, H + py], [-px, H + py]]) {
    const dx = sx - c.x, dy = sy - c.y, wx = dx * kc - dy * ks, wy = dx * ks + dy * kc, lx = (wx * cr + wy * sr) / k, ly = (-wx * sr + wy * cr) / k;
    x0 = Math.min(x0, lx); y0 = Math.min(y0, ly); x1 = Math.max(x1, lx); y1 = Math.max(y1, ly);
  }
  return { x0, y0, x1, y1 };
}

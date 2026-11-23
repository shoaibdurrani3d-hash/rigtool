// Phase 14F: split a vector layer into the parts it was imported from (one per direct sub-group of the SVG layer), and merge layers
// back into one. Splitting keeps every part at the same screen place (and in the same stack order); keyframes are copied to the parts.
import { mapPath, type VPath } from "../vector/geom";
import { uid } from "./project";
import { ungroup } from "./groups";
import type { Project, ShapeLayer } from "./types";
type Keys = NonNullable<ShapeLayer["tracks"]>[string];
import { bbox } from "../vector/geom";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export const canSplit = (l: { kind: string; pathGroup?: number[] }) => l.kind === "shape" && !!l.pathGroup && new Set(l.pathGroup).size > 1;
export const canSplitShapes = (l: { kind: string; paths?: unknown[] }) => l.kind === "shape" && (l.paths?.length || 0) >= 2;      // 14M: every path of the layer as its own layer
export const canMerge = (layers: Project["layers"], ids: string[]) => ids.filter((id) => { const l = layers.find((q) => q.id === id); return l && l.kind === "shape" && !!l.looks?.length; }).length >= 2;

// the sub-layers of l, in drawing order (pure: nothing in the project changes)
export function splitParts(l: ShapeLayer): ShapeLayer[] {
  if (!canSplit(l)) return [];
  const grp = l.pathGroup!, order = Array.from(new Set(grp)).sort((a, b) => a - b);
  // moving a part's origin to the middle of its drawing keeps every channel as it was only while the layer's turn / size are fixed
  const still = !l.tracks?.rot?.length && !l.tracks?.scale?.length;
  const r = (l.rotation * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r);
  return order.map((g, n) => {
    const idx = grp.map((q, i) => (q === g ? i : -1)).filter((i) => i >= 0);
    const b = bbox(idx.map((i) => l.paths[i])), cx = still ? (b.x0 + b.x1) / 2 : 0, cy = still ? (b.y0 + b.y1) / 2 : 0;
    const ox = (cx * cr - cy * sr) * l.scale, oy = (cx * sr + cy * cr) * l.scale;       // where the part's middle is, in the layer's world (before parallax)
    const shift = (q: VPath): VPath => mapPath(q, (x, y) => [x - cx, y - cy]);
    const used = Array.from(new Set(idx.map((i) => Math.min((l.looks?.length || 1) - 1, l.pathLook?.[i] ?? (l.looks?.length || 1) - 1)))).sort((a, b) => a - b), remap = new Map(used.map((k, j) => [k, j]));
    const P: ShapeLayer = {
      ...clone({ ...l, paths: [], looks: undefined, pathLook: undefined, pathGroup: undefined, groupNames: undefined, shapeKeys: undefined, bleed: undefined, tracks: undefined, trackAnim: undefined }),
      id: uid("shape"), name: l.groupNames?.[g] || "part " + (n + 1),
      paths: idx.map((i) => shift(l.paths[i])), x: l.x + ox, y: l.y + oy
    };
    if (l.looks?.length) { P.looks = used.map((k) => clone(l.looks![k])); P.pathLook = idx.map((i) => remap.get(Math.min(l.looks!.length - 1, l.pathLook?.[i] ?? l.looks!.length - 1))!); P.appearance = clone(P.looks[0]); }
    else P.appearance = clone(l.appearance);
    if (l.bleed) { const bl: Record<number, number> = {}; idx.forEach((i, j) => { if (l.bleed![i]) bl[j] = l.bleed![i]; }); if (Object.keys(bl).length) P.bleed = bl; }
    if (l.shapeKeys?.length) P.shapeKeys = l.shapeKeys.map((k) => ({ ...clone(k), paths: idx.map((i) => shift(k.paths[i])) }));
    if (l.tracks) {
      P.tracks = clone(l.tracks);
      if (ox) P.tracks.x = (P.tracks.x as Keys | undefined)?.map((k) => ({ ...k, v: k.v + ox })) as Keys;
      if (oy) P.tracks.y = (P.tracks.y as Keys | undefined)?.map((k) => ({ ...k, v: k.v + oy })) as Keys;
      for (const k of Object.keys(P.tracks)) if (!P.tracks[k]) delete P.tracks[k];
      if (l.trackAnim) P.trackAnim = clone(l.trackAnim);
    }
    return P;
  });
}

// replace the layer by its parts (same place in the stack); returns the new layer ids ([] = nothing to split).
// mode "shapes" (14M): one layer per path (shape) instead of per sub-group, for a layer that came in as one lump
export function splitLayer(p: Project, id: string, mode: "parts" | "shapes" = "parts"): string[] {
  const i = p.layers.findIndex((l) => l.id === id), l = p.layers[i];
  if (!l || l.kind !== "shape") return [];
  const src: ShapeLayer = mode === "shapes" && l.paths.length >= 2 ? { ...l, pathGroup: l.paths.map((_, k) => k), groupNames: l.paths.map((_, k) => "shape " + (k + 1)) } : l;
  const parts = splitParts(src);
  if (!parts.length) return [];
  p.layers.splice(i, 1, ...parts);
  return parts.map((q) => q.id);
}
// 14M: flatten a group into ONE vector layer: the group's transform is baked into its layers (ungroup), then they are merged. Returns the new id or null.
export function flattenGroup(p: Project, gid: string, t = 0): string | null {
  const ids = ungroup(p, gid, t).filter((id) => { const l = p.layers.find((q) => q.id === id); return l && l.kind === "shape" && !!l.looks?.length; });
  return ids.length >= 2 ? mergeLayers(p, ids) : ids[0] || null;
}

// merge vector layers into one at the place of the lowest of them (back to front order kept). Every layer's drawing is moved into
// the first layer's coordinates so it stays where it was at the camera's rest framing (it then moves with the first layer's parallax depth); each becomes a part (so it can be split again).
// Keyframes of the layers are not merged (the merged layer keeps the lowest layer's). Returns the new id, or null.
export function mergeLayers(p: Project, ids: string[]): string | null {
  const sel = p.layers.map((l, i) => ({ l, i })).filter((q): q is { l: ShapeLayer; i: number } => ids.includes(q.l.id) && q.l.kind === "shape" && !!(q.l as ShapeLayer).looks?.length);
  if (sel.length < 2) return null;
  const T = sel[0].l;
  const rT = (T.rotation * Math.PI) / 180, cT = Math.cos(rT), sT = Math.sin(rT);
  const paths: VPath[] = [], looks: NonNullable<ShapeLayer["looks"]> = [], pathLook: number[] = [], pathGroup: number[] = [], groupNames: string[] = [], bleed: Record<number, number> = {};
  sel.forEach(({ l }, gi) => {
    const r = (l.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), base = looks.length;
    groupNames.push(l.name);
    l.paths.forEach((q, pi) => {
      paths.push(mapPath(q, (x, y) => {
        // a layer's own values are in the camera's rest framing whatever its parallax depth, so the point is the same there: only the axes change
        const tx = l.x + (x * c - y * s) * l.scale - T.x, ty = l.y + (x * s + y * c) * l.scale - T.y;
        return [(tx * cT + ty * sT) / T.scale, (-tx * sT + ty * cT) / T.scale];
      }));
      pathLook.push(base + Math.min(l.looks!.length - 1, l.pathLook?.[pi] ?? l.looks!.length - 1));
      pathGroup.push(gi);
      if (l.bleed?.[pi]) bleed[paths.length - 1] = l.bleed[pi];
    });
    looks.push(...clone(l.looks!));
  });
  const merged: ShapeLayer = { ...clone({ ...T, paths: [], shapeKeys: undefined }), id: uid("shape"), name: T.name + " + " + (sel.length - 1), paths, looks, pathLook, pathGroup, groupNames, appearance: clone(looks[0]), bleed: Object.keys(bleed).length ? bleed : undefined };
  if (!merged.bleed) delete merged.bleed;
  const at = sel[0].i, drop = new Set(sel.map((q) => q.l.id));
  p.layers.splice(at, 0, merged);
  p.layers = p.layers.filter((l) => !drop.has(l.id));
  return merged.id;
}

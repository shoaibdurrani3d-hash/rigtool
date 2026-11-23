// Phase 14K: layer groups. A group is a layer of kind "group"; its members point at it with `parent` (the layers stay in the flat
// list, so the renderer, the timeline and old projects are unchanged). The group's own x / y / rotation / scale / opacity (keyable)
// act about its pivot on every vector layer inside it (nested groups too); the children keep their own keys.
// Pure functions: nothing here touches the store.
import { evalKeys, setKey } from "./keys";
import { uid } from "./project";
import type { GroupLayer, Layer, LayerMeta, Project, ShapeLayer } from "./types";
type G = GroupLayer & LayerMeta;

export const isGroup = (l: Layer | undefined | null): l is GroupLayer & Layer => !!l && l.kind === "group";
export const GROUP_CHANNELS = { x: "x", y: "y", rot: "rotation", scale: "scale", opacity: "opacity" } as const;
export type GroupChannel = keyof typeof GROUP_CHANNELS;
const DEF: Record<GroupChannel, number> = { x: 0, y: 0, rot: 0, scale: 1, opacity: 1 };

export const groupVal = (g: GroupLayer, k: GroupChannel, t: number): number => {
  const base = (g[GROUP_CHANNELS[k]] as number | undefined) ?? DEF[k];
  return g.tracks?.[k]?.length ? evalKeys(g.tracks[k], t, base) : base;
};
export const isGroupAnim = (g: GroupLayer, k: GroupChannel) => !!g.tracks?.[k]?.length;
export function setGroupVal(g: GroupLayer, k: GroupChannel, t: number, v: number, auto = false) {
  if (isGroupAnim(g, k)) g.tracks![k] = setKey(g.tracks![k], t, v);
  else if (auto) { g.tracks = { ...(g.tracks || {}), [k]: [{ t, v, ease: "smooth" }] }; g.trackAnim = { ...(g.trackAnim || {}), [k]: true }; }
  else (g as unknown as Record<string, number>)[GROUP_CHANNELS[k]] = v;
}
export function toggleGroupAnim(g: GroupLayer, k: GroupChannel, t: number) {
  const v = groupVal(g, k, t);
  if (isGroupAnim(g, k)) { delete g.tracks![k]; (g as unknown as Record<string, number>)[GROUP_CHANNELS[k]] = v; }
  else g.tracks = { ...(g.tracks || {}), [k]: [{ t, v, ease: "smooth" }] };
  g.trackAnim = { ...(g.trackAnim || {}), [k]: isGroupAnim(g, k) };
}

const byId = (p: Project, id: string | undefined) => (id ? p.layers.find((l) => l.id === id) : undefined);
export const parentOf = (p: Project, l: Layer): G | undefined => { const g = byId(p, l.parent); return isGroup(g) ? g : undefined; };
export const childrenOf = (p: Project, gid: string): Layer[] => p.layers.filter((l) => l.parent === gid);
// every layer below a group, nested groups included (breadth first)
export function descendants(p: Project, gid: string): Layer[] {
  const out: Layer[] = [], seen = new Set<string>([gid]);
  for (let q = [gid]; q.length; ) {
    const n: string[] = [];
    for (const l of p.layers) if (l.parent && q.includes(l.parent) && !seen.has(l.id)) { seen.add(l.id); out.push(l); if (isGroup(l)) n.push(l.id); }
    q = n;
  }
  return out;
}
// parent chain, nearest first (a loop in a hand-edited file cannot hang it)
export function ancestors(p: Project, l: Layer): G[] {
  const out: G[] = [];
  for (let g = parentOf(p, l); g && out.length < 64 && !out.includes(g); g = parentOf(p, g)) out.push(g);
  return out;
}
// the outermost group a layer sits in (itself when it is in none). `entered`: a group being edited from inside: layers directly in it count as single layers
export function topGroupOf(p: Project, l: Layer, entered?: string | null): Layer {
  const chain = ancestors(p, l);
  if (entered) { const i = chain.findIndex((g) => g.id === entered); if (i >= 0) return i === 0 ? l : chain[i - 1]; }
  return chain.length ? chain[chain.length - 1] : l;
}
// hidden by its own eye or by a hidden group above it
export const hiddenByGroup = (p: Project, l: Layer): boolean => ancestors(p, l).some((g) => !g.visible);
export const lockedByGroup = (p: Project, l: Layer): boolean => !!l.locked || ancestors(p, l).some((g) => g.locked);

// ------------------------------------------------------------ transform ----
export interface GroupXf { x: number; y: number; rot: number; scale: number; opacity: number }
// where a point goes, and how a layer's own turn / size / opacity change, through one group at t
export function groupXf(g: GroupLayer, t: number): GroupXf & { cx: number; cy: number } {
  return { x: groupVal(g, "x", t), y: groupVal(g, "y", t), rot: groupVal(g, "rot", t), scale: groupVal(g, "scale", t), opacity: groupVal(g, "opacity", t), cx: g.pivot[0], cy: g.pivot[1] };
}
export function throughGroup(f: ReturnType<typeof groupXf>, x: number, y: number): [number, number] {
  const r = (f.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), dx = x - f.cx, dy = y - f.cy;
  return [f.cx + f.x + f.scale * (dx * c - dy * s), f.cy + f.y + f.scale * (dx * s + dy * c)];
}
export interface Placed { x: number; y: number; rotation: number; scale: number; opacity: number }
// a layer's own placement (rest framing) carried through every group above it, innermost first
export function placeInGroups(p: Project, l: Layer, own: Placed, t: number): Placed {
  let { x, y, rotation, scale, opacity } = own;
  for (const g of ancestors(p, l)) {
    const f = groupXf(g, t);
    [x, y] = throughGroup(f, x, y); rotation += f.rot; scale *= f.scale; opacity *= f.opacity;
  }
  return { x, y, rotation, scale, opacity };
}
export const inAnyGroup = (p: Project, l: Layer) => !!parentOf(p, l);
// the same group chain for a group's own pivot + offset (where its gizmo sits at t)
export function groupCentre(p: Project, g: GroupLayer, t: number): [number, number] {
  const f = groupXf(g, t);
  let pt: [number, number] = [f.cx + f.x, f.cy + f.y];
  for (const a of ancestors(p, g)) pt = throughGroup(groupXf(a, t), pt[0], pt[1]);
  return pt;
}

// ---------------------------------------------------------- make / undo ----
const staticPos = (l: Layer, t = 0): [number, number] | null => {
  if (l.kind === "shape") { const s = l as ShapeLayer; return [evalKeys(s.tracks?.x, t, s.x), evalKeys(s.tracks?.y, t, s.y)]; }
  if (l.kind === "image") return [l.x, l.y];
  if (l.kind === "group") return [l.pivot[0] + l.x, l.pivot[1] + l.y];
  return null;
};
// group the layers (ids in any order). Layers already inside a chosen group are left to it; the group takes the stack place of the
// first chosen layer and the common parent when they share one. Returns the new group's id, or null (nothing to group).
export function makeGroup(p: Project, ids: string[], name?: string): string | null {
  const chosen = p.layers.filter((l) => ids.includes(l.id));
  const set = new Set(chosen.map((l) => l.id));
  const tops = chosen.filter((l) => !ancestors(p, l).some((g) => set.has(g.id)));
  if (tops.length < 1) return null;
  const pts = tops.map((l) => staticPos(l)).filter((q): q is [number, number] => !!q);
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const pivot: [number, number] = pts.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [p.width / 2, p.height / 2];
  const sameParent = tops.every((l) => l.parent === tops[0].parent) ? tops[0].parent : undefined;
  const g: GroupLayer & { parent?: string } = { id: uid("group"), kind: "group", name: name || uniqueName(p, "Group"), visible: true, x: 0, y: 0, rotation: 0, scale: 1, pivot };
  if (sameParent) g.parent = sameParent;
  const first = Math.min(...tops.map((l) => p.layers.indexOf(l)));
  for (const l of tops) l.parent = g.id;
  p.layers.splice(first, 0, g as Layer);
  return g.id;
}
function uniqueName(p: Project, n: string) { let k = 1, out = n; while (p.layers.some((l) => l.name === out)) out = n + " " + ++k; return out; }

// dissolve a group: its layers (and groups) go to the group's parent. The group's move / turn / size is baked into the vector layers
// (static values and keys), so they stay where they are on screen. Returns the ids set free ([] = not a group).
export function ungroup(p: Project, gid: string, t = 0): string[] {
  const g = byId(p, gid);
  if (!isGroup(g)) return [];
  const kids = childrenOf(p, gid);
  const f = groupXf(g, t), still = !g.tracks || !Object.keys(g.tracks).length;
  const id = f.x === 0 && f.y === 0 && f.rot === 0 && f.scale === 1 && f.opacity === 1 && still;
  for (const k of kids) {
    if (!id) bake(k, f, t);
    if (g.parent) k.parent = g.parent; else delete k.parent;
  }
  p.layers = p.layers.filter((l) => l.id !== gid);
  return kids.map((k) => k.id);
}
function bake(k: Layer, f: ReturnType<typeof groupXf>, t: number) {
  if (k.kind !== "shape" && k.kind !== "group") return;
  const L = k as unknown as { x: number; y: number; rotation: number; scale: number; opacity?: number; pivot?: [number, number]; tracks?: Record<string, import("./types").Key<number>[]> };
  const place = (x: number, y: number) => throughGroup(f, x, y);
  const px = (L.tracks?.x?.length ? evalKeys(L.tracks.x, t, L.x) : L.x), py = (L.tracks?.y?.length ? evalKeys(L.tracks.y, t, L.y) : L.y);
  if (k.kind === "group") {
    const gk = k as GroupLayer;
    const c = place(gk.pivot[0] + gk.x, gk.pivot[1] + gk.y), pv = place(gk.pivot[0], gk.pivot[1]);
    gk.pivot = pv; gk.x = c[0] - pv[0]; gk.y = c[1] - pv[1]; gk.rotation += f.rot; gk.scale *= f.scale;
    return;
  }
  const [nx, ny] = place(px, py);
  const dx = nx - px, dy = ny - py;
  L.x += L.tracks?.x?.length ? 0 : nx - L.x; L.y += L.tracks?.y?.length ? 0 : ny - L.y;
  if (L.tracks?.x?.length) L.tracks.x = L.tracks.x.map((q) => ({ ...q, v: q.v + dx }));
  if (L.tracks?.y?.length) L.tracks.y = L.tracks.y.map((q) => ({ ...q, v: q.v + dy }));
  L.rotation += f.rot; L.scale *= f.scale;
  if (L.tracks?.rot?.length) L.tracks.rot = L.tracks.rot.map((q) => ({ ...q, v: q.v + f.rot }));
  if (L.tracks?.scale?.length) L.tracks.scale = L.tracks.scale.map((q) => ({ ...q, v: q.v * f.scale }));
  if (f.opacity !== 1) { L.opacity = (L.opacity ?? 1) * f.opacity; if (L.tracks?.opacity?.length) L.tracks.opacity = L.tracks.opacity.map((q) => ({ ...q, v: q.v * f.opacity })); }
}

// every id that goes with a selection: groups bring their layers (for hide / lock / delete / duplicate)
export function withDescendants(p: Project, ids: string[]): string[] {
  const out = new Set(ids);
  for (const id of ids) if (isGroup(byId(p, id))) for (const d of descendants(p, id)) out.add(d.id);
  return [...out];
}
// move a layer into a group (or out: gid null). Refuses a loop (a group into itself or into its own member). Returns whether it moved.
export function setParent(p: Project, id: string, gid: string | null): boolean {
  const l = byId(p, id);
  if (!l) return false;
  if (gid) { const g = byId(p, gid); if (!isGroup(g) || g.id === id || descendants(p, id).some((d) => d.id === gid)) return false; l.parent = gid; }
  else delete l.parent;
  return true;
}
// rows in tree order for a list (Outliner / Timeline): a group, then (unless folded) its members, indented
export function treeRows(p: Project, layers: Layer[] = p.layers): { layer: Layer; depth: number }[] {
  const ids = new Set(layers.map((l) => l.id)), out: { layer: Layer; depth: number }[] = [];
  const walk = (l: Layer, depth: number, seen: Set<string>) => {
    out.push({ layer: l, depth });
    if (isGroup(l) && !l.collapsed) for (const c of layers.filter((q) => q.parent === l.id)) if (!seen.has(c.id)) walk(c, depth + 1, new Set([...seen, c.id]));
  };
  for (const l of layers) if (!l.parent || !ids.has(l.parent) || !isGroup(byId(p, l.parent))) walk(l, 0, new Set([l.id]));
  return out;
}

// -------------------------------------------------------------- gizmo ----
// a world move (px, y down) seen from inside turned groups: un-turn it (the size is already in the caller's factor)
export const unturn = (dx: number, dy: number, deg: number): [number, number] => { const r = (-deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [dx * c - dy * s, dx * s + dy * c]; };
// the turn / size of the groups above a group (its own channels are seen through them)
export const upXf = (p: Project, l: Layer, t: number) => { const q = placeInGroups(p, l, { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 }, t); return { rot: q.rotation, scale: q.scale }; };
export type GroupGizmo = { mode: "move" | "rotate" | "scale"; axis: "x" | "y" | "z" | "free"; v: number; free?: [number, number] };
// the Move / Rotate / Scale gizmo on a group (same numbers as the vector layer's: v = world px / degrees / factor; free = a screen move in world px).
// v0 = the group's channels when the drag began, up = the turn / size of the groups above it. Z does nothing (a group is flat).
export function applyGroupGizmo(g: GroupLayer, v0: Record<"x" | "y" | "rot" | "scale", number>, gz: GroupGizmo, t: number, auto: boolean, up = { rot: 0, scale: 1 }) {
  if (gz.mode === "move") {
    let d: [number, number] | null = null;
    if (gz.axis === "x") d = [gz.v, 0]; else if (gz.axis === "y") d = [0, -gz.v]; else if (gz.axis === "free" && gz.free) d = gz.free;
    if (d) { const [ux, uy] = unturn(d[0], d[1], up.rot); setGroupVal(g, "x", t, v0.x + ux / up.scale, auto); setGroupVal(g, "y", t, v0.y + uy / up.scale, auto); }
  } else if (gz.mode === "rotate") { if (gz.axis === "z" || gz.axis === "free") setGroupVal(g, "rot", t, Math.round((v0.rot + gz.v) * 10) / 10, auto); }
  else setGroupVal(g, "scale", t, Math.max(0.02, v0.scale * gz.v), auto);
}

// the row to show / scroll to for a layer: itself, or (when a group above it is folded) the outermost folded group
export function visibleRowFor(p: Project, id: string): string {
  const l = byId(p, id);
  if (!l) return id;
  const chain = ancestors(p, l);
  for (let i = chain.length - 1; i >= 0; i--) if (chain[i].collapsed) return chain[i].id;
  return id;
}
// is the layer part of the selection (itself, or inside a selected group)? 0 = no, 1 = selected, 2 = inside a selected group
export function selectionState(p: Project, l: Layer, sel: string[]): 0 | 1 | 2 {
  if (sel.includes(l.id)) return 1;
  return ancestors(p, l).some((g) => sel.includes(g.id)) ? 2 : 0;
}

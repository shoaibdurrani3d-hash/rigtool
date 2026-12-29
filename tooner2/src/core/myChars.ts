// K1 (TOONER2_FEATURE_PLAN.md "K plan"): your own characters, saved from the Character Editor's Finish step and listed under
// "＋ New character…" (My characters). A saved character = the character's nodes (art + rig + views + bends + sprites...) as plain
// data, the textures / user assets / fonts it uses, its size on the page, and a 100 x 100 front-view picture (SVG). Placing it gives
// every node a new id (the rig's references to its parts follow), so the same character can be on the stage many times.
import { copyNodes, subtree, uid } from "./doc";
import { affApply, geomBox, worldAff } from "./geom";
import { geomToPaths, mapPaths, parseD, toD } from "./paths";
import { applyRigs, rigOf, setRig } from "./rig";
import { isSpriteSlot } from "./sprites";
import type { Id, Paint, Scene, SceneNode, Texture, UserAsset } from "./types";

export const CHAR_FORMAT = "tooner2-character";
export interface SavedChar {
  format: typeof CHAR_FORMAT; version: 1; id: string; name: string; created: number;
  thumb: string;      // SVG markup, 100 x 100, the front view
  roots: Id[]; nodes: Record<Id, SceneNode>;
  box: { x0: number; y0: number; x1: number; y1: number };      // the art's box around the character's origin (unscaled page units): placing stands it on a point
  textures?: Record<string, Texture>; lib?: Record<string, UserAsset>; fonts?: Record<string, { name: string; data: string }>;
}
export type CharEntry = Pick<SavedChar, "id" | "name" | "created" | "thumb">;

const colorOf = (p: Paint | null | undefined): string => (!p ? "none" : p.type === "solid" ? p.color : "stops" in p ? p.stops[0]?.color ?? "#9a9aa6" : p.type === "freeform" ? p.points[0]?.color ?? "#9a9aa6" : p.type === "pattern" ? p.bg ?? p.color : p.bg ?? p.tint ?? "#9a9aa6");
const esc = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
// the character's shapes as they show on the page (rig applied), with their box
export function shapesOf(s: Scene, id: Id) {
  const out: { d: string; fill: string; stroke: string; w: number; op: number; ev: boolean; clip?: string; clipOut?: boolean; paint?: Paint; W?: [number, number, number, number, number, number]; blur?: number; hide?: string }[] = [];  /* ev = the shape fills even-odd (else nonzero, as the canvas); clip = the mask's outline (a layer clipped by another: eyes by the face) */ let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const vis = (q: Id) => { for (let n: SceneNode | undefined = s.nodes[q]; n; n = n.parent ? s.nodes[n.parent] : undefined) if (!n.visible || n.opacity <= 0.001) return false; return true; };
  const outline = (q: Id): string => subtree(s, q, []).map((k) => s.nodes[k]).filter((n): n is SceneNode & { kind: "shape" } => !!n && n.kind === "shape" && n.geom.type !== "text" && vis(n.id)).map((n) => { const W = worldAff(s, n, false); return toD(mapPaths(n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom), (x, y) => affApply(W, x, y) as [number, number])); }).join(" ");
  const insideOf = (q: Id): string | undefined => { const n = s.nodes[q]; if (n?.kind !== "shape" || n.geom.type !== "path") return undefined; const W = worldAff(s, n, false); return toD(mapPaths(parseD(n.geom.d), (x, y) => affApply(W, x, y) as [number, number])); };
  const maskOf = (q: Id): { id: Id; invert?: boolean } | undefined => { for (let n: SceneNode | undefined = s.nodes[q]; n; n = n.parent ? s.nodes[n.parent] : undefined) { const m = (n.extra as { mask?: { id: Id; invert?: boolean } } | undefined)?.mask; if (m && s.nodes[m.id]) return m; } return undefined; };
  for (const q of subtree(s, id, [])) {
    const n = s.nodes[q]; if (!n || n.kind !== "shape" || n.geom.type === "text" || !vis(q) || (n.extra as { isMask?: boolean } | undefined)?.isMask) continue;      /* a mask is not drawn itself */
    const W = worldAff(s, n, false), sp = mapPaths(n.geom.type === "path" ? parseD(n.geom.d) : geomToPaths(n.geom), (x, y) => affApply(W, x, y) as [number, number]);
    for (const p of sp) for (const v of p.nodes) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
    const m = maskOf(q);
    out.push({ d: toD(sp), fill: colorOf(n.fill), stroke: n.stroke?.color ?? "none", w: (n.stroke?.width ?? 0) * Math.hypot(W[0], W[1]), op: n.opacity, ev: n.geom.type === "path" && !!n.geom.evenodd, ...(n.fill && (n.fill.type === "linear" || n.fill.type === "radial" || n.fill.type === "freeform" || n.fill.type === "pattern") ? { paint: n.fill, W: [...W] as never } : {}), ...((n as { blur?: number }).blur ? { blur: (n as { blur?: number }).blur! * Math.hypot(W[0], W[1]) } : {}), ...(m ? { clip: outline(m.id), clipOut: !!m.invert } : {}), ...((n.extra as { mb?: { id: Id } } | undefined)?.mb ? { hide: insideOf((n.extra as { mb: { id: Id } }).mb.id) } : {}) });      /* hide = no line in here (melted parts) */
  }
  return { paths: out, box: x1 > x0 ? { x0, y0, x1, y1 } : null };
}
// the 100 x 100 picture: the front view, the pose it has, centred with a margin
export function charThumb(s: Scene, id: Id): string {
  const s0 = rigOf(s.nodes[id]) ? applyRigs(setRig(s, id, (r) => ({ ...r, view: 0, pitch: 0 }))) : s, { paths, box } = shapesOf(s0, id);
  if (!box) return '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"></svg>';
  const w = box.x1 - box.x0, h = box.y1 - box.y0, m = Math.max(w, h) * 0.06, sz = Math.max(w, h) + 2 * m, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const r = (v: number) => Math.round(v * 10) / 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="${r(cx - sz / 2)} ${r(cy - sz / 2)} ${r(sz)} ${r(sz)}">` + paths.map((p) => `<path d="${esc(p.d)}" fill="${esc(p.fill)}" fill-rule="evenodd" stroke="${esc(p.stroke)}" stroke-width="${r(p.w)}"${p.op < 1 ? ` opacity="${r(p.op)}"` : ""}/>`).join("") + "</svg>";
}
// a character -> a saved character (its own id; the scene is not changed)
export function packCharacter(s: Scene, id: Id, name: string, savedId = "c" + uid("")): SavedChar | null {
  const ch = s.nodes[id]; if (!ch) return null;
  const clip = copyNodes(s, [id]); if (!clip) return null;
  const root = clip.nodes[id], ox = root.t.x, oy = root.t.y, sx = Math.abs(root.t.sx) || 1, sy = Math.abs(root.t.sy) || 1;
  root.t = { ...root.t, x: 0, y: 0 }; root.parent = null;
  const r = rigOf(root); if (r && (r.m3 || r.pins)) root.extra = { ...root.extra, rig: { ...r, m3: undefined, pins: undefined } };      // the timeline's motion bands / pins belong to that scene
  const { box } = shapesOf(s, id), b = box ?? { x0: ox - 50, y0: oy - 100, x1: ox + 50, y1: oy };
  const text = JSON.stringify(clip.nodes), used = <T,>(m?: Record<string, T>) => { if (!m) return undefined; const o = Object.fromEntries(Object.entries(m).filter(([k]) => text.includes(JSON.stringify(k)))); return Object.keys(o).length ? o : undefined; };
  return { format: CHAR_FORMAT, version: 1, id: savedId, name: name.trim() || ch.name || "Character", created: Date.now(), thumb: charThumb(s, id), roots: [id], nodes: clip.nodes,
    box: { x0: (b.x0 - ox) / sx, y0: (b.y0 - oy) / sy, x1: (b.x1 - ox) / sx, y1: (b.y1 - oy) / sy }, textures: used(s.textures), lib: used(s.lib), fonts: used(s.fonts) };
}
// the shapes the rig draws a hand's fingers / sprite with are named after their part (core/sprites.ts SLOT): a copy makes its own, else the
// old ones would stay under it as a second, frozen hand
export function noSlots(nodes: Record<Id, SceneNode>): Record<Id, SceneNode> {
  return Object.fromEntries(Object.entries(nodes).filter(([, n]) => !isSpriteSlot(n)).map(([k, n]) => [k, n.kind === "group" && n.children.some((q) => isSpriteSlot(nodes[q])) ? { ...n, children: n.children.filter((q) => !isSpriteSlot(nodes[q])) } : n]));
}
// a saved character onto the scene: new ids everywhere (the rig's part references too), standing with its feet at (x, y)
export function placeCharacter(s: Scene, c: SavedChar, x: number, y: number): { scene: Scene; id: Id } {
  c = { ...c, nodes: noSlots(c.nodes) };
  const map = new Map<string, string>(); for (const k of Object.keys(c.nodes)) map.set(k, uid(c.nodes[k].kind === "group" ? "g" : "s"));
  const re = (v: unknown): unknown => typeof v === "string" ? map.get(v) ?? v : Array.isArray(v) ? v.map(re) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, q]) => [map.get(k) ?? k, re(q)])) : v;      // ids as keys and as values (parts, masks, clips, sprites...)
  const nodes = re(JSON.parse(JSON.stringify(c.nodes))) as Record<Id, SceneNode>, rid = map.get(c.roots[0])!, root = nodes[rid];
  const sx = Math.abs(root.t.sx) || 1, sy = Math.abs(root.t.sy) || 1;
  root.t = { ...root.t, x: x - ((c.box.x0 + c.box.x1) / 2) * sx, y: y - c.box.y1 * sy }; root.parent = null;
  let out: Scene = { ...s, nodes: { ...s.nodes, ...nodes }, root: [...s.root, rid] };
  const merge = <T,>(a?: Record<string, T>, b?: Record<string, T>) => (b ? { ...b, ...(a ?? {}) } : a);      // the scene's own entries win (same id = the same asset)
  out = { ...out, textures: merge(s.textures, c.textures), lib: merge(s.lib, c.lib), fonts: merge(s.fonts, c.fonts) };
  return { scene: rigOf(root) ? applyRigs(out) : out, id: rid };
}
export const charEntry = (c: SavedChar): CharEntry => ({ id: c.id, name: c.name, created: c.created, thumb: c.thumb });
export function parseSavedChar(text: string): SavedChar | null {
  try { const c = JSON.parse(text) as SavedChar; return c && c.format === CHAR_FORMAT && c.nodes && c.roots?.length && c.nodes[c.roots[0]] ? c : null; } catch { return null; }
}
// the box helper for tests / the UI
export const boxOf = (s: Scene, id: Id) => shapesOf(s, id).box ?? (() => { const n = s.nodes[id]; const b = n && n.kind === "shape" ? geomBox(n.geom) : null; return b; })();

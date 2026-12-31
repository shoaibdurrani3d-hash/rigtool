// Sprite switch for hands / feet (owner 2026-12-07: "create the slider with these hands spritesheet and make the foot slider"; Cartoon
// Animator's sprite switch): a part keeps a list of drawings (sprites) and the character's rig picks one - rig.sprite[part] (keyable
// "rig.p.<part>", hold keys: it switches, never blends). 0 = the part's own drawing; 1.. = the list. A sprite is a library hand (the
// owner's 54-hand sheet), a drawing from an imported SVG sheet (each top-level <g> = one sprite) or the part's own drawing saved as one
// ("local": already in the part's space). Library / sheet sprites are placed on the bone: the wrist (bottom middle of the drawing) on the
// joint, the drawing's "up" along the bone, sized like the part's own drawing, then the part's Turn / Flip / Size.
// The rig shows a sprite with a few slot shapes inside the part (extra.sprSlot, ids <part>~sp<k>); the part's own shapes are hidden
// meanwhile (extra.sprHid) and come back at 0.
import type { Id, Paint, Scene, SceneNode, ShapeNode, Stroke } from "./types";
import { svgToParts } from "../gen/svg";
import { isMelt } from "./meltPass";
import { HANDS_SVG } from "../data/handSprites";
import { affApply, type Aff } from "./geom";
import { geomToPaths, mapPaths, parseD, toD } from "./paths";

export interface SpriteItem { d: string; fill: Paint | null; stroke: Stroke | null; opacity?: number; evenodd?: boolean; mask?: number; tag?: string; sk?: { f?: number[]; s?: number[] } }      // mask = seen only inside the item with this number; sk = how much darker than the skin it is (core/composer.ts)
export interface Sprite { views?: Partial<Record<number, SpriteItem[]>>; from?: string; name: string; items: SpriteItem[]; box: { x0: number; y0: number; x1: number; y1: number }; local?: boolean }
export type SpriteRef = { lib: "hands"; i: number } | { own: Sprite } | { sheet: string };      // 3D-7 sheet = one of the part's own element drawings (by name)
export interface SpriteSet { list: SpriteRef[]; morph?: boolean; rot?: number; flip?: boolean; size?: number; dx?: number; dy?: number }      // 3D-7 dx / dy = Move (the Sprite Editor's Fit)      // rot (deg), flip, size (1 = as its own drawing)

const boxOfD = (d: string) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const s of parseD(d)) for (const n of s.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); } return { x0, y0, x1, y1 }; };
// an SVG sheet -> sprites: each top-level group is one, read row by row (top to bottom, left to right); a sheet without groups = one sprite
export function spritesFromSvg(src: string, name = "Sprite"): Sprite[] {
  const r = svgToParts(src), by = new Map<number, SpriteItem[]>(), loose: SpriteItem[] = [];
  r.parts.forEach((p, i) => { const it: SpriteItem = { d: p.d, fill: p.fill, stroke: p.stroke, ...(p.opacity < 1 ? { opacity: p.opacity } : {}) }; const g = r.chains[i]?.[0]; if (g === undefined) loose.push(it); else by.set(g, [...(by.get(g) ?? []), it]); });
  let groups = [...by.entries()].map(([g, items]) => { const bs = items.map((q) => boxOfD(q.d)), box = { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) }; return { g, items, box }; });
  if (!groups.length && loose.length) { const bs = loose.map((q) => boxOfD(q.d)); groups = [{ g: 0, items: loose, box: { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) } }]; }
  const hs = groups.map((q) => q.box.y1 - q.box.y0).sort((a, b) => a - b), rowH = (hs[hs.length >> 1] ?? 1) * 0.6, cy = (q: (typeof groups)[0]) => (q.box.y0 + q.box.y1) / 2;
  groups.sort((a, b) => cy(a) - cy(b)); const rows: (typeof groups)[] = [];
  for (const q of groups) { const row = rows[rows.length - 1]; if (row && Math.abs(cy(q) - cy(row[0])) < rowH) row.push(q); else rows.push([q]); }
  return rows.flatMap((row) => row.sort((a, b) => a.box.x0 - b.box.x0)).map((q, i) => ({ name: `${name} ${i + 1}`, items: q.items, box: q.box }));
}
let HANDS: Sprite[] | null = null;
export const handLibrary = (): Sprite[] => (HANDS ??= spritesFromSvg(HANDS_SVG, "Hand"));
export const spriteOf = (ref: SpriteRef | undefined): Sprite | null => (!ref || "sheet" in ref ? null : "own" in ref ? ref.own : ref.lib === "hands" ? handLibrary()[ref.i] ?? null : null);
export const spriteSetOf = (n: SceneNode | undefined): SpriteSet | null => (n?.extra as { spr?: SpriteSet } | undefined)?.spr ?? null;
// 3D-7 the hand / foot drawings (elements): a part's point-only drawings named by element - Ben's sheet drawings (ids <part>_sheet_<tag>_<i>)
// or extra.el (made in the Sprite Editor)
export const elTag = (name: string) => name.replace(/\W+/g, "").toLowerCase();
export function elOfShape(n: SceneNode | undefined): string | null { if (!n || n.kind !== "shape") return null; const e = (n.extra as { el?: string } | undefined)?.el; if (e) return elTag(e); const m = /_sheet_([a-z0-9]+)_\d+$/.exec(n.id); if (m) return m[1];
  const k = /^Sheet (.+?)(?: \d+)?$/.exec(n.name ?? ""); return k ? elTag(k[1]) : null; }      // a placed copy of Ben (ready-made, My characters) has new ids: his sheet drawings are known by their names ("Sheet Fist 2")
// the size of a list's library / sheet sprites (their median diagonal): every sprite of the list gets the same scale
const MED = new WeakMap<object, number>();
function medianDiag(list: SpriteRef[]): number {
  let m = MED.get(list); if (m !== undefined) return m;
  const ds = list.map(spriteOf).filter((q): q is Sprite => !!q && !q.local).map((q) => Math.hypot(q.box.x1 - q.box.x0, q.box.y1 - q.box.y0)).sort((a, b) => a - b);
  m = ds[ds.length >> 1] ?? 1; MED.set(list, m); return m;
}
// the sprite's shapes in the part's space. J = the joint (wrist / ankle) in the part's space, dir = the bone's direction there (deg),
// own = the diagonal of the part's own drawing
const PLACED = new WeakMap<object, Map<string, SpriteItem[]>>();
export function placeSprite(set: SpriteSet, sp: Sprite, J: [number, number], dir: number, own: number): SpriteItem[] {
  if (sp.local) return sp.items;
  const key = [J[0].toFixed(2), J[1].toFixed(2), dir.toFixed(2), own.toFixed(2), set.rot ?? 0, set.flip ? 1 : 0, set.size ?? 1, set.dx ?? 0, set.dy ?? 0].join("|");
  let c = PLACED.get(sp); if (!c) PLACED.set(sp, (c = new Map())); const hit = c.get(key); if (hit) return hit;
  const k = ((set.size ?? 1) * own) / Math.max(1e-6, medianDiag(set.list)), th = ((dir + 90 + (set.rot ?? 0)) * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), fx = set.flip ? -1 : 1;
  const ax = (sp.box.x0 + sp.box.x1) / 2, ay = sp.box.y1;      // the wrist: the bottom middle of the drawing
  const M: Aff = [co * k * fx, si * k * fx, -si * k, co * k, 0, 0], f = (x: number, y: number): [number, number] => { const [X, Y] = affApply(M, x - ax, y - ay); return [J[0] + X + (set.dx ?? 0), J[1] + Y + (set.dy ?? 0)]; };
  const out = sp.items.map((it) => ({ ...it, d: toD(mapPaths(parseD(it.d), f)), ...(it.stroke ? { stroke: { ...it.stroke, width: it.stroke.width * k } } : {}) }));      // its line gets as large as the drawing (a small file's outline was a black blob)
  if (c.size > 40) c.clear(); c.set(key, out); return out;
}
export const SLOT = (part: Id, k: number) => `${part}~sp${k}`;
/** the item a slot shape shows (kept on the shape, so an edit of it is known as an edit of THAT drawing) */
export const slotItem = (n: SceneNode | undefined): SpriteItem | undefined => (n?.extra as { it?: SpriteItem } | undefined)?.it;
export const isSpriteSlot = (n: SceneNode | undefined) => (n?.extra as { sprSlot?: number } | undefined)?.sprSlot !== undefined;
// a part's sprites (undefined = none); the part must be a group (a one-shape part is wrapped: the rig binds the group)
export function setSprites(s: Scene, partId: Id, f: (q: SpriteSet) => SpriteSet | null): Scene {
  const n = s.nodes[partId]; if (!n) return s;
  const cur = spriteSetOf(n) ?? { list: [] }, nx = f(cur), ex = { ...(n.extra as object ?? {}) } as Record<string, unknown>;
  if (nx && nx.list.length) ex.spr = nx; else delete ex.spr;
  return { ...s, nodes: { ...s.nodes, [partId]: { ...n, extra: (Object.keys(ex).length ? ex : undefined) as never } } };
}
// the part's own drawing as a sprite (part space: shown as drawn) - the shapes of the part as they are now
export function ownSprite(s: Scene, partId: Id, name: string): Sprite | null {
  const p = s.nodes[partId]; if (!p || p.kind !== "group") return null; const items: SpriteItem[] = [];
  const walk = (id: Id, L: Aff) => { const n = s.nodes[id]; if (!n || isSpriteSlot(n) || isMelt(n) || !n.visible && !(n.extra as { sprHid?: number } | undefined)?.sprHid) return; const t = n.t, r = (t.rot * Math.PI) / 180, M: Aff = [Math.cos(r) * t.sx, Math.sin(r) * t.sx, -Math.sin(r) * t.sy, Math.cos(r) * t.sy, t.x, t.y], Ln: Aff = [L[0] * M[0] + L[2] * M[1], L[1] * M[0] + L[3] * M[1], L[0] * M[2] + L[2] * M[3], L[1] * M[2] + L[3] * M[3], L[0] * M[4] + L[2] * M[5] + L[4], L[1] * M[4] + L[3] * M[5] + L[5]];
    if (n.kind === "group") { n.children.forEach((c) => walk(c, Ln)); return; }
    if (n.kind !== "shape") return; const sh = n as ShapeNode; items.push({ d: toD(mapPaths(geomPaths(sh), (x, y) => affApply(Ln, x, y))), fill: sh.fill, stroke: sh.stroke, ...(sh.opacity < 1 ? { opacity: sh.opacity } : {}), ...(sh.geom.type === "path" && sh.geom.evenodd ? { evenodd: true } : {}) }); };
  p.children.forEach((c) => walk(c, [1, 0, 0, 1, 0, 0]));
  if (!items.length) return null; const bs = items.map((q) => boxOfD(q.d));
  return { name, items, local: true, box: { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) } };
}
const geomPaths = (n: ShapeNode) => geomToPaths(n.geom);
// Phase 0.5 (owner 2026-12-20 "edit anything at any time"): edits made on the shapes a sprite / bone hand shows (its slot shapes are drawn
// again every frame) are kept on the part (extra.sprEd, by slot): a new fill / line, deleted, or an outline change = how far each number
// of the outline moved (so the change rides the hand as its fingers curl); an outline with other points = that outline as drawn
export interface SprEd { fill?: Paint | null; stroke?: Stroke | null; del?: 1; dd?: number[]; d?: string }
const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
export const numsOfD = (d: string): number[] => (d.match(NUM) ?? []).map(Number);
const ED = new WeakMap<SpriteItem, Map<SprEd, SpriteItem>>();
export function sprEdApply(it: SpriteItem | undefined, e: SprEd): SpriteItem | undefined {
  if (!it) return it; let m = ED.get(it); if (!m) ED.set(it, (m = new Map())); const hit = m.get(e); if (hit) return hit;
  let d = it.d;
  if (e.d) d = e.d;
  else if (e.dd) { const n = numsOfD(d); if (n.length === e.dd.length) { let i = 0; d = d.replace(NUM, (s) => String(Math.round((Number(s) + e.dd![i++]) * 100) / 100)); } }
  const out: SpriteItem = { ...it, d, ...(e.fill !== undefined ? { fill: e.fill } : {}), ...(e.stroke !== undefined ? { stroke: e.stroke } : {}) };
  if (m.size > 8) m.clear(); m.set(e, out); return out;
}
